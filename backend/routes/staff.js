// Staff Routes (RBAC)
const express = require('express');
const router = express.Router();
const staffController = require('../controllers/staffController');
const authMiddleware = require('../middleware/auth');
const { requireRole } = require('../middleware/roleAccess');

router.use(authMiddleware);
router.use(requireRole(['staff', 'teacher']));

const resultWorkflowController = require('../controllers/resultWorkflowController');
const classResultController = require('../controllers/classResultController');

router.get('/class-results/my-classes', classResultController.getMyClasses);
router.get('/class-results/subjects', classResultController.getClassSubjects);
router.get(
  '/class-results/:classId/:sectionId',
  classResultController.getClassResult
);

router.post(
  '/class-results',
  classResultController.saveClassResult
);

router.post(
  '/class-results/:id/submit',
  classResultController.submitClassResult
);
router.get('/profile', staffController.getMyProfile);
router.get('/dashboard', staffController.getDashboard);
router.get('/assignments', staffController.getAssignments);
router.get('/students', staffController.getStudents);
router.post('/attendance', staffController.markAttendance);
router.get('/attendance/review', staffController.getAttendanceForReview);
router.patch('/attendance/:id/review', staffController.reviewAttendance);
router.post('/marks', staffController.uploadMarks);
router.get('/results/assignments', resultWorkflowController.getTeacherAssignments);
router.get('/results/students', resultWorkflowController.getStudents);
router.get('/results', resultWorkflowController.listTeacher);
router.get('/results/:id', resultWorkflowController.getTeacherResult);
router.post('/results', resultWorkflowController.createOrUpdate);
router.put('/results/:id', resultWorkflowController.createOrUpdate);
router.post('/results/:id/submit', resultWorkflowController.submit);
router.post('/leaves', staffController.applyLeave);
router.get('/leaves', staffController.getLeaveRequests);
router.get('/leaves/stats', staffController.getLeaveStats);
router.get('/leaves/analytics', staffController.getLeaveAnalytics);
router.post('/leaves/cancel/:id', staffController.cancelLeave);
router.get('/student-leaves', staffController.getStudentLeaves);
router.patch('/student-leaves/:id', staffController.reviewStudentLeave);
router.get('/staff-attendance', staffController.getStaffAttendance);
router.get('/subjects', staffController.getSubjects);
router.get('/timetable', staffController.getTimetable);
router.get('/exams', staffController.getExams);
router.get('/notifications', staffController.getNotifications);
router.put('/profile', staffController.updateProfile);
router.put('/change-password', staffController.changePassword);
router.post('/upload-photo', staffController.uploadProfilePhoto);
router.get('/login-history', staffController.getLoginHistory);
router.get('/school', staffController.getSchoolInfo);
router.patch('/notifications/:id/read', staffController.markNotificationRead);
router.post('/notifications/read-all', staffController.markAllNotificationsRead);

// Notice detail + reply thread
const noticeReplyController = require('../controllers/noticeReplyController');
router.get('/notices/:id', noticeReplyController.getNoticeForStaff);
router.get('/notices/:id/thread', noticeReplyController.getThreadForStaff);
router.post('/notices/:id/thread', noticeReplyController.postReplyFromStaff);

// Student attendance routes (teacher module)
router.get('/student-attendance', staffController.getStudentAttendanceRecords);
router.post('/student-attendance', staffController.markStudentAttendance);
router.put('/student-attendance/:id', staffController.updateStudentAttendance);

module.exports = router;