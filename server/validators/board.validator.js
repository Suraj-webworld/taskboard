const { AppError } = require('../utils/errors');
const { EMAIL_REGEX } = require('./auth.validator');

function validateBoardInput(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const description = typeof body?.description === 'string' ? body.description.trim() : '';

  if (name.length < 1 || name.length > 100) {
    throw new AppError(400, 'Board name must be between 1 and 100 characters.');
  }
  if (description.length > 500) {
    throw new AppError(400, 'Board description cannot exceed 500 characters.');
  }

  return { name, description };
}

function validateAddMember(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_REGEX.test(email)) {
    throw new AppError(400, 'Please enter a valid member email address.');
  }
  return { email };
}

module.exports = {
  validateBoardInput,
  validateAddMember
};
