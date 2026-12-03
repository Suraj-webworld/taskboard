const express = require('express');
const taskController = require('../controllers/task.controller');
const commentController = require('../controllers/comment.controller');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

router.use(authenticate);

router.get('/:id', taskController.getTask);
router.put('/:id', taskController.updateTask);
router.patch('/:id/move', taskController.moveTask);
router.delete('/:id', taskController.deleteTask);

// Task-scoped Comment creation
router.post('/:id/comments', commentController.addComment);

module.exports = router;
