const mongoose = require('mongoose');

const resultUploadsSchema = new mongoose.Schema(
  {
    academicYear: { type: String, required: true, index: true },
    examId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
    examName: { type: String, default: '' },

    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true, index: true },
    className: { type: String, default: '' },

    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', required: true, index: true },
    sectionName: { type: String, default: '' },

    uploadedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },

    status: {
      type: String,
      enum: ['published', 'pending'],
      default: 'published',
      index: true,
    },

    // maps filename -> parsed keys and/or student
    parsedFiles: [{
      fileName: String,
      admissionNumber: String,
      rollNo: String,
      studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
      matched: { type: Boolean, default: false },
      matchedReason: String,
    }],
  },
  { timestamps: true }
);

resultUploadsSchema.index({ academicYear: 1, examId: 1, classId: 1, sectionId: 1 });

module.exports = mongoose.model('ResultUploads', resultUploadsSchema);

