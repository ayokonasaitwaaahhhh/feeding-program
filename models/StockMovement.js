const mongoose = require('mongoose');

const stockMovementSchema = new mongoose.Schema(
  {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
    batch: { type: mongoose.Schema.Types.ObjectId, ref: 'StockBatch' },
    type: { type: String, enum: ['IN', 'OUT'], required: true },
    quantity: { type: Number, required: true, min: 0 },
    reason: { type: String, trim: true },
    note: { type: String, trim: true },
    date: { type: Date, default: Date.now },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true }
);

stockMovementSchema.index({ item: 1, date: -1 });

module.exports = mongoose.model('StockMovement', stockMovementSchema);