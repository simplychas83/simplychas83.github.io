'use strict';

// Configure isolation BEFORE app import. These tests never connect to a database.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'travel-page-fixture-secret-not-for-real-use';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/never_connect_travel_page';

const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../app');
const Trip = require('../app_api/models/travlr');

const originalFetchDescriptor = Object.getOwnPropertyDescriptor(global, 'fetch');
const trip = {
    code: 'GALR210214', name: 'Gale Reef', length: '4 nights / 5 days',
    start: '2021-02-14T08:00:00.000Z', resort: 'Emerald Bay, 3 stars',
    perPerson: '799.00', image: 'reef1.jpg',
    description: '<p>Safe first paragraph.</p><p>Safe <strong>second</strong> paragraph.</p>',
};
let fetchMock;

function apiResponse(body, status = 200) {
    return { status, ok: status >= 200 && status < 300, json: jest.fn().mockResolvedValue(body) };
}

function recommended(overrides = {}) {
    return { ...trip, recommendationScore: 48, scoreBreakdown: { destination: 40, budget: 8 }, ...overrides };
}

function searchResponse(overrides = {}) {
    return {
        criteria: { destination: 'Reef', maxPrice: '1000.00' },
        matchedCount: 1, limit: 3, trips: [recommended()], ...overrides,
    };
}

function withoutTrustedAvailabilityScript(html) {
    const trusted = '<script src="/js/trip-availability.js" defer></script>';
    // Allow exactly the new empty external resource, never injected/inline scripts.
    expect(html.match(/<script\b/gi)).toHaveLength(1);
    expect(html).toContain(trusted);
    return html.replace(trusted, '');
}

function expectCustomerTemplate(response) {
    expect(response.headers['content-type']).toMatch(/text\/html/);
    expect(response.text).toContain('<div id="header">');
    expect(response.text).toContain('<div id="navigation">');
    expect(response.text).toContain('src="images/logo.png"');
    expect(response.text).toContain('<div id="footer">');
    expect(response.text).toContain('BHACCASYONIZTAS BEACH RESORT. All Rights Reserved');
    expect(response.text).toContain('href="rooms.html"');
    expect(response.text).toContain('href="contact.html"');
    expect(response.text).toContain('href="css/style.css"');
    expect(response.text).toContain('href="/css/trip-search.css"');
    expect(response.text).toContain('href="/travel" class="trip-search-reset">Reset / Browse all trips</a>');
    expect(response.text).not.toMatch(/Edit Trip|Add Trip|Delete Trip|Log in|\/admin/);
}

function expectUnavailable(response) {
    expect(response.status).toBe(503);
    expectCustomerTemplate(response);
    expect(response.text).toContain('Trip information is temporarily unavailable. Please try again shortly.');
    expect(response.text).toContain('role="alert"');
    expect(response.text).not.toMatch(/mongodb|mongoose|ECONNREFUSED|\/home\/ubuntu|Trip API timeout|private-server-detail|Error:|at fetchJson/);
    expect(response.text).not.toContain('class="trip-card"');
}

beforeEach(() => {
    fetchMock = jest.fn();
    Object.defineProperty(global, 'fetch', { configurable: true, writable: true, value: fetchMock });
    // Any accidental model access fails immediately rather than buffering on a DB.
    for (const method of ['find', 'findOne', 'create', 'findOneAndUpdate']) {
        jest.spyOn(Trip, method).mockImplementation(() => { throw new Error('Unexpected database access in customer HTML test'); });
    }
});

afterEach(() => {
    jest.restoreAllMocks();
    if (originalFetchDescriptor) Object.defineProperty(global, 'fetch', originalFetchDescriptor);
    else delete global.fetch;
});

afterAll(() => {
    expect(mongoose.connection.readyState).toBe(0);
});

describe('Public customer browse and GET search interface', () => {
    test('browse all preserves the template, original images, paragraphs, and all trips without ranking', async () => {
        const trips = [trip, ...[2, 3, 4].map(index => ({
            ...trip, code: `TRIP${index}`, name: `Trip ${index}`, image: `reef${Math.min(index, 3)}.jpg`,
        }))];
        fetchMock.mockResolvedValue(apiResponse(trips));
        const response = await request(app).get('/travel');
        expect(response.status).toBe(200);
        expectCustomerTemplate(response);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/trips', expect.objectContaining({
            method: 'GET', headers: { Accept: 'application/json' }, signal: expect.any(AbortSignal),
        }));
        expect(response.text.match(/class="trip-card"/g)).toHaveLength(4);
        expect(response.text).toContain('src="images/reef1.jpg" alt="Gale Reef"');
        expect(response.text).toContain('src="images/reef2.jpg"');
        expect(response.text).toContain('src="images/reef3.jpg"');
        expect(response.text).toContain('href="/api/trips/GALR210214"');
        expect(response.text).toContain(trip.description);
        expect(response.text).toContain('<strong>$799.00</strong> per person');
        expect(response.text).not.toContain('Recommendation #');
        expect(response.text).not.toContain('matching trips');
        expect(response.text).toContain('form action="/travel" method="get"');
        expect(response.text).toContain('type="hidden" name="search" value="1"');
        expect(response.text).toContain('<label for="destination">Destination or resort</label>');
        expect(response.text).toContain('<label for="maxPrice">Maximum price per person ($)</label>');
        expect(response.text).toContain('not a geographical destination database');
        expect(response.text).toContain('aria-describedby="destination-help"');
        expect(response.text).toContain('inputmode="decimal"');
        expect(response.text).toContain('The server validates your criteria.');
    });

    test('GET criteria are encoded with URLSearchParams and normalized by the API; search flag stays local', async () => {
        const destination = '  Bay & Reef + Cove?  ';
        fetchMock.mockResolvedValue(apiResponse(searchResponse({
            criteria: { destination: destination.trim(), maxPrice: '1000.00' }, trips: [], matchedCount: 0,
        })));
        const response = await request(app).get('/travel').query({ search: '1', destination, maxPrice: ' 1000.00 ' });
        expect(response.status).toBe(200);
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('http://localhost:3000/api/trips/search?destination=++Bay+%26+Reef+%2B+Cove%3F++&maxPrice=+1000.00+');
        const parsed = new URL(url);
        expect([...parsed.searchParams.keys()]).toEqual(['destination', 'maxPrice']);
        expect(parsed.searchParams.get('destination')).toBe(destination);
        expect(options.headers).toEqual({ Accept: 'application/json' });
        expect(options.method).toBe('GET');
        expect(response.text).toContain('value="  Bay &amp; Reef + Cove?  "');
        expect(response.text).toContain('value=" 1000.00 "');
        expectCustomerTemplate(response);
    });

    test('search displays at most three ranked cards in API order with count, prices, and score breakdown', async () => {
        const trips = [
            recommended({ name: 'Reef', perPerson: '500', recommendationScore: 80, scoreBreakdown: { destination: 60, budget: 20 } }),
            recommended({ code: 'CORAL2021', name: 'Coral Reef', image: 'reef2.jpg', perPerson: '000700.5', recommendationScore: 51, scoreBreakdown: { destination: 40, budget: 11 } }),
            recommended({ code: 'COVE2021', name: 'Reef Cove', image: 'reef3.jpg' }),
        ];
        fetchMock.mockResolvedValue(apiResponse(searchResponse({ matchedCount: 12, trips })));
        const response = await request(app).get('/travel?search=1&destination=Reef&maxPrice=1000.00');
        expect(response.status).toBe(200);
        expectCustomerTemplate(response);
        expect(response.text).toContain('12 matching trips');
        expect(response.text).toContain('showing 3 of up to 3 recommendations');
        for (const rank of [1, 2, 3]) expect(response.text).toContain(`Recommendation #${rank}`);
        expect(response.text).not.toContain('Recommendation #4');
        expect(response.text.match(/class="trip-card"/g)).toHaveLength(3);
        expect(response.text).toContain('<dt>Recommendation score</dt><dd>80 points</dd>');
        expect(response.text).toContain('<dt>Destination match</dt><dd>60 points</dd>');
        expect(response.text).toContain('<dt>Budget savings</dt><dd>20 points</dd>');
        expect(response.text).toContain('<strong>$500.00</strong> per person');
        expect(response.text).toContain('<strong>$700.50</strong> per person');
        expect(response.text).toContain('<strong>$799.00</strong> per person');
        expect(response.text.indexOf('alt="Reef"')).toBeLessThan(response.text.indexOf('alt="Coral Reef"'));
        expect(response.text.indexOf('alt="Coral Reef"')).toBeLessThan(response.text.indexOf('alt="Reef Cove"'));
        expect(response.text).toContain('fixed rules, not personalized recommendations');
    });

    test.each([
        ['', '', '', ''],
        ['Reef', '', 'Reef', ''],
        ['', '1000', '', '1000'],
        ['  ', '  ', '', ''],
    ])('either or both optional fields may be blank (%p, %p)', async (destination, maxPrice, normalizedDestination, normalizedPrice) => {
        fetchMock.mockResolvedValue(apiResponse(searchResponse({
            criteria: { destination: normalizedDestination, maxPrice: normalizedPrice }, matchedCount: 0, trips: [],
        })));
        const response = await request(app).get('/travel').query({ search: '1', destination, maxPrice });
        expect(response.status).toBe(200);
        expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get('destination')).toBe(destination);
        expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get('maxPrice')).toBe(maxPrice);
        if (!normalizedDestination) expect(response.text).toContain('Any trip name or resort');
        if (!normalizedPrice) expect(response.text).toContain('No maximum');
    });

    test('empty search shows zero matches, retained values, and helpful reset rather than an error', async () => {
        fetchMock.mockResolvedValue(apiResponse(searchResponse({ matchedCount: 0, trips: [] })));
        const response = await request(app).get('/travel?search=1&destination=Reef&maxPrice=1000.00');
        expect(response.status).toBe(200);
        expect(response.text).toContain('0 matching trips');
        expect(response.text).toContain('showing 0 of up to 3 recommendations');
        expect(response.text).toContain('No trips match your criteria.');
        expect(response.text).toContain('value="Reef"');
        expect(response.text).toContain('value="1000.00"');
        expect(response.text).not.toContain('role="alert"');
        expectCustomerTemplate(response);
    });

    test('reset /travel browses the unchanged array endpoint and clears input values', async () => {
        fetchMock.mockResolvedValueOnce(apiResponse(searchResponse())).mockResolvedValueOnce(apiResponse([trip]));
        await request(app).get('/travel?search=1&destination=Reef&maxPrice=1000.00');
        const response = await request(app).get('/travel');
        expect(fetchMock.mock.calls[1][0]).toBe('http://localhost:3000/api/trips');
        expect(response.text).toContain('maxlength="120" value=""');
        expect(response.text).toContain('maxlength="10" value=""');
        expect(response.text).not.toContain('Recommendation #');
        expect(response.text).not.toContain('matching trips');
    });

    test('without the local search flag, criteria do not alter browse-all behavior', async () => {
        fetchMock.mockResolvedValue(apiResponse([trip]));
        expect((await request(app).get('/travel?destination=Reef&maxPrice=1')).status).toBe(200);
        expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/api/trips');
    });

    test('empty browse has a customer-safe no-trips message and preserved template', async () => {
        fetchMock.mockResolvedValue(apiResponse([]));
        const response = await request(app).get('/travel');
        expect(response.status).toBe(200);
        expect(response.text).toContain('No trips are currently listed.');
        expectCustomerTemplate(response);
    });

    test('the scoped supplement is publicly served with keyboard-focus and flexible form styles', async () => {
        const response = await request(app).get('/css/trip-search.css');
        expect(response.status).toBe(200);
        expect(response.headers['content-type']).toMatch(/text\/css/);
        expect(response.text).toContain('.trip-page');
        expect(response.text).toContain(':focus-visible');
        expect(response.text).toContain('flex-wrap: wrap');
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe('Customer search validation and escaped reflections', () => {
    test.each(['0', '-1', '1.001', '$1', '1,000', '1e3', '10000000', '12.'])('API is final validator for invalid price %p; the value is preserved', async maxPrice => {
        fetchMock.mockResolvedValue(apiResponse({ message: 'Validation failed.', errors: { maxPrice: 'Invalid price.' } }, 400));
        const response = await request(app).get('/travel').query({ search: '1', destination: 'Reef', maxPrice });
        expect(response.status).toBe(400);
        expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get('maxPrice')).toBe(maxPrice);
        expect(response.text).toContain(`value="${maxPrice}"`);
        expect(response.text).toContain('Please check your search criteria.');
        expect(response.text).toContain('Maximum price must be positive');
        expect(response.text).toContain('value="Reef"');
        expectCustomerTemplate(response);
    });

    test('malicious query values stay escaped in form fields and are never inserted as markup', async () => {
        const destination = '\"><script>attack()</script><img src=x onerror=attack()>&';
        const maxPrice = '\" autofocus onfocus=attack() <script>attack()</script>';
        fetchMock.mockResolvedValue(apiResponse({
            message: 'private-server-detail /home/ubuntu/secret mongoose stack',
            errors: { destination: '<script>upstream()</script>', maxPrice: 'private-server-detail' },
        }, 400));
        const response = await request(app).get('/travel').query({ search: '1', destination, maxPrice });
        expect(response.status).toBe(400);
        expect(response.text).toContain('&quot;&gt;&lt;script&gt;attack()&lt;/script&gt;&lt;img src&#x3D;x onerror&#x3D;attack()&gt;&amp;');
        expect(response.text).toContain('&quot; autofocus onfocus&#x3D;attack() &lt;script&gt;attack()&lt;/script&gt;');
        expect(withoutTrustedAvailabilityScript(response.text)).not.toMatch(/<script\b/i);
        expect(response.text).not.toContain('<img src=x');
        expect(response.text).not.toContain('" autofocus');
        expect(response.text).not.toMatch(/private-server-detail|\/home\/ubuntu|mongoose|upstream\(\)/);
        expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get('destination')).toBe(destination);
        expectCustomerTemplate(response);
    });

    test('leading or trailing destination control characters reach the API validator unchanged', async () => {
        const destination = '\tReef\n';
        fetchMock.mockResolvedValue(apiResponse({ message: 'Invalid search criteria.', errors: { destination: 'Control characters are not allowed.' } }, 400));
        const response = await request(app).get('/travel').query({ search: '1', destination, maxPrice: '' });
        expect(response.status).toBe(400);
        expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get('destination')).toBe(destination);
        expect(response.text).toContain('without HTML or control characters');
        expectCustomerTemplate(response);
    });

    test.each([
        '?search=1&destination=Reef&destination=Cove',
        '?search=1&destination[$ne]=Reef',
        '?search=1&destination[]=Reef',
        '?search=1&maxPrice=1&maxPrice=2',
        '?search=1&maxPrice[$gt]=0',
        '?search=1&limit=25',
        '?search=1&search=1',
        '?search=0',
    ])('ambiguous or unsupported customer query %s returns HTML400 instead of silently dropping it', async query => {
        const response = await request(app).get(`/travel${query}`);
        expect(response.status).toBe(400);
        expect(response.text).toContain('Please check your search criteria.');
        expectCustomerTemplate(response);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    test('successful query criteria and trip text are escaped even if an upstream response accepts HTML', async () => {
        const destination = '<b>Reef & Cove</b>';
        fetchMock.mockResolvedValue(apiResponse(searchResponse({
            criteria: { destination, maxPrice: '1000.00' },
            trips: [recommended({ name: '<script>nameAttack()</script>', resort: '<img src=x onerror=resortAttack()>' })],
        })));
        const response = await request(app).get('/travel').query({ search: '1', destination, maxPrice: '1000.00' });
        expect(response.status).toBe(200);
        expect(response.text).toContain('&lt;b&gt;Reef &amp; Cove&lt;/b&gt;');
        expect(response.text).toContain('&lt;script&gt;nameAttack()&lt;/script&gt;');
        expect(response.text).toContain('&lt;img src&#x3D;x onerror&#x3D;resortAttack()&gt;');
        expect(withoutTrustedAvailabilityScript(response.text)).not.toMatch(/<script\b/i);
        expect(response.text).not.toContain('<img src=x');
    });

    test.each([false, true])('legacy description HTML is sanitized before triple rendering (search=%p)', async search => {
        const maliciousTrip = {
            ...trip,
            description: '<p onclick="descriptionAttack()" style="color:red">Safe <strong>bold</strong>.</p><script>descriptionAttack()</script><iframe src="https://example.com"></iframe><p><em>Next</em><img src=x onerror="descriptionAttack()"><a href="javascript:descriptionAttack()">link text</a></p><ul><li><b>List</b><br><i>item</i></li></ul>',
        };
        const body = search ? searchResponse({ trips: [recommended(maliciousTrip)] }) : [maliciousTrip];
        fetchMock.mockResolvedValue(apiResponse(body));
        const response = await request(app).get(search ? '/travel?search=1&destination=Reef&maxPrice=1000.00' : '/travel');
        expect(response.status).toBe(200);
        expect(response.text).toContain('<p>Safe <strong>bold</strong>.</p><p><em>Next</em>link text</p><ul><li><b>List</b><br /><i>item</i></li></ul>');
        expect(withoutTrustedAvailabilityScript(response.text)).not.toMatch(/descriptionAttack|onclick=|onerror=|style="color:red"|<script|<iframe|javascript:/i);
        expect(response.text).toContain('src="images/reef1.jpg"');
        expectCustomerTemplate(response);
        expect(maliciousTrip.description).toContain('descriptionAttack'); // Read sanitization does not mutate API data.
    });
});

describe('API response guards, safe errors, and request cleanup', () => {
    test.each([401, 404, 500, 503])('upstream HTTP%s is unavailable even with a success-shaped body', async status => {
        const upstream = apiResponse(searchResponse(), status);
        fetchMock.mockResolvedValue(upstream);
        expectUnavailable(await request(app).get('/travel?search=1&destination=Reef&maxPrice=1000.00'));
        expect(upstream.json).not.toHaveBeenCalled();
    });

    test('fetch failures are rendered safely and preserve submitted values', async () => {
        fetchMock.mockRejectedValue(new Error('ECONNREFUSED /home/ubuntu/secret private-server-detail'));
        const response = await request(app).get('/travel?search=1&destination=Reef&maxPrice=1000.00');
        expectUnavailable(response);
        expect(response.text).toContain('value="Reef"');
        expect(response.text).toContain('value="1000.00"');
    });

    test('invalid JSON is an unavailable message, not an exception or raw API response', async () => {
        fetchMock.mockResolvedValue({ status: 200, json: jest.fn().mockRejectedValue(new SyntaxError('private-server-detail')) });
        expectUnavailable(await request(app).get('/travel'));
    });

    test.each([null, {}, { status: '200', json: () => [] }, { status: 200 }])('invalid fetch response %p is rejected', async upstream => {
        fetchMock.mockResolvedValue(upstream);
        expectUnavailable(await request(app).get('/travel'));
    });

    test.each([null, {}, { trips: [trip] }, [null], [{ ...trip, image: '../secret.jpg' }], [{ ...trip, code: '../private' }], [{ ...trip, perPerson: 'bad' }], [{ ...trip, description: {} }]])('invalid browse data %p is rejected safely', async body => {
        fetchMock.mockResolvedValue(apiResponse(body));
        expectUnavailable(await request(app).get('/travel'));
    });

    test.each([
        null, [], {},
        { limit: 4 }, { matchedCount: -1 }, { matchedCount: 1.5 }, { matchedCount: '1' },
        { matchedCount: 0 }, { matchedCount: 2 }, { matchedCount: 1, trips: [] },
        { criteria: { destination: 'Wrong', maxPrice: '1000.00' } },
        { criteria: { destination: 'Reef', maxPrice: 1000 } },
        { trips: Array.from({ length: 4 }, () => recommended()), matchedCount: 4 },
        { trips: [recommended({ recommendationScore: '48' })] },
        { trips: [recommended({ recommendationScore: 49 })] },
        { trips: [recommended({ scoreBreakdown: null })] },
        { trips: [recommended({ scoreBreakdown: { destination: 50, budget: 8 } })] },
        { trips: [recommended({ scoreBreakdown: { destination: 40, budget: -1 }, recommendationScore: 39 })] },
        { trips: [recommended({ scoreBreakdown: { destination: 40, budget: 41 }, recommendationScore: 81 })] },
        { trips: [recommended({ scoreBreakdown: { destination: 40, budget: 8.5 }, recommendationScore: 48.5 })] },
        { trips: [recommended(), recommended({ recommendationScore: 60, scoreBreakdown: { destination: 60, budget: 0 } })], matchedCount: 2 },
        { trips: [recommended({ name: null })] },
    ])('malformed search response %p is unavailable rather than misleading ranked results', async overrides => {
        const body = overrides === null || Array.isArray(overrides) || Object.keys(overrides).length === 0 ? overrides : searchResponse(overrides);
        fetchMock.mockResolvedValue(apiResponse(body));
        expectUnavailable(await request(app).get('/travel?search=1&destination=Reef&maxPrice=1000.00'));
    });

    test.each([null, {}, { message: 'Bad', errors: [] }, { message: 'Bad', errors: {} }, { message: 'Bad', errors: { destination: {} } }])('malformed API400 body %p is unavailable', async body => {
        fetchMock.mockResolvedValue(apiResponse(body, 400));
        expectUnavailable(await request(app).get('/travel?search=1&destination=Reef&maxPrice=1000.00'));
    });

    test('a browse API400 is not mistaken for a valid trip array', async () => {
        fetchMock.mockResolvedValue(apiResponse([trip], 400));
        expectUnavailable(await request(app).get('/travel'));
    });

    test('successful requests cancel their timeout and leave the fetch signal un-aborted', async () => {
        const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
        const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
        fetchMock.mockResolvedValue(apiResponse([trip]));
        const response = await request(app).get('/travel');
        expect(response.status).toBe(200);
        const timerIndex = setTimeoutSpy.mock.calls.findIndex(([, delay]) => delay === 5000);
        expect(timerIndex).toBeGreaterThanOrEqual(0);
        expect(clearTimeoutSpy).toHaveBeenCalledWith(setTimeoutSpy.mock.results[timerIndex].value);
        expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
    });

    test.each(['transport', 'JSON body'])('timeout bounds a hanging %s even if the mocked operation ignores abort', async phase => {
        const realSetTimeout = global.setTimeout;
        jest.spyOn(global, 'setTimeout').mockImplementation((callback, delay, ...args) =>
            realSetTimeout(callback, delay === 5000 ? 10 : delay, ...args));
        fetchMock.mockImplementation(() => phase === 'transport' ? new Promise(() => {}) :
            Promise.resolve({ status: 200, json: () => new Promise(() => {}) }));
        const response = await request(app).get('/travel?search=1&destination=Reef&maxPrice=1000.00');
        expectUnavailable(response);
        expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    });

    test('public customer page does not change administrator write authorization', async () => {
        for (const [method, endpoint] of [['post', '/api/trips'], ['put', '/api/trips/GALR210214']]) {
            const response = await request(app)[method](endpoint).send(trip);
            expect(response.status).toBe(401);
            expect(response.headers['content-type']).toMatch(/application\/json/);
        }
        expect(fetchMock).not.toHaveBeenCalled();
        expect(Trip.create).not.toHaveBeenCalled();
        expect(Trip.findOneAndUpdate).not.toHaveBeenCalled();
    });
});
