// Notification Model (Enterprise) - Extended
const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    type: {
      type: String,
      enum: [
        'leave_approved',
        'leave_rejected',
        'leave_submitted',
        'leave_cancelled',
        'new_staff_leave_request',
        'document_approved',
        'document_rejected',
        'new_announcement',
        'attendance_alert',
        'fee_due_reminder',
        'class_request_submitted',
'class_request_approved',
'class_request_rejected',
'notice_reply',
'staff_message',
'staff_message_reply',
      ],
      required: true,
    },

    entityRef: {
      type: { type: String, required: true },
      id: { type: mongoose.Schema.Types.ObjectId, required: true },
    },

    message: { type: String, required: true },
    status: { type: String, enum: ['unread', 'read'], default: 'unread' },
    priority: { type: String, enum: ['Low', 'Medium', 'High', 'Urgent'], default: 'Medium' },
    link: { type: String, default: '' },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, status: 1, createdAt: -1 });
notificationSchema.index({ type: 1, createdAt: -1 });
notificationSchema.index({ senderId: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);