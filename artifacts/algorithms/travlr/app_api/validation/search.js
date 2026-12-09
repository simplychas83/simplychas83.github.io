'use strict';

const SEARCH_KEYS = Object.freeze(['destination', 'maxPrice']);
const PRICE_PATTERN = /^[0-9]{1,7}(?:\.[0-9]{1,2})?$/;

/** Parse positive decimal strings without multiplying a binary floating price. */
function priceToCents(value) {
  if (typeof value !== 'string') return null;
  const match = PRICE_PATTERN.exec(value);
  // The full-match check also rejects a trailing newline (JavaScript's $ permits it).
  if (!match || match[0] !== value) return null;
  const [whole, fraction = ''] = value.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return cents > 0 ? cents : null;
}

function validateSearchInput(query) {
  const value = { destination: '', maxPrice: '' };
  // A null prototype makes even unknown keys such as __proto__ safe error keys.
  const errors = Object.create(null);
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    errors.query = 'Search criteria must be an object containing optional strings.';
    return { value, errors };
  }
  for (const key of Object.keys(query)) {
    if (!SEARCH_KEYS.includes(key)) errors[key] = 'Unknown search criterion.';
  }
  for (const key of SEARCH_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(query, key)) continue;
    if (typeof query[key] !== 'string') {
      errors[key] = 'Supply one string value; arrays, objects, and repeated parameters are not allowed.';
      continue;
    }
    value[key] = query[key].trim();
  }
  if (typeof query.destination === 'string') {
    if (/[\u0000-\u001f\u007f-\u009f<>]/.test(query.destination)) {
      errors.destination = 'HTML and control characters are not allowed.';
    } else if (value.destination.length > 120) {
      errors.destination = 'Destination or resort must not exceed 120 characters.';
    }
  }
  if (value.maxPrice && priceToCents(value.maxPrice) === null) {
    errors.maxPrice = 'Maximum price must be a positive decimal string with at most 7 integer digits and 2 decimal places.';
  }
  return { value, errors };
}

function readSearchQuery(req) {
  const url = typeof req.originalUrl === 'string' ? req.originalUrl : req.url;
  if (typeof url !== 'string') return req.query;
  const query = Object.create(null);
  const separator = url.indexOf('?');
  const parameters = new URLSearchParams(separator === -1 ? '' : url.slice(separator + 1));
  // Read original keys instead of trusting Express's object parser: that parser
  // may discard prototype-shaped keys that must count as unknown criteria.
  for (const [key, value] of parameters) {
    if (Object.prototype.hasOwnProperty.call(query, key)) {
      // Two entries suffice to mark repetition; never accumulate a long array.
      if (!Array.isArray(query[key])) query[key] = [query[key], value];
    } else {
      query[key] = value;
    }
  }
  return query;
}

function validateSearch(req, res, next) {
  const { value, errors } = validateSearchInput(readSearchQuery(req));
  if (Object.keys(errors).length) {
    return res.status(400).json({ message: 'Invalid search criteria.', errors });
  }
  req.searchCriteria = value;
  return next();
}

module.exports = { priceToCents, validateSearchInput, validateSearch };
