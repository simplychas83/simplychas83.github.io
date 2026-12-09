'use strict';

const mongoose = require('mongoose');
const { STRING_LIMITS, CODE_PATTERN, IMAGE_PATTERN, isValidPrice } = require('../validation/trips');
const { isSeatCount } = require('../validation/reservations');

// Keep the original collection and String price contract for Angular and sample data.
const tripSchema = new mongoose.Schema({
  code: { type: String, required: true, index: true, maxlength: STRING_LIMITS.code, match: CODE_PATTERN },
  name: { type: String, required: true, index: true, maxlength: STRING_LIMITS.name },
  length: { type: String, required: true, maxlength: STRING_LIMITS.length },
  start: { type: Date, required: true },
  resort: { type: String, required: true, maxlength: STRING_LIMITS.resort },
  perPerson: { type: String, required: true, validate: { validator: isValidPrice, message: 'Price must be a positive decimal string with at most two decimal places.' } },
  image: { type: String, required: true, maxlength: STRING_LIMITS.image, match: IMAGE_PATTERN },
  description: { type: String, required: true, maxlength: STRING_LIMITS.description },
  capacity: { type: Number, default: 0, required: true, validate: { validator: isSeatCount, message: 'Capacity must be an integer from 0 to 100000.' } },
  reservedSeats: { type: Number, default: 0, required: true, validate: { validator: isSeatCount, message: 'Reserved seats must be an integer from 0 to 100000.' } }
});

// Supports capacity > 0 prefix filtering, not the remaining-seats subtraction.
tripSchema.index({ capacity: 1, reservedSeats: 1 }, { name: 'configured_capacity' });
module.exports = mongoose.model('trips', tripSchema);
