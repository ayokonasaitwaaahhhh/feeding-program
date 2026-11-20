const Settings = require('../models/Settings');

// Naka-cache sa memory para hindi mag-query sa database sa bawat page
let cache = null;

async function getSettings() {
  if (cache) return cache;
  let doc = await Settings.findOne({ key: 'main' });
  if (!doc) doc = await Settings.create({ key: 'main' });
  cache = doc.toObject();
  return cache;
}

async function saveSettings(data) {
  const doc = await Settings.findOneAndUpdate(
    { key: 'main' },
    { $set: data },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );
  cache = doc.toObject();
  return cache;
}

module.exports = { getSettings, saveSettings };