const mongoose = require('mongoose');

// Isang record kada bata kada araw.
// Ang date ay string na "YYYY-MM-DD" para walang gulo sa timezone.
const attendanceSchema = new mongoose.Schema(
  {
    beneficiary: { type: mongoose.Schema.Types.ObjectId, ref: 'Beneficiary', required: true },
    section: { type: mongoose.Schema.Types.ObjectId, ref: 'Section', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    status: { type: String, enum: ['Present', 'Absent', 'Excused'], required: true },
  },
  { timestamps: true }
);

attendanceSchema.index({ beneficiary: 1, date: 1 }, { unique: true });
attendanceSchema.index({ section: 1, date: 1 });

module.exports = mongoose.model('Attendance', attendanceSchema);