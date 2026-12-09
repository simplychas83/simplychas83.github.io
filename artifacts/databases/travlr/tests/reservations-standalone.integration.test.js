'use strict';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'standalone-reservation-fixture-only';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/never_connect_standalone_reservations';
jest.mock('dotenv', () => ({ config: jest.fn(() => ({ parsed: {} })) }));
const mongoose = require('mongoose');
const { randomUUID } = require('crypto');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../app');
const Trip = require('../app_api/models/travlr');
const User = require('../app_api/models/user');
const Reservation = require('../app_api/models/reservation');
const service = require('../app_api/services/reservations');
const DATABASE_NAME = 'travlr_reservation_standalone_tests';
let server, uri, trip, user, admin;
const fixture = { code: 'STANDALONE', name: 'Standalone Reef', length: '5 nights', start: new Date('2021-02-14'), resort: 'Bay', perPerson: '799.00', image: 'reef1.jpg', description: '<p>Fixture only.</p>', capacity: 5, reservedSeats: 0 };
function guard() {
  const parsed = uri && new URL(uri);
  if (process.env.NODE_ENV !== 'test' || !server || !server.instanceInfo || uri !== server.getUri(DATABASE_NAME) ||
      !parsed || parsed.hostname !== '127.0.0.1' || parsed.pathname !== `/${DATABASE_NAME}` || Number(parsed.port) !== server.instanceInfo.port ||
      mongoose.connection.name !== DATABASE_NAME || mongoose.connection.host !== '127.0.0.1' || mongoose.connection.port !== server.instanceInfo.port ||
      mongoose.connection.readyState !== 1 || mongoose.connection.getClient().options.dbName !== DATABASE_NAME) throw new Error('Unsafe standalone fixture cleanup refused.');
}
async function snapshot() {
  guard(); return JSON.stringify({ trips: await Trip.collection.find({}).toArray(), reservations: await Reservation.collection.find({}).toArray(), users: await User.collection.find({}).toArray() });
}
function call(method, url, account = user) { return request(app)[method](url).set('Authorization', 'Bearer ' + account.generateJWT()); }
beforeAll(async () => {
  expect(mongoose.connection.readyState).toBe(0); expect(require('dotenv').config).toHaveBeenCalled();
  server = await MongoMemoryServer.create({ instance: { ip: '127.0.0.1' } }); uri = server.getUri(DATABASE_NAME);
  const parsed = new URL(uri); if (parsed.hostname !== '127.0.0.1' || parsed.pathname !== `/${DATABASE_NAME}` || Number(parsed.port) !== server.instanceInfo.port) throw new Error('Unsafe fixture URI refused.');
  await mongoose.connect(uri); await User.init(); await Trip.init(); await Reservation.init();
});
beforeEach(async () => {
  guard(); await Reservation.deleteMany({}); await Trip.deleteMany({}); await User.deleteMany({});
  user = await User.create({ name: 'Standalone Customer', email: 'standalone@fixture.invalid', role: 'customer' });
  admin = await User.create({ name: 'Standalone Admin', email: 'admin@fixture.invalid', role: 'admin' });
  trip = await Trip.create(fixture);
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => { await mongoose.disconnect(); if (server) await server.stop(); });
test('standalone create/cancel returns readable503 before writes, never compensation fallback', async () => {
  guard(); const existing = await Reservation.create({ customer: user._id, trip: trip._id, travelers: 1, requestId: randomUUID() });
  await Trip.collection.updateOne({ _id: trip._id }, { $set: { reservedSeats: 1 } });
  const before = await snapshot(); const spy = jest.spyOn(Trip.collection, 'updateOne');
  for (const response of [
    await call('post', '/api/reservations').send({ tripId: trip._id.toString(), travelers: 1, requestId: randomUUID() }),
    await call('patch', '/api/reservations/' + existing._id).send({ status: 'cancelled' })
  ]) {
    expect(response.status).toBe(503); expect(response.body.message).toMatch(/replica-set transactions/);
    expect(JSON.stringify(response.body)).not.toMatch(/stack|mongodb:\/\/|fixture-only/);
  }
  expect(spy).not.toHaveBeenCalled(); expect(await snapshot()).toBe(before);
});
test('standalone public browse/search, own history, admin CRUD/capacity and aggregate reports still work', async () => {
  expect((await request(app).get('/api/trips')).status).toBe(200);
  expect((await request(app).get('/api/trips/search?destination=Reef')).body.matchedCount).toBe(1);
  expect((await request(app).get('/api/availability')).body[0]).toMatchObject({ capacity: 5, bookedSeats: 0, remainingSeats: 5, consistent: true });
  expect((await call('get', '/api/reports/availability', admin)).body.totals).toEqual({ capacity: 5, bookedSeats: 0, remainingSeats: 5 });
  expect((await call('get', '/api/reservations')).body).toEqual({ reservations: [], page: 1, pageSize: 20, hasMore: false });
  expect((await call('put', '/api/trips/' + trip._id + '/capacity', admin).send({ capacity: 3 })).status).toBe(200);
  const updated = await call('put', '/api/trips/' + fixture.code, admin).send({ ...fixture, start: fixture.start.toISOString(), name: 'Edited on standalone' });
  expect(updated.status).toBe(200); expect(updated.body).toMatchObject({ name: 'Edited on standalone', capacity: 3 });
});
test('unsupported topology driver errors are classified without exposing driver text', () => {
  expect(service.unsupportedTransaction({ code: 20, message: 'private' })).toBe(true);
  expect(service.unsupportedTransaction({ message: 'Transaction numbers are only allowed on a replica set member or mongos' })).toBe(true);
  expect(service.unsupportedTransaction({ message: 'unexpected application error' })).toBe(false);
});
