const mongoose = require('mongoose');

const sectionSchema = new mongoose.Schema(
  {
    grade: { type: String, enum: ['Kinder', '1', '2', '3', '4', '5', '6'], required: true },
    name: { type: String, required: true, trim: true },
    adviser: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

sectionSchema.index({ grade: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Section', sectionSchema);