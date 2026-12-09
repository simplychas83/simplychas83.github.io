'use strict';
const mongoose = require('mongoose');
const User = require('../models/user');
const Trip = require('../models/travlr');
const Reservation = require('../models/reservation');
const { isObjectId, isTravelers } = require('../validation/reservations');
const { getAvailability, validIntegerExpression } = require('./availability');
class ReservationError extends Error {
  constructor(status, message) { super(message); this.name = 'ReservationError'; this.status = status; }
}
const conflict = () => new ReservationError(409, 'Reservation availability is conflicting or inconsistent. Refresh availability and try again.');
async function requireIdentity(auth, { session, adminOnly = false } = {}) {
  if (!auth || !isObjectId(auth._id)) throw new ReservationError(401, 'A valid registered account is required.');
  const query = User.findById(auth._id).select('_id role').lean();
  if (session) query.session(session);
  const user = await query.exec();
  if (!user) throw new ReservationError(401, 'A valid registered account is required.');
  const role = user.role === undefined ? 'customer' : user.role;
  if (!['customer', 'admin'].includes(role) || (adminOnly && (role !== 'admin' || auth.role !== 'admin'))) {
    throw new ReservationError(403, 'You do not have permission to perform this action.');
  }
  return user._id;
}
function unsupportedTransaction(error) {
  return error && (error.code === 20 || error.code === 303 ||
    /Transaction numbers are only allowed on a replica set member or mongos|does not support retryable writes|transactions are not supported/i.test(error.message || ''));
}
async function requireTransactionTopology() {
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  // This enhancement deliberately requires a replica set, not a standalone fallback.
  if (!hello.setName || !hello.logicalSessionTimeoutMinutes) {
    throw new ReservationError(503, 'Reservations require MongoDB replica-set transactions. Browsing remains available.');
  }
}
async function requireIdempotencyIndex() {
  let indexes;
  try { indexes = await Reservation.collection.listIndexes().toArray(); }
  catch (error) {
    if (error.code !== 26) throw error;
    throw new ReservationError(503, 'Reservation indexes are not ready. Ask the administrator to verify the database indexes.');
  }
  const ready = indexes.some(index => index.unique === true && !index.sparse && !index.partialFilterExpression &&
    (!index.collation || index.collation.locale === 'simple') &&
    JSON.stringify(index.key) === JSON.stringify({ customer: 1, requestId: 1 }));
  if (!ready) throw new ReservationError(503, 'Reservation indexes are not ready. Ask the administrator to verify the database indexes.');
}
async function transaction(work) {
  await requireTransactionTopology();
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => work(session), {
      readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary'
    });
  } catch (error) {
    if (unsupportedTransaction(error)) throw new ReservationError(503, 'Reservations require MongoDB replica-set transactions. Browsing remains available.');
    throw error;
  } finally { await session.endSession(); }
}
function dto(record) {
  const trip = record.trip && record.trip._id ? record.trip : null;
  return {
    _id: record._id.toString(), tripId: trip ? trip._id.toString() : record.trip.toString(),
    customerId: record.customer.toString(), tripCode: trip && typeof trip.code === 'string' ? trip.code : '',
    tripName: trip && typeof trip.name === 'string' ? trip.name : '', travelers: record.travelers,
    bookedAt: record.bookedAt.toISOString(), status: record.status,
    cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null, requestId: record.requestId
  };
}
async function reservationDTO(id, customer, session) {
  const query = Reservation.findOne({ _id: id, customer }).lean();
  if (session) query.session(session);
  const record = await query.exec();
  if (!record) throw new ReservationError(404, 'Reservation not found.');
  // Keep the reference ID even if a trip was externally deleted; expose only public text.
  const tripQuery = Trip.findById(record.trip).select('_id code name').lean();
  if (session) tripQuery.session(session);
  const trip = await tripQuery.exec();
  if (trip) record.trip = trip;
  return dto(record);
}
function sameRequest(record, input) {
  if (record.trip.toString() !== input.tripId || record.travelers !== input.travelers) {
    throw new ReservationError(409, 'This request ID has already been used for a different reservation.');
  }
}
async function consistentTrip(tripId, session) {
  const rows = await getAvailability({ tripId, session });
  if (!rows.length) throw new ReservationError(404, 'Trip not found.');
  if (!rows[0].consistent) throw conflict();
  return rows[0];
}
// Guard actual BSON counters rather than hydrated defaults or Mongoose casts.
function counterExpression() {
  return { $and: [validIntegerExpression('$capacity', 100000, true), validIntegerExpression('$reservedSeats', 100000, true)] };
}
async function createReservation(auth, input) {
  const customer = await requireIdentity(auth);
  await requireTransactionTopology();
  await requireIdempotencyIndex();
  try {
    return await transaction(async session => {
      await requireIdentity(auth, { session });
      const original = await Reservation.findOne({ customer, requestId: input.requestId }).session(session).lean().exec();
      if (original) {
        sameRequest(original, input);
        // A cancelled original stays cancelled: retry must never rebook or increment.
        return { created: false, reservation: await reservationDTO(original._id, customer, session) };
      }
      const availability = await consistentTrip(input.tripId, session);
      if (!availability.configured || availability.remainingSeats < input.travelers) throw conflict();
      const changed = await Trip.collection.updateOne({
        _id: new mongoose.Types.ObjectId(input.tripId),
        $expr: { $and: [counterExpression(), { $gt: ['$capacity', 0] },
          { $lte: [{ $add: [{ $ifNull: ['$reservedSeats', 0] }, input.travelers] }, '$capacity'] }
        ] }
      }, { $inc: { reservedSeats: input.travelers } }, { session });
      if (changed.modifiedCount !== 1) throw conflict();
      const [record] = await Reservation.create([{
        customer, trip: input.tripId, travelers: input.travelers, requestId: input.requestId,
        status: 'confirmed', bookedAt: new Date(), cancelledAt: null
      }], { session });
      return { created: true, reservation: await reservationDTO(record._id, customer, session) };
    });
  } catch (error) {
    // Unique-key races abort the losing transaction, including its trip increment.
    // Read the committed original only outside the aborted session.
    if (error.code !== 11000) throw error;
    await requireIdentity(auth);
    const original = await Reservation.findOne({ customer, requestId: input.requestId }).lean().exec();
    if (!original) throw conflict();
    sameRequest(original, input);
    return { created: false, reservation: await reservationDTO(original._id, customer) };
  }
}
async function cancelReservation(auth, reservationId) {
  const customer = await requireIdentity(auth);
  return transaction(async session => {
    await requireIdentity(auth, { session });
    const original = await Reservation.findOne({ _id: reservationId, customer }).session(session).lean().exec();
    if (!original) throw new ReservationError(404, 'Reservation not found.');
    if (original.status === 'cancelled') return { reservation: await reservationDTO(original._id, customer, session) };
    if (original.status !== 'confirmed' || !isTravelers(original.travelers)) throw conflict();
    const availability = await consistentTrip(original.trip.toString(), session);
    if (availability.reservedSeats < original.travelers) throw conflict();
    const changed = await Reservation.updateOne({ _id: original._id, customer, status: 'confirmed' }, {
      $set: { status: 'cancelled', cancelledAt: new Date() }
    }, { session, runValidators: true }).exec();
    if (changed.modifiedCount !== 1) throw conflict();
    const released = await Trip.collection.updateOne({ _id: original.trip,
      $expr: { $and: [counterExpression(), { $gte: ['$reservedSeats', original.travelers] }] }
    }, { $inc: { reservedSeats: -original.travelers } }, { session });
    if (released.modifiedCount !== 1) throw conflict();
    return { reservation: await reservationDTO(original._id, customer, session) };
  });
}
async function history(auth, page) {
  const customer = await requireIdentity(auth);
  // Fixed bounded offset pagination: deep pages cost more; concurrent changes can shift pages.
  const records = await Reservation.find({ customer }).sort({ bookedAt: -1, _id: -1 })
    .skip((page - 1) * 20).limit(21).lean().exec();
  const visible = records.slice(0, 20);
  const tripIds = [...new Set(visible.map(record => record.trip.toString()))];
  const trips = tripIds.length ? await Trip.find({ _id: { $in: tripIds } }).select('_id code name').lean().exec() : [];
  const references = new Map(trips.map(trip => [trip._id.toString(), trip]));
  const reservations = visible.map(record => dto({ ...record, trip: references.get(record.trip.toString()) || record.trip }));
  return { reservations, page, pageSize: 20, hasMore: records.length > 20 };
}
async function setCapacity(auth, tripId, capacity) {
  await requireIdentity(auth, { adminOnly: true });
  const row = await consistentTrip(tripId);
  if (capacity < row.reservedSeats) throw conflict();
  const changed = await Trip.collection.updateOne({ _id: new mongoose.Types.ObjectId(tripId),
    $expr: { $and: [counterExpression(), { $eq: [{ $ifNull: ['$reservedSeats', 0] }, row.reservedSeats] },
      { $eq: [{ $ifNull: ['$capacity', 0] }, row.capacity] }, { $lte: [{ $ifNull: ['$reservedSeats', 0] }, capacity] }
    ] }
  }, { $set: { capacity } });
  if (changed.matchedCount !== 1) throw conflict();
  return (await getAvailability({ tripId }))[0];
}
module.exports = { ReservationError, requireIdentity, unsupportedTransaction, requireTransactionTopology, requireIdempotencyIndex, createReservation, cancelReservation, history, setCapacity };
