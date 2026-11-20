const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Item = require('../models/Item');
const StockBatch = require('../models/StockBatch');
const StockMovement = require('../models/StockMovement');
const inv = require('../utils/inventory');
const { localDateStr } = require('../utils/attendance');

const isId = (id) => mongoose.isValidObjectId(id);
const msg = (s) => encodeURIComponent(s);
// Isinasalin ang error na may i18n (galing sa utils/inventory)
const errText = (res, err) => (err.i18n ? res.locals.t(err.i18n.key, err.i18n.vars) : err.message);

function itemBody(b) {
  return {
    name: (b.name || '').trim(),
    category: inv.CATEGORY_KEYS.includes(b.category) ? b.category : 'Ingredient',
    unit: (b.unit || '').trim(),
    reorderLevel: Math.max(inv.r2(Number(b.reorderLevel) || 0), 0),
    tracksExpiry: b.tracksExpiry === 'on',
    notes: (b.notes || '').trim() || undefined,
  };
}

function renderForm(res, { item, action, isEdit, error = '' }) {
  res.render('inventory-form', {
    title: 'Inventory',
    item,
    action,
    isEdit,
    error,
    CATEGORIES: inv.CATEGORIES,
  });
}

// ---------- LISTAHAN ----------
router.get('/', async (req, res) => {
  const { category = '', status = '', q = '' } = req.query;

  const items = await Item.find();
  items.sort(
    (a, b) =>
      inv.CATEGORY_KEYS.indexOf(a.category) - inv.CATEGORY_KEYS.indexOf(b.category) ||
      a.name.localeCompare(b.name)
  );
  const sums = await inv.summarize(items.map((i) => i._id));
  const rows = items.map((item) => {
    const s = sums[String(item._id)] || inv.emptySummary();
    return { item, s, status: inv.stockStatus(item, s) };
  });

  const counts = {
    items: rows.length,
    low: rows.filter((r) => r.status === 'low').length,
    out: rows.filter((r) => r.status === 'out').length,
    expiring: rows.filter((r) => r.s.expiringSoon > 0).length,
    expired: rows.filter((r) => r.s.expired > 0).length,
  };

  let list = rows;
  if (category) list = list.filter((r) => r.item.category === category);
  if (['low', 'out', 'ok'].includes(status)) list = list.filter((r) => r.status === status);
  else if (status === 'expiring') list = list.filter((r) => r.s.expiringSoon > 0);
  else if (status === 'expired') list = list.filter((r) => r.s.expired > 0);
  if (q.trim()) list = list.filter((r) => r.item.name.toLowerCase().includes(q.trim().toLowerCase()));

  res.render('inventory', {
    title: 'Inventory',
    list,
    counts,
    today: inv.todayUtc(),
    CATEGORIES: inv.CATEGORIES,
    hasSample: items.some((i) => i.isSample),
    f: { category, status, q },
    flash: { ok: req.query.ok || '', error: req.query.error || '' },
  });
});

// ---------- KASAYSAYAN NG LAHAT NG GALAW ----------
router.get('/history', async (req, res) => {
  const type = ['IN', 'OUT'].includes(req.query.type) ? req.query.type : '';
  const filter = type ? { type } : {};
  const moves = await StockMovement.find(filter).sort({ date: -1, createdAt: -1 }).limit(100).populate('item');
  res.render('inventory-history', { title: 'Inventory', moves, type, CATEGORIES: inv.CATEGORIES });
});

// ---------- BAGONG ITEM ----------
router.get('/new', (req, res) =>
  renderForm(res, { item: { tracksExpiry: true, reorderLevel: 0 }, action: '/inventory', isEdit: false })
);

router.post('/', async (req, res) => {
  const data = itemBody(req.body);
  try {
    const item = await Item.create(data);
    res.redirect(`/inventory/${item._id}?ok=item#stock-in`);
  } catch (err) {
    const m = err.code === 11000 ? res.locals.t('inv.err_dup') : err.message;
    renderForm(res, { item: data, action: '/inventory', isEdit: false, error: m });
  }
});

// ---------- SAMPLE DATA ----------
router.post('/sample', async (req, res) => {
  if (await Item.countDocuments({ isSample: true })) return res.redirect('/inventory');

  const today = inv.todayUtc();
  const day = (n) => inv.addDays(today, n);

  const SAMPLE = [
    { name: 'Bigas', category: 'Ingredient', unit: 'kg', reorder: 20, expiry: true,
      batches: [{ qty: 50, exp: 180, src: 'DepEd' }, { qty: 25, exp: 20, src: 'LGU / Barangay' }], out: 55 },
    { name: 'Monggo', category: 'Ingredient', unit: 'kg', reorder: 5, expiry: true,
      batches: [{ qty: 12, exp: 120, src: 'DepEd' }], out: 4 },
    { name: 'Manok', category: 'Ingredient', unit: 'kg', reorder: 10, expiry: true,
      batches: [{ qty: 15, exp: 10, src: 'Binili' }], out: 5 },
    { name: 'Mantika', category: 'Ingredient', unit: 'litro', reorder: 3, expiry: true,
      batches: [{ qty: 6, exp: 200, src: 'DepEd' }], out: 0 },
    { name: 'Kalabasa', category: 'Ingredient', unit: 'kg', reorder: 5, expiry: true,
      batches: [{ qty: 6, exp: -3, src: 'Donasyon' }], out: 0 },
    { name: 'Biskwit', category: 'Snack', unit: 'pack', reorder: 100, expiry: true,
      batches: [{ qty: 600, exp: 90, src: 'DepEd' }], out: 250 },
    { name: 'Tinapay', category: 'Snack', unit: 'piraso', reorder: 50, expiry: true,
      batches: [{ qty: 120, exp: 3, src: 'LGU / Barangay' }], out: 80 },
    { name: 'Gatas (200ml)', category: 'Drink', unit: 'pack', reorder: 100, expiry: true,
      batches: [{ qty: 400, exp: 150, src: 'DepEd' }], out: 0 },
    { name: 'LPG', category: 'Supply', unit: 'tangke', reorder: 1, expiry: false,
      batches: [{ qty: 3, exp: null, src: 'Binili' }], out: 2 },
    { name: 'Disposable na plato', category: 'Supply', unit: 'piraso', reorder: 100, expiry: false,
      batches: [{ qty: 500, exp: null, src: 'DepEd' }], out: 150 },
    { name: 'Sabon', category: 'Supply', unit: 'piraso', reorder: 2, expiry: false,
      batches: [{ qty: 4, exp: null, src: 'Donasyon' }], out: 4 },
  ];

  try {
    for (const s of SAMPLE) {
      const item = await Item.create({
        name: s.name, category: s.category, unit: s.unit,
        reorderLevel: s.reorder, tracksExpiry: s.expiry, isSample: true,
      });
      for (const b of s.batches) {
        const batch = await StockBatch.create({
          item: item._id, quantity: b.qty, remaining: b.qty,
          expiryDate: b.exp === null ? undefined : day(b.exp),
          receivedDate: day(-10), source: b.src, isSample: true,
        });
        await StockMovement.create({
          item: item._id, batch: batch._id, type: 'IN', quantity: b.qty,
          reason: b.src, date: day(-10), isSample: true,
        });
      }
      if (s.out > 0) {
        await inv.stockOut({
          item, quantity: s.out, reason: 'Ginamit sa feeding', date: day(-2), isSample: true,
        });
      }
    }
    res.redirect('/inventory?ok=sample');
  } catch (err) {
    res.redirect('/inventory?error=' + msg(errText(res, err)));
  }
});

router.post('/sample/clear', async (req, res) => {
  const ids = await Item.find({ isSample: true }).distinct('_id');
  await StockMovement.deleteMany({ item: { $in: ids } });
  await StockBatch.deleteMany({ item: { $in: ids } });
  await Item.deleteMany({ _id: { $in: ids } });
  res.redirect('/inventory?ok=cleared');
});

// ---------- EDIT / BURAHIN ANG ITEM ----------
router.get('/:id/edit', async (req, res) => {
  if (!isId(req.params.id)) return res.redirect('/inventory');
  const item = await Item.findById(req.params.id);
  if (!item) return res.redirect('/inventory');
  renderForm(res, { item, action: `/inventory/${item._id}/edit`, isEdit: true });
});

router.post('/:id/edit', async (req, res) => {
  if (!isId(req.params.id)) return res.redirect('/inventory');
  const data = itemBody(req.body);
  try {
    await Item.findByIdAndUpdate(req.params.id, data, { runValidators: true });
    res.redirect(`/inventory/${req.params.id}?ok=edit`);
  } catch (err) {
    const m = err.code === 11000 ? res.locals.t('inv.err_dup') : err.message;
    renderForm(res, { item: { ...data, _id: req.params.id }, action: `/inventory/${req.params.id}/edit`, isEdit: true, error: m });
  }
});

router.post('/:id/delete', async (req, res) => {
  if (!isId(req.params.id)) return res.redirect('/inventory');
  await StockMovement.deleteMany({ item: req.params.id });
  await StockBatch.deleteMany({ item: req.params.id });
  await Item.findByIdAndDelete(req.params.id);
  res.redirect('/inventory?ok=deleted');
});

// ---------- STOCK-IN ----------
router.post('/:id/in', async (req, res) => {
  if (!isId(req.params.id)) return res.redirect('/inventory');
  const item = await Item.findById(req.params.id);
  if (!item) return res.redirect('/inventory');
  const t = res.locals.t;
  const back = (q) => res.redirect(`/inventory/${item._id}?${q}#stock-in`);

  const qty = inv.r2(Number(req.body.quantity));
  if (!(qty > 0)) return back('error=' + msg(t('inv.err_qty')));

  const today = inv.todayUtc();
  const received = inv.parseDate(req.body.receivedDate) || today;
  if (received > today) return back('error=' + msg(t('inv.err_future_recv')));

  const expiry = inv.parseDate(req.body.expiryDate);
  if (item.tracksExpiry && !expiry) return back('error=' + msg(t('inv.err_need_expiry')));
  if (expiry && expiry < today) return back('error=' + msg(t('inv.err_expired_in')));

  const source = inv.SOURCES.includes(req.body.source) ? req.body.source : 'Iba pa';

  const batch = await StockBatch.create({
    item: item._id, quantity: qty, remaining: qty,
    expiryDate: expiry || undefined, receivedDate: received, source,
  });
  await StockMovement.create({
    item: item._id, batch: batch._id, type: 'IN', quantity: qty,
    reason: source, note: (req.body.note || '').trim() || undefined, date: received,
  });
  back('ok=in');
});

// ---------- STOCK-OUT ----------
router.post('/:id/out', async (req, res) => {
  if (!isId(req.params.id)) return res.redirect('/inventory');
  const item = await Item.findById(req.params.id);
  if (!item) return res.redirect('/inventory');
  const t = res.locals.t;
  const back = (q) => res.redirect(`/inventory/${item._id}?${q}#stock-out`);

  const qty = inv.r2(Number(req.body.quantity));
  if (!(qty > 0)) return back('error=' + msg(t('inv.err_qty')));

  const today = inv.todayUtc();
  const date = inv.parseDate(req.body.date) || today;
  if (date > today) return back('error=' + msg(t('inv.err_future')));

  const reason = inv.OUT_REASONS.includes(req.body.reason) ? req.body.reason : 'Ginamit sa feeding';

  try {
    await inv.stockOut({
      item, quantity: qty, reason, date,
      note: (req.body.note || '').trim() || undefined,
    });
    back('ok=out');
  } catch (err) {
    back('error=' + msg(errText(res, err)));
  }
});

// ---------- BURAHIN ANG MALING BATCH (kung wala pang nagamit) ----------
router.post('/:id/batches/:bid/void', async (req, res) => {
  const { id, bid } = req.params;
  if (!isId(id) || !isId(bid)) return res.redirect('/inventory');
  const batch = await StockBatch.findOne({ _id: bid, item: id });
  if (!batch) return res.redirect(`/inventory/${id}`);
  if (inv.r2(batch.remaining) !== inv.r2(batch.quantity)) {
    return res.redirect(`/inventory/${id}?error=` + msg(res.locals.t('inv.err_void')));
  }
  await StockMovement.deleteMany({ batch: batch._id });
  await batch.deleteOne();
  res.redirect(`/inventory/${id}?ok=void`);
});

// ---------- DETALYE NG ITEM (dapat nasa pinakailalim) ----------
router.get('/:id', async (req, res) => {
  if (!isId(req.params.id)) return res.redirect('/inventory');
  const item = await Item.findById(req.params.id);
  if (!item) return res.redirect('/inventory');

  const s = (await inv.summarize([item._id]))[String(item._id)] || inv.emptySummary();
  const batches = inv.sortBatches(await StockBatch.find({ item: item._id }));
  const moves = await StockMovement.find({ item: item._id }).sort({ date: -1, createdAt: -1 }).limit(30);

  res.render('inventory-item', {
    title: 'Inventory',
    item,
    s,
    status: inv.stockStatus(item, s),
    batches,
    moves,
    today: inv.todayUtc(),
    todayStr: localDateStr(),
    CATEGORIES: inv.CATEGORIES,
    SOURCES: inv.SOURCES,
    OUT_REASONS: inv.OUT_REASONS,
    EXPIRING_DAYS: inv.EXPIRING_DAYS,
    flash: { ok: req.query.ok || '', error: req.query.error || '' },
  });
});

module.exports = router;