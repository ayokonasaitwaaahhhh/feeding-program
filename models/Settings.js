const mongoose = require('mongoose');

// Isang dokumento lang ito para sa buong school (key: 'main')
const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'main', unique: true },
    language: { type: String, enum: ['taglish', 'en', 'fil'], default: 'taglish' },
    animations: { type: String, enum: ['full', 'reduced', 'off'], default: 'full' },
    mascot: { type: String, default: '🍎' },
    showPhotosInLists: { type: Boolean, default: false },
    schoolName: { type: String, trim: true, default: '' },
    schoolYear: { type: String, trim: true, default: '' },
    coordinatorName: { type: String, trim: true, default: '' },
    principalName: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Settings', settingsSchema);