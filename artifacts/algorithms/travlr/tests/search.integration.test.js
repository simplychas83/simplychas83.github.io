'use strict';

// These safeguards precede app import. No user .env or real database is read.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'isolated-search-test-signing-secret-not-for-real-use';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/never_connect_search_tests';
jest.mock('dotenv', () => ({ config: jest.fn(() => ({ parsed: {} })) }));

const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../app');
const Trip = require('../app_api/models/travlr');
const User = require('../app_api/models/user');

const DATABASE_NAME = 'travlr_recommendation_tests';
const fixture = {
  code: 'GALR2021', name: 'Gale Reef', length: '4 nights / 5 days',
  start: new Date('2021-02-14T08:00:00Z'), resort: 'Emerald Bay',
  perPerson: '799.00', image: 'reef1.jpg',
  description: '<p>First safe paragraph.</p><p>Second safe paragraph.</p>'
};
let memoryServer;
let isolatedUri;
let customerToken;
let adminToken;

function assertIsolatedDatabase() {
  if (process.env.NODE_ENV !== 'test' || !memoryServer || !memoryServer.instanceInfo ||
      isolatedUri !== memoryServer.getUri(DATABASE_NAME) ||
      mongoose.connection.name !== DATABASE_NAME ||
      mongoose.connection.host !== '127.0.0.1' ||
      mongoose.connection.port !== memoryServer.instanceInfo.port ||
      mongoose.connection.readyState !== 1) {
    throw new Error('Refusing fixture access outside the exact isolated search memory database.');
  }
}

async function clearTrips() {
  assertIsolatedDatabase();
  await Trip.collection.deleteMany({});
}

async function insertRawTrips(records) {
  assertIsolatedDatabase();
  return Trip.collection.insertMany(records.map(record => ({ ...fixture, ...record })));
}

async function snapshot() {
  assertIsolatedDatabase();
  return JSON.stringify({
    trips: await Trip.collection.find({}).sort({ _id: 1 }).toArray(),
    users: await User.collection.find({}).sort({ _id: 1 }).toArray()
  });
}

function assertJsonError(response, status) {
  expect(response.status).toBe(status);
  expect(response.headers['content-type']).toMatch(/application\/json/);
  expect(typeof response.body.message).toBe('string');
  expect(response.body.message.length).toBeGreaterThan(0);
  expect(response.body).not.toHaveProperty('stack');
}

beforeAll(async () => {
  expect(process.env.NODE_ENV).toBe('test');
  expect(require('dotenv').config).toHaveBeenCalled(); // Mock blocked .env file loading.
  expect(mongoose.connection.readyState).toBe(0); // App import never auto-connects.
  memoryServer = await MongoMemoryServer.create();
  isolatedUri = memoryServer.getUri(DATABASE_NAME);
  const parsed = new URL(isolatedUri);
  if (parsed.hostname !== '127.0.0.1' || parsed.pathname !== `/${DATABASE_NAME}` ||
      Number(parsed.port) !== memoryServer.instanceInfo.port) {
    throw new Error('Refusing an unexpected test database URI.');
  }
  await mongoose.connect(isolatedUri);
  await Promise.all([Trip.init(), User.init()]);
  mongoose.set('bufferCommands', false);
  customerToken = jwt.sign({ email: 'fixture-customer@example.com', role: 'customer' }, process.env.JWT_SECRET, { expiresIn: '1h' });
  adminToken = jwt.sign({ email: 'fixture-admin@example.com', role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
});

beforeEach(async () => {
  assertIsolatedDatabase();
  await Promise.all([Trip.collection.deleteMany({}), User.collection.deleteMany({})]);
  await User.collection.insertMany([
    { name: 'Fixture Customer', email: 'fixture-customer@example.com', role: 'customer', hash: 'unchanged-fixture-hash', salt: 'unchanged-fixture-salt' },
    { name: 'Fixture Admin', email: 'fixture-admin@example.com', role: 'admin', hash: 'unchanged-admin-hash', salt: 'unchanged-admin-salt' }
  ]);
  await insertRawTrips([{}]);
});

afterEach(() => jest.restoreAllMocks());

afterAll(async () => {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

describe('Public recommendation search over a real lean cursor', () => {
  test('public JSON shape includes criteria, match count and scores, not internal fields', async () => {
    const before = await snapshot();
    const response = await request(app).get('/api/trips/search').query({ destination: '  gale REEF  ', maxPrice: ' 1000.00 ' });
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({
      criteria: { destination: 'gale REEF', maxPrice: '1000.00' }, matchedCount: 1, limit: 3,
      trips: [{
        ...fixture, _id: expect.any(String), start: '2021-02-14T08:00:00.000Z',
        recommendationScore: 68, scoreBreakdown: { destination: 60, budget: 8 }
      }]
    });
    expect(await snapshot()).toBe(before);
  });

  test('controller uses a fixed query and real lean cursor with bounded batches, then closes it', async () => {
    const originalCursor = mongoose.Query.prototype.cursor;
    const visited = [];
    const cursorSpy = jest.spyOn(mongoose.Query.prototype, 'cursor').mockImplementation(function(options) {
      expect(this.getFilter()).toEqual({}); // No query text or Mongo operators enter the database query.
      expect(this.mongooseOptions().lean).toBe(true);
      expect(this.projection().active).toBe(1); // Legacy raw inactive documents are visible.
      expect(options).toEqual({ batchSize: 100 });
      const cursor = originalCursor.call(this, options);
      const closeSpy = jest.spyOn(cursor, 'close');
      visited.push({ cursor, closeSpy });
      return cursor;
    });
    const response = await request(app).get('/api/trips/search').query({ destination: 'Reef' });
    expect(response.status).toBe(200);
    expect(cursorSpy).toHaveBeenCalledTimes(1);
    expect(visited[0].closeSpy).toHaveBeenCalled();
    expect(visited[0].cursor.constructor.name).toBe('QueryCursor');
  });

  test('counts all matches across more than one cursor batch but returns only the best three', async () => {
    await clearTrips();
    await insertRawTrips(Array.from({ length: 225 }, (_, index) => ({
      code: `T${String(index + 1).padStart(3, '0')}`, perPerson: `${index + 1}.00`
    })));
    const before = await snapshot();
    const response = await request(app).get('/api/trips/search').query({ destination: 'Reef', maxPrice: '225.00' });
    expect(response.status).toBe(200);
    expect(response.body.matchedCount).toBe(225);
    expect(response.body.limit).toBe(3);
    expect(response.body.trips.map(record => record.code)).toEqual(['T001', 'T002', 'T003']);
    expect(response.body.trips.map(record => record.scoreBreakdown)).toEqual([
      { destination: 40, budget: 39 }, { destination: 40, budget: 39 }, { destination: 40, budget: 39 }
    ]);
    expect(await snapshot()).toBe(before);
  });

  test('inactive raw documents excluded; legacy missing active and 2021 start remain eligible', async () => {
    await clearTrips();
    await insertRawTrips([
      { code: 'LEGACY', perPerson: '100.00' },
      { code: 'ACTIVE', active: true, perPerson: '200.00', privateNote: 'not public', __v: 44 },
      { code: 'INACTIVE', active: false, perPerson: '0.01' }
    ]);
    expect(Trip.schema.path('active')).toBeUndefined();
    const before = await snapshot();
    const response = await request(app).get('/api/trips/search');
    expect(response.status).toBe(200);
    expect(response.body.matchedCount).toBe(2);
    expect(response.body.trips.map(record => record.code)).toEqual(['LEGACY', 'ACTIVE']);
    expect(response.body.trips.every(record => record.start.startsWith('2021'))).toBe(true);
    for (const record of response.body.trips) {
      expect(record).not.toHaveProperty('active');
      expect(record).not.toHaveProperty('privateNote');
      expect(record).not.toHaveProperty('__v');
      expect(record).not.toHaveProperty('priceCents');
    }
    expect(await snapshot()).toBe(before);
    const browse = await request(app).get('/api/trips');
    expect(browse.status).toBe(200);
    expect(Array.isArray(browse.body)).toBe(true);
    expect(browse.body).toHaveLength(3); // Search eligibility does not alter the original browse contract.
  });

  test('empty database and no matches return valid zero-result envelopes', async () => {
    const absent = await request(app).get('/api/trips/search').query({ destination: 'Not a resort' });
    expect(absent.status).toBe(200);
    expect(absent.body).toEqual({ criteria: { destination: 'Not a resort', maxPrice: '' }, matchedCount: 0, limit: 3, trips: [] });
    await clearTrips();
    const before = await snapshot();
    const empty = await request(app).get('/api/trips/search');
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({ criteria: { destination: '', maxPrice: '' }, matchedCount: 0, limit: 3, trips: [] });
    expect(await snapshot()).toBe(before);
  });

  test('fewer than three results are not padded and price equality is eligible to the cent', async () => {
    await clearTrips();
    await insertRawTrips([
      { code: 'EXACT', name: 'Reef', perPerson: '0.30' },
      { code: 'LOWER', name: 'Reef', perPerson: '0.29' },
      { code: 'OVER', name: 'Reef', perPerson: '0.31' }
    ]);
    const response = await request(app).get('/api/trips/search').query({ destination: 'reef', maxPrice: '0.30' });
    expect(response.status).toBe(200);
    expect(response.body.matchedCount).toBe(2);
    expect(response.body.trips.map(record => [record.code, record.recommendationScore])).toEqual([['LOWER', 61], ['EXACT', 60]]);
    const single = await request(app).get('/api/trips/search').query({ maxPrice: '0.29' });
    expect(single.body.matchedCount).toBe(1);
    expect(single.body.trips).toHaveLength(1);
  });

  test('malformed stored prices are skipped read-only even with no budget', async () => {
    await clearTrips();
    await insertRawTrips([
      { code: 'GOOD', perPerson: '0001.50' },
      ...['0', '-1', '$100', '1e3', '1.001', '10000000', '1.00\n', 100, null].map((perPerson, index) => ({ code: `BAD${index}`, perPerson })),
      { code: 'MISSING', perPerson: undefined }
    ]);
    const before = await snapshot();
    for (const query of [{}, { maxPrice: '100' }]) {
      const response = await request(app).get('/api/trips/search').query(query);
      expect(response.status).toBe(200);
      expect(response.body.matchedCount).toBe(1);
      expect(response.body.trips[0].code).toBe('GOOD');
      expect(response.body.trips[0].perPerson).toBe('0001.50');
    }
    expect(await snapshot()).toBe(before);
  });

  test('regex metacharacters and operator-looking text match only literal name/resort strings', async () => {
    await insertRawTrips([
      { code: 'LITERAL', name: 'Reef.* Retreat', resort: 'Lagoon [Bay]' },
      { code: 'OPERATOR', name: 'Literal $ne Resort', resort: 'Quiet Island' }
    ]);
    const before = await snapshot();
    for (const [destination, code] of [['.*', 'LITERAL'], ['[Bay]', 'LITERAL'], ['$ne', 'OPERATOR']]) {
      const response = await request(app).get('/api/trips/search').query({ destination });
      expect(response.status).toBe(200);
      expect(response.body.matchedCount).toBe(1);
      expect(response.body.trips.map(record => record.code)).toEqual([code]);
    }
    expect(await snapshot()).toBe(before);
  });

  test('equal-score ties remain deterministic across raw database insertion orders', async () => {
    const records = [
      { _id: new mongoose.Types.ObjectId('000000000000000000000004'), code: 'B', perPerson: '100.00' },
      { _id: new mongoose.Types.ObjectId('000000000000000000000003'), code: 'A', perPerson: '100' },
      { _id: new mongoose.Types.ObjectId('000000000000000000000002'), code: 'A', perPerson: '100.0' },
      { _id: new mongoose.Types.ObjectId('000000000000000000000001'), code: 'Z', perPerson: '99.99' }
    ];
    const orders = [records, records.slice().reverse(), [records[2], records[0], records[3], records[1]]];
    for (const order of orders) {
      await clearTrips();
      await insertRawTrips(order);
      const response = await request(app).get('/api/trips/search').query({ destination: 'Gale Reef' });
      expect(response.status).toBe(200);
      expect(response.body.matchedCount).toBe(4);
      expect(response.body.trips.map(record => record._id)).toEqual([
        '000000000000000000000001', '000000000000000000000002', '000000000000000000000003'
      ]);
    }
  });

  test('search route is not consumed as a trip code and other code reads retain Trip[]', async () => {
    await insertRawTrips([{ code: 'search', name: 'Search named trip', perPerson: '900' }]);
    const search = await request(app).get('/api/trips/search');
    expect(search.status).toBe(200);
    expect(Array.isArray(search.body)).toBe(false);
    expect(search.body.matchedCount).toBe(2);
    const code = await request(app).get(`/api/trips/${fixture.code}`);
    expect(code.status).toBe(200);
    expect(Array.isArray(code.body)).toBe(true);
    expect(code.body).toHaveLength(1);
    const browse = await request(app).get('/api/trips');
    expect(browse.body).toHaveLength(2);
  });
});

describe('Search input errors are JSON400 and do not reach database queries', () => {
  test.each([
    ['repeated destination', 'destination=Reef&destination=Bay'],
    ['destination array', 'destination[]=Reef'], ['destination object', 'destination[$ne]=x'],
    ['destination indexed array', 'destination[0]=Reef'],
    ['repeated budget', 'maxPrice=100&maxPrice=200'], ['budget array', 'maxPrice[]=100'],
    ['budget object', 'maxPrice[$gt]=0'], ['unknown limit', 'limit=10'], ['unknown UI flag', 'search=1'],
    ['prototype key', '__proto__=bad'], ['encoded prototype key', '%5F%5Fproto%5F%5F=bad'],
    ['constructor key', 'constructor=bad'], ['prototype-shaped object', 'constructor[prototype][polluted]=yes'],
    ['built-in object key', 'toString=bad'], ['repeated blank criterion', 'destination=&destination='],
    ['unknown active', 'active=true'], ['unknown Mongo operator', '$where=anything'],
    ['long destination', `destination=${'a'.repeat(121)}`], ['HTML destination', 'destination=%3Cb%3EReef%3C%2Fb%3E'],
    ['embedded control', 'destination=Reef%00'], ['leading control', 'destination=%0AReef'],
    ['zero budget', 'maxPrice=0'], ['negative budget', 'maxPrice=-1'], ['numeric exponent', 'maxPrice=1e3'],
    ['currency marker', 'maxPrice=%24100'], ['comma budget', 'maxPrice=1%2C000'],
    ['decimal precision', 'maxPrice=1.001'], ['large budget', 'maxPrice=10000000'],
    ['partial budget', 'maxPrice=1.'], ['Mongo operator as budget', 'maxPrice=%24ne']
  ])('%s is rejected without any read or write', async (label, query) => {
    const before = await snapshot();
    const findSpy = jest.spyOn(Trip, 'find');
    const response = await request(app).get(`/api/trips/search?${query}`);
    assertJsonError(response, 400);
    expect(response.body.errors).toEqual(expect.any(Object));
    expect(Object.keys(response.body.errors).length).toBeGreaterThan(0);
    expect(findSpy).not.toHaveBeenCalled();
    expect(await snapshot()).toBe(before);
  });

  test('blank optional strings mean absent and a maximum valid decimal is accepted', async () => {
    const blank = await request(app).get('/api/trips/search?destination=%20%20&maxPrice=%20');
    expect(blank.status).toBe(200);
    expect(blank.body.criteria).toEqual({ destination: '', maxPrice: '' });
    const max = await request(app).get('/api/trips/search?maxPrice=9999999.99');
    expect(max.status).toBe(200);
    expect(max.body.criteria.maxPrice).toBe('9999999.99');
  });
});

describe('Search preserves administrator-only writes and predictable failures', () => {
  test('public search does not confer write authority on anonymous or customer callers', async () => {
    const before = await snapshot();
    const cases = [[undefined, 401], [`Bearer ${customerToken}`, 403], ['Bearer invalid', 401]];
    for (const [authorization, status] of cases) {
      let search = request(app).get('/api/trips/search');
      if (authorization) search = search.set('Authorization', authorization);
      expect((await search).status).toBe(200);
      for (const [method, endpoint] of [['post', '/api/trips'], ['put', `/api/trips/${fixture.code}`], ['put', '/api/trips/search']]) {
        let operation = request(app)[method](endpoint);
        if (authorization) operation = operation.set('Authorization', authorization);
        const response = await operation.send({ ...fixture, start: fixture.start.toISOString(), code: 'UNAUTHORIZED', name: 'Not allowed', role: 'admin' });
        assertJsonError(response, status);
      }
    }
    expect(await snapshot()).toBe(before);
  });

  test('existing administrator POST/PUT remain functional after a public search', async () => {
    expect((await request(app).get('/api/trips/search')).status).toBe(200);
    const body = { ...fixture, start: fixture.start.toISOString(), code: 'ADMINNEW', name: 'Administrator trip' };
    const created = await request(app).post('/api/trips').set('Authorization', `Bearer ${adminToken}`).send(body);
    expect(created.status).toBe(201);
    const updated = await request(app).put('/api/trips/ADMINNEW').set('Authorization', `Bearer ${adminToken}`).send({ ...body, name: 'Updated administrator trip' });
    expect(updated.status).toBe(200);
    expect(updated.body.name).toBe('Updated administrator trip');
    const found = await request(app).get('/api/trips/ADMINNEW');
    expect(found.status).toBe(200);
    expect(Array.isArray(found.body)).toBe(true);
    expect(found.body[0].name).toBe('Updated administrator trip');
  });

  test('real disconnected-database search failure returns sanitized JSON500 and preserves records', async () => {
    const before = await snapshot();
    await mongoose.disconnect();
    try {
      const response = await request(app).get('/api/trips/search');
      assertJsonError(response, 500);
      expect(JSON.stringify(response.body)).not.toMatch(/mongoose|mongodb|bufferCommands|stack|signing-secret/i);
    } finally {
      const parsed = new URL(isolatedUri);
      if (!memoryServer || parsed.pathname !== `/${DATABASE_NAME}` ||
          Number(parsed.port) !== memoryServer.instanceInfo.port) {
        throw new Error('Refusing to reconnect to any database except the isolated memory server.');
      }
      await mongoose.connect(isolatedUri);
    }
    expect(await snapshot()).toBe(before);
  });
});
