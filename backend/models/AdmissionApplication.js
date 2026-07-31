const mongoose = require('mongoose');

const admissionApplicationSchema = new mongoose.Schema(
  {
    application_no: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },

    academic_year: { type: String, required: true, index: true },

    // Basic student info (stored verbatim from admission form)
    student_first_name: { type: String, required: true },
    student_middle_name: { type: String, default: null },
    student_last_name: { type: String, required: true },
    dob: { type: Date, required: true },
    age: { type: Number, default: null },
    gender: { type: String, required: true },
    blood_group: { type: String, default: null },
    nationality: { type: String, default: 'Indian' },
    religion: { type: String, default: null },
    caste: { type: String, default: null },
    caste_category: { type: String, required: true },
    mother_tongue: { type: String, default: null },
    place_of_birth: { type: String, default: null },
    aadhaar_no: { type: String, default: null },
    birth_certificate_no: { type: String, default: null },

    class_applying_for: { type: String, required: true, index: true },
    section_preference: { type: String, default: null },

    // Previous school
    previous_school_name: { type: String, default: null },
    previous_school_board: { type: String, default: null },
    previous_class_passed: { type: String, default: null },
    percentage_last_class: { type: Number, default: null },
    tc_number: { type: String, default: null },
    medium_of_instruction: { type: String, default: null },
    second_language: { type: String, default: null },
    third_language: { type: String, default: null },
    extracurricular_activities: { type: String, default: null },
    special_needs: { type: String, default: 'No' },
    special_needs_details: { type: String, default: null },

    // Addresses + contact
    present_address_line1: { type: String, required: true },
    present_address_line2: { type: String, default: null },
    present_city: { type: String, required: true },
    present_district: { type: String, required: true },
    present_state: { type: String, required: true },
    present_pincode: { type: String, required: true },

    is_permanent_same: { type: String, default: 'Yes' },
    permanent_address_line1: { type: String, default: null },
    permanent_address_line2: { type: String, default: null },
    permanent_city: { type: String, default: null },
    permanent_district: { type: String, default: null },
    permanent_state: { type: String, default: null },
    permanent_pincode: { type: String, default: null },

    student_mobile: { type: String, required: true },
    student_email: { type: String, default: null },

    // Father
    father_first_name: { type: String, required: true },
    father_last_name: { type: String, default: null },
    father_qualification: { type: String, default: null },
    father_occupation: { type: String, required: true },
    father_employer_name: { type: String, default: null },
    father_annual_income: { type: Number, default: null },
    father_mobile: { type: String, required: true },
    father_email: { type: String, default: null },
    father_aadhaar: { type: String, default: null },
    father_pan: { type: String, default: null },

    // Mother
    mother_first_name: { type: String, required: true },
    mother_last_name: { type: String, default: null },
    mother_qualification: { type: String, default: null },
    mother_occupation: { type: String, default: null },
    mother_annual_income: { type: Number, default: null },
    mother_mobile: { type: String, required: true },
    mother_email: { type: String, default: null },
    mother_aadhaar: { type: String, default: null },

    // Guardian
    guardian_name: { type: String, default: null },
    guardian_relation: { type: String, default: null },
    guardian_mobile: { type: String, default: null },
    guardian_address: { type: String, default: null },

    // Emergency
    emergency_contact_name: { type: String, required: true },
    emergency_contact_mobile: { type: String, required: true },
    emergency_contact_relation: { type: String, required: true },

    // Uploaded documents paths (local filesystem paths as stored by current multer)
    student_photo_path: { type: String, default: null },
    birth_certificate_path: { type: String, default: null },
    tc_document_path: { type: String, default: null },
    marksheet_path: { type: String, default: null },
    aadhaar_copy_path: { type: String, default: null },
    caste_certificate_path: { type: String, default: null },
    medical_certificate_path: { type: String, default: null },
    migration_certificate_path: { type: String, default: null },
    father_photo_path: { type: String, default: null },
    mother_photo_path: { type: String, default: null },

    // Workflow
    status: {
      type: String,
      required: true,
      default: 'pending',
      enum: ['pending', 'under_review', 'approved', 'rejected', 'waitlisted'],
      index: true,
    },

    admission_fee_paid: { type: String, default: 'No' },
    admission_fee_amount: { type: Number, default: null },
    remarks: { type: String, default: null },
    rejection_reason: { type: String, default: null },

    reviewed_by: { type: String, default: null },
    reviewed_date: { type: Date, default: null },

    // Link created Student (optional, for future use)
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null, index: true },
  },
  { timestamps: true }
);

admissionApplicationSchema.index({ application_no: 1, student_first_name: 1, student_last_name: 1 });

module.exports = mongoose.model('AdmissionApplication', admissionApplicationSchema);

