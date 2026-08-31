const mongoose = require('mongoose');

const Announcement = require('../models/Announcement');
const NoticeReply = require('../models/NoticeReply');
const Notification = require('../models/Notification');
const User = require('../models/User');

function isValidId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

/*
|--------------------------------------------------------------------------
| Shared helpers
|--------------------------------------------------------------------------
*/

async function getAnnouncementDetail(announcementId) {
  const announcement = await Announcement.findById(announcementId)
    .populate('createdByUserId', 'name email')
    .lean();

  if (!announcement) return null;

  return {
    id: announcement._id,
    title: announcement.title,
    content: announcement.content,
    type: announcement.type,
    audienceRole: announcement.audienceRole,
    senderName: announcement.createdByUserId?.name || 'School Admin',
    createdAt: announcement.createdAt,
  };
}

function formatReply(r) {
  return {
    id: r._id,
    senderRole: r.senderRole,
    senderName: r.senderUserId?.name || (r.senderRole === 'admin' ? 'School Admin' : 'Staff'),
    message: r.message,
    createdAt: r.createdAt,
  };
}


/*
|--------------------------------------------------------------------------
| STAFF SIDE
|--------------------------------------------------------------------------
*/

// GET /api/staff/notices/:id  - full notice content
exports.getNoticeForStaff = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid notice ID' });

    const detail = await getAnnouncementDetail(id);
    if (!detail) return res.status(404).json({ message: 'Notice not found' });

    res.json(detail);
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// GET /api/staff/notices/:id/thread  - this staff member's own conversation
exports.getThreadForStaff = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid notice ID' });

    const staffUserId = req.user.userId;

    const replies = await NoticeReply.find({ announcementId: id, staffUserId })
      .populate('senderUserId', 'name')
      .sort({ createdAt: 1 })
      .lean();

    res.json({ replies: replies.map(formatReply) });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// POST /api/staff/notices/:id/thread  { message }
exports.postReplyFromStaff = async (req, res) => {
  try {
    const { id } = req.params;
    const message = String(req.body?.message || '').trim();

    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid notice ID' });
    if (!message) return res.status(400).json({ message: 'Message is required' });

    const announcement = await Announcement.findById(id).select('title').lean();
    if (!announcement) return res.status(404).json({ message: 'Notice not found' });

    const staffUserId = req.user.userId;

    const reply = await NoticeReply.create({
      announcementId: id,
      staffUserId,
      senderUserId: staffUserId,
      senderRole: 'staff',
      message,
    });

    // Notify every admin that a reply came in.
    try {
      const staffUser = await User.findById(staffUserId).select('name').lean();
      const admins = await User.find({ role: 'admin' }).select('_id').lean();

      if (admins.length) {
        await Notification.insertMany(
          admins.map((a) => ({
            userId: a._id,
            senderId: staffUserId,
            type: 'notice_reply',
            entityRef: { type: 'Announcement', id },
            message: `${staffUser?.name || 'A staff member'} replied to "${announcement.title}": ${message}`.slice(0, 300),
            status: 'unread',
            priority: 'Medium',
            metadata: { announcementId: id, staffUserId },
          }))
        );
      }
    } catch (notifyErr) {
      console.warn('Notice reply notification error:', notifyErr.message);
    }

    const populated = await NoticeReply.findById(reply._id).populate('senderUserId', 'name').lean();
    res.status(201).json(formatReply(populated));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};


/*
|--------------------------------------------------------------------------
| ADMIN SIDE
|--------------------------------------------------------------------------
*/

// GET /api/admin/notices/:id/thread?staffUserId=X  - conversation with one staff member
exports.getThreadForAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const { staffUserId } = req.query;

    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid notice ID' });
    if (!staffUserId || !isValidId(staffUserId)) {
      return res.status(400).json({ message: 'staffUserId query param is required' });
    }

    const replies = await NoticeReply.find({ announcementId: id, staffUserId })
      .populate('senderUserId', 'name')
      .sort({ createdAt: 1 })
      .lean();

    res.json({ replies: replies.map(formatReply) });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// POST /api/admin/notices/:id/thread  { staffUserId, message }
exports.postReplyFromAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const { staffUserId } = req.body;
    const message = String(req.body?.message || '').trim();

    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid notice ID' });
    if (!staffUserId || !isValidId(staffUserId)) {
      return res.status(400).json({ message: 'staffUserId is required' });
    }
    if (!message) return res.status(400).json({ message: 'Message is required' });

    const announcement = await Announcement.findById(id).select('title').lean();
    if (!announcement) return res.status(404).json({ message: 'Notice not found' });

    const adminUserId = req.user.userId;

    const reply = await NoticeReply.create({
      announcementId: id,
      staffUserId,
      senderUserId: adminUserId,
      senderRole: 'admin',
      message,
    });

    // Notify that specific staff member.
    try {
      await Notification.create({
        userId: staffUserId,
        senderId: adminUserId,
        type: 'notice_reply',
        entityRef: { type: 'Announcement', id },
        message: `School Admin replied to "${announcement.title}": ${message}`.slice(0, 300),
        status: 'unread',
        priority: 'Medium',
        metadata: { announcementId: id, staffUserId },
      });
    } catch (notifyErr) {
      console.warn('Admin reply notification error:', notifyErr.message);
    }

    const populated = await NoticeReply.findById(reply._id).populate('senderUserId', 'name').lean();
    res.status(201).json(formatReply(populated));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// GET /api/admin/notices/:id/threads  - list of staff who have replied, for this notice
exports.listThreadsForAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid notice ID' });

    const threads = await NoticeReply.aggregate([
      { $match: { announcementId: new mongoose.Types.ObjectId(id) } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$staffUserId',
          lastMessage: { $first: '$message' },
          lastAt: { $first: '$createdAt' },
          messageCount: { $sum: 1 },
        },
      },
      { $sort: { lastAt: -1 } },
    ]);

    const staffIds = threads.map((t) => t._id);
    const users = await User.find({ _id: { $in: staffIds } }).select('name email').lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));

    res.json({
      threads: threads.map((t) => ({
        staffUserId: t._id,
        staffName: userMap.get(String(t._id))?.name || 'Staff',
        lastMessage: t.lastMessage,
        lastAt: t.lastAt,
        messageCount: t.messageCount,
      })),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};