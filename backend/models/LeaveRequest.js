// Leave Request Model (Enterprise) - Extended
const mongoose = require('mongoose');

const leaveRequestSchema = new mongoose.Schema(
  {
    requestedByRole: { type: String, enum: ['student', 'staff'], required: true },

    // Student flow
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    teacherStaffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },

    // Staff flow
    staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },

    // Common
    requestedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    reason: { type: String, required: true },
    leaveType: {
      type: String,
      enum: ['Casual Leave', 'Sick Leave', 'Emergency Leave', 'Medical Leave', 'Maternity/Paternity Leave', 'Official Duty', 'Half Day', 'Other'],
      default: 'Casual Leave',
    },

    fromDate: { type: Date, required: true },
    toDate: { type: Date, required: true },
    numberOfDays: { type: Number, default: 1 },

    // Extended fields
    emergencyContact: { type: String, default: '' },
    priority: { type: String, enum: ['Low', 'Medium', 'High', 'Urgent'], default: 'Medium' },
    remarks: { type: String, default: '' },
    supportingDocument: { type: String, default: '' },
    supportingDocumentName: { type: String, default: '' },

    // Admin fields
    adminRemarks: { type: String, default: '' },
    rejectionReason: { type: String, default: '' },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },

    // Notification tracking
    isNotifiedToAdmin: { type: Boolean, default: false },

    status: {
      type: String,
      enum: [
        'pending',
        'pending_teacher',
        'teacher_approved_pending_principal',
        'teacher_rejected',
        'pending_principal',
        'approved',
        'rejected',
        'cancelled',
      ],
      default: 'pending',
    },

    teacherDecision: {
      status: { type: String, enum: ['approved', 'rejected', 'forwarded_principal'], default: null },
      decidedByStaffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', default: null },
      decidedAt: { type: Date, default: null },
      note: { type: String, default: '' },
    },

    principalDecision: {
      status: { type: String, enum: ['approved', 'rejected'], default: null },
      decidedByPrincipalId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      decidedAt: { type: Date, default: null },
      note: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

leaveRequestSchema.index({ staffId: 1, createdAt: -1 });
leaveRequestSchema.index({ requestedByUserId: 1, status: 1 });
leaveRequestSchema.index({ fromDate: 1, toDate: 1 });

module.exports = mongoose.model('LeaveRequest', leaveRequestSchema);


