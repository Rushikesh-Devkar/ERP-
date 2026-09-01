const mongoose = require('mongoose');

/*
|--------------------------------------------------------------------------
| StaffMessageReply
|--------------------------------------------------------------------------
| A single message inside a conversation thread attached to a StaffMessage.
|
| Threading rule:
|   - If the parent StaffMessage's audienceType === 'admin', ALL replies
|     share ONE thread (isAdminThread: true) -- any admin can see and
|     reply to it, since it was addressed to "admin" collectively.
|   - Otherwise (all_staff broadcast, or specific recipient(s)), each
|     individual recipient gets their OWN private thread with the sender,
|     identified by threadUserId = that recipient's userId.
|--------------------------------------------------------------------------
*/

const staffMessageReplySchema = new mongoose.Schema(
  {
    messageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StaffMessage',
      required: true,
    },

    // Identifies which recipient's private thread this belongs to.
    // Null when isAdminThread is true (shared admin thread instead).
    threadUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    isAdminThread: {
      type: Boolean,
      default: false,
    },

    senderUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    senderRole: {
      type: String,
      enum: ['staff', 'admin'],
      required: true,
    },

    message: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { timestamps: true }
);

staffMessageReplySchema.index({ messageId: 1, threadUserId: 1, createdAt: 1 });
staffMessageReplySchema.index({ messageId: 1, isAdminThread: 1, createdAt: 1 });

module.exports = mongoose.model('StaffMessageReply', staffMessageReplySchema);