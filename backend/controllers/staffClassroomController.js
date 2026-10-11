// Staff Classroom Controller - Teacher-managed Teaching Classes + Attendance
//
// This module powers the Teacher Classroom Management module:
//   - My Classes (assigned + teaching)
//   - Create/Edit teaching classes
//   - Manage students (search ERP students, add/remove/move)
//   - Take/Edit attendance (shared StudentAttendance collection)
//   - Attendance history with search/filters/statistics
//   - Teacher-limited access (RBAC enforced in routes + controller)
//   - Admin monitoring endpoints (read + export)
//
// IMPORTANT BUSINESS RULES:
//   - Teachers CANNOT create students; they only link already-admitted
//     ERP students into their teaching class roster.
//   - Attendance only for students assigned to the teacher's own class.
//   - Attendance flows automatically to Student & Admin dashboards because
//     we reuse the same StudentAttendance collection.

const mongoose = require('mongoose');

const TeacherClass = require('../models/TeacherClass');
const StudentAttendance = require('../models/StudentAttendance');
const Attendance = require('../models/Attendance');
const AttendanceLog = require('../models/AttendanceLog');
const Student = require('../models/Student');
const Staff = require('../models/Staff');
const User = require('../models/User');
const Class = require('../models/Class');
const Section = require('../models/Section');
const Subject = require('../models/Subject');
const TeacherAssignment = require('../models/TeacherAssignment');
const ClassTeacher = require('../models/ClassTeacher');
const Marks = require('../models/Marks');
const LeaveRequest = require('../models/LeaveRequest');
const Exam = require('../models/Exam');
const AdmissionApplication = require('../models/AdmissionApplication');
const Notification = require('../models/Notification');
// ── Helpers ───────────────────────────────────────────────────────────────
const escaped = (v) => String(v || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toObjectId = (v) => {
  try {
    return new mongoose.Types.ObjectId(v);
  } catch {
    return null;
  }
};

const startOfDayLocal = (date) => {
  const d = date instanceof Date ? new Date(date) : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return d;
};

const endOfDayLocal = (date) => {
  const d = startOfDayLocal(date);
  if (!d) return null;
  return new Date(d.getTime() + 24 * 60 * 60 * 1000 - 1);
};

const ymd = (date) => {
  const d = date || new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const toDateFromYmd = (str) => {
  if (!str) return null;
  const parts = String(str).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d;
};

const currentStaff = (userId) => Staff.findOne({ userId });

const validStatuses = ['Present', 'Absent', 'Late', 'Leave', 'Half Day', 'Medical Leave', 'Approved Leave', 'Holiday'];

async function isTeacherOwn(staffId, teacherClassId) {
  return TeacherClass.exists({
    _id: teacherClassId,
    teacherId: staffId,
    status: 'Active',
    approvalStatus: 'APPROVED',
  });
}

async function populateTeacherClass(doc) {
  if (!doc) return doc;
  const obj = doc.toObject ? doc.toObject() : { ...doc };

  const studentIds = (obj.students || []).map((s) => s.studentId).filter(Boolean);
  const students = await Student.find({ _id: { $in: studentIds } })
    .populate('userId', 'name email')
    .select('class rollNo parentName sectionId section admissionNumber profilePhoto classId sectionObjectId rollNumber academicYear');
  const map = new Map(students.map((s) => [String(s._id), s]));
  obj.students = (obj.students || []).map((entry) => {
    const st = map.get(String(entry.studentId));
    return {
      studentId: entry.studentId,
      addedBy: entry.addedBy,
      addedAt: entry.addedAt,
      student: st
        ? {
            _id: st._id,
            name: st.userId?.name || '',
            email: st.userId?.email || '',
            class: st.class,
            section: st.section || st.sectionId || '',
            rollNo: st.rollNo,
            rollNumber: st.rollNumber || st.rollNo,
            admissionNumber: st.admissionNumber || '',
            profilePhoto: st.profilePhoto || '',
            parentName: st.parentName || '',
            classId: st.classId || null,
            sectionObjectId: st.sectionObjectId || null,
          }
        : null,
    };
  });

  // Teacher name
  if (!obj.teacherName && obj.teacherId) {
    const teacher = await Staff.findById(obj.teacherId).select('fullName firstName userId').populate('userId', 'name');
    obj.teacherName = teacher?.fullName || teacher?.userId?.name || '';
  }

  // Student count
  obj.totalStudents = obj.students.length;

  return obj;
}

async function enrichClassStats(staffId, docs) {
  const results = await Promise.all(
    docs.map(async (doc) => {
      const obj = await populateTeacherClass(doc);
      const today = startOfDayLocal(new Date());
      const monday = new Date(today);
      monday.setDate(today.getDate() - new Date().getDay());
      const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

      const totalStudents = obj.totalStudents;

      // Today's attendance
      const todayAtt = await StudentAttendance.findOne({
        teacherClassId: doc._id,
        date: { $gte: today, $lte: endOfDayLocal(new Date()) },
      });

      // Attendance % this month
      const monthRecords = await StudentAttendance.find({ teacherClassId: doc._id, date: { $gte: monthStart } });
      let presentCount = 0;
      let totalCount = 0;
      let dailySummary = {};
      for (const rec of monthRecords) {
        const dKey = ymd(rec.date);
        const numPresent = (rec.entries || []).filter((e) => ['Present', 'Late'].includes(e.status)).length;
        const numTotal = (rec.entries || []).length;
        presentCount += numPresent;
        totalCount += numTotal;
        dailySummary[dKey] = numTotal ? Math.round((numPresent / numTotal) * 100) : 0;
      }
      const attendancePct = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0;

      let todayPresent = 0;
      if (todayAtt && Array.isArray(todayAtt.entries)) {
        todayPresent = todayAtt.entries.filter((e) => ['Present', 'Late'].includes(e.status)).length;
      }

      // This week (Mon-Sun)
      const weekRecords = await StudentAttendance.find({
        teacherClassId: doc._id,
        date: { $gte: monday, $lte: endOfDayLocal(new Date()) },
      });
      let weekAttendancePct = 0;
      const weekTotalCount = weekRecords.reduce((s, r) => s + (r.entries || []).length, 0);
      const weekPresentCount = weekRecords.reduce(
        (s, r) => s + (r.entries || []).filter((e) => ['Present', 'Late'].includes(e.status)).length,
        0
      );
      if (weekTotalCount) weekAttendancePct = Math.round((weekPresentCount / weekTotalCount) * 100);

      return {
        ...obj,
        todayAttendanceMarked: Boolean(todayAtt),
        todayAttendance: todayAtt
          ? {
              date: todayAtt.date,
              present: todayPresent,
              total: (todayAtt.entries || []).length,
              statusCounts: todayAtt.entries.reduce((acc, e) => {
                acc[e.status] = (acc[e.status] || 0) + 1;
                return acc;
              }, {}),
            }
          : null,
        attendancePct,
        weekAttendancePct,
        totalMarkedDays: monthRecords.length,
        dailyAttendancePct: dailySummary,
      };
    })
  );
  return results;
}

// ── 1. My Classes ─────────────────────────────────────────────────────────
exports.getMyClasses = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    // 1. Admin-assigned classes (TeacherAssignment + ClassTeacher)
    const assignments = await TeacherAssignment.find({ staffId: staff._id })
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name')
      .lean();
    const classTeacherRows = await ClassTeacher.find({ staffId: staff._id })
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .lean();

    const assignedClasses = await Promise.all(
      assignments.map(async (a) => {
        // Count students that belong to the assigned class/section.
        // Prefer normalized ObjectId fields, then fall back to string matches
        // so legacy admitted students (class/sectionId strings) are counted.
        let studentCount = 0;
        if (a.classId) {
          studentCount = await Student.countDocuments({
            $or: [
              a.sectionId
                ? { classId: a.classId._id, sectionObjectId: a.sectionId._id }
                : null,
              a.sectionId
                ? { classId: a.classId._id, section: a.sectionId.name }
                : null,
              !a.sectionId ? { classId: a.classId._id } : null,
            ].filter(Boolean),
          });
          if (studentCount === 0) {
            // Legacy string-based students
            studentCount = await Student.countDocuments({
              class: a.classId.name,
              ...(a.sectionId?.name ? { sectionId: a.sectionId.name } : {}),
            });
          }
        }
        const isCT = classTeacherRows.some(
          (ct) =>
            String(ct.classId?._id) === String(a.classId?._id) &&
            String(ct.sectionId?._id) === String(a.sectionId?._id)
        );
        return {
          _id: a._id,
          type: 'assigned',
          classId: a.classId?._id || null,
          sectionId: a.sectionId?._id || null,
          subjectId: a.subjectId?._id || null,
          className: a.classId?.name || '',
          sectionName: a.sectionId?.name || '',
          subjectName: a.subjectId?.name || '',
          isClassTeacher: isCT,
          studentCount: studentCount || 0,
        };
      })
    );

    // 2. Teacher-managed teaching classes (TeacherClass)
    const teachingDocs = await TeacherClass.find({ teacherId: staff._id, status: { $ne: 'Archived' } }).sort({
      createdAt: -1,
    });
    const teachingClasses = await enrichClassStats(staff._id, teachingDocs);

    res.json({ assignedClasses, teachingClasses });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 2. Create Class ───────────────────────────────────────────────────────
exports.createClass = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

   const {
  academicYear,
  className,
  section,
  subject,
  roomNumber,
  period,
  remarks
} = req.body;

if (!className || !section || !subject) {
  return res.status(400).json({
    message: 'Class Name, Section and Subject are required'
  });
}

    // find-or-create master data for Class/Section/Subject
    let classDoc = await Class.findOne({ name: className });
    if (!classDoc) classDoc = await Class.create({ name: className, sortOrder: 999 });

    let sectionDoc = null;
    if (section) {
      sectionDoc = await Section.findOne({ classId: classDoc._id, name: section });
      if (!sectionDoc) sectionDoc = await Section.create({ classId: classDoc._id, name: section, sortOrder: 999 });
    }

    let subjectDoc = null;
    if (subject) {
      subjectDoc = await Subject.findOne({ name: subject });
      if (!subjectDoc) subjectDoc = await Subject.create({ name: subject });
    }

    const payload = {
      teacherId: staff._id,
      academicYear: academicYear || '',
      className: className.trim(),
      section: section.trim(),
      subject: subject.trim(),
      roomNumber: roomNumber || '',
      period: period || '',
      remarks: remarks || '',
      classId: classDoc._id,
      sectionId: sectionDoc?._id || null,
      subjectId: subjectDoc?._id || null,
      teacherName: staff.fullName || staff.firstName || '',
      students: [],
        status: 'Pending',
  approvalStatus: 'PENDING',
    };

    const teacherClass = new TeacherClass(payload);
    try {
      await teacherClass.save();
    } catch (err) {
      if (err.code === 11000) {
        return res.status(409).json({
          message: 'A teaching class with the same Academic Year, Class, Section and Subject already exists.',
        });
      }
      throw err;
    }

    await AttendanceLog.create({
      type: 'classroom_class_created',
      actorUserId: req.user.userId,
      actorRole: 'staff',
      staffId: staff._id,
      classId: classDoc._id,
      sectionId: sectionDoc?._id || null,
      payload: { teacherClassId: teacherClass._id, className, section, subject, academicYear },
      audit: { teacherClassId: teacherClass._id },
    });
    // ------------------------------------------------------------
// Notify all admins about the new class request
// ------------------------------------------------------------

try {
  const admins = await User.find({
    role: 'admin',
    status: 'Active',
    accountActive: true,
  }).select('_id');

  if (admins.length) {
    await Notification.insertMany(
      admins.map((admin) => ({
        userId: admin._id,
        senderId: req.user.userId,

        type: 'class_request_submitted',

        entityRef: {
          type: 'TeacherClass',
          id: teacherClass._id,
        },

        message:
          `New class request from ${
            staff.fullName ||
            staff.firstName ||
            'Staff'
          }: ${className.trim()} - ${section.trim()}${
            subject?.trim()
              ? ` (${subject.trim()})`
              : ''
          }.`,

        status: 'unread',
        priority: 'High',

        link: '/admin-class-requests.html',

        metadata: {
          teacherClassId: teacherClass._id,
          staffId: staff._id,
          classId: classDoc._id,
          sectionId: sectionDoc?._id || null,
          subjectId: subjectDoc?._id || null,

          className: className.trim(),
          section: section.trim(),
          subject: subject?.trim() || '',
          academicYear: academicYear || '',

          requestStatus: 'PENDING',
        },
      }))
    );
  }
} catch (notificationError) {
  // Notification failure should not make class creation fail.
  console.warn(
    'Class request notification error:',
    notificationError.message
  );
}

    const populated = await populateTeacherClass(teacherClass);
   res.status(201).json({
  message: 'Class request submitted successfully. Waiting for admin approval.',
  teacherClass: populated
});
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 3. Update/Edit Class ─────────────────────────────────────────────────
exports.updateClass = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { id } = req.params;
    const teacherClass = await TeacherClass.findById(id);
    if (!teacherClass) return res.status(404).json({ message: 'Teaching class not found' });
    if (String(teacherClass.teacherId) !== String(staff._id)) {
      return res.status(403).json({ message: 'You do not have access to this class' });
    }

    const { academicYear, className, section, subject, roomNumber, period, remarks } = req.body;

    let classDoc = teacherClass.classId;
    let sectionDoc = teacherClass.sectionId;
    let subjectDoc = teacherClass.subjectId;

    if (className && className !== teacherClass.className) {
      classDoc = await Class.findOne({ name: className });
      if (!classDoc) classDoc = await Class.create({ name: className, sortOrder: 999 });
    }
    if (section && section !== teacherClass.section) {
      sectionDoc = await Section.findOne({ classId: classDoc, name: section });
      if (!sectionDoc) sectionDoc = await Section.create({ classId: classDoc, name: section, sortOrder: 999 });
    }
    if (subject && subject !== teacherClass.subject) {
      subjectDoc = await Subject.findOne({ name: subject });
      if (!subjectDoc) subjectDoc = await Subject.create({ name: subject });
    }

    if (academicYear !== undefined) teacherClass.academicYear = academicYear;
    if (className) teacherClass.className = className.trim();
    if (section) teacherClass.section = section.trim();
    if (subject !== undefined) teacherClass.subject = subject.trim();
    if (roomNumber !== undefined) teacherClass.roomNumber = roomNumber;
    if (period !== undefined) teacherClass.period = period;
    if (remarks !== undefined) teacherClass.remarks = remarks;
    if (classDoc) teacherClass.classId = mongoose.Types.ObjectId.isValid(classDoc) ? classDoc : classDoc._id;
    if (sectionDoc) teacherClass.sectionId = mongoose.Types.ObjectId.isValid(sectionDoc) ? sectionDoc : sectionDoc._id;
    if (subjectDoc) teacherClass.subjectId = mongoose.Types.ObjectId.isValid(subjectDoc) ? subjectDoc : subjectDoc._id;

    await teacherClass.save();

    await AttendanceLog.create({
      type: 'classroom_class_updated',
      actorUserId: req.user.userId,
      actorRole: 'staff',
      staffId: staff._id,
      classId: teacherClass.classId,
      sectionId: teacherClass.sectionId || null,
      payload: { teacherClassId: teacherClass._id, body: req.body },
      audit: { teacherClassId: teacherClass._id },
    });

    const populated = await populateTeacherClass(teacherClass);
    res.json({ message: 'Teaching class updated successfully', teacherClass: populated });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 4. Delete Class (archive) ────────────────────────────────────────────
exports.deleteClass = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { id } = req.params;
    const teacherClass = await TeacherClass.findById(id);
    if (!teacherClass) return res.status(404).json({ message: 'Teaching class not found' });
    if (String(teacherClass.teacherId) !== String(staff._id)) {
      return res.status(403).json({ message: 'You do not have access to this class' });
    }

    teacherClass.status = 'Archived';
    await teacherClass.save();

    await AttendanceLog.create({
      type: 'classroom_class_deleted',
      actorUserId: req.user.userId,
      actorRole: 'staff',
      staffId: staff._id,
      payload: { teacherClassId: teacherClass._id, className: teacherClass.className, section: teacherClass.section },
      audit: { teacherClassId: teacherClass._id },
    });

    res.json({ message: 'Teaching class archived successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 5. Search ERP Students (admitted by Admin only) ──────────────────────
exports.searchStudents = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { q = '', admissionNumber = '', rollNo = '', email = '', name = '', classId, sectionId, className, section, academicYear, limit = 20 } = req.query;

    const filter = {};
    const andClauses = [];

    // ── Free-text search (roll/admission/name/email) -- these match
    // each other with OR, never with the class scope below. ──────────
    const textOrs = [];
    if (q) {
      const rx = new RegExp(escaped(q), 'i');
      textOrs.push({ rollNo: rx });
      textOrs.push({ admissionNumber: rx });
      textOrs.push({ rollNumber: rx });
    }
    if (admissionNumber) filter.admissionNumber = new RegExp(escaped(admissionNumber), 'i');
    if (rollNo) filter.rollNo = new RegExp(escaped(rollNo), 'i');
    if (academicYear) filter.academicYear = academicYear;

    if (email || name) {
      // Need to search User collection for email/name
      const uOrs = [];
      if (email) uOrs.push({ email: new RegExp(escaped(email), 'i') });
      if (name) uOrs.push({ name: new RegExp(escaped(name), 'i') });
      if (uOrs.length) {
        const users = await User.find({ role: 'student', $or: uOrs }).select('_id');
        const userIds = users.map((u) => u._id);
        // If a name/email filter was given but matched no User at all,
        // force zero results instead of silently ignoring the filter.
        textOrs.push({ userId: { $in: userIds } });
      }
      // Admissions without ERP login have no User document. Their name lives
      // on the admission application, linked to the Student profile by ID.
      if (name) {
        const nameRx = new RegExp(escaped(name.trim()), 'i');
        const nameParts = name.trim().split(/\s+/).filter(Boolean).map((part) => new RegExp(escaped(part), 'i'));
        const admissionNameOr = [
          { student_first_name: nameRx },
          { student_middle_name: nameRx },
          { student_last_name: nameRx },
        ];
        // Match multi-part names such as "Rohan Kumar" across first/last fields.
        if (nameParts.length > 1) {
          admissionNameOr.push({ $and: nameParts.map((rx) => ({ $or: [
            { student_first_name: rx }, { student_middle_name: rx }, { student_last_name: rx },
          ] })) });
        }
        const admissions = await AdmissionApplication.find({ $or: admissionNameOr }).select('studentId');
        textOrs.push({ _id: { $in: admissions.map((admission) => admission.studentId).filter(Boolean) } });
      }
    }
    if (textOrs.length) andClauses.push({ $or: textOrs });

    // ── Hard class/section scope -- an AND constraint, always applied
    // on top of the text search above. A teacher can only ever see
    // students who actually belong to the class they're adding to;
    // this is never OR'd away by a search box match from another class.
    //
    // TeacherClass stores className/section as plain strings (not the
    // normalized Class/Section ObjectId refs), and many Student records
    // likewise only have the plain `class`/`section` string fields
    // populated (their classId/sectionObjectId refs are often null).
    // So the primary match is by STRING, same as addStudents() below --
    // this is what actually works for real data. classId/sectionId
    // (ObjectId) are still accepted as a fallback for fully-normalized
    // records.
    if (className) {
      // Class/section are free text, so match tolerantly (same idea as
      // addStudents): ignore case/extra spaces and an optional leading
      // "class"/"std"/"grade" word -- "2", "Class 2", "class  2" all match.
      const coreClass = String(className).trim().toLowerCase().replace(/\s+/g, ' ').replace(/^(class|std|standard|grade)\.?\s+/, '');
      const classDoc = classId && toObjectId(classId)
        ? await Class.findById(classId).select('_id')
        : await Class.findOne({ name: new RegExp('^\\s*((class|std|standard|grade)\\.?\\s*)?' + escaped(coreClass).replace(/ /g, '\\s+') + '\\s*$', 'i') }).select('_id');
      const classMatches = [{ class: new RegExp('^\\s*((class|std|standard|grade)\\.?\\s*)?' + escaped(coreClass).replace(/ /g, '\\s+') + '\\s*$', 'i') }];
      if (classDoc) classMatches.push({ classId: classDoc._id });
      andClauses.push({ $or: classMatches });
      if (section) {
        const sectionRx = new RegExp('^\\s*' + escaped(String(section).trim()) + '\\s*$', 'i');
        const sectionDoc = classDoc ? await Section.findOne({ classId: classDoc._id, name: sectionRx }).select('_id') : null;
        const sectionMatches = [{ section: sectionRx }, { sectionId: sectionRx }];
        if (sectionDoc) sectionMatches.push({ sectionObjectId: sectionDoc._id });
        andClauses.push({ $or: sectionMatches });
      }
    } else if (classId) {
      const cid = toObjectId(classId);
      if (cid) {
        filter.classId = cid;
        if (sectionId) {
          const sid = toObjectId(sectionId);
          andClauses.push({
            $or: [
              ...(sid ? [{ sectionObjectId: sid }] : []),
              { section: sectionId },
            ],
          });
        }
      }
    }

    if (andClauses.length) filter.$and = andClauses;

    const students = await Student.find(filter)
      .populate('userId', 'name email')
      .select('class rollNo parentName sectionId section admissionNumber profilePhoto classId sectionObjectId rollNumber academicYear')
      .limit(Math.min(100, Number(limit) || 20))
      .lean();

    const admissionRecords = students.length
      ? await AdmissionApplication.find({ studentId: { $in: students.map((student) => student._id) } })
        .sort({ createdAt: -1 }).select('studentId student_first_name student_middle_name student_last_name').lean()
      : [];
    const admissionNames = new Map();
    for (const admission of admissionRecords) {
      const sid = String(admission.studentId);
      if (!admissionNames.has(sid)) admissionNames.set(sid, [admission.student_first_name, admission.student_middle_name, admission.student_last_name].filter(Boolean).join(' ').trim());
    }

    const mapped = students.map((s) => {
      const nm = s.userId?.name || admissionNames.get(String(s._id)) || '';
      const sec = s.section || s.sectionId || '';
      return {
        _id: s._id,
        studentName: nm,
        name: nm,
        email: s.userId?.email || '',
        class: s.class,
        section: sec,
        sectionName: sec,
        rollNo: s.rollNo,
        rollNumber: s.rollNumber || s.rollNo,
        admissionNumber: s.admissionNumber || '',
        profilePhoto: s.profilePhoto || '',
        parentName: s.parentName || '',
        classId: s.classId || null,
        sectionObjectId: s.sectionObjectId || null,
        academicYear: s.academicYear || '',
      };
    });

    res.json({ students: mapped, total: mapped.length });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 6. Add Students to a Teaching Class ─────────────────────────────────
exports.addStudents = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { id } = req.params;
    const { studentIds = [] } = req.body;

    if (!Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({ message: 'studentIds is required and cannot be empty' });
    }

    const teacherClass = await TeacherClass.findById(id);
    if (!teacherClass) return res.status(404).json({ message: 'Teaching class not found' });
    if (String(teacherClass.teacherId) !== String(staff._id)) {
      return res.status(403).json({ message: 'You do not have access to this class' });
    }

    // Validate all students exist AND actually belong to THIS class +
    // section. This is the real enforcement point -- even a direct API
    // call (bypassing the search UI) can never add a student from a
    // different class than the one the teacher is adding to.
    const studentClassDoc = teacherClass.classId
      ? await Class.findById(teacherClass.classId).select('_id')
      : await Class.findOne({ name: new RegExp('^\\s*((class|std|standard|grade)\\.?\\s*)?' + escaped(teacherClass.className.trim().toLowerCase().replace(/^(class|std|standard|grade)\\.?\\s+/, '')).replace(/ /g, '\\s+') + '\\s*$', 'i') }).select('_id');
    const studentSectionDoc = teacherClass.sectionId
      ? await Section.findById(teacherClass.sectionId).select('_id')
      : studentClassDoc ? await Section.findOne({ classId: studentClassDoc._id, name: new RegExp('^\\s*' + escaped(teacherClass.section) + '\\s*$', 'i') }).select('_id') : null;
    const students = await Student.find({ _id: { $in: studentIds.map(toObjectId).filter(Boolean) } })
      .select('_id class section sectionId classId sectionObjectId');

    if (students.length !== new Set(studentIds.map(String)).size) {
      return res.status(400).json({ message: 'One or more student IDs are invalid' });
    }

    // Class/section are free-text fields (no fixed dropdown), so the same
    // class can be stored differently in different places -- "Class 2",
    // "2", "class  2", etc. Normalize before comparing: lowercase, trim,
    // collapse whitespace, and drop a leading "class"/"std"/"grade" word.
    const normalizeClassLabel = (val) =>
      String(val || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .replace(/^(class|std|standard|grade)\.?\s+/, '');
    const normalizeSimple = (val) => String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');

    const expectedClass = normalizeClassLabel(teacherClass.className);
    const expectedSection = normalizeSimple(teacherClass.section);

    const mismatched = students.filter((s) => {
      const classMatches = normalizeClassLabel(s.class) === expectedClass || (studentClassDoc && String(s.classId) === String(studentClassDoc._id));
      const sectionMatches = normalizeSimple(s.section || s.sectionId) === expectedSection || (studentSectionDoc && String(s.sectionObjectId) === String(studentSectionDoc._id));
      return !(classMatches && sectionMatches);
    });
    if (mismatched.length) {
      return res.status(400).json({
        message: `${mismatched.length} selected student(s) do not belong to ${teacherClass.className} - ${teacherClass.section}. You can only add students from this class.`,
      });
    }

    // Verify they aren't already added
    const existing = new Set((teacherClass.students || []).map((s) => String(s.studentId)));
    let addedCount = 0;
    for (const sid of studentIds) {
      const oid = toObjectId(sid);
      if (!oid || existing.has(String(oid))) continue;
      teacherClass.students.push({ studentId: oid, addedBy: staff._id, addedAt: new Date() });
      existing.add(String(oid));
      addedCount++;
    }

    await teacherClass.save();

    await AttendanceLog.create({
      type: 'classroom_student_added',
      actorUserId: req.user.userId,
      actorRole: 'staff',
      staffId: staff._id,
      payload: { teacherClassId: teacherClass._id, studentIds: studentIds.slice(0, 20), count: addedCount },
      audit: { teacherClassId: teacherClass._id },
    });

    const populated = await populateTeacherClass(teacherClass);
    res.json({ message: `${addedCount} student(s) added successfully`, addedCount, teacherClass: populated });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 7. Remove Student from a Teaching Class ──────────────────────────────
exports.removeStudent = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { id, studentId } = req.params;
    const teacherClass = await TeacherClass.findById(id);
    if (!teacherClass) return res.status(404).json({ message: 'Teaching class not found' });
    if (String(teacherClass.teacherId) !== String(staff._id)) {
      return res.status(403).json({ message: 'You do not have access to this class' });
    }

    const before = teacherClass.students.length;
    teacherClass.students = (teacherClass.students || []).filter(
      (s) => String(s.studentId) !== String(studentId)
    );
    if (teacherClass.students.length === before) {
      return res.status(404).json({ message: 'Student not found in this class' });
    }

    await teacherClass.save();

    await AttendanceLog.create({
      type: 'classroom_student_removed',
      actorUserId: req.user.userId,
      actorRole: 'staff',
      staffId: staff._id,
      studentId: toObjectId(studentId) || undefined,
      payload: { teacherClassId: teacherClass._id, studentId },
      audit: { teacherClassId: teacherClass._id },
    });

    const populated = await populateTeacherClass(teacherClass);
    res.json({ message: 'Student removed from class', teacherClass: populated });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 8. Move Student to another Teaching Class (same teacher) ─────────────
exports.moveStudent = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { id, studentId } = req.params;
    const { targetClassId } = req.body;

    if (!targetClassId) return res.status(400).json({ message: 'targetClassId is required' });

    const sourceClass = await TeacherClass.findById(id);
    const targetClass = await TeacherClass.findById(targetClassId);
    if (!sourceClass || !targetClass) return res.status(404).json({ message: 'Teaching class not found' });
    if (String(sourceClass.teacherId) !== String(staff._id) || String(targetClass.teacherId) !== String(staff._id)) {
      return res.status(403).json({ message: 'You do not have access to these classes' });
    }

    const oid = toObjectId(studentId);
    const existsInSource = (sourceClass.students || []).some((s) => String(s.studentId) === String(oid));
    if (!oid || !existsInSource) {
      return res.status(404).json({ message: 'Student not found in source class' });
    }

    const inTarget = (targetClass.students || []).some((s) => String(s.studentId) === String(oid));
    if (!inTarget) {
      targetClass.students.push({ studentId: oid, addedBy: staff._id, addedAt: new Date() });
    }
    sourceClass.students = (sourceClass.students || []).filter((s) => String(s.studentId) !== String(oid));

    await Promise.all([sourceClass.save(), targetClass.save()]);

    await AttendanceLog.create({
      type: 'classroom_student_moved',
      actorUserId: req.user.userId,
      actorRole: 'staff',
      staffId: staff._id,
      studentId: oid,
      payload: { fromClassId: sourceClass._id, toClassId: targetClass._id, studentId },
      audit: { fromClassId: sourceClass._id, toClassId: targetClass._id },
    });

    const [sourcePopulated, targetPopulated] = await Promise.all([
      populateTeacherClass(sourceClass),
      populateTeacherClass(targetClass),
    ]);

    res.json({
      message: 'Student moved successfully',
      sourceClass: sourcePopulated,
      targetClass: targetPopulated,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 9. Get Class Details ─────────────────────────────────────────────────
exports.getClassDetail = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { id } = req.params;
    const teacherClass = await TeacherClass.findById(id);
    if (!teacherClass) return res.status(404).json({ message: 'Teaching class not found' });
    if (String(teacherClass.teacherId) !== String(staff._id) && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'You do not have access to this class' });
    }

    const stats = await enrichClassStats(staff._id, [teacherClass]);

    // Recent attendance for this class
    const recent = await StudentAttendance.find({ teacherClassId: teacherClass._id })
      .sort({ date: -1 })
      .limit(30)
      .populate({ path: 'entries.studentId', model: 'Student', populate: { path: 'userId', select: 'name' } })
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name')
      .populate('markedByStaffId', 'fullName')
      .lean();

    res.json({ teacherClass: stats[0], recentAttendance: recent });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 10. Get Students of a Teaching Class ────────────────────────────────
exports.getClassStudents = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { id } = req.params;
    const teacherClass = await TeacherClass.findById(id);
    if (!teacherClass) return res.status(404).json({ message: 'Teaching class not found' });
    if (String(teacherClass.teacherId) !== String(staff._id) && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'You do not have access to this class' });
    }

    const populated = await populateTeacherClass(teacherClass);

    // Flatten the roster for a consistent frontend contract:
    // [ { _id, studentId, name, email, rollNo, rollNumber, admissionNumber,
    //     profilePhoto, parentName, className, section } ]
    const students = (populated.students || []).map((entry) => {
      const st = entry.student || {};
      return {
        _id: st._id || entry.studentId,
        studentId: st._id || entry.studentId,
        studentName: st.name || '',
        name: st.name || '',
        email: st.email || '',
        rollNo: st.rollNo || '',
        rollNumber: st.rollNumber || st.rollNo || '',
        admissionNumber: st.admissionNumber || '',
        profilePhoto: st.profilePhoto || '',
        parentName: st.parentName || '',
        className: teacherClass.className || '',
        section: st.section || teacherClass.section || '',
        addedAt: entry.addedAt || null,
      };
    });
    res.json({ students, totalStudents: students.length });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 11. Get existing attendance for a date (or check if marked) ──────────
exports.getAttendanceForDate = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { id } = req.params;
    const { date } = req.query;
    const teacherClass = await TeacherClass.findById(id);
    if (!teacherClass) return res.status(404).json({ message: 'Teaching class not found' });
    if (String(teacherClass.teacherId) !== String(staff._id)) {
      return res.status(403).json({ message: 'You do not have access to this class' });
    }

    const dayStart = date ? startOfDayLocal(date) : startOfDayLocal(new Date());
    const dayEnd = endOfDayLocal(dayStart);

    const existing = await StudentAttendance.findOne({
      teacherClassId: teacherClass._id,
      date: { $gte: dayStart, $lte: dayEnd },
    })
      .populate({ path: 'entries.studentId', model: 'Student', populate: { path: 'userId', select: 'name email' } })
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name')
      .populate('markedByStaffId', 'fullName');

    // Students roster
    const populated = await populateTeacherClass(teacherClass);

    // Merge: roster students + existing entries (if marked)
    // `populateTeacherClass` returns roster entries as
    // { studentId: ObjectId, addedBy, addedAt, student: {...} } — so the
    // student identifier is `s.student._id` (fallback: `s.studentId`).
    const rosterMap = new Map((populated.students || []).map((s) => [String(s.student?._id || s.studentId), s]));
    const statusMap = new Map((existing?.entries || []).map((e) => [String(e.studentId?._id || e.studentId), e]));

    const students = (populated.students || []).map((s) => {
      const sid = String(s.student?._id || s.studentId);
      const entry = statusMap.get(sid);
      return {
        _id: sid,
        studentId: sid,
        name: s.student?.name || '',
        email: s.student?.email || '',
        rollNo: s.student?.rollNo || '',
        rollNumber: s.student?.rollNumber || s.student?.rollNo || '',
        admissionNumber: s.student?.admissionNumber || '',
        profilePhoto: s.student?.profilePhoto || '',
        status: entry?.status || '',
        attendanceTime: entry?.attendanceTime || null,
      };
    });

    res.json({
      teacherClass: {
        _id: teacherClass._id,
        className: teacherClass.className,
        section: teacherClass.section,
        subject: teacherClass.subject,
        academicYear: teacherClass.academicYear,
        roomNumber: teacherClass.roomNumber,
        period: teacherClass.period,
        teacherName: teacherClass.teacherName || staff.fullName,
        className: teacherClass.className,
      },
      date: dayStart,
      existingAttendance: existing || null,
      students,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 12. Save / Update Attendance ─────────────────────────────────────────
exports.saveAttendance = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { id } = req.params;
    const { date, entries = [], subjectOverride = null } = req.body;

    if (!date || !Array.isArray(entries) || entries.length === 0) {
      return res.status(400).json({ message: 'date and entries are required' });
    }

    const teacherClass = await TeacherClass.findById(id);
    if (!teacherClass) return res.status(404).json({ message: 'Teaching class not found' });
    if (String(teacherClass.teacherId) !== String(staff._id)) {
      return res.status(403).json({ message: 'You do not have access to this class' });
    }

    // Validate statuses
    for (const e of entries) {
      if (!e.studentId || !validStatuses.includes(e.status)) {
        return res.status(400).json({ message: 'Invalid entry: studentId and a valid status are required' });
      }
    }

    // Ensure all students are in the roster
    const rosterIds = new Set((teacherClass.students || []).map((s) => String(s.studentId)));
    for (const e of entries) {
      if (!rosterIds.has(String(e.studentId))) {
        return res.status(400).json({ message: `Student ${e.studentId} is not in this class roster` });
      }
    }

    const dayStart = startOfDayLocal(date);
    const dayEnd = endOfDayLocal(dayStart);

    const subjectId = subjectOverride
      ? toObjectId(subjectOverride)
      : teacherClass.subjectId || null;
    const subjectName = subjectOverride
      ? (req.body.subjectName || '')
      : teacherClass.subject || '';

    const snapshot = {
      teacherClassId: teacherClass._id,
      teacherId: staff._id,
      teacherName: teacherClass.teacherName || staff.fullName || '',
      className: teacherClass.className,
      sectionName: teacherClass.section,
      subjectName: subjectName || '',
      academicYear: teacherClass.academicYear || '',
      attendanceDate: ymd(dayStart),
    };

    let record = await StudentAttendance.findOne({
      teacherClassId: teacherClass._id,
      date: { $gte: dayStart, $lte: dayEnd },
    });

    const attendanceEntries = entries.map((e) => ({
      studentId: toObjectId(e.studentId),
      status: e.status,
      attendanceTime: new Date(),
      markedByTeacherId: staff._id,
    }));

    if (record) {
      // Update existing (no duplicate)
      record.entries = attendanceEntries;
      record.markedByStaffId = staff._id;
      record.teacherId = staff._id;
      record.teacherName = snapshot.teacherName;
      record.teacherClassId = teacherClass._id;
      record.classId = teacherClass.classId || record.classId;
      record.sectionId = teacherClass.sectionId || record.sectionId;
      record.subjectId = subjectId;
      record.className = snapshot.className;
      record.sectionName = snapshot.sectionName;
      record.subjectName = snapshot.subjectName;
      record.academicYear = snapshot.academicYear;
      record.attendanceDate = snapshot.attendanceDate;
      const counts = attendanceEntries.reduce((acc, e) => { acc[e.status] = (acc[e.status] || 0) + 1; return acc; }, {});
      record.attendanceStatus = Object.entries(counts).map(([k, v]) => `${k}:${v}`).join(', ');
      record.audit = record.audit || {};
      record.audit.lastUpdate = { at: new Date(), by: staff._id, count: entries.length };
      await record.save();

      // Sync legacy Attendance record (keeps admin legacy UI working)
      const currentClassId = record.classId || teacherClass.classId;
      const currentSectionId = record.sectionId || teacherClass.sectionId;
      const legacyFilter = { classId: currentClassId, sectionId: currentSectionId, subjectId: subjectId || null, date: dayStart };
      const legacy = await Attendance.findOne(legacyFilter);
      if (legacy) {
        legacy.entries = attendanceEntries.map((e) => ({ studentId: e.studentId, status: e.status }));
        legacy.markedByStaffId = staff._id;
        await legacy.save();
      } else {
        await Attendance.create({
          date: dayStart,
          classId: currentClassId,
          sectionId: currentSectionId,
          subjectId: subjectId || null,
          markedByStaffId: staff._id,
          entries: attendanceEntries.map((e) => ({ studentId: e.studentId, status: e.status })),
          verificationStatus: 'approved',
        });
      }

      await AttendanceLog.create({
        type: 'classroom_attendance_updated',
        actorUserId: req.user.userId,
        actorRole: 'staff',
        staffId: staff._id,
        classId: currentClassId,
        sectionId: currentSectionId,
        payload: { teacherClassId: teacherClass._id, date: ymd(dayStart), entriesCount: entries.length },
        audit: { teacherClassId: teacherClass._id, attendanceId: record._id },
      });
    } else {
      // Create new
      const counts = attendanceEntries.reduce((acc, e) => { acc[e.status] = (acc[e.status] || 0) + 1; return acc; }, {});
      try {
        record = await StudentAttendance.create({
          date: dayStart,
          classId: teacherClass.classId,
          sectionId: teacherClass.sectionId,
          subjectId,
          markedByStaffId: staff._id,
          entries: attendanceEntries,
          teacherClassId: teacherClass._id,
          teacherId: staff._id,
          teacherName: snapshot.teacherName,
          className: snapshot.className,
          sectionName: snapshot.sectionName,
          subjectName,
          academicYear: snapshot.academicYear,
          attendanceDate: snapshot.attendanceDate,
          attendanceStatus: Object.entries(counts).map(([k, v]) => `${k}:${v}`).join(', '),
          audit: { createdBy: staff._id, createdAt: new Date(), method: 'teacher_classroom' },
        });
      } catch (dupErr) {
        // The unique index (date+classId+sectionId+subjectId) may already have a
        // legacy record created before the TeacherClass module existed. In that
        // case link it to this teacherClass instead of failing with E11000.
        if (dupErr && dupErr.code !== 11000) throw dupErr;
        record = await StudentAttendance.findOne({
          classId: teacherClass.classId,
          sectionId: teacherClass.sectionId,
          subjectId: subjectId || null,
          date: dayStart,
        });
        if (record) {
          record.entries = attendanceEntries;
          record.markedByStaffId = staff._id;
          record.teacherId = staff._id;
          record.teacherName = snapshot.teacherName;
          record.teacherClassId = teacherClass._id;
          record.className = snapshot.className;
          record.sectionName = snapshot.sectionName;
          record.subjectName = snapshot.subjectName;
          record.academicYear = snapshot.academicYear;
          record.attendanceDate = snapshot.attendanceDate;
          record.attendanceStatus = Object.entries(counts).map(([k, v]) => `${k}:${v}`).join(', ');
          record.audit = record.audit || {};
          record.audit.lastUpdate = { at: new Date(), by: staff._id, count: entries.length, recoveryNote: 'linked_to_teacher_class' };
          await record.save();
        } else {
          throw dupErr;
        }
      }

      // Legacy sync
      const legacyFilter = { classId: teacherClass.classId, sectionId: teacherClass.sectionId, subjectId: subjectId || null, date: dayStart };
      const existingLegacy = await Attendance.findOne(legacyFilter);
      if (!existingLegacy) {
        await Attendance.create({
          date: dayStart,
          classId: teacherClass.classId,
          sectionId: teacherClass.sectionId,
          subjectId: subjectId || null,
          markedByStaffId: staff._id,
          entries: attendanceEntries.map((e) => ({ studentId: e.studentId, status: e.status })),
          verificationStatus: 'approved',
        });
      }

      await AttendanceLog.create({
        type: 'classroom_attendance_marked',
        actorUserId: req.user.userId,
        actorRole: 'staff',
        staffId: staff._id,
        classId: teacherClass.classId,
        sectionId: teacherClass.sectionId,
        payload: { teacherClassId: teacherClass._id, date: ymd(dayStart), entriesCount: entries.length },
        audit: { teacherClassId: teacherClass._id, attendanceId: record._id },
      });
    }

    const populated = await StudentAttendance.findById(record._id)
      .populate({ path: 'entries.studentId', model: 'Student', populate: { path: 'userId', select: 'name email' } })
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name')
      .populate('markedByStaffId', 'fullName');

    res.json({ message: 'Attendance saved successfully', attendance: populated });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 13. Attendance History (teacher scope) ───────────────────────────────
exports.getAttendanceHistory = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const {
      date,
      from,
      to,
      month,
      year,
      className,
      section,
      subject,
      student,
      teacher,
      teacherClassId,
      page = 1,
      limit = 20,
    } = req.query;

    // Scope: only the teacher's own TeacherClasses
    const myClassIds = await TeacherClass.find({ teacherId: staff._id }).select('_id');

    const filter = {
      $or: [
        { teacherClassId: { $in: myClassIds.map((c) => c._id) } },
        { teacherId: staff._id },
        { markedByStaffId: staff._id },
      ],
    };

    if (teacherClassId) {
      const tc = await TeacherClass.findById(teacherClassId);
      if (!tc || String(tc.teacherId) !== String(staff._id)) {
        return res.status(403).json({ message: 'You do not have access to this class' });
      }
      filter.$or = [{ teacherClassId: teacherClassId }];
    }

    if (date) {
      const dStart = startOfDayLocal(date);
      filter.date = { $gte: dStart, $lte: endOfDayLocal(dStart) };
    } else if (from || to) {
      const f = from ? startOfDayLocal(from) : new Date(0);
      const t = to ? endOfDayLocal(to) : new Date();
      filter.date = { $gte: f, $lte: t };
    } else if (month && year) {
      const m = Number(month);
      const y = Number(year);
      if (Number.isFinite(m) && Number.isFinite(y)) {
        filter.date = { $gte: new Date(y, m - 1, 1), $lte: new Date(y, m, 0, 23, 59, 59, 999) };
      }
    }

    if (className) filter.className = new RegExp(escaped(className), 'i');
    if (section) filter.sectionName = new RegExp(escaped(section), 'i');
    if (subject) filter.subjectName = new RegExp(escaped(subject), 'i');
    if (teacher) {
      filter.$or = [
        ...(filter.$or || []),
        { teacherName: new RegExp(escaped(teacher), 'i') },
      ];
    }

    // Student filter: find attendance where a particular student is in entries
    const studentFilter = student || (req.query.studentId ? req.query.studentId : null);
    if (studentFilter) {
      const sid = toObjectId(studentFilter) || null;
      const userMatch = sid
        ? { 'entries.studentId': sid }
        : null;
      if (userMatch) {
        // We'll post-filter after query to find matching entries
      }
    }

    const skip = (Math.max(Number(page), 1) - 1) * Math.min(100, Number(limit) || 20);

    let records = await StudentAttendance.find(filter)
      .sort({ date: -1, createdAt: -1 })
      .skip(skip)
      .limit(Math.min(100, Number(limit) || 20))
      .populate({ path: 'entries.studentId', model: 'Student', populate: { path: 'userId', select: 'name' } })
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name')
      .populate('markedByStaffId', 'fullName')
      .lean();

    // Post-filter by student name or studentId
    if (student || req.query.studentId) {
      const q = String(student || '').toLowerCase();
      records = records.filter((rec) => {
        return (rec.entries || []).some((e) => {
          if (req.query.studentId) {
            return String(e.studentId?._id) === String(req.query.studentId);
          }
          const nm = e.studentId?.userId?.name || '';
          const roll = e.studentId?.rollNo || '';
          return nm.toLowerCase().includes(q) || roll.toLowerCase().includes(q);
        });
      });
    }

    const total = await StudentAttendance.countDocuments(filter);

    // Build per-record summary
    const items = records.map((rec) => {
      const counts = {};
      (rec.entries || []).forEach((e) => { counts[e.status] = (counts[e.status] || 0) + 1; });
      const studentsInRecord = (rec.entries || []).map((e) => ({
        studentId: e.studentId?._id,
        name: e.studentId?.userId?.name || '',
        rollNo: e.studentId?.rollNo || '',
        status: e.status,
      }));
      return {
        _id: rec._id,
        date: rec.date,
        class: rec.className || rec.classId?.name || '',
        section: rec.sectionName || rec.sectionId?.name || '',
        subject: rec.subjectName || rec.subjectId?.name || '',
        teacherName: rec.teacherName || rec.markedByStaffId?.fullName || '',
        totalStudents: (rec.entries || []).length,
        present: counts['Present'] || 0,
        absent: counts['Absent'] || 0,
        late: counts['Late'] || 0,
        leave: (counts['Leave'] || 0) + (counts['Approved Leave'] || 0) + (counts['Medical Leave'] || 0),
        halfDay: counts['Half Day'] || 0,
        holiday: counts['Holiday'] || 0,
        academicYear: rec.academicYear || '',
        attendanceStatus: rec.attendanceStatus || '',
        students: studentsInRecord,
      };
    });

    // Basic statistics
    let totalMarked = 0;
    let totalEntries = 0;
    let totalPresent = 0;
    for (const rec of records) {
      totalMarked++;
      totalEntries += (rec.entries || []).length;
      totalPresent += (rec.entries || []).filter((e) => ['Present', 'Late'].includes(e.status)).length;
    }
    const overallPct = totalEntries ? Math.round((totalPresent / totalEntries) * 100) : 0;

    const totalPages = Math.ceil(total / Math.min(100, Number(limit) || 20));

    res.json({
      items,
      total,
      page: Math.max(Number(page), 1),
      limit: Math.min(100, Number(limit) || 20),
      totalPages,
      stats: { totalMarked, totalEntries, totalPresent, overallPct },
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 13b. Attendance Statistics / Monthly Summary ─────────────────────────
exports.getAttendanceStats = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { teacherClassId, from, to, month, year } = req.query;
    const myClassIds = await TeacherClass.find({ teacherId: staff._id }).select('_id');

    const scoped = teacherClassId
      ? await isTeacherOwn(staff._id, teacherClassId)
      : false;
    if (teacherClassId && !scoped) {
      return res.status(403).json({ message: 'You do not have access to this class' });
    }

    const filter = teacherClassId
      ? { teacherClassId }
      : { teacherId: staff._id };

    if (from || to) {
      const f = from ? startOfDayLocal(from) : new Date(0);
      const t = to ? endOfDayLocal(to) : new Date();
      filter.date = { $gte: f, $lte: t };
    }

    const records = await StudentAttendance.find(filter).select('date entries teacherClassId').lean();
    const monthly = {};
    const statusCounts = {};
    let totalMarked = 0;
    let totalEntries = 0;
    let totalPresent = 0;

    for (const rec of records) {
      const key = rec.date ? `${rec.date.getFullYear()}-${String(rec.date.getMonth() + 1).padStart(2, '0')}` : 'unknown';
      if (!monthly[key]) monthly[key] = { present: 0, absent: 0, late: 0, leave: 0, halfDay: 0, holiday: 0, total: 0, markedDays: 0 };
      monthly[key].markedDays++;
      for (const e of rec.entries || []) {
        statusCounts[e.status] = (statusCounts[e.status] || 0) + 1;
        monthly[key].total++;
        if (['Present', 'Late'].includes(e.status)) {
          monthly[key].present++;
          totalPresent++;
        } else if (e.status === 'Absent') monthly[key].absent++;
        else if (e.status === 'Late') monthly[key].late++;
        else if (e.status === 'Leave') monthly[key].leave++;
        else if (e.status === 'Half Day') monthly[key].halfDay++;
        else if (e.status === 'Holiday') monthly[key].holiday++;
      }
      totalEntries += (rec.entries || []).length;
      totalMarked++;
    }

    const overallPct = totalEntries ? Math.round((totalPresent / totalEntries) * 100) : 0;

    res.json({
      stats: { totalMarked, totalEntries, totalPresent, overallPct },
      statusCounts,
      monthly,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 14. Student Profile (teacher view) ───────────────────────────────────
exports.getStudentProfile = async (req, res) => {
  try {
    const staff = await currentStaff(req.user.userId);
    if (!staff) return res.status(404).json({ message: 'Staff profile not found' });

    const { studentId } = req.params;
    const student = await Student.findById(studentId).populate('userId', 'name email');
    if (!student) return res.status(404).json({ message: 'Student not found' });

    const admission = await AdmissionApplication.findOne({ studentId: student._id }).sort({ createdAt: -1 });

    // Attendance summary for this student
    const filter = { 'entries.studentId': student._id };
    const records = await StudentAttendance.find(filter).select('date entries teacherName className sectionName subjectName academicYear').lean();
    let totalMarked = 0;
    let present = 0;
    let absent = 0;
    let late = 0;
    let leave = 0;
    const monthly = {};
    const subjectWise = {};

    for (const rec of records) {
      const entry = (rec.entries || []).find((e) => String(e.studentId) === String(student._id));
      if (!entry) continue;
      totalMarked++;
      const status = entry.status;
      if (status === 'Present') present++;
      else if (status === 'Late') late++;
      else if (['Leave', 'Approved Leave', 'Medical Leave'].includes(status)) leave++;
      else if (status === 'Holiday') continue;
      else absent++;

      const mkey = rec.date ? `${rec.date.getFullYear()}-${String(rec.date.getMonth() + 1).padStart(2, '0')}` : 'unknown';
      monthly[mkey] = monthly[mkey] || { total: 0, present: 0 };
      monthly[mkey].total++;
      if (['Present', 'Late'].includes(status)) monthly[mkey].present++;

      const subj = rec.subjectName || rec.subjectId?.name || 'General';
      subjectWise[subj] = subjectWise[subj] || { total: 0, present: 0 };
      subjectWise[subj].total++;
      if (['Present', 'Late'].includes(status)) subjectWise[subj].present++;
    }

    const attendancePct = totalMarked ? Math.round(((present + late) / totalMarked) * 100) : 0;

    // Results summary
    let results = [];
    try {
      const marksDocs = await Marks.find({ 'entries.studentId': student._id }).populate('examId', 'name').populate('subjectId', 'name').lean();
      results = marksDocs.slice(0, 20).map((m) => {
        const entry = (m.entries || []).find((e) => String(e.studentId) === String(student._id));
        return {
          _id: m._id,
          exam: m.examId?.name || 'Exam',
          subject: m.subjectId?.name || 'Subject',
          marks: entry?.marks ?? null,
          maxMarks: m.maxMarks || m.examId?.maxMarks || 100,
        };
      });
    } catch (e) {
      // ignore
    }

    // Leave requests
    let leaves = [];
    try {
      leaves = await LeaveRequest.find({ studentId: student._id })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean()
        .then((rows) =>
          rows.map((l) => ({
            _id: l._id,
            fromDate: l.fromDate,
            toDate: l.toDate,
            leaveType: l.leaveType || 'Casual',
            reason: l.reason || '',
            status: l.status || 'pending',
          }))
        );
    } catch (e) {
      // ignore
    }

    res.json({
      student: {
        _id: student._id,
        name: student.userId?.name || '',
        email: student.userId?.email || '',
        class: student.class,
        section: student.section || student.sectionId || '',
        rollNo: student.rollNo,
        admissionNumber: student.admissionNumber || '',
        parentName: student.parentName || '',
        profilePhoto: student.profilePhoto || '',
        academicYear: student.academicYear || '',
      },
      admission: admission || null,
      attendance: {
        totalMarked,
        present,
        absent,
        late,
        leave,
        attendancePct,
        monthly,
        subjectWise,
      },
      results,
      leaves,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 15. Admin: Monitor all attendance ────────────────────────────────────
exports.adminGetAttendance = async (req, res) => {
  try {
    const {
      date,
      from,
      to,
      month,
      year,
      className,
      section,
      subject,
      student,
      teacher,
      teacherId,
      teacherClassId,
      page = 1,
      limit = 20,
    } = req.query;

    const filter = {};
    if (date) {
      const dStart = startOfDayLocal(date);
      filter.date = { $gte: dStart, $lte: endOfDayLocal(dStart) };
    } else if (from || to) {
      const f = from ? startOfDayLocal(from) : new Date(0);
      const t = to ? endOfDayLocal(to) : new Date();
      filter.date = { $gte: f, $lte: t };
    } else if (month && year) {
      const m = Number(month);
      const y = Number(year);
      if (Number.isFinite(m) && Number.isFinite(y)) {
        filter.date = { $gte: new Date(y, m - 1, 1), $lte: new Date(y, m, 0, 23, 59, 59, 999) };
      }
    }

    if (className) filter.className = new RegExp(escaped(className), 'i');
    if (section) filter.sectionName = new RegExp(escaped(section), 'i');
    if (subject) filter.subjectName = new RegExp(escaped(subject), 'i');
    if (teacher) filter.teacherName = new RegExp(escaped(teacher), 'i');
    if (teacherId) filter.teacherId = toObjectId(teacherId);
    if (teacherClassId) filter.teacherClassId = toObjectId(teacherClassId);

    const skip = (Math.max(Number(page), 1) - 1) * Math.min(100, Number(limit) || 20);

    // Admin sees only teacher-classroom attendance (filter teacherClassId exists)
    const baseFilter = { ...filter, teacherClassId: { $exists: true, $ne: null } };

    let records = await StudentAttendance.find(baseFilter)
      .sort({ date: -1, createdAt: -1 })
      .skip(skip)
      .limit(Math.min(100, Number(limit) || 20))
      .populate({ path: 'entries.studentId', model: 'Student', populate: { path: 'userId', select: 'name' } })
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name')
      .populate('markedByStaffId', 'fullName')
      .lean();

    // Student name/roll filter
    if (student) {
      const q = String(student).toLowerCase();
      records = records.filter((rec) =>
        (rec.entries || []).some((e) => {
          const nm = e.studentId?.userId?.name || '';
          const roll = e.studentId?.rollNo || '';
          return nm.toLowerCase().includes(q) || roll.toLowerCase().includes(q);
        })
      );
    }

    const total = await StudentAttendance.countDocuments(baseFilter);

    const items = records.map((rec) => {
      const counts = {};
      (rec.entries || []).forEach((e) => { counts[e.status] = (counts[e.status] || 0) + 1; });
      return {
        _id: rec._id,
        date: rec.date,
        class: rec.className || rec.classId?.name || '',
        section: rec.sectionName || rec.sectionId?.name || '',
        subject: rec.subjectName || rec.subjectId?.name || '',
        teacherName: rec.teacherName || rec.markedByStaffId?.fullName || '',
        teacherId: rec.teacherId || null,
        academicYear: rec.academicYear || '',
        totalStudents: (rec.entries || []).length,
        present: counts['Present'] || 0,
        absent: counts['Absent'] || 0,
        late: counts['Late'] || 0,
        leave: (counts['Leave'] || 0) + (counts['Approved Leave'] || 0) + (counts['Medical Leave'] || 0),
        halfDay: counts['Half Day'] || 0,
        holiday: counts['Holiday'] || 0,
        attendanceStatus: rec.attendanceStatus || '',
      };
    });

    const totalPages = Math.ceil(total / Math.min(100, Number(limit) || 20));

    res.json({ items, total, page: Math.max(Number(page), 1), limit: Math.min(100, Number(limit) || 20), totalPages });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 15b. Admin: Overview / Teacher activity ─────────────────────────────
exports.adminGetOverview = async (req, res) => {
  try {
    const totalClasses = await TeacherClass.countDocuments({ status: { $ne: 'Archived' } });
    const totalStudentsAssigned = await TeacherClass.aggregate([
      { $match: { status: { $ne: 'Archived' } } },
      { $project: { count: { $size: { $ifNull: ['$students', []] } } } },
      { $group: { _id: null, total: { $sum: '$count' } } },
    ]);
    const totalAttendanceRecords = await StudentAttendance.countDocuments({ teacherClassId: { $exists: true, $ne: null } });

    const today = startOfDayLocal(new Date());
    const todayAttendance = await StudentAttendance.find({
      teacherClassId: { $exists: true, $ne: null },
      date: { $gte: today, $lte: endOfDayLocal(new Date()) },
    });
    let todayPresent = 0;
    let todayTotal = 0;
    for (const rec of todayAttendance) {
      todayTotal += (rec.entries || []).length;
      todayPresent += (rec.entries || []).filter((e) => ['Present', 'Late'].includes(e.status)).length;
    }

    // Teacher activity
    const teacherStats = await StudentAttendance.aggregate([
      { $match: { teacherId: { $exists: true, $ne: null } } },
      { $group: { _id: '$teacherId', records: { $sum: 1 }, entries: { $sum: { $size: { $ifNull: ['$entries', []] } } } } },
      { $sort: { records: -1 } },
      { $limit: 25 },
    ]);
    const teachers = await Staff.find({ _id: { $in: teacherStats.map((t) => t._id).filter(Boolean) } })
      .select('fullName firstName department designation')
      .lean();
    const teacherMap = new Map(teachers.map((t) => [String(t._id), t]));
    const teacherActivity = teacherStats.map((t) => ({
      teacherId: t._id,
      teacherName: teacherMap.get(String(t._id))?.fullName || teacherMap.get(String(t._id))?.firstName || 'Unknown',
      department: teacherMap.get(String(t._id))?.department || '',
      designation: teacherMap.get(String(t._id))?.designation || '',
      records: t.records,
      entries: t.entries,
    }));

    res.json({
      totalClasses,
      totalStudentsAssigned: totalStudentsAssigned[0]?.total || 0,
      totalAttendanceRecords,
      todayAttendance: {
        present: todayPresent,
        total: todayTotal,
        pct: todayTotal ? Math.round((todayPresent / todayTotal) * 100) : 0,
      },
      teacherActivity,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 15c. Admin: Export attendance (CSV) ─────────────────────────────────
exports.adminExportAttendance = async (req, res) => {
  try {
    const { from, to, className, section, subject } = req.query;
    const filter = { teacherClassId: { $exists: true, $ne: null } };
    if (className) filter.className = new RegExp(escaped(className), 'i');
    if (section) filter.sectionName = new RegExp(escaped(section), 'i');
    if (subject) filter.subjectName = new RegExp(escaped(subject), 'i');
    if (from || to) {
      const f = from ? startOfDayLocal(from) : new Date(0);
      const t = to ? endOfDayLocal(to) : new Date();
      filter.date = { $gte: f, $lte: t };
    }

    const records = await StudentAttendance.find(filter)
      .sort({ date: -1 })
      .limit(5000)
      .populate({ path: 'entries.studentId', model: 'Student', populate: { path: 'userId', select: 'name' } })
      .lean();

    const header = [
      'Date', 'Class', 'Section', 'Subject', 'Academic Year', 'Teacher',
      'Student Name', 'Roll No', 'Admission No', 'Status', 'Marked Time',
    ];

    const rows = [];
    for (const rec of records) {
      for (const e of rec.entries || []) {
        rows.push([
          rec.date ? new Date(rec.date).toISOString().split('T')[0] : '',
          rec.className || rec.classId?.name || '',
          rec.sectionName || rec.sectionId?.name || '',
          rec.subjectName || rec.subjectId?.name || '',
          rec.academicYear || '',
          rec.teacherName || rec.markedByStaffId?.fullName || '',
          e.studentId?.userId?.name || '',
          e.studentId?.rollNo || '',
          e.studentId?.admissionNumber || '',
          e.status || '',
          e.attendanceTime ? new Date(e.attendanceTime).toLocaleString() : '',
        ]);
      }
    }

    const escapeCsv = (v) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };

    const csv = [header, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="attendance_export_${ymd(new Date())}.csv"`);
    res.send(csv);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// ── 16. Admin: List all teacher classes ─────────────────────────────────
exports.adminListTeacherClasses = async (req, res) => {
  try {
    const { teacherId, className, section, academicYear, page = 1, limit = 50 } = req.query;
    const filter = { status: { $ne: 'Archived' } };
    if (teacherId) filter.teacherId = toObjectId(teacherId);
    if (className) filter.className = new RegExp(escaped(className), 'i');
    if (section) filter.section = new RegExp(escaped(section), 'i');
    if (academicYear) filter.academicYear = academicYear;

    const records = await TeacherClass.find(filter)
      .sort({ createdAt: -1 })
      .skip((Math.max(Number(page), 1) - 1) * Math.min(200, Number(limit) || 50))
      .limit(Math.min(200, Number(limit) || 50))
      .populate('teacherId', 'fullName firstName department designation');

    const enriched = await Promise.all(records.map(async (doc) => {
      const t = doc.teacherId;
      const studentIds = (doc.students || []).map((s) => s.studentId);
      const stCount = await Student.countDocuments({ _id: { $in: studentIds } });
      return {
        _id: doc._id,
        className: doc.className,
        section: doc.section,
        subject: doc.subject,
        academicYear: doc.academicYear,
        roomNumber: doc.roomNumber,
        period: doc.period,
        remarks: doc.remarks,
        teacherName: t?.fullName || t?.firstName || doc.teacherName || '',
        teacherId: t?._id,
        totalStudents: stCount,
        createdAt: doc.createdAt,
      };
    }));

    const total = await TeacherClass.countDocuments(filter);
    res.json({ items: enriched, total });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
