const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Evaluation = require('../models/Evaluation');
const { CATEGORIES, ALL_KEYS, ROLES, mean, interpKey } = require('../utils/evaluation');

const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const clip = (v, n) => String(v || '').trim().slice(0, n);

router.post('/', async (req, res) => {
  const t = res.locals.t;
  const b = req.body || {};
  const ratings = {};
  for (const k of ALL_KEYS) {
    const n = Number(b.ratings && b.ratings[k]);
    if (!Number.isInteger(n) || n < 1 || n > 5) return res.status(400).json({ ok: false, error: t('eval.err_incomplete') });
    ratings[k] = n;
  }
  if (!ROLES.includes(b.role)) return res.status(400).json({ ok: false, error: t('eval.err_incomplete') });
  try {
    await Evaluation.create({ role: b.role, name: clip(b.name, 80) || undefined, comment: clip(b.comment, 500) || undefined, language: res.locals.lang, ratings });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.get('/', async (req, res) => {
  const list = await Evaluation.find().sort({ createdAt: -1 });
  const val = (e, k) => (e.ratings ? e.ratings[k] : undefined);

  const cats = CATEGORIES.map((c) => {
    const qs = c.keys.map((k) => {
      const m = mean(list.map((e) => val(e, k)));
      return { key: k, mean: m, interp: interpKey(m) };
    });
    const m = mean(qs.map((q) => q.mean));
    return { id: c.id, qs, mean: m, interp: interpKey(m) };
  });
  const overall = mean(cats.map((c) => c.mean));

  res.render('evaluations', {
    title: 'Evaluations',
    n: list.length,
    cats,
    overall,
    overallI: interpKey(overall),
    byRole: ROLES.map((r) => ({ role: r, n: list.filter((e) => e.role === r).length })),
    rows: list.map((e) => ({ e, avg: mean(ALL_KEYS.map((k) => val(e, k))) })),
    comments: list.filter((e) => e.comment),
  });
});

router.get('/export', async (req, res) => {
  const t = res.locals.t;
  const list = await Evaluation.find().sort({ createdAt: 1 });
  const head = [t('eval.r_date'), t('eval.role'), t('eval.name'), ...ALL_KEYS.map((k) => k.toUpperCase()), t('eval.r_mean'), t('eval.comment')];
  const lines = list.map((e) =>
    [
      new Date(e.createdAt).toISOString().slice(0, 10), t('eval.role_' + e.role.toLowerCase()), e.name || '',
      ...ALL_KEYS.map((k) => (e.ratings ? e.ratings[k] ?? '' : '')),
      mean(ALL_KEYS.map((k) => (e.ratings ? e.ratings[k] : undefined))) ?? '', e.comment || '',
    ].map(esc).join(',')
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="system-evaluation.csv"');
  res.send('\ufeff' + [head.map(esc).join(','), ...lines].join('\r\n'));
});

router.post('/clear', async (req, res) => {
  await Evaluation.deleteMany({});
  res.redirect('/evaluations');
});
router.post('/:id/delete', async (req, res) => {
  if (mongoose.isValidObjectId(req.params.id)) await Evaluation.findByIdAndDelete(req.params.id);
  res.redirect('/evaluations');
});

module.exports = router;