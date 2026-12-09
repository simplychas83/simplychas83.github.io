'use strict';

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function emailLookup(value) {
  // Escape regex metacharacters and anchor the match: email input is never a query operator.
  return new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
}

function isValidEmail(value) {
  // A practical email check, not a claim of full RFC mailbox verification.
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validateAuthInput(body, registering) {
  const errors = {};
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const email = normalizeEmail(input.email);
  if (!isValidEmail(email)) errors.email = 'A valid email address (maximum 254 characters) is required.';

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (registering && (!name || name.length > 100 || /[\u0000-\u001f\u007f<>]/.test(name))) {
    errors.name = 'Name must contain 1 to 100 characters without HTML or control characters.';
  }
  // Do not trim passwords. Existing accounts may have a shorter password or spaces.
  const minimum = registering ? 8 : 1;
  if (typeof input.password !== 'string' || input.password.length < minimum || input.password.length > 256) {
    errors.password = `Password must contain ${minimum} to 256 characters.`;
  }
  return { errors, value: { email, name, password: input.password } };
}

module.exports = { normalizeEmail, emailLookup, isValidEmail, validateAuthInput };
