const mongoose = require('mongoose');

const leaveApprovalSchema = new mongoose.Schema(
  {
    leaveRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'LeaveRequest', required: true },

    adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    adminName: { type: String, default: '' },

    actionTaken: {
      type: String,
      enum: [
        'verify',
        'approve',
        'reject',
        'request_more_information',
        'modify_dates',
        'cancel_approval',
        'reopen_closed',
      ],
      required: true,
    },

    remarks: { type: String, default: '' },

    // For “request more info / verify”
    moreInfoNote: { type: String, default: '' },

    // For approval letter / audit
    decidedAt: { type: Date, default: () => new Date() },

    // Snapshot
    statusAfterAction: { type: String, default: '' },
  },
  { timestamps: true }
);

leaveApprovalSchema.index({ leaveRequestId: 1, decidedAt: -1 });

module.exports = mongoose.model('LeaveApprovals', leaveApprovalSchema);

