const express = require('express');
const boardController = require('../controllers/board.controller');
const columnController = require('../controllers/column.controller');
const taskController = require('../controllers/task.controller');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

router.use(authenticate);

// Board CRUD
router.get('/', boardController.listBoards);
router.post('/', boardController.createBoard);
router.get('/:id', boardController.getBoard);
router.put('/:id', boardController.updateBoard);
router.delete('/:id', boardController.deleteBoard);

// Board Members
router.post('/:id/members', boardController.addMember);
router.delete('/:id/members/:userId', boardController.removeMember);

// Board-scoped Column creation & Task search
router.post('/:id/columns', columnController.createColumn);
router.get('/:id/tasks', taskController.searchTasks);

module.exports = router;
