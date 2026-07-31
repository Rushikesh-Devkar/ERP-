// Student Model - Extends User model
const mongoose = require('mongoose');

const studentSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    unique: true,
    sparse: true,
    default: null
  },
  class: {
    type: String,
    required: true
  },
  rollNo: {
    type: String,
    required: true,
    unique: true
  },
  parentName: {
    type: String,
    required: true
  },
  sectionId: { type: String, default: '' },
  admissionNumber: { type: String, unique: true, sparse: true },
  profilePhoto: { type: String, default: '' },
  erpAccess: { type: Boolean, default: false }
}, {
  timestamps: true
});


module.exports = mongoose.model('Student', studentSchema);


