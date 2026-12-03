const boardService = require('../services/board.service');
const { validateBoardInput, validateAddMember } = require('../validators/board.validator');
const { sendSuccess, parseId } = require('../utils/response');
const { AppError } = require('../utils/errors');

function listBoards(req, res, next) {
  try {
    const boards = boardService.listBoardsForUser(req.user.id);
    return sendSuccess(res, 200, { boards });
  } catch (err) {
    return next(err);
  }
}

function createBoard(req, res, next) {
  try {
    const input = validateBoardInput(req.body);
    const data = boardService.createBoard(req.user.id, input);
    return sendSuccess(res, 201, data, 'Board created successfully.');
  } catch (err) {
    return next(err);
  }
}

function getBoard(req, res, next) {
  try {
    const boardId = parseId(req.params.id);
    if (!boardId) throw new AppError(400, 'Invalid board ID.');

    const data = boardService.getBoardDetail(boardId, req.user.id);
    return sendSuccess(res, 200, data);
  } catch (err) {
    return next(err);
  }
}

function updateBoard(req, res, next) {
  try {
    const boardId = parseId(req.params.id);
    if (!boardId) throw new AppError(400, 'Invalid board ID.');

    const input = validateBoardInput(req.body);
    const board = boardService.updateBoard(boardId, req.user.id, input);
    return sendSuccess(res, 200, { board }, 'Board updated successfully.');
  } catch (err) {
    return next(err);
  }
}

function deleteBoard(req, res, next) {
  try {
    const boardId = parseId(req.params.id);
    if (!boardId) throw new AppError(400, 'Invalid board ID.');

    const data = boardService.deleteBoard(boardId, req.user.id);
    return sendSuccess(res, 200, data, 'Board deleted successfully.');
  } catch (err) {
    return next(err);
  }
}

function addMember(req, res, next) {
  try {
    const boardId = parseId(req.params.id);
    if (!boardId) throw new AppError(400, 'Invalid board ID.');

    const input = validateAddMember(req.body);
    const member = boardService.addBoardMember(boardId, req.user.id, input);
    return sendSuccess(res, 201, { member }, 'Member added to board.');
  } catch (err) {
    return next(err);
  }
}

function removeMember(req, res, next) {
  try {
    const boardId = parseId(req.params.id);
    const userId = parseId(req.params.userId);
    if (!boardId || !userId) throw new AppError(400, 'Invalid board or user ID.');

    const data = boardService.removeBoardMember(boardId, req.user.id, userId);
    return sendSuccess(res, 200, data, 'Member removed from board.');
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listBoards,
  createBoard,
  getBoard,
  updateBoard,
  deleteBoard,
  addMember,
  removeMember
};
