'use strict';
const OBJECT_ID_PATTERN = /^[a-fA-F0-9]{24}$/;
// RFC UUIDs, including browser crypto.randomUUID() v4; reject nil/invalid variants.
const UUID_PATTERN = /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89abAB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}$/;
function fullMatch(pattern, value) {
  if (typeof value !== 'string') return false;
  const match = pattern.exec(value);
  return !!match && match[0] === value;
}
const isObjectId = value => fullMatch(OBJECT_ID_PATTERN, value);
const isUUID = value => fullMatch(UUID_PATTERN, value);
const isSeatCount = value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 100000;
const isTravelers = value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 100;
function exactBody(body, keys) {
  const errors = Object.create(null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    errors.body = 'A JSON object is required.';
  } else {
    for (const key of Object.keys(body)) if (!keys.includes(key)) errors[key] = 'This field is not allowed.';
    for (const key of keys) if (!Object.prototype.hasOwnProperty.call(body, key)) errors[key] = 'This field is required.';
  }
  return errors;
}
function validateCreateInput(body) {
  const errors = exactBody(body, ['tripId', 'travelers', 'requestId']);
  const input = body && typeof body === 'object' ? body : {};
  if (!isObjectId(input.tripId)) errors.tripId = 'Use a 24-character hexadecimal trip ID.';
  if (!isTravelers(input.travelers)) errors.travelers = 'Travelers must be a JSON integer from 1 to 100.';
  if (!isUUID(input.requestId)) errors.requestId = 'A valid UUID request ID is required.';
  return { errors, value: { tripId: isObjectId(input.tripId) ? input.tripId.toLowerCase() : '', travelers: input.travelers, requestId: isUUID(input.requestId) ? input.requestId.toLowerCase() : '' } };
}
function validateCancelInput(body) {
  const errors = exactBody(body, ['status']);
  if (!body || body.status !== 'cancelled') errors.status = 'Only cancellation is permitted.';
  return { errors, value: { status: 'cancelled' } };
}
function validateCapacityInput(body) {
  const errors = exactBody(body, ['capacity']);
  if (!body || !isSeatCount(body.capacity)) errors.capacity = 'Capacity must be a JSON integer from 0 to 100000.';
  return { errors, value: { capacity: body && body.capacity } };
}
function readRawQuery(req) {
  const url = typeof req.originalUrl === 'string' ? req.originalUrl : req.url;
  if (typeof url !== 'string') return req.query || {};
  const query = Object.create(null);
  const separator = url.indexOf('?');
  for (const [key, value] of new URLSearchParams(separator === -1 ? '' : url.slice(separator + 1))) {
    if (Object.prototype.hasOwnProperty.call(query, key)) query[key] = [query[key], value];
    else query[key] = value;
  }
  return query;
}
function validateHistoryInput(query) {
  const errors = Object.create(null);
  let page = 1;
  if (!query || typeof query !== 'object' || Array.isArray(query)) errors.query = 'Query must contain optional page only.';
  else {
    for (const key of Object.keys(query)) if (key !== 'page') errors[key] = 'Unknown query parameter.';
    if (Object.prototype.hasOwnProperty.call(query, 'page')) {
      if (!fullMatch(/^[1-9][0-9]{0,5}$/, query.page) || Number(query.page) > 100000) errors.page = 'Supply one positive decimal page number from 1 to 100000.';
      else page = Number(query.page);
    }
  }
  return { errors, value: { page } };
}
module.exports = { OBJECT_ID_PATTERN, UUID_PATTERN, isObjectId, isUUID, isSeatCount, isTravelers, validateCreateInput, validateCancelInput, validateCapacityInput, validateHistoryInput, readRawQuery };
