const { AppError } = require('../utils/errors');

function validateCreateComment(body) {
  const content = typeof body?.content === 'string' ? body.content.trim() : '';
  if (content.length < 1 || content.length > 2000) {
    throw new AppError(400, 'Comment must be between 1 and 2000 characters.');
  }
  return { content };
}

module.exports = { validateCreateComment };
