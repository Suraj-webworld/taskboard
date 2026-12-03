const { getDb } = require('../db');
const { AppError } = require('../utils/errors');
const { verifyBoardMember, verifyBoardOwner } = require('../middleware/boardAccess.middleware');

const DEFAULT_COLUMNS = ['To Do', 'In Progress', 'Done'];

function listBoardsForUser(userId) {
  const db = getDb();
  return db
    .prepare(
      `
      SELECT
        b.id,
        b.name,
        b.description,
        b.owner_id,
        b.created_at,
        bm.role AS current_user_role,
        u.name AS owner_name,
        (SELECT COUNT(*) FROM tasks t WHERE t.board_id = b.id) AS task_count,
        (SELECT COUNT(*) FROM board_members m WHERE m.board_id = b.id) AS member_count,
        (SELECT COUNT(*) FROM columns c WHERE c.board_id = b.id) AS column_count
      FROM boards b
      INNER JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = ?
      INNER JOIN users u ON u.id = b.owner_id
      ORDER BY b.created_at DESC, b.id DESC
    `
    )
    .all(userId);
}

function createBoard(userId, { name, description }) {
  const db = getDb();

  const createTx = db.transaction(() => {
    const boardRes = db
      .prepare('INSERT INTO boards (name, description, owner_id) VALUES (?, ?, ?)')
      .run(name, description, userId);

    const boardId = Number(boardRes.lastInsertRowid);

    db.prepare('INSERT INTO board_members (board_id, user_id, role) VALUES (?, ?, ?)').run(
      boardId,
      userId,
      'owner'
    );

    const insertCol = db.prepare(
      'INSERT INTO columns (board_id, name, position) VALUES (?, ?, ?)'
    );
    DEFAULT_COLUMNS.forEach((colName, idx) => {
      insertCol.run(boardId, colName, idx);
    });

    return boardId;
  });

  const boardId = createTx();
  return getBoardDetail(boardId, userId);
}

function getBoardDetail(boardId, userId) {
  const { board, membership } = verifyBoardMember(boardId, userId);
  const db = getDb();

  const owner = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(board.owner_id);

  const members = db
    .prepare(
      `
      SELECT u.id, u.name, u.email, bm.role, bm.created_at AS joined_at
      FROM board_members bm
      INNER JOIN users u ON u.id = bm.user_id
      WHERE bm.board_id = ?
      ORDER BY CASE bm.role WHEN 'owner' THEN 0 ELSE 1 END, u.name ASC
    `
    )
    .all(boardId);

  const columns = db
    .prepare(
      `
      SELECT id, board_id, name, position, created_at
      FROM columns
      WHERE board_id = ?
      ORDER BY position ASC, id ASC
    `
    )
    .all(boardId);

  const tasks = db
    .prepare(
      `
      SELECT
        t.*,
        a.name AS assignee_name,
        a.email AS assignee_email,
        c.name AS creator_name,
        COALESCE(cm.comment_count, 0) AS comment_count
      FROM tasks t
      LEFT JOIN users a ON a.id = t.assignee_id
      INNER JOIN users c ON c.id = t.created_by
      LEFT JOIN (
        SELECT task_id, COUNT(*) AS comment_count
        FROM comments
        GROUP BY task_id
      ) cm ON cm.task_id = t.id
      WHERE t.board_id = ?
      ORDER BY t.column_id ASC, t.position ASC, t.id ASC
    `
    )
    .all(boardId);

  return {
    board: {
      ...board,
      owner_name: owner ? owner.name : '',
      current_user_role: membership.role
    },
    members,
    columns,
    tasks
  };
}

function updateBoard(boardId, userId, { name, description }) {
  verifyBoardOwner(boardId, userId);
  const db = getDb();

  db.prepare('UPDATE boards SET name = ?, description = ? WHERE id = ?').run(
    name,
    description,
    boardId
  );

  return db
    .prepare(
      `
      SELECT b.*, 'owner' AS current_user_role, u.name AS owner_name
      FROM boards b
      INNER JOIN users u ON u.id = b.owner_id
      WHERE b.id = ?
    `
    )
    .get(boardId);
}

function deleteBoard(boardId, userId) {
  verifyBoardOwner(boardId, userId);
  const db = getDb();
  db.prepare('DELETE FROM boards WHERE id = ?').run(boardId);
  return { deletedBoardId: boardId };
}

function addBoardMember(boardId, ownerUserId, { email }) {
  verifyBoardOwner(boardId, ownerUserId);
  const db = getDb();

  const targetUser = db.prepare('SELECT id, name, email FROM users WHERE email = ?').get(email);
  if (!targetUser) {
    throw new AppError(404, `No registered user found with email "${email}".`);
  }

  const existing = db
    .prepare('SELECT id FROM board_members WHERE board_id = ? AND user_id = ?')
    .get(boardId, targetUser.id);
  if (existing) {
    throw new AppError(400, `${targetUser.name} is already a member of this board.`);
  }

  db.prepare('INSERT INTO board_members (board_id, user_id, role) VALUES (?, ?, ?)').run(
    boardId,
    targetUser.id,
    'member'
  );

  return {
    id: targetUser.id,
    name: targetUser.name,
    email: targetUser.email,
    role: 'member'
  };
}

function removeBoardMember(boardId, ownerUserId, targetUserId) {
  const { board } = verifyBoardOwner(boardId, ownerUserId);
  const db = getDb();

  if (targetUserId === board.owner_id) {
    throw new AppError(400, 'The board owner cannot be removed from the board.');
  }

  const membership = db
    .prepare('SELECT id FROM board_members WHERE board_id = ? AND user_id = ?')
    .get(boardId, targetUserId);
  if (!membership) {
    throw new AppError(404, 'Member not found on this board.');
  }

  const removeTx = db.transaction(() => {
    db.prepare('UPDATE tasks SET assignee_id = NULL WHERE board_id = ? AND assignee_id = ?').run(
      boardId,
      targetUserId
    );
    db.prepare('DELETE FROM board_members WHERE board_id = ? AND user_id = ?').run(
      boardId,
      targetUserId
    );
  });

  removeTx();
  return { removedUserId: targetUserId };
}

module.exports = {
  listBoardsForUser,
  createBoard,
  getBoardDetail,
  updateBoard,
  deleteBoard,
  addBoardMember,
  removeBoardMember
};
