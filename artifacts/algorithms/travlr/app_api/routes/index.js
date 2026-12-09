'use strict';

const router = require('express').Router();
const trips = require('../controllers/trips');
const authentication = require('../controllers/authentication');
const { authenticateJWT, requireRole } = require('../middleware/authentication');
const { asyncHandler } = require('../middleware/errors');
const { validateTrip, validateTripCode } = require('../validation/trips');
const { validateSearch } = require('../validation/search');

router.post('/login', authentication.login);
router.post('/register', asyncHandler(authentication.register));

router.route('/trips')
  .get(asyncHandler(trips.tripsList))
  .post(authenticateJWT, requireRole('admin'), validateTrip, asyncHandler(trips.tripsAddTrip));

// Reserve the literal search path before /trips/:tripCode can consume it.
router.get('/trips/search', validateSearch, asyncHandler(trips.tripsSearch));

router.route('/trips/:tripCode')
  .get(validateTripCode, asyncHandler(trips.tripsFindByCode))
  .put(authenticateJWT, requireRole('admin'), validateTripCode, validateTrip, asyncHandler(trips.tripsUpdateTrip));

router.use((req, res) => res.status(404).json({ message: 'API route not found.' }));

module.exports = router;
