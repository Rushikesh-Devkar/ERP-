const mongoose = require('mongoose');

const entrySchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  rollNo: { type: String, default: '' },
  admissionNumber: { type: String, default: '' },
  studentName: { type: String, default: '' },
  marksObtained: { type: Number, min: 0, required: true },
  maximumMarks: { type: Number, min: 1, required: true },
  percentage: { type: Number, required: true },
  grade: { type: String, required: true },
  resultStatus: { type: String, enum: ['PASS', 'FAIL'], required: true },
  remarks: { type: String, default: '' },
}, { _id: false });

const resultSubmissionSchema = new mongoose.Schema({
  academicYear: { type: String, required: true, trim: true, index: true },
  examId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true, index: true },
  sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', required: true, index: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
  teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  entries: { type: [entrySchema], default: [] },
  status: {
    type: String,
    enum: [
      'DRAFT',
      'SUBMITTED',
      'PENDING_APPROVAL',
      'UNDER_REVIEW',
      'APPROVED',
      'REJECTED',
      'SENT_BACK',
      'DECLARED',
      'PUBLISHED'
    ],
    default: 'DRAFT',
    index: true,
  },
  submittedAt: { type: Date, default: null },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  approvedAt: { type: Date, default: null },
  declaredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  declaredAt: { type: Date, default: null },
  reopenedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reopenedAt: { type: Date, default: null },
  rejectionReason: { type: String, default: '' },
  sendBackReason: { type: String, default: '' },
  // Summary metrics
  totalStudents: { type: Number, default: 0 },
  passedStudents: { type: Number, default: 0 },
  failedStudents: { type: Number, default: 0 },
  averagePercentage: { type: Number, default: 0 },
  highestMarks: { type: Number, default: 0 },
  lowestMarks: { type: Number, default: 0 },
}, { timestamps: true });

resultSubmissionSchema.index(
  { academicYear: 1, examId: 1, classId: 1, sectionId: 1, subjectId: 1, teacherId: 1 },
  { unique: true }
);

module.exports = mongoose.model('ResultSubmission', resultSubmissionSchema);

