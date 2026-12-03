const { getDb } = require('../db');
const { AppError } = require('../utils/errors');
const { verifyBoardMember, verifyBoardOwner } = require('../middleware/boardAccess.middleware');

function createColumn(boardId, userId, { name }) {
  verifyBoardMember(boardId, userId);
  const db = getDb();

  const createTx = db.transaction(() => {
    const row = db
      .prepare('SELECT COALESCE(MAX(position), -1) AS maxPos FROM columns WHERE board_id = ?')
      .get(boardId);
    const nextPos = row.maxPos + 1;

    const res = db
      .prepare('INSERT INTO columns (board_id, name, position) VALUES (?, ?, ?)')
      .run(boardId, name, nextPos);

    return db.prepare('SELECT * FROM columns WHERE id = ?').get(res.lastInsertRowid);
  });

  return createTx();
}

function updateColumn(columnId, userId, { name, position }) {
  const db = getDb();
  const column = db.prepare('SELECT * FROM columns WHERE id = ?').get(columnId);
  if (!column) {
    throw new AppError(404, 'Column not found.');
  }

  verifyBoardMember(column.board_id, userId);

  const updateTx = db.transaction(() => {
    if (name !== undefined) {
      db.prepare('UPDATE columns SET name = ? WHERE id = ?').run(name, columnId);
    }

    if (position !== undefined) {
      const others = db
        .prepare('SELECT id FROM columns WHERE board_id = ? AND id != ? ORDER BY position ASC, id ASC')
        .all(column.board_id, columnId);

      const clampedPos = Math.max(0, Math.min(position, others.length));
      const reordered = [...others];
      reordered.splice(clampedPos, 0, { id: columnId });

      const updatePosStmt = db.prepare('UPDATE columns SET position = ? WHERE id = ?');
      reordered.forEach((col, index) => {
        updatePosStmt.run(index, col.id);
      });
    }

    return db
      .prepare('SELECT * FROM columns WHERE board_id = ? ORDER BY position ASC, id ASC')
      .all(column.board_id);
  });

  const columns = updateTx();
  const updatedColumn = columns.find((c) => c.id === columnId);
  return { column: updatedColumn, columns };
}

function deleteColumn(columnId, userId) {
  const db = getDb();
  const column = db.prepare('SELECT * FROM columns WHERE id = ?').get(columnId);
  if (!column) {
    throw new AppError(404, 'Column not found.');
  }

  verifyBoardOwner(column.board_id, userId);

  const taskCount = db
    .prepare('SELECT COUNT(*) AS count FROM tasks WHERE column_id = ?')
    .get(columnId).count;

  if (taskCount > 0) {
    throw new AppError(
      400,
      'Cannot delete column while it contains tasks. Please move or delete all tasks in this column first.'
    );
  }

  const deleteTx = db.transaction(() => {
    db.prepare('DELETE FROM columns WHERE id = ?').run(columnId);

    const remaining = db
      .prepare('SELECT id FROM columns WHERE board_id = ? ORDER BY position ASC, id ASC')
      .all(column.board_id);

    const updatePos = db.prepare('UPDATE columns SET position = ? WHERE id = ?');
    remaining.forEach((col, idx) => {
      updatePos.run(idx, col.id);
    });

    return db
      .prepare('SELECT * FROM columns WHERE board_id = ? ORDER BY position ASC, id ASC')
      .all(column.board_id);
  });

  const columns = deleteTx();
  return { deletedColumnId: columnId, boardId: column.board_id, columns };
}

module.exports = {
  createColumn,
  updateColumn,
  deleteColumn
};
