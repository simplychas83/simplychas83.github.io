'use strict';

// Express 4 does not automatically forward rejected promises to error middleware.
const asyncHandler = handler => (req, res, next) => {
  Promise.resolve().then(() => handler(req, res, next)).catch(next);
};

function apiErrorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Request body contains invalid JSON.' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Request body is too large.' });
  }
  if (error.code === 11000) {
    return res.status(409).json({ message: 'A record with those unique details already exists.' });
  }
  if (error.name === 'ValidationError') {
    const errors = Object.fromEntries(Object.entries(error.errors).map(([field, detail]) => [field, detail.message]));
    return res.status(400).json({ message: 'Validation failed.', errors });
  }
  if (error.name === 'CastError') {
    return res.status(400).json({ message: 'Invalid field value.', errors: { [error.path]: 'Invalid value.' } });
  }
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500
    ? error.status : 500;
  // Do not send stack traces, database errors, passwords, or connection details to clients.
  return res.status(status).json({ message: status === 500 ? 'An unexpected server error occurred.' : 'Invalid request.' });
}

module.exports = { asyncHandler, apiErrorHandler };
