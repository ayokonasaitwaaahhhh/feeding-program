const mongoose = require('mongoose');

const cycleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    followUpEveryDays: { type: Number, default: 30, min: 7 },
    isActive: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Cycle', cycleSchema);