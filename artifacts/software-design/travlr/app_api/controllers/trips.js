'use strict';

const Trip = require('../models/travlr');

async function tripsList(req, res) {
  const trips = await Trip.find({}).exec();
  return res.status(200).json(trips); // An empty database has a valid empty collection.
}

async function tripsFindByCode(req, res) {
  const trips = await Trip.find({ code: req.params.tripCode }).exec();
  if (!trips.length) return res.status(404).json({ message: 'Trip not found.' });
  // Deliberately preserve Trip[] because the existing Angular application uses [0].
  return res.status(200).json(trips);
}

async function tripsAddTrip(req, res) {
  const trip = await Trip.create(req.trip);
  return res.status(201).json(trip);
}

async function tripsUpdateTrip(req, res) {
  const trip = await Trip.findOneAndUpdate(
    { code: req.params.tripCode },
    { $set: req.trip },
    { new: true, runValidators: true, upsert: false }
  ).exec();
  if (!trip) return res.status(404).json({ message: 'Trip not found.' });
  return res.status(200).json(trip); // Return the updated record, not the original record.
}

module.exports = { tripsList, tripsFindByCode, tripsAddTrip, tripsUpdateTrip };
