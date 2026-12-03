const commentService = require('../services/comment.service');
const { validateCreateComment } = require('../validators/comment.validator');
const { sendSuccess, parseId } = require('../utils/response');
const { AppError } = require('../utils/errors');

function addComment(req, res, next) {
  try {
    const taskId = parseId(req.params.id);
    if (!taskId) throw new AppError(400, 'Invalid task ID.');

    const input = validateCreateComment(req.body);
    const comment = commentService.addComment(taskId, req.user.id, input);
    return sendSuccess(res, 201, { comment }, 'Comment added.');
  } catch (err) {
    return next(err);
  }
}

function deleteComment(req, res, next) {
  try {
    const commentId = parseId(req.params.id);
    if (!commentId) throw new AppError(400, 'Invalid comment ID.');

    const data = commentService.deleteComment(commentId, req.user.id);
    return sendSuccess(res, 200, data, 'Comment deleted.');
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  addComment,
  deleteComment
};
