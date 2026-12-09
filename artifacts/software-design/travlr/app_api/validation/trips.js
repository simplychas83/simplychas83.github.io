'use strict';

const sanitizeHtml = require('sanitize-html');
const TRIP_FIELDS = Object.freeze(['code', 'name', 'length', 'start', 'resort', 'perPerson', 'image', 'description']);
const STRING_LIMITS = Object.freeze({ code: 32, name: 120, length: 80, resort: 160, image: 120, description: 10000 });
const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
const PRICE_PATTERN = /^\d{1,7}(?:\.\d{1,2})?$/;
const IMAGE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*\.(?:jpg|jpeg|png|gif|webp)$/i;

function isValidPrice(value) {
  return typeof value === 'string' && PRICE_PATTERN.test(value) && Number(value) > 0;
}

function isValidDate(value) {
  if (typeof value !== 'string') return false;
  // Support Angular's date-only value and ISO timestamps used by the sample data.
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) return false;
  // Date.parse alone normalizes February 30; check calendar components explicitly.
  const calendar = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`);
  return calendar.getUTCFullYear() === Number(match[1]) &&
    calendar.getUTCMonth() + 1 === Number(match[2]) && calendar.getUTCDate() === Number(match[3]);
}

function validateTripInput(body) {
  const errors = {};
  const value = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { value, errors: { body: 'A JSON object containing all trip fields is required.' } };
  }
  // Copy only known fields; never pass req.body, operators, IDs, or roles to Mongoose.
  for (const field of TRIP_FIELDS) {
    if (typeof body[field] !== 'string' || !body[field].trim()) {
      errors[field] = 'A nonempty string is required.';
      continue;
    }
    value[field] = body[field].trim();
    const limit = STRING_LIMITS[field];
    if (limit && value[field].length > limit) errors[field] = `Must not exceed ${limit} characters.`;
    if (field !== 'description' && /[\u0000-\u001f\u007f<>]/.test(value[field])) {
      errors[field] = 'HTML and control characters are not allowed.';
    }
  }
  if (value.code && !CODE_PATTERN.test(value.code)) errors.code = 'Use 1 to 32 letters, digits, hyphens, or underscores.';
  if (value.perPerson && !isValidPrice(value.perPerson)) {
    errors.perPerson = 'Price must be a positive decimal string with at most 7 integer digits and 2 decimal places.';
  }
  if (value.start && !isValidDate(value.start)) errors.start = 'Use a valid ISO date or timestamp. Past dates are allowed.';
  if (value.image && !IMAGE_PATTERN.test(value.image)) {
    errors.image = 'Use a simple image filename ending in jpg, jpeg, png, gif, or webp; no directories or URLs.';
  }
  if (value.description) {
    value.description = sanitizeHtml(value.description, {
      allowedTags: ['p', 'br', 'strong', 'em', 'b', 'i', 'ul', 'ol', 'li'],
      allowedAttributes: {},
      disallowedTagsMode: 'discard'
    });
    if (!sanitizeHtml(value.description, { allowedTags: [], allowedAttributes: {} }).trim()) {
      errors.description = 'Description must contain readable text after sanitization.';
    }
  }
  return { value, errors };
}

function validateTrip(req, res, next) {
  const { value, errors } = validateTripInput(req.body);
  if (Object.keys(errors).length) return res.status(400).json({ message: 'Validation failed.', errors });
  req.trip = value;
  return next();
}

function validateTripCode(req, res, next) {
  if (!CODE_PATTERN.test(req.params.tripCode)) {
    return res.status(400).json({ message: 'Invalid trip code.', errors: { code: 'Use 1 to 32 letters, digits, hyphens, or underscores.' } });
  }
  return next();
}

module.exports = { TRIP_FIELDS, STRING_LIMITS, CODE_PATTERN, IMAGE_PATTERN, isValidPrice, isValidDate, validateTripInput, validateTrip, validateTripCode };
