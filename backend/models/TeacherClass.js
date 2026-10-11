// TeacherClass Model - Teacher-managed Teaching Classes
//
// Teachers create their own teaching classes (sections) and manage the
// roster of existing ERP students. Attendance for these classes is stored
// in the shared StudentAttendance collection so that:
//   - Staff Dashboard reads it (history, statistics)
//   - Student Dashboard resolves it automatically
//   - Admin Dashboard monitors it
//
// IMPORTANT BUSINESS RULE:
//   Teachers CANNOT create students. They can only link already-admitted
//   ERP student _ids into `students[]`.

const mongoose = require('mongoose');

const teacherClassSchema = new mongoose.Schema(
  {
    // Owner teacher (Staff)
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },

    // Academic year e.g. "2025-2026"
    academicYear: { type: String, required: true, trim: true, default: '' },

    // Human-readable identifiers
    className: { type: String, required: true, trim: true },
    section: { type: String, required: true, trim: true, default: 'A' },
    subject: { type: String, required: true, trim: true, default: '' },

    // Room / period / remarks
    roomNumber: { type: String, trim: true, default: '' },
    period: { type: String, trim: true, default: '' },
    remarks: { type: String, trim: true, default: '' },

    // ── Normalized references (best-effort master data linkage) ───────────
    // optional links to the master Class / Section / Subject docs
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },

    // Roster of already-admitted ERP students
    students: [
      {
        studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
        addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
        addedAt: { type: Date, default: Date.now },
      },
    ],

    // Teacher's own snapshot at creation (for display/search without joins)
        // Teacher's own snapshot at creation (for display/search without joins)
    teacherName: { type: String, trim: true, default: '' },

    // ── Class Teacher for this class+section (MANDATORY) ───────────────────
    // Whoever is Class Teacher of this className+section reviews/approves
    // attendance taken by other subject teachers before students see it.
    classTeacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
    classTeacherName: { type: String, trim: true, default: '' },
    status: {
  type: String,
  enum: ['Pending', 'Active', 'Rejected', 'Archived'],
  default: 'Pending',
  index: true,
},

approvalStatus: {
  type: String,
  enum: ['PENDING', 'APPROVED', 'REJECTED'],
  default: 'PENDING',
  index: true,
},

approvedBy: {
  type: mongoose.Schema.Types.ObjectId,
  ref: 'User',
  default: null,
},

approvedAt: {
  type: Date,
  default: null,
},

rejectedBy: {
  type: mongoose.Schema.Types.ObjectId,
  ref: 'User',
  default: null,
},

rejectedAt: {
  type: Date,
  default: null,
},

rejectionReason: {
  type: String,
  trim: true,
  default: '',
},
  },
  { timestamps: true }
);

// One teacher can only have one teaching class for (academicYear,className,section,subject)
teacherClassSchema.index(
  { teacherId: 1, academicYear: 1, className: 1, section: 1, subject: 1 },
  { unique: true }
);

// Ensure no duplicate student roster entries per class
teacherClassSchema.index({ 'students.studentId': 1 });

module.exports = mongoose.model('TeacherClass', teacherClassSchema);

