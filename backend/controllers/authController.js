// Auth Controller - Handles login and user registration
const User = require('../models/User');
const Student = require('../models/Student');
const Staff = require('../models/Staff');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

// Login function
exports.login = async (req, res) => {
  try {
    const identifier = String(req.body.email || req.body.username || req.body.identifier || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!identifier || !password) {
      return res.status(400).json({ message: 'Email/username and password are required' });
    }
    if (!process.env.JWT_SECRET) {
      console.error('❌ LOGIN: JWT_SECRET is missing in backend/.env');
      return res.status(500).json({ message: 'Server config error: JWT_SECRET missing in .env' });
    }
    if (mongoose.connection.readyState !== 1) {
      console.error('❌ LOGIN: MongoDB is not connected (readyState=' + mongoose.connection.readyState + ')');
      return res.status(503).json({ message: 'Database not connected. Check MongoDB Atlas IP access / MONGODB_URI and restart the server.' });
    }

    const user = await User.findOne({ $or: [{ email: identifier }, { username: identifier }] });
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }
    if (!user.isUsable()) return res.status(403).json({ message: 'This ERP account is inactive or locked' });

    // Build JWT payload with role-specific data
    const payload = { userId: user._id, role: user.role };
    let userData = { id: user._id, name: user.name, role: user.role };

    if (user.role === 'student') {
      const student = await Student.findOne({ userId: user._id })
        .populate('userId', 'name email');
      if (student) {
        payload.studentId = student._id;
        payload.class = student.class;
        payload.rollNo = student.rollNo;
        // If section is stored, include it
        if (student.section) payload.section = student.section;

        userData.studentId = student._id;
        userData.class = student.class;
        userData.rollNo = student.rollNo;
        userData.section = student.section || '';
      }
    } else if (user.role === 'staff' || user.role === 'teacher') {
      const staff = await Staff.findOne({ userId: user._id });
      if (staff) {
        payload.staffId = staff._id;
        payload.name = staff.fullName || staff.firstName || user.name;
        payload.employeeId = staff.employeeId;
        payload.department = staff.department;
        payload.designation = staff.designation;
        payload.subject = staff.subject;

        userData.staffId = staff._id;
        userData.name = staff.fullName || staff.firstName || user.name;
        userData.employeeId = staff.employeeId;
        userData.department = staff.department;
        userData.designation = staff.designation;
        userData.subject = staff.subject;
      }
    }

    // Create JWT token
    const token = jwt.sign(
      payload,
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    user.lastLogin = new Date();
    await user.save();
    res.json({
      success: true,
      token,
      user: { ...userData, firstLogin: user.firstLogin, forcePasswordReset: user.forcePasswordReset }
    });
  } catch (error) {
    console.error('❌ LOGIN ERROR:', error);
    res.status(500).json({ message: 'Server error: ' + (error.message || 'unknown') });
  }
};

exports.changeTemporaryPassword = async (req, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    if (!currentPassword || !newPassword || newPassword.length < 8 || newPassword !== confirmPassword) {
      return res.status(400).json({ message: 'Provide the current password and matching new password of at least 8 characters' });
    }
    const user = await User.findById(req.user.userId);
    if (!user || !(await user.comparePassword(currentPassword))) return res.status(401).json({ message: 'Current password is incorrect' });
    user.password = newPassword;
    user.firstLogin = false;
    user.forcePasswordReset = false;
    await user.save();
    res.json({ success: true, message: 'Password changed successfully' });
  } catch (error) { res.status(500).json({ message: 'Server error' }); }
};

// Register function (for admin use)
exports.register = async (req, res) => {
  try {
    const { name, email, password, role } = req.body;
    
    // Check if user exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'User already exists' });
    }

    // Create new user
    const user = new User({ name, email, password, role });
    await user.save();

    res.status(201).json({ 
      success: true, 
      message: 'User created successfully',
      user: { id: user._id, name, email, role }
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};