'use strict';

const { priceToCents, validateSearchInput, validateSearch } = require('../app_api/validation/search');
const {
  compareBestFirst, compareWorstFirst, createRecommendationSelector,
  recommendTrips, recommendTripsFromCursor
} = require('../app_api/services/trip-recommendations');

const baseTrip = Object.freeze({
  _id: '000000000000000000000001', code: 'REEF2021', name: 'Gale Reef',
  length: '4 nights / 5 days', start: '2021-02-14T08:00:00.000Z',
  resort: 'Emerald Bay', perPerson: '799.00', image: 'reef1.jpg',
  description: '<p>Original trip description.</p>'
});
const trip = overrides => ({ ...baseTrip, ...overrides });
const searchCriteria = (destination = '', maxPrice = '') => ({ destination, maxPrice });

// Independent test-only full-sort oracle. BigInt rational arithmetic avoids
// sharing production cent conversion, filtering, comparators, or heap code.
function fullSortOracle(records, criteria) {
  function cents(value) {
    if (typeof value !== 'string' || !/^[0-9]{1,7}(\.[0-9]{1,2})?$/.test(value) || value.includes('\n')) return null;
    const pieces = value.split('.');
    const result = BigInt(pieces[0]) * 100n + BigInt(((pieces[1] || '') + '00').slice(0, 2));
    return result > 0n ? result : null;
  }
  const budget = criteria.maxPrice ? cents(criteria.maxPrice) : null;
  const query = criteria.destination.trim().toLowerCase();
  const matches = [];
  for (const record of records) {
    const price = cents(record.perPerson);
    if (record.active === false || price === null || (budget !== null && price > budget)) continue;
    const fields = ['name', 'resort'].map(key => typeof record[key] === 'string' ? record[key].trim().toLowerCase() : '');
    if (query && !fields.some(field => field.indexOf(query) !== -1)) continue;
    const destination = query ? (fields.includes(query) ? 60 : 40) : 0;
    const budgetPoints = budget === null ? 0 : Number((40n * (budget - price)) / budget);
    matches.push({ record, price, score: destination + budgetPoints, breakdown: { destination, budget: budgetPoints } });
  }
  matches.sort((left, right) => {
    if (left.score !== right.score) return right.score - left.score;
    if (left.price !== right.price) return left.price < right.price ? -1 : 1;
    for (const field of ['code', '_id']) {
      const a = String(left.record[field] == null ? '' : left.record[field]);
      const b = String(right.record[field] == null ? '' : right.record[field]);
      if (a !== b) return a < b ? -1 : 1;
    }
    return 0;
  });
  const fields = ['_id', 'code', 'name', 'length', 'start', 'resort', 'perPerson', 'image', 'description'];
  return {
    criteria: { ...criteria }, matchedCount: matches.length, limit: 3,
    trips: matches.slice(0, 3).map(match => ({
      ...Object.fromEntries(fields.filter(field => Object.prototype.hasOwnProperty.call(match.record, field)).map(field => [field, match.record[field]])),
      recommendationScore: match.score, scoreBreakdown: match.breakdown
    }))
  };
}

function* permutations(values) {
  if (values.length === 0) { yield []; return; }
  for (let index = 0; index < values.length; index += 1) {
    for (const rest of permutations(values.filter((value, position) => position !== index))) {
      yield [values[index], ...rest];
    }
  }
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return bound => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % bound;
  };
}

function seededTrips(seed, count) {
  const random = seededRandom(seed);
  const names = ['Gale Reef', '  REEF  ', 'Sunrise Cove', 'Reef.*', 'Lagoon [Bay]', 'REEF Retreat'];
  const resorts = ['Emerald Bay', 'Reef', 'Coral Reef Resort', 'Sandy Cove', 'Literal .* Bay'];
  const invalid = ['0', '-1.00', '$1.00', '1e3', '1.001', '10000000', 42, null, '1.00\n'];
  return Array.from({ length: count }, (_, index) => {
    const price = 1 + random(999999999);
    const record = trip({
      _id: index.toString(16).padStart(24, '0'), code: `T${random(30).toString().padStart(2, '0')}`,
      name: names[random(names.length)], resort: resorts[random(resorts.length)],
      perPerson: `${Math.floor(price / 100)}.${String(price % 100).padStart(2, '0')}`
    });
    if (random(9) === 0) record.perPerson = invalid[random(invalid.length)];
    if (random(5) === 0) record.active = false;
    else if (random(2) === 0) record.active = true;
    return record;
  });
}

describe('Search input and integer cents', () => {
  test.each([
    ['0.01', 1], ['1', 100], ['1.1', 110], ['1.10', 110], ['0.29', 29],
    ['19.99', 1999], ['0001.50', 150], ['9999999.99', 999999999]
  ])('decimal splitting converts %s to exactly %i cents', (value, expected) => {
    expect(priceToCents(value)).toBe(expected);
  });

  test.each(['0', '0.00', '0000000.00', '-1', '+1', '.50', '1.', '1.001', '1e3', '$100',
    '1,000', '10000000', '1.00\n', ' 1.00', '1.00 ', '', null, undefined, 1, [], {}])('invalid stored monetary value %p is rejected', value => {
    expect(priceToCents(value)).toBeNull();
  });

  test('optional strings are trimmed and blanks mean absent', () => {
    expect(validateSearchInput({}).value).toEqual(searchCriteria());
    expect(validateSearchInput({ destination: '  Gale Reef  ', maxPrice: ' 001000.50 ' })).toEqual({
      value: searchCriteria('Gale Reef', '001000.50'), errors: {}
    });
    expect(validateSearchInput({ destination: '   ', maxPrice: '\t ' }).value).toEqual(searchCriteria());
    expect(validateSearchInput({ destination: 'a'.repeat(120) }).errors).toEqual({});
    // Special regex characters remain literal data, not rejected or interpreted.
    expect(validateSearchInput({ destination: 'Reef.* [Bay] ($ne)' }).errors).toEqual({});
  });

  test.each([
    ['destination', ['reef']], ['destination', { $ne: null }], ['destination', 3], ['destination', null],
    ['destination', undefined], ['destination', 'a'.repeat(121)], ['destination', '<b>reef</b>'],
    ['destination', 'reef\u0000'], ['destination', '\nreef'], ['destination', 'reef\u0085'],
    ['maxPrice', ['100']], ['maxPrice', { $gt: 0 }], ['maxPrice', 100], ['maxPrice', null],
    ['maxPrice', '0'], ['maxPrice', '1.001'], ['maxPrice', '10000000'], ['maxPrice', '$100'],
    ['maxPrice', '1e3'], ['maxPrice', '1,000'], ['maxPrice', '+1'], ['maxPrice', '.1']
  ])('invalid scalar/format %s=%p has a field error', (field, value) => {
    const result = validateSearchInput({ [field]: value });
    expect(result.errors).toHaveProperty(field);
  });

  test.each(['limit', 'search', 'active', '$where', 'destination[$regex]'])('unknown criterion %s is rejected', key => {
    expect(validateSearchInput({ [key]: 'anything' }).errors).toHaveProperty([key]);
  });

  test('unknown __proto__ is a safe JSON error key', () => {
    const result = validateSearchInput(JSON.parse('{"__proto__":"bad"}'));
    expect(Object.prototype.hasOwnProperty.call(result.errors, '__proto__')).toBe(true);
    expect(JSON.parse(JSON.stringify(result.errors))['__proto__']).toBe('Unknown search criterion.');
    expect({}.polluted).toBeUndefined();
  });

  test.each([null, undefined, 'reef', [], 5])('invalid query container %p is rejected', query => {
    expect(validateSearchInput(query).errors).toHaveProperty('query');
  });

  test('middleware passes only validated criteria and emits predictable JSON errors', () => {
    const req = { query: { destination: ' Reef ', maxPrice: '100.00' } };
    const next = jest.fn();
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    validateSearch(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.searchCriteria).toEqual(searchCriteria('Reef', '100.00'));
    next.mockClear();
    validateSearch({ query: { destination: ['Reef', 'Bay'] } }, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: 'Invalid search criteria.', errors: { destination: expect.any(String) } });
  });

  test('middleware reads raw keys that Express may discard and rejects repeated blank values', () => {
    for (const url of ['/api/trips/search?__proto__=bad', '/api/trips/search?destination=&destination=&destination=']) {
      const next = jest.fn();
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
      validateSearch({ originalUrl: url, query: {} }, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
      expect(Object.keys(res.json.mock.calls[0][0].errors)).toHaveLength(1);
    }
    expect({}.polluted).toBeUndefined();
  });

  test('raw URL fallback decodes literal text without operators or regular expressions', () => {
    const req = { url: '/api/trips/search?destination=Reef%2B.*&maxPrice=100.00' };
    const next = jest.fn();
    validateSearch(req, {}, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(req.searchCriteria).toEqual(searchCriteria('Reef+.*', '100.00'));
    const withoutQuery = { originalUrl: '/api/trips/search' };
    validateSearch(withoutQuery, {}, next);
    expect(withoutQuery.searchCriteria).toEqual(searchCriteria());
  });
});

describe('Eligibility, deterministic scoring, and response fields', () => {
  test('empty, single and two matches return zero/fewer than three without padding', () => {
    expect(recommendTrips([], searchCriteria())).toEqual({ criteria: searchCriteria(), matchedCount: 0, limit: 3, trips: [] });
    const one = recommendTrips([baseTrip], searchCriteria());
    expect(one.matchedCount).toBe(1);
    expect(one.trips).toHaveLength(1);
    expect(one.trips[0].recommendationScore).toBe(0);
    const two = recommendTrips([baseTrip, trip({ code: 'SECOND', perPerson: '900' })], searchCriteria());
    expect(two.matchedCount).toBe(2);
    expect(two.trips).toHaveLength(2);
  });

  test('legacy 2021 dates and missing active remain eligible; explicit false is excluded', () => {
    const records = [baseTrip, trip({ code: 'ACTIVE', active: true }), trip({ code: 'INACTIVE', active: false }), trip({ code: 'NULL', active: null })];
    const result = recommendTrips(records, searchCriteria('Gale Reef'));
    expect(result.matchedCount).toBe(3);
    expect(result.trips.map(record => record.code)).toEqual(['ACTIVE', 'NULL', 'REEF2021']);
    expect(result.trips.every(record => record.start.startsWith('2021'))).toBe(true);
    expect(result.trips.every(record => !Object.prototype.hasOwnProperty.call(record, 'active'))).toBe(true);
  });

  test('name or resort exact normalized match earns 60, substring earns 40, unrelated excluded', () => {
    const result = recommendTrips([
      trip({ code: 'NAME', name: '  REEF  ' }),
      trip({ code: 'RESORT', name: 'Island', resort: ' reef ' }),
      trip({ code: 'SUBSTRING', name: 'Coral Reef Retreat' }),
      trip({ code: 'MISS', name: 'Island', resort: 'Bay' })
    ], searchCriteria('ReEf'));
    expect(result.matchedCount).toBe(3);
    expect(result.trips.map(record => [record.code, record.scoreBreakdown])).toEqual([
      ['NAME', { destination: 60, budget: 0 }], ['RESORT', { destination: 60, budget: 0 }],
      ['SUBSTRING', { destination: 40, budget: 0 }]
    ]);
  });

  test('regex metacharacters are literal substrings', () => {
    const records = [trip({ code: 'LITERAL', name: 'Reef.* Retreat' }), trip({ code: 'ORDINARY', name: 'Reef Retreat' })];
    expect(recommendTrips(records, searchCriteria('.*')).trips.map(record => record.code)).toEqual(['LITERAL']);
    expect(recommendTrips(records, searchCriteria('[Bay]')).trips).toEqual([]);
  });

  test.each([
    ['0.01', '0.01', 0], ['0.01', '1.00', 39], ['0.29', '0.30', 1],
    ['0.29', '0.40', 11], ['2.01', '2.68', 10], ['24.99', '100', 30],
    ['25.00', '100', 30], ['25.01', '100', 29], ['99.99', '100', 0],
    ['100.00', '100', 0], ['0001.50', '2.00', 10], ['0.01', '9999999.99', 39],
    ['9999999.99', '9999999.99', 0]
  ])('budget points for price %s and maximum %s are exactly %i', (price, maxPrice, points) => {
    const result = recommendTrips([trip({ perPerson: price })], searchCriteria('Gale Reef', maxPrice));
    expect(result.trips[0]).toMatchObject({
      perPerson: price, recommendationScore: 60 + points,
      scoreBreakdown: { destination: 60, budget: points }
    });
  });

  test('budget eligibility is inclusive and score prioritizes exact destination before savings', () => {
    const records = [
      trip({ code: 'EXACT', name: 'Reef', perPerson: '100.00' }),
      trip({ code: 'SUB', name: 'Reef Retreat', perPerson: '50.01' }),
      trip({ code: 'OVER', name: 'Reef', perPerson: '100.01' })
    ];
    const result = recommendTrips(records, searchCriteria('Reef', '100'));
    expect(result.matchedCount).toBe(2);
    expect(result.trips.map(record => [record.code, record.recommendationScore])).toEqual([['EXACT', 60], ['SUB', 59]]);
  });

  test('malformed stored prices are skipped even without a budget', () => {
    const malformed = ['0', '-1', '$1', '1e3', '1.001', '10000000', 100, {}, undefined, '1.00\n'];
    const result = recommendTrips([baseTrip, ...malformed.map((perPerson, index) => trip({ code: `BAD${index}`, perPerson }))], searchCriteria());
    expect(result.matchedCount).toBe(1);
    expect(result.trips.map(record => record.code)).toEqual(['REEF2021']);
    expect(recommendTrips([null, undefined, 1], searchCriteria()).matchedCount).toBe(0);
  });

  test('public JSON shape does not leak heap price, active, version or arbitrary stored fields', () => {
    const result = recommendTrips([trip({ active: true, __v: 99, internalNote: 'private' })], searchCriteria());
    expect(Object.keys(result)).toEqual(['criteria', 'matchedCount', 'limit', 'trips']);
    expect(Object.keys(result.trips[0]).sort()).toEqual([
      '_id', 'code', 'description', 'image', 'length', 'name', 'perPerson',
      'recommendationScore', 'resort', 'scoreBreakdown', 'start'
    ].sort());
    expect(result.trips[0].description).toBe(baseTrip.description);
    expect(result.trips[0].scoreBreakdown).toEqual({ destination: 0, budget: 0 });
  });

  test('default criteria and missing public fields are handled without inventing fields', () => {
    const record = { code: 'MINIMAL', perPerson: '1.00' };
    expect(recommendTrips([record])).toEqual({
      criteria: searchCriteria(), matchedCount: 1, limit: 3,
      trips: [{ ...record, recommendationScore: 0, scoreBreakdown: { destination: 0, budget: 0 } }]
    });
    expect(createRecommendationSelector({}).result()).toEqual({
      criteria: searchCriteria(), matchedCount: 0, limit: 3, trips: []
    });
  });

  test('malformed stored text does not crash literal matching in the other field', () => {
    const result = recommendTrips([
      trip({ code: 'RESORT', name: 42, resort: 'Reef' }),
      trip({ code: 'NAME', name: 'Reef', resort: null }),
      trip({ code: 'MISS', name: null, resort: ['Reef'] })
    ], searchCriteria('reef'));
    expect(result.matchedCount).toBe(2);
    expect(result.trips.map(record => record.code)).toEqual(['NAME', 'RESORT']);
  });

  test('selector has at most k=3 state and counts all matches from a generator', () => {
    const selector = createRecommendationSelector(searchCriteria('', '1000'));
    function* records() {
      for (let index = 1; index <= 1000; index += 1) yield trip({ code: `T${index}`, perPerson: String(index) });
    }
    for (const record of records()) {
      selector.consider(record);
      expect(selector.size).toBeLessThanOrEqual(3);
    }
    const result = selector.result();
    expect(selector.size).toBe(3);
    expect(result.matchedCount).toBe(1000);
    expect(result.trips.map(record => record.perPerson)).toEqual(['1', '2', '3']);
  });

  test('pure calls do not mutate records/criteria or expose mutable score state', () => {
    const records = Object.freeze([Object.freeze(trip({ active: true })), Object.freeze(trip({ code: 'OTHER' }))]);
    const criteria = Object.freeze(searchCriteria('reef', '1000'));
    const before = JSON.stringify({ records, criteria });
    const selector = createRecommendationSelector(criteria);
    records.forEach(record => selector.consider(record));
    const first = selector.result();
    first.criteria.destination = 'mutated';
    first.trips[0].scoreBreakdown.budget = -1;
    first.trips[0].name = 'mutated';
    expect(selector.result()).toEqual(fullSortOracle(records, criteria));
    expect(JSON.stringify({ records, criteria })).toBe(before);
  });

  test('a malformed internal maximum is rejected rather than silently disabling eligibility', () => {
    expect(() => createRecommendationSelector(searchCriteria('', '$100'))).toThrow(TypeError);
  });

  test('async cursor-like iterable processes one pass and propagates stream failures', async () => {
    let visited = 0;
    async function* cursor() {
      for (const record of [baseTrip, trip({ code: 'SECOND', perPerson: '500' })]) {
        visited += 1;
        yield record;
      }
    }
    const result = await recommendTripsFromCursor(cursor(), searchCriteria('', '1000'));
    expect(visited).toBe(2);
    expect(result).toEqual(fullSortOracle([baseTrip, trip({ code: 'SECOND', perPerson: '500' })], searchCriteria('', '1000')));
    async function* failedCursor() { yield baseTrip; throw new Error('Fixture cursor failure'); }
    await expect(recommendTripsFromCursor(failedCursor(), searchCriteria())).rejects.toThrow('Fixture cursor failure');
  });
});

describe('Total ordering and independent full-sort comparison', () => {
  const ties = [
    trip({ _id: '04', code: 'B', perPerson: '100.00' }),
    trip({ _id: '03', code: 'A', perPerson: '100' }),
    trip({ _id: '02', code: 'A', perPerson: '100.0' }),
    trip({ _id: '01', code: 'Z', perPerson: '99.99' })
  ];

  test.each([searchCriteria(), searchCriteria('Gale Reef'), searchCriteria('Gale Reef', '101')])('all equal-score permutations use price, code and ID ties for %p', criteria => {
    const expected = fullSortOracle(ties, criteria);
    expect(expected.trips.map(record => record._id)).toEqual(['01', '02', '03']);
    for (const records of permutations(ties)) {
      expect(recommendTrips(records, criteria)).toEqual(expected);
    }
  });

  test('lexical comparison is deterministic and case-sensitive, not locale dependent', () => {
    const result = recommendTrips(['a', 'B', 'A', 'b'].map(code => trip({ code })), searchCriteria());
    expect(result.trips.map(record => record.code)).toEqual(['A', 'B', 'a']);
  });

  test('tie comparison handles missing iterable identifiers as empty lexical strings', () => {
    const candidate = record => ({ trip: record, priceCents: 100, recommendationScore: 0 });
    expect(compareBestFirst(candidate({}), candidate({ code: 'A' }))).toBeLessThan(0);
    expect(compareBestFirst(candidate({ code: 'A' }), candidate({}))).toBeGreaterThan(0);
    expect(compareBestFirst(candidate({ code: 'A', _id: null }), candidate({ code: 'A', _id: '01' }))).toBeLessThan(0);
    expect(compareBestFirst(candidate({ code: 'A', _id: '01' }), candidate({ code: 'A', _id: null }))).toBeGreaterThan(0);
  });

  test('best-first and worst-first comparators are exact inverses on each tie level', () => {
    const candidates = [
      { trip: trip({ code: 'A', _id: '01' }), priceCents: 100, recommendationScore: 80 },
      { trip: trip({ code: 'A', _id: '01' }), priceCents: 100, recommendationScore: 60 },
      { trip: trip({ code: 'A', _id: '01' }), priceCents: 101, recommendationScore: 60 },
      { trip: trip({ code: 'B', _id: '01' }), priceCents: 101, recommendationScore: 60 },
      { trip: trip({ code: 'B', _id: '02' }), priceCents: 101, recommendationScore: 60 }
    ];
    for (let left = 0; left < candidates.length; left += 1) {
      for (let right = 0; right < candidates.length; right += 1) {
        expect(compareWorstFirst(candidates[left], candidates[right])).toBe(-compareBestFirst(candidates[left], candidates[right]));
        if (left < right) expect(compareBestFirst(candidates[left], candidates[right])).toBeLessThan(0);
      }
    }
  });

  test.each([0x499, 0xc0ffee, 123456789])('seed %i matches an independent full-sort oracle and shuffled arrival order', seed => {
    const records = seededTrips(seed, 1500);
    const criteriaList = [
      searchCriteria(), searchCriteria('reef'), searchCriteria('ReEf', '5000000.00'),
      searchCriteria('.*', '9999999.99'), searchCriteria('Bay', '1000000'),
      searchCriteria('no matches', '1000'), searchCriteria('', '0.01')
    ];
    const random = seededRandom(seed ^ 0x1234);
    const shuffled = records.slice();
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const other = random(index + 1);
      [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
    }
    for (const criteria of criteriaList) {
      const expected = fullSortOracle(records, criteria);
      expect(recommendTrips(records, criteria)).toEqual(expected);
      expect(recommendTrips(shuffled, criteria)).toEqual(expected);
      expect(recommendTrips(records.slice().reverse(), criteria)).toEqual(expected);
    }
  });
});
