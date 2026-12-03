const taskService = require('../services/task.service');
const {
  validateCreateTask,
  validateUpdateTask,
  validateMoveTask
} = require('../validators/task.validator');
const { sendSuccess, parseId } = require('../utils/response');
const { AppError } = require('../utils/errors');

function createTask(req, res, next) {
  try {
    const columnId = parseId(req.params.id);
    if (!columnId) throw new AppError(400, 'Invalid column ID.');

    const input = validateCreateTask(req.body);
    const task = taskService.createTask(columnId, req.user.id, input);
    return sendSuccess(res, 201, { task }, 'Task created.');
  } catch (err) {
    return next(err);
  }
}

function getTask(req, res, next) {
  try {
    const taskId = parseId(req.params.id);
    if (!taskId) throw new AppError(400, 'Invalid task ID.');

    const data = taskService.getTaskDetail(taskId, req.user.id);
    return sendSuccess(res, 200, data);
  } catch (err) {
    return next(err);
  }
}

function updateTask(req, res, next) {
  try {
    const taskId = parseId(req.params.id);
    if (!taskId) throw new AppError(400, 'Invalid task ID.');

    const updates = validateUpdateTask(req.body);
    const task = taskService.updateTask(taskId, req.user.id, updates);
    return sendSuccess(res, 200, { task }, 'Task updated.');
  } catch (err) {
    return next(err);
  }
}

function moveTask(req, res, next) {
  try {
    const taskId = parseId(req.params.id);
    if (!taskId) throw new AppError(400, 'Invalid task ID.');

    const input = validateMoveTask(req.body);
    const data = taskService.moveTask(taskId, req.user.id, input);
    return sendSuccess(res, 200, data, 'Task moved.');
  } catch (err) {
    return next(err);
  }
}

function deleteTask(req, res, next) {
  try {
    const taskId = parseId(req.params.id);
    if (!taskId) throw new AppError(400, 'Invalid task ID.');

    const data = taskService.deleteTask(taskId, req.user.id);
    return sendSuccess(res, 200, data, 'Task deleted.');
  } catch (err) {
    return next(err);
  }
}

function searchTasks(req, res, next) {
  try {
    const boardId = parseId(req.params.id);
    if (!boardId) throw new AppError(400, 'Invalid board ID.');

    const tasks = taskService.searchBoardTasks(boardId, req.user.id, {
      q: req.query.q,
      priority: req.query.priority,
      assignee: req.query.assignee
    });
    return sendSuccess(res, 200, { tasks });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createTask,
  getTask,
  updateTask,
  moveTask,
  deleteTask,
  searchTasks
};
