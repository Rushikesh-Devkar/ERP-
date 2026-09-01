const express = require('express');
const router = express.Router();

const messagesController = require('../controllers/messagesController');
const authMiddleware = require('../middleware/auth');
const { requireRole } = require('../middleware/roleAccess');

// Both staff and admin can use this messaging system.
router.use(authMiddleware);
router.use(requireRole(['staff', 'teacher', 'admin']));

router.get('/directory', messagesController.getDirectory);

router.post('/', messagesController.composeMessage);
router.get('/sent', messagesController.getSentMessages);
router.get('/received', messagesController.getReceivedMessages);

router.get('/:id', messagesController.getMessageDetail);
router.get('/:id/threads', messagesController.listThreads);
router.get('/:id/thread', messagesController.getThread);
router.post('/:id/thread', messagesController.postReply);

module.exports = router;