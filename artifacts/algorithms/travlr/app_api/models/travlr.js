'use strict';

const mongoose = require('mongoose');
const { STRING_LIMITS, CODE_PATTERN, IMAGE_PATTERN, isValidPrice } = require('../validation/trips');

// Keep the original collection and String price contract for Angular and sample data.
const tripSchema = new mongoose.Schema({
  code: { type: String, required: true, index: true, maxlength: STRING_LIMITS.code, match: CODE_PATTERN },
  name: { type: String, required: true, index: true, maxlength: STRING_LIMITS.name },
  length: { type: String, required: true, maxlength: STRING_LIMITS.length },
  start: { type: Date, required: true },
  resort: { type: String, required: true, maxlength: STRING_LIMITS.resort },
  perPerson: { type: String, required: true, validate: { validator: isValidPrice, message: 'Price must be a positive decimal string with at most two decimal places.' } },
  image: { type: String, required: true, maxlength: STRING_LIMITS.image, match: IMAGE_PATTERN },
  description: { type: String, required: true, maxlength: STRING_LIMITS.description }
});

module.exports = mongoose.model('trips', tripSchema);
