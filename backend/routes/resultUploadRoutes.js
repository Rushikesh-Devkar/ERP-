const express = require('express');
const path = require('path');
const router = express.Router();

const authMiddleware = require('../middleware/auth');
const { requireRole } = require('../middleware/roleAccess');

const resultUploadController = require('../controllers/resultUploadController');

const multer = require('multer');

// store in /uploads
const uploadsDir = path.join(__dirname, '../../uploads');

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname) || '.pdf';
    const base = path.basename(file.originalname, ext);
    // keep some original info for matching
    const safeBase = base.replace(/[^a-zA-Z0-9-_]/g, '_');
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, `${safeBase}-${unique}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  const ok = file.mimetype === 'application/pdf' || /\.pdf$/i.test(file.originalname);
  if (!ok) return cb(new Error('Only PDF files are allowed'), false);
  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { files: 50 },
});

router.use(authMiddleware);
router.use(requireRole(['admin']));

// STEP 1: POST /upload-result (single or multiple)
// field name: results (recommended), but also accept 'file'
router.post(
  '/upload-result',
  upload.fields([
    { name: 'results', maxCount: 50 },
    { name: 'file', maxCount: 50 },
  ]),
  resultUploadController.uploadResult
);

// student search
router.get('/student-results', resultUploadController.getStudentResults);

// class record
router.get('/class-results', resultUploadController.getClassResults);

// student by id
router.get('/result/:studentId', resultUploadController.getResultByStudentId);

// Serve stored PDF by ResultDocuments id (used by View/Download)
router.get('/result-document/:documentId', resultUploadController.serveResultDocument);

router.put(
  '/replace-result',
  upload.fields([
    { name: 'results', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ]),
  resultUploadController.replaceResult
);

// DELETE /result
// body: { studentId, academicYear, examId, classId, sectionId } OR { studentResultId }
router.delete('/result', resultUploadController.deleteResult);

module.exports = router;


