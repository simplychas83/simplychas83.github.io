'use strict';
const mongoose = require('mongoose');
const { isUUID, isTravelers } = require('../validation/reservations');
const reservationSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'users', required: true, immutable: true },
  trip: { type: mongoose.Schema.Types.ObjectId, ref: 'trips', required: true, immutable: true },
  travelers: { type: Number, required: true, immutable: true, validate: { validator: isTravelers, message: 'Travelers must be an integer from 1 to 100.' } },
  bookedAt: { type: Date, required: true, default: Date.now, immutable: true },
  status: { type: String, enum: ['confirmed', 'cancelled'], required: true, default: 'confirmed' },
  cancelledAt: { type: Date, default: null },
  requestId: { type: String, required: true, immutable: true, lowercase: true, validate: { validator: isUUID, message: 'A valid UUID request ID is required.' } }
}, { collection: 'reservations' });
reservationSchema.index({ customer: 1, bookedAt: -1, _id: -1 }, { name: 'customer_history' });
reservationSchema.index({ trip: 1, status: 1 }, { name: 'trip_status' });
reservationSchema.index({ customer: 1, requestId: 1 }, { unique: true, name: 'customer_request_unique' });
module.exports = mongoose.model('reservations', reservationSchema);
