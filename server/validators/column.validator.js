const { AppError } = require('../utils/errors');

function validateCreateColumn(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (name.length < 1 || name.length > 60) {
    throw new AppError(400, 'Column name must be between 1 and 60 characters.');
  }
  return { name };
}

function validateUpdateColumn(body) {
  const result = {};

  if (body?.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 1 || name.length > 60) {
      throw new AppError(400, 'Column name must be between 1 and 60 characters.');
    }
    result.name = name;
  }

  if (body?.position !== undefined) {
    const pos = Number(body.position);
    if (!Number.isInteger(pos) || pos < 0) {
      throw new AppError(400, 'Column position must be a non-negative integer.');
    }
    result.position = pos;
  }

  if (result.name === undefined && result.position === undefined) {
    throw new AppError(400, 'Provide a column name or position to update.');
  }

  return result;
}

module.exports = {
  validateCreateColumn,
  validateUpdateColumn
};
