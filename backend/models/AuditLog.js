// AuditLog Model - Tracks destructive admin actions & workflow audits
const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: [
        'delete_student',
        'delete_staff',
        'result_saved_draft',
        'result_submitted',
        'result_reviewed',
        'result_under_review',
        'result_approved',
        'result_rejected',
        'result_sent_back',
        'result_declared',
        'result_reopened',
        'other'
      ],
      default: 'delete_student',
      index: true,
    },

    // Student identity (snapshot before deletion for audit trail)
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    studentName: { type: String, default: '' },
    admissionNumber: { type: String, default: '' },
    rollNo: { type: String, default: '' },
    className: { type: String, default: '' },
    sectionName: { type: String, default: '' },

    // Who performed the action
    deletedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deletedByName: { type: String, default: '' },
    deletedByEmail: { type: String, default: '' },

    // Optional reason supplied
    reason: { type: String, default: '' },

    // Summary details
    details: { type: mongoose.Schema.Types.Mixed, default: {} },

    // Timestamp
    deletedAt: { type: Date, default: Date.now, index: true },
    resultId: { type: mongoose.Schema.Types.ObjectId, ref: 'ResultSubmission', default: null, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    role: { type: String, default: '' },
  },
  { timestamps: true }
);

auditLogSchema.index({ studentId: 1, deletedAt: -1 });
auditLogSchema.index({ deletedByUserId: 1, deletedAt: -1 });
auditLogSchema.index({ resultId: 1, createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
