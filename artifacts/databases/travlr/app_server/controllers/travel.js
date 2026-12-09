'use strict';

const sanitizeHtml = require('sanitize-html');
const handlebars = require('hbs');
const path = require('path');
const { CODE_PATTERN, IMAGE_PATTERN, isValidPrice } = require('../../app_api/validation/trips');

// The shared app registers partials asynchronously. Wait on this page's registration
// so a cold first request cannot render before its original header/footer exist.
const partialsReady = new Promise(resolve => {
    handlebars.registerPartials(path.join(__dirname, '../views/partials'), error => resolve(error));
});
const tripsEndpoint = 'http://localhost:3000/api/trips';
const API_TIMEOUT_MS = 5000;
const SEARCH_LIMIT = 3;
// The same minimal formatting allowlist used by baseline trip input validation.
// Apply it again on reads because legacy records may predate that validation.
const descriptionOptions = {
    allowedTags: ['p', 'br', 'strong', 'em', 'b', 'i', 'ul', 'ol', 'li'],
    allowedAttributes: {},
    disallowedTagsMode: 'discard',
};
const unavailableMessage = 'Trip information is temporarily unavailable. Please try again shortly.';
const validationMessages = {
    destination: 'Destination or resort must be at most 120 characters, without HTML or control characters.',
    maxPrice: 'Maximum price must be positive, with at most 7 integer digits and 2 decimal places. Do not use currency symbols, commas, or scientific notation.',
};

function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isTrip(value) {
    return isRecord(value) &&
        ['code', 'name', 'length', 'start', 'resort', 'perPerson', 'image', 'description']
            .every(field => typeof value[field] === 'string') &&
        CODE_PATTERN.test(value.code) && IMAGE_PATTERN.test(value.image) && isValidPrice(value.perPerson);
}

function isSearchResponse(value, criteria) {
    if (!isRecord(value) || !isRecord(value.criteria) ||
        value.criteria.destination !== criteria.destination || value.criteria.maxPrice !== criteria.maxPrice ||
        value.limit !== SEARCH_LIMIT || !Number.isSafeInteger(value.matchedCount) || value.matchedCount < 0 ||
        !Array.isArray(value.trips) || value.trips.length !== Math.min(SEARCH_LIMIT, value.matchedCount)) {
        return false;
    }
    return value.trips.every((trip, index) => {
        if (!isTrip(trip) || !isRecord(trip.scoreBreakdown)) return false;
        const { destination, budget } = trip.scoreBreakdown;
        return [0, 40, 60].includes(destination) && Number.isSafeInteger(budget) && budget >= 0 && budget <= 40 &&
            Number.isSafeInteger(trip.recommendationScore) && trip.recommendationScore === destination + budget &&
            (index === 0 || value.trips[index - 1].recommendationScore >= trip.recommendationScore);
    });
}

function formatPrice(price) {
    const [whole, fraction = ''] = price.split('.');
    return `${whole.replace(/^0+(?=\d)/, '')}.${fraction.padEnd(2, '0')}`;
}

function tripForView(trip, index, search) {
    return {
        code: trip.code,
        tripId: typeof trip._id === 'string' && /^[a-fA-F0-9]{24}$/.test(trip._id) ? trip._id : '',
        name: trip.name,
        resort: trip.resort,
        length: trip.length,
        image: trip.image,
        description: sanitizeHtml(trip.description, descriptionOptions),
        price: formatPrice(trip.perPerson),
        rank: search ? index + 1 : null,
        recommendationScore: search ? trip.recommendationScore : null,
        scoreBreakdown: search ? trip.scoreBreakdown : null,
    };
}

async function fetchJson(url) {
    const controller = new AbortController();
    let timer;
    // Race the entire request, including JSON parsing. Abort also closes the underlying
    // fetch; the race keeps the page bounded if a transport does not honor cancellation.
    const timeout = new Promise((resolve, reject) => {
        timer = setTimeout(() => {
            controller.abort();
            reject(new Error('Trip API timeout'));
        }, API_TIMEOUT_MS);
    });
    const operation = (async () => {
        const response = await fetch(url, {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: controller.signal,
        });
        if (!response || !Number.isInteger(response.status) || typeof response.json !== 'function') {
            throw new Error('Invalid trip API response');
        }
        // Only the contract's 200 success and 400 validation response are usable.
        if (response.status !== 200 && response.status !== 400) throw new Error('Trip API unavailable');
        return { status: response.status, body: await response.json() };
    })();
    try {
        return await Promise.race([operation, timeout]);
    } finally {
        clearTimeout(timer);
    }
}

function validationErrors(body) {
    if (!isRecord(body) || typeof body.message !== 'string' || !isRecord(body.errors) ||
        !Object.keys(body.errors).length || !Object.values(body.errors).every(value => typeof value === 'string')) {
        return null;
    }
    // Do not reflect raw upstream messages: they could include database or stack details.
    return Object.keys(body.errors).map(field => ({
        message: validationMessages[field] || 'Please use only one destination or resort and one maximum price.',
    }));
}

const travel = async function (req, res) {
    if (await partialsReady) return res.status(503).type('text').send(unavailableMessage);
    const search = req.query.search !== undefined;
    const destination = typeof req.query.destination === 'string' ? req.query.destination : '';
    const maxPrice = typeof req.query.maxPrice === 'string' ? req.query.maxPrice : '';
    const view = {
        title: 'Travlr Getaways',
        search,
        destination,
        maxPrice,
        trips: [],
        message: null,
    };
    const invalidQuery = search && (req.query.search !== '1' ||
        Object.keys(req.query).some(key => !['search', 'destination', 'maxPrice'].includes(key)) ||
        ['destination', 'maxPrice'].some(key => req.query[key] !== undefined && typeof req.query[key] !== 'string'));
    if (invalidQuery) {
        return res.status(400).render('travel', {
            ...view,
            message: 'Please check your search criteria.',
            isError: true,
            errors: [{ message: 'Use only one destination or resort and one maximum price. Submit the search form below.' }],
        });
    }

    const criteria = { destination: destination.trim(), maxPrice: maxPrice.trim() };
    // Pass original scalar values so API validation can inspect control characters
    // before trimming. Compare the response against its normalized criteria.
    const query = new URLSearchParams({ destination, maxPrice });
    const endpoint = search ? `${tripsEndpoint}/search?${query.toString()}` : tripsEndpoint;
    try {
        const { status, body } = await fetchJson(endpoint);
        if (status === 400 && search) {
            const errors = validationErrors(body);
            if (!errors) throw new Error('Invalid validation response');
            return res.status(400).render('travel', {
                ...view, message: 'Please check your search criteria.', isError: true, errors,
            });
        }
        if (status !== 200 || (search ? !isSearchResponse(body, criteria) :
            !Array.isArray(body) || !body.every(isTrip))) {
            throw new Error('Invalid trip API data');
        }
        const trips = search ? body.trips : body;
        return res.render('travel', {
            ...view,
            trips: trips.map((trip, index) => tripForView(trip, index, search)),
            criteria: search ? body.criteria : null,
            matchedCount: search ? body.matchedCount : null,
            displayedCount: trips.length,
            message: trips.length ? null : search ?
                'No trips match your criteria. Try a different destination or resort, increase your maximum price, or browse all trips.' :
                'No trips are currently listed. Please check again soon.',
        });
    } catch (error) {
        return res.status(503).render('travel', { ...view, message: unavailableMessage, isError: true });
    }
};

module.exports = { travel };
