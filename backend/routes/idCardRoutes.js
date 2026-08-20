const express = require('express');

const router = express.Router();

const auth = require('../middleware/auth');
const { requireRole } = require('../middleware/roleAccess');

const idCardController = require('../controllers/idCardController');


// Search students
router.get(
  '/students',
  auth,
  requireRole(['admin']),
  idCardController.searchStudentsForIdCard
);


// Get student details
router.get(
  '/students/:studentId',
  auth,
  requireRole(['admin']),
  idCardController.getStudentForIdCard
);


// Get school information
router.get(
  '/school',
  auth,
  requireRole(['admin']),
  idCardController.getSchoolInfoForIdCard
);


module.exports = router;