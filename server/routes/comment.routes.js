const express = require('express');
const commentController = require('../controllers/comment.controller');
const { authenticate } = require('../middleware/auth.middleware');

const router = express.Router();

router.use(authenticate);

router.delete('/:id', commentController.deleteComment);

module.exports = router;
