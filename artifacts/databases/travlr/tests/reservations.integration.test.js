'use strict';
// Fixtures and dotenv mock precede every application import. No real DB or secrets.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'isolated-reservation-fixture-signing-secret';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/never_connect_reservations';
jest.mock('dotenv', () => ({ config: jest.fn(() => ({ parsed: {} })) }));
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');
const request = require('supertest');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const app = require('../app');
const Trip = require('../app_api/models/travlr');
const User = require('../app_api/models/user');
const Reservation = require('../app_api/models/reservation');
const DATABASE_NAME = 'travlr_reservation_repl_tests';
const fixture = { code: 'RESERVATION', name: 'Fixture Reef', length: '5 nights', start: new Date('2021-02-14'), resort: 'Fixture Bay', perPerson: '799.00', image: 'reef1.jpg', description: '<p>Safe fixture.</p>' };
let server, uri, trip, customer, other, admin;
function guard() {
  const instance = server && server.servers[0] && server.servers[0].instanceInfo;
  const parsed = uri && new URL(uri);
  if (process.env.NODE_ENV !== 'test' || !instance || uri !== server.getUri(DATABASE_NAME) ||
      !parsed || parsed.hostname !== '127.0.0.1' || parsed.pathname !== `/${DATABASE_NAME}` || Number(parsed.port) !== instance.port ||
      mongoose.connection.name !== DATABASE_NAME || mongoose.connection.host !== '127.0.0.1' || mongoose.connection.port !== instance.port ||
      mongoose.connection.readyState !== 1 || mongoose.connection.getClient().options.dbName !== DATABASE_NAME) {
    throw new Error('Refusing fixture access outside exact disposable replica-set URI/name/host/port.');
  }
}
async function snapshot() {
  guard();
  return JSON.stringify({ trips: await Trip.collection.find({}).sort({ _id: 1 }).toArray(), reservations: await Reservation.collection.find({}).sort({ _id: 1 }).toArray(), users: await User.collection.find({}).sort({ _id: 1 }).toArray() });
}
function token(user) { return user.generateJWT(); }
function call(method, path, user = customer) { return request(app)[method](path).set('Authorization', 'Bearer ' + token(user)); }
function input(overrides = {}) { return { tripId: trip._id.toString(), travelers: 1, requestId: randomUUID(), ...overrides }; }
async function book(body = input(), user = customer) { return call('post', '/api/reservations', user).send(body); }
async function cancel(id, user = customer, body = { status: 'cancelled' }) { return call('patch', '/api/reservations/' + id, user).send(body); }
function error(response, status) {
  expect(response.status).toBe(status); expect(response.headers['content-type']).toMatch(/application\/json/);
  expect(response.body.message).toEqual(expect.any(String));
  expect(JSON.stringify(response.body)).not.toMatch(/stack|mongodb:\/\/|mongoose|isolated-reservation-fixture|fixture-private-error/i);
}
beforeAll(async () => {
  expect(mongoose.connection.readyState).toBe(0);
  expect(require('dotenv').config).toHaveBeenCalled();
  server = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' }, instanceOpts: [{ ip: '127.0.0.1' }] });
  uri = server.getUri(DATABASE_NAME);
  const parsed = new URL(uri);
  if (parsed.hostname !== '127.0.0.1' || parsed.pathname !== `/${DATABASE_NAME}` || Number(parsed.port) !== server.servers[0].instanceInfo.port) throw new Error('Unsafe fixture URI.');
  await mongoose.connect(uri);
  await User.init(); await Trip.init(); await Reservation.init();
  mongoose.set('bufferCommands', false);
});
beforeEach(async () => {
  guard();
  await Reservation.deleteMany({}); await Trip.deleteMany({}); await User.deleteMany({});
  customer = await User.create({ name: 'Fixture Customer', email: 'customer@fixture.invalid', role: 'customer' });
  other = await User.create({ name: 'Fixture Other', email: 'other@fixture.invalid', role: 'customer' });
  admin = await User.create({ name: 'Fixture Admin', email: 'admin@fixture.invalid', role: 'admin' });
  trip = await Trip.create({ ...fixture, capacity: 5, reservedSeats: 0 });
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => { await mongoose.disconnect(); if (server) await server.stop(); });
describe('Actual replica-set reservation transactions', () => {
  test('create returns owned public-reference DTO and persists linked counters', async () => {
    const body = input({ travelers: 2 }); const response = await book(body);
    expect(response.status).toBe(201);
    expect(response.body).toEqual({ reservation: { _id: expect.any(String), tripId: trip._id.toString(), customerId: customer._id.toString(), tripCode: fixture.code, tripName: fixture.name, travelers: 2, bookedAt: expect.any(String), status: 'confirmed', cancelledAt: null, requestId: body.requestId } });
    expect(new Date(response.body.reservation.bookedAt).toISOString()).toBe(response.body.reservation.bookedAt);
    expect((await Trip.findById(trip._id)).reservedSeats).toBe(2); expect(await Reservation.countDocuments()).toBe(1);
  });
  test('20 concurrent unique bookings for capacity5 produce exactly5 confirmations, no overbooking', async () => {
    const responses = await Promise.all(Array.from({ length: 20 }, () => book()));
    expect(responses.filter(r => r.status === 201)).toHaveLength(5);
    expect(responses.filter(r => r.status === 409)).toHaveLength(15);
    expect((await Trip.findById(trip._id)).reservedSeats).toBe(5);
    expect(await Reservation.countDocuments({ status: 'confirmed' })).toBe(5);
    expect((await request(app).get('/api/availability')).body[0]).toMatchObject({ bookedSeats: 5, remainingSeats: 0, consistent: true });
  });
  test('reservation insertion failure rolls back already incremented seats and leaks no details', async () => {
    const before = await snapshot();
    const spy = jest.spyOn(Reservation, 'create').mockRejectedValue(new Error('fixture-private-error MongoDB credentials'));
    error(await book(), 500); expect(spy).toHaveBeenCalled(); expect(await snapshot()).toBe(before);
  });
  test('transaction uses snapshot/majority/primary and sequential real session-bound operations', async () => {
    const temporarySession = await mongoose.startSession();
    const prototype = Object.getPrototypeOf(temporarySession);
    await temporarySession.endSession();
    const original = prototype.withTransaction;
    const spy = jest.spyOn(prototype, 'withTransaction').mockImplementation(function(work, options) {
      expect(options).toEqual({ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' });
      return original.call(this, work, options);
    });
    expect((await book()).status).toBe(201); expect(spy).toHaveBeenCalled();
  });
  test('same-body sequential retries, UUID-case retries and cancelled-create retries never rebook', async () => {
    const body = input({ travelers: 3 }); const first = await book(body);
    expect(first.status).toBe(201);
    const second = await book({ ...body, requestId: body.requestId.toUpperCase(), tripId: body.tripId.toUpperCase() });
    expect(second.status).toBe(200); expect(second.body).toEqual(first.body);
    const cancelled = await cancel(first.body.reservation._id); expect(cancelled.status).toBe(200);
    const retry = await book(body); expect(retry.status).toBe(200); expect(retry.body).toEqual(cancelled.body);
    expect((await Trip.findById(trip._id)).reservedSeats).toBe(0); expect(await Reservation.countDocuments()).toBe(1);
  });
  test('10 same-body concurrent retries commit one reservation and one seat increment', async () => {
    const body = input({ travelers: 2 }); const results = await Promise.all(Array.from({ length: 10 }, () => book(body)));
    expect(results.filter(r => r.status === 201)).toHaveLength(1); expect(results.filter(r => r.status === 200)).toHaveLength(9);
    expect(new Set(results.map(r => r.body.reservation._id)).size).toBe(1);
    expect((await Trip.findById(trip._id)).reservedSeats).toBe(2); expect(await Reservation.countDocuments()).toBe(1);
  });
  test('unique-key race on two distinct trips aborts loser increment and yields conflicting-reuse409', async () => {
    const secondTrip = await Trip.create({ ...fixture, code: 'SECOND', capacity: 5 });
    const body = input();
    const results = await Promise.all([book(body), book({ ...body, tripId: secondTrip._id.toString() })]);
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    expect(await Reservation.countDocuments()).toBe(1);
    const rows = await Trip.find({}).lean(); expect(rows.reduce((total, row) => total + row.reservedSeats, 0)).toBe(1);
    expect((await request(app).get('/api/availability')).body.every(row => row.consistent)).toBe(true);
  });
  test.each([false, true])('actual duplicate-key error recovery rolls back increment (conflicting reuse=%p)', async conflicting => {
    const body = input(); const first = await book(body); const before = await snapshot();
    const originalFind = Reservation.findOne.bind(Reservation);
    // Failure injection models a losing absent-read; every insert and rollback is real MongoDB.
    jest.spyOn(Reservation, 'findOne').mockImplementationOnce(filter => originalFind({ ...filter, requestId: randomUUID() }));
    const originalCreate = Reservation.create.bind(Reservation);
    let observed;
    jest.spyOn(Reservation, 'create').mockImplementation(async (...args) => {
      try { return await originalCreate(...args); }
      catch (failure) { observed = failure.code; throw failure; }
    });
    const response = await book({ ...body, travelers: conflicting ? 2 : 1 });
    expect(observed).toBe(11000);
    if (conflicting) error(response, 409);
    else { expect(response.status).toBe(200); expect(response.body).toEqual(first.body); }
    expect(await snapshot()).toBe(before);
  });
  test('conflicting travelers or trip reuse returns409 while other customer may reuse same UUID', async () => {
    const body = input(); expect((await book(body)).status).toBe(201); const before = await snapshot();
    error(await book({ ...body, travelers: 2 }), 409);
    error(await book({ ...body, tripId: new mongoose.Types.ObjectId().toString() }), 409);
    expect(await snapshot()).toBe(before); expect((await book(body, other)).status).toBe(201);
    expect(await Reservation.countDocuments()).toBe(2);
  });
  test('12 concurrent and repeated cancellations release booked seats exactly once', async () => {
    const created = await book(input({ travelers: 4 })); const id = created.body.reservation._id;
    const results = await Promise.all(Array.from({ length: 12 }, () => cancel(id)));
    expect(results.every(r => r.status === 200)).toBe(true);
    expect(new Set(results.map(r => r.body.reservation.cancelledAt)).size).toBe(1);
    expect((await Trip.findById(trip._id)).reservedSeats).toBe(0);
    expect(await Reservation.countDocuments({ status: 'cancelled' })).toBe(1);
    expect((await cancel(id)).body).toEqual(results[0].body);
  });
  test('seat release failure rolls back confirmed-to-cancelled change', async () => {
    const created = await book(); const before = await snapshot();
    const original = Trip.collection.updateOne.bind(Trip.collection);
    jest.spyOn(Trip.collection, 'updateOne').mockImplementation((filter, update, options) => {
      if (update.$inc && update.$inc.reservedSeats < 0) throw new Error('fixture-private-error after cancellation');
      return original(filter, update, options);
    });
    error(await cancel(created.body.reservation._id), 500); expect(await snapshot()).toBe(before);
  });
});
describe('Ownership, strict API input and genuine identity existence', () => {
  test('history is own-only, cross-owner and admin cancellation are indistinguishable404', async () => {
    const a = await book(); const b = await book(input(), other); const before = await snapshot();
    const mine = await call('get', '/api/reservations'); expect(mine.status).toBe(200); expect(mine.body.reservations.map(r => r._id)).toEqual([a.body.reservation._id]);
    expect((await call('get', '/api/reservations', admin)).body.reservations).toEqual([]);
    error(await cancel(a.body.reservation._id, other), 404); error(await cancel(a.body.reservation._id, admin), 404);
    error(await cancel(new mongoose.Types.ObjectId().toString()), 404);
    expect((await call('get', '/api/reservations', other)).body.reservations[0]._id).toBe(b.body.reservation._id);
    expect(await snapshot()).toBe(before);
  });
  test('admin books own reservation, never impersonates through body', async () => {
    const result = await book(input(), admin); expect(result.status).toBe(201); expect(result.body.reservation.customerId).toBe(admin._id.toString());
    const before = await snapshot(); error(await book(input({ customerId: other._id.toString() }), admin), 400); expect(await snapshot()).toBe(before);
  });
  test.each(['missing', 'malformed', 'nonexistent', 'deleted'])('JWT identity %s is rejected401 by every new authenticated endpoint', async mode => {
    const created = await book(); let id;
    if (mode === 'malformed') id = { $ne: null };
    if (mode === 'nonexistent') id = new mongoose.Types.ObjectId().toString();
    if (mode === 'deleted') { id = customer._id.toString(); guard(); await User.deleteOne({ _id: customer._id }); }
    const bearer = jwt.sign({ _id: id, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' }); const before = await snapshot();
    for (const [method, url, body] of [['post', '/api/reservations', input()], ['get', '/api/reservations', null], ['patch', '/api/reservations/' + created.body.reservation._id, { status: 'cancelled' }], ['get', '/api/reports/availability', null], ['put', '/api/trips/' + trip._id + '/capacity', { capacity: 6 }]]) {
      let operation = request(app)[method](url).set('Authorization', 'Bearer ' + bearer); if (body) operation = operation.send(body);
      error(await operation, 401);
    }
    expect(await snapshot()).toBe(before);
  });
  test('missing/invalid auth401, disallowed JWT role403, stale admin claim after DB demotion403', async () => {
    error(await request(app).post('/api/reservations').send(input()), 401);
    error(await request(app).get('/api/reservations').set('Authorization', 'Bearer bad'), 401);
    const bearer = jwt.sign({ _id: customer._id, role: 'owner' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    error(await request(app).post('/api/reservations').set('Authorization', 'Bearer ' + bearer).send(input()), 403);
    const oldAdmin = token(admin); guard(); await User.collection.updateOne({ _id: admin._id }, { $set: { role: 'customer' } });
    error(await request(app).get('/api/reports/availability').set('Authorization', 'Bearer ' + oldAdmin), 403);
    error(await request(app).put('/api/trips/' + trip._id + '/capacity').set('Authorization', 'Bearer ' + oldAdmin).send({ capacity: 9 }), 403);
  });
  test.each([
    { travelers: '1' }, { travelers: 0 }, { travelers: 101 }, { travelers: 1.1 }, { tripId: 'abcdefghijkl' }, { tripId: { $ne: null } },
    { tripId: 'a'.repeat(24) + '\n' }, { requestId: 'not-a-uuid' }, { customer: 'x' }, { status: 'confirmed' },
    { bookedAt: '2021-01-01' }, { reservedSeats: 0 }, { '$set': { travelers: 2 } }
  ])('invalid create %p returns400 without writes', async invalid => {
    const before = await snapshot(); error(await book(input(invalid)), 400); expect(await snapshot()).toBe(before);
  });
  test('absent trip404; full or disabled409; cancellation allows no transitions or arbitrary methods', async () => {
    const before = await snapshot(); error(await book(input({ tripId: new mongoose.Types.ObjectId().toString() })), 404); expect(await snapshot()).toBe(before);
    const created = await book(input({ travelers: 5 })); error(await book(), 409);
    for (const body of [{ status: 'confirmed' }, { status: 'deleted' }, { status: 'cancelled', travelers: 1 }, {}]) error(await cancel(created.body.reservation._id, customer, body), 400);
    error(await cancel('bad'), 400); error(await call('delete', '/api/reservations/' + created.body.reservation._id), 404);
    error(await call('put', '/api/reservations/' + created.body.reservation._id).send({ travelers: 2 }), 404);
    const disabled = await Trip.create({ ...fixture, code: 'DISABLED' }); error(await book(input({ tripId: disabled._id.toString() })), 409);
  });
  test.each(['page=1&page=2', 'page[]=1', 'page[$gt]=1', 'page=0', 'page=100001', 'page=01', 'page=1.5', '__proto__=x', 'customer=x', 'toString=x'])('raw history query %s is rejected400', async query => {
    const before = await snapshot(); error(await call('get', '/api/reservations?' + query), 400); expect(await snapshot()).toBe(before);
  });
  test('bounded history fetches21 sorted descending and returns20 plus hasMore', async () => {
    guard(); const bookedAt = new Date('2026-01-01T00:00:00Z');
    const records = Array.from({ length: 25 }, (_, index) => ({ _id: new mongoose.Types.ObjectId(index.toString(16).padStart(24, '0')), customer: customer._id, trip: trip._id, travelers: 1, bookedAt, status: 'cancelled', cancelledAt: bookedAt, requestId: randomUUID() }));
    await Reservation.insertMany(records);
    const spy = jest.spyOn(Reservation, 'find');
    const first = await call('get', '/api/reservations'); expect(first.status).toBe(200); expect(first.body).toMatchObject({ page: 1, pageSize: 20, hasMore: true }); expect(first.body.reservations).toHaveLength(20);
    expect(first.body.reservations.map(r => r._id)).toEqual(records.slice().reverse().slice(0, 20).map(r => r._id.toString()));
    expect(spy.mock.results[0].value.getOptions()).toMatchObject({ limit: 21, skip: 0, sort: { bookedAt: -1, _id: -1 } });
    const second = await call('get', '/api/reservations?page=2'); expect(second.body).toMatchObject({ page: 2, pageSize: 20, hasMore: false }); expect(second.body.reservations).toHaveLength(5);
    expect((await call('get', '/api/reservations?page=100000')).body).toEqual({ reservations: [], page: 100000, pageSize: 20, hasMore: false });
  });
});
describe('Read-only aggregate availability and deliberate capacity controls', () => {
  test('lookup/group totals ignore cancelled bookings, include legacy/unconfigured, and expose no identities', async () => {
    const a = await book(input({ travelers: 2 })); const b = await book(); await cancel(b.body.reservation._id);
    const legacy = await Trip.collection.insertOne({ ...fixture, code: 'ALEGACY' });
    await Trip.create({ ...fixture, code: 'ZERODEFAULT' }); const before = await snapshot();
    const pipelineSpy = jest.spyOn(Trip, 'aggregate'); const publicResult = await request(app).get('/api/availability');
    expect(publicResult.status).toBe(200); expect(publicResult.body.map(r => r.code)).toEqual(['ALEGACY', fixture.code, 'ZERODEFAULT']);
    expect(publicResult.body[0]).toMatchObject({ _id: legacy.insertedId.toString(), capacity: 0, reservedSeats: 0, bookedSeats: 0, remainingSeats: 0, configured: false, consistent: true });
    expect(publicResult.body[1]).toMatchObject({ capacity: 5, reservedSeats: 2, bookedSeats: 2, remainingSeats: 3, consistent: true });
    for (const row of publicResult.body) expect(Object.keys(row).sort()).toEqual(['_id', 'code', 'name', 'resort', 'capacity', 'reservedSeats', 'bookedSeats', 'remainingSeats', 'configured', 'consistent'].sort());
    expect(pipelineSpy.mock.calls[0][0].some(stage => stage.$lookup && stage.$lookup.pipeline.some(s => s.$group))).toBe(true);
    const report = await call('get', '/api/reports/availability', admin); expect(report.status).toBe(200);
    expect(report.body.totals).toEqual({ capacity: 5, bookedSeats: 2, remainingSeats: 3 });
    expect(report.body.trips[1]).toMatchObject({ confirmedReservations: 1, cancelledReservations: 1 });
    expect(JSON.stringify(report.body)).not.toMatch(/customerId|email|hash|salt|requestId|bookedAt/);
    error(await call('get', '/api/reports/availability'), 403); expect(await snapshot()).toBe(before); expect(a.body.reservation.status).toBe('confirmed');
  });
  test.each([
    { capacity: '5' }, { capacity: null }, { capacity: -1 }, { capacity: 5.5 }, { capacity: NaN }, { capacity: Infinity }, { capacity: 100001 },
    { reservedSeats: '0' }, { reservedSeats: null }, { reservedSeats: -1 }, { reservedSeats: 1.5 }, { reservedSeats: NaN }, { reservedSeats: Infinity }, { reservedSeats: 100001 }, { reservedSeats: 2 }
  ])('raw corrupt counters %p are reported inconsistent and create/capacity fail409 without repair', async corrupt => {
    guard(); await Trip.collection.updateOne({ _id: trip._id }, { $set: corrupt }); const before = await snapshot();
    const result = await request(app).get('/api/availability'); expect(result.status).toBe(200); expect(result.body[0].consistent).toBe(false);
    expect(typeof result.body[0].capacity).toBe('number'); expect(Number.isFinite(result.body[0].remainingSeats)).toBe(true);
    error(await book(), 409); error(await call('put', '/api/trips/' + trip._id + '/capacity', admin).send({ capacity: 9 }), 409); expect(await snapshot()).toBe(before);
  });
  test('corrupt aggregate mismatch prevents cancellation, never releases seats blindly', async () => {
    const created = await book(input({ travelers: 2 })); guard(); await Trip.collection.updateOne({ _id: trip._id }, { $set: { reservedSeats: 1 } }); const before = await snapshot();
    error(await cancel(created.body.reservation._id), 409); expect(await snapshot()).toBe(before);
  });
  test('raw corrupt confirmed travelers/status is surfaced, not ignored as healthy', async () => {
    guard(); await Reservation.collection.insertOne({ customer: customer._id, trip: trip._id, travelers: '2', bookedAt: new Date(), status: 'confirmed', requestId: randomUUID() });
    const before = await snapshot(); const row = (await request(app).get('/api/availability')).body[0];
    expect(row.consistent).toBe(false); expect(row.confirmedReservations).toBeUndefined(); error(await book(), 409); expect(await snapshot()).toBe(before);
  });
  test('admin capacity reduction below reservations409; equal/raise200; ordinary trip edit preserves counters', async () => {
    await book(input({ travelers: 3 })); const before = await snapshot();
    error(await call('put', '/api/trips/' + trip._id + '/capacity', admin).send({ capacity: 2 }), 409); expect(await snapshot()).toBe(before);
    const equal = await call('put', '/api/trips/' + trip._id + '/capacity', admin).send({ capacity: 3 }); expect(equal.status).toBe(200); expect(equal.body).toMatchObject({ capacity: 3, reservedSeats: 3, remainingSeats: 0, consistent: true });
    const raised = await call('put', '/api/trips/' + trip._id + '/capacity', admin).send({ capacity: 9 }); expect(raised.status).toBe(200); expect(raised.body.remainingSeats).toBe(6);
    const edited = await call('put', '/api/trips/' + fixture.code, admin).send({ ...fixture, start: fixture.start.toISOString(), name: 'Edited Reef', capacity: 100, reservedSeats: 0 });
    expect(edited.status).toBe(200); expect(edited.body).toMatchObject({ name: 'Edited Reef', capacity: 9, reservedSeats: 3, perPerson: '799.00' });
  });
  test('legacy capacity configuration sets only requested field, and zero disables an empty trip', async () => {
    guard(); const raw = await Trip.collection.insertOne({ ...fixture, code: 'LEGACYCONFIG' });
    const changed = await call('put', '/api/trips/' + raw.insertedId + '/capacity', admin).send({ capacity: 7 }); expect(changed.status).toBe(200); expect(changed.body).toMatchObject({ capacity: 7, reservedSeats: 0, consistent: true });
    const stored = await Trip.collection.findOne({ _id: raw.insertedId }); expect(stored).not.toHaveProperty('reservedSeats'); expect(stored.perPerson).toBe('799.00');
    expect((await book(input({ tripId: raw.insertedId.toString() }))).status).toBe(201);
    const disabled = await call('put', '/api/trips/' + trip._id + '/capacity', admin).send({ capacity: 0 }); expect(disabled.status).toBe(200); expect(disabled.body.configured).toBe(false);
  });
  test('capacity/book race cannot reduce below committed reserved seats', async () => {
    const responses = await Promise.all([book(input({ travelers: 5 })), call('put', '/api/trips/' + trip._id + '/capacity', admin).send({ capacity: 2 })]);
    expect(responses.map(r => r.status).sort()).toEqual(expect.arrayContaining([409]));
    const stored = await Trip.findById(trip._id).lean(); expect(stored.reservedSeats).toBeLessThanOrEqual(stored.capacity);
    expect((await request(app).get('/api/availability')).body[0].consistent).toBe(true);
  });
  test.each([{ capacity: '5' }, { capacity: -1 }, { capacity: 100001 }, { capacity: 0.1 }, { capacity: 2, reservedSeats: 0 }, {}])('capacity invalid input %p returns400 without writes', async body => {
    const before = await snapshot(); error(await call('put', '/api/trips/' + trip._id + '/capacity', admin).send(body), 400); expect(await snapshot()).toBe(before);
  });
  test('capacity absent404, invalid ref400, unauthorized403; unknown queries are rejected', async () => {
    error(await call('put', '/api/trips/' + new mongoose.Types.ObjectId() + '/capacity', admin).send({ capacity: 5 }), 404);
    error(await call('put', '/api/trips/bad/capacity', admin).send({ capacity: 5 }), 400);
    error(await call('put', '/api/trips/' + trip._id + '/capacity').send({ capacity: 5 }), 403);
    error(await request(app).get('/api/availability?customer=x'), 400);
    error(await call('post', '/api/reservations?__proto__=x').send(input()), 400);
  });
});
describe('Actual indexes and failure isolation', () => {
  test('listIndexes and explain demonstrate unique/customer-history/trip-status/capacity-prefix indexes', async () => {
    guard(); const indexes = await Reservation.collection.listIndexes().toArray();
    expect(indexes).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'customer_request_unique', key: { customer: 1, requestId: 1 }, unique: true }),
      expect.objectContaining({ name: 'customer_history', key: { customer: 1, bookedAt: -1, _id: -1 } }),
      expect.objectContaining({ name: 'trip_status', key: { trip: 1, status: 1 } })
    ]));
    expect(await Trip.collection.listIndexes().toArray()).toContainEqual(expect.objectContaining({ name: 'configured_capacity', key: { capacity: 1, reservedSeats: 1 } }));
    const configured = await Trip.collection.find({ capacity: { $gt: 0 } }).hint('configured_capacity').explain('executionStats'); expect(JSON.stringify(configured.queryPlanner.winningPlan)).toContain('configured_capacity');
    const history = await Reservation.collection.find({ customer: customer._id }).sort({ bookedAt: -1, _id: -1 }).hint('customer_history').explain('executionStats'); expect(JSON.stringify(history.queryPlanner.winningPlan)).toContain('customer_history'); expect(JSON.stringify(history.queryPlanner.winningPlan)).not.toContain('"stage":"SORT"');
    const totals = await Reservation.collection.find({ trip: trip._id, status: 'confirmed' }).hint('trip_status').explain('executionStats'); expect(JSON.stringify(totals.queryPlanner.winningPlan)).toContain('trip_status');
  });
  test('missing unique index fails503 before seat writes, restored only on exact fixture', async () => {
    guard(); await Reservation.collection.dropIndex('customer_request_unique'); const before = await snapshot();
    try { error(await book(), 503); expect(await snapshot()).toBe(before); }
    finally { guard(); await Reservation.collection.createIndex({ customer: 1, requestId: 1 }, { unique: true, name: 'customer_request_unique' }); }
  });
  test('real DB duplicate unique-key enforcement permits same UUID only for different customers', async () => {
    const body = input(); const first = await book(body); const record = await Reservation.findById(first.body.reservation._id).lean();
    guard(); const duplicate = { ...record, _id: new mongoose.Types.ObjectId() };
    await expect(Reservation.collection.insertOne(duplicate)).rejects.toMatchObject({ code: 11000 });
    expect(await Reservation.countDocuments()).toBe(1);
  });
  test('unexpected aggregate failure uses existing sanitized500 and does not mutate records', async () => {
    const before = await snapshot(); jest.spyOn(Trip, 'aggregate').mockImplementation(() => { throw new Error('fixture-private-error'); });
    error(await request(app).get('/api/availability'), 500); error(await call('get', '/api/reports/availability', admin), 500); expect(await snapshot()).toBe(before);
  });
  test('real disconnect makes all new routes sanitized500; reconnect is guarded and data unchanged', async () => {
    const created = await book(); const before = await snapshot(); await mongoose.disconnect();
    try {
      error(await request(app).get('/api/availability'), 500); error(await call('get', '/api/reservations'), 500);
      error(await book(), 500); error(await cancel(created.body.reservation._id), 500);
      error(await call('get', '/api/reports/availability', admin), 500);
      error(await call('put', '/api/trips/' + trip._id + '/capacity', admin).send({ capacity: 9 }), 500);
    } finally {
      const parsed = new URL(uri); if (!server || uri !== server.getUri(DATABASE_NAME) || parsed.hostname !== '127.0.0.1' || parsed.pathname !== `/${DATABASE_NAME}` || Number(parsed.port) !== server.servers[0].instanceInfo.port) throw new Error('Unsafe reconnect refused.');
      await mongoose.connect(uri);
    }
    expect(await snapshot()).toBe(before);
  });
});
