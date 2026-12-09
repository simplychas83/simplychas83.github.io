'use strict';
const { getAvailability, reportTotals } = require('../services/availability');
const { requireIdentity, setCapacity } = require('../services/reservations');
const { isObjectId, validateCapacityInput } = require('../validation/reservations');
const { safe, emptyQuery, invalid } = require('./reservations');
async function publicAvailability(req, res, next) {
  if (emptyQuery(req, res)) return;
  return safe(res, next, async () => res.status(200).json(await getAvailability()));
}
async function report(req, res, next) {
  if (emptyQuery(req, res)) return;
  return safe(res, next, async () => {
    await requireIdentity(req.auth, { adminOnly: true });
    const trips = await getAvailability({ report: true });
    return res.status(200).json({ trips, totals: reportTotals(trips) });
  });
}
async function capacity(req, res, next) {
  if (emptyQuery(req, res)) return;
  if (!isObjectId(req.params.tripId)) return invalid(res, { tripId: 'Use a 24-character hexadecimal trip ID.' });
  const { value, errors } = validateCapacityInput(req.body);
  if (Object.keys(errors).length) return invalid(res, errors);
  return safe(res, next, async () => res.status(200).json(await setCapacity(req.auth, req.params.tripId, value.capacity)));
}
module.exports = { publicAvailability, report, capacity };
