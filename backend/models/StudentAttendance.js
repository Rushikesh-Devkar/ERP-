const mongoose = require('mongoose');

const studentAttendanceEntrySchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    status: {
      type: String,
      enum: [
        'Present',
        'Absent',
        'Late',
        'Half Day',
        'Medical Leave',
        'Approved Leave',
        'Holiday',
        'Leave',
      ],
      required: true,
      index: true,
    },

    // Optional additional details
    attendanceTime: { type: Date, default: null },
    markedByTeacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: false },
  },
  { _id: false }
);

const studentAttendanceSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true, index: true },

    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true, index: true },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', required: true, index: true },

    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },

    markedByStaffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: false },

    entries: { type: [studentAttendanceEntrySchema], default: [] },

    audit: { type: mongoose.Schema.Types.Mixed, default: {} },

    // ── Additive fields for Teacher Classroom module (backward compatible) ──
    // Reference to the teacher-managed class record (TeacherClass)
    teacherClassId: { type: mongoose.Schema.Types.ObjectId, ref: 'TeacherClass', default: null },
    // Teacher who took the attendance
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
    teacherName: { type: String, default: '' },
    // Snapshot of class/section/subject names for search & display
    className: { type: String, default: '' },
    sectionName: { type: String, default: '' },
    subjectName: { type: String, default: '' },
    // Academic year e.g. "2025-2026"
    academicYear: { type: String, default: '' },
    // Normalized attendance date string (YYYY-MM-DD) for quick search
    attendanceDate: { type: String, default: '' },
    // Per-date rollup of statuses for quick dashboard summaries
    attendanceStatus: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

studentAttendanceSchema.index({ date: 1, classId: 1, sectionId: 1, subjectId: 1 }, { unique: true, sparse: true });
studentAttendanceSchema.index({ teacherId: 1, date: -1 });
studentAttendanceSchema.index({ teacherClassId: 1, date: -1 });
studentAttendanceSchema.index({ attendanceDate: 1 });
studentAttendanceSchema.index({ academicYear: 1 });

module.exports = mongoose.model('StudentAttendance', studentAttendanceSchema);

