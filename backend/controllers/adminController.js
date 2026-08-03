// Admin Controller - Admin dashboard features
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');

const User = require('../models/User');
const Student = require('../models/Student');
const Staff = require('../models/Staff');
const Fees = require('../models/Fees');
const FeeRecord = require('../models/FeeRecord');
const Payment = require('../models/Payment');
const Attendance = require('../models/Attendance');
const StudentAttendance = require('../models/StudentAttendance');
const AttendanceLog = require('../models/AttendanceLog');
const AttendanceCorrection = require('../models/AttendanceCorrection');
const LeaveRequest = require('../models/LeaveRequest');
const LeaveHistory = require('../models/LeaveHistory');
const LeaveApprovals = require('../models/LeaveApprovals');
const StudentLeaveRecords = require('../models/StudentLeaveRecords');
const StudentResults = require('../models/StudentResults');
const ResultDocuments = require('../models/ResultDocuments');
const ResultUploads = require('../models/ResultUploads');
const UploadHistory = require('../models/UploadHistory');
const DocumentRequest = require('../models/DocumentRequest');
const Notification = require('../models/Notification');
const StudentRemark = require('../models/StudentRemark');
const TeacherClass = require('../models/TeacherClass');
const Marks = require('../models/Marks');
const AdmissionApplication = require('../models/AdmissionApplication');
const AuditLog = require('../models/AuditLog');

const TEACHER_CATEGORIES = [
  'teacher',
  'faculty',
  'professor',
  'assistant professor',
  'lab instructor',
  'hod',
  'class teacher',
  'senior teacher'
];

function cleanString(value) {
  return String(value || '').trim();
}

function optionalDate(value) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function numberValue(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  return String(value).split(',').map(item => item.trim()).filter(Boolean);
}

function buildFullName(body) {
  const fromParts = [body.first_name, body.middle_name, body.last_name]
    .map(cleanString)
    .filter(Boolean)
    .join(' ');
  return cleanString(body.name || body.fullName || fromParts);
}

async function generateEmployeeId() {
  const lastStaff = await Staff.findOne({ employeeId: /^STF\d+$/ })
    .sort({ employeeId: -1 })
    .select('employeeId');
  const lastNumber = lastStaff?.employeeId ? parseInt(lastStaff.employeeId.replace(/\D/g, ''), 10) : 0;
  const next = Number.isFinite(lastNumber) ? lastNumber + 1 : 1;
  return `STF${String(next).padStart(5, '0')}`;
}

function isTeacherRecord(staff) {
  const haystack = [
    staff.employeeType,
    staff.employeeCategory,
    staff.designation,
    staff.roleAssignment,
    staff.subject
  ].map(value => cleanString(value).toLowerCase());

  return haystack.some(value => TEACHER_CATEGORIES.some(category => value.includes(category)));
}

function staffPayload(body, userId, employeeId, fullName) {
  const baseSalary = body.basic_salary ?? body.salary;
  const subject = body.subject || body.specialization || body.department || '';

  const docs = {};
  [
    'profile_photo',
    'aadhaar_card',
    'pan_card',
    'resume',
    'resume_cv',
    'upload_certificates',
    'educational_certificates',
    'experience_letters',
    'appointment_letter',
    'passport_size_photo',
    'other_documents',
    'signature_upload'
  ].forEach(key => {
    if (body[key]) docs[key] = cleanString(body[key]);
  });

  return {
    userId,
    employeeId,
    fullName,
    firstName: cleanString(body.first_name),
    middleName: cleanString(body.middle_name),
    lastName: cleanString(body.last_name),
    department: cleanString(body.department),
    designation: cleanString(body.designation),
    employeeType: cleanString(body.employee_type),
    employeeCategory: cleanString(body.employee_category),
    employmentStatus: cleanString(body.employment_status || body.status || 'Active'),
    status: cleanString(body.status || body.employment_status || 'Active'),
    subject: cleanString(subject),
    salary: numberValue(baseSalary),
    officialEmail: cleanString(body.official_email || body.email).toLowerCase(),
    personalEmail: cleanString(body.personal_email).toLowerCase(),
    mobileNumber: cleanString(body.mobile_number || body.phone),
    alternateMobileNumber: cleanString(body.alternate_mobile_number),
    emergencyContactName: cleanString(body.emergency_contact_name),
    emergencyContactNumber: cleanString(body.emergency_contact_number),
    dateOfBirth: optionalDate(body.date_of_birth),
    gender: cleanString(body.gender),
    bloodGroup: cleanString(body.blood_group),
    nationality: cleanString(body.nationality),
    maritalStatus: cleanString(body.marital_status),
    aadhaarNumber: cleanString(body.aadhaar_number),
    panNumber: cleanString(body.pan_number).toUpperCase(),
    currentAddress: cleanString(body.current_address),
    permanentAddress: cleanString(body.permanent_address),
    city: cleanString(body.city),
    state: cleanString(body.state),
    country: cleanString(body.country),
    pinCode: cleanString(body.pin_code),
    dateOfJoining: optionalDate(body.date_of_joining),
    reportingManager: cleanString(body.reporting_manager),
    workLocation: cleanString(body.work_location),
    shiftTiming: cleanString(body.shift_timing),
    qualificationLevel: cleanString(body.qualification_level),
    degreeName: cleanString(body.degree_name),
    specialization: cleanString(body.specialization),
    universityBoard: cleanString(body.university_board),
    passingYear: cleanString(body.passing_year),
    percentageCgpa: cleanString(body.percentage_cgpa),
    totalExperience: numberValue(body.total_experience),
    previousOrganization: cleanString(body.previous_organization),
    previousDesignation: cleanString(body.previous_designation),
    skills: cleanString(body.skills),
    certifications: cleanString(body.certifications),
    allowances: numberValue(body.allowances),
    bankName: cleanString(body.bank_name),
    accountNumber: cleanString(body.account_number),
    ifscCode: cleanString(body.ifsc_code).toUpperCase(),
    uanNumber: cleanString(body.uan_number),
    pfNumber: cleanString(body.pf_number),
    esicNumber: cleanString(body.esic_number),
    taxInformation: cleanString(body.tax_information),
    roleAssignment: cleanString(body.role_assignment),
    permissions: toArray(body.permissions),
    twoFactorAuthentication: cleanString(body.two_factor_authentication || 'Disabled'),
    attendanceMethod: cleanString(body.attendance_method),
    leaveBalance: numberValue(body.leave_balance),
    weeklyOffDays: toArray(body.weekly_off_days),
    holidayCalendarAssignment: cleanString(body.holiday_calendar_assignment),
    documents: docs,
    profilePhoto: cleanString(body.profile_photo || body.passport_size_photo),
    notesRemarks: cleanString(body.notes_remarks),
    medicalInformation: cleanString(body.medical_information),
    disabilityInformation: cleanString(body.disability_information),
    languagesKnown: cleanString(body.languages_known)
  };
}

// Create student (admin only)
exports.createStudent = async (req, res) => {
  try {
    const { name, email, password, class: studentClass, rollNo, parentName } = req.body;
    
    // Create user first
    const user = new User({ name, email, password, role: 'student' });
    await user.save();

    // Create student profile
    const student = new Student({ 
      userId: user._id, 
      class: studentClass, 
      rollNo, 
      parentName 
    });
    await student.save();

    // Create default fees
    const fees = new Fees({ 
      studentId: student._id, 
      totalFees: 50000, 
      paidFees: 0 
    });
    await fees.save();

    res.status(201).json({ message: 'Student created successfully', student });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};

// Create staff
exports.createStaff = async (req, res) => {
  try {
    const fullName = buildFullName(req.body);
    const email = cleanString(req.body.official_email || req.body.email);
    const password = cleanString(req.body.password);
    const confirmPassword = cleanString(req.body.confirm_password);

    if (!fullName || !email || !password) {
      return res.status(400).json({ message: 'Full name, official email, and password are required' });
    }
    if (password.length < 8 || password !== confirmPassword) return res.status(400).json({ message: 'Temporary passwords must match and be at least 8 characters' });

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) return res.status(400).json({ message: 'A user with this email already exists' });

    const employeeId = cleanString(req.body.employee_id).startsWith('STF')
      ? cleanString(req.body.employee_id)
      : await generateEmployeeId();

    const existingStaff = await Staff.findOne({ employeeId });
    if (existingStaff) return res.status(400).json({ message: 'Employee ID already exists' });

    const user = new User({
      name: fullName, email, username: cleanString(req.body.username) || undefined, password, role: 'staff',
      status: cleanString(req.body.account_status || 'Active'),
      accountActive: cleanString(req.body.account_status || 'Active') === 'Active',
      firstLogin: true, forcePasswordReset: true, createdBy: req.user?.userId || null
    });
    await user.save();
    let staff;
    try {
      staff = new Staff(staffPayload(req.body, user._id, employeeId, fullName));
      await staff.save();
      user.staffId = staff._id;
      await user.save();
    } catch (error) {
      await User.findByIdAndDelete(user._id);
      throw error;
    }

    await staff.populate('userId', 'name email role createdAt');
    res.status(201).json({ message: 'Staff created successfully', staff });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getUsers = async (req, res) => {
  try {
    const search = cleanString(req.query.search);
    const query = search ? { $or: [
      { name: new RegExp(search, 'i') }, { email: new RegExp(search, 'i') }, { username: new RegExp(search, 'i') }
    ] } : {};
    const users = await User.find(query).select('-password').sort({ createdAt: -1 }).populate('staffId', 'employeeId department designation').populate('studentId', 'rollNo class admissionNumber');
    res.json(users);
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.updateUserAccount = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    const allowedRoles = ['admin', 'staff', 'principal', 'student'];
    if (req.body.role && !allowedRoles.includes(req.body.role)) return res.status(400).json({ message: 'Invalid role' });
    ['role', 'status', 'accountActive', 'forcePasswordReset'].forEach(key => { if (req.body[key] !== undefined) user[key] = req.body[key]; });
    if (user.status !== 'Active') user.accountActive = false;
    await user.save();
    res.json({ success: true, user: { id: user._id, role: user.role, status: user.status, accountActive: user.accountActive, forcePasswordReset: user.forcePasswordReset } });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

exports.resetUserPassword = async (req, res) => {
  try {
    const { temporaryPassword } = req.body;
    if (!temporaryPassword || temporaryPassword.length < 8) return res.status(400).json({ message: 'Temporary password must be at least 8 characters' });
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    user.password = temporaryPassword;
    user.firstLogin = true;
    user.forcePasswordReset = true;
    user.status = 'Active';
    user.accountActive = true;
    await user.save();
    res.json({ success: true, message: 'Password reset; user must change it on next login' });
  } catch (error) { res.status(500).json({ message: 'Server error', error: error.message }); }
};

// Get all students
exports.getAllStudents = async (req, res) => {
  try {
    const students = await Student.find().populate('userId');
    res.json(students);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};

// Update student
exports.updateStudent = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, class: studentClass, rollNo, parentName } = req.body;
    const student = await Student.findById(id);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    if (studentClass) student.class = studentClass;
    if (rollNo) student.rollNo = rollNo;
    if (parentName) student.parentName = parentName;
    if (student.userId) {
      const userUpdates = {};
      if (name) userUpdates.name = name;
      if (email) userUpdates.email = email.toLowerCase();
      if (Object.keys(userUpdates).length) await User.findByIdAndUpdate(student.userId, userUpdates);
    }
    await student.save();
    await student.populate('userId');
    res.json({ message: 'Student updated successfully', student });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Delete student - permanently removes the student and every related record
// NOTE: Uses sequential (non-transactional) operations because the deployed
// MongoDB instance is a standalone server. Transactions require a replica set.
exports.deleteStudent = async (req, res) => {
  const { id } = req.params;
  const reason = cleanString(req.body && req.body.reason);

  // Validate that the id is a valid ObjectId before querying.
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ message: 'Invalid student ID' });
  }

  try {
    const student = await Student.findById(id).populate('userId', 'name email');

    if (!student) return res.status(404).json({ message: 'Student not found' });

    const studentId = student._id;
    const studentName = student.userId?.name || '';
    const admissionNumber = student.admissionNumber || student.rollNo || '';
    const className = student.class || '';
    const sectionName = student.section || student.sectionId?.name || '';

    // Resolve who is performing the deletion (admin).
    const adminUserId = req.user?.userId || req.user?._id || null;
    let adminName = req.user?.name || '';
    let adminEmail = '';
    if (adminUserId) {
      const adminUser = await User.findById(adminUserId).select('name email').lean();
      if (adminUser) {
        adminName = adminUser.name || adminName;
        adminEmail = adminUser.email || '';
      }
    }

    // ── 1. Create an audit log entry BEFORE deletion ──────────────────────
    await AuditLog.create({
      action: 'delete_student',
      studentId,
      studentName,
      admissionNumber,
      rollNo: student.rollNo || '',
      className,
      sectionName,
      deletedByUserId: adminUserId,
      deletedByName: adminName,
      deletedByEmail: adminEmail,
      reason,
      deletedAt: new Date(),
    });

    // ── 2. Delete all related records ─────────────────────────────────────
    // Fees & fee records & payments
    const feeRecords = await FeeRecord.find({ studentId }).select('_id').lean();
    const feeRecordIds = feeRecords.map((r) => r._id);
    const fees = await Fees.findOne({ studentId }).select('_id').lean();
    if (fees) feeRecordIds.push(fees._id);

    await Payment.deleteMany({ feeRecordId: { $in: feeRecordIds } });
    await FeeRecord.deleteMany({ studentId });
    await Fees.deleteMany({ studentId });

    // Attendance (entries arrays) - remove studentId from entries
    await Attendance.updateMany(
      { 'entries.studentId': studentId },
      { $pull: { entries: { studentId } } }
    );
    await StudentAttendance.updateMany(
      { 'entries.studentId': studentId },
      { $pull: { entries: { studentId } } }
    );

    // Attendance logs & corrections
    await AttendanceLog.deleteMany({ studentId });
    await AttendanceCorrection.deleteMany({ entryStudentId: studentId });

    // Leave requests, history, approvals, and leave records
    const leaveRequests = await LeaveRequest.find({ studentId }).select('_id').lean();
    const leaveRequestIds = leaveRequests.map((l) => l._id);
    await LeaveHistory.deleteMany({ leaveRequestId: { $in: leaveRequestIds } });
    await LeaveApprovals.deleteMany({ leaveRequestId: { $in: leaveRequestIds } });
    await LeaveRequest.deleteMany({ studentId });
    await StudentLeaveRecords.deleteMany({ studentId });

    // Result records & documents
    const studentResults = await StudentResults.find({ studentId }).select('_id').lean();
    const studentResultIds = studentResults.map((r) => r._id);
    await ResultDocuments.deleteMany({ studentId });
    await ResultDocuments.deleteMany({ studentResultId: { $in: studentResultIds } });
    await UploadHistory.deleteMany({ studentResultId: { $in: studentResultIds } });
    await StudentResults.deleteMany({ studentId });

    // Result uploads - remove studentId from parsedFiles arrays
    await ResultUploads.updateMany(
      { 'parsedFiles.studentId': studentId },
      { $pull: { parsedFiles: { studentId } } }
    );

    // Document requests
    await DocumentRequest.deleteMany({ studentId });

    // Marks - remove studentId from entries arrays
    await Marks.updateMany(
      { 'entries.studentId': studentId },
      { $pull: { entries: { studentId } } }
    );

    // Student remarks
    await StudentRemark.deleteMany({ studentId });

    // Notifications (for the student's user account)
    if (student.userId) {
      await Notification.deleteMany({ userId: student.userId._id });
    }

    // Teacher class roster - remove student from all teacher classes
    await TeacherClass.updateMany(
      { 'students.studentId': studentId },
      { $pull: { students: { studentId } } }
    );

    // Admission applications linked to this student
    const admissionDocs = await AdmissionApplication.find({ studentId }).select('application_no').lean();
    await AdmissionApplication.deleteMany({ studentId });

    // ── 3. Delete the ERP login account (User) ────────────────────────────
    if (student.userId) {
      await User.findByIdAndDelete(student.userId._id);
    }

    // ── 4. Delete the Student profile ─────────────────────────────────────
    await Student.findByIdAndDelete(studentId);

    // ── 5. Remove locally stored files (best-effort, after DB deletes) ────
    // Admission documents are stored under uploads/admissions/ADM-<app_no>/
    const removedDirs = [];
    for (const ad of admissionDocs) {
      if (ad && ad.application_no) {
        const dir = path.join(__dirname, '../../uploads/admissions', ad.application_no);
        try {
          if (fs.existsSync(dir)) {
            fs.rmSync(dir, { recursive: true, force: true });
            removedDirs.push(ad.application_no);
          }
        } catch (e) {
          console.warn(`[deleteStudent] Could not remove upload dir ${dir}:`, e.message);
        }
      }
    }

    res.json({
      message: 'Student deleted successfully',
      studentId: studentId.toString(),
      name: studentName,
      admissionNumber,
      removedFiles: removedDirs,
    });
  } catch (error) {
    console.error('[deleteStudent] Error:', error);
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// Get all staff
exports.getAllStaff = async (req, res) => {
  try {
    const {
      search,
      department,
      designation,
      status,
      teacherOnly,
      page = 1,
      limit = 200
    } = req.query;

    const query = {};
    if (department) query.department = department;
    if (designation) query.designation = designation;
    if (status) query.status = status;
    if (search) {
      const rx = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [
        { fullName: rx },
        { employeeId: rx },
        { department: rx },
        { designation: rx },
        { officialEmail: rx },
        { mobileNumber: rx },
        { subject: rx }
      ];
    }

    let staff = await Staff.find(query)
      .populate('userId', 'name email role createdAt')
      .sort({ createdAt: -1 })
      .skip((Math.max(Number(page), 1) - 1) * Math.max(Number(limit), 1))
      .limit(Math.min(Math.max(Number(limit), 1), 500));

    if (teacherOnly === 'true') staff = staff.filter(isTeacherRecord);
    res.json(staff);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getStaffById = async (req, res) => {
  try {
    const { id } = req.params;
    const query = id.startsWith('STF') ? { employeeId: id } : { _id: id };
    const staff = await Staff.findOne(query).populate('userId', 'name email role createdAt');
    if (!staff) return res.status(404).json({ message: 'Staff member not found' });
    res.json(staff);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.updateStaff = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await Staff.findOne(id.startsWith('STF') ? { employeeId: id } : { _id: id });
    if (!existing) return res.status(404).json({ message: 'Staff member not found' });

    const fullName = buildFullName(req.body) || existing.fullName;
    Object.assign(existing, staffPayload(req.body, existing.userId, existing.employeeId, fullName));
    await existing.save();

    if (existing.userId) {
      await User.findByIdAndUpdate(existing.userId, {
        name: existing.fullName,
        email: existing.officialEmail || req.body.email
      });
    }

    await existing.populate('userId', 'name email role createdAt');
    res.json({ message: 'Staff updated successfully', staff: existing });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.deleteStaff = async (req, res) => {
  try {
    const { id } = req.params;
    const staff = await Staff.findOneAndDelete(id.startsWith('STF') ? { employeeId: id } : { _id: id });
    if (!staff) return res.status(404).json({ message: 'Staff member not found' });
    if (staff.userId) await User.findByIdAndDelete(staff.userId);
    res.json({ message: 'Staff deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.suspendStaff = async (req, res) => {
  try {
    const { id } = req.params;
    const staff = await Staff.findOneAndUpdate(
      id.startsWith('STF') ? { employeeId: id } : { _id: id },
      { status: 'Suspended', employmentStatus: 'Suspended' },
      { new: true }
    ).populate('userId', 'name email role createdAt');
    if (!staff) return res.status(404).json({ message: 'Staff member not found' });
    res.json({ message: 'Staff suspended successfully', staff });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getTeachers = async (req, res) => {
  try {
    const staff = await Staff.find({}).populate('userId', 'name email role createdAt').sort({ fullName: 1 });
    res.json(staff.filter(isTeacherRecord));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

exports.getStaffStats = async (req, res) => {
  try {
    const staff = await Staff.find({}).select('status employmentStatus employeeType employeeCategory designation roleAssignment subject dateOfJoining');
    const now = new Date();
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(now.getDate() - 30);

    res.json({
      totalStaff: staff.length,
      totalTeachers: staff.filter(isTeacherRecord).length,
      activeStaff: staff.filter(item => cleanString(item.status || item.employmentStatus).toLowerCase() === 'active').length,
      onLeave: staff.filter(item => cleanString(item.status || item.employmentStatus).toLowerCase().includes('leave')).length,
      newJoiners: staff.filter(item => item.dateOfJoining && item.dateOfJoining >= thirtyDaysAgo).length
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
