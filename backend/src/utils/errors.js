// A small error class so every error becomes the JSON shape defined in API.md:
//   { "error": { "code": "VALIDATION_ERROR", "message": "..." } }
class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Shortcuts. Use them anywhere:  throw badRequest('name is required');
const badRequest   = (msg) => new AppError(400, 'VALIDATION_ERROR', msg);
const unauthorized = (msg = 'Invalid or missing token') => new AppError(401, 'UNAUTHORIZED', msg);
const forbidden    = (msg = 'You are not allowed to do this') => new AppError(403, 'FORBIDDEN', msg);
const notFound     = (msg = 'Not found') => new AppError(404, 'NOT_FOUND', msg);
const conflict     = (code, msg) => new AppError(409, code, msg); // e.g. conflict('CAREGIVER_FULL', '...')

// Express 4 does not catch errors thrown inside async route handlers.
// Wrap every async handler with this so errors reach the error handler.
//   router.get('/', asyncHandler(async (req, res) => { ... }));
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { AppError, badRequest, unauthorized, forbidden, notFound, conflict, asyncHandler };
