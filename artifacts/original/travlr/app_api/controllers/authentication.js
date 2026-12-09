const mongoose = require('mongoose');
const passport = require('passport');
const User = require('../models/user');

// POST: /register
const register = async (req, res) => {
  // Make sure all registration fields were sent
  if (!req.body.name || !req.body.email || !req.body.password) {
    return res
      .status(400)
      .json({ message: 'All fields required' });
  }

  const user = new User({
    name: req.body.name,
    email: req.body.email,
    password: ''
  });

  // Hash the entered password before saving the user
  user.setPassword(req.body.password);

  const q = await user.save();

  if (!q) {
    return res
      .status(400)
      .json({ message: 'Unable to create user' });
  }

  // Return a JSON Web Token for the newly registered user
  const token = user.generateJWT();

  return res
    .status(200)
    .json(token);
};

// POST: /login
const login = (req, res) => {
  // Make sure the email and password were sent
  if (!req.body.email || !req.body.password) {
    return res
      .status(400)
      .json({ message: 'All fields required' });
  }

  // Give the login check to Passport's local authentication strategy
  passport.authenticate('local', (err, user, info) => {
    if (err) {
      return res
        .status(404)
        .json(err);
    }

    if (user) {
      // Login succeeded, so generate and return a JWT
      const token = user.generateJWT();

      return res
        .status(200)
        .json({ token });
    }

    // Login failed because the account was not found or password was incorrect
    return res
      .status(401)
      .json(info);
  })(req, res);
};

module.exports = {
  register,
  login
};