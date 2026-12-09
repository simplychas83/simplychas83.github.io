'use strict';
const service = require('../services/reservations');
const { isObjectId, validateCreateInput, validateCancelInput, validateHistoryInput, readRawQuery } = require('../validation/reservations');
function invalid(res, errors) { return res.status(400).json({ message: 'Invalid reservation input.', errors }); }
function emptyQuery(req, res) {
  const keys = Object.keys(readRawQuery(req));
  if (!keys.length) return false;
  invalid(res, { query: 'Query parameters are not supported for this operation.' });
  return true;
}
async function safe(res, next, work) {
  try { return await work(); }
  catch (error) {
    if (error instanceof service.ReservationError) return res.status(error.status).json({ message: error.message });
    return next(error);
  }
}
async function create(req, res, next) {
  if (emptyQuery(req, res)) return;
  const { value, errors } = validateCreateInput(req.body);
  if (Object.keys(errors).length) return invalid(res, errors);
  return safe(res, next, async () => {
    const result = await service.createReservation(req.auth, value);
    return res.status(result.created ? 201 : 200).json({ reservation: result.reservation });
  });
}
async function list(req, res, next) {
  const { value, errors } = validateHistoryInput(readRawQuery(req));
  if (Object.keys(errors).length) return invalid(res, errors);
  return safe(res, next, async () => res.status(200).json(await service.history(req.auth, value.page)));
}
async function cancel(req, res, next) {
  if (emptyQuery(req, res)) return;
  if (!isObjectId(req.params.reservationId)) return invalid(res, { reservationId: 'Use a 24-character hexadecimal reservation ID.' });
  const { errors } = validateCancelInput(req.body);
  if (Object.keys(errors).length) return invalid(res, errors);
  return safe(res, next, async () => res.status(200).json(await service.cancelReservation(req.auth, req.params.reservationId)));
}
module.exports = { create, list, cancel, safe, emptyQuery, invalid };
