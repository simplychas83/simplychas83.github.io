'use strict';

const BoundedMinHeap = require('../algorithms/min-heap');
const { priceToCents } = require('../validation/search');

const RECOMMENDATION_LIMIT = 3;
const PUBLIC_TRIP_FIELDS = Object.freeze([
  '_id', 'code', 'name', 'length', 'start', 'resort', 'perPerson', 'image', 'description'
]);

function normalizeText(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function compareText(left, right) {
  const a = String(left == null ? '' : left);
  const b = String(right == null ? '' : right);
  return a < b ? -1 : a > b ? 1 : 0;
}

// Negative means left is better: score, integer price, code, then document ID.
function compareBestFirst(left, right) {
  return right.recommendationScore - left.recommendationScore ||
    left.priceCents - right.priceCents ||
    compareText(left.trip.code, right.trip.code) ||
    compareText(left.trip._id, right.trip._id);
}

// The min-heap must expose the worst retained trip, the exact inverse order.
function compareWorstFirst(left, right) {
  return -compareBestFirst(left, right);
}

/** Pure selector; criteria must already have passed validateSearchInput. */
function createRecommendationSelector(criteria = { destination: '', maxPrice: '' }) {
  const publicCriteria = { destination: criteria.destination || '', maxPrice: criteria.maxPrice || '' };
  const destination = normalizeText(publicCriteria.destination);
  const maxPriceCents = publicCriteria.maxPrice ? priceToCents(publicCriteria.maxPrice) : null;
  if (publicCriteria.maxPrice && maxPriceCents === null) {
    throw new TypeError('Recommendation criteria require a valid positive maximum price.');
  }
  const heap = new BoundedMinHeap(RECOMMENDATION_LIMIT, compareWorstFirst);
  let matchedCount = 0;

  function consider(trip) {
    // No date restriction: the original 2021 fixtures remain searchable.
    // Only explicit false is inactive; a missing legacy active field is eligible.
    if (!trip || typeof trip !== 'object' || trip.active === false) return false;
    const priceCents = priceToCents(trip.perPerson);
    if (priceCents === null || (maxPriceCents !== null && priceCents > maxPriceCents)) return false;

    let destinationPoints = 0;
    if (destination) {
      const name = normalizeText(trip.name);
      const resort = normalizeText(trip.resort);
      // includes is literal: the user never supplies a regular expression or Mongo operator.
      if (!name.includes(destination) && !resort.includes(destination)) return false;
      destinationPoints = name === destination || resort === destination ? 60 : 40;
    }
    const budgetPoints = maxPriceCents === null ? 0 :
      Math.floor(40 * (maxPriceCents - priceCents) / maxPriceCents);
    matchedCount += 1;
    heap.offer({
      trip, priceCents, recommendationScore: destinationPoints + budgetPoints,
      scoreBreakdown: { destination: destinationPoints, budget: budgetPoints }
    });
    return true;
  }

  function result() {
    const trips = heap.toArray().sort(compareBestFirst).map(candidate => {
      const publicTrip = {};
      for (const field of PUBLIC_TRIP_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(candidate.trip, field)) publicTrip[field] = candidate.trip[field];
      }
      return {
        ...publicTrip, recommendationScore: candidate.recommendationScore,
        scoreBreakdown: { ...candidate.scoreBreakdown }
      };
    });
    return { criteria: { ...publicCriteria }, matchedCount, limit: RECOMMENDATION_LIMIT, trips };
  }

  return { consider, result, get size() { return heap.size; } };
}

function recommendTrips(iterable, criteria) {
  const selector = createRecommendationSelector(criteria);
  for (const trip of iterable) selector.consider(trip);
  return selector.result();
}

async function recommendTripsFromCursor(cursor, criteria) {
  const selector = createRecommendationSelector(criteria);
  for await (const trip of cursor) selector.consider(trip);
  return selector.result();
}

// Scan n records; m eligible candidates take O(m log k) selection and O(k log k)
// final ordering. Ranking state is O(k), in addition to cursor batches/output.
module.exports = {
  RECOMMENDATION_LIMIT, PUBLIC_TRIP_FIELDS, compareBestFirst, compareWorstFirst,
  createRecommendationSelector, recommendTrips, recommendTripsFromCursor
};
