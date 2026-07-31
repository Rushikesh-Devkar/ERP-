// Announcement Controller - Public/role-filtered announcements
const Announcement = require('../models/Announcement');
const Class = require('../models/Class');

// GET /api/announcements - Get announcements (filtered by student's class if role=student)
exports.getAnnouncements = async (req, res) => {
  try {
    const query = {
      $or: [
        { audienceRole: 'all' },
        { audienceRole: 'student' }
      ]
    };

    // If student is logged in, also fetch class-specific announcements
    if (req.user && req.user.role === 'student' && req.user.class) {
      const classDoc = await Class.findOne({ name: req.user.class });
      if (classDoc) {
        query.$or.push({ targetClassId: classDoc._id });
      }
    }

    const announcements = await Announcement.find(query)
      .sort({ createdAt: -1 })
      .limit(20)
      .populate('createdByUserId', 'name')
      .lean();

    const mapped = announcements.map(a => ({
      _id: a._id,
      title: a.title,
      content: a.content,
      type: a.type || 'Notice',
      createdBy: a.createdByUserId?.name || 'Admin',
      createdAt: a.createdAt,
      audienceRole: a.audienceRole
    }));

    res.json({ announcements: mapped });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

// POST /api/announcements - Create announcement (admin/principal only)
exports.createAnnouncement = async (req, res) => {
  try {
    const { title, content, type, audienceRole, targetClassId, targetSectionId } = req.body;

    if (!title || !content) {
      return res.status(400).json({ message: 'title and content are required' });
    }

    const announcement = new Announcement({
      createdByUserId: req.user.userId,
      title,
      content,
      type: type || 'Notice',
      audienceRole: audienceRole || 'all',
      targetClassId: targetClassId || null,
      targetSectionId: targetSectionId || null
    });

    await announcement.save();
    res.status(201).json({ message: 'Announcement created', announcement });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Server error' });
  }
};

