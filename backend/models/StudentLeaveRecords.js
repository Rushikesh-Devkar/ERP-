const mongoose = require('mongoose');

const studentLeaveRecordSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, unique: true },

    // Snapshot (best-effort)
    admissionNumber: { type: String, default: '' },
    studentName: { type: String, default: '' },
    className: { type: String, default: '' },
    sectionName: { type: String, default: '' },

    // Summary
    totalLeaveTaken: { type: Number, default: 0 },
    approvedLeave: { type: Number, default: 0 },
    rejectedLeave: { type: Number, default: 0 },
    pendingLeave: { type: Number, default: 0 },

    attendancePercentage: { type: Number, default: 0 },

    lastSyncedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('StudentLeaveRecords', studentLeaveRecordSchema);

