const mongoose = require('mongoose');

const staffLeaveRecordSchema = new mongoose.Schema(
  {
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', required: true, unique: true },

    // Staff profile snapshot (best-effort)
    employeeId: { type: String, default: '' },
    name: { type: String, default: '' },
    department: { type: String, default: '' },
    designation: { type: String, default: '' },

    // Entitlements
    totalLeaveEntitlement: { type: Number, default: 0 },
    casualLeave: { type: Number, default: 0 },
    sickLeave: { type: Number, default: 0 },
    earnedLeave: { type: Number, default: 0 },
    maternityPaternityLeave: { type: Number, default: 0 },
    specialLeave: { type: Number, default: 0 },

    // Usage / remaining
    leavesUsed: { type: Number, default: 0 },
    leavesRemaining: { type: Number, default: 0 },
    leaveWithoutPay: { type: Number, default: 0 },

    // Attendance summary
    workingDays: { type: Number, default: 0 },
    presentDays: { type: Number, default: 0 },
    absentDays: { type: Number, default: 0 },
    attendancePercentage: { type: Number, default: 0 },

    // Helper totals for quick UI
    lastSyncedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('StaffLeaveRecords', staffLeaveRecordSchema);

