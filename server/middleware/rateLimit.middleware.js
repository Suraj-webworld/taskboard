const { AppError } = require('../utils/errors');

const stores = new Set();

/**
 * Lightweight in-memory sliding-window rate limiter middleware.
 */
function createRateLimiter({ windowMs, maxRequests, keyGenerator, message }) {
  const hits = new Map();
  stores.add(hits);

  return function rateLimiter(req, res, next) {
    const now = Date.now();
    const cutoff = now - windowMs;
    const key = keyGenerator ? keyGenerator(req) : req.ip || 'unknown';

    const timestamps = (hits.get(key) || []).filter((ts) => ts > cutoff);
    if (timestamps.length >= maxRequests) {
      const oldest = timestamps[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return next(
        new AppError(
          429,
          message || `Too many requests. Please try again in ${retryAfterSeconds} second(s).`,
          { code: 'RATE_LIMITED', retryAfterSeconds }
        )
      );
    }

    timestamps.push(now);
    hits.set(key, timestamps);
    return next();
  };
}

function clearRateLimitStores() {
  for (const store of stores) {
    store.clear();
  }
}

module.exports = { createRateLimiter, clearRateLimitStores };
