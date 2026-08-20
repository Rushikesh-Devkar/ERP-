const mongoose = require('mongoose');
const Student = require('../models/Student');
const User = require('../models/User');
const School = require('../models/School');
const AdmissionApplication = require('../models/AdmissionApplication');

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const firstValue = (...values) => values.find(value => value !== undefined && value !== null && String(value).trim() !== '') || '';
const joinName = (...parts) => parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();

function publicPhotoPath(value) {
  if (!value) return '';
  const normalized = String(value).replace(/\\/g, '/');
  if (/^https?:\/\//i.test(normalized) || normalized.startsWith('/uploads/')) return normalized;
  const uploadsIndex = normalized.toLowerCase().lastIndexOf('/uploads/');
  return uploadsIndex >= 0 ? normalized.slice(uploadsIndex) : normalized;
}

function formatStudent(student, admission = null) {
  const user = student.userId || {};
  return {
    id: student._id,
    fullName: firstValue(user.name, joinName(admission?.student_first_name, admission?.student_middle_name, admission?.student_last_name)),
    admissionNo: firstValue(student.admissionNumber, admission?.application_no),
    rollNo: firstValue(student.rollNo, student.rollNumber),
    class: firstValue(student.class, admission?.class_applying_for),
    section: firstValue(student.section, student.sectionId, admission?.section_preference),
    academicYear: firstValue(student.academicYear, admission?.academic_year),
    dob: admission?.dob || '', gender: admission?.gender || '', bloodGroup: admission?.blood_group || '',
    fatherName: joinName(admission?.father_first_name, admission?.father_last_name), fatherMobile: admission?.father_mobile || '',
    motherName: joinName(admission?.mother_first_name, admission?.mother_last_name), studentMobile: admission?.student_mobile || '',
    email: firstValue(admission?.student_email, user.email),
    address: joinName(admission?.present_address_line1, admission?.present_address_line2, admission?.present_city, admission?.present_district, admission?.present_state, admission?.present_pincode),
    guardian: firstValue(admission?.guardian_name, joinName(admission?.father_first_name, admission?.father_last_name), student.parentName),
    phone: firstValue(admission?.student_mobile, admission?.guardian_mobile, admission?.father_mobile),
    photo: publicPhotoPath(firstValue(student.profilePhoto, admission?.student_photo_path))
  };
}

async function admissionsFor(students) {
  const admissions = await AdmissionApplication.find({ studentId: { $in: students.map(student => student._id) } }).lean();
  return new Map(admissions.map(admission => [String(admission.studentId), admission]));
}

/**
 * GET /api/admin/id-cards/students
 *
 * Search students for ID card generation.
 *
 * Query:
 * ?search=rahul
 * ?search=ADM001
 * ?search=12
 */
exports.searchStudentsForIdCard = async (req, res) => {
  try {
    const search = String(req.query.search || '').trim().slice(0, 100);

    if (!search) {
      return res.json({
        success: true,
        students: []
      });
    }

    const regex = new RegExp(escapeRegex(search), 'i');
    const [users, matchingAdmissions] = await Promise.all([
      User.find({ role: 'student', $or: [{ name: regex }, { email: regex }] }).select('_id').lean(),
      AdmissionApplication.find({ $or: [{ application_no: regex }, { student_first_name: regex }, { student_middle_name: regex }, { student_last_name: regex }, { student_email: regex }] }).select('studentId').lean()
    ]);
    const userIds = users.map(user => user._id);
    const admissionStudentIds = matchingAdmissions.map(admission => admission.studentId).filter(Boolean);
    const students = await Student.find({ $or: [
      { admissionNumber: regex }, { rollNo: regex }, { rollNumber: regex },
      ...(userIds.length ? [{ userId: { $in: userIds } }] : []),
      ...(admissionStudentIds.length ? [{ _id: { $in: admissionStudentIds } }] : [])
    ] }).sort({ admissionNumber: 1, rollNo: 1 }).limit(20).populate('userId', 'name email').lean();
    const admissions = await admissionsFor(students);
    const result = students.map(student => formatStudent(student, admissions.get(String(student._id))));

    res.json({
      success: true,
      students: result
    });

  } catch (error) {
    console.error('ID CARD SEARCH ERROR:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to search students'
    });
  }
};


/**
 * GET /api/admin/id-cards/students/:studentId
 *
 * Get complete student information for ID card.
 */
exports.getStudentForIdCard = async (req, res) => {
  try {
    const { studentId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(studentId)) return res.status(400).json({ success: false, message: 'Invalid student ID.' });
    const student = await Student.findById(studentId).populate('userId', 'name email').lean();

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    res.json({
      success: true,

      student: formatStudent(student, await AdmissionApplication.findOne({ studentId: student._id }).lean())
    });

  } catch (error) {
    console.error('ID CARD STUDENT ERROR:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to load student'
    });
  }
};


/**
 * GET /api/admin/id-cards/school
 *
 * School information used on ID card.
 */
exports.getSchoolInfoForIdCard = async (req, res) => {
  try {
    let school = null;

    if (School) {
      school = await School.getActive().lean();
    }

    res.json({
      success: true,

      school: {
        name:
          school?.name || 'SCHOOL ERP',

        address:
          school?.schoolAddress || '',

        phone:
          school?.contactPhone || '',

        email:
          school?.contactEmail || '',

        logo:
          publicPhotoPath(school?.logoUrl || '')
      }
    });

  } catch (error) {
    console.error('ID CARD SCHOOL ERROR:', error);

    res.status(500).json({
      success: false,
      message: 'Unable to load school information'
    });
  }
};
