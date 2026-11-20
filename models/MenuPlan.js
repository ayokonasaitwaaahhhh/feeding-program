const mongoose = require('mongoose');

// Isang record = isang ulam sa isang petsa. Ang date ay "YYYY-MM-DD".
const menuPlanSchema = new mongoose.Schema(
  {
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    dish: { type: mongoose.Schema.Types.ObjectId, ref: 'Dish', required: true },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true }
);

menuPlanSchema.index({ date: 1, dish: 1 }, { unique: true });

module.exports = mongoose.model('MenuPlan', menuPlanSchema);