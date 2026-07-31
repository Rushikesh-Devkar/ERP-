// Fees Model
const mongoose = require('mongoose');

const feesSchema = new mongoose.Schema({
  studentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Student',
    required: true,
    unique: true
  },
  totalFees: {
    type: Number,
    required: true
  },
  paidFees: {
    type: Number,
    default: 0
  },
  dueFees: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true
});

// Pre-save middleware: compute dueFees before saving
feesSchema.pre('save', function(next) {
  this.dueFees = this.totalFees - this.paidFees;
  next();
});

// Pre-findOneAndUpdate middleware: compute dueFees before upsert
feesSchema.pre('findOneAndUpdate', function(next) {
  const update = this.getUpdate();
  if (update && update.$set) {
    const { totalFees, paidFees } = update.$set;
    if (totalFees !== undefined) {
      const paid = paidFees !== undefined ? paidFees : 0;
      update.$set.dueFees = totalFees - paid;
    }
  } else if (update && update.totalFees !== undefined) {
    const paid = update.paidFees !== undefined ? update.paidFees : 0;
    update.dueFees = update.totalFees - paid;
  }
  next();
});

module.exports = mongoose.model('Fees', feesSchema);

