const path = require('path');

const ResultUploads = require('../models/ResultUploads');
const ResultDocuments = require('../models/ResultDocuments');
const StudentResults = require('../models/StudentResults');
const UploadHistory = require('../models/UploadHistory');

const Student = require('../models/Student');
const Exam = require('../models/Exam');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');

const toObjectId = (v) => (v ? v : undefined);

function parseFilenameForKeys(originalFileName) {
  const name = String(originalFileName || '').replace(/\.[^.]+$/, '');
  const lower = name.toLowerCase();

  // admission number / roll number / student id extraction heuristics
  // - Admission/roll: digits substring
  const digits = (name.match(/\d+/g) || []).flat();

  // Admission number: prefer leading 4-12 digit chunk
  const admissionNumber = (name.match(/^\d{4,12}/) || [])[0] || '';

  // rollNo: attempt last digits group or alphanum pattern
  const rollNo = digits.length ? digits[digits.length - 1] : '';

  // studentId: detect 24 hex chars
  const studentId = (originalFileName || '').match(/([a-f0-9]{24})/i)?.[1] || null;

  return {
    admissionNumber,
    rollNo,
    studentId,
    lower,
  };
}

async function resolveStudentByParsedKeys(parsed) {
  const queries = [];
  if (parsed.studentId) queries.push({ _id: toObjectId(parsed.studentId) });

  // admissionNumber maps to Student.rollNo in this project? Actually Student model has rollNo; admissionNumber does not exist.
  // We use:
  // - admissionNumber -> rollNo
  // - rollNo -> rollNo
  // - Student ID -> _id
  if (parsed.admissionNumber) queries.push({ rollNo: parsed.admissionNumber });
  if (parsed.rollNo) queries.push({ rollNo: parsed.rollNo });

  for (const q of queries) {
    const s = await Student.findOne(q).lean();
    if (s) return s;
  }
  return null;
}

function pickFiles(req) {
  // multer stores files in req.files
  const filesObj = req.files || {};
  const list = [
    ...(filesObj.results || []),
    ...(filesObj.file || []),
  ];
  return list;
}

function filePathToUploadsUrl(storedFilePath) {
  // storedFilePath is absolute path in /uploads because multer stores it there.
  // Convert it to a safe /uploads/<filename> style path.
  if (!storedFilePath) return '';
  const fileName = path.basename(storedFilePath);
  return `/uploads/${fileName}`;
}

exports.serveResultDocument = async (req, res) => {
  try {
    const { documentId } = req.params;
    const doc = await ResultDocuments.findById(documentId).lean();
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    // security: ensure it is inside /uploads directory
    const uploadsRoot = path.join(__dirname, '../../uploads');
    const absolute = doc.storedFilePath;
    const fileName = path.basename(absolute);
    const safeAbsolute = path.join(uploadsRoot, fileName);

    return res.sendFile(safeAbsolute);
  } catch (err) {
    return res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.uploadResult = async (req, res) => {
  try {
    const {
      academicYear,
      examId,
      classId,
      sectionId,
    } = req.body;

    if (!academicYear || !examId || !classId || !sectionId) {
      return res.status(400).json({ message: 'academicYear, examId, classId, sectionId are required' });
    }

    const files = pickFiles(req);
    if (!files.length) {
      return res.status(400).json({ message: 'No PDF files uploaded' });
    }

    const exam = await Exam.findById(examId).lean();
    const classDoc = await ClassModel.findById(classId).lean();
    const sectionDoc = await Section.findById(sectionId).lean();

    if (!exam || !classDoc || !sectionDoc) {
      return res.status(400).json({ message: 'Invalid exam/class/section' });
    }

    const actor = req.user || {};
    const uploadDoc = await ResultUploads.create({
      academicYear,
      examId,
      examName: exam.name,
      classId,
      className: classDoc.name,
      sectionId,
      sectionName: sectionDoc.name,
      uploadedByUserId: actor.userId || actor._id,
      status: 'published',
    });

    const parsedFiles = [];
    const createdOrUpdated = [];

    for (const f of files) {
      const parsed = parseFilenameForKeys(f.originalname);
      const student = await resolveStudentByParsedKeys(parsed);

      const matched = !!student;
      parsedFiles.push({
        fileName: f.originalname,
        admissionNumber: parsed.admissionNumber || '',
        rollNo: parsed.rollNo || '',
        studentId: student?._id || null,
        matched,
        matchedReason: matched ? 'matched_by_rollno_or_studentid' : 'not_found',
      });

      if (!matched) continue;

      // upsert StudentResults
      let studentResult = await StudentResults.findOne({
        studentId: student._id,
        academicYear,
        examId,
        classId,
        sectionId,
      });

      if (!studentResult) {
        studentResult = await StudentResults.create({
          studentId: student._id,
          academicYear,
          examId,
          examName: exam.name,
          classId,
          className: classDoc.name,
          sectionId,
          sectionName: sectionDoc.name,
          resultStatus: 'pending',
          percentage: null,
          grade: '',
          currentDocumentId: null,
          publishedAt: null,
          admissionNumber: parsed.admissionNumber || '',
          rollNo: student.rollNo || parsed.rollNo || '',
        });
      }

      // replace if current exists
      const prevDocId = studentResult.currentDocumentId;
      if (prevDocId) {
        await ResultDocuments.updateMany({
          studentResultId: studentResult._id,
          isCurrent: true,
        }, { $set: { isCurrent: false } });
      }

      const versionNumber = await ResultDocuments.countDocuments({ studentResultId: studentResult._id }) + 1;

      const storedPath = f.path;
      const relPath = path.relative(path.join(__dirname, '../../'), storedPath);

      const doc = await ResultDocuments.create({
        resultUploadId: uploadDoc._id,
        studentResultId: studentResult._id,
        originalFileName: f.originalname,
        storedFilePath: storedPath,
        storedFileName: f.filename,
        mimeType: f.mimetype,
        admissionNumber: parsed.admissionNumber || '',
        rollNo: parsed.rollNo || student.rollNo || '',
        studentId: student._id,
        versionNumber,
        isCurrent: true,
      });

      studentResult.currentDocumentId = doc._id;
      studentResult.publishedAt = new Date();
      studentResult.resultStatus = 'pending';
      studentResult.admissionNumber = parsed.admissionNumber || student.rollNo || '';
      studentResult.rollNo = student.rollNo || parsed.rollNo || '';
      await studentResult.save();

      // history
      await UploadHistory.create({
        resultUploadId: uploadDoc._id,
        studentResultId: studentResult._id,
        action: prevDocId ? 'replaced' : 'uploaded',
        actorUserId: actor.userId || actor._id,
        actorName: actor.name || '',
        oldDocumentId: prevDocId || null,
        newDocumentId: doc._id,
        details: { fileName: f.originalname, storedFileName: f.filename },
      });

      createdOrUpdated.push({ studentId: student._id, studentResultId: studentResult._id, documentId: doc._id });
    }

    await ResultUploads.updateOne({ _id: uploadDoc._id }, { $set: { parsedFiles } });

    res.status(201).json({
      message: 'Result upload processed',
      uploadId: uploadDoc._id,
      totalFiles: files.length,
      matchedFiles: createdOrUpdated.length,
      createdOrUpdated,
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.getStudentResults = async (req, res) => {
  try {
    const {
      studentName,
      admissionNo,
      rollNo,
      studentId,
      classId,
      sectionId,
      examId,
      academicYear,
    } = req.query;

    const match = {};
    if (classId) match.classId = toObjectId(classId);
    if (sectionId) match.sectionId = toObjectId(sectionId);
    if (examId) match.examId = toObjectId(examId);
    if (academicYear) match.academicYear = String(academicYear);

    if (studentId) match.studentId = toObjectId(studentId);

    if (rollNo) match.rollNo = String(rollNo);
    if (admissionNo) match.admissionNumber = String(admissionNo);

    let query = StudentResults.find(match)
      .populate('studentId')
      .populate('currentDocumentId');

    // studentName filtering needs populated user; best-effort in-memory since Student model denorm is minimal
    const rows = await query.sort({ publishedAt: -1 }).limit(80);

    const nameLower = studentName ? String(studentName).toLowerCase() : null;

    const out = [];
    for (const r of rows) {
      const s = r.studentId;
      const studentNameReal = s?.userId?.name || s?.name || '';
      if (nameLower && !studentNameReal.toLowerCase().includes(nameLower)) continue;

      out.push({
        _id: r._id,
        studentId: r.studentId?._id,
        admissionNumber: s?.rollNo || r.admissionNumber,
        rollNo: s?.rollNo || r.rollNo,
        studentName: s?.userId?.name || '',
        photo: s?.userId?.photo || '',
        classId: r.classId,
        className: r.className,
        sectionId: r.sectionId,
        sectionName: r.sectionName,
        examId: r.examId,
        examName: r.examName,
        academicYear: r.academicYear,
        resultStatus: r.resultStatus,
        percentage: r.percentage,
        grade: r.grade,
        uploadedDate: r.publishedAt || r.updatedAt,
        document: r.currentDocumentId
          ? {
              _id: r.currentDocumentId._id,
              storedFilePath: r.currentDocumentId.storedFilePath,
              storedFileName: r.currentDocumentId.storedFileName,
              originalFileName: r.currentDocumentId.originalFileName,
              versionNumber: r.currentDocumentId.versionNumber,
              isCurrent: r.currentDocumentId.isCurrent,
            }
          : null,
      });
    }

    res.json(out);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.getClassResults = async (req, res) => {
  try {
    const { classId, sectionId, examId, academicYear } = req.query;

    if (!classId || !sectionId || !examId || !academicYear) {
      return res.status(400).json({ message: 'classId, sectionId, examId, academicYear are required for class-results' });
    }

    const match = {
      classId: toObjectId(classId),
      sectionId: toObjectId(sectionId),
      examId: toObjectId(examId),
      academicYear: String(academicYear),
    };

    const rows = await StudentResults.find(match)
      .populate('studentId')
      .populate('currentDocumentId')
      .sort({ publishedAt: -1 })
      .limit(500);

    const passCount = rows.filter(r => r.resultStatus === 'pass').length;
    const failCount = rows.filter(r => r.resultStatus === 'fail').length;
    const pendingUploads = rows.filter(r => r.resultStatus === 'pending' || !r.currentDocumentId).length;

    const out = rows.map(r => ({
      _id: r._id,
      studentId: r.studentId?._id,
      studentName: r.studentId?.userId?.name || '',
      photo: r.studentId?.userId?.photo || '',
      admissionNumber: r.admissionNumber || r.studentId?.rollNo || '',
      rollNo: r.rollNo || r.studentId?.rollNo || '',
      className: r.className,
      sectionName: r.sectionName,
      examName: r.examName,
      academicYear: r.academicYear,
      resultStatus: r.resultStatus,
      percentage: r.percentage,
      grade: r.grade,
      uploadedDate: r.publishedAt || r.updatedAt,
      document: r.currentDocumentId
        ? {
            _id: r.currentDocumentId._id,
            storedFilePath: r.currentDocumentId.storedFilePath,
            storedFileName: r.currentDocumentId.storedFileName,
            versionNumber: r.currentDocumentId.versionNumber,
            originalFileName: r.currentDocumentId.originalFileName,
          }
        : null,
    }));

    res.json({
      classId,
      sectionId,
      examId,
      academicYear,
      passCount,
      failCount,
      pendingUploads,
      publishedResults: rows.filter(r => !!r.currentDocumentId).length,
      items: out,
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.getResultByStudentId = async (req, res) => {
  try {
    const { studentId } = req.params;

    const rows = await StudentResults.find({ studentId: toObjectId(studentId) })
      .populate('currentDocumentId')
      .populate('examId')
      .sort({ publishedAt: -1 })
      .limit(50);

    const out = rows.map(r => ({
      _id: r._id,
      studentResultId: r._id,
      academicYear: r.academicYear,
      examId: r.examId,
      examName: r.examName,
      classId: r.classId,
      className: r.className,
      sectionId: r.sectionId,
      sectionName: r.sectionName,
      resultStatus: r.resultStatus,
      percentage: r.percentage,
      grade: r.grade,
      uploadedDate: r.publishedAt || r.updatedAt,
      currentDocument: r.currentDocumentId
        ? {
            _id: r.currentDocumentId._id,
            storedFilePath: r.currentDocumentId.storedFilePath,
            storedFileName: r.currentDocumentId.storedFileName,
            originalFileName: r.currentDocumentId.originalFileName,
            versionNumber: r.currentDocumentId.versionNumber,
          }
        : null,
    }));

    res.json(out);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.replaceResult = async (req, res) => {
  try {
    const {
      studentResultId,
      academicYear,
      examId,
      classId,
      sectionId,
    } = req.body;

    const files = pickFiles(req);
    if (!files.length) return res.status(400).json({ message: 'PDF file is required' });

    const file = files[0];

    let studentResult;
    if (studentResultId) {
      studentResult = await StudentResults.findById(studentResultId);
    } else {
      studentResult = await StudentResults.findOne({
        academicYear,
        examId: toObjectId(examId),
        classId: toObjectId(classId),
        sectionId: toObjectId(sectionId),
      });
    }

    if (!studentResult) return res.status(404).json({ message: 'Student result not found' });

    const prevDocId = studentResult.currentDocumentId;

    await ResultDocuments.updateMany({
      studentResultId: studentResult._id,
      isCurrent: true,
    }, { $set: { isCurrent: false } });

    const versionNumber = await ResultDocuments.countDocuments({ studentResultId: studentResult._id }) + 1;

    const doc = await ResultDocuments.create({
      resultUploadId: null,
      studentResultId: studentResult._id,
      originalFileName: file.originalname,
      storedFilePath: file.path,
      storedFileName: file.filename,
      mimeType: file.mimetype,
      admissionNumber: studentResult.admissionNumber,
      rollNo: studentResult.rollNo,
      studentId: studentResult.studentId,
      versionNumber,
      isCurrent: true,
    });

    studentResult.currentDocumentId = doc._id;
    studentResult.publishedAt = new Date();
    await studentResult.save();

    const actor = req.user || {};

    await UploadHistory.create({
      resultUploadId: null,
      studentResultId: studentResult._id,
      action: 'replaced',
      actorUserId: actor.userId || actor._id,
      actorName: actor.name || '',
      oldDocumentId: prevDocId || null,
      newDocumentId: doc._id,
      details: { fileName: file.originalname, storedFileName: file.filename, replacedAt: new Date() },
    });

    res.json({ message: 'Result replaced successfully', studentResultId: studentResult._id, documentId: doc._id });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.deleteResult = async (req, res) => {
  try {
    const {
      studentResultId,
      studentId,
      academicYear,
      examId,
      classId,
      sectionId,
    } = req.body || {};

    let target;
    if (studentResultId) {
      target = await StudentResults.findById(studentResultId);
    } else {
      target = await StudentResults.findOne({
        studentId: studentId ? toObjectId(studentId) : undefined,
        academicYear,
        examId: examId ? toObjectId(examId) : undefined,
        classId: classId ? toObjectId(classId) : undefined,
        sectionId: sectionId ? toObjectId(sectionId) : undefined,
      });
    }

    if (!target) return res.status(404).json({ message: 'Student result not found' });

    // never permanently delete academic history: mark as deleted and keep documents
    await StudentResults.updateOne({ _id: target._id }, { $set: { resultStatus: 'pending', currentDocumentId: null } });

    const actor = req.user || {};

    await UploadHistory.create({
      resultUploadId: null,
      studentResultId: target._id,
      action: 'deleted',
      actorUserId: actor.userId || actor._id,
      actorName: actor.name || '',
      oldDocumentId: target.currentDocumentId || null,
      newDocumentId: null,
      details: { reason: 'deleted by admin', deletedAt: new Date() },
    });

    res.json({ message: 'Result deleted from current view (history preserved)', studentResultId: target._id });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

