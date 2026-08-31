// Admin Extended Routes - adds APIs for missing sidebar features
const classResultAdminController =
  require('../controllers/classResultAdminController');
const adminClassRequestController =
  require('../controllers/adminClassRequestController');
const express = require('express');
const router = express.Router();

const adminExtendedController = require('../controllers/adminControllerExtended');
const authMiddleware = require('../middleware/auth');
const { requireRole } = require('../middleware/roleAccess');
const resultWorkflowController = require('../controllers/resultWorkflowController');

router.use(authMiddleware);
router.use(requireRole(['admin']));

// Admissions
router.post('/admissions', adminExtendedController.createAdmission);
router.get('/admissions', adminExtendedController.listAdmissions);

// Attendance (admin)
router.get('/attendance', adminExtendedController.getAttendance);
router.post('/attendance', adminExtendedController.markAttendanceAdmin);

// Classes/Sections
router.post('/classes', adminExtendedController.createClass);
router.get('/classes', adminExtendedController.listClasses);
router.post('/sections', adminExtendedController.createSection);
router.get('/sections', adminExtendedController.listSections);

// Subjects
router.post('/subjects', adminExtendedController.createSubject);
router.get('/subjects', adminExtendedController.listSubjects);

// Exams & Results
router.post('/exams', adminExtendedController.createExam);
router.get('/exams', adminExtendedController.listExams);
router.get('/results/stats', resultWorkflowController.getAdminStats);
router.get('/results/summary', adminExtendedController.getResultsSummary);
router.get('/results', resultWorkflowController.listAdmin);
router.get('/results/:id', resultWorkflowController.getAdmin);
router.post('/results/:id/approve', resultWorkflowController.approve);
router.post('/results/:id/reject', resultWorkflowController.reject);
router.post('/results/:id/send-back', resultWorkflowController.sendBack);
router.post('/results/:id/declare', resultWorkflowController.declareResult);
router.post('/results/:id/reopen', resultWorkflowController.reopenResult);

// Fee Collection & Reports
router.get('/fee-records', adminExtendedController.listFeeRecords);
router.post('/fees/pay', adminExtendedController.payFee);

// Notices
router.post('/notices', adminExtendedController.createNotice);
router.get('/notices', adminExtendedController.listNotices);

// Notice reply threads (admin side)
const noticeReplyController = require('../controllers/noticeReplyController');
router.get('/notices/:id/threads', noticeReplyController.listThreadsForAdmin);
router.get('/notices/:id/thread', noticeReplyController.getThreadForAdmin);
router.post('/notices/:id/thread', noticeReplyController.postReplyFromAdmin);


// Messages
router.get('/messages/unread', adminExtendedController.listUnreadMessages);
router.post('/messages/send', adminExtendedController.sendMessage);
router.patch('/messages/:id/read', adminExtendedController.markMessageRead);
router.post('/messages/read-all', adminExtendedController.markAllMessagesRead);

// Reports
router.get('/reports', adminExtendedController.getReports);

// Settings
router.get('/settings', adminExtendedController.getSettings);

// Dashboard workflow items
router.get('/workflow/pending-leaves', adminExtendedController.getPendingLeaveRequests);
router.get('/workflow/pending-doc-requests', adminExtendedController.getPendingDocumentRequests);

// Leave Management (single module)
router.get('/leave/pending', adminExtendedController.getLeaveRequestsPending);
router.get('/leave/request/:id', adminExtendedController.getLeaveRequestById);
router.post('/leave/action', adminExtendedController.postLeaveAction);
router.get('/leave/dashboard-stats', adminExtendedController.getLeaveDashboardStats);
router.get('/leave/staff-on-leave', adminExtendedController.getStaffOnLeave);
// ============================================================
// NEW CLASS RESULT DECLARATION WORKFLOW
// ============================================================

router.get(
  '/class-results/stats',
  classResultAdminController.getStats
);

router.get(
  '/class-results',
  classResultAdminController.listResults
);

router.get(
  '/class-results/:id',
  classResultAdminController.getResult
);

router.post(
  '/class-results/:id/review',
  classResultAdminController.startReview
);

router.post(
  '/class-results/:id/send-back',
  classResultAdminController.sendBack
);

router.post(
  '/class-results/:id/declare',
  classResultAdminController.declareResult
);

// ============================================================
// STAFF-CREATED CLASS REQUEST APPROVAL
// ============================================================

router.get(
  '/class-requests/stats',
  adminClassRequestController.getStats
);

router.get(
  '/class-requests',
  adminClassRequestController.listRequests
);

router.post(
  '/class-requests/:id/approve',
  adminClassRequestController.approveRequest
);

router.post(
  '/class-requests/:id/reject',
  adminClassRequestController.rejectRequest
);

module.exports = router;