const express = require('express');
const columnController = require('../controllers/column.controller');
const taskController = require('../controllers/task.controller');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

router.use(authenticate);

router.put('/:id', columnController.updateColumn);
router.delete('/:id', columnController.deleteColumn);

// Column-scoped Task creation
router.post('/:id/tasks', taskController.createTask);

module.exports = router;
