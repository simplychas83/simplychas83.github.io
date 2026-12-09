'use strict';

// This enhancement only updates its own slots after the original travel page renders.
// It never fetches recommendations, removes cards, or sends authentication credentials.
(function () {
    const PORTAL = 'http://localhost:4200/reservations';
    const ENDPOINT = '/api/availability';
    const TIMEOUT_MS = 5000;
    const ID_PATTERN = /^[a-fA-F0-9]{24}$/;
    const messages = {
        loading: 'Loading availability...',
        unconfigured: 'Reservations are not configured for this trip (disabled).',
        full: 'No seats remaining. This trip is full.',
        inconsistent: 'Availability data is inconsistent. Reservations are disabled for this trip.',
        missing: 'Availability is not listed for this trip. Check the reservations portal.',
        unidentified: 'Availability cannot be matched to this trip. Check the reservations portal.',
        failed: 'Availability is temporarily unavailable. Check the reservations portal or reload to try again.',
        malformed: 'Availability could not be verified. Check the reservations portal or reload to try again.',
        timeout: 'Availability request timed out. Check the reservations portal or reload to try again.',
    };

    function validId(value) {
        return typeof value === 'string' && ID_PATTERN.test(value);
    }

    function record(value) {
        return value !== null && typeof value === 'object' && !Array.isArray(value);
    }

    function nonnegativeInteger(value) {
        return Number.isSafeInteger(value) && value >= 0;
    }

    function validRow(row) {
        if (!record(row) || !validId(row._id) ||
            !['code', 'name', 'resort'].every(field => typeof row[field] === 'string') ||
            typeof row.configured !== 'boolean' || typeof row.consistent !== 'boolean' ||
            !['capacity', 'reservedSeats', 'bookedSeats', 'remainingSeats'].every(field =>
                nonnegativeInteger(row[field])) ||
            row.capacity > 100000 || row.reservedSeats > 100000 || row.remainingSeats > 100000 ||
            row.configured !== (row.capacity > 0) ||
            row.remainingSeats !== Math.max(0, row.capacity - row.bookedSeats)) {
            return false;
        }
        // Even a success-shaped row cannot claim consistency for contradictory counters.
        const countersAgree = row.reservedSeats === row.bookedSeats && row.bookedSeats <= row.capacity;
        // False also covers raw corrupt fields/invalid reservations hidden by the safe DTO.
        return !row.consistent || countersAgree;
    }

    function rowsById(body) {
        if (!Array.isArray(body)) return null;
        const rows = new Map();
        const canonicalIds = new Set();
        for (const row of body) {
            if (!validRow(row) || canonicalIds.has(row._id.toLowerCase())) return null;
            canonicalIds.add(row._id.toLowerCase());
            // Deliberately match the exact validated ID, never a trip name/code or substring.
            rows.set(row._id, row);
        }
        return rows;
    }

    function setState(slot, state, message) {
        slot.element.setAttribute('data-availability-state', state);
        slot.status.textContent = message;
    }

    async function load(slots) {
        if (typeof fetch !== 'function' || typeof AbortController !== 'function') {
            slots.forEach(slot => setState(slot, 'failed', messages.failed));
            return;
        }
        const controller = new AbortController();
        let timer;
        let timedOut = false;
        // Bound both transport and JSON parsing, even when a transport ignores abort.
        const timeout = new Promise((resolve, reject) => {
            timer = setTimeout(() => {
                timedOut = true;
                controller.abort();
                reject(new Error('Availability timeout'));
            }, TIMEOUT_MS);
        });
        const operation = (async () => {
            const response = await fetch(ENDPOINT, {
                method: 'GET',
                headers: { Accept: 'application/json' },
                credentials: 'omit',
                cache: 'no-store',
                signal: controller.signal,
            });
            if (!response || response.status !== 200 || typeof response.json !== 'function') {
                throw new Error('Availability unavailable');
            }
            return response.json();
        })();
        try {
            const body = await Promise.race([operation, timeout]);
            const rows = rowsById(body);
            if (!rows) {
                slots.forEach(slot => setState(slot, 'malformed', messages.malformed));
                return;
            }
            slots.forEach(slot => {
                const row = rows.get(slot.id);
                if (!row) setState(slot, 'missing', messages.missing);
                else if (!row.consistent) setState(slot, 'inconsistent', messages.inconsistent);
                else if (!row.configured) setState(slot, 'unconfigured', messages.unconfigured);
                else if (row.remainingSeats === 0) setState(slot, 'full', messages.full);
                else setState(slot, 'available', `${row.remainingSeats} ${row.remainingSeats === 1 ? 'seat' : 'seats'} remaining.`);
            });
        } catch (error) {
            // Never insert API bodies, exception messages, or trip names into markup.
            slots.forEach(slot => setState(slot, timedOut ? 'timeout' : 'failed', timedOut ? messages.timeout : messages.failed));
        } finally {
            clearTimeout(timer);
        }
    }

    function start() {
        const slots = [];
        document.querySelectorAll('.trip-availability').forEach(element => {
            const id = element.getAttribute('data-trip-id');
            const link = element.querySelector('.trip-reservation-link');
            const status = element.querySelector('.trip-availability-status');
            // Set href from a constant origin and a strictly validated ID only.
            if (link) link.setAttribute('href', validId(id) ? `${PORTAL}?tripId=${id}` : PORTAL);
            if (!status) return;
            const slot = { element, status, id };
            if (!validId(id)) setState(slot, 'unidentified', messages.unidentified);
            else {
                setState(slot, 'loading', messages.loading);
                slots.push(slot);
            }
        });
        if (slots.length) void load(slots);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
}());
