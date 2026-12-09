'use strict';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'reservation-model-fixture-only';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/never_connect_reservation_models';
jest.mock('dotenv', () => ({ config: jest.fn(() => ({ parsed: {} })) }));
const mongoose = require('mongoose');
const { randomUUID } = require('crypto');
const Trip = require('../app_api/models/travlr');
const Reservation = require('../app_api/models/reservation');
const v = require('../app_api/validation/reservations');
const valid = () => ({ tripId: new mongoose.Types.ObjectId().toString(), travelers: 2, requestId: randomUUID() });
const trip = { code: 'MODEL', name: 'Model Reef', length: '5 nights', start: '2021-02-14', resort: 'Bay', perPerson: '100.00', image: 'reef1.jpg', description: '<p>Model test</p>' };
describe('Reservation API input is strict and copied, never interpreted', () => {
  test('valid ObjectId and UUID normalize case without mutating input', () => {
    const input = valid(); input.tripId = input.tripId.toUpperCase(); input.requestId = input.requestId.toUpperCase();
    const copy = { ...input };
    expect(v.validateCreateInput(input)).toEqual({ errors: {}, value: { ...input, tripId: input.tripId.toLowerCase(), requestId: input.requestId.toLowerCase() } });
    expect(input).toEqual(copy);
  });
  test.each([undefined, null, '', '2', 0, -1, 101, 1.1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, {}, []])('traveler value %p is rejected', travelers => {
    expect(v.validateCreateInput({ ...valid(), travelers }).errors).toHaveProperty('travelers');
  });
  test.each(['abcdefghijkl', 'g'.repeat(24), '1'.repeat(23), 'a'.repeat(24) + '\n', {}, [], null, 123])('invalid reference %p is rejected', tripId => {
    expect(v.validateCreateInput({ ...valid(), tripId }).errors).toHaveProperty('tripId');
    expect(v.isObjectId(tripId)).toBe(false);
  });
  test.each(['00000000-0000-0000-0000-000000000000', 'not-a-uuid', '499', null, {}, [], randomUUID() + '\n'])('invalid request UUID %p is rejected', requestId => {
    expect(v.validateCreateInput({ ...valid(), requestId }).errors).toHaveProperty('requestId');
  });
  test.each(['customer', 'customerId', 'status', 'capacity', 'reservedSeats', 'bookedAt', 'cancelledAt', '_id', '$set', '__proto__'])('client-owned or unknown key %s is rejected safely', key => {
    const input = JSON.parse(JSON.stringify(valid())); Object.defineProperty(input, key, { enumerable: true, value: 'bad' });
    expect(Object.keys(v.validateCreateInput(input).errors)).toContain(key);
    expect({}.polluted).toBeUndefined();
  });
  test.each([undefined, null, 'body', [], 5])('invalid create container %p is rejected', body => {
    expect(v.validateCreateInput(body).errors).toHaveProperty('body');
  });
  test.each([undefined, null, '', '2', -1, 100001, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, {}, []])('capacity %p is rejected', capacity => {
    expect(v.validateCapacityInput({ capacity }).errors).toHaveProperty('capacity');
  });
  test.each([0, 1, 100000])('capacity %p is valid JSON integer', capacity => {
    expect(v.validateCapacityInput({ capacity })).toEqual({ value: { capacity }, errors: {} });
  });
  test('capacity and cancel bodies require exact whitelist', () => {
    expect(v.validateCapacityInput({ capacity: 1, reservedSeats: 0 }).errors).toHaveProperty('reservedSeats');
    expect(v.validateCancelInput({ status: 'cancelled' }).errors).toEqual({});
    for (const status of ['confirmed', 'cancelled ', 'deleted', null, {}]) expect(v.validateCancelInput({ status }).errors).toHaveProperty('status');
    expect(v.validateCancelInput({ status: 'cancelled', travelers: 1 }).errors).toHaveProperty('travelers');
  });
  test('raw query preserves repeated, prototype, nested and unknown keys', () => {
    for (const raw of ['page=1&page=2', 'page[]=1', 'page[$gt]=1', '__proto__=x', 'customer=someone', '%5F%5Fproto%5F%5F=x']) {
      const query = v.readRawQuery({ originalUrl: '/api/reservations?' + raw, query: {} });
      expect(Object.keys(v.validateHistoryInput(query).errors).length).toBeGreaterThan(0);
    }
  });
  test.each(['0', '-1', '01', '+1', '1.0', '1e2', ' 1', '1\n', '100001', '', ['1'], {}, null, 1])('history page %p is rejected', page => {
    expect(v.validateHistoryInput({ page }).errors).toHaveProperty('page');
  });
  test('history bounds and no arbitrary customer filter', () => {
    expect(v.validateHistoryInput({}).value.page).toBe(1);
    expect(v.validateHistoryInput({ page: '100000' })).toEqual({ errors: {}, value: { page: 100000 } });
    expect(v.validateHistoryInput({ page: '1', customer: 'x' }).errors).toHaveProperty('customer');
  });
});
describe('Schema fields and indexes preserve original trip data', () => {
  test('availability defaults are zero and original price stays String', async () => {
    const record = new Trip(trip); await record.validate();
    expect(record.capacity).toBe(0); expect(record.reservedSeats).toBe(0); expect(record.perPerson).toBe('100.00');
  });
  test.each([-1, 100001, 0.5, Infinity, NaN])('Trip schema rejects invalid counters %p', async count => {
    await expect(new Trip({ ...trip, capacity: count }).validate()).rejects.toMatchObject({ name: 'ValidationError' });
    await expect(new Trip({ ...trip, reservedSeats: count }).validate()).rejects.toMatchObject({ name: 'ValidationError' });
  });
  test('reservation defaults and references validate without opening a DB', async () => {
    const record = new Reservation({ customer: new mongoose.Types.ObjectId(), trip: new mongoose.Types.ObjectId(), travelers: 1, requestId: randomUUID() });
    await record.validate();
    expect(record.status).toBe('confirmed'); expect(record.cancelledAt).toBeNull(); expect(record.bookedAt).toBeInstanceOf(Date);
    expect(mongoose.connection.readyState).toBe(0);
  });
  test.each([
    { customer: undefined }, { trip: 'bad' }, { travelers: 0 }, { travelers: 101 }, { travelers: 1.5 }, { travelers: NaN },
    { status: 'reactivated' }, { bookedAt: 'not-a-date' }, { cancelledAt: 'not-a-date' }, { requestId: 'bad' }
  ])('Reservation schema rejects invalid field %p', async invalid => {
    const record = new Reservation({ customer: new mongoose.Types.ObjectId(), trip: new mongoose.Types.ObjectId(), travelers: 1, requestId: randomUUID(), ...invalid });
    await expect(record.validate()).rejects.toMatchObject({ name: 'ValidationError' });
  });
  test('schema defines named workload indexes and idempotency is unique per customer', () => {
    expect(Reservation.schema.indexes()).toEqual(expect.arrayContaining([
      [{ customer: 1, bookedAt: -1, _id: -1 }, expect.objectContaining({ name: 'customer_history' })],
      [{ trip: 1, status: 1 }, expect.objectContaining({ name: 'trip_status' })],
      [{ customer: 1, requestId: 1 }, expect.objectContaining({ unique: true, name: 'customer_request_unique' })]
    ]));
    expect(Trip.schema.indexes()).toContainEqual([{ capacity: 1, reservedSeats: 1 }, { name: 'configured_capacity' }]);
  });
});
