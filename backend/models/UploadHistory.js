const mongoose = require('mongoose');

const uploadHistorySchema = new mongoose.Schema(
  {
    resultUploadId: { type: mongoose.Schema.Types.ObjectId, ref: 'ResultUploads', index: true },

    studentResultId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentResults', index: true },

    // When replace happens
    action: { type: String, enum: ['uploaded', 'replaced', 'deleted'], default: 'uploaded', index: true },

    actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    actorName: { type: String, default: '' },

    oldDocumentId: { type: mongoose.Schema.Types.ObjectId, ref: 'ResultDocuments' },
    newDocumentId: { type: mongoose.Schema.Types.ObjectId, ref: 'ResultDocuments' },

    // for UI
    details: { type: Object, default: {} },
  },
  { timestamps: true }
);

module.exports = mongoose.model('UploadHistory', uploadHistorySchema);

