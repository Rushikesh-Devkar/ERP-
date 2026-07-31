const mongoose = require('mongoose');

const leaveHistorySchema = new mongoose.Schema(
  {
    leaveRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'LeaveRequest', required: true },

    actorRole: { type: String, enum: ['admin'], default: 'admin' },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, default: '' },

    actionTaken: { type: String, required: true },
    remarks: { type: String, default: '' },

    // Optional fields
    fromDate: { type: Date, default: null },
    toDate: { type: Date, default: null },

    // Audit timestamps handled via timestamps
  },
  { timestamps: true }
);

leaveHistorySchema.index({ leaveRequestId: 1, createdAt: -1 });

module.exports = mongoose.model('LeaveHistory', leaveHistorySchema);

