const mongoose = require('mongoose');

const stockBatchSchema = new mongoose.Schema(
  {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
    quantity: { type: Number, required: true, min: 0 },
    remaining: { type: Number, required: true, min: 0 },
    expiryDate: Date,
    receivedDate: { type: Date, default: Date.now },
    source: { type: String, trim: true },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true }
);

stockBatchSchema.index({ item: 1, remaining: 1 });

module.exports = mongoose.model('StockBatch', stockBatchSchema);