// Student Routes - Full student dashboard backend
const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const authMiddleware = require('../middleware/auth');
const { requireRole } = require('../middleware/roleAccess');
const resultWorkflowController = require('../controllers/resultWorkflowController');

// All student routes require auth + student role
router.use(authMiddleware);
router.use(requireRole(['student']));

// Profile
router.get('/profile', studentController.getProfile);
router.put('/profile', studentController.updateProfile);

// Dashboard
router.get('/dashboard-summary', studentController.getDashboardSummary);

// Attendance
router.get('/attendance', studentController.getAttendance);

// Fees
router.get('/fees', studentController.getFees);
router.post('/pay-fees', studentController.payFees);

// Leave
router.post('/apply-leave', studentController.applyLeave);
router.get('/leave-requests', studentController.getLeaveRequests);

// Documents
router.post('/request-document', studentController.requestDocument);
router.get('/document-requests', studentController.getDocumentRequests);

// Timetable
router.get('/timetable', studentController.getTimetable);

// Marks & Results
router.get('/marks', studentController.getMarks);
router.get('/results', resultWorkflowController.getStudentResults);
router.get('/results/:id/marksheet', resultWorkflowController.getStudentMarksheet);

// Exams
router.get('/exams', studentController.getExams);

// Payment history
router.get('/payment-history', studentController.getPaymentHistory);

// ID Card download
router.get('/download-id-card', studentController.downloadIdCard);

module.exports = router;
