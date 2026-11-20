const mongoose = require('mongoose');
const { ALL_KEYS, ROLES } = require('../utils/evaluation');

const ratingFields = Object.fromEntries(
  ALL_KEYS.map((k) => [k, { type: Number, min: 1, max: 5, required: true }])
);

const evaluationSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ROLES, required: true },
    name: { type: String, trim: true },
    comment: { type: String, trim: true },
    language: { type: String },
    ratings: ratingFields,
  },
  { timestamps: true }
);

module.exports = mongoose.model('Evaluation', evaluationSchema);