// Staff Controller - Teacher dashboard features
const Student = require('../models/Student');
const Attendance = require('../models/Attendance');
const Marks = require('../models/Marks');
const LeaveRequest = require('../models/LeaveRequest');
const Staff = require('../models/Staff');
const TeacherAssignment = require('../models/TeacherAssignment');
const ClassTeacher = require('../models/ClassTeacher');
const Timetable = require('../models/Timetable');
const StaffAttendance = require('../models/StaffAttendance');
const Notification = require('../models/Notification');
const Announcement = require('../models/Announcement');
const Exam = require('../models/Exam');
const Subject = require('../models/Subject');
const Class = require('../models/Class');
const Section = require('../models/Section');
const School = require('../models/School');
const User = require('../models/User');
const DocumentRequest = require('../models/DocumentRequest');
const bcrypt = require('bcryptjs');
const StudentAttendance = require('../models/StudentAttendance');
const AttendanceLog = require('../models/AttendanceLog');

async function currentStaff(userId) {
  return Staff.findOne({ userId });
}

async function assignmentsFor(staffId) {
  return TeacherAssignment.find({ staffId }).populate('classId', 'name').populate('sectionId', 'name').populate('subjectId', 'name');
}

async function canTeach(staffId, classId, sectionId, subjectId) {
  return TeacherAssignment.exists({ staffId, classId, sectionId, ...(subjectId ? { subjectId } : {}) });
}

async function isClassTeacher(staffId, classId, sectionId) {
  return ClassTeacher.exists({ staffId, classId, sectionId });
}

exports.getMyProfile = async (req, res) => {
  try {
    const staff = await Staff.findOne({ userId: req.user.userId }).populate('userId', 'name email username lastLogin');
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });
    
    const assignments = await assignmentsFor(staff._id);
    const classTeacherRows = await ClassTeacher.find({ staffId: staff._id }).populate('classId', 'name').populate('sectionId', 'name');
    
    res.json({
      ...staff.toObject(),
      assignedClasses: assignments.map(a => ({
        class: a.classId?.name || '',
        section: a.sectionId?.name || '',
        subject: a.subjectId?.name || '',
        isClassTeacher: classTeacherRows.some(ct => 
          String(ct.classId?._id) === String(a.classId?._id) && 
          String(ct.sectionId?._id) === String(a.sectionId?._id)
        )
      })),
      assignedSubjects: [...new Set(assignments.map(a => a.subjectId?.name).filter(Boolean))],
      classTeacherOf: classTeacherRows.map(ct => ({
        class: ct.classId?.name || '',
        section: ct.sectionId?.name || ''
      }))
    });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getDashboard = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });
    
    const assignments = await assignmentsFor(staff._id);
    const classTeacherRows = await ClassTeacher.find({ staffId: staff._id });
    
    const uniqueClasses = [...new Set(assignments.map(a => `${a.classId?._id}:${a.sectionId?._id}`))];
    const classNames = [...new Set(assignments.map(a => a.classId?.name).filter(Boolean))];
    
    const totalStudents = await Student.countDocuments({ $or: classNames.map(c => ({ class: c })) });
    
    const today = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date().getDay()];
    const todayTimetable = await Timetable.find({ 'periods.assignedTeacherId': staff._id, dayOfWeek: today }).lean();
    const todayLectures = todayTimetable.reduce((sum, row) => 
      sum + row.periods.filter(p => String(p.assignedTeacherId) === String(staff._id)).length, 0
    );
    
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const biometric = await StaffAttendance.find({ staffId: staff._id, date: { $gte: monthStart } });
    const present = biometric.filter(a => ['Present', 'Late', 'Half Day'].includes(a.status)).length;
    
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const todayAttendance = await StaffAttendance.findOne({ staffId: staff._id, date: { $gte: todayStart } });
    
    const pendingLeaves = await LeaveRequest.countDocuments({ staffId: staff._id, status: { $in: ['pending', 'pending_teacher', 'submitted'] } });
    
    const todayDayStr = today;
    const todayClasses = await Timetable.find({ 'periods.assignedTeacherId': staff._id, dayOfWeek: todayDayStr }).populate('classId', 'name').populate('sectionId', 'name').lean();
    
    let pendingAttendance = 0;
    for (const row of todayClasses) {
      const existingAttendance = await Attendance.findOne({ classId: row.classId?._id, sectionId: row.sectionId?._id, date: { $gte: todayStart } });
      if (!existingAttendance) pendingAttendance++;
    }
    
    const documentsPending = await DocumentRequest.countDocuments({ staffId: staff._id, status: { $in: ['pending', 'submitted'] } });
    const notificationUnreadCount = await Notification.countDocuments({ userId: req.user.userId, status: 'unread' });
    const school = await School.getActive();
    
    res.json({ 
      profile: { ...staff.toObject(), employeeId: staff.employeeId, profilePhoto: staff.profilePhoto, fullName: staff.fullName, designation: staff.designation, department: staff.department }, 
      assignments, 
      metrics: { totalClasses: uniqueClasses.length, totalStudents, todayLectures, attendancePercent: biometric.length ? Math.round(present * 100 / biometric.length) : 0, leaveBalance: staff.leaveBalance || 0, pendingLeaves, pendingAttendance, documentsPending, notificationUnreadCount }, 
      staffAttendance: todayAttendance || null, academicYear: school?.academicYear || '2024-2025', schoolName: school?.name || 'School ERP'
    });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getAssignments = async (req, res) => {
  try { 
    const staff = await currentStaff(req.user.userId); 
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' }); 
    
    const assignments = await assignmentsFor(staff._id);
    const classTeacherRows = await ClassTeacher.find({ staffId: staff._id });
    
    const enriched = await Promise.all(assignments.map(async (a) => {
      const studentCount = await Student.countDocuments({ class: a.classId?.name || '', ...(a.sectionId?.name ? { sectionId: a.sectionId.name } : {}) });
      const isCT = classTeacherRows.some(ct => String(ct.classId?._id) === String(a.classId?._id) && String(ct.sectionId?._id) === String(a.sectionId?._id));
      return { ...a.toObject(), studentCount, isClassTeacher: isCT };
    }));
    
    res.json(enriched); 
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getStudents = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });
    const assignments = await assignmentsFor(staff._id);
    const allowed = assignments.filter(a => (!req.query.classId || String(a.classId?._id) === String(req.query.classId)) && (!req.query.sectionId || String(a.sectionId?._id) === String(req.query.sectionId)));
    const scopes = allowed.map(a => ({ class: a.classId?.name, sectionId: a.sectionId?.name || '' })).filter(scope => scope.class);
    const filter = { $or: scopes.map(scope => ({ class: scope.class, ...(scope.sectionId ? { sectionId: scope.sectionId } : {}) })) };
    if (req.query.search) filter.rollNo = new RegExp(String(req.query.search), 'i');
    const students = await Student.find(filter).populate('userId', 'name email').select('userId class rollNo parentName admissionNumber sectionId profilePhoto');
    res.json(students);
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.markAttendance = async (req, res) => {
  try {
    const { classId, sectionId, subjectId = null, date, entries = [] } = req.body;
    const staff = await currentStaff(req.user.userId);
    const markedByStaffId = staff?._id || null;
    if (!staff || !classId || !sectionId || !date) return res.status(400).json({ message: 'classId, sectionId and date are required' });
    if (!Array.isArray(entries) || entries.length === 0) return res.status(400).json({ message: 'entries is required and cannot be empty' });
    if (!(await canTeach(staff._id, classId, sectionId, subjectId))) return res.status(403).json({ message: 'You are not assigned to this class and subject' });
    const classTeacher = await isClassTeacher(staff._id, classId, sectionId);
    const [classDoc, sectionDoc] = await Promise.all([Class.findById(classId), Section.findById(sectionId)]);
    const students = await Student.find({ class: classDoc?.name || '', ...(sectionDoc?.name ? { sectionId: sectionDoc.name } : {}) }).select('_id');
    const allowedIds = new Set(students.map(s => String(s._id)));
    if (entries.some(e => !allowedIds.has(String(e.studentId)) || !['Present', 'Absent', 'Late', 'Leave'].includes(e.status))) return res.status(400).json({ message: 'Attendance entries contain an invalid student or status' });

    const dayStart = new Date(new Date(date).setHours(0, 0, 0, 0));
    const dayEnd = new Date(new Date(date).setHours(23, 59, 59, 999));
    const existing = await Attendance.findOne({ classId, sectionId, subjectId: subjectId || null, date: { $gte: dayStart, $lte: dayEnd } });

    if (existing) {
      existing.entries = entries;
      existing.markedByStaffId = markedByStaffId;
      existing.verificationStatus = classTeacher ? 'approved' : 'pending_class_teacher';
      existing.date = dayStart;
      await existing.save();
      return res.json({ message: 'Attendance updated successfully', attendance: existing });
    }

    const attendance = new Attendance({ classId, sectionId, subjectId: subjectId || null, date: dayStart, markedByStaffId, entries, verificationStatus: classTeacher ? 'approved' : 'pending_class_teacher' });
    await attendance.save();
    res.json({ message: 'Attendance marked successfully', attendance });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getAttendanceForReview = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId); if (!staff) return res.status(404).json({ message: 'Staff profile not found' });
    const classTeacherRows = await ClassTeacher.find({ staffId: staff._id });
    const clauses = classTeacherRows.map(x => ({ classId: x.classId, sectionId: x.sectionId, verificationStatus: 'pending_class_teacher' }));
    res.json(clauses.length ? await Attendance.find({ $or: clauses }).populate('classId sectionId subjectId markedByStaffId') : []);
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.reviewAttendance = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId); const { action, entries } = req.body;
    const record = await Attendance.findById(req.params.id); if (!staff || !record) return res.status(404).json({ message: 'Attendance record not found' });
    if (!(await isClassTeacher(staff._id, record.classId, record.sectionId))) return res.status(403).json({ message: 'Only the assigned class teacher can review attendance' });
    if (action === 'approve') { record.verificationStatus = 'approved'; record.verifiedByStaffId = staff._id; record.verifiedAt = new Date(); }
    else if (action === 'reject') record.verificationStatus = 'rejected';
    else if (action === 'edit' && Array.isArray(entries)) record.entries = entries;
    else return res.status(400).json({ message: 'Invalid review action' });
    await record.save(); res.json({ success: true, attendance: record });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.uploadMarks = async (req, res) => {
  try {
    const { examId, classId, sectionId, subjectId, entries } = req.body;
    const staff = await currentStaff(req.user.userId);
    if (!staff || !examId || !classId || !sectionId || !subjectId || !Array.isArray(entries) || !entries.length) return res.status(400).json({ message: 'Exam, class, section, subject, and mark entries are required' });
    if (!(await canTeach(staff._id, classId, sectionId, subjectId))) return res.status(403).json({ message: 'You are not assigned to this examination subject' });
    const exam = await Exam.findOne({ _id: examId, classId, sectionId, subjectId });
    if (!exam || entries.some(entry => !Number.isFinite(Number(entry.marks)) || Number(entry.marks) < 0 || Number(entry.marks) > exam.maxMarks)) return res.status(400).json({ message: 'Invalid exam or marks' });
    const marks = await Marks.findOneAndUpdate({ examId, classId, sectionId, subjectId, markedByStaffId: staff._id }, { $set: { entries } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    res.json({ message: 'Marks uploaded successfully', marks });
  } catch (error) { res.status(500).json({ message: 'Server error' }); }
};

exports.applyLeave = async (req, res) => {
  try {
    const {
      reason, leaveType, fromDate, toDate,
      emergencyContact, priority, remarks,
    } = req.body;

    const staff = await Staff.findOne({ userId: req.user?.userId });
    const staffId = staff?._id || null;
    if (!staffId) return res.status(403).json({ message: 'Staff profile not found for this account' });

    // === VALIDATION ===
    if (!reason || !reason.trim()) return res.status(400).json({ message: 'Reason is required' });
    if (!fromDate || !toDate) return res.status(400).json({ message: 'From date and To date are required' });

    const from = new Date(fromDate);
    const to = new Date(toDate);

    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return res.status(400).json({ message: 'Invalid dates' });

    // Past date check
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (from < today) return res.status(400).json({ message: 'From date cannot be in the past' });

    // From > To check
    if (from > to) return res.status(400).json({ message: 'From date cannot be greater than To date' });

    // Auto-calculate number of days
    const diffTime = Math.abs(to - from);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    const numberOfDays = Math.max(1, diffDays);

    // Half Day validation
    if (leaveType === 'Half Day' && numberOfDays > 1) {
      return res.status(400).json({ message: 'Half Day leave can only be for 1 day' });
    }

    // Duplicate check - same leave type and overlapping dates
    const existing = await LeaveRequest.findOne({
      staffId,
      status: { $in: ['pending', 'pending_teacher', 'approved'] },
      leaveType,
      $or: [
        { fromDate: { $lte: to }, toDate: { $gte: from } },
      ],
    });

    if (existing) {
      return res.status(400).json({ message: 'A leave request with overlapping dates already exists for this leave type' });
    }

    // Handle file upload if present
    let supportingDocument = '';
    let supportingDocumentName = '';
    if (req.file) {
      supportingDocument = '/uploads/' + req.file.filename;
      supportingDocumentName = req.file.originalname;
    }

    const leaveRequest = new LeaveRequest({
      requestedByRole: 'staff',
      staffId,
      requestedByUserId: req.user?.userId || null,
      reason: reason.trim(),
      leaveType: leaveType || 'Casual Leave',
      fromDate: from,
      toDate: to,
      numberOfDays,
      emergencyContact: emergencyContact || '',
      priority: priority || 'Medium',
      remarks: remarks || '',
      supportingDocument,
      supportingDocumentName,
      status: 'pending',
    });

    await leaveRequest.save();

    // === CREATE NOTIFICATION FOR ADMIN ===
    try {
      const adminUsers = await User.find({ role: 'admin' }).select('_id');
      const staffUser = await User.findById(req.user.userId).select('name email');

      const notifPromises = adminUsers.map(admin =>
        Notification.create({
          userId: admin._id,
          senderId: req.user.userId,
          type: 'new_staff_leave_request',
          entityRef: { type: 'LeaveRequest', id: leaveRequest._id },
          message: `🔔 New Staff Leave Request\n\nStaff: ${staff?.fullName || staffUser?.name || 'Staff'}\nEmployee ID: ${staff?.employeeId || ''}\nDepartment: ${staff?.department || ''}\nDesignation: ${staff?.designation || ''}\nLeave Type: ${leaveType || 'Casual Leave'}\nDates: ${from.toLocaleDateString()} to ${to.toLocaleDateString()}\nTotal Days: ${numberOfDays}\nReason: ${reason.trim()}\nSubmitted: ${new Date().toLocaleString()}\nPriority: ${priority || 'Medium'}\nStatus: Unread`,
          status: 'unread',
          priority: priority === 'Urgent' ? 'Urgent' : priority === 'High' ? 'High' : 'Medium',
          link: `/leave-management.html?view=${leaveRequest._id}`,
          metadata: {
            staffName: staff?.fullName || staffUser?.name || '',
            employeeId: staff?.employeeId || '',
            department: staff?.department || '',
            designation: staff?.designation || '',
            leaveType: leaveType || 'Casual Leave',
            fromDate: from,
            toDate: to,
            totalDays: numberOfDays,
            reason: reason.trim(),
            priority: priority || 'Medium',
          },
        })
      );

      await Promise.all(notifPromises);
      leaveRequest.isNotifiedToAdmin = true;
      await leaveRequest.save();
    } catch (notifErr) {
      console.warn('[applyLeave] Failed to create admin notifications:', notifErr.message);
      // Non-blocking - leave request still submitted successfully
    }

    // === CREATE NOTIFICATION FOR STAFF (confirmation) ===
    try {
      await Notification.create({
        userId: req.user.userId,
        senderId: req.user.userId,
        type: 'leave_submitted',
        entityRef: { type: 'LeaveRequest', id: leaveRequest._id },
        message: `✅ Leave request submitted successfully.\n\nType: ${leaveType || 'Casual Leave'}\nDates: ${from.toLocaleDateString()} to ${to.toLocaleDateString()}\nDays: ${numberOfDays}\nReason: ${reason.trim()}`,
        status: 'unread',
        priority: 'Medium',
        link: `/staff-leave-requests.html`,
        metadata: { status: 'submitted', leaveType, numberOfDays },
      });
    } catch (notifErr) {
      console.warn('[applyLeave] Failed to create staff notification:', notifErr.message);
    }

    // === UPDATE STAFF LEAVE RECORDS ===
    try {
      const leaveRec = await StaffLeaveRecords.findOne({ staffId });
      if (leaveRec) {
        leaveRec.leavesUsed = (leaveRec.leavesUsed || 0);
        leaveRec.lastSyncedAt = new Date();
        await leaveRec.save();
      }
    } catch (recErr) {
      console.warn('[applyLeave] Failed to update leave records:', recErr.message);
    }

    res.json({ message: 'Leave request submitted successfully', leaveRequest });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getLeaveRequests = async (req, res) => {
  try {
    const staff = await Staff.findOne({ userId: req.user?.userId }).select('_id');
    const staffId = staff?._id;
    if (!staffId) return res.status(403).json({ message: 'Staff profile not found for this account' });

    const { year, status, search } = req.query;
    const filter = { staffId: staffId || null };

    if (year) {
      const y = parseInt(year);
      if (!isNaN(y)) {
        filter.createdAt = {
          $gte: new Date(y, 0, 1),
          $lte: new Date(y, 11, 31, 23, 59, 59, 999),
        };
      }
    }

    if (status) {
      filter.status = status;
    }

    if (search) {
      filter.$or = [
        { reason: new RegExp(search, 'i') },
        { leaveType: new RegExp(search, 'i') },
      ];
    }

    const leaveRequests = await LeaveRequest.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    // Enhance with approval info
    const enhanced = await Promise.all(leaveRequests.map(async (lr) => {
      let approvedByName = '';
      if (lr.approvedBy) {
        const approvedUser = await User.findById(lr.approvedBy).select('name');
        if (approvedUser) approvedByName = approvedUser.name;
      }
      return {
        ...lr,
        approvedByName,
      };
    }));

    res.json(enhanced);
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getLeaveStats = async (req, res) => {
  try {
    const staff = await Staff.findOne({ userId: req.user?.userId });
    const staffId = staff?._id;
    if (!staffId) return res.status(403).json({ message: 'Staff profile not found for this account' });

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const endOfYear = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);

    const [
      totalLeaves,
      approvedLeaves,
      rejectedLeaves,
      pendingRequests,
      leavesThisMonth,
      leavesThisYear,
      leaveRecords,
    ] = await Promise.all([
      LeaveRequest.countDocuments({ staffId }),
      LeaveRequest.countDocuments({ staffId, status: 'approved' }),
      LeaveRequest.countDocuments({ staffId, status: 'rejected' }),
      LeaveRequest.countDocuments({ staffId, status: { $in: ['pending', 'pending_teacher'] } }),
      LeaveRequest.countDocuments({ staffId, createdAt: { $gte: startOfMonth } }),
      LeaveRequest.countDocuments({ staffId, createdAt: { $gte: startOfYear, $lte: endOfYear } }),
      StaffLeaveRecords.findOne({ staffId }),
    ]);

    const leaveBalance = leaveRecords?.leavesRemaining ?? (staff?.leaveBalance || 0);
    const totalEntitlement = leaveRecords?.totalLeaveEntitlement || 0;

    res.json({
      totalLeaves,
      approvedLeaves,
      rejectedLeaves,
      pendingRequests,
      leavesThisMonth,
      leavesThisYear,
      leaveBalance,
      totalEntitlement,
      leavesUsed: leaveRecords?.leavesUsed || 0,
    });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getLeaveAnalytics = async (req, res) => {
  try {
    const staff = await Staff.findOne({ userId: req.user?.userId });
    const staffId = staff?._id;
    if (!staffId) return res.status(403).json({ message: 'Staff profile not found for this account' });

    const now = new Date();
    const currentYear = now.getFullYear();

    // Monthly breakdown for current year
    const monthlyAgg = await LeaveRequest.aggregate([
      {
        $match: {
          staffId: staffId,
          createdAt: {
            $gte: new Date(currentYear, 0, 1),
            $lte: new Date(currentYear, 11, 31, 23, 59, 59, 999),
          },
        },
      },
      {
        $group: {
          _id: { $month: '$createdAt' },
          total: { $sum: 1 },
          approved: { $sum: { $cond: [{ $eq: ['$status', 'approved'] }, 1, 0] } },
          rejected: { $sum: { $cond: [{ $eq: ['$status', 'rejected'] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $in: ['$status', ['pending', 'pending_teacher']] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    // Yearly statistics
    const yearlyAgg = await LeaveRequest.aggregate([
      {
        $match: { staffId: staffId },
      },
      {
        $group: {
          _id: { $year: '$createdAt' },
          total: { $sum: 1 },
          approved: { $sum: { $cond: [{ $eq: ['$status', 'approved'] }, 1, 0] } },
          rejected: { $sum: { $cond: [{ $eq: ['$status', 'rejected'] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $in: ['$status', ['pending', 'pending_teacher']] }, 1, 0] } },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 5 },
    ]);

    // Leave type breakdown
    const typeAgg = await LeaveRequest.aggregate([
      {
        $match: { staffId: staffId },
      },
      {
        $group: {
          _id: '$leaveType',
          count: { $sum: 1 },
          approved: { $sum: { $cond: [{ $eq: ['$status', 'approved'] }, 1, 0] } },
        },
      },
      { $sort: { count: -1 } },
    ]);

    // Monthly chart data (all 12 months)
    const monthlyChart = Array.from({ length: 12 }, (_, i) => {
      const month = i + 1;
      const found = monthlyAgg.find(m => m._id === month);
      return {
        month,
        total: found?.total || 0,
        approved: found?.approved || 0,
        rejected: found?.rejected || 0,
        pending: found?.pending || 0,
      };
    });

    res.json({
      monthlyChart,
      yearlyStats: yearlyAgg,
      leaveTypeBreakdown: typeAgg,
    });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.cancelLeave = async (req, res) => {
  try {
    const staff = await Staff.findOne({ userId: req.user?.userId });
    const staffId = staff?._id;
    if (!staffId) return res.status(403).json({ message: 'Staff profile not found for this account' });

    const { id } = req.params;
    const leave = await LeaveRequest.findOne({ _id: id, staffId });

    if (!leave) return res.status(404).json({ message: 'Leave request not found' });

    // Cannot cancel approved/rejected leaves
    if (leave.status === 'approved') {
      return res.status(400).json({ message: 'Cannot cancel an approved leave request' });
    }
    if (leave.status === 'rejected') {
      return res.status(400).json({ message: 'Cannot cancel a rejected leave request' });
    }

    leave.status = 'cancelled';
    await leave.save();

    // Notify admin about cancellation
    try {
      const adminUsers = await User.find({ role: 'admin' }).select('_id');
      const notifPromises = adminUsers.map(admin =>
        Notification.create({
          userId: admin._id,
          senderId: req.user.userId,
          type: 'leave_cancelled',
          entityRef: { type: 'LeaveRequest', id: leave._id },
          message: `❌ Leave request cancelled by staff.\n\nType: ${leave.leaveType}\nDates: ${leave.fromDate?.toLocaleDateString()} to ${leave.toDate?.toLocaleDateString()}`,
          status: 'unread',
          link: `/leave-management.html`,
          metadata: { leaveType: leave.leaveType, cancelled: true },
        })
      );
      await Promise.all(notifPromises);
    } catch (notifErr) {
      console.warn('[cancelLeave] Notification error:', notifErr.message);
    }

    res.json({ message: 'Leave request cancelled successfully', leave });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getStudentLeaves = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId); if (!staff) return res.status(404).json({ message: 'Staff profile not found' });
    const leaves = await LeaveRequest.find({ requestedByRole: 'student', teacherStaffId: staff._id, status: { $in: ['pending_teacher', 'teacher_approved_pending_principal', 'teacher_rejected'] } }).populate({ path: 'studentId', populate: { path: 'userId', select: 'name email' } });
    res.json(leaves);
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.reviewStudentLeave = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId); const { action, note = '' } = req.body;
    const leave = await LeaveRequest.findOne({ _id: req.params.id, requestedByRole: 'student', teacherStaffId: staff?._id });
    if (!leave) return res.status(404).json({ message: 'Student leave request not found' });
    if (!['approve', 'reject', 'correction'].includes(action)) return res.status(400).json({ message: 'Invalid decision' });
    leave.teacherDecision = { status: action === 'approve' ? 'approved' : 'rejected', decidedByStaffId: staff._id, decidedAt: new Date(), note };
    leave.status = action === 'approve' ? 'teacher_approved_pending_principal' : 'teacher_rejected';
    await leave.save();
    await Notification.create({ userId: leave.requestedByUserId, type: action === 'approve' ? 'leave_approved' : 'leave_rejected', entityRef: { type: 'LeaveRequest', id: leave._id }, message: `Your leave request was ${action === 'approve' ? 'approved by the class teacher and sent to administration' : action === 'correction' ? 'returned for correction' : 'rejected by the class teacher'}.` });
    res.json({ success: true, leave });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getStaffAttendance = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId); if (!staff) return res.status(404).json({ message: 'Staff profile not found' });
    const from = req.query.from ? new Date(req.query.from) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const records = await StaffAttendance.find({ staffId: staff._id, date: { $gte: from } }).sort({ date: -1 });
    res.json(records);
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getTimetable = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId); if (!staff) return res.status(404).json({ message: 'Staff profile not found' });
    const rows = await Timetable.find({ 'periods.assignedTeacherId': staff._id }).populate('classId', 'name').populate('sectionId', 'name').populate('periods.subjectId', 'name').lean();
    res.json(rows.map(row => ({ ...row, periods: row.periods.filter(period => String(period.assignedTeacherId) === String(staff._id)) })));
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getSubjects = async (req, res) => {
  try { 
    const staff = await currentStaff(req.user.userId); 
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' }); 
    const assignments = await assignmentsFor(staff._id);
    const classTeacherRows = await ClassTeacher.find({ staffId: staff._id });
    const enriched = await Promise.all(assignments.map(async (a) => {
      const studentCount = await Student.countDocuments({ class: a.classId?.name || '', ...(a.sectionId?.name ? { sectionId: a.sectionId.name } : {}) });
      const weeklyLectures = await Timetable.countDocuments({ 'periods.assignedTeacherId': staff._id, 'periods.subjectId': a.subjectId?._id });
      const isCT = classTeacherRows.some(ct => String(ct.classId?._id) === String(a.classId?._id) && String(ct.sectionId?._id) === String(a.sectionId?._id));
      return { ...a.toObject(), studentCount, weeklyLectures, isClassTeacher: isCT };
    }));
    res.json(enriched); 
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getExams = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId); if (!staff) return res.status(404).json({ message: 'Staff profile not found' });
    const assignments = await TeacherAssignment.find({ staffId: staff._id });
    const clauses = assignments.map(a => ({ classId: a.classId, sectionId: a.sectionId, subjectId: a.subjectId }));
    res.json(clauses.length ? await Exam.find({ $or: clauses }).populate('classId sectionId subjectId').sort({ examDate: 1 }) : []);
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getNotifications = async (req, res) => {
  try {
    const own = await Notification.find({ userId: req.user.userId }).sort({ createdAt: -1 }).limit(50);
    const announcements = await Announcement.find({ audienceRole: { $in: ['staff', 'all'] } }).sort({ createdAt: -1 }).limit(50);
    const unreadCount = await Notification.countDocuments({ userId: req.user.userId, status: 'unread' });
    res.json({ notifications: own, announcements, unreadCount });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.updateProfile = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });
    const allowedFields = ['fullName', 'firstName', 'middleName', 'lastName', 'mobileNumber', 'alternateMobileNumber', 'emergencyContactName', 'emergencyContactNumber', 'currentAddress', 'permanentAddress', 'city', 'state', 'country', 'pinCode', 'personalEmail', 'bloodGroup', 'gender', 'dateOfBirth', 'maritalStatus', 'qualificationLevel', 'degreeName', 'specialization', 'universityBoard', 'passingYear', 'percentageCgpa', 'totalExperience', 'previousOrganization', 'previousDesignation', 'skills', 'certifications', 'languagesKnown'];
    allowedFields.forEach(field => { if (req.body[field] !== undefined) staff[field] = req.body[field]; });
    await staff.save();
    res.json({ message: 'Profile updated successfully', staff });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) return res.status(400).json({ message: 'Current password and new password are required' });
    if (newPassword.length < 6) return res.status(400).json({ message: 'New password must be at least 6 characters' });
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: 'User not found' });
    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) return res.status(400).json({ message: 'Current password is incorrect' });
    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    await user.save();
    res.json({ message: 'Password changed successfully' });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.uploadProfilePhoto = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    const photoUrl = '/uploads/' + req.file.filename;
    staff.profilePhoto = photoUrl;
    await staff.save();
    res.json({ message: 'Profile photo updated successfully', profilePhoto: photoUrl });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getLoginHistory = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('lastLogin loginHistory');
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ lastLogin: user.lastLogin, loginHistory: user.loginHistory || [] });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.getSchoolInfo = async (req, res) => {
  try {
    const school = await School.getActive();
    if (!school) return res.status(404).json({ message: 'School info not found' });
    res.json(school);
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.markNotificationRead = async (req, res) => {
  try {
    const { id } = req.params;
    const notification = await Notification.findOneAndUpdate({ _id: id, userId: req.user.userId }, { status: 'read' }, { new: true });
    if (!notification) return res.status(404).json({ message: 'Notification not found' });
    res.json({ success: true, notification });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.markAllNotificationsRead = async (req, res) => {
  try {
    await Notification.updateMany({ userId: req.user.userId, status: 'unread' }, { status: 'read' });
    res.json({ success: true, message: 'All notifications marked as read' });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

// ═══════════════════════════════════════════════════════════════════════
//  STUDENT ATTENDANCE - Staff (Teacher) Module
// ═══════════════════════════════════════════════════════════════════════

/**
 * GET /staff/student-attendance
 * Fetch existing attendance records for a class/section/subject/date
 * Only returns records for classes the teacher is assigned to
 */
exports.getStudentAttendanceRecords = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });
    const { classId, sectionId, subjectId, date, limit = 200, offset = 0 } = req.query;
    if (!classId) return res.status(400).json({ message: 'classId is required' });
    const filter = { classId };
    if (sectionId) filter.sectionId = sectionId;
    if (subjectId) filter.subjectId = subjectId;
    if (date) {
      const dayStart = new Date(new Date(date).setHours(0, 0, 0, 0));
      const dayEnd = new Date(new Date(date).setHours(23, 59, 59, 999));
      filter.date = { $gte: dayStart, $lte: dayEnd };
    }
    const records = await StudentAttendance.find(filter)
      .sort({ date: -1 }).skip(Math.max(0, Number(offset))).limit(Math.min(500, Number(limit)))
      .populate({ path: 'entries.studentId', model: 'Student', populate: { path: 'userId', select: 'name email' } })
      .populate('classId', 'name').populate('sectionId', 'name').populate('subjectId', 'name').populate('markedByStaffId', 'fullName');
    const legacyRecords = await Attendance.find(filter)
      .sort({ date: -1 }).skip(Math.max(0, Number(offset))).limit(Math.min(500, Number(limit)))
      .populate({ path: 'entries.studentId', model: 'Student', populate: { path: 'userId', select: 'name email' } })
      .populate('classId', 'name').populate('sectionId', 'name').populate('subjectId', 'name').populate('markedByStaffId', 'fullName');
    res.json({ studentAttendance: records, attendance: legacyRecords, total: records.length + legacyRecords.length });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

/**
 * POST /staff/student-attendance
 * Mark student attendance for an assigned class
 * Body: { classId, sectionId, subjectId, date, entries: [{studentId, status}] }
 */
exports.markStudentAttendance = async (req, res) => {
  try {
    const { classId, sectionId, subjectId = null, date, entries = [] } = req.body;
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });
    if (!classId || !sectionId || !date) return res.status(400).json({ message: 'classId, sectionId and date are required' });
    if (!Array.isArray(entries) || entries.length === 0) return res.status(400).json({ message: 'entries is required and cannot be empty' });
    if (!(await canTeach(staff._id, classId, sectionId, subjectId))) return res.status(403).json({ message: 'You are not assigned to this class/section/subject' });

    const validStatuses = ['Present', 'Absent', 'Late', 'Leave', 'Half Day'];
    for (const entry of entries) {
      if (!entry.studentId || !validStatuses.includes(entry.status)) return res.status(400).json({ message: 'Invalid entry: studentId and valid status required' });
    }

    const classDoc = await Class.findById(classId);
    const sectionDoc = await Section.findById(sectionId);
    const studentList = await Student.find({ class: classDoc?.name || '', ...(sectionDoc?.name ? { sectionId: sectionDoc.name } : {}) }).select('_id');
    const allowedIds = new Set(studentList.map(s => String(s._id)));
    for (const entry of entries) {
      if (!allowedIds.has(String(entry.studentId))) return res.status(400).json({ message: 'Student ' + entry.studentId + ' is not in this class/section' });
    }

    const dayStart = new Date(new Date(date).setHours(0, 0, 0, 0));
    const existingRecord = await StudentAttendance.findOne({ classId, sectionId, subjectId: subjectId || null, date: dayStart });
    if (existingRecord) return res.status(409).json({ message: 'Attendance already exists for this class/section/date/subject. Use update instead.', existingId: existingRecord._id });

    const attendanceEntries = entries.map(e => ({ studentId: e.studentId, status: e.status, attendanceTime: new Date(), markedByTeacherId: staff._id }));
    const studentAttendance = new StudentAttendance({ date: dayStart, classId, sectionId, subjectId: subjectId || null, markedByStaffId: staff._id, entries: attendanceEntries, audit: { createdBy: staff._id, createdAt: new Date(), method: 'staff_ui' } });
    await studentAttendance.save();

    const isCT = await isClassTeacher(staff._id, classId, sectionId);
    const legacyEntries = entries.map(e => ({ studentId: e.studentId, status: e.status === 'Half Day' ? 'Half Day' : e.status }));
    const existingLegacy = await Attendance.findOne({ classId, sectionId, subjectId: subjectId || null, date: dayStart });
    if (!existingLegacy) {
      await Attendance.create({ date: dayStart, classId, sectionId, subjectId: subjectId || null, markedByStaffId: staff._id, entries: legacyEntries, verificationStatus: isCT ? 'approved' : 'pending_class_teacher' });
    }

    await AttendanceLog.create({ type: 'staff_marked_student_attendance', actorUserId: req.user.userId, actorRole: 'staff', staffId: staff._id, classId, sectionId, subjectId: subjectId || null, punchTime: null, payload: { entriesCount: entries.length, date: dayStart }, audit: { studentAttendanceId: studentAttendance._id } });

    const populated = await StudentAttendance.findById(studentAttendance._id).populate({ path: 'entries.studentId', model: 'Student', populate: { path: 'userId', select: 'name email' } }).populate('classId', 'name').populate('sectionId', 'name').populate('subjectId', 'name').populate('markedByStaffId', 'fullName');
    res.json({ message: 'Attendance marked successfully', attendance: populated });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

/**
 * PUT /staff/student-attendance/:id
 * Update existing student attendance
 * Body: { entries: [{studentId, status}] }
 */
exports.updateStudentAttendance = async (req, res) => {
  try {
    const { id } = req.params;
    const { entries = [] } = req.body;
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });
    if (!Array.isArray(entries) || entries.length === 0) return res.status(400).json({ message: 'entries is required and cannot be empty' });
    const record = await StudentAttendance.findById(id);
    if (!record) return res.status(404).json({ message: 'Attendance record not found' });
    if (!(await canTeach(staff._id, record.classId, record.sectionId, record.subjectId))) return res.status(403).json({ message: 'You are not assigned to this class/section/subject' });
    const validStatuses = ['Present', 'Absent', 'Late', 'Leave', 'Half Day'];
    for (const entry of entries) {
      if (!entry.studentId || !validStatuses.includes(entry.status)) return res.status(400).json({ message: 'Invalid entry: studentId and valid status required' });
    }
    const oldEntries = [...record.entries];
    const updatedEntries = entries.map(e => ({ studentId: e.studentId, status: e.status, attendanceTime: new Date(), markedByTeacherId: staff._id }));
    record.entries = updatedEntries;
    record.markedByStaffId = staff._id;
    record.audit = record.audit || {};
    record.audit.lastEdited = { at: new Date(), by: staff._id, previousEntriesCount: oldEntries.length, newEntriesCount: updatedEntries.length };
    await record.save();
    await Attendance.findOneAndUpdate(
      { classId: record.classId, sectionId: record.sectionId, subjectId: record.subjectId || null, date: record.date },
      { $set: { entries: entries.map(e => ({ studentId: e.studentId, status: e.status })), markedByStaffId: staff._id } },
      { upsert: false }
    );
    await AttendanceLog.create({ type: 'staff_updated_student_attendance', actorUserId: req.user.userId, actorRole: 'staff', staffId: staff._id, classId: record.classId, sectionId: record.sectionId, subjectId: record.subjectId, punchTime: null, payload: { entriesCount: entries.length, previousCount: oldEntries.length }, audit: { studentAttendanceId: record._id } });
    const populated = await StudentAttendance.findById(record._id).populate({ path: 'entries.studentId', model: 'Student', populate: { path: 'userId', select: 'name email' } }).populate('classId', 'name').populate('sectionId', 'name').populate('subjectId', 'name').populate('markedByStaffId', 'fullName');
    res.json({ message: 'Attendance updated successfully', attendance: populated });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};