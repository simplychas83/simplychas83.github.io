'use strict';

// Load .env and fail clearly on a missing signing secret BEFORE importing application modules.
require('./app_api/config/environment');
const createError = require('http-errors');
const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const logger = require('morgan');
const handlebars = require('hbs');
const passport = require('passport');
require('./app_api/config/passport');
require('./app_api/models/db'); // Skips automatic database connections under NODE_ENV=test.

const apiRouter = require('./app_api/routes/index');
const { apiErrorHandler } = require('./app_api/middleware/errors');
const indexRouter = require('./app_server/routes/index');
const usersRouter = require('./app_server/routes/users');
const travelRouter = require('./app_server/routes/travel');
const app = express();

app.set('views', path.join(__dirname, 'app_server', 'views'));
handlebars.registerPartials(path.join(__dirname, 'app_server', 'views', 'partials'));
app.set('view engine', 'hbs');
if (process.env.NODE_ENV !== 'test') app.use(logger('dev'));

// CORS must precede parsers so invalid API requests also receive the expected headers.
app.use('/api', (req, res, next) => {
  res.header('Access-Control-Allow-Origin', 'http://localhost:4200');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  return next();
});
app.use(express.json({ limit: '32kb' }));
app.use(express.urlencoded({ extended: false, limit: '32kb' }));
app.use(cookieParser());
app.use(passport.initialize());

// Mount the API before static/customer routes; all /api failures remain JSON.
app.use('/api', apiRouter);
app.use('/api', apiErrorHandler);
app.use(express.static(path.join(__dirname, 'public')));
app.use('/', indexRouter);
app.use('/users', usersRouter);
app.use('/travel', travelRouter);

app.use((req, res, next) => next(createError(404)));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  // Keep the original customer-facing HTML error page contract.
  res.locals.message = error.message;
  res.locals.error = req.app.get('env') === 'development' ? error : {};
  res.status(error.status || 500);
  return res.render('error');
});

module.exports = app;
