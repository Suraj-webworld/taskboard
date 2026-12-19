const jwt = require('jsonwebtoken');
const config = require('../config');
const { getDb } = require('../db');
const { AppError } = require('../utils/errors');

/**
 * Middleware to verify JWT Bearer token and attach verified user to req.user.
 * Explicitly rejects scoped verification-only tokens and unverified users.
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

    // Reject scoped tokens (such as email verification scope tokens)
    if (decoded.purpose) {
      return next(new AppError(401, 'Invalid session token scope.'));
    }

    const db = getDb();
    const user = db
      .prepare(
        'SELECT id, name, email, email_verified, verified_at, auth_version, created_at FROM users WHERE id = ?'
      )
      .get(decoded.userId);

    if (!user) {
      return next(new AppError(401, 'Invalid session. User account not found.'));
    }

    if (user.email_verified !== 1) {
      return next(
        new AppError(403, 'Email verification required before accessing this resource.', {
          code: 'EMAIL_VERIFICATION_REQUIRED'
        })
      );
    }

    if ((decoded.authVersion || 0) !== user.auth_version) {
      return next(new AppError(401, 'Session expired. Please log in again.'));
    }

    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      email_verified: true,
      verified_at: user.verified_at,
      created_at: user.created_at
    };
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError(401, 'Session expired. Please log in again.'));
    }
    return next(new AppError(401, 'Invalid authentication token.'));
  }
}

module.exports = { authenticate };
