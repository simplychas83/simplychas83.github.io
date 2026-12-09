'use strict';

const router = require('express').Router();
const trips = require('../controllers/trips');
const authentication = require('../controllers/authentication');
const reservations = require('../controllers/reservations');
const availability = require('../controllers/availability');
const { authenticateJWT, requireRole } = require('../middleware/authentication');
const { asyncHandler } = require('../middleware/errors');
const { validateTrip, validateTripCode } = require('../validation/trips');
const { validateSearch } = require('../validation/search');

router.post('/login', authentication.login);
router.post('/register', asyncHandler(authentication.register));

router.get('/availability', availability.publicAvailability);
router.get('/reports/availability', authenticateJWT, requireRole('admin'), availability.report);
router.put('/trips/:tripId/capacity', authenticateJWT, requireRole('admin'), availability.capacity);
router.route('/reservations')
  .post(authenticateJWT, requireRole('customer', 'admin'), reservations.create)
  .get(authenticateJWT, requireRole('customer', 'admin'), reservations.list);
router.patch('/reservations/:reservationId', authenticateJWT, requireRole('customer', 'admin'), reservations.cancel);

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
