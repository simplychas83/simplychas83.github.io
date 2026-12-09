'use strict';

const jwt = require('jsonwebtoken');
const { jwtSecret } = require('../config/environment');
const knownRoles = ['customer', 'admin'];

function authenticateJWT(req, res, next) {
  const header = req.get('Authorization');
  // Exactly "Bearer <token>": no alternate scheme, extra spaces, or extra parts.
  const match = typeof header === 'string' && /^Bearer ([^\s]+)$/.exec(header);
  if (!match) {
    return res.status(401).json({ message: 'A valid Bearer token is required.' });
  }

  let payload;
  try {
    payload = jwt.verify(match[1], jwtSecret, { algorithms: ['HS256'] });
    // Require an exp claim as well as checking its expiration in jwt.verify.
    if (!payload || typeof payload !== 'object' || !Number.isFinite(payload.exp)) {
      throw new Error('Token must contain an expiration.');
    }
  } catch (error) {
    const message = error.name === 'TokenExpiredError'
      ? 'Authentication token has expired.' : 'Authentication token is invalid.';
    return res.status(401).json({ message }); // STOP: never reach a write controller.
  }

  // Old tokens without a role receive the lowest privilege, not administrative access.
  // Unknown role claims remain unknown and are denied by requireRole.
  req.auth = { ...payload, role: payload.role === undefined ? 'customer' : payload.role };
  return next();
}

function requireRole(...allowedRoles) {
  if (!allowedRoles.length || allowedRoles.some(role => !knownRoles.includes(role))) {
    throw new Error('requireRole must be configured with known application roles.');
  }
  return (req, res, next) => {
    if (!req.auth) {
      return res.status(401).json({ message: 'Authentication is required.' });
    }
    if (!knownRoles.includes(req.auth.role) || !allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({ message: 'You do not have permission to perform this action.' });
    }
    return next();
  };
}

module.exports = { authenticateJWT, requireRole };
