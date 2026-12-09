'use strict';

const path = require('path');
// Resolve .env from the project root, including when the admin CLI is called elsewhere.
require('dotenv').config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

if (typeof process.env.JWT_SECRET !== 'string' || !process.env.JWT_SECRET.trim()) {
  throw new Error('JWT_SECRET is required. Set it in the project .env before starting Travlr.');
}

module.exports = {
  jwtSecret: process.env.JWT_SECRET,
  databaseUri: process.env.MONGODB_URI || `mongodb://${process.env.DB_HOST || '127.0.0.1'}/travlr`
};
