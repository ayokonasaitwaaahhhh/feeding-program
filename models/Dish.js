const mongoose = require('mongoose');

const dishSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    type: { type: String, enum: ['Meal', 'Snack', 'Drink'], default: 'Meal' },
    emoji: { type: String, default: '🍲' },
    // Mga allergen ng ulam (hal. itlog, hipon). Ginagamit sa allergy heads-up.
    allergens: [{ type: String, trim: true, lowercase: true }],
    // Sangkap kada serving. Ang qtyPerServing ay nasa unit ng item sa Inventory.
    ingredients: [
      {
        item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
        qtyPerServing: { type: Number, required: true, min: 0 },
      },
    ],
    notes: { type: String, trim: true },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Dish', dishSchema);