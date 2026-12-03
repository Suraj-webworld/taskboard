const { getDb } = require('../db');
const { AppError } = require('../utils/errors');

/**
 * Verify that the board exists and that the user is a member (or owner).
 * @returns {{ board: Object, membership: Object }}
 */
function verifyBoardMember(boardId, userId) {
  const db = getDb();
  const board = db.prepare('SELECT * FROM boards WHERE id = ?').get(boardId);
  if (!board) {
    throw new AppError(404, 'Board not found.');
  }

  const membership = db
    .prepare('SELECT * FROM board_members WHERE board_id = ? AND user_id = ?')
    .get(boardId, userId);

  if (!membership) {
    throw new AppError(403, 'Access denied. You are not a member of this board.');
  }

  return { board, membership };
}

/**
 * Verify that the board exists and that the user is the board owner.
 * @returns {{ board: Object, membership: Object }}
 */
function verifyBoardOwner(boardId, userId) {
  const { board, membership } = verifyBoardMember(boardId, userId);
  if (membership.role !== 'owner' || board.owner_id !== userId) {
    throw new AppError(403, 'Forbidden. Only the board owner can perform this action.');
  }
  return { board, membership };
}

/**
 * Verify that an assignee user ID belongs to the given board.
 */
function verifyAssigneeIsMember(boardId, assigneeId) {
  const db = getDb();
  const membership = db
    .prepare('SELECT id FROM board_members WHERE board_id = ? AND user_id = ?')
    .get(boardId, assigneeId);

  if (!membership) {
    throw new AppError(400, 'Tasks can only be assigned to members of this board.');
  }
}

module.exports = {
  verifyBoardMember,
  verifyBoardOwner,
  verifyAssigneeIsMember
};
