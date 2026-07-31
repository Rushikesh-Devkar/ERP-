const mongoose = require('mongoose');

const studentResultsSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, index: true },

    academicYear: { type: String, required: true, index: true },

    examId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
    examName: { type: String, default: '' },

    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true, index: true },
    className: { type: String, default: '' },

    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', required: true, index: true },
    sectionName: { type: String, default: '' },

    resultStatus: {
      type: String,
      enum: ['pass', 'fail', 'pending'],
      default: 'pending',
      index: true,
    },

    percentage: { type: Number, default: null },
    grade: { type: String, default: '' },

    currentDocumentId: { type: mongoose.Schema.Types.ObjectId, ref: 'ResultDocuments' },
    publishedAt: { type: Date, default: null },

    // quick denorm for search UI
    admissionNumber: { type: String, default: '' },
    rollNo: { type: String, default: '' },
  },
  { timestamps: true }
);

studentResultsSchema.index({ studentId: 1, examId: 1, academicYear: 1, classId: 1, sectionId: 1 }, { unique: false });

module.exports = mongoose.model('StudentResults', studentResultsSchema);

