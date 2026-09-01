const mongoose = require('mongoose');

const StaffMessage = require('../models/StaffMessage');
const StaffMessageReply = require('../models/StaffMessageReply');
const Notification = require('../models/Notification');
const User = require('../models/User');
const Staff = require('../models/Staff');

function isValidId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

function formatMessage(m) {
  return {
    id: m._id,
    subject: m.subject,
    content: m.content,
    audienceType: m.audienceType,
    senderId: m.senderId?._id || m.senderId,
    senderName: m.senderId?.name || 'Unknown',
    senderRole: m.senderRole,
    targetUserIds: m.targetUserIds || [],
    createdAt: m.createdAt,
  };
}

function formatReply(r) {
  return {
    id: r._id,
    senderRole: r.senderRole,
    senderName: r.senderUserId?.name || (r.senderRole === 'admin' ? 'School Admin' : 'Staff'),
    senderUserId: r.senderUserId?._id || r.senderUserId,
    message: r.message,
    createdAt: r.createdAt,
  };
}


/*
|--------------------------------------------------------------------------
| COMPOSE
|--------------------------------------------------------------------------
| POST /api/messages
| Body: { subject, content, audienceType: 'all_staff'|'admin'|'specific',
|         targetUserIds: [] }
|--------------------------------------------------------------------------
*/

exports.composeMessage = async (req, res) => {
  try {
    const { subject = '', content, audienceType, targetUserIds = [] } = req.body;
    const senderId = req.user.userId;
    const senderRole = req.user.role;

    if (!content || !content.trim()) {
      return res.status(400).json({ message: 'Message content is required' });
    }
    if (!['all_staff', 'admin', 'specific'].includes(audienceType)) {
      return res.status(400).json({ message: 'audienceType must be all_staff, admin, or specific' });
    }
    if (audienceType === 'specific' && (!Array.isArray(targetUserIds) || !targetUserIds.length)) {
      return res.status(400).json({ message: 'Please select at least one recipient' });
    }

    const staffMessage = await StaffMessage.create({
      senderId,
      senderRole,
      subject: subject.trim(),
      content: content.trim(),
      audienceType,
      targetUserIds: audienceType === 'specific' ? targetUserIds : [],
    });

    // ── Work out who gets notified ──────────────────────────────────────
    let recipientUserIds = [];

    if (audienceType === 'all_staff') {
      const staffDocs = await Staff.find({}).select('userId').lean();
      recipientUserIds = staffDocs.map((s) => s.userId).filter(Boolean).filter((id) => String(id) !== String(senderId));
    } else if (audienceType === 'admin') {
      const admins = await User.find({ role: 'admin' }).select('_id').lean();
      recipientUserIds = admins.map((a) => a._id).filter((id) => String(id) !== String(senderId));
    } else {
      recipientUserIds = targetUserIds.filter((id) => String(id) !== String(senderId));
    }

    if (recipientUserIds.length) {
      const senderUser = await User.findById(senderId).select('name').lean();
      const preview = `${senderUser?.name || 'Someone'}: ${subject ? subject + ' — ' : ''}${content}`.slice(0, 300);

      await Notification.insertMany(
        recipientUserIds.map((uid) => ({
          userId: uid,
          senderId,
          type: 'staff_message',
          entityRef: { type: 'StaffMessage', id: staffMessage._id },
          message: preview,
          status: 'unread',
          priority: 'Medium',
          metadata: { messageId: staffMessage._id, audienceType },
        }))
      ).catch((err) => console.warn('StaffMessage notification fan-out error:', err.message));
    }

    res.status(201).json({
      ...formatMessage(await StaffMessage.findById(staffMessage._id)),
      notifiedCount: recipientUserIds.length,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};


/*
|--------------------------------------------------------------------------
| LISTS
|--------------------------------------------------------------------------
*/

// GET /api/messages/sent - messages I composed
exports.getSentMessages = async (req, res) => {
  try {
    const messages = await StaffMessage.find({ senderId: req.user.userId })
      .populate('senderId', 'name')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ messages: messages.map(formatMessage) });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// GET /api/messages/received - messages addressed to me
exports.getReceivedMessages = async (req, res) => {
  try {
    const userId = req.user.userId;
    const role = req.user.role;

    const orConditions = [
      { audienceType: 'specific', targetUserIds: userId },
    ];

    if (role === 'staff') {
      orConditions.push({ audienceType: 'all_staff', senderId: { $ne: userId } });
    }
    if (role === 'admin') {
      orConditions.push({ audienceType: 'admin', senderId: { $ne: userId } });
    }

    const messages = await StaffMessage.find({ $or: orConditions })
      .populate('senderId', 'name')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ messages: messages.map(formatMessage) });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// GET /api/messages/:id - single message detail
exports.getMessageDetail = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid message ID' });

    const message = await StaffMessage.findById(id).populate('senderId', 'name').lean();
    if (!message) return res.status(404).json({ message: 'Message not found' });

    res.json(formatMessage(message));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};


/*
|--------------------------------------------------------------------------
| THREADS (view + reply)
|--------------------------------------------------------------------------
*/

// GET /api/messages/:id/thread?otherPartyUserId=X
//
// - If the requester IS the sender of the message: otherPartyUserId is
//   required (which recipient's thread to view) UNLESS the message's
//   audienceType is 'admin', in which case the shared admin thread is used.
// - If the requester is a RECIPIENT: otherPartyUserId is optional and
//   defaults to their own thread automatically.
exports.getThread = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid message ID' });

    const message = await StaffMessage.findById(id).lean();
    if (!message) return res.status(404).json({ message: 'Message not found' });

    const userId = req.user.userId;
    const isSender = String(message.senderId) === String(userId);

    let query = { messageId: id };

    if (message.audienceType === 'admin') {
      query.isAdminThread = true;
    } else if (isSender) {
      const otherPartyUserId = req.query.otherPartyUserId;
      if (!otherPartyUserId || !isValidId(otherPartyUserId)) {
        return res.status(400).json({ message: 'otherPartyUserId is required to view a recipient thread' });
      }
      query.threadUserId = otherPartyUserId;
    } else {
      query.threadUserId = userId;
    }

    const replies = await StaffMessageReply.find(query)
      .populate('senderUserId', 'name')
      .sort({ createdAt: 1 })
      .lean();

    res.json({ replies: replies.map(formatReply) });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// POST /api/messages/:id/thread  { message, otherPartyUserId? }
exports.postReply = async (req, res) => {
  try {
    const { id } = req.params;
    const text = String(req.body?.message || '').trim();
    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid message ID' });
    if (!text) return res.status(400).json({ message: 'Message is required' });

    const parent = await StaffMessage.findById(id).lean();
    if (!parent) return res.status(404).json({ message: 'Message not found' });

    const userId = req.user.userId;
    const role = req.user.role;
    const isSender = String(parent.senderId) === String(userId);

    let threadUserId = null;
    let isAdminThread = false;
    let notifyUserIds = [];

    if (parent.audienceType === 'admin') {
      isAdminThread = true;
      // Notify the original sender (staff) plus every other admin.
      notifyUserIds = [parent.senderId];
      if (role !== 'admin') {
        // A non-admin can't reply into the shared admin thread.
        return res.status(403).json({ message: 'Only admin can reply here' });
      }
    } else if (isSender) {
      const otherPartyUserId = req.body.otherPartyUserId;
      if (!otherPartyUserId || !isValidId(otherPartyUserId)) {
        return res.status(400).json({ message: 'otherPartyUserId is required' });
      }
      threadUserId = otherPartyUserId;
      notifyUserIds = [otherPartyUserId];
    } else {
      threadUserId = userId;
      notifyUserIds = [parent.senderId];
    }

    const reply = await StaffMessageReply.create({
      messageId: id,
      threadUserId,
      isAdminThread,
      senderUserId: userId,
      senderRole: role,
      message: text,
    });

    try {
      const senderUser = await User.findById(userId).select('name').lean();
      const preview = `${senderUser?.name || 'Someone'} replied${parent.subject ? ' to "' + parent.subject + '"' : ''}: ${text}`.slice(0, 300);

      await Notification.insertMany(
        notifyUserIds.filter((uid) => String(uid) !== String(userId)).map((uid) => ({
          userId: uid,
          senderId: userId,
          type: 'staff_message_reply',
          entityRef: { type: 'StaffMessage', id },
          message: preview,
          status: 'unread',
          priority: 'Medium',
          metadata: { messageId: id, threadUserId: threadUserId || userId },
        }))
      );
    } catch (notifyErr) {
      console.warn('StaffMessage reply notification error:', notifyErr.message);
    }

    const populated = await StaffMessageReply.findById(reply._id).populate('senderUserId', 'name').lean();
    res.status(201).json(formatReply(populated));
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// GET /api/messages/:id/threads - (sender only) list of recipients who replied, for picking a thread
exports.listThreads = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) return res.status(400).json({ message: 'Invalid message ID' });

    const message = await StaffMessage.findById(id).lean();
    if (!message) return res.status(404).json({ message: 'Message not found' });

    if (message.audienceType === 'admin') {
      return res.json({ threads: [{ isAdminThread: true, label: 'Admin' }] });
    }

    const threads = await StaffMessageReply.aggregate([
      { $match: { messageId: new mongoose.Types.ObjectId(id), threadUserId: { $ne: null } } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$threadUserId',
          lastMessage: { $first: '$message' },
          lastAt: { $first: '$createdAt' },
          messageCount: { $sum: 1 },
        },
      },
      { $sort: { lastAt: -1 } },
    ]);

    // Also include recipients who haven't replied yet, if audience is 'specific'.
    let allRecipientIds = threads.map((t) => t._id);
    if (message.audienceType === 'specific') {
      message.targetUserIds.forEach((tid) => {
        if (!allRecipientIds.some((id2) => String(id2) === String(tid))) {
          allRecipientIds.push(tid);
        }
      });
    }

    const users = await User.find({ _id: { $in: allRecipientIds } }).select('name').lean();
    const userMap = new Map(users.map((u) => [String(u._id), u]));
    const threadMap = new Map(threads.map((t) => [String(t._id), t]));

    res.json({
      threads: allRecipientIds.map((uid) => {
        const t = threadMap.get(String(uid));
        return {
          userId: uid,
          name: userMap.get(String(uid))?.name || 'User',
          lastMessage: t?.lastMessage || '(no replies yet)',
          lastAt: t?.lastAt || null,
          messageCount: t?.messageCount || 0,
        };
      }),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// GET /api/messages/directory - people this user can message (for the recipient picker)
exports.getDirectory = async (req, res) => {
  try {
    const staffDocs = await Staff.find({}).populate('userId', 'name role').select('userId fullName designation department').lean();

    const people = staffDocs
      .filter((s) => s.userId && String(s.userId._id) !== String(req.user.userId))
      .map((s) => ({
        userId: s.userId._id,
        name: s.fullName || s.userId.name,
        meta: [s.designation, s.department].filter(Boolean).join(' • '),
        role: 'staff',
      }));

    res.json({ people });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};