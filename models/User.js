const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'coordinator', 'teacher'], required: true },
    sections: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Section' }], // para sa teacher
    isActive: { type: Boolean, default: true },
    isDemo: { type: Boolean, default: false },
    lastLoginAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);