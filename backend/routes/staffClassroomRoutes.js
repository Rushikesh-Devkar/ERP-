// Staff Classroom Routes - Teacher Classroom Management
//
// Mounted at /api/staff/classroom in server.js
//
// All /staff/classroom/* routes require auth + staff role.
// All /admin/classroom/* routes require auth + admin role.
//
// Security: Teacher ownership is enforced inside the controller
// (teacherId matches the logged-in staff). Admin has full read access.

const express = require('express');
const router = express.Router();
const classroomController = require('../controllers/staffClassroomController');
const authMiddleware = require('../middleware/auth');
const { requireRole } = require('../middleware/roleAccess');

// ── Teacher (staff) routes ────────────────────────────────────────────────
router.get('/staff/classroom/my-classes', authMiddleware, requireRole(['staff', 'teacher']), classroomController.getMyClasses);
router.get('/staff/classroom/search-students', authMiddleware, requireRole(['staff', 'teacher']), classroomController.searchStudents);

router.post('/staff/classroom/classes', authMiddleware, requireRole(['staff', 'teacher']), classroomController.createClass);
router.put('/staff/classroom/classes/:id', authMiddleware, requireRole(['staff', 'teacher']), classroomController.updateClass);
router.delete('/staff/classroom/classes/:id', authMiddleware, requireRole(['staff', 'teacher']), classroomController.deleteClass);

router.get('/staff/classroom/classes/:id', authMiddleware, requireRole(['staff', 'teacher']), classroomController.getClassDetail);
router.get('/staff/classroom/classes/:id/students', authMiddleware, requireRole(['staff', 'teacher']), classroomController.getClassStudents);
router.post('/staff/classroom/classes/:id/students', authMiddleware, requireRole(['staff', 'teacher']), classroomController.addStudents);
router.delete('/staff/classroom/classes/:id/students/:studentId', authMiddleware, requireRole(['staff', 'teacher']), classroomController.removeStudent);
router.post('/staff/classroom/classes/:id/students/:studentId/move', authMiddleware, requireRole(['staff', 'teacher']), classroomController.moveStudent);

router.get('/staff/classroom/classes/:id/attendance', authMiddleware, requireRole(['staff', 'teacher']), classroomController.getAttendanceForDate);
router.post('/staff/classroom/classes/:id/attendance', authMiddleware, requireRole(['staff', 'teacher']), classroomController.saveAttendance);

router.get('/staff/classroom/attendance/history', authMiddleware, requireRole(['staff', 'teacher']), classroomController.getAttendanceHistory);
router.get('/staff/classroom/attendance/stats', authMiddleware, requireRole(['staff', 'teacher']), classroomController.getAttendanceStats);

router.get('/staff/classroom/students/:studentId', authMiddleware, requireRole(['staff', 'teacher']), classroomController.getStudentProfile);

// ── Admin monitoring routes ───────────────────────────────────────────────
router.get('/admin/classroom/overview', authMiddleware, requireRole(['admin']), classroomController.adminGetOverview);
router.get('/admin/classroom/classes', authMiddleware, requireRole(['admin']), classroomController.adminListTeacherClasses);
router.get('/admin/classroom/attendance', authMiddleware, requireRole(['admin']), classroomController.adminGetAttendance);
router.get('/admin/classroom/attendance/export', authMiddleware, requireRole(['admin']), classroomController.adminExportAttendance);

// Admin can view any teacher class detail & students
router.get('/admin/classroom/classes/:id', authMiddleware, requireRole(['admin']), classroomController.getClassDetail);
router.get('/admin/classroom/classes/:id/students', authMiddleware, requireRole(['admin']), classroomController.getClassStudents);
router.get('/admin/classroom/students/:studentId', authMiddleware, requireRole(['admin']), classroomController.getStudentProfile);

module.exports = router;