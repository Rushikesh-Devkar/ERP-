// User Model - Basic user authentication model
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  username: { type: String, trim: true, lowercase: true, unique: true, sparse: true },
  password: {
    type: String,
    required: true,
    minlength: 6
  },
  role: {
    type: String,
    enum: ['student', 'staff', 'principal', 'admin', 'teacher', 'accountant', 'librarian', 'office_staff'],
    required: true
  },
  staffId: { type: mongoose.Schema.Types.ObjectId, ref: 'Staff', unique: true, sparse: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', unique: true, sparse: true },
  status: { type: String, enum: ['Active', 'Inactive', 'Locked'], default: 'Active' },
  accountActive: { type: Boolean, default: true },
  // Existing accounts stay usable after this schema upgrade; provisioning flows
  // explicitly set this to true for newly issued temporary credentials.
  firstLogin: { type: Boolean, default: false },
  forcePasswordReset: { type: Boolean, default: false },
  lastLogin: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, {
  timestamps: true
});

// Hash password before saving
userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

// Compare password method
userSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.isUsable = function() {
  return this.accountActive && this.status === 'Active';
};

// Keep existing bcrypt-based password hashing.
// NOTE: password field name is `password` to match existing controller logic.

module.exports = mongoose.model('User', userSchema);


