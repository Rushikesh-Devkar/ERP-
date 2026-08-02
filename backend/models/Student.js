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
  erpAccess: { type: Boolean, default: false },
  // ── Normalized fields (additive, backward-compatible) ────────────────────
  // classId: ObjectId reference to the normalized Class document
  classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', default: null },
  // sectionObjectId: ObjectId reference to the normalized Section document
  sectionObjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', default: null },
  // section: human-readable section name (e.g. "A"). Kept as string for
  // compatibility but now treated as a real section name.
  section: { type: String, default: '' },
  // rollNumber: normalized numeric/string roll number (mirrors rollNo for
  // new systems that prefer this naming). Kept optional to avoid breaking
  // existing unique index on rollNo.
  rollNumber: { type: String, default: '' },
  // academicYear: e.g. "2025-2026"
  academicYear: { type: String, default: '' }
}, {
  timestamps: true
});

// Helper virtual: normalized name for the student
studentSchema.virtual('displayName').get(function () {
  return (this.userId && this.userId.name) || '';
});

// Index on normalized class/section for fast attendance/lookups
studentSchema.index({ classId: 1, sectionObjectId: 1 });
studentSchema.index({ classId: 1, section: 1 });
studentSchema.index({ academicYear: 1 });

studentSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Student', studentSchema);

