const Photo = require('../models/Photo');
const storage = require('./storage');

// Burahin ang mga litrato (file at record) na tumutugma sa filter
async function removePhotos(filter) {
  const list = await Photo.find(filter);
  for (const p of list) await storage.removeFiles(p);
  if (list.length) await Photo.deleteMany({ _id: { $in: list.map((p) => p._id) } });
  return list.length;
}

// Panloob na path lang ang pwedeng pagbalikan pagkatapos ng upload o pagbura
function safeReturn(v, fallback = '/gallery') {
  const s = String(v || '');
  return s.startsWith('/') && !s.startsWith('//') && !/[\\\r\n]/.test(s) ? s : fallback;
}

module.exports = { removePhotos, safeReturn };