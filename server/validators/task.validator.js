const { AppError } = require('../utils/errors');

const VALID_PRIORITIES = ['Low', 'Medium', 'High'];
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function normalizeDate(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !DATE_REGEX.test(value)) {
    throw new AppError(400, 'Due date must be in YYYY-MM-DD format.');
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new AppError(400, 'Due date is not a valid calendar date.');
  }
  return value;
}

function normalizeAssigneeId(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(400, 'Assignee ID must be a valid positive user ID.');
  }
  return num;
}

function validateCreateTask(body) {
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  if (title.length < 1 || title.length > 160) {
    throw new AppError(400, 'Task title must be between 1 and 160 characters.');
  }

  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  if (description.length > 5000) {
    throw new AppError(400, 'Task description cannot exceed 5000 characters.');
  }

  const priority = body?.priority === undefined ? 'Medium' : body.priority;
  if (!VALID_PRIORITIES.includes(priority)) {
    throw new AppError(400, 'Priority must be Low, Medium, or High.');
  }

  const rawDueDate = body?.dueDate !== undefined ? body.dueDate : body?.due_date;
  const dueDate = rawDueDate === undefined ? null : normalizeDate(rawDueDate);

  const rawAssignee = body?.assigneeId !== undefined ? body.assigneeId : body?.assignee_id;
  const assigneeId = rawAssignee === undefined ? null : normalizeAssigneeId(rawAssignee);

  return { title, description, priority, dueDate, assigneeId };
}

function validateUpdateTask(body) {
  const updates = {};

  if (body?.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (title.length < 1 || title.length > 160) {
      throw new AppError(400, 'Task title must be between 1 and 160 characters.');
    }
    updates.title = title;
  }

  if (body?.description !== undefined) {
    if (typeof body.description !== 'string') {
      throw new AppError(400, 'Task description must be a string.');
    }
    const description = body.description.trim();
    if (description.length > 5000) {
      throw new AppError(400, 'Task description cannot exceed 5000 characters.');
    }
    updates.description = description;
  }

  if (body?.priority !== undefined) {
    if (!VALID_PRIORITIES.includes(body.priority)) {
      throw new AppError(400, 'Priority must be Low, Medium, or High.');
    }
    updates.priority = body.priority;
  }

  const rawDueDate = body?.dueDate !== undefined ? body.dueDate : body?.due_date;
  if (rawDueDate !== undefined) {
    updates.due_date = normalizeDate(rawDueDate);
  }

  const rawAssignee = body?.assigneeId !== undefined ? body.assigneeId : body?.assignee_id;
  if (rawAssignee !== undefined) {
    updates.assignee_id = normalizeAssigneeId(rawAssignee);
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(400, 'No valid task fields provided to update.');
  }

  return updates;
}

function validateMoveTask(body) {
  const rawColumnId = body?.columnId !== undefined ? body.columnId : body?.column_id;
  const columnId = Number(rawColumnId);
  if (!Number.isInteger(columnId) || columnId <= 0) {
    throw new AppError(400, 'Target columnId must be a valid positive integer.');
  }

  const position = Number(body?.position);
  if (!Number.isInteger(position) || position < 0) {
    throw new AppError(400, 'Target position must be a non-negative integer.');
  }

  return { columnId, position };
}

module.exports = {
  VALID_PRIORITIES,
  validateCreateTask,
  validateUpdateTask,
  validateMoveTask
};
