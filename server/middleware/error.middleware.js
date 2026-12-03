const { AppError } = require('../utils/errors');

/**
 * Centralized Express error-handling middleware.
 */
function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  // Handle malformed JSON request bodies
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      error: { message: 'Malformed JSON in request body.' }
    });
  }

  // Handle known operational errors
  if (err instanceof AppError) {
    const body = {
      success: false,
      error: { message: err.message }
    };
    if (err.details) {
      body.error.details = err.details;
    }
    return res.status(err.statusCode).json(body);
  }

  // Handle SQLite constraint errors gracefully
  if (err && typeof err.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT')) {
    return res.status(400).json({
      success: false,
      error: { message: 'Database constraint violation. Please verify your input.' }
    });
  }

  console.error('Unhandled Server Error:', err);
  return res.status(500).json({
    success: false,
    error: { message: 'An unexpected internal server error occurred.' }
  });
}

/**
 * 404 handler for unknown API endpoints.
 */
function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    error: { message: `API endpoint ${req.method} ${req.originalUrl} not found.` }
  });
}

module.exports = { errorHandler, notFoundHandler };
