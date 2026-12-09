'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/trip-availability.js'), 'utf8');
const ID = '507f1f77bcf86cd799439011';
const OTHER_ID = '507f1f77bcf86cd799439012';
const PORTAL = 'http://localhost:4200/reservations';

function row(overrides = {}) {
    return {
        _id: ID, code: 'GALR210214', name: 'Gale Reef', resort: 'Emerald Bay',
        capacity: 10, reservedSeats: 3, bookedSeats: 3, remainingSeats: 7,
        configured: true, consistent: true, ...overrides,
    };
}

function response(body, status = 200) {
    return { status, json: jest.fn().mockResolvedValue(body) };
}

function element(attributes = {}) {
    const attrs = { ...attributes };
    const node = {
        textContent: '',
        getAttribute: jest.fn(name => Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null),
        setAttribute: jest.fn((name, value) => { attrs[name] = value; }),
    };
    Object.defineProperty(node, 'innerHTML', {
        get() { throw new Error('Availability may not read markup'); },
        set() { throw new Error('Availability may not write markup'); },
    });
    return node;
}

function slot(id = ID) {
    const status = element();
    status.textContent = 'Loading availability...';
    const link = element({ href: 'javascript:fixtureShouldBeReplaced()' });
    const node = element({ 'data-trip-id': id, 'data-availability-state': 'loading' });
    node.querySelector = jest.fn(selector => {
        if (selector === '.trip-availability-status') return status;
        if (selector === '.trip-reservation-link') return link;
        throw new Error(`Unexpected access outside availability: ${selector}`);
    });
    return { node, status, link };
}

function run({ slots = [slot()], fetchMock = jest.fn().mockResolvedValue(response([row()])), readyState = 'complete', overrides = {} } = {}) {
    let domReady;
    const document = {
        readyState,
        querySelectorAll: jest.fn(selector => {
            if (selector !== '.trip-availability') throw new Error('Old cards must not be queried or replaced');
            return slots.map(value => value.node);
        }),
        addEventListener: jest.fn((event, handler) => {
            if (event !== 'DOMContentLoaded') throw new Error('Unexpected listener');
            domReady = handler;
        }),
    };
    const context = vm.createContext({ document, fetch: fetchMock, AbortController, setTimeout, clearTimeout, ...overrides });
    vm.runInContext(source, context, { filename: 'trip-availability.js' });
    return { slots, document, fetchMock, fireReady: () => domReady() };
}

// Drain actual Promise continuations, including VM promises; no browser/dependency needed.
const realSetImmediate = setImmediate;
const settle = () => new Promise(resolve => realSetImmediate(resolve));
const state = value => value.node.getAttribute('data-availability-state');

afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
});

describe('Public asynchronous customer availability enhancement', () => {
    test('waits for page render, shows loading, and uses one bounded no-auth public GET for all slots', async () => {
        let resolveFetch;
        const fetchMock = jest.fn(() => new Promise(resolve => { resolveFetch = resolve; }));
        const slots = [slot(), slot(OTHER_ID)];
        const fixture = run({ slots, fetchMock, readyState: 'loading' });
        expect(fetchMock).not.toHaveBeenCalled();
        expect(fixture.document.querySelectorAll).not.toHaveBeenCalled();
        expect(fixture.document.addEventListener).toHaveBeenCalledWith('DOMContentLoaded', expect.any(Function), { once: true });
        fixture.fireReady();
        expect(slots.map(state)).toEqual(['loading', 'loading']);
        expect(slots[0].status.textContent).toBe('Loading availability...');
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledWith('/api/availability', {
            method: 'GET', headers: { Accept: 'application/json' }, credentials: 'omit', cache: 'no-store',
            signal: expect.any(AbortSignal),
        });
        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
        resolveFetch(response([row(), row({ _id: OTHER_ID, reservedSeats: 9, bookedSeats: 9, remainingSeats: 1 })]));
        await settle();
        expect(slots.map(state)).toEqual(['available', 'available']);
        expect(slots[0].status.textContent).toBe('7 seats remaining.');
        expect(slots[1].status.textContent).toBe('1 seat remaining.');
        expect(slots[0].link.getAttribute('href')).toBe(`${PORTAL}?tripId=${ID}`);
    });

    test.each([
        ['unconfigured', { capacity: 0, reservedSeats: 0, bookedSeats: 0, remainingSeats: 0, configured: false }, /not configured.*disabled/],
        ['full', { reservedSeats: 10, bookedSeats: 10, remainingSeats: 0 }, /No seats remaining.*full/],
        ['inconsistent', { reservedSeats: 2, consistent: false }, /inconsistent.*disabled/],
        ['inconsistent', { reservedSeats: 11, bookedSeats: 11, remainingSeats: 0, consistent: false }, /inconsistent.*disabled/],
        ['inconsistent', { capacity: 0, reservedSeats: 0, bookedSeats: 0, remainingSeats: 0, configured: false, consistent: false }, /inconsistent.*disabled/],
        // Backend may flag raw corrupt fields/invalid reservations even when safe DTO counters agree.
        ['inconsistent', { consistent: false }, /inconsistent.*disabled/],
    ])('displays %s state without treating it as bookable (%p)', async (expectedState, overrides, message) => {
        const fixture = run({ fetchMock: jest.fn().mockResolvedValue(response([row(overrides)])) });
        await settle();
        expect(state(fixture.slots[0])).toBe(expectedState);
        expect(fixture.slots[0].status.textContent).toMatch(message);
        // Portal remains navigation, not a booking action or a claim that seats are held.
        expect(fixture.slots[0].link.getAttribute('href')).toBe(`${PORTAL}?tripId=${ID}`);
    });

    test('matches exact validated IDs, never similar IDs or same-code/name trips', async () => {
        const fixture = run({ fetchMock: jest.fn().mockResolvedValue(response([row({ _id: OTHER_ID })])) });
        await settle();
        expect(state(fixture.slots[0])).toBe('missing');
        expect(fixture.slots[0].status.textContent).toContain('not listed for this trip');
        expect(fixture.slots[0].status.textContent).not.toContain('7 seats');
    });

    test('does not silently coerce the case of otherwise valid IDs', async () => {
        const fixture = run({ slots: [slot(ID.toUpperCase())] });
        await settle();
        expect(state(fixture.slots[0])).toBe('missing');
        expect(fixture.slots[0].link.getAttribute('href')).toBe(`${PORTAL}?tripId=${ID.toUpperCase()}`);
    });

    test('empty availability has a clear missing message', async () => {
        const fixture = run({ fetchMock: jest.fn().mockResolvedValue(response([])) });
        await settle();
        expect(state(fixture.slots[0])).toBe('missing');
    });

    test('never injects upstream strings or replaces original cards', async () => {
        const attack = '<img src=x onerror=attack()><script>attack()</script>';
        const fixture = run({ fetchMock: jest.fn().mockResolvedValue(response([row({ name: attack, resort: attack, code: attack })])) });
        await settle();
        expect(fixture.slots[0].status.textContent).toBe('7 seats remaining.');
        expect(fixture.document.querySelectorAll).toHaveBeenCalledTimes(1);
        expect(fixture.document.querySelectorAll).toHaveBeenCalledWith('.trip-availability');
    });
});

describe('Malformed response and failure isolation', () => {
    test.each([
        null, {}, { trips: [row()] }, [null], [[]],
        [row({ _id: `${ID}0` })], [row({ _id: '../private' })], [row({ _id: 12 })],
        [row({ code: null })], [row({ name: {} })], [row({ resort: [] })],
        [row({ capacity: '10' })], [row({ capacity: -1 })], [row({ capacity: 100001 })],
        [row({ capacity: 10.1 })], [row({ capacity: NaN })], [row({ capacity: Infinity })],
        [row({ capacity: Number.MAX_SAFE_INTEGER + 1 })],
        [row({ reservedSeats: '3' })], [row({ reservedSeats: -1 })], [row({ reservedSeats: 100001 })],
        [row({ reservedSeats: null })], [row({ bookedSeats: '3' })], [row({ bookedSeats: -1 })],
        [row({ bookedSeats: 3.5 })], [row({ bookedSeats: Number.MAX_SAFE_INTEGER + 1 })],
        [row({ remainingSeats: '7' })], [row({ remainingSeats: -1 })], [row({ remainingSeats: 100001 })],
        [row({ remainingSeats: 6 })], [row({ configured: 'true' })], [row({ configured: false })],
        [row({ consistent: 'true' })], [row({ consistent: undefined })],
        [row({ reservedSeats: 2, consistent: true })],
        [row({ reservedSeats: 11, bookedSeats: 11, remainingSeats: 0, consistent: true })],
        [row(), row()], [row(), row({ _id: ID.toUpperCase() })],
        [row(), row({ _id: OTHER_ID, capacity: 'bad' })],
    ])('fails closed for malformed public data %p', async body => {
        const fixture = run({ fetchMock: jest.fn().mockResolvedValue(response(body)) });
        await settle();
        expect(state(fixture.slots[0])).toBe('malformed');
        expect(fixture.slots[0].status.textContent).toContain('could not be verified');
        expect(fixture.slots[0].link.getAttribute('href')).toBe(`${PORTAL}?tripId=${ID}`);
    });

    test.each([401, 403, 404, 500, 503, 204, '200'])('rejects HTTP %p instead of presenting success-shaped data', async statusCode => {
        const upstream = response([row()], statusCode);
        const fixture = run({ fetchMock: jest.fn().mockResolvedValue(upstream) });
        await settle();
        expect(state(fixture.slots[0])).toBe('failed');
        expect(upstream.json).not.toHaveBeenCalled();
    });

    test.each([null, {}, { status: 200 }, { status: 200, json: 'bad' }])('rejects malformed fetch response %p', async upstream => {
        const fixture = run({ fetchMock: jest.fn().mockResolvedValue(upstream) });
        await settle();
        expect(state(fixture.slots[0])).toBe('failed');
    });

    test.each(['network', 'JSON'])('sanitizes %s failure messages and preserves all slots/links', async phase => {
        const error = new Error('private-server-detail mongodb /home/ubuntu/secret <script>attack()</script>');
        const fetchMock = phase === 'network' ? jest.fn().mockRejectedValue(error) :
            jest.fn().mockResolvedValue({ status: 200, json: jest.fn().mockRejectedValue(error) });
        const slots = [slot(), slot(OTHER_ID)];
        run({ slots, fetchMock });
        await settle();
        for (const value of slots) {
            expect(state(value)).toBe('failed');
            expect(value.status.textContent).toContain('temporarily unavailable');
            expect(value.status.textContent).not.toMatch(/private-server-detail|mongodb|\/home\/ubuntu|<script>/);
        }
        expect(slots[0].link.getAttribute('href')).toBe(`${PORTAL}?tripId=${ID}`);
    });

    test.each(['fetch', 'AbortController'])('gracefully degrades when %s is unsupported', async feature => {
        const fixture = run({ overrides: { [feature]: undefined } });
        await settle();
        expect(state(fixture.slots[0])).toBe('failed');
        expect(fixture.fetchMock).not.toHaveBeenCalled();
    });

    test.each(['transport', 'JSON body'])('bounds hanging %s, aborts, and ignores late success', async phase => {
        jest.useFakeTimers();
        let resolveOperation;
        const hanging = new Promise(resolve => { resolveOperation = resolve; });
        const fetchMock = jest.fn(() => phase === 'transport' ? hanging :
            Promise.resolve({ status: 200, json: () => hanging }));
        const fixture = run({ fetchMock });
        await settle();
        expect(state(fixture.slots[0])).toBe('loading');
        jest.advanceTimersByTime(4999);
        await settle();
        expect(state(fixture.slots[0])).toBe('loading');
        jest.advanceTimersByTime(1);
        await settle();
        expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
        expect(state(fixture.slots[0])).toBe('timeout');
        expect(fixture.slots[0].status.textContent).toContain('timed out');
        resolveOperation(phase === 'transport' ? response([row()]) : [row()]);
        await settle();
        expect(state(fixture.slots[0])).toBe('timeout');
        expect(jest.getTimerCount()).toBe(0);
    });

    test.each(['success', 'failed', 'malformed'])('clears timeout after %s without aborting completed fetch', async outcome => {
        jest.useFakeTimers();
        const fetchMock = outcome === 'failed' ? jest.fn().mockRejectedValue(new Error('failure')) :
            jest.fn().mockResolvedValue(response(outcome === 'success' ? [row()] : {}));
        const fixture = run({ fetchMock });
        await settle();
        expect(state(fixture.slots[0])).toBe(outcome === 'success' ? 'available' : outcome);
        expect(jest.getTimerCount()).toBe(0);
        jest.advanceTimersByTime(10000);
        expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
    });
});

describe('Portal link and DOM boundary safety', () => {
    test.each([
        '', null, '../private', 'javascript:attack()', `https://evil.example/?tripId=${ID}`,
        `${ID}&admin=true`, `${ID}\" onclick=attack()`, `${ID}0`, ID.slice(1),
        'zzzzzzzzzzzzzzzzzzzzzzzz', ` ${ID}`, `${ID}\n`,
    ])('invalid or missing trip ID %p uses only the generic fixed-origin portal', async id => {
        const value = slot();
        value.node.getAttribute.mockImplementation(name => name === 'data-trip-id' ? id : null);
        const fixture = run({ slots: [value] });
        await settle();
        expect(value.link.getAttribute('href')).toBe(PORTAL);
        expect(value.status.textContent).toContain('cannot be matched');
        expect(fixture.fetchMock).not.toHaveBeenCalled();
    });

    test('valid/invalid mixed slots do not identify cards using code/name or response URLs', async () => {
        const slots = [slot(ID), slot('bad')];
        const fixture = run({ slots });
        await settle();
        expect(slots[0].link.getAttribute('href')).toBe(`${PORTAL}?tripId=${ID}`);
        expect(slots[1].link.getAttribute('href')).toBe(PORTAL);
        expect(state(slots[0])).toBe('available');
        expect(state(slots[1])).toBe('unidentified');
        expect(fixture.fetchMock).toHaveBeenCalledTimes(1);
    });

    test('empty result page makes no availability request', () => {
        const fixture = run({ slots: [] });
        expect(fixture.fetchMock).not.toHaveBeenCalled();
    });

    test('incomplete availability markup cannot remove cards or cause a page-wide error', async () => {
        const value = slot();
        value.node.querySelector.mockReturnValue(null);
        const fixture = run({ slots: [value] });
        await settle();
        expect(fixture.fetchMock).not.toHaveBeenCalled();
    });
});
