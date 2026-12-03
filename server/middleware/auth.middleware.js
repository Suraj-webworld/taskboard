const jwt = require('jsonwebtoken');
const config = require('../config');
const { getDb } = require('../db');
const { AppError } = require('../utils/errors');

/**
 * Middleware to verify JWT Bearer token and attach authenticated user to req.user.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'Authentication required. Please log in.'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError(401, 'Authentication token is missing.'));
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    const db = getDb();
    const user = db
      .prepare('SELECT id, name, email, created_at FROM users WHERE id = ?')
      .get(decoded.userId);

    if (!user) {
      return next(new AppError(401, 'Invalid session. User account not found.'));
    }

    req.user = user;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError(401, 'Session expired. Please log in again.'));
    }
    return next(new AppError(401, 'Invalid authentication token.'));
  }
}

module.exports = { authenticate };
