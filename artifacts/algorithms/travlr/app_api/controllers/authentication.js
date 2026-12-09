'use strict';

const passport = require('passport');
const User = require('../models/user');
const { validateAuthInput, emailLookup } = require('../validation/authentication');

async function register(req, res) {
  const { value, errors } = validateAuthInput(req.body, true);
  if (Object.keys(errors).length) return res.status(400).json({ message: 'Validation failed.', errors });

  if (await User.exists({ email: emailLookup(value.email) })) {
    return res.status(409).json({ message: 'An account with that email already exists.' });
  }

  // Public input cannot set role, hash, salt, _id, or any other account properties.
  const user = new User({ name: value.name, email: value.email, role: 'customer' });
  user.setPassword(value.password);
  await user.save();
  return res.status(200).json({ token: user.generateJWT() });
}

function login(req, res, next) {
  const { value, errors } = validateAuthInput(req.body, false);
  if (Object.keys(errors).length) return res.status(400).json({ message: 'Validation failed.', errors });
  req.body.email = value.email;

  return passport.authenticate('local', (error, user) => {
    if (error) return next(error);
    if (!user) return res.status(401).json({ message: 'Email or password is incorrect.' });
    try {
      return res.status(200).json({ token: user.generateJWT() });
    } catch (signingError) {
      return next(signingError);
    }
  })(req, res, next);
}

module.exports = { register, login };
