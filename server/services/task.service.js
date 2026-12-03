const { getDb } = require('../db');
const { AppError } = require('../utils/errors');
const { verifyBoardMember, verifyAssigneeIsMember } = require('../middleware/boardAccess.middleware');
const { logActivity } = require('./activity.service');
const { VALID_PRIORITIES } = require('../validators/task.validator');

function getEnrichedTaskById(db, taskId) {
  return db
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
      WHERE t.id = ?
    `
    )
    .get(taskId);
}

function createTask(columnId, userId, { title, description, priority, dueDate, assigneeId }) {
  const db = getDb();
  const column = db.prepare('SELECT * FROM columns WHERE id = ?').get(columnId);
  if (!column) {
    throw new AppError(404, 'Column not found.');
  }

  verifyBoardMember(column.board_id, userId);

  if (assigneeId !== null && assigneeId !== undefined) {
    verifyAssigneeIsMember(column.board_id, assigneeId);
  }

  const createTx = db.transaction(() => {
    const row = db
      .prepare('SELECT COALESCE(MAX(position), -1) AS maxPos FROM tasks WHERE column_id = ?')
      .get(columnId);
    const nextPos = row.maxPos + 1;

    const res = db
      .prepare(
        `
        INSERT INTO tasks (board_id, column_id, title, description, priority, due_date, assignee_id, created_by, position)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        column.board_id,
        columnId,
        title,
        description,
        priority,
        dueDate,
        assigneeId,
        userId,
        nextPos
      );

    const taskId = Number(res.lastInsertRowid);
    logActivity(db, taskId, userId, `Created task in "${column.name}"`);
    return taskId;
  });

  const taskId = createTx();
  return getEnrichedTaskById(db, taskId);
}

function getTaskDetail(taskId, userId) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
  if (!existing) {
    throw new AppError(404, 'Task not found.');
  }

  verifyBoardMember(existing.board_id, userId);

  const task = getEnrichedTaskById(db, taskId);
  const comments = db
    .prepare(
      `
      SELECT c.id, c.task_id, c.user_id, c.content, c.created_at, u.name AS author_name, u.email AS author_email
      FROM comments c
      INNER JOIN users u ON u.id = c.user_id
      WHERE c.task_id = ?
      ORDER BY c.created_at ASC, c.id ASC
    `
    )
    .all(taskId);

  const activity = db
    .prepare(
      `
      SELECT al.id, al.task_id, al.user_id, al.action, al.created_at, u.name AS actor_name
      FROM activity_log al
      INNER JOIN users u ON u.id = al.user_id
      WHERE al.task_id = ?
      ORDER BY al.created_at DESC, al.id DESC
    `
    )
    .all(taskId);

  return { task, comments, activity };
}

function updateTask(taskId, userId, updates) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
  if (!existing) {
    throw new AppError(404, 'Task not found.');
  }

  verifyBoardMember(existing.board_id, userId);

  if (updates.assignee_id !== undefined && updates.assignee_id !== null) {
    verifyAssigneeIsMember(existing.board_id, updates.assignee_id);
  }

  const updateTx = db.transaction(() => {
    const fields = [];
    const values = [];

    for (const [key, value] of Object.entries(updates)) {
      fields.push(`${key} = ?`);
      values.push(value);
    }
    fields.push('updated_at = CURRENT_TIMESTAMP');
    values.push(taskId);

    db.prepare(`UPDATE tasks SET ${fields.join(', ')} WHERE id = ?`).run(...values);

    // Record concise activity messages for significant changes
    const activities = [];
    if (updates.priority !== undefined && updates.priority !== existing.priority) {
      activities.push(`Changed priority from ${existing.priority} to ${updates.priority}`);
    }
    if (updates.assignee_id !== undefined && updates.assignee_id !== existing.assignee_id) {
      if (updates.assignee_id === null) {
        activities.push('Unassigned task');
      } else {
        const assignee = db
          .prepare('SELECT name FROM users WHERE id = ?')
          .get(updates.assignee_id);
        activities.push(`Assigned task to ${assignee ? assignee.name : 'member'}`);
      }
    }
    if (updates.due_date !== undefined && updates.due_date !== existing.due_date) {
      activities.push(
        updates.due_date ? `Set due date to ${updates.due_date}` : 'Cleared due date'
      );
    }
    if (
      (updates.title !== undefined && updates.title !== existing.title) ||
      (updates.description !== undefined && updates.description !== existing.description)
    ) {
      activities.push('Updated task details');
    }

    activities.forEach((msg) => logActivity(db, taskId, userId, msg));
  });

  updateTx();
  return getEnrichedTaskById(db, taskId);
}

/**
 * Atomically move a task to a target column and 0-indexed position.
 * Renumbers positions 0..n-1 in both source and target columns inside a transaction.
 */
function moveTask(taskId, userId, { columnId: targetColumnId, position: targetPosition }) {
  const db = getDb();
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
  if (!task) {
    throw new AppError(404, 'Task not found.');
  }

  verifyBoardMember(task.board_id, userId);

  const targetColumn = db.prepare('SELECT * FROM columns WHERE id = ?').get(targetColumnId);
  if (!targetColumn) {
    throw new AppError(404, 'Target column not found.');
  }
  if (targetColumn.board_id !== task.board_id) {
    throw new AppError(400, 'Cannot move a task to a column on a different board.');
  }

  const sourceColumnId = task.column_id;
  const sourceColumn = db.prepare('SELECT name FROM columns WHERE id = ?').get(sourceColumnId);

  const moveTx = db.transaction(() => {
    const updatePosStmt = db.prepare('UPDATE tasks SET position = ? WHERE id = ?');

    if (sourceColumnId === targetColumnId) {
      const siblings = db
        .prepare('SELECT id FROM tasks WHERE column_id = ? AND id != ? ORDER BY position ASC, id ASC')
        .all(sourceColumnId, taskId);

      const clampedPos = Math.max(0, Math.min(targetPosition, siblings.length));
      const reordered = [...siblings];
      reordered.splice(clampedPos, 0, { id: taskId });

      reordered.forEach((item, index) => {
        updatePosStmt.run(index, item.id);
      });
      db.prepare('UPDATE tasks SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(taskId);
    } else {
      // 1. Renumber source column after removing the moved task
      const sourceSiblings = db
        .prepare('SELECT id FROM tasks WHERE column_id = ? AND id != ? ORDER BY position ASC, id ASC')
        .all(sourceColumnId, taskId);

      sourceSiblings.forEach((item, index) => {
        updatePosStmt.run(index, item.id);
      });

      // 2. Insert into target column at clamped position and renumber
      const targetSiblings = db
        .prepare('SELECT id FROM tasks WHERE column_id = ? AND id != ? ORDER BY position ASC, id ASC')
        .all(targetColumnId, taskId);

      const clampedPos = Math.max(0, Math.min(targetPosition, targetSiblings.length));
      const reorderedTarget = [...targetSiblings];
      reorderedTarget.splice(clampedPos, 0, { id: taskId });

      db.prepare(
        'UPDATE tasks SET column_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
      ).run(targetColumnId, taskId);

      reorderedTarget.forEach((item, index) => {
        updatePosStmt.run(index, item.id);
      });

      logActivity(
        db,
        taskId,
        userId,
        `Moved task from "${sourceColumn ? sourceColumn.name : 'column'}" to "${targetColumn.name}"`
      );
    }
  });

  moveTx();

  const updatedTask = getEnrichedTaskById(db, taskId);
  const affectedColumns =
    sourceColumnId === targetColumnId ? [sourceColumnId] : [sourceColumnId, targetColumnId];

  const updatedPositions = db
    .prepare(
      `SELECT id, column_id, position FROM tasks WHERE column_id IN (${affectedColumns
        .map(() => '?')
        .join(',')}) ORDER BY column_id ASC, position ASC`
    )
    .all(...affectedColumns);

  return { task: updatedTask, updatedPositions };
}

function deleteTask(taskId, userId) {
  const db = getDb();
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
  if (!task) {
    throw new AppError(404, 'Task not found.');
  }

  verifyBoardMember(task.board_id, userId);

  const deleteTx = db.transaction(() => {
    db.prepare('DELETE FROM tasks WHERE id = ?').run(taskId);

    const remaining = db
      .prepare('SELECT id FROM tasks WHERE column_id = ? ORDER BY position ASC, id ASC')
      .all(task.column_id);

    const updatePos = db.prepare('UPDATE tasks SET position = ? WHERE id = ?');
    remaining.forEach((item, idx) => {
      updatePos.run(idx, item.id);
    });
  });

  deleteTx();
  return { deletedTaskId: taskId, columnId: task.column_id };
}

function escapeLikePattern(str) {
  return str.replace(/[\\%_]/g, (match) => `\\${match}`);
}

function searchBoardTasks(boardId, userId, { q, priority, assignee }) {
  verifyBoardMember(boardId, userId);
  const db = getDb();

  const conditions = ['t.board_id = ?'];
  const params = [boardId];

  if (typeof q === 'string' && q.trim() !== '') {
    const pattern = `%${escapeLikePattern(q.trim())}%`;
    conditions.push("(t.title LIKE ? ESCAPE '\\' OR t.description LIKE ? ESCAPE '\\')");
    params.push(pattern, pattern);
  }

  if (typeof priority === 'string' && priority.trim() !== '') {
    if (!VALID_PRIORITIES.includes(priority)) {
      throw new AppError(400, 'Priority filter must be Low, Medium, or High.');
    }
    conditions.push('t.priority = ?');
    params.push(priority);
  }

  if (typeof assignee === 'string' && assignee.trim() !== '') {
    const trimmed = assignee.trim();
    if (trimmed === 'me') {
      conditions.push('t.assignee_id = ?');
      params.push(userId);
    } else if (trimmed === 'unassigned') {
      conditions.push('t.assignee_id IS NULL');
    } else {
      const assigneeId = Number(trimmed);
      if (!Number.isInteger(assigneeId) || assigneeId <= 0) {
        throw new AppError(400, 'Invalid assignee filter value.');
      }
      conditions.push('t.assignee_id = ?');
      params.push(assigneeId);
    }
  }

  const sql = `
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
    WHERE ${conditions.join(' AND ')}
    ORDER BY t.column_id ASC, t.position ASC, t.id ASC
  `;

  return db.prepare(sql).all(...params);
}

module.exports = {
  createTask,
  getTaskDetail,
  updateTask,
  moveTask,
  deleteTask,
  searchBoardTasks
};
