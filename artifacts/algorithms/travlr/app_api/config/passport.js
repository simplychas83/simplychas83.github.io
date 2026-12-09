'use strict';

const passport = require('passport');
const LocalStrategy = require('passport-local').Strategy;
const User = require('../models/user');
const { emailLookup } = require('../validation/authentication');

passport.use(new LocalStrategy({ usernameField: 'email' }, async (email, password, done) => {
  try {
    const user = await User.findOne({ email: emailLookup(email) }).exec();
    // Keep login errors generic instead of revealing whether an email is registered.
    if (!user || !user.validPassword(password)) {
      return done(null, false, { message: 'Email or password is incorrect.' });
    }
    return done(null, user);
  } catch (error) {
    return done(error);
  }
}));
