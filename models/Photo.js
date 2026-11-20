const mongoose = require('mongoose');

const photoSchema = new mongoose.Schema(
  {
    kind: {
      type: String,
      enum: ['general', 'feeding', 'item', 'batch', 'student'],
      required: true,
      index: true,
    },
    caption: { type: String, trim: true },
    takenOn: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'Item' },
    batch: { type: mongoose.Schema.Types.ObjectId, ref: 'StockBatch' },
    section: { type: mongoose.Schema.Types.ObjectId, ref: 'Section' },
    beneficiary: { type: mongoose.Schema.Types.ObjectId, ref: 'Beneficiary' },
    hasChildren: { type: Boolean, default: false },

    // Saan naka-save ang file
    provider: { type: String, enum: ['local', 'cloudinary'], required: true },
    mainRef: { type: String, required: true },
    thumbRef: { type: String, required: true },
    // Para sa Cloudinary lang. Hindi ibinibigay sa browser; ang server ang kumukuha at nagpapadala.
    mainUrl: String,
    thumbUrl: String,

    width: Number,
    height: Number,
    bytes: Number,
  },
  { timestamps: true }
);

photoSchema.index({ item: 1, createdAt: -1 });
photoSchema.index({ takenOn: -1, createdAt: -1 });

module.exports = mongoose.model('Photo', photoSchema);