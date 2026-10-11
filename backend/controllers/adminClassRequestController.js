const mongoose = require('mongoose');

const TeacherClass = require('../models/TeacherClass');
const Staff = require('../models/Staff');
const Notification = require('../models/Notification');
const TeacherAssignment = require('../models/TeacherAssignment');
/*
|--------------------------------------------------------------------------
| Admin - Class Request Approval Controller
|--------------------------------------------------------------------------
| When a staff/teacher creates a "Teaching Class" (My Classes -> Create New
| Class), it is saved with status: 'Pending', approvalStatus: 'PENDING' and
| a Notification is sent to every admin (see staffClassroomController.js
| createClass). This controller lets the admin review those requests,
| approve them (status -> Active, approvalStatus -> APPROVED) or reject
| them, and notifies the staff member back either way.
|
| Once a class is approved (status: 'Active'), it automatically becomes
| usable across the app - staff can take attendance for it, and it shows
| up in the "Class Result Declaration" module's "My Classes" list
| (classResultController.getMyClasses already reads Active TeacherClass
| records), so no separate data duplication is needed.
|--------------------------------------------------------------------------
*/

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

// ============================================================
// 1. LIST CLASS REQUESTS
// ============================================================
//
// GET /api/admin/class-requests
// Query: ?status=PENDING|APPROVED|REJECTED  (default: PENDING)
//
// ============================================================

exports.listRequests = async (req, res) => {
  try {

    const { status } = req.query;

    const filter = {};

    if (status && status !== 'ALL') {
      const allowed = ['PENDING', 'APPROVED', 'REJECTED'];
      if (!allowed.includes(status)) {
        return res.status(400).json({ message: 'Invalid status filter' });
      }
      filter.approvalStatus = status;
    } else if (!status) {
      // Default: show only pending requests needing action
      filter.approvalStatus = 'PENDING';
    }

    // Archived classes (deleted by staff) should not appear as requests
    filter.status = { $ne: 'Archived' };

    const requests = await TeacherClass.find(filter)
      .populate('teacherId', 'fullName employeeId officialEmail')
      .populate('classId', 'name')
      .populate('sectionId', 'name')
      .populate('subjectId', 'name')
      .sort({ createdAt: -1 })
      .lean();

    const formatted = requests.map((r) => ({
      id: r._id,
      teacherId: r.teacherId?._id || null,
      teacherName: r.teacherId?.fullName || r.teacherName || '',
      employeeId: r.teacherId?.employeeId || '',
      academicYear: r.academicYear,
      className: r.className,
      section: r.section,
      subject: r.subject,
      roomNumber: r.roomNumber,
      period: r.period,
      remarks: r.remarks,
      status: r.status,
      approvalStatus: r.approvalStatus,
      requestedAt: r.createdAt,
      approvedAt: r.approvedAt || null,
      rejectedAt: r.rejectedAt || null,
      rejectionReason: r.rejectionReason || ''
    }));

    return res.json({
      count: formatted.length,
      requests: formatted
    });

  } catch (error) {
    console.error('Admin listRequests error:', error);
    return res.status(500).json({
      message: error.message || 'Unable to load class requests'
    });
  }
};


// ============================================================
// 2. STATS
// ============================================================
//
// GET /api/admin/class-requests/stats
//
// ============================================================

exports.getStats = async (req, res) => {
  try {

    const [pending, approved, rejected] = await Promise.all([
      TeacherClass.countDocuments({ approvalStatus: 'PENDING', status: { $ne: 'Archived' } }),
      TeacherClass.countDocuments({ approvalStatus: 'APPROVED', status: { $ne: 'Archived' } }),
      TeacherClass.countDocuments({ approvalStatus: 'REJECTED', status: { $ne: 'Archived' } })
    ]);

    return res.json({
      pending,
      approved,
      rejected,
      total: pending + approved + rejected
    });

  } catch (error) {
    console.error('Admin getStats error:', error);
    return res.status(500).json({
      message: error.message || 'Unable to load stats'
    });
  }
};


// ============================================================
// 3. APPROVE REQUEST
// ============================================================
//
// POST /api/admin/class-requests/:id/approve
//
// ============================================================

exports.approveRequest = async (req, res) => {
  try {

    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid request ID' });
    }

    const teacherClass = await TeacherClass.findById(id);

    if (!teacherClass) {
      return res.status(404).json({ message: 'Class request not found' });
    }

    if (teacherClass.approvalStatus === 'APPROVED') {
      return res.status(400).json({ message: 'This class is already approved' });
    }

    teacherClass.status = 'Active';
    teacherClass.approvalStatus = 'APPROVED';
    teacherClass.approvedBy = req.user.userId;
    teacherClass.approvedAt = new Date();
    // Clear any previous rejection info in case it was re-submitted
    teacherClass.rejectedBy = null;
    teacherClass.rejectedAt = null;
    teacherClass.rejectionReason = '';

    await teacherClass.save();
    await teacherClass.save();

    // ---- Sync into TeacherAssignment so it shows up under the ----
    // ---- staff member's "My Subjects" page (staff/assignments) ----
    try {
      if (teacherClass.subjectId && teacherClass.classId) {
        await TeacherAssignment.findOneAndUpdate(
          {
            staffId: teacherClass.teacherId,
            subjectId: teacherClass.subjectId,
            classId: teacherClass.classId,
            sectionId: teacherClass.sectionId || null,
          },
          {
            $setOnInsert: {
              staffId: teacherClass.teacherId,
              subjectId: teacherClass.subjectId,
              classId: teacherClass.classId,
              sectionId: teacherClass.sectionId || null,
            },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
      }
    } catch (syncErr) {
      console.warn('TeacherAssignment sync error on class approval:', syncErr.message);
    }

    // ---- Notify the staff member back ----
    // (rest of the function continues as before)
    // ---- Notify the staff member back ----
    try {
      const staff = await Staff.findById(teacherClass.teacherId).select('userId');
      if (staff?.userId) {
        await Notification.create({
          userId: staff.userId,
          senderId: req.user.userId,
          type: 'class_request_approved',
          entityRef: { type: 'TeacherClass', id: teacherClass._id },
          message: `Your class request for ${teacherClass.className} - ${teacherClass.section} (${teacherClass.subject}) has been approved. You now have full access.`,
          status: 'unread',
          priority: 'High',
          link: '/staff-my-classes.html',
          metadata: {
            teacherClassId: teacherClass._id,
            className: teacherClass.className,
            section: teacherClass.section,
            subject: teacherClass.subject
          }
        });
      }
    } catch (notifyErr) {
      console.warn('Approve notification error:', notifyErr.message);
    }

    return res.json({
      success: true,
      message: 'Class request approved successfully',
      requestId: teacherClass._id,
      status: teacherClass.status,
      approvalStatus: teacherClass.approvalStatus
    });

  } catch (error) {
    console.error('Admin approveRequest error:', error);
    return res.status(500).json({
      message: error.message || 'Unable to approve request'
    });
  }
};


// ============================================================
// 4. REJECT REQUEST
// ============================================================
//
// POST /api/admin/class-requests/:id/reject
// Body: { "reason": "..." }
//
// ============================================================

exports.rejectRequest = async (req, res) => {
  try {

    const { id } = req.params;
    const reason = String(req.body?.reason || '').trim();

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid request ID' });
    }

    if (!reason) {
      return res.status(400).json({ message: 'Rejection reason is required' });
    }

    const teacherClass = await TeacherClass.findById(id);

    if (!teacherClass) {
      return res.status(404).json({ message: 'Class request not found' });
    }

    if (teacherClass.approvalStatus === 'APPROVED') {
      return res.status(400).json({ message: 'An already-approved class cannot be rejected. Archive it instead.' });
    }

    teacherClass.status = 'Rejected';
    teacherClass.approvalStatus = 'REJECTED';
    teacherClass.rejectedBy = req.user.userId;
    teacherClass.rejectedAt = new Date();
    teacherClass.rejectionReason = reason;

    await teacherClass.save();

    // ---- Notify the staff member back ----
    try {
      const staff = await Staff.findById(teacherClass.teacherId).select('userId');
      if (staff?.userId) {
        await Notification.create({
          userId: staff.userId,
          senderId: req.user.userId,
          type: 'class_request_rejected',
          entityRef: { type: 'TeacherClass', id: teacherClass._id },
          message: `Your class request for ${teacherClass.className} - ${teacherClass.section} (${teacherClass.subject}) was rejected. Reason: ${reason}`,
          status: 'unread',
          priority: 'High',
          link: '/staff-my-classes.html',
          metadata: {
            teacherClassId: teacherClass._id,
            className: teacherClass.className,
            section: teacherClass.section,
            subject: teacherClass.subject,
            reason
          }
        });
      }
    } catch (notifyErr) {
      console.warn('Reject notification error:', notifyErr.message);
    }

    return res.json({
      success: true,
      message: 'Class request rejected',
      requestId: teacherClass._id,
      status: teacherClass.status,
      approvalStatus: teacherClass.approvalStatus
    });

  } catch (error) {
    console.error('Admin rejectRequest error:', error);
    return res.status(500).json({
      message: error.message || 'Unable to reject request'
    });
  }
};