// Announcement Routes - Public announcements
const express = require('express');
const router = express.Router();
const announcementController = require('../controllers/announcementController');
const authMiddleware = require('../middleware/auth');

// Get announcements (authenticated users)
router.get('/', authMiddleware, announcementController.getAnnouncements);

// Create announcement (admin/principal only)
const { requireRole } = require('../middleware/roleAccess');
router.post('/', authMiddleware, requireRole(['admin', 'principal']), announcementController.createAnnouncement);

module.exports = router;

