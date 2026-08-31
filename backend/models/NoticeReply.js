const mongoose = require('mongoose');

/*
|--------------------------------------------------------------------------
| NoticeReply
|--------------------------------------------------------------------------
| A notice sent by admin can go to many staff at once ("All Staff"), so
| replies can't just be grouped by announcementId alone -- each staff
| member gets their OWN private conversation thread with admin about
| that notice. A thread is uniquely identified by
| (announcementId, staffUserId).
|--------------------------------------------------------------------------
*/

const noticeReplySchema = new mongoose.Schema(
  {
    announcementId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Announcement',
      required: true,
    },

    // Identifies WHICH staff member's thread this belongs to, regardless
    // of who actually sent this particular message (staff or admin).
    staffUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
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

noticeReplySchema.index({ announcementId: 1, staffUserId: 1, createdAt: 1 });

module.exports = mongoose.model('NoticeReply', noticeReplySchema);