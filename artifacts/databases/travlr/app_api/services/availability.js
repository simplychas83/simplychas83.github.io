'use strict';
const mongoose = require('mongoose');
const Trip = require('../models/travlr');
const Reservation = require('../models/reservation');
// Missing availability fields are legacy defaults, not malformed null/string values.
// $cond prevents arithmetic on corrupt BSON values; no read operation repairs data.
function validIntegerExpression(field, maximum, allowMissing = false, minimum = 0) {
  const numeric = { $in: [{ $type: field }, ['int', 'long', 'double']] };
  const valid = { $cond: [numeric, { $and: [
    { $gte: [field, minimum] }, { $lte: [field, maximum] }, { $eq: [field, { $trunc: field }] }
  ] }, false] };
  return allowMissing ? { $or: [{ $eq: [{ $type: field }, 'missing'] }, valid] } : valid;
}
function safeSeatExpression(field) {
  return { $cond: [validIntegerExpression(field, 100000), field, 0] };
}
function availabilityPipeline(tripId) {
  const pipeline = [];
  if (tripId) pipeline.push({ $match: { _id: new mongoose.Types.ObjectId(tripId) } });
  pipeline.push(
    { $lookup: {
      from: Reservation.collection.name, let: { tripId: '$_id' }, pipeline: [
        { $match: { $expr: { $eq: ['$trip', '$$tripId'] } } },
        { $group: {
          _id: null,
          bookedSeats: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'confirmed'] }, validIntegerExpression('$travelers', 100, false, 1)] }, '$travelers', 0] } },
          confirmedReservations: { $sum: { $cond: [{ $eq: ['$status', 'confirmed'] }, 1, 0] } },
          cancelledReservations: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
          invalidReservations: { $sum: { $cond: [{ $or: [
            { $not: [{ $in: ['$status', ['confirmed', 'cancelled']] }] },
            { $and: [{ $eq: ['$status', 'confirmed'] }, { $not: [validIntegerExpression('$travelers', 100, false, 1)] }] }
          ] }, 1, 0] } }
        } }
      ], as: '_reservationTotals'
    } },
    { $addFields: {
      _validCapacity: validIntegerExpression('$capacity', 100000, true),
      _validReserved: validIntegerExpression('$reservedSeats', 100000, true),
      capacity: safeSeatExpression('$capacity'), reservedSeats: safeSeatExpression('$reservedSeats'),
      _counts: { $ifNull: [{ $arrayElemAt: ['$_reservationTotals', 0] }, {}] }
    } },
    { $addFields: {
      bookedSeats: { $ifNull: ['$_counts.bookedSeats', 0] },
      confirmedReservations: { $ifNull: ['$_counts.confirmedReservations', 0] },
      cancelledReservations: { $ifNull: ['$_counts.cancelledReservations', 0] },
      _invalidReservations: { $ifNull: ['$_counts.invalidReservations', 0] }
    } },
    { $project: {
      _id: { $toString: '$_id' },
      code: { $cond: [{ $eq: [{ $type: '$code' }, 'string'] }, '$code', ''] },
      name: { $cond: [{ $eq: [{ $type: '$name' }, 'string'] }, '$name', ''] },
      resort: { $cond: [{ $eq: [{ $type: '$resort' }, 'string'] }, '$resort', ''] },
      capacity: 1, reservedSeats: 1, bookedSeats: 1, confirmedReservations: 1, cancelledReservations: 1,
      remainingSeats: { $max: [0, { $subtract: ['$capacity', '$bookedSeats'] }] },
      configured: { $gt: ['$capacity', 0] },
      consistent: { $and: ['$_validCapacity', '$_validReserved', { $eq: ['$_invalidReservations', 0] }, { $eq: ['$reservedSeats', '$bookedSeats'] }, { $lte: ['$bookedSeats', '$capacity'] }] }
    } },
    { $sort: { code: 1, _id: 1 } }
  );
  return pipeline;
}
async function getAvailability({ tripId, session, report = false } = {}) {
  const query = Trip.aggregate(availabilityPipeline(tripId));
  if (session) query.session(session);
  const rows = await query.exec();
  if (report) return rows;
  return rows.map(({ confirmedReservations, cancelledReservations, ...row }) => row);
}
function reportTotals(trips) {
  return trips.reduce((totals, trip) => ({
    capacity: totals.capacity + trip.capacity,
    bookedSeats: totals.bookedSeats + trip.bookedSeats,
    remainingSeats: totals.remainingSeats + trip.remainingSeats
  }), { capacity: 0, bookedSeats: 0, remainingSeats: 0 });
}
module.exports = { validIntegerExpression, availabilityPipeline, getAvailability, reportTotals };
