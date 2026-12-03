const { AppError } = require('../utils/errors');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateRegister(body) {
  const errors = [];
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (name.length < 2 || name.length > 80) {
    errors.push('Full name must be between 2 and 80 characters.');
  }
  if (!EMAIL_REGEX.test(email) || email.length > 120) {
    errors.push('Please provide a valid email address.');
  }
  if (password.length < 6 || password.length > 128) {
    errors.push('Password must be between 6 and 128 characters.');
  }

  if (errors.length > 0) {
    throw new AppError(400, errors[0], errors);
  }

  return { name, email, password };
}

function validateLogin(body) {
  const errors = [];
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!EMAIL_REGEX.test(email)) {
    errors.push('Please provide a valid email address.');
  }
  if (!password) {
    errors.push('Password is required.');
  }

  if (errors.length > 0) {
    throw new AppError(400, errors[0], errors);
  }

  return { email, password };
}

module.exports = {
  validateRegister,
  validateLogin,
  EMAIL_REGEX
};
