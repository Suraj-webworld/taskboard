const { getDb } = require('../db');
const { AppError } = require('../utils/errors');
const { verifyBoardMember } = require('../middleware/boardAccess.middleware');
const { logActivity } = require('./activity.service');

function addComment(taskId, userId, { content }) {
  const db = getDb();
  const task = db.prepare('SELECT id, board_id FROM tasks WHERE id = ?').get(taskId);
  if (!task) {
    throw new AppError(404, 'Task not found.');
  }

  verifyBoardMember(task.board_id, userId);

  const tx = db.transaction(() => {
    const res = db
      .prepare('INSERT INTO comments (task_id, user_id, content) VALUES (?, ?, ?)')
      .run(taskId, userId, content);

    logActivity(db, taskId, userId, 'Added a comment');
    return res.lastInsertRowid;
  });

  const commentId = tx();
  return db
    .prepare(
      `
      SELECT c.id, c.task_id, c.user_id, c.content, c.created_at, u.name AS author_name, u.email AS author_email
      FROM comments c
      INNER JOIN users u ON u.id = c.user_id
      WHERE c.id = ?
    `
    )
    .get(commentId);
}

function deleteComment(commentId, userId) {
  const db = getDb();
  const comment = db
    .prepare(
      `
      SELECT c.*, t.board_id
      FROM comments c
      INNER JOIN tasks t ON t.id = c.task_id
      WHERE c.id = ?
    `
    )
    .get(commentId);

  if (!comment) {
    throw new AppError(404, 'Comment not found.');
  }

  verifyBoardMember(comment.board_id, userId);

  if (comment.user_id !== userId) {
    throw new AppError(403, 'Forbidden. You can only delete your own comments.');
  }

  db.prepare('DELETE FROM comments WHERE id = ?').run(commentId);
  return { deletedCommentId: commentId, taskId: comment.task_id };
}

module.exports = {
  addComment,
  deleteComment
};
