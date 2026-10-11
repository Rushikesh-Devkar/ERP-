// Student Controller - Full student dashboard backend
const mongoose = require('mongoose');
const Student = require('../models/Student');
const User = require('../models/User');
const Attendance = require('../models/Attendance');
const StudentAttendance = require('../models/StudentAttendance');
const Fees = require('../models/Fees');
const FeeRecord = require('../models/FeeRecord');
const Payment = require('../models/Payment');
const Marks = require('../models/Marks');
const Exam = require('../models/Exam');
const Subject = require('../models/Subject');
const LeaveRequest = require('../models/LeaveRequest');
const DocumentRequest = require('../models/DocumentRequest');
const Timetable = require('../models/Timetable');
const Announcement = require('../models/Announcement');
const AdmissionApplication = require('../models/AdmissionApplication');
const Class = require('../models/Class');
const Section = require('../models/Section');
const Staff = require('../models/Staff');
const ClassTeacher = require('../models/ClassTeacher');
const ClassResult = require('../models/ClassResult');

// Helper: Get current student doc from req.user
async function getStudent(userId) {
  const student = await Student.findOne({ userId }).populate('userId', 'name email');
  if (!student) throw new Error('Student profile not found');
  return student;
}

// Helper: Resolve class/section ObjectIds from student's class string
async function getStudentClassSection(student) {
  const classDoc = await Class.findOne({ name: student.class });
  let sectionDoc = null;
  if (student.section && classDoc) {
    sectionDoc = await Section.findOne({ classId: classDoc._id, name: student.section });
  }
  return {
    classId: classDoc?._id || null,
    sectionId: sectionDoc?._id || null,
    className: student.class,
    sectionName: student.section || ''
  };
}

// ============================================================
// GET /api/students/profile - Full student profile
// ============================================================
exports.getProfile = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    const admission = await AdmissionApplication.findOne({ studentId: student._id }).sort({ createdAt: -1 });

    res.json({
      student: {
        _id: student._id,
        name: student.userId?.name || '',
        email: student.userId?.email || '',
        class: student.class,
        rollNo: student.rollNo,
        parentName: student.parentName,
        section: student.section || '',
        createdAt: student.createdAt,
      },
      admission: admission ? {
        application_no: admission.application_no,
        dob: admission.dob,
        gender: admission.gender,
        blood_group: admission.blood_group,
        nationality: admission.nationality,
        religion: admission.religion,
        caste: admission.caste,
        aadhaar_no: admission.aadhaar_no,
        mother_tongue: admission.mother_tongue,
        student_mobile: admission.student_mobile,
        student_email: admission.student_email,
        father_first_name: admission.father_first_name,
        father_last_name: admission.father_last_name,
        father_mobile: admission.father_mobile,
        father_occupation: admission.father_occupation,
        mother_first_name: admission.mother_first_name,
        mother_last_name: admission.mother_last_name,
        mother_mobile: admission.mother_mobile,
        mother_occupation: admission.mother_occupation,
        guardian_name: admission.guardian_name,
        guardian_mobile: admission.guardian_mobile,
        emergency_contact_name: admission.emergency_contact_name,
        emergency_contact_mobile: admission.emergency_contact_mobile,
        present_address_line1: admission.present_address_line1,
        present_city: admission.present_city,
        present_state: admission.present_state,
        present_pincode: admission.present_pincode,
        student_photo_path: admission.student_photo_path,
        previous_school_name: admission.previous_school_name,
      } : null
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// GET /api/students/dashboard-summary - Top stat cards
// ============================================================
exports.getDashboardSummary = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setDate(sixMonthsAgo.getDate() - 180);
    const { classId, sectionId } = await getStudentClassSection(student);

    // Attendance %
    let attendancePct = 0, presentCount = 0, totalDays = 0;
    if (classId) {
      let attRecords = await StudentAttendance.find({ classId, sectionId, date: { $gte: sixMonthsAgo } }).lean();
      if (!attRecords || attRecords.length === 0) {
        attRecords = await Attendance.find({ classId, sectionId, date: { $gte: sixMonthsAgo } }).lean();
      }
      for (const rec of attRecords) {
        if (Array.isArray(rec.entries)) {
          const entry = rec.entries.find(e => String(e.studentId) === String(student._id));
          if (entry) {
            totalDays++;
            const s = (entry.status || '').toLowerCase();
            if (s === 'present' || s === 'late') presentCount++;
          }
        }
      }
    }
    attendancePct = totalDays > 0 ? Math.round((presentCount / totalDays) * 100) : 0;

    // Marks %
    let marksPct = 0;
    const declaredClassResults = await ClassResult.find({
      status: 'DECLARED',
      'students.studentId': student._id
    }).lean();

    let totalObt = 0, totalMax = 0;
    if (declaredClassResults && declaredClassResults.length > 0) {
      for (const cr of declaredClassResults) {
        const studentEntry = cr.students.find(s => String(s.studentId) === String(student._id));
        if (studentEntry && typeof studentEntry.percentage === 'number') {
          totalObt += (studentEntry.totalMarks || 0);
          totalMax += (studentEntry.totalMaxMarks || 100);
        }
      }
      if (totalMax > 0) {
        marksPct = Math.round((totalObt / totalMax) * 100);
      }
    } else {
      let marksEntries = [];
      if (classId) {
        const marksDocs = await Marks.find({ classId }).lean();
        for (const doc of marksDocs) {
          if (Array.isArray(doc.entries)) {
            const entry = doc.entries.find(e => String(e.studentId) === String(student._id));
            if (entry && typeof entry.marks === 'number') marksEntries.push(entry.marks);
          }
        }
      }
      if (marksEntries.length > 0) {
        marksPct = Math.round((marksEntries.reduce((s, v) => s + v, 0) / (marksEntries.length * 100)) * 100);
      }
    }

    // Subject count
    const subjectCount = await Subject.countDocuments();

    // Fees
    let pendingFees = 0, totalFees = 0, paidFees = 0, dueDate = null;
    const fees = await Fees.findOne({ studentId: student._id });
    if (fees) {
      totalFees = fees.totalFees || 0;
      paidFees = fees.paidFees || 0;
      pendingFees = fees.dueFees || (totalFees - paidFees);
    }
    const feeRecords = await FeeRecord.find({ studentId: student._id }).sort({ dueDate: 1 }).lean();
    if (feeRecords.length > 0) {
      totalFees = feeRecords.reduce((s, r) => s + (r.totalAmount || 0), 0);
      paidFees = feeRecords.reduce((s, r) => s + (r.paidAmount || 0), 0);
      pendingFees = totalFees - paidFees;
      const upcoming = feeRecords.find(r => r.dueDate && new Date(r.dueDate) > new Date());
      if (upcoming) dueDate = upcoming.dueDate;
    }

    // Leave balance (from StudentLeaveRecords or count leaves)
    let leaveBalance = 0;
    const leaveRec = await StudentLeaveRecords.findOne({ studentId: student._id });
    if (leaveRec) {
      leaveBalance = Math.max(0, 10 - (leaveRec.totalLeaveTaken || 0));
    } else {
      // Default: 10 leaves per term
      const termStart = new Date();
      termStart.setMonth(termStart.getMonth() - 6);
      const leavesTaken = await LeaveRequest.countDocuments({
        studentId: student._id,
        status: 'approved',
        createdAt: { $gte: termStart }
      });
      leaveBalance = Math.max(0, 10 - leavesTaken);
    }

    res.json({
      attendancePct,
      marksPct,
      subjectCount,
      pendingFees: Math.max(0, pendingFees),
      totalFees,
      paidFees,
      dueDate,
      leaveBalance
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// GET /api/students/attendance - Attendance overview (donut chart)
// ============================================================
exports.getAttendance = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    const semesterStart = new Date();
    semesterStart.setMonth(semesterStart.getMonth() - 6);
    const { classId, sectionId } = await getStudentClassSection(student);

    let present = 0, absent = 0, leave = 0, holiday = 0, total = 0;

    if (classId) {
      let attRecords = await StudentAttendance.find({ classId, sectionId, date: { $gte: semesterStart } }).lean();
      if (!attRecords || attRecords.length === 0) {
        attRecords = await Attendance.find({ classId, sectionId, date: { $gte: semesterStart } }).lean();
      }
      for (const rec of attRecords) {
        if (Array.isArray(rec.entries)) {
          const entry = rec.entries.find(e => String(e.studentId) === String(student._id));
          if (entry) {
            total++;
            const s = (entry.status || '').toLowerCase();
            if (s === 'present' || s === 'late') present++;
            else if (s === 'absent') absent++;
            else if (s.includes('leave') || s === 'medical leave' || s === 'approved leave') leave++;
            else if (s === 'holiday') holiday++;
            else absent++;
          }
        }
      }
    }

    const attendancePct = total > 0 ? Math.round((present / total) * 100) : 0;

    res.json({ present, absent, leave, holiday, total, attendancePct });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// GET /api/students/fees - Fee details
// ============================================================
exports.getFees = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    let totalFees = 0, paidFees = 0, pendingFees = 0, dueDate = null;

    const fees = await Fees.findOne({ studentId: student._id });
    if (fees) {
      totalFees = fees.totalFees || 0;
      paidFees = fees.paidFees || 0;
      pendingFees = fees.dueFees || (totalFees - paidFees);
    }

    const feeRecords = await FeeRecord.find({ studentId: student._id }).sort({ dueDate: 1 }).lean();
    if (feeRecords.length > 0) {
      totalFees = feeRecords.reduce((s, r) => s + (r.totalAmount || 0), 0);
      paidFees = feeRecords.reduce((s, r) => s + (r.paidAmount || 0), 0);
      pendingFees = totalFees - paidFees;
      const upcoming = feeRecords.find(r => r.dueDate && new Date(r.dueDate) > new Date());
      if (upcoming) dueDate = upcoming.dueDate;
    }

    res.json({ totalFees, paidFees, pendingFees: Math.max(0, pendingFees), dueDate });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// POST /api/students/pay-fees - Pay pending fees
// ============================================================
exports.payFees = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    const { amount, paymentMethod = 'Cash' } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({ message: 'Valid amount is required' });
    }

    // Find a pending fee record
    let feeRecord = await FeeRecord.findOne({
      studentId: student._id,
      status: { $in: ['due', 'partially_paid'] }
    }).sort({ dueDate: 1 });

    if (!feeRecord) {
      // If no fee records, use the Fees model
      const fees = await Fees.findOne({ studentId: student._id });
      if (!fees) return res.status(400).json({ message: 'No fee structure found' });

      const newPaid = Math.min(fees.paidFees + amount, fees.totalFees);
      fees.paidFees = newPaid;
      fees.dueFees = fees.totalFees - newPaid;
      await fees.save();

      // Create payment record
      const payment = new Payment({
        feeRecordId: fees._id,
        paidByUserId: req.user.userId,
        amount,
        paymentMethod,
        receiptNo: 'RCP-' + Date.now(),
        paidAt: new Date()
      });
      await payment.save();

      return res.json({ message: 'Payment successful', amount, pendingFees: fees.dueFees });
    }

    // Update fee record
    const newPaid = Math.min(feeRecord.paidAmount + amount, feeRecord.totalAmount);
    feeRecord.paidAmount = newPaid;
    feeRecord.status = newPaid >= feeRecord.totalAmount ? 'paid' : 'partially_paid';
    await feeRecord.save();

    // Create payment record
    const payment = new Payment({
      feeRecordId: feeRecord._id,
      paidByUserId: req.user.userId,
      amount,
      paymentMethod,
      receiptNo: 'RCP-' + Date.now(),
      paidAt: new Date()
    });
    await payment.save();

    res.json({ message: 'Payment successful', amount, pendingFees: feeRecord.totalAmount - feeRecord.paidAmount });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// POST /api/students/apply-leave - Apply for leave
// ============================================================
exports.applyLeave = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    const { reason, leaveType = 'Casual', fromDate, toDate } = req.body;

    if (!reason || !fromDate || !toDate) {
      return res.status(400).json({ message: 'reason, fromDate and toDate are required' });
    }

    const from = new Date(fromDate);
    const to = new Date(toDate);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      return res.status(400).json({ message: 'Invalid dates' });
    }

    const { classId, sectionId } = await getStudentClassSection(student);
    const classTeacher = classId ? await ClassTeacher.findOne({ classId, sectionId }) : null;
    if (!classTeacher) return res.status(400).json({ message: 'No class teacher is assigned for this student' });
    const leaveRequest = new LeaveRequest({
      requestedByRole: 'student',
      studentId: student._id,
      teacherStaffId: classTeacher.staffId,
      requestedByUserId: req.user.userId,
      reason,
      leaveType: leaveType || 'Casual',
      fromDate: from,
      toDate: to,
      status: 'pending_teacher'
    });

    await leaveRequest.save();
    res.status(201).json({ message: 'Leave request submitted', leaveRequest });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// POST /api/students/request-document - Request a document
// ============================================================
exports.requestDocument = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    const { documentType, reason = '' } = req.body;

    if (!documentType) {
      return res.status(400).json({ message: 'documentType is required' });
    }

    const validTypes = ['Bonafide', 'Leaving', 'Character', 'IDCard', 'TC', 'Marks Card', 'Other'];
    if (!validTypes.includes(documentType)) {
      return res.status(400).json({ message: 'Invalid document type' });
    }

    const docRequest = new DocumentRequest({
      requestedByUserId: req.user.userId,
      studentId: student._id,
      documentType,
      reason,
      status: 'pending_admin'
    });

    await docRequest.save();
    console.log(`✅ Document request created: ID=${docRequest._id}, studentId=${student._id}, type=${documentType}, status=${docRequest.status}`);
    res.status(201).json({ message: 'Document request submitted', docRequest });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// GET /api/students/timetable - Today's timetable
// ============================================================
exports.getTimetable = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    const { classId, sectionId } = await getStudentClassSection(student);

    if (!classId) {
      return res.json({ periods: [] });
    }

    const dayOfWeek = req.query.day || ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date().getDay()];

    const timetable = await Timetable.findOne({ classId, sectionId, dayOfWeek }).lean();

    if (!timetable || !Array.isArray(timetable.periods)) {
      return res.json({ periods: [], dayOfWeek });
    }

    // Enrich with subject names and teacher names
    const enriched = [];
    for (const period of timetable.periods) {
      let subjectName = '';
      if (period.subjectId) {
        const subject = await Subject.findById(period.subjectId).lean();
        subjectName = subject?.name || '';
      }
      let teacherName = '';
      if (period.assignedTeacherId) {
        const teacher = await Staff.findById(period.assignedTeacherId).populate('userId', 'name').lean();
        teacherName = teacher?.userId?.name || teacher?.fullName || '';
      }
      enriched.push({
        startTime: period.startTime || '',
        endTime: period.endTime || '',
        subject: subjectName,
        faculty: teacherName,
        room: period.roomNumber || ''
      });
    }

    res.json({ periods: enriched, dayOfWeek });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// GET /api/students/marks - Subject wise marks
// ============================================================
exports.getMarks = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    const marksList = [];

    // 1. Check declared ClassResult
    const declaredClassResults = await ClassResult.find({
      status: 'DECLARED',
      'students.studentId': student._id
    }).sort({ declaredAt: -1, createdAt: -1 }).lean();

    if (declaredClassResults && declaredClassResults.length > 0) {
      for (const cr of declaredClassResults) {
        const studentEntry = cr.students.find(s => String(s.studentId) === String(student._id));
        if (studentEntry && Array.isArray(studentEntry.subjects)) {
          for (const sub of studentEntry.subjects) {
            marksList.push({
              subject: sub.subjectName || 'Unknown',
              obtained: sub.marksObtained ?? 0,
              total: sub.maxMarks || 100,
              percentage: sub.maxMarks > 0 ? Math.round(((sub.marksObtained ?? 0) / sub.maxMarks) * 100) : 0,
              examId: cr._id,
              examName: cr.examName || cr.examType || 'Exam'
            });
          }
        }
      }
    }

    // 2. Fallback to legacy Marks if no ClassResult
    if (marksList.length === 0) {
      const { classId, sectionId } = await getStudentClassSection(student);
      if (classId) {
        const marksDocs = await Marks.find({ classId, sectionId }).lean();
        for (const doc of marksDocs) {
          const entry = doc.entries.find(e => String(e.studentId) === String(student._id));
          if (entry && typeof entry.marks === 'number') {
            let subjectName = '';
            if (doc.subjectId) {
              const subject = await Subject.findById(doc.subjectId).lean();
              subjectName = subject?.name || '';
            }
            marksList.push({
              subject: subjectName || 'Unknown',
              obtained: entry.marks,
              total: 100,
              percentage: entry.marks,
              examId: doc.examId
            });
          }
        }
      }
    }

    res.json({ marks: marksList });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// GET /api/students/exams - Upcoming exams
// ============================================================
exports.getExams = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    const { classId, sectionId } = await getStudentClassSection(student);

    const exams = await Exam.find({
      classId,
      sectionId,
      examDate: { $gte: new Date() }
    }).sort({ examDate: 1 }).limit(10).lean();

    const enriched = [];
    for (const exam of exams) {
      let subjectName = '';
      if (exam.subjectId) {
        const subject = await Subject.findById(exam.subjectId).lean();
        subjectName = subject?.name || '';
      }
      enriched.push({
        _id: exam._id,
        subject: subjectName || 'Unknown',
        date: exam.examDate,
        name: exam.name,
        maxMarks: exam.maxMarks
      });
    }

    res.json({ exams: enriched });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// GET /api/students/leave-requests - My leave requests
// ============================================================
exports.getLeaveRequests = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    const leaves = await LeaveRequest.find({ studentId: student._id })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    const mapped = leaves.map(l => {
      // Map status to user-friendly display
      let displayStatus = 'Pending';
      if (l.status === 'approved' || l.principalDecision?.status === 'approved' || l.teacherDecision?.status === 'approved') {
        displayStatus = 'Approved';
      } else if (l.status === 'rejected' || l.principalDecision?.status === 'rejected' || l.teacherDecision?.status === 'rejected') {
        displayStatus = 'Rejected';
      }
      return {
        _id: l._id,
        date: l.fromDate,
        toDate: l.toDate,
        reason: l.reason,
        leaveType: l.leaveType,
        status: displayStatus,
        rawStatus: l.status,
        createdAt: l.createdAt
      };
    });

    res.json({ leaves: mapped });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// GET /api/students/document-requests - My document requests
// ============================================================
exports.getDocumentRequests = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    const docs = await DocumentRequest.find({ studentId: student._id })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    const mapped = docs.map(d => {
      let displayStatus = 'Pending';
      if (d.status === 'approved' || d.adminDecision?.status === 'approved') {
        displayStatus = 'Approved';
      } else if (d.status === 'rejected' || d.adminDecision?.status === 'rejected') {
        displayStatus = 'Rejected';
      } else if (d.status === 'generated') {
        displayStatus = 'Generated';
      }
      return {
        _id: d._id,
        documentType: d.documentType,
        reason: d.reason,
        status: displayStatus,
        rawStatus: d.status,
        createdAt: d.createdAt
      };
    });

    res.json({ documents: mapped });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// GET /api/students/payment-history - Payment history
// ============================================================
exports.getPaymentHistory = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    // Get all fee records for this student, then find their payments
    const feeRecords = await FeeRecord.find({ studentId: student._id }).lean();
    const feeRecordIds = feeRecords.map(r => r._id);

    // Also get from Fees model
    const fees = await Fees.findOne({ studentId: student._id });
    if (fees) feeRecordIds.push(fees._id);

    const payments = await Payment.find({ feeRecordId: { $in: feeRecordIds } })
      .sort({ paidAt: -1 })
      .limit(50)
      .lean();

    res.json({ payments });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// GET /api/students/download-id-card - Download ID card (PDF)
// ============================================================
exports.downloadIdCard = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    const admission = await AdmissionApplication.findOne({ studentId: student._id }).sort({ createdAt: -1 });

    // Generate simple PDF using pdfkit
    const PDFDocument = require('pdfkit');
    const doc = new PDFDocument({ size: [400, 600], margin: 20 });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="ID_Card_${student.rollNo || student._id}.pdf"`);

    doc.pipe(res);

    // School header
    doc.fontSize(20).font('Helvetica-Bold').text('School ERP', { align: 'center' });
    doc.fontSize(10).font('Helvetica').text('Student Identity Card', { align: 'center' });
    doc.moveDown(1);

    // Horizontal line
    doc.moveTo(20, doc.y).lineTo(380, doc.y).stroke();
    doc.moveDown(0.5);

    // Photo placeholder
    doc.roundedRect(150, doc.y, 100, 100, 10).stroke();
    doc.fontSize(12).text('PHOTO', 160, doc.y + 40, { width: 80, align: 'center' });
    doc.moveDown(6);

    // Student details
    const name = student.userId?.name || 'Student';
    const className = student.class || '—';
    const rollNo = student.rollNo || '—';
    const parentName = student.parentName || '—';

    const details = [
      { label: 'Name', value: name },
      { label: 'Class', value: className },
      { label: 'Roll No', value: rollNo },
      { label: 'Parent', value: parentName },
    ];

    if (admission) {
      details.push({ label: 'DOB', value: admission.dob ? new Date(admission.dob).toLocaleDateString() : '—' });
      details.push({ label: 'Address', value: admission.present_address_line1 || '—' });
    }

    details.forEach(d => {
      doc.font('Helvetica-Bold').fontSize(10).text(d.label + ': ', { continued: true });
      doc.font('Helvetica').fontSize(10).text(d.value);
      doc.moveDown(0.3);
    });

    doc.moveDown(1);
    doc.moveTo(20, doc.y).lineTo(380, doc.y).stroke();
    doc.moveDown(0.5);
    doc.fontSize(8).font('Helvetica').text('Valid for academic year ' + new Date().getFullYear(), { align: 'center' });

    doc.end();
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// ============================================================
// GET /api/students/update-profile - Update student profile (name, email, etc.)
// ============================================================
exports.updateProfile = async (req, res) => {
  try {
    const student = await getStudent(req.user.userId);
    const { name, parentName, student_mobile, student_email } = req.body;

    if (name && student.userId) {
      student.userId.name = name;
      await student.userId.save();
    }
    if (parentName) student.parentName = parentName;
    await student.save();

    // Update admission record if exists
    if (student_mobile || student_email) {
      await AdmissionApplication.findOneAndUpdate(
        { studentId: student._id },
        { $set: { student_mobile, student_email } },
        { new: true }
      );
    }

    res.json({ message: 'Profile updated successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};
