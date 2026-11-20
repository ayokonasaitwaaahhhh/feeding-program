const StockBatch = require('../models/StockBatch');
const StockMovement = require('../models/StockMovement');
const { localDateStr } = require('./attendance');

const DAY = 24 * 60 * 60 * 1000;
const EXPIRING_DAYS = 30;

const CATEGORY_KEYS = ['Ingredient', 'Snack', 'Drink', 'Supply'];
// Emoji lang ang nandito. Ang pangalan ng uri ay nasa locales/inventory.js (inv.cat.<uri>)
const CATEGORIES = {
  Ingredient: { emoji: '🍚' },
  Snack: { emoji: '🍪' },
  Drink: { emoji: '🥛' },
  Supply: { emoji: '🧰' },
};
// Ang mga halagang ito ang naka-save sa database. Isinasalin lang sa screen.
const SOURCES = ['DepEd', 'LGU / Barangay', 'Donasyon', 'Binili', 'Iba pa'];
const OUT_REASONS = ['Ginamit sa feeding', 'Nasira / Expired', 'Nawala', 'Adjustment'];

const r2 = (n) => Math.round(n * 100) / 100;
const todayUtc = () => new Date(localDateStr() + 'T00:00:00Z');
const parseDate = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? new Date(s + 'T00:00:00Z') : null);
const addDays = (d, n) => new Date(d.getTime() + n * DAY);

const emptySummary = () => ({ total: 0, usable: 0, expired: 0, expiringSoon: 0, nearest: null });

// Error na may kasamang key ng salin (isinasalin ng route)
function i18nError(key, vars) {
  const e = new Error(key);
  e.i18n = { key, vars };
  return e;
}

// Buod ng stock kada item (mula sa mga batch na may natitira)
async function summarize(itemIds) {
  const today = todayUtc();
  const soon = addDays(today, EXPIRING_DAYS);
  const batches = await StockBatch.find({ item: { $in: itemIds }, remaining: { $gt: 0 } });
  const map = {};
  for (const b of batches) {
    const key = String(b.item);
    const s = map[key] || (map[key] = emptySummary());
    s.total = r2(s.total + b.remaining);
    if (b.expiryDate && b.expiryDate < today) {
      s.expired = r2(s.expired + b.remaining);
    } else {
      s.usable = r2(s.usable + b.remaining);
      if (b.expiryDate) {
        if (b.expiryDate <= soon) s.expiringSoon = r2(s.expiringSoon + b.remaining);
        if (!s.nearest || b.expiryDate < s.nearest) s.nearest = b.expiryDate;
      }
    }
  }
  return map;
}

function stockStatus(item, s) {
  const usable = (s && s.usable) || 0;
  if (usable <= 0) return 'out';
  if (usable <= item.reorderLevel) return 'low';
  return 'ok';
}

// Pinakamalapit mag-expire muna, walang expiry ang huli
function sortBatches(batches) {
  return [...batches].sort((a, b) => {
    const ax = a.expiryDate ? a.expiryDate.getTime() : Infinity;
    const bx = b.expiryDate ? b.expiryDate.getTime() : Infinity;
    return ax - bx || new Date(a.receivedDate) - new Date(b.receivedDate);
  });
}

// STOCK-OUT na FEFO (first expired, first out)
async function stockOut({ item, quantity, reason, date, note, isSample = false }) {
  const today = todayUtc();
  const cond = { item: item._id, remaining: { $gt: 0 } };
  // Maliban sa "Nasira / Expired", hindi gagamitin ang expired na batch
  if (reason !== 'Nasira / Expired') {
    cond.$or = [{ expiryDate: null }, { expiryDate: { $gte: today } }];
  }
  const batches = sortBatches(await StockBatch.find(cond));
  const available = r2(batches.reduce((n, b) => n + b.remaining, 0));
  if (quantity > available) {
    throw i18nError('inv.err_short', { n: available, unit: item.unit });
  }

  let left = quantity;
  const moves = [];
  for (const b of batches) {
    if (left <= 0) break;
    const take = r2(Math.min(b.remaining, left));
    const res = await StockBatch.updateOne(
      { _id: b._id, remaining: { $gte: take } },
      { $inc: { remaining: -take } }
    );
    if (!res.modifiedCount) continue;
    moves.push({ item: item._id, batch: b._id, type: 'OUT', quantity: take, reason, note, date, isSample });
    left = r2(left - take);
  }
  if (moves.length) await StockMovement.insertMany(moves);
  if (left > 0) throw i18nError('inv.err_changed');
}

module.exports = {
  DAY,
  EXPIRING_DAYS,
  CATEGORY_KEYS,
  CATEGORIES,
  SOURCES,
  OUT_REASONS,
  r2,
  todayUtc,
  parseDate,
  addDays,
  emptySummary,
  summarize,
  stockStatus,
  sortBatches,
  stockOut,
};