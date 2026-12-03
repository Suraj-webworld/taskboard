/**
 * Send a consistent JSON success response.
 */
function sendSuccess(res, statusCode, data, message = null) {
  const payload = { success: true, data };
  if (message) {
    payload.message = message;
  }
  return res.status(statusCode).json(payload);
}

/**
 * Parse a positive integer route parameter or throw 400.
 */
function parseId(value, label = 'ID') {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

module.exports = { sendSuccess, parseId };
