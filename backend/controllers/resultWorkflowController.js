const ResultSubmission = require('../models/ResultSubmission');
const ClassResult = require('../models/ClassResult');
const Student = require('../models/Student');
const Staff = require('../models/Staff');
const TeacherAssignment = require('../models/TeacherAssignment');
const ClassTeacher = require('../models/ClassTeacher');
const Exam = require('../models/Exam');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const Subject = require('../models/Subject');
const School = require('../models/School');
const AuditLog = require('../models/AuditLog');

const editableStatuses = new Set(['DRAFT', 'SENT_BACK', 'REJECTED']);

// Grade scale calculation
function gradeFor(percentage) {
  if (percentage >= 90) return 'A+';
  if (percentage >= 80) return 'A';
  if (percentage >= 70) return 'B+';
  if (percentage >= 60) return 'B';
  if (percentage >= 50) return 'C';
  if (percentage >= 35) return 'D';
  return 'F';
}

// Audit log helper
async function actionLog(req, action, result, reason = '', details = {}) {
  try {
    await AuditLog.create({
      action,
      resultId: result?._id || null,
      userId: req.user?.userId || null,
      role: req.user?.role || '',
      reason,
      details: {
        status: result?.status,
        academicYear: result?.academicYear,
        examId: result?.examId,
        classId: result?.classId,
        sectionId: result?.sectionId,
        subjectId: result?.subjectId,
        ...details,
      },
    });
  } catch (err) {
    console.error('AuditLog error:', err.message);
  }
}

// Resolve logged-in teacher staff profile
async function teacher(req) {
  return Staff.findOne({ userId: req.user.userId });
}

// Verify teacher has permission for class + section + subject
async function verifyScope(staffId, classId, sectionId, subjectId) {
  // Check explicit TeacherAssignment
  const directAssignment = await TeacherAssignment.exists({
    staffId,
    classId,
    sectionId,
    ...(subjectId ? { subjectId } : {}),
  });
  if (directAssignment) return true;

  // Check if staff is ClassTeacher of this class & section
  const isCT = await ClassTeacher.exists({ staffId, classId, sectionId });
  if (isCT) return true;

  return false;
}

// Roster resolver - backward compatible across normalized & string schemas
async function roster(classDoc, sectionDoc) {
  const filters = [
    { classId: classDoc._id, sectionObjectId: sectionDoc._id },
    { classId: classDoc._id, section: sectionDoc.name },
    { classId: classDoc._id, sectionId: sectionDoc.name },
    { class: classDoc.name, section: sectionDoc.name },
    { class: classDoc.name, sectionId: sectionDoc.name },
    { class: classDoc.name, sectionObjectId: sectionDoc._id },
  ];
  return Student.find({ $or: filters })
    .populate('userId', 'name email')
    .sort({ rollNo: 1, rollNumber: 1 });
}

// Validate mark entries and compute entry-level fields
async function validateEntries(entries, classDoc, sectionDoc, maximumMarks, complete = true) {
  if (!Array.isArray(entries)) throw new Error('entries must be an array');
  const students = await roster(classDoc, sectionDoc);
  const studentById = new Map(students.map((s) => [String(s._id), s]));

  if (complete && entries.length !== studentById.size) {
    throw new Error('Marks are required for every student in the selected class and section before submission');
  }

  const seen = new Set();
  const normalized = entries.map((entry) => {
    const sId = String(entry.studentId || '');
    const student = studentById.get(sId);
    if (!student || seen.has(sId)) {
      throw new Error('Entries contain an invalid or duplicate student');
    }

    const marks = Number(entry.marksObtained);
    if (!Number.isFinite(marks) || marks < 0 || marks > maximumMarks) {
      throw new Error(`Marks for ${student.userId?.name || student.rollNo} must be between 0 and ${maximumMarks}`);
    }

    seen.add(sId);
    const percentage = Number(((marks / maximumMarks) * 100).toFixed(2));
    const grade = gradeFor(percentage);
    const resultStatus = percentage >= 35 ? 'PASS' : 'FAIL';

    return {
      studentId: student._id,
      rollNo: student.rollNo || student.rollNumber || '',
      admissionNumber: student.admissionNumber || '',
      studentName: student.userId?.name || '',
      marksObtained: marks,
      maximumMarks,
      percentage,
      grade,
      resultStatus,
      remarks: String(entry.remarks || '').trim(),
    };
  });

  if (complete && seen.size !== studentById.size) {
    throw new Error('Every student in the class roster must have marks entered');
  }

  return normalized;
}

// Compute aggregate class metrics
function computeMetrics(entries) {
  if (!entries || entries.length === 0) {
    return {
      totalStudents: 0,
      passedStudents: 0,
      failedStudents: 0,
      averagePercentage: 0,
      highestMarks: 0,
      lowestMarks: 0,
    };
  }

  const totalStudents = entries.length;
  const passedStudents = entries.filter((e) => e.resultStatus === 'PASS').length;
  const failedStudents = totalStudents - passedStudents;
  const sumMarks = entries.reduce((acc, e) => acc + (e.marksObtained || 0), 0);
  const sumPct = entries.reduce((acc, e) => acc + (e.percentage || 0), 0);
  const averagePercentage = Number((sumPct / totalStudents).toFixed(2));
  const highestMarks = Math.max(...entries.map((e) => e.marksObtained || 0));
  const lowestMarks = Math.min(...entries.map((e) => e.marksObtained || 0));

  return {
    totalStudents,
    passedStudents,
    failedStudents,
    averagePercentage,
    highestMarks,
    lowestMarks,
  };
}

// Validate context parameters
async function context(body) {
  const { academicYear, examId, classId, sectionId, subjectId } = body;
  if (!academicYear || !examId || !classId || !sectionId || !subjectId) {
    throw new Error('academicYear, examId, classId, sectionId and subjectId are required');
  }

  const [exam, classDoc, sectionDoc, subject] = await Promise.all([
    Exam.findById(examId),
    ClassModel.findById(classId),
    Section.findById(sectionId),
    Subject.findById(subjectId),
  ]);

  if (!exam || !classDoc || !sectionDoc || !subject) {
    throw new Error('Specified Exam, Class, Section or Subject not found');
  }

  if (String(sectionDoc.classId) !== String(classId)) {
    throw new Error('Section does not belong to the selected class');
  }

  return { exam, classDoc, sectionDoc, subject };
}

// ============================================================
// TEACHER ENDPOINTS
// ============================================================

// GET /api/staff/results/assignments
// Returns all classes/sections/subjects the teacher is assigned to
exports.getTeacherAssignments = async (req, res) => {
  try {
    const staff = await teacher(req);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    // 1. Direct TeacherAssignments
    const direct = await TeacherAssignment.find({ staffId: staff._id })
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name')
      .lean();

    // 2. ClassTeacher rows
    const ctRows = await ClassTeacher.find({ staffId: staff._id })
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .lean();

    const seenKey = new Set();
    const resultList = [];

    // Add direct assignments
    for (const d of direct) {
      if (d.classId && d.sectionId && d.subjectId) {
        const key = `${d.classId._id}:${d.sectionId._id}:${d.subjectId._id}`;
        seenKey.add(key);
        const isCT = ctRows.some(
          (ct) =>
            String(ct.classId?._id) === String(d.classId._id) &&
            String(ct.sectionId?._id) === String(d.sectionId._id)
        );
        resultList.push({
          _id: d._id,
          classId: d.classId,
          sectionId: d.sectionId,
          subjectId: d.subjectId,
          isClassTeacher: isCT,
        });
      }
    }

    // For ClassTeacher assignments, if they don't have explicit subjects, find subjects from Exams
    for (const ct of ctRows) {
      if (ct.classId && ct.sectionId) {
        const exams = await Exam.find({
          classId: ct.classId._id,
          sectionId: ct.sectionId._id,
        })
          .populate('subjectId', 'name')
          .lean();

        for (const ex of exams) {
          if (ex.subjectId) {
            const key = `${ct.classId._id}:${ct.sectionId._id}:${ex.subjectId._id}`;
            if (!seenKey.has(key)) {
              seenKey.add(key);
              resultList.push({
                _id: `ct-${ct._id}-${ex.subjectId._id}`,
                classId: ct.classId,
                sectionId: ct.sectionId,
                subjectId: ex.subjectId,
                isClassTeacher: true,
              });
            }
          }
        }
      }
    }

    res.json(resultList);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// GET /api/staff/results/students
// Loads students for the selected class/section + exam info & existing submission
exports.getStudents = async (req, res) => {
  try {
    const staff = await teacher(req);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { academicYear = '', examId, classId, sectionId, subjectId } = req.query;
    if (!examId || !classId || !sectionId || !subjectId) {
      return res.status(400).json({ message: 'examId, classId, sectionId and subjectId are required' });
    }

    if (!(await verifyScope(staff._id, classId, sectionId, subjectId))) {
      return res.status(403).json({ message: 'You are not assigned to this class, section and subject' });
    }

    const { classDoc, sectionDoc, exam, subject } = await context({
      academicYear: academicYear || '2025-2026',
      examId,
      classId,
      sectionId,
      subjectId,
    });

    const students = await roster(classDoc, sectionDoc);

    // Look up existing submission if any
    const existingSubmission = await ResultSubmission.findOne({
      ...(academicYear ? { academicYear } : {}),
      examId,
      classId,
      sectionId,
      subjectId,
    }).populate('submittedBy', 'name');

    const passMarks = Math.ceil((exam.maxMarks || 100) * 0.35);

    res.json({
      maximumMarks: exam.maxMarks || 100,
      passMarks,
      examName: exam.name,
      className: classDoc.name,
      sectionName: sectionDoc.name,
      subjectName: subject.name,
      students: students.map((s) => ({
        studentId: s._id,
        rollNo: s.rollNo || s.rollNumber || '',
        admissionNumber: s.admissionNumber || '',
        name: s.userId?.name || '',
      })),
      existingSubmission,
    });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Unable to load students' });
  }
};

// POST /api/staff/results  OR  PUT /api/staff/results/:id
// Save Draft (can be partial or complete)
exports.createOrUpdate = async (req, res) => {
  try {
    const staff = await teacher(req);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { exam, classDoc, sectionDoc } = await context(req.body);

    if (!(await verifyScope(staff._id, req.body.classId, req.body.sectionId, req.body.subjectId))) {
      return res.status(403).json({ message: 'You are not authorized for this class and subject' });
    }

    let result = req.params.id
      ? await ResultSubmission.findById(req.params.id)
      : await ResultSubmission.findOne({
          academicYear: req.body.academicYear,
          examId: req.body.examId,
          classId: req.body.classId,
          sectionId: req.body.sectionId,
          subjectId: req.body.subjectId,
        });

    if (result && !editableStatuses.has(result.status)) {
      return res.status(409).json({
        message: `This result has already been ${result.status.replace('_', ' ').toLowerCase()} and cannot be edited.`,
      });
    }

    const entries = await validateEntries(
      req.body.entries || [],
      classDoc,
      sectionDoc,
      exam.maxMarks || 100,
      false
    );

    const metrics = computeMetrics(entries);

    if (!result) {
      result = new ResultSubmission({
        academicYear: req.body.academicYear,
        examId: exam._id,
        classId: classDoc._id,
        sectionId: sectionDoc._id,
        subjectId: req.body.subjectId,
        teacherId: staff._id,
        submittedBy: req.user.userId,
      });
    }

    result.entries = entries;
    result.status = 'DRAFT';
    result.teacherId = staff._id;
    result.submittedBy = req.user.userId;
    result.sendBackReason = '';
    result.rejectionReason = '';
    result.totalStudents = metrics.totalStudents;
    result.passedStudents = metrics.passedStudents;
    result.failedStudents = metrics.failedStudents;
    result.averagePercentage = metrics.averagePercentage;
    result.highestMarks = metrics.highestMarks;
    result.lowestMarks = metrics.lowestMarks;

    await result.save();
    await actionLog(req, 'result_saved_draft', result);

    res.status(201).json({
      success: true,
      message: 'Result draft saved successfully.',
      result,
    });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Unable to save result' });
  }
};

// POST /api/staff/results/:id/submit
// Complete validation & submit to Admin
exports.submit = async (req, res) => {
  try {
    const staff = await teacher(req);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const result = await ResultSubmission.findById(req.params.id);
    if (!result) return res.status(404).json({ message: 'Result submission not found' });

    if (!(await verifyScope(staff._id, result.classId, result.sectionId, result.subjectId))) {
      return res.status(403).json({ message: 'You are not authorized for this submission' });
    }

    if (!editableStatuses.has(result.status)) {
      return res.status(409).json({
        message: `Only drafts or rejected results can be submitted. Current status: ${result.status}`,
      });
    }

    const { exam, classDoc, sectionDoc } = await context(result);

    // Validate that marks exist for every student in the roster
    const entries = await validateEntries(
      result.entries,
      classDoc,
      sectionDoc,
      exam.maxMarks || 100,
      true
    );

    const metrics = computeMetrics(entries);

    result.entries = entries;
    result.status = 'SUBMITTED';
    result.submittedAt = new Date();
    result.teacherId = staff._id;
    result.submittedBy = req.user.userId;
    result.sendBackReason = '';
    result.rejectionReason = '';
    result.totalStudents = metrics.totalStudents;
    result.passedStudents = metrics.passedStudents;
    result.failedStudents = metrics.failedStudents;
    result.averagePercentage = metrics.averagePercentage;
    result.highestMarks = metrics.highestMarks;
    result.lowestMarks = metrics.lowestMarks;

    await result.save();
    await actionLog(req, 'result_submitted', result);

    res.json({
      success: true,
      message: 'Result submitted successfully for Admin approval.',
      result,
    });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Unable to submit result' });
  }
};

// GET /api/staff/results
// List submissions by this teacher
exports.listTeacher = async (req, res) => {
  try {
    const staff = await teacher(req);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const rows = await ResultSubmission.find({ teacherId: staff._id })
      .populate('examId', 'name maxMarks')
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name')
      .populate('approvedBy', 'name')
      .populate('declaredBy', 'name')
      .sort({ updatedAt: -1 });

    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/staff/results/:id
// Get single result submission for teacher
exports.getTeacherResult = async (req, res) => {
  try {
    const staff = await teacher(req);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const result = await ResultSubmission.findById(req.params.id)
      .populate('examId', 'name maxMarks')
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name')
      .populate('approvedBy', 'name')
      .populate('declaredBy', 'name');

    if (!result) return res.status(404).json({ message: 'Result submission not found' });

    if (!(await verifyScope(staff._id, result.classId?._id, result.sectionId?._id, result.subjectId?._id))) {
      return res.status(403).json({ message: 'You are not authorized to view this result' });
    }

    res.json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ============================================================
// ADMIN ENDPOINTS
// ============================================================

// GET /api/admin/results/stats
// Admin top dashboard KPI statistics
exports.getAdminStats = async (req, res) => {
  try {
    const [total, pending, underReview, approved, declared, rejected, drafts] = await Promise.all([
      ResultSubmission.countDocuments(),
      ResultSubmission.countDocuments({ status: { $in: ['SUBMITTED', 'PENDING_APPROVAL'] } }),
      ResultSubmission.countDocuments({ status: 'UNDER_REVIEW' }),
      ResultSubmission.countDocuments({ status: 'APPROVED' }),
      ResultSubmission.countDocuments({ status: { $in: ['DECLARED', 'PUBLISHED'] } }),
      ResultSubmission.countDocuments({ status: { $in: ['REJECTED', 'SENT_BACK'] } }),
      ResultSubmission.countDocuments({ status: 'DRAFT' }),
    ]);

    res.json({
      totalSubmissions: total,
      pendingReview: pending + underReview,
      approved,
      declared,
      rejected,
      drafts,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/admin/results
// List submissions with filtering
exports.listAdmin = async (req, res) => {
  try {
    const query = {};
    const { academicYear, examId, classId, sectionId, subjectId, teacherId, status, search } = req.query;

    if (academicYear) query.academicYear = academicYear;
    if (examId) query.examId = examId;
    if (classId) query.classId = classId;
    if (sectionId) query.sectionId = sectionId;
    if (subjectId) query.subjectId = subjectId;
    if (teacherId) query.teacherId = teacherId;

    if (status) {
      const s = status.toUpperCase();
      if (s === 'PENDING' || s === 'SUBMITTED' || s === 'PENDING_APPROVAL') {
        query.status = { $in: ['SUBMITTED', 'PENDING_APPROVAL', 'UNDER_REVIEW'] };
      } else if (s === 'APPROVED') {
        query.status = 'APPROVED';
      } else if (s === 'DECLARED' || s === 'PUBLISHED') {
        query.status = { $in: ['DECLARED', 'PUBLISHED'] };
      } else if (s === 'REJECTED' || s === 'SENT_BACK') {
        query.status = { $in: ['REJECTED', 'SENT_BACK'] };
      } else if (s === 'DRAFT') {
        query.status = 'DRAFT';
      } else {
        query.status = s;
      }
    }

    const rows = await ResultSubmission.find(query)
      .populate('examId', 'name maxMarks examDate')
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name')
      .populate('teacherId', 'fullName employeeId mobileNumber')
      .populate('submittedBy', 'name email')
      .populate('approvedBy', 'name')
      .populate('declaredBy', 'name')
      .populate('reviewedBy', 'name')
      .sort({ submittedAt: -1, updatedAt: -1 });

    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/admin/results/:id
// Admin view & transitions to UNDER_REVIEW
exports.getAdmin = async (req, res) => {
  try {
    const result = await ResultSubmission.findById(req.params.id)
      .populate('examId', 'name maxMarks examDate')
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name')
      .populate('teacherId', 'fullName employeeId officialEmail mobileNumber')
      .populate('submittedBy', 'name email')
      .populate('approvedBy', 'name')
      .populate('declaredBy', 'name')
      .populate('reviewedBy', 'name');

    if (!result) return res.status(404).json({ message: 'Result submission not found' });

    // Transition from SUBMITTED to UNDER_REVIEW automatically
    if (result.status === 'SUBMITTED' || result.status === 'PENDING_APPROVAL') {
      result.status = 'UNDER_REVIEW';
      result.reviewedBy = req.user.userId;
      result.reviewedAt = new Date();
      await result.save();
      await actionLog(req, 'result_under_review', result);
    } else {
      await actionLog(req, 'result_reviewed', result);
    }

    const school = await School.getActive();

    res.json({
      ...result.toObject(),
      schoolName: school?.name || 'School ERP',
      schoolAddress: school?.address || '',
      affiliationNumber: school?.affiliationNumber || '',
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// POST /api/admin/results/:id/approve
// Step 1 of Admin approval (Status -> APPROVED)
exports.approve = async (req, res) => {
  try {
    const result = await ResultSubmission.findById(req.params.id);
    if (!result) return res.status(404).json({ message: 'Result submission not found' });

    if (result.status === 'DECLARED' || result.status === 'PUBLISHED') {
      return res.status(409).json({ message: 'Result has already been declared and published.' });
    }

    result.status = 'APPROVED';
    result.approvedBy = req.user.userId;
    result.approvedAt = new Date();
    result.sendBackReason = '';
    result.rejectionReason = '';

    await result.save();
    await actionLog(req, 'result_approved', result);

    res.json({
      success: true,
      message: 'Result approved successfully. You can now declare it when ready.',
      result,
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// POST /api/admin/results/:id/reject  (or sendBack)
// Rejects result with required reason (Status -> REJECTED)
exports.reject = async (req, res) => {
  try {
    const reason = String(req.body.reason || '').trim();
    if (!reason) {
      return res.status(400).json({ message: 'A rejection reason is required to send the result back to the teacher.' });
    }

    const result = await ResultSubmission.findById(req.params.id);
    if (!result) return res.status(404).json({ message: 'Result submission not found' });

    if (result.status === 'DECLARED' || result.status === 'PUBLISHED') {
      return res.status(409).json({ message: 'Declared results cannot be rejected directly. Please use Reopen for correction.' });
    }

    result.status = 'REJECTED';
    result.sendBackReason = reason;
    result.rejectionReason = reason;
    await result.save();
    await actionLog(req, 'result_rejected', result, reason);

    res.json({
      success: true,
      message: 'Result rejected and sent back to teacher for correction.',
      result,
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Alias for backward compatibility
exports.sendBack = exports.reject;

// POST /api/admin/results/:id/declare
// Step 2: Officially declare/publish result for students (Status -> DECLARED)
exports.declareResult = async (req, res) => {
  try {
    const result = await ResultSubmission.findById(req.params.id);
    if (!result) return res.status(404).json({ message: 'Result submission not found' });

    if (result.status === 'DRAFT' || result.status === 'REJECTED' || result.status === 'SENT_BACK') {
      return res.status(409).json({ message: `Cannot declare a result in ${result.status} status. It must be reviewed and approved first.` });
    }

    result.status = 'DECLARED';
    result.declaredBy = req.user.userId;
    result.declaredAt = new Date();
    if (!result.approvedBy) {
      result.approvedBy = req.user.userId;
      result.approvedAt = new Date();
    }

    await result.save();
    await actionLog(req, 'result_declared', result);

    res.json({
      success: true,
      message: 'Result officially declared and published. Students can now view their marksheet.',
      result,
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// POST /api/admin/results/:id/reopen
// Controlled Admin correction workflow for declared or approved results
exports.reopenResult = async (req, res) => {
  try {
    const reason = String(req.body.reason || 'Admin reopened result for correction').trim();
    const result = await ResultSubmission.findById(req.params.id);
    if (!result) return res.status(404).json({ message: 'Result submission not found' });

    result.status = 'REJECTED';
    result.reopenedBy = req.user.userId;
    result.reopenedAt = new Date();
    result.rejectionReason = reason;
    result.sendBackReason = reason;

    await result.save();
    await actionLog(req, 'result_reopened', result, reason);

    res.json({
      success: true,
      message: 'Result has been reopened for correction. Teacher can now edit marks.',
      result,
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// ============================================================
// STUDENT ENDPOINTS
// ============================================================

// GET /api/students/results
// Returns declared results for the authenticated student
exports.getStudentResults = async (req, res) => {
  try {
    const student = await Student.findOne({ userId: req.user.userId }).populate('userId', 'name email');
    if (!student) return res.status(404).json({ message: 'Student profile not found' });

    // 1. Check ClassResult (primary unified class results)
    const classResults = await ClassResult.find({
      status: 'DECLARED',
      'students.studentId': student._id
    })
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .sort({ declaredAt: -1, createdAt: -1 })
      .lean();

    const school = await School.getActive();
    let results = [];

    if (classResults && classResults.length > 0) {
      results = classResults.map((cr) => {
        const studentEntry = cr.students.find((s) => String(s.studentId) === String(student._id));
        return {
          _id: cr._id,
          academicYear: cr.academicYear,
          exam: cr.examName || cr.examType || 'Term Examination',
          examId: cr._id,
          examDate: cr.declaredAt || cr.createdAt,
          class: cr.classId?.name || cr.className || student.class || '',
          section: cr.sectionId?.name || cr.sectionName || student.section || '',
          status: cr.status,
          declaredAt: cr.declaredAt || cr.updatedAt,
          totalMarks: studentEntry?.totalMarks || 0,
          totalMaxMarks: studentEntry?.totalMaxMarks || 0,
          percentage: studentEntry?.percentage || 0,
          grade: studentEntry?.grade || '',
          rank: studentEntry?.rank || null,
          isPassed: studentEntry?.isPassed !== false,
          subjects: studentEntry?.subjects || [],
          entry: studentEntry || null,
        };
      });
    } else {
      // Fallback to legacy ResultSubmission
      const submissions = await ResultSubmission.find({
        status: { $in: ['DECLARED', 'PUBLISHED'] },
        'entries.studentId': student._id,
      })
        .populate('examId', 'name maxMarks examDate')
        .populate('classId', 'name')
        .populate('sectionId', 'name')
        .populate('subjectId', 'name')
        .sort({ declaredAt: -1, approvedAt: -1 })
        .lean();

      results = submissions.map((s) => {
        const entry = s.entries.find((e) => String(e.studentId) === String(student._id));
        return {
          _id: s._id,
          academicYear: s.academicYear,
          exam: s.examId?.name || '',
          examId: s.examId?._id || '',
          examDate: s.examId?.examDate || null,
          subject: s.subjectId?.name || '',
          class: s.classId?.name || '',
          section: s.sectionId?.name || '',
          status: s.status,
          declaredAt: s.declaredAt || s.approvedAt,
          entry: entry || null,
        };
      });
    }

    res.json({
      schoolName: school?.name || 'School ERP',
      studentName: student.userId?.name || student.name || student.displayName || '',
      rollNo: student.rollNo || student.rollNumber || '',
      admissionNumber: student.admissionNumber || '',
      className: student.class || '',
      section: student.section || '',
      results,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/students/results/:id/marksheet
// Returns printable official marksheet data for single result or whole exam
exports.getStudentMarksheet = async (req, res) => {
  try {
    const student = await Student.findOne({ userId: req.user.userId }).populate('userId', 'name email');
    if (!student) return res.status(404).json({ message: 'Student profile not found' });

    const school = await School.getActive();

    // 1. Check ClassResult first
    const classResult = await ClassResult.findOne({
      _id: req.params.id,
      status: 'DECLARED',
      'students.studentId': student._id
    })
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('declaredBy', 'name')
      .lean();

    if (classResult) {
      const studentEntry = classResult.students.find((s) => String(s.studentId) === String(student._id));
      const subjectRows = (studentEntry?.subjects || []).map((sub) => ({
        subjectName: sub.subjectName || 'Subject',
        maximumMarks: sub.maxMarks || 100,
        passMarks: Math.ceil((sub.maxMarks || 100) * 0.35),
        marksObtained: sub.marksObtained ?? 0,
        percentage: sub.maxMarks > 0 ? Number((((sub.marksObtained ?? 0) / sub.maxMarks) * 100).toFixed(2)) : 0,
        grade: gradeFor(sub.maxMarks > 0 ? ((sub.marksObtained ?? 0) / sub.maxMarks) * 100 : 0),
        resultStatus: (sub.marksObtained ?? 0) >= Math.ceil((sub.maxMarks || 100) * 0.35) ? 'PASS' : 'FAIL',
        remarks: sub.remarks || '',
      }));

      const totalMaxMarks = studentEntry?.totalMaxMarks || subjectRows.reduce((acc, r) => acc + r.maximumMarks, 0);
      const totalObtainedMarks = studentEntry?.totalMarks || subjectRows.reduce((acc, r) => acc + r.marksObtained, 0);
      const overallPercentage = studentEntry?.percentage ?? (totalMaxMarks > 0 ? Number(((totalObtainedMarks / totalMaxMarks) * 100).toFixed(2)) : 0);
      const overallGrade = studentEntry?.grade || gradeFor(overallPercentage);
      const overallStatus = studentEntry?.isPassed !== false && subjectRows.every((r) => r.resultStatus === 'PASS') ? 'PASS' : 'FAIL';

      return res.json({
        school: {
          name: school?.name || 'School ERP',
          address: school?.schoolAddress || school?.address || 'City, State, Country',
          phone: school?.contactPhone || school?.phone || '',
          email: school?.contactEmail || school?.email || '',
          logoUrl: school?.logoUrl || school?.logo || '',
          affiliationNumber: school?.affiliationNumber || '',
        },
        student: {
          name: student.userId?.name || student.name || studentEntry?.studentName || '',
          rollNo: studentEntry?.rollNo || student.rollNo || student.rollNumber || '',
          admissionNumber: student.admissionNumber || '',
          class: classResult.classId?.name || classResult.className || student.class || '',
          section: classResult.sectionId?.name || classResult.sectionName || student.section || '',
          parentName: student.parentName || student.guardianName || '',
        },
        exam: {
          name: classResult.examName || classResult.examType || 'Term Examination',
          academicYear: classResult.academicYear,
          examDate: classResult.declaredAt || classResult.createdAt,
          declaredAt: classResult.declaredAt || classResult.updatedAt,
        },
        subjects: subjectRows,
        summary: {
          totalMaxMarks,
          totalObtainedMarks,
          overallPercentage,
          overallGrade,
          overallStatus,
          rank: studentEntry?.rank || null,
        },
      });
    }

    // 2. Fallback to ResultSubmission
    const submission = await ResultSubmission.findOne({
      _id: req.params.id,
      status: { $in: ['DECLARED', 'PUBLISHED'] },
      'entries.studentId': student._id,
    })
      .populate('examId', 'name maxMarks examDate')
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name')
      .populate('declaredBy', 'name');

    if (!submission) {
      return res.status(404).json({ message: 'Declared marksheet not found for this student.' });
    }

    const entry = submission.entries.find((e) => String(e.studentId) === String(student._id));

    // Also look for other declared subjects under the same exam & academic year for this student
    const allExamSubmissions = await ResultSubmission.find({
      academicYear: submission.academicYear,
      examId: submission.examId?._id,
      classId: submission.classId?._id,
      sectionId: submission.sectionId?._id,
      status: { $in: ['DECLARED', 'PUBLISHED'] },
      'entries.studentId': student._id,
    }).populate('subjectId', 'name');

    const subjectRows = allExamSubmissions.map((sub) => {
      const e = sub.entries.find((entryItem) => String(entryItem.studentId) === String(student._id));
      return {
        subjectName: sub.subjectId?.name || 'Subject',
        maximumMarks: e?.maximumMarks || sub.examId?.maxMarks || 100,
        passMarks: Math.ceil((e?.maximumMarks || 100) * 0.35),
        marksObtained: e?.marksObtained || 0,
        percentage: e?.percentage || 0,
        grade: e?.grade || 'F',
        resultStatus: e?.resultStatus || 'FAIL',
        remarks: e?.remarks || '',
      };
    });

    const totalMaxMarks = subjectRows.reduce((acc, r) => acc + r.maximumMarks, 0);
    const totalObtainedMarks = subjectRows.reduce((acc, r) => acc + r.marksObtained, 0);
    const overallPercentage = totalMaxMarks > 0 ? Number(((totalObtainedMarks / totalMaxMarks) * 100).toFixed(2)) : 0;
    const overallGrade = gradeFor(overallPercentage);
    const overallStatus = subjectRows.every((r) => r.resultStatus === 'PASS') ? 'PASS' : 'FAIL';

    res.json({
      school: {
        name: school?.name || 'School ERP',
        address: school?.schoolAddress || school?.address || 'City, State, Country',
        phone: school?.contactPhone || school?.phone || '',
        email: school?.contactEmail || school?.email || '',
        logoUrl: school?.logoUrl || school?.logo || '',
        affiliationNumber: school?.affiliationNumber || '',
      },
      student: {
        name: student.userId?.name || student.name || '',
        rollNo: student.rollNo || student.rollNumber || '',
        admissionNumber: student.admissionNumber || '',
        class: submission.classId?.name || student.class || '',
        section: submission.sectionId?.name || student.section || '',
        parentName: student.parentName || student.guardianName || '',
      },
      exam: {
        name: submission.examId?.name || '',
        academicYear: submission.academicYear,
        examDate: submission.examId?.examDate || null,
        declaredAt: submission.declaredAt || submission.approvedAt,
      },
      subjects: subjectRows,
      summary: {
        totalMaxMarks,
        totalObtainedMarks,
        overallPercentage,
        overallGrade,
        overallStatus,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

