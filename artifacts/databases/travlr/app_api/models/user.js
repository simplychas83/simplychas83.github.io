'use strict';

const mongoose = require('mongoose');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { jwtSecret } = require('../config/environment');

const userSchema = new mongoose.Schema({
  email: { type: String, unique: true, required: true, maxlength: 254 },
  name: { type: String, required: true, maxlength: 100 },
  role: { type: String, enum: ['customer', 'admin'], default: 'customer', required: true },
  hash: String,
  salt: String
});

// Preserve the original parameters so pre-enhancement accounts still work.
// PBKDF2 with 1,000 iterations is legacy behavior, NOT production password hardening.
userSchema.methods.setPassword = function(password) {
  this.salt = crypto.randomBytes(16).toString('hex');
  this.hash = crypto.pbkdf2Sync(password, this.salt, 1000, 64, 'sha512').toString('hex');
};

userSchema.methods.validPassword = function(password) {
  if (typeof this.salt !== 'string' || typeof this.hash !== 'string' || !/^[a-f0-9]{128}$/i.test(this.hash)) {
    return false;
  }
  const enteredHash = crypto.pbkdf2Sync(password, this.salt, 1000, 64, 'sha512');
  const storedHash = Buffer.from(this.hash, 'hex');
  return storedHash.length === enteredHash.length && crypto.timingSafeEqual(storedHash, enteredHash);
};

userSchema.methods.generateJWT = function() {
  return jwt.sign({
    _id: this._id,
    email: this.email,
    name: this.name,
    // Missing/unknown database roles never produce an administrative claim.
    role: this.role === 'admin' ? 'admin' : 'customer'
  }, jwtSecret, { algorithm: 'HS256', expiresIn: '1h' });
};

module.exports = mongoose.model('users', userSchema);
