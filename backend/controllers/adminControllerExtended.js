// Admin Controller - Extended admin dashboard features
// Provides backend APIs for Admissions, Attendance, Classes, Subjects, Exams & Results,
// Fee Collection/Reports, Notices, Messages, Reports and Settings.

const User = require('../models/User');
const Student = require('../models/Student');
const Staff = require('../models/Staff');

const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const Subject = require('../models/Subject');
const Attendance = require('../models/Attendance');
const Exam = require('../models/Exam');
const Marks = require('../models/Marks');

const Fees = require('../models/Fees');
const FeeRecord = require('../models/FeeRecord');
const Payment = require('../models/Payment');

const Announcement = require('../models/Announcement');
const Notification = require('../models/Notification');

const LeaveRequest = require('../models/LeaveRequest');
const DocumentRequest = require('../models/DocumentRequest');

const StaffLeaveRecords = require('../models/StaffLeaveRecords');
const StudentLeaveRecords = require('../models/StudentLeaveRecords');
const LeaveHistory = require('../models/LeaveHistory');
const LeaveApprovals = require('../models/LeaveApprovals');

// Helpers
const toObjectId = (v) => (v ? v : undefined);


// ----------------------------
// Admissions
// ----------------------------
// Create admission (create user+student+fees)
exports.createAdmission = async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      class: studentClass,
      section,
      rollNo,
      parentName,
      initialFeesTotal = 50000,
    } = req.body;

    if (!name || !email || !password || !studentClass || !rollNo) {
      return res.status(400).json({ message: 'Missing required fields' });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) return res.status(400).json({ message: 'User already exists' });

    const user = new User({ name, email, password, role: 'student' });
    await user.save();

    // student model currently uses: userId, class, rollNo, parentName (per adminController)
    const student = new Student({
      userId: user._id,
      class: studentClass,
      rollNo,
      parentName,
      sectionId: section || undefined,
    });
    await student.save();

    await Fees.findOneAndUpdate(
      { studentId: student._id },
      { studentId: student._id, totalFees: initialFeesTotal, paidFees: 0 },
      { upsert: true, new: true }
    );

    res.status(201).json({ message: 'Admission created successfully', student });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.listAdmissions = async (req, res) => {
  try {
    // Lightweight: list students
    const students = await Student.find({}).populate('userId');
    res.json(students);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ----------------------------
// Attendance
// ----------------------------
exports.getAttendance = async (req, res) => {
  try {
    const { classId, sectionId, from, to } = req.query;
    const match = {};
    if (classId) match.classId = toObjectId(classId);
    if (sectionId) match.sectionId = toObjectId(sectionId);

    if (from || to) {
      const f = from ? new Date(from) : new Date(0);
      const t = to ? new Date(to) : new Date();
      match.date = { $gte: f, $lte: t };
    }

    const data = await Attendance.find(match).sort({ date: -1 }).limit(100);
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// Save attendance for admin (same schema as staff)
exports.markAttendanceAdmin = async (req, res) => {
  try {
    const { classId, sectionId, subjectId = null, date, entries = [] } = req.body;
    const markedByStaffId = req.user?.userId || null;

    if (!classId || !sectionId || !date) {
      return res.status(400).json({ message: 'classId, sectionId and date are required' });
    }
    if (!Array.isArray(entries) || entries.length === 0) {
      return res.status(400).json({ message: 'entries is required and cannot be empty' });
    }

    const dayStart = new Date(new Date(date).setHours(0, 0, 0, 0));
    const dayEnd = new Date(new Date(date).setHours(23, 59, 59, 999));

    const existing = await Attendance.findOne({
      classId,
      sectionId,
      subjectId: subjectId || null,
      date: { $gte: dayStart, $lte: dayEnd },
    });

    if (existing) {
      existing.entries = entries;
      existing.markedByStaffId = markedByStaffId;
      existing.date = dayStart;
      await existing.save();
      return res.json({ message: 'Attendance updated successfully', attendance: existing });
    }

    const attendance = new Attendance({
      classId,
      sectionId,
      subjectId: subjectId || null,
      date: dayStart,
      markedByStaffId,
      entries,
    });

    await attendance.save();
    res.json({ message: 'Attendance marked successfully', attendance });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ----------------------------
// Classes & Sections
// ----------------------------
exports.createClass = async (req, res) => {
  try {
    const { name, sortOrder = 0 } = req.body;
    if (!name) return res.status(400).json({ message: 'name is required' });
    const doc = await ClassModel.create({ name, sortOrder });
    res.status(201).json(doc);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.listClasses = async (req, res) => {
  try {
    const classes = await ClassModel.find({}).sort({ sortOrder: 1, createdAt: -1 });
    res.json(classes);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.createSection = async (req, res) => {
  try {
    const { classId, name, sortOrder = 0 } = req.body;
    if (!classId || !name) return res.status(400).json({ message: 'classId and name are required' });
    const doc = await Section.create({ classId, name, sortOrder });
    res.status(201).json(doc);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.listSections = async (req, res) => {
  try {
    const { classId } = req.query;
    const q = classId ? { classId: toObjectId(classId) } : {};
    const sections = await Section.find(q).sort({ sortOrder: 1, createdAt: -1 });
    res.json(sections);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};
const ClassTeacher = require('../models/ClassTeacher');   // top pe require add kar

// POST /api/admin/class-teacher
// Ek staff ko ek class-section ka Class Teacher assign karta hai
exports.assignClassTeacher = async (req, res) => {
  try {
    const { staffId, classId, sectionId } = req.body;
    if (!staffId || !classId || !sectionId) {
      return res.status(400).json({ message: 'staffId, classId and sectionId are required' });
    }

    // Ek class-section ka sirf EK hi class teacher ho sakta hai — purana assignment hatao
    await ClassTeacher.deleteMany({ classId, sectionId });

    const doc = await ClassTeacher.create({ staffId, classId, sectionId });
    const populated = await doc.populate([
      { path: 'staffId', select: 'fullName employeeId' },
      { path: 'classId', select: 'name' },
      { path: 'sectionId', select: 'name' },
    ]);

    res.status(201).json({ success: true, message: 'Class Teacher assigned successfully.', classTeacher: populated });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// GET /api/admin/class-teacher?classId=&sectionId=
// Current assignment dekhne ke liye
exports.getClassTeacher = async (req, res) => {
  try {
    const { classId, sectionId } = req.query;
    const query = {};
    if (classId) query.classId = classId;
    if (sectionId) query.sectionId = sectionId;

    const rows = await ClassTeacher.find(query)
      .populate('staffId', 'fullName employeeId')
      .populate('classId', 'name')
      .populate('sectionId', 'name');

    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// DELETE /api/admin/class-teacher/:id
// Assignment hatane ke liye
exports.removeClassTeacher = async (req, res) => {
  try {
    await ClassTeacher.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Class Teacher assignment removed.' });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};
// ----------------------------
// Subjects
// ----------------------------
exports.createSubject = async (req, res) => {
  try {
    const { name } = req.body;
    if (!name) return res.status(400).json({ message: 'name is required' });
    const subject = await Subject.create({ name });
    res.status(201).json(subject);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.listSubjects = async (req, res) => {
  try {
    const subjects = await Subject.find({}).sort({ createdAt: -1 });
    res.json(subjects);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ----------------------------
// Exams & Results
// ----------------------------
exports.createExam = async (req, res) => {
  try {
    const { classId, sectionId, subjectId, name, examDate, maxMarks = 100 } = req.body;
    if (!classId || !sectionId || !subjectId || !name || !examDate) {
      return res.status(400).json({ message: 'Missing required fields' });
    }
    const exam = await Exam.create({ classId, sectionId, subjectId, name, examDate, maxMarks });
    res.status(201).json(exam);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.listExams = async (req, res) => {
  try {
    const { classId, sectionId } = req.query;
    const q = {};
    if (classId) q.classId = toObjectId(classId);
    if (sectionId) q.sectionId = toObjectId(sectionId);

    const exams = await Exam.find(q).sort({ examDate: -1 }).limit(100);
    res.json(exams);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// results summary (average per subject for a given examId if provided)
exports.getResultsSummary = async (req, res) => {
  try {
    const { examId } = req.query;
    const match = {};
    if (examId) match.examId = toObjectId(examId);

    const pipeline = [
      { $match: match },
      {
        $group: {
          _id: '$subjectId',
          average: { $avg: '$entries.marks' },
          // simplistic: compute max/min across entries.marks by unwinding
        },
      },
    ];

    // More correct: unwind entries
    const pipeline2 = [
      { $match: match },
      { $unwind: '$entries' },
      {
        $group: {
          _id: '$subjectId',
          average: { $avg: '$entries.marks' },
          highest: { $max: '$entries.marks' },
          lowest: { $min: '$entries.marks' },
        },
      },
      { $sort: { average: -1 } },
    ];

    const results = await Marks.aggregate(pipeline2);
    res.json(results);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ----------------------------
// Fee Collection & Reports
// ----------------------------
exports.listFeeRecords = async (req, res) => {
  try {
    const { studentId } = req.query;
    const q = {};
    if (studentId) q.studentId = toObjectId(studentId);

    const records = await FeeRecord.find(q).sort({ createdAt: -1 }).limit(100);
    res.json(records);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.payFee = async (req, res) => {
  try {
    const { feeRecordId, amount, paymentMethod = 'Cash', receiptNo = '' } = req.body;
    if (!feeRecordId || !amount) return res.status(400).json({ message: 'feeRecordId and amount are required' });

    const feeRecord = await FeeRecord.findById(feeRecordId);
    if (!feeRecord) return res.status(404).json({ message: 'Fee record not found' });

    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ message: 'Invalid amount' });

    const payment = await Payment.create({
      feeRecordId: feeRecord._id,
      paidByUserId: req.user?.userId,
      amount: amt,
      paymentMethod,
      receiptNo,
    });

    feeRecord.paidAmount = (feeRecord.paidAmount || 0) + amt;
    const remaining = (feeRecord.totalAmount || 0) - feeRecord.paidAmount;

    feeRecord.status = remaining <= 0 ? 'paid' : 'partially_paid';
    await feeRecord.save();

    res.status(201).json({ message: 'Payment successful', payment, feeRecord });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ----------------------------
// Notices, Messages, Reports, Settings
// ----------------------------
exports.createNotice = async (req, res) => {
  try {
    const { title, content, type = 'Notice', audienceRole = 'all', targetStaffIds } = req.body;
    if (!title || !content) return res.status(400).json({ message: 'title and content are required' });

    const announcement = await Announcement.create({
      createdByUserId: req.user?.userId,
      audienceRole,
      title,
      content,
      type,
      // optional targetClassId / targetSectionId / dates
      targetClassId: req.body.targetClassId || null,
      targetSectionId: req.body.targetSectionId || null,
      startDate: req.body.startDate || null,
      endDate: req.body.endDate || null,
    });

    // ── Fan out a real Notification to the intended recipients ──────────
    // If specific staff were chosen, notify only them. Otherwise notify
    // every active staff member (broadcast).
    let recipientUserIds = [];

    if (Array.isArray(targetStaffIds) && targetStaffIds.length) {
      const staffDocs = await Staff.find({ _id: { $in: targetStaffIds } }).select('userId').lean();
      recipientUserIds = staffDocs.map((s) => s.userId).filter(Boolean);
    } else {
      const staffDocs = await Staff.find({}).select('userId').lean();
      recipientUserIds = staffDocs.map((s) => s.userId).filter(Boolean);
    }

    if (recipientUserIds.length) {
      await Notification.insertMany(
        recipientUserIds.map((uid) => ({
          userId: uid,
          senderId: req.user?.userId,
          type: 'new_announcement',
          entityRef: { type: 'Announcement', id: announcement._id },
          message: `${title}: ${content}`.slice(0, 300),
          status: 'unread',
          priority: 'Medium',
        }))
      ).catch((err) => console.warn('Notice notification fan-out error:', err.message));
    }

    res.status(201).json({
      ...announcement.toObject(),
      notifiedCount: recipientUserIds.length
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.listNotices = async (req, res) => {
  try {
    const { audienceRole = 'all' } = req.query;
    const notices = await Announcement.find({
      type: { $in: ['Notice', 'Event', 'Exam'] },
      audienceRole,
    }).sort({ createdAt: -1 }).limit(50);

    res.json(notices);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// Mark one of the admin's own notifications as read.
exports.markMessageRead = async (req, res) => {
  try {
    const { id } = req.params;
    const uid = req.user?.userId;
    const updated = await Notification.findOneAndUpdate(
      { _id: id, userId: uid },
      { status: 'read' },
      { new: true }
    );
    if (!updated) return res.status(404).json({ message: 'Notification not found' });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// Mark all of the admin's own notifications as read.
exports.markAllMessagesRead = async (req, res) => {
  try {
    const uid = req.user?.userId;
    await Notification.updateMany({ userId: uid, status: 'unread' }, { status: 'read' });
    res.json({ message: 'All notifications marked as read' });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// For this project, “messages” are handled as notifications. Create a notification for one user.
exports.sendMessage = async (req, res) => {
  try {
    const { userId, message, type = 'new_announcement', entityId = null } = req.body;
    if (!userId || !message) return res.status(400).json({ message: 'userId and message are required' });

    const n = await Notification.create({
      userId: toObjectId(userId),
      type,
      entityRef: entityId ? { type: 'entity', id: toObjectId(entityId) } : { type: 'system', id: toObjectId(req.user?.userId) },
      message,
      status: 'unread',
    });

    res.status(201).json(n);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.listUnreadMessages = async (req, res) => {
  try {
    const { userId } = req.query;
    const uid = userId ? toObjectId(userId) : req.user?.userId;
    const items = await Notification.find({ userId: uid, status: 'unread' }).sort({ createdAt: -1 }).limit(50);
    res.json(items);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.getReports = async (req, res) => {
  try {
    // Simple report stats
    const totalStudents = await Student.countDocuments();
    const totalStaff = await Staff.countDocuments();
    const totalClasses = await ClassModel.countDocuments();
    const totalSections = await Section.countDocuments();

    res.json({ totalStudents, totalStaff, totalClasses, totalSections });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.getSettings = async (req, res) => {
  // No settings model yet; return stub.
  res.json({ message: 'Settings not implemented yet (stub).', items: [] });
};

// ----------------------------
// Shared “workflow” endpoints used by UI cards
// ----------------------------
exports.getPendingLeaveRequests = async (req, res) => {
  try {
    const baseQuery = { status: { $in: ['pending_teacher', 'pending'] } };

    // Best-effort filters (for dashboard widget)
    const {
      staffQuery,
      studentQuery,
      employeeId,
      admissionNo,
      name,
      role,
      department,
      class: classId,
      section,
      leaveType,
      status,
      from,
      to,
    } = req.query;

    if (department) baseQuery.department = department;
    if (leaveType) baseQuery.leaveType = leaveType;

    if (role) baseQuery.requestedByRole = role === 'staff' ? 'staff' : 'student';

    // Date range (applied to from/to)
    if (from || to) {
      const f = from ? new Date(from) : new Date(0);
      const t = to ? new Date(to) : new Date();
      baseQuery.$or = [
        { fromDate: { $gte: f, $lte: t } },
        { toDate: { $gte: f, $lte: t } },
        { fromDate: { $lte: t }, toDate: { $gte: f } },
      ];
    }

    const items = await LeaveRequest.find(baseQuery)
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('requestedByUserId')
      .lean();

    // Convert to widget-friendly shape (avoid UI relying on missing nested data)
    const out = items.map((r) => {
      const requestedByRole = r.requestedByRole;
      const user = r.requestedByUserId || {};
      return {
        _id: r._id,
        requestedByRole,
        name: user.name || user.fullName || '',
        photo: user.photo || user.profilePhoto || '',
        leaveType: r.leaveType,
        fromDate: r.fromDate,
        toDate: r.toDate,
        appliedAt: r.createdAt,
        reason: r.reason,
        status: r.status === 'pending_teacher' ? 'pending' : r.status,
        employeeIdOrAdmissionNo: r.requestedByRole === 'staff' ? (r.staffId?.employeeId || '') : (r.studentId?.admissionNumber || ''),
        totalDays: r.totalDays ?? null,
      };
    });

    res.json(out);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};


exports.getPendingDocumentRequests = async (req, res) => {
  try {
    const items = await DocumentRequest.find({ status: 'pending_admin' })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate('requestedByUserId');
    res.json(items);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ----------------------------
// Leave Management APIs (Admin)
// ----------------------------

function leaveStatusToUI(status) {
  if (status === 'pending_teacher') return 'pending';
  return status;
}

function computeTotalDays(fromDate, toDate) {
  const f = new Date(fromDate);
  const t = new Date(toDate);
  if (Number.isNaN(f.getTime()) || Number.isNaN(t.getTime())) return 0;
  const ms = t.setHours(0, 0, 0, 0) - f.setHours(0, 0, 0, 0);
  const days = Math.floor(ms / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(0, days);
}

function attachActorNames(req) {
  const adminUser = req.user || {};
  return {
    adminId: adminUser.userId || adminUser._id || null,
    adminName: adminUser.name || adminUser.fullName || (adminUser.email ? String(adminUser.email) : 'Admin'),
  };
}

exports.getLeaveRequestsPending = async (req, res) => {
  try {
    const {
      staffQuery,
      studentQuery,
      employeeId,
      admissionNo,
      name,
      role,
      department,
      class: classId,
      section,
      leaveType,
      status,
      from,
      to,
      pendingOnly,
    } = req.query;

    const baseQuery = { status: { $in: ['pending_teacher', 'pending'] } };

    if (role) baseQuery.requestedByRole = role === 'staff' ? 'staff' : 'student';
    if (leaveType) baseQuery.leaveType = leaveType;

    // NOTE: Current LeaveRequest schema does not include department/class/section snapshots.
    // So we only apply filters that exist directly on LeaveRequest or requestedByUser.

    if (from || to) {
      const f = from ? new Date(from) : new Date(0);
      const t = to ? new Date(to) : new Date();
      baseQuery.$and = [
        { $or: [
          { fromDate: { $gte: f, $lte: t } },
          { toDate: { $gte: f, $lte: t } },
          { fromDate: { $lte: t }, toDate: { $gte: f } },
        ] },
      ];
    }

    let query = LeaveRequest.find(baseQuery)
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('requestedByUserId');

    const items = await query.lean();

    // best-effort filtering by fields not present in LeaveRequest: use populated role-specific IDs only
    const filtered = items.filter((r) => {
      const user = r.requestedByUserId || {};
      const computedName = user.name || user.fullName || '';
      const computedId = r.requestedByRole === 'staff'
        ? (r.staffId?.employeeId || employeeId || '')
        : (r.studentId?.admissionNumber || admissionNo || '');

      if (name && !computedName.toLowerCase().includes(String(name).toLowerCase())) return false;
      if (employeeId && r.requestedByRole === 'staff' && !(computedId && computedId === String(employeeId))) return false;
      if (admissionNo && r.requestedByRole === 'student' && !(computedId && computedId === String(admissionNo))) return false;
      if (pendingOnly && String(pendingOnly).toLowerCase() === 'true') {
        // already limited to pending in baseQuery
      }
      return true;
    });

    const out = filtered.map((r) => {
      const user = r.requestedByUserId || {};
      const totalDays = r.totalDays ?? computeTotalDays(r.fromDate, r.toDate);

      return {
        _id: r._id,
        requestedByRole: r.requestedByRole,
        name: user.name || user.fullName || '',
        photo: user.photo || user.profilePhoto || '',
        department: r.department || '',
        className: r.className || r.class || '',
        sectionName: r.sectionName || r.section || '',
        employeeIdOrAdmissionNo:
          r.requestedByRole === 'staff' ? (r.staffId?.employeeId || '') : (r.studentId?.admissionNumber || ''),
        role: r.requestedByRole,
        leaveType: r.leaveType,
        fromDate: r.fromDate,
        toDate: r.toDate,
        totalDays,
        reason: r.reason,
        attachmentFileName: r.attachmentFileName || '',
        appliedAt: r.createdAt,
        status: leaveStatusToUI(r.status),
      };
    });

    res.json({ items: out });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.getLeaveRequestById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ message: 'id is required' });

    const r = await LeaveRequest.findById(id)
      .populate('requestedByUserId')
      .lean();

    if (!r) return res.status(404).json({ message: 'Leave request not found' });

    const out = {
      ...r,
      totalDays: r.totalDays ?? computeTotalDays(r.fromDate, r.toDate),
      statusUI: leaveStatusToUI(r.status),
    };

    res.json(out);
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.postLeaveAction = async (req, res) => {
  try {
    const { requestId, action, remarks = '', moreInfoNote = '', fromDate, toDate } = req.body;
    if (!requestId || !action) return res.status(400).json({ message: 'requestId and action are required' });

    const actor = attachActorNames(req);
    if (!actor.adminId) return res.status(403).json({ message: 'Admin profile not found for this account' });

    const leave = await LeaveRequest.findById(requestId);
    if (!leave) return res.status(404).json({ message: 'Leave request not found' });

    // Audit history
    await LeaveHistory.create({
      leaveRequestId: leave._id,
      actorRole: 'admin',
      actorId: actor.adminId,
      actorName: actor.adminName,
      actionTaken: action,
      remarks,
      fromDate: fromDate ? new Date(fromDate) : null,
      toDate: toDate ? new Date(toDate) : null,
    });

    // Approvals explicit log
    await LeaveApprovals.create({
      leaveRequestId: leave._id,
      adminId: actor.adminId,
      adminName: actor.adminName,
      actionTaken: action,
      remarks,
      moreInfoNote,
      decidedAt: new Date(),
      statusAfterAction: '',
    });

    // Workflow transitions
    let nextStatus = leave.status;

    if (action === 'verify') {
      leave.teacherDecision = {
        status: 'approved',
        decidedByStaffId: leave.staffId,
        decidedAt: new Date(),
        note: remarks,
      };
      nextStatus = leave.status === 'pending_teacher' ? 'teacher_approved_pending_principal' : leave.status;
    } else if (action === 'approve') {
      nextStatus = 'approved';
      leave.approvedBy = actor.adminId;
      leave.approvedAt = new Date();
      leave.adminRemarks = remarks || '';
    } else if (action === 'reject') {
      nextStatus = 'rejected';
      leave.rejectionReason = remarks || '';
      leave.adminRemarks = remarks || '';
    } else if (action === 'request_more_information') {
      nextStatus = leave.status;
      leave.adminRemarks = moreInfoNote || remarks || '';
    } else if (action === 'modify_dates') {
      if (fromDate) leave.fromDate = new Date(fromDate);
      if (toDate) leave.toDate = new Date(toDate);
      leave.numberOfDays = computeTotalDays(leave.fromDate, leave.toDate);
      nextStatus = leave.status;
    } else if (action === 'cancel_approval') {
      nextStatus = 'pending_teacher';
    } else if (action === 'reopen_closed') {
      nextStatus = 'pending_teacher';
    } else {
      return res.status(400).json({ message: 'Unknown action' });
    }

    leave.status = nextStatus;

    if (action === 'modify_dates') {
      leave.numberOfDays = computeTotalDays(leave.fromDate, leave.toDate);
    }

    await leave.save();

    // Create/update leave records
    if (leave.requestedByRole === 'staff') {
      const staff = await Staff.findById(leave.staffId).lean();
      const staffId = leave.staffId;
      const rec = await StaffLeaveRecords.findOneAndUpdate(
        { staffId },
        {
          $setOnInsert: {
            staffId,
            employeeId: staff?.employeeId || '',
            name: staff?.fullName || '',
            department: staff?.department || '',
            designation: staff?.designation || '',
          },
        },
        { upsert: true, new: true }
      );

      const days = computeTotalDays(leave.fromDate, leave.toDate);

      if (nextStatus === 'approved') {
        rec.leavesUsed = (rec.leavesUsed || 0) + days;
        rec.leavesRemaining = Math.max(0, (rec.totalLeaveEntitlement || 0) - rec.leavesUsed);
      }

      rec.lastSyncedAt = new Date();
      await rec.save();
    }

    // === ENHANCED NOTIFICATIONS FOR STAFF ===
    const submitterId = leave.requestedByUserId;
    const staff = await Staff.findById(leave.staffId).lean();
    const actorUser = await User.findById(actor.adminId).select('name');

    if (nextStatus === 'approved') {
      try {
        await Notification.create({
          userId: submitterId,
          senderId: actor.adminId,
          type: 'leave_approved',
          entityRef: { type: 'LeaveRequest', id: leave._id },
          message: `✅ Your leave has been Approved.\n\nApproved By: ${actorUser?.name || 'Admin'}\nApproved Date: ${new Date().toLocaleDateString()}\nAdmin Remarks: ${remarks || 'N/A'}\nLeave Status: ${nextStatus}\n\nLeave Type: ${leave.leaveType}\nDates: ${leave.fromDate?.toLocaleDateString()} to ${leave.toDate?.toLocaleDateString()}\nTotal Days: ${leave.numberOfDays}`,
          status: 'unread',
          priority: 'High',
          link: `/staff-leave-requests.html`,
          metadata: {
            approvedBy: actorUser?.name || 'Admin',
            approvedAt: new Date(),
            adminRemarks: remarks || '',
            status: 'approved',
            leaveType: leave.leaveType,
            numberOfDays: leave.numberOfDays,
          },
        });
      } catch (notifErr) {
        console.warn('[postLeaveAction] Approval notification error:', notifErr.message);
      }
    } else if (nextStatus === 'rejected') {
      try {
        await Notification.create({
          userId: submitterId,
          senderId: actor.adminId,
          type: 'leave_rejected',
          entityRef: { type: 'LeaveRequest', id: leave._id },
          message: `❌ Leave Request Rejected.\n\nRejection Reason: ${remarks || 'No specific reason provided'}\nReviewed By: ${actorUser?.name || 'Admin'}\nReview Date: ${new Date().toLocaleDateString()}\n\nLeave Type: ${leave.leaveType}\nDates: ${leave.fromDate?.toLocaleDateString()} to ${leave.toDate?.toLocaleDateString()}`,
          status: 'unread',
          priority: 'High',
          link: `/staff-leave-requests.html`,
          metadata: {
            rejectedBy: actorUser?.name || 'Admin',
            rejectedAt: new Date(),
            rejectionReason: remarks || '',
            status: 'rejected',
          },
        });
      } catch (notifErr) {
        console.warn('[postLeaveAction] Rejection notification error:', notifErr.message);
      }
    }

    res.json({ message: 'Leave action saved', requestId: leave._id, status: leave.status });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

/**
 * GET /admin/leave/dashboard-stats
 * Returns dashboard widget data for admin
 */
exports.getLeaveDashboardStats = async (req, res) => {
  try {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

    const [
      staffOnLeave,
      pendingRequests,
      approvedToday,
      rejectedToday,
      totalLeaves,
    ] = await Promise.all([
      // Staff currently on approved leave (overlapping today)
      LeaveRequest.countDocuments({
        requestedByRole: 'staff',
        status: 'approved',
        fromDate: { $lte: todayEnd },
        toDate: { $gte: todayStart },
      }),
      // Pending leave requests
      LeaveRequest.countDocuments({
        $or: [
          { status: 'pending' },
          { status: 'pending_teacher' },
        ],
      }),
      // Approved today
      LeaveRequest.countDocuments({
        status: 'approved',
        approvedAt: { $gte: todayStart, $lt: todayEnd },
      }),
      // Rejected today
      LeaveRequest.countDocuments({
        status: 'rejected',
        createdAt: { $gte: todayStart, $lt: todayEnd },
      }),
      // Total leave requests
      LeaveRequest.countDocuments(),
    ]);

    res.json({
      staffOnLeave,
      pendingRequests,
      approvedToday,
      rejectedToday,
      totalLeaves,
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

/**
 * GET /admin/leave/staff-on-leave
 * Returns list of staff currently on approved leave
 */
exports.getStaffOnLeave = async (req, res) => {
  try {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

    const { search, department, leaveType } = req.query;
    const match = {
      requestedByRole: 'staff',
      status: 'approved',
      fromDate: { $lte: todayEnd },
      toDate: { $gte: todayStart },
    };

    if (leaveType) match.leaveType = leaveType;

    let leaves = await LeaveRequest.find(match)
      .populate('staffId')
      .populate('requestedByUserId', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    // Filter by search/department
    if (search || department) {
      const searchLower = (search || '').toLowerCase();
      leaves = leaves.filter(l => {
        const staff = l.staffId || {};
        const name = staff.fullName || '';
        const empId = staff.employeeId || '';
        const dept = staff.department || '';
        if (department && dept !== department) return false;
        if (search && !name.toLowerCase().includes(searchLower) && !empId.toLowerCase().includes(searchLower)) return false;
        return true;
      });
    }

    // Get leave balance for each staff
    const enhanced = await Promise.all(leaves.map(async (l) => {
      const staff = l.staffId || {};
      const leaveRec = await StaffLeaveRecords.findOne({ staffId: staff._id }).lean();
      return {
        _id: l._id,
        staffId: staff._id,
        name: staff.fullName || '',
        employeeId: staff.employeeId || '',
        department: staff.department || '',
        designation: staff.designation || '',
        profilePhoto: staff.profilePhoto || '',
        leaveType: l.leaveType,
        reason: l.reason,
        fromDate: l.fromDate,
        toDate: l.toDate,
        numberOfDays: l.numberOfDays || 1,
        remainingLeaveBalance: leaveRec?.leavesRemaining ?? 0,
        status: l.status,
      };
    }));

    res.json({ items: enhanced, total: enhanced.length });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};