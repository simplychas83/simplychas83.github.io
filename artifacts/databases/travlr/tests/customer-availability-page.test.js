'use strict';

// No private .env reads or real database connections in customer HTML fixtures.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'customer-availability-fixture-secret-not-for-real-use';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/never_connect_customer_availability';
jest.mock('dotenv', () => ({ config: jest.fn() }));

const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../app');
const Trip = require('../app_api/models/travlr');
const ID = '507f1f77bcf86cd799439011';
const PORTAL = 'http://localhost:4200/reservations';
const originalFetchDescriptor = Object.getOwnPropertyDescriptor(global, 'fetch');
const trip = {
    code: 'GALR210214', name: 'Gale Reef', length: '4 nights / 5 days',
    start: '2021-02-14T08:00:00.000Z', resort: 'Emerald Bay, 3 stars',
    perPerson: '799.00', image: 'reef1.jpg', description: '<p>Original trip description.</p>',
};
let fetchMock;

beforeEach(() => {
    fetchMock = jest.fn();
    Object.defineProperty(global, 'fetch', { configurable: true, writable: true, value: fetchMock });
    for (const method of ['find', 'findOne', 'create', 'findOneAndUpdate']) {
        jest.spyOn(Trip, method).mockImplementation(() => { throw new Error('Customer page fixtures cannot use a database'); });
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

function apiResponse(body) {
    return { status: 200, json: jest.fn().mockResolvedValue(body) };
}

function expectAdditivePage(response) {
    expect(response.status).toBe(200);
    expect(response.text).toContain('class="trip-card"');
    expect(response.text).toContain('<div id="header">');
    expect(response.text).toContain('<div id="footer">');
    expect(response.text).toContain('<div class="trip-description"><p>Original trip description.</p></div>');
    expect(response.text).toContain('src="images/reef1.jpg" alt="Gale Reef"');
    expect(response.text).toContain('href="/css/trip-search.css"');
    expect(response.text).toContain('href="/css/trip-availability.css"');
    // The sole script is a fixed external resource; no inline code is allowed.
    expect(response.text.match(/<script\b/gi)).toHaveLength(1);
    expect(response.text).toContain('<script src="/js/trip-availability.js" defer></script>');
    expect(response.text).toContain('data-availability-state="loading"');
    expect(response.text).toContain('role="status" aria-live="polite">Loading availability...</p>');
    expect(response.text).toContain('Seats are confirmed only when a reservation succeeds');
    expect(response.text).toContain('<noscript>Enable JavaScript to check availability');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).not.toContain('availability');
}

describe('Additive rendered customer availability integration', () => {
    test.each([ID, ID.toUpperCase()])('browse page receives only validated trip ID %s and does not call availability before rendering', async _id => {
        fetchMock.mockResolvedValue(apiResponse([{ ...trip, _id }]));
        const response = await request(app).get('/travel');
        expectAdditivePage(response);
        expect(response.text).toContain(`data-trip-id="${_id}"`);
        expect(response.text).toContain(`href="${PORTAL}?tripId=${_id}"`);
        expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/api/trips');
    });

    test.each([
        undefined, null, 42, {}, [], '', '../secret', `${ID}0`, ID.slice(1), `${ID}\n`,
        `${ID}&admin=true`, '\" onclick=attack()><img src=x onerror=attack()>',
    ])('legacy/invalid fixture ID %p still renders the original trip and a generic portal', async _id => {
        fetchMock.mockResolvedValue(apiResponse([{ ...trip, _id }]));
        const response = await request(app).get('/travel');
        expectAdditivePage(response);
        expect(response.text).toContain('data-trip-id=""');
        expect(response.text).toContain(`class="trip-reservation-link" href="${PORTAL}"`);
        expect(response.text).not.toContain('?tripId=');
        expect(response.text).not.toMatch(/onclick=|onerror=|admin=true/);
    });

    test('search projection already supplies an ID; rendering retains ranking and exact original API request', async () => {
        fetchMock.mockResolvedValue(apiResponse({
            criteria: { destination: 'Reef', maxPrice: '1000.00' }, matchedCount: 1, limit: 3,
            trips: [{ ...trip, _id: ID, recommendationScore: 48, scoreBreakdown: { destination: 40, budget: 8 } }],
        }));
        const response = await request(app).get('/travel?search=1&destination=Reef&maxPrice=1000.00');
        expectAdditivePage(response);
        expect(response.text).toContain(`href="${PORTAL}?tripId=${ID}"`);
        expect(response.text).toContain('Recommendation #1');
        expect(response.text).toContain('1 matching trips');
        expect(response.text).toContain('<dt>Recommendation score</dt><dd>48 points</dd>');
        expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3000/api/trips/search?destination=Reef&maxPrice=1000.00');
    });

    test('empty browse retains the original empty state without availability slots', async () => {
        fetchMock.mockResolvedValue(apiResponse([]));
        const response = await request(app).get('/travel');
        expect(response.status).toBe(200);
        expect(response.text).toContain('No trips are currently listed.');
        expect(response.text).not.toContain('data-trip-id=');
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    test('availability script is served publicly without any upstream API call', async () => {
        const response = await request(app).get('/js/trip-availability.js');
        expect(response.status).toBe(200);
        expect(response.headers['content-type']).toMatch(/javascript/);
        expect(response.text).toContain("const ENDPOINT = '/api/availability'");
        expect(response.text).toContain("credentials: 'omit'");
        expect(response.text).toContain('slot.status.textContent = message;');
        expect(response.text).not.toContain('innerHTML');
        expect(fetchMock).not.toHaveBeenCalled();
    });

    test('new CSS is served publicly and styles only availability, not existing search/cards', async () => {
        const response = await request(app).get('/css/trip-availability.css');
        expect(response.status).toBe(200);
        expect(response.headers['content-type']).toMatch(/text\/css/);
        expect(response.text).toContain('.trip-page #contents #sites .trip-availability');
        expect(response.text).toContain(':focus-visible');
        expect(response.text).not.toMatch(/\.trip-search|\.trip-card|\.trip-description/);
        expect(fetchMock).not.toHaveBeenCalled();
    });
});
