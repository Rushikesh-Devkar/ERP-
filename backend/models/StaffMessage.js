const mongoose = require('mongoose');

/*
|--------------------------------------------------------------------------
| StaffMessage
|--------------------------------------------------------------------------
| A message any staff member (or admin) can compose and send to:
|   - 'all_staff'  -> every staff member (except the sender)
|   - 'admin'      -> every admin (shared inbox, any admin can reply)
|   - 'specific'   -> one or more chosen people (targetUserIds)
|--------------------------------------------------------------------------
*/

const staffMessageSchema = new mongoose.Schema(
  {
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    senderRole: {
      type: String,
      enum: ['staff', 'admin'],
      required: true,
    },

    subject: {
      type: String,
      trim: true,
      default: '',
    },

    content: {
      type: String,
      required: true,
      trim: true,
    },

    audienceType: {
      type: String,
      enum: ['all_staff', 'admin', 'specific'],
      required: true,
    },

    // Only used when audienceType === 'specific'
    targetUserIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model('StaffMessage', staffMessageSchema);