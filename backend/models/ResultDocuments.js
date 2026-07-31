const mongoose = require('mongoose');

const resultDocumentsSchema = new mongoose.Schema(
  {
    resultUploadId: { type: mongoose.Schema.Types.ObjectId, ref: 'ResultUploads', required: true, index: true },
    studentResultId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentResults', index: true },

    originalFileName: { type: String, required: true },
    storedFilePath: { type: String, required: true },
    storedFileName: { type: String, required: true },
    mimeType: { type: String, default: 'application/pdf' },

    admissionNumber: { type: String, default: '' },
    rollNo: { type: String, default: '' },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },

    versionNumber: { type: Number, default: 1, index: true },
    isCurrent: { type: Boolean, default: true, index: true },

    // optional extracted from filename
    tags: [{ type: String }],
  },
  { timestamps: true }
);

resultDocumentsSchema.index({ studentId: 1, resultUploadId: 1 });

module.exports = mongoose.model('ResultDocuments', resultDocumentsSchema);

