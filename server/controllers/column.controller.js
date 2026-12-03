const columnService = require('../services/column.service');
const { validateCreateColumn, validateUpdateColumn } = require('../validators/column.validator');
const { sendSuccess, parseId } = require('../utils/response');
const { AppError } = require('../utils/errors');

function createColumn(req, res, next) {
  try {
    const boardId = parseId(req.params.id);
    if (!boardId) throw new AppError(400, 'Invalid board ID.');

    const input = validateCreateColumn(req.body);
    const column = columnService.createColumn(boardId, req.user.id, input);
    return sendSuccess(res, 201, { column }, 'Column created.');
  } catch (err) {
    return next(err);
  }
}

function updateColumn(req, res, next) {
  try {
    const columnId = parseId(req.params.id);
    if (!columnId) throw new AppError(400, 'Invalid column ID.');

    const input = validateUpdateColumn(req.body);
    const data = columnService.updateColumn(columnId, req.user.id, input);
    return sendSuccess(res, 200, data, 'Column updated.');
  } catch (err) {
    return next(err);
  }
}

function deleteColumn(req, res, next) {
  try {
    const columnId = parseId(req.params.id);
    if (!columnId) throw new AppError(400, 'Invalid column ID.');

    const data = columnService.deleteColumn(columnId, req.user.id);
    return sendSuccess(res, 200, data, 'Column deleted.');
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createColumn,
  updateColumn,
  deleteColumn
};
