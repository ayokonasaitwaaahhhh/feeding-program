const mongoose = require('mongoose');
const { calcAge, calcBmi, classifyBmi } = require('../utils/nutrition');

const STATUSES = ['Severely Wasted', 'Wasted', 'Normal', 'Overweight', 'Obese'];

const measurementSchema = new mongoose.Schema({
  date: { type: Date, default: Date.now },
  weightKg: Number,
  heightCm: Number,
  kind: { type: String, enum: ['Baseline', 'Follow-up', 'Endline', 'Regular'], default: 'Regular' },
});

const beneficiarySchema = new mongoose.Schema(
  {
    lrn: { type: String, trim: true, unique: true, sparse: true },
    lastName: { type: String, required: true, trim: true },
    firstName: { type: String, required: true, trim: true },
    sex: { type: String, enum: ['Male', 'Female'], required: true },
    birthdate: { type: Date, required: true },
    section: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', required: true },
    guardianName: { type: String, trim: true },
    guardianContact: { type: String, trim: true },
    allergies: { type: String, trim: true },
    notes: { type: String, trim: true },
    avatar: { type: String, default: '🐻' },
    photo: { type: mongoose.Schema.Types.ObjectId, ref: 'Photo' },
    photoConsent: { type: Boolean, default: false },
    weightKg: Number,
    heightCm: Number,
    bmi: Number,
    nutritionalStatus: {
      type: String,
      enum: ['Not Assessed', ...STATUSES],
      default: 'Not Assessed',
    },
    targetStatus: { type: String, enum: STATUSES, default: 'Normal' },
    lastMeasuredAt: Date,
    status: { type: String, enum: ['Active', 'Transferred', 'Completed'], default: 'Active' },
    measurements: [measurementSchema],
  },
  { timestamps: true }
);

// Auto-compute ng BMI, nutritional status, at petsa ng huling sukat tuwing mag-save
beneficiarySchema.pre('validate', function () {
  this.bmi = calcBmi(this.weightKg, this.heightCm) ?? undefined;
  this.nutritionalStatus = classifyBmi(this.bmi, calcAge(this.birthdate));

  const times = this.measurements.map((m) => new Date(m.date).getTime()).filter(Boolean);
  this.lastMeasuredAt = times.length ? new Date(Math.max(...times)) : undefined;
});

module.exports = mongoose.model('Beneficiary', beneficiarySchema);