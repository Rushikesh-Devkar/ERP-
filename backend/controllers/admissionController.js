const path = require('path');
const fs = require('fs');
const multer = require('multer');

const mongoose = require('mongoose');

const AdmissionApplication = require('../models/AdmissionApplication');
const User = require('../models/User');
const Student = require('../models/Student');
const Fees = require('../models/Fees');

// multer storage: destination: uploads/admissions/{application_no}/
const baseUploadsDir = path.join(__dirname, '../../uploads/admissions');

function ensureDirSync(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

ensureDirSync(baseUploadsDir);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    // store in temp until we generate application_no; then move to final folder
    const tmpDir = path.join(baseUploadsDir, '_tmp');
    ensureDirSync(tmpDir);
    cb(null, tmpDir);
  },
  filename: (req, file, cb) => {
    const safe = (file.originalname || 'upload').replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${safe}`);
  },
});

const upload = multer({ storage });

const fileFieldToColumn = {
  studentPhoto: 'student_photo_path',
  birthCertificate: 'birth_certificate_path',
  tcDocument: 'tc_document_path',
  marksheet: 'marksheet_path',
  aadhaarCopy: 'aadhaar_copy_path',
  casteCertificate: 'caste_certificate_path',
  medicalCertificate: 'medical_certificate_path',
  migrationCertificate: 'migration_certificate_path',
  fatherPhoto: 'father_photo_path',
  motherPhoto: 'mother_photo_path',
};

const multiUpload = upload.fields(
  Object.keys(fileFieldToColumn).map((k) => ({ name: k, maxCount: 1 }))
);

function requireBodyFields(req, res, fields) {
  for (const f of fields) {
    if (req.body[f] === undefined || req.body[f] === null || String(req.body[f]).trim() === '') {
      return res.status(400).json({ message: `Missing required field: ${f}` });
    }
  }
  return null;
}

function optionalText(value) {
  return value === undefined || value === null || String(value).trim() === '';
}

function validateAdmissionBody(body) {
  const errors = [];

  const mobileFields = [
    'student_mobile',
    'father_mobile',
    'mother_mobile',
    'emergency_contact_mobile',
    'guardian_mobile',
  ];
  const aadhaarFields = ['aadhaar_no', 'father_aadhaar', 'mother_aadhaar'];
  const emailFields = ['student_email', 'father_email', 'mother_email'];
  const pinFields = ['present_pincode', 'permanent_pincode'];
  const nameFields = [
    'student_first_name',
    'student_middle_name',
    'student_last_name',
    'nationality',
    'religion',
    'caste',
    'mother_tongue',
    'present_city',
    'present_district',
    'present_state',
    'permanent_city',
    'permanent_district',
    'permanent_state',
    'father_first_name',
    'father_last_name',
    'mother_first_name',
    'mother_last_name',
    'emergency_contact_name',
    'emergency_contact_relation',
    'guardian_name',
    'guardian_relation',
  ];

  for (const field of mobileFields) {
    if (!optionalText(body[field]) && !/^\d{10}$/.test(String(body[field]).trim())) {
      errors.push(`${field} must be exactly 10 digits`);
    }
  }

  for (const field of aadhaarFields) {
    if (!optionalText(body[field]) && !/^\d{12}$/.test(String(body[field]).trim())) {
      errors.push(`${field} must be exactly 12 digits`);
    }
  }

  for (const field of emailFields) {
    if (!optionalText(body[field]) && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(body[field]).trim())) {
      errors.push(`${field} must be a valid email address`);
    }
  }

  for (const field of pinFields) {
    if (!optionalText(body[field]) && !/^\d{6}$/.test(String(body[field]).trim())) {
      errors.push(`${field} must be exactly 6 digits`);
    }
  }

  for (const field of nameFields) {
    if (!optionalText(body[field]) && !/^[A-Za-z .'-]+$/.test(String(body[field]).trim())) {
      errors.push(`${field} can contain only letters and spaces`);
    }
  }

  if (
    !optionalText(body.father_pan) &&
    !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(body.father_pan).trim().toUpperCase())
  ) {
    errors.push('father_pan must use PAN format ABCDE1234F');
  }

  if (!optionalText(body.academic_year) && !/^20\d{2}-\d{2}$/.test(String(body.academic_year).trim())) {
    errors.push('academic_year must use format 2026-27');
  }

  if (!optionalText(body.percentage_last_class)) {
    const marks = Number(body.percentage_last_class);
    if (Number.isNaN(marks) || marks < 0 || marks > 100) {
      errors.push('percentage_last_class must be a number from 0 to 100');
    }
  }

  return errors;
}

function calculateAge(dobStr) {
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
  return age;
}

async function getNextApplicationNo(academic_year) {
  const year = String(academic_year).split('-')[0];
  const prefix = `ADM-${year}-`;

  // Robust, collision-proof generation. The application_no doubles as the
  // Student rollNo, so we must ensure it is not already used by EITHER an
  // AdmissionApplication OR a Student (including orphaned rows left by a
  // previously failed submit). Loop forward until a free number is found.
  let seq = 0;
  for (;;) {
    seq += 1;
    const appNo = `${prefix}${String(seq).padStart(4, '0')}`;
    const [inAdm, inStudent] = await Promise.all([
      AdmissionApplication.exists({ application_no: appNo }),
      Student.exists({ rollNo: appNo }),
    ]);
    if (!inAdm && !inStudent) return appNo;
  }
}

function moveTempToFinal(application_no) {
  const tmpDir = path.join(baseUploadsDir, '_tmp');
  const finalDir = path.join(baseUploadsDir, application_no);
  ensureDirSync(finalDir);

  const moved = {};

  const entries = fs.existsSync(tmpDir) ? fs.readdirSync(tmpDir) : [];
  for (const name of entries) {
    const src = path.join(tmpDir, name);
    const dest = path.join(finalDir, name);
    fs.renameSync(src, dest);
    moved[name] = dest;
  }

  // Clear tmp
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {}
  ensureDirSync(tmpDir);

  return moved;
}

function buildAdmissionData(req, application_no, dobAge) {
  return {
    application_no,
    academic_year: req.body.academic_year,

    student_first_name: req.body.student_first_name,
    student_middle_name: req.body.student_middle_name || null,
    student_last_name: req.body.student_last_name,
    dob: req.body.dob,
    age: dobAge,
    gender: req.body.gender,
    blood_group: req.body.blood_group || null,
    nationality: req.body.nationality || 'Indian',
    religion: req.body.religion || null,
    caste: req.body.caste || null,
    caste_category: req.body.caste_category,
    mother_tongue: req.body.mother_tongue || null,
    place_of_birth: req.body.place_of_birth || null,
    aadhaar_no: req.body.aadhaar_no || null,
    birth_certificate_no: req.body.birth_certificate_no || null,

    class_applying_for: req.body.class_applying_for,
    section_preference: req.body.section_preference || null,

    previous_school_name: req.body.previous_school_name || null,
    previous_school_board: req.body.previous_school_board || null,
    previous_class_passed: req.body.previous_class_passed || null,
    percentage_last_class: req.body.percentage_last_class ? Number(req.body.percentage_last_class) : null,
    tc_number: req.body.tc_number || null,
    medium_of_instruction: req.body.medium_of_instruction || null,
    second_language: req.body.second_language || null,
    third_language: req.body.third_language || null,
    extracurricular_activities: req.body.extracurricular_activities || null,
    special_needs: req.body.special_needs || 'No',
    special_needs_details: req.body.special_needs_details || null,

    present_address_line1: req.body.present_address_line1,
    present_address_line2: req.body.present_address_line2 || null,
    present_city: req.body.present_city,
    present_district: req.body.present_district,
    present_state: req.body.present_state,
    present_pincode: req.body.present_pincode,

    is_permanent_same: req.body.is_permanent_same || 'Yes',
    permanent_address_line1: req.body.permanent_address_line1 || req.body.present_address_line1,
    permanent_address_line2: req.body.permanent_address_line2 || req.body.present_address_line2 || null,
    permanent_city: req.body.permanent_city || req.body.present_city,
    permanent_district: req.body.permanent_district || req.body.present_district,
    permanent_state: req.body.permanent_state || req.body.present_state,
    permanent_pincode: req.body.permanent_pincode || req.body.present_pincode,

    student_mobile: req.body.student_mobile,
    student_email: req.body.student_email || null,

    father_first_name: req.body.father_first_name,
    father_last_name: req.body.father_last_name || null,
    father_qualification: req.body.father_qualification || null,
    father_occupation: req.body.father_occupation,
    father_employer_name: req.body.father_employer_name || null,
    father_annual_income: req.body.father_annual_income ? Number(req.body.father_annual_income) : null,
    father_mobile: req.body.father_mobile,
    father_email: req.body.father_email || null,
    father_aadhaar: req.body.father_aadhaar || null,
    father_pan: req.body.father_pan ? String(req.body.father_pan).trim().toUpperCase() : null,

    mother_first_name: req.body.mother_first_name,
    mother_last_name: req.body.mother_last_name || null,
    mother_qualification: req.body.mother_qualification || null,
    mother_occupation: req.body.mother_occupation || null,
    mother_annual_income: req.body.mother_annual_income ? Number(req.body.mother_annual_income) : null,
    mother_mobile: req.body.mother_mobile,
    mother_email: req.body.mother_email || null,
    mother_aadhaar: req.body.mother_aadhaar || null,

    guardian_name: req.body.guardian_name || null,
    guardian_relation: req.body.guardian_relation || null,
    guardian_mobile: req.body.guardian_mobile || null,
    guardian_address: req.body.guardian_address || null,

    emergency_contact_name: req.body.emergency_contact_name,
    emergency_contact_mobile: req.body.emergency_contact_mobile,
    emergency_contact_relation: req.body.emergency_contact_relation,

    status: 'pending',
    admission_fee_paid: req.body.admission_fee_paid || 'No',
    admission_fee_amount: req.body.admission_fee_amount ? Number(req.body.admission_fee_amount) : null,
    remarks: req.body.remarks || null,
    rejection_reason: null,

    reviewed_by: null,
    reviewed_date: null,
    studentId: null,
  };
}

async function createUserAndStudentFromAdmission(req, admissionDoc) {
  // Every admission receives one Student profile. An ERP user is created only
  // when the administrator explicitly enables student access.
  const rollNo = admissionDoc.application_no;
  const parentName =
    req.body.guardian_name ||
    req.body.father_first_name ||
    req.body.father_last_name ||
    'Parent';

  const name = `${admissionDoc.student_first_name} ${admissionDoc.student_last_name}`.trim();
  const existingStudentByRollNo = await Student.findOne({ rollNo });
  if (existingStudentByRollNo) {
    throw new Error(`Student already exists for rollNo ${rollNo}`);
  }

  const student = await Student.create({
    class: admissionDoc.class_applying_for,
    rollNo,
    parentName,
    sectionId: admissionDoc.section_preference || undefined,
    admissionNumber: admissionDoc.application_no,
    profilePhoto: admissionDoc.student_photo_path || '',
    erpAccess: String(req.body.erp_access || 'Disable').toLowerCase() === 'enable',
  });

  let user = null;
  if (student.erpAccess) {
    const email = String(req.body.erp_email || admissionDoc.student_email || '').trim().toLowerCase();
    const username = String(req.body.erp_username || '').trim().toLowerCase();
    const password = String(req.body.temporary_password || '');
    if (!email || !password || password.length < 8 || password !== String(req.body.confirm_temporary_password || '')) {
      await Student.findByIdAndDelete(student._id);
      throw new Error('Enabled student ERP access requires email and matching temporary password of at least 8 characters');
    }
    const duplicate = await User.findOne({ $or: [{ email }, ...(username ? [{ username }] : [])] });
    if (duplicate) { await Student.findByIdAndDelete(student._id); throw new Error('ERP email or username is already in use'); }
    user = await User.create({ name, email, username: username || undefined, password, role: 'student', firstLogin: true, forcePasswordReset: true, createdBy: req.user?.userId || null });
    student.userId = user._id;
    await student.save();
    user.studentId = student._id;
    await user.save();
  }

  // Upsert Fees
  await Fees.findOneAndUpdate(
    { studentId: student._id },
    {
      $set: {
        studentId: student._id,
        totalFees: 50000,
        paidFees: 0,
        dueFees: 50000,
        status: 'pending',
      },
    },
    { upsert: true, new: true }
  );

  return { user, student };
}

exports.createAdmission = [
  multiUpload,
  async (req, res) => {
    try {
      const basicFields = [
        'academic_year',
        'student_first_name',
        'student_last_name',
        'dob',
        'gender',
        'caste_category',
        'class_applying_for',
        'academic_year',
        'present_address_line1',
        'present_city',
        'present_district',
        'present_state',
        'present_pincode',
        'student_mobile',
        'father_first_name',
        'father_occupation',
        'father_mobile',
        'mother_first_name',
        'mother_mobile',
        'emergency_contact_name',
        'emergency_contact_mobile',
        'emergency_contact_relation',
      ];

      const missing = requireBodyFields(req, res, basicFields);
      if (missing) return;

      const validationErrors = validateAdmissionBody(req.body);
      if (validationErrors.length) {
        return res.status(400).json({
          message: 'Invalid admission details',
          errors: validationErrors,
        });
      }

      if (String(req.body.erp_access || 'Disable').toLowerCase() === 'enable') {
        const erpEmail = String(req.body.erp_email || req.body.student_email || '').trim().toLowerCase();
        const erpUsername = String(req.body.erp_username || '').trim().toLowerCase();
        const temporaryPassword = String(req.body.temporary_password || '');
        if (!erpEmail || !temporaryPassword || temporaryPassword.length < 8 || temporaryPassword !== String(req.body.confirm_temporary_password || '')) {
          return res.status(400).json({ message: 'Enabled student ERP access requires email and matching temporary password of at least 8 characters' });
        }
        const duplicateUser = await User.findOne({ $or: [{ email: erpEmail }, ...(erpUsername ? [{ username: erpUsername }] : [])] });
        if (duplicateUser) return res.status(400).json({ message: 'ERP email or username is already in use' });
      }

      const dobAge = calculateAge(req.body.dob);
      if (dobAge === null) return res.status(400).json({ message: 'Invalid DOB' });
      if (dobAge < 2 || dobAge > 30)
        return res.status(400).json({ message: 'Student DOB is outside the allowed age range' });

      // Generate application_no BEFORE moving files from tmp -> final.
      const application_no = await getNextApplicationNo(req.body.academic_year);

      const moved = moveTempToFinal(application_no);

      const row = buildAdmissionData(req, application_no, dobAge);

      // Attach document paths from uploaded files
      if (req.files) {
        for (const [field, col] of Object.entries(fileFieldToColumn)) {
          const filesArr = req.files[field];
          if (filesArr && filesArr[0]) {
            const movedPath = moved[filesArr[0].filename];
            row[col] = movedPath || filesArr[0].path;
          }
        }
      }

const admissionDoc = await AdmissionApplication.create(row);

      try {
        // Create corresponding Student + User + Fees (existing workflow expectations)
        const { student } = await createUserAndStudentFromAdmission(req, admissionDoc);

        // Link back
        admissionDoc.studentId = student._id;
        await admissionDoc.save();
      } catch (innerErr) {
        // Clean up the admission document if the linked Student/User/Fees
        // creation fails, so we don't leave an orphaned application behind.
        await AdmissionApplication.findByIdAndDelete(admissionDoc._id).catch(() => {});
        throw innerErr;
      }

      res.status(201).json({
        success: true,
        application_no,
        id: admissionDoc._id,
      });
    } catch (err) {
      // Log the full error server-side so the real cause is never lost.
      console.error('[createAdmission] Error:', err);
      res.status(500).json({ message: err?.message || 'Server error' });
    }
  },
];

exports.listAdmissions = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = '',
      status,
      academic_year,
      class_applying_for,
    } = req.query;

    const p = Math.max(1, Number(page));
    const l = Math.max(1, Math.min(100, Number(limit)));
    const offset = (p - 1) * l;

    const q = {};
    if (status) q.status = status;
    if (academic_year) q.academic_year = academic_year;
    if (class_applying_for) q.class_applying_for = class_applying_for;

    if (search) {
      const s = String(search);
      q.$or = [
        { application_no: { $regex: s, $options: 'i' } },
        { student_first_name: { $regex: s, $options: 'i' } },
        { student_last_name: { $regex: s, $options: 'i' } },
      ];
    }

    const total = await AdmissionApplication.countDocuments(q);

    const items = await AdmissionApplication.find(q)
      .sort({ createdAt: -1 })
      .skip(offset)
      .limit(l)
      .select({
        application_no: 1,
        student_first_name: 1,
        student_last_name: 1,
        class_applying_for: 1,
        status: 1,
        createdAt: 1,
        student_photo_path: 1,
      })
      .lean();

    const mapped = items.map((it) => ({
      id: it._id,
      application_no: it.application_no,
      student_first_name: it.student_first_name,
      student_last_name: it.student_last_name,
      class_applying_for: it.class_applying_for,
      status: it.status,
      applied_date: it.createdAt,
      student_photo_path: it.student_photo_path,
    }));

    res.json({
      page: p,
      limit: l,
      total,
      items: mapped,
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.getAdmissionById = async (req, res) => {
  try {
    const { id } = req.params;

    const doc = await AdmissionApplication.findById(id).lean();
    if (!doc) return res.status(404).json({ message: 'Not found' });

    res.json({
      ...doc,
      id: doc._id,
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.updateAdmissionStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, rejection_reason } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid admission ID' });
    }

    // Preserve the existing canonical database values while also accepting
    // the labels displayed to administrators by the API.
    const statusValues = {
      pending: 'pending',
      under_review: 'under_review',
      approved: 'approved',
      rejected: 'rejected',
      waitlisted: 'waitlisted',
      Pending: 'pending',
      'Under Review': 'under_review',
      Approved: 'approved',
      Rejected: 'rejected',
      Waitlisted: 'waitlisted',
    };
    const normalizedStatus = statusValues[status];
    if (!normalizedStatus) return res.status(400).json({ message: 'Invalid status' });

    const reviewedBy = req.user?.userId || req.user?._id || null;

    const updated = await AdmissionApplication.findByIdAndUpdate(
      id,
      {
        $set: {
          status: normalizedStatus,
          rejection_reason: rejection_reason || null,
          reviewed_by: reviewedBy,
          reviewed_date: new Date(),
        },
      },
      { new: true }
    );

    if (!updated) return res.status(404).json({ message: 'Admission not found' });

    res.json({
      success: true,
      message: 'Admission status updated successfully',
      affectedRows: 1,
      admission: { _id: updated._id, id: updated._id, status: updated.status },
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};

exports.deleteAdmission = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid admission ID' });
    }

    const doc = await AdmissionApplication.findById(id).lean();
    if (!doc) return res.status(404).json({ message: 'Admission not found' });

    // ── 1. Remove uploaded admission documents (best-effort) ──────────────
    // Documents are stored under uploads/admissions/<application_no>/
    const removedDirs = [];
    if (doc.application_no) {
      const dir = path.join(baseUploadsDir, doc.application_no);
      try {
        if (fs.existsSync(dir)) {
          fs.rmSync(dir, { recursive: true, force: true });
          removedDirs.push(doc.application_no);
        }
      } catch (e) {
        console.warn(`[deleteAdmission] Could not remove upload dir ${dir}:`, e.message);
      }
    }

    // ── 2. Delete the admission application record ────────────────────────
    await AdmissionApplication.findByIdAndDelete(id);

    res.json({
      success: true,
      affectedRows: 1,
      application_no: doc.application_no,
      removedFiles: removedDirs,
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error', error: err.message });
  }
};
