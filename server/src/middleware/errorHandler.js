const mongoose = require('mongoose');

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function validateObjectId(req, _res, next) {
  if (!mongoose.isValidObjectId(req.params.id)) return next(new HttpError(400, 'Invalid subscription id'));
  next();
}

function notFound(req, _res, next) {
  next(new HttpError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, _req, res, _next) {
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]));
    return res.status(400).json({ message: 'Validation failed', details });
  }
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ message: `Invalid value for "${err.path}"`, details: { [err.path]: 'Invalid value' } });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Request body is not valid JSON', details: {} });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Request body is too large', details: {} });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message, details: err.details || {} });
  }

  console.error(err);
  res.status(500).json({ message: 'Something went wrong on the server', details: {} });
}

module.exports = { HttpError, asyncHandler, validateObjectId, notFound, errorHandler };
