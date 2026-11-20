const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    category: { type: String, enum: ['Ingredient', 'Snack', 'Drink', 'Supply'], required: true },
    unit: { type: String, required: true, trim: true },
    reorderLevel: { type: Number, default: 0, min: 0 },
    tracksExpiry: { type: Boolean, default: true },
    notes: { type: String, trim: true },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Item', itemSchema);