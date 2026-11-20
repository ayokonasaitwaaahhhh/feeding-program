const express = require('express');
const router = express.Router();
const Cycle = require('../models/Cycle');
const Beneficiary = require('../models/Beneficiary');
const { DAY } = require('../utils/progress');

router.get('/', async (req, res) => {
  const list = await Cycle.find().sort({ startDate: -1 });
  const active = list.find((c) => c.isActive) || null;

  let info = null;
  if (active) {
    const total = Math.max(Math.round((active.endDate - active.startDate) / DAY) + 1, 1);
    const rawElapsed = Math.floor((Date.now() - active.startDate) / DAY) + 1;
    const elapsed = Math.max(0, Math.min(rawElapsed, total));
    info = {
      total,
      elapsed,
      left: total - elapsed,
      pct: Math.round((elapsed / total) * 100),
      notStarted: rawElapsed < 1,
      ended: rawElapsed > total,
    };
  }

  // Default na simula: petsa ng pinakaunang sukat sa system (para kasama ang mga kasalukuyang datos)
  const agg = await Beneficiary.aggregate([
    { $unwind: '$measurements' },
    { $group: { _id: null, first: { $min: '$measurements.date' } } },
  ]);
  const start = agg[0] ? new Date(agg[0].first) : new Date();
  const end = new Date(start.getTime() + 120 * DAY);

  res.render('cycles', {
    title: 'Feeding Cycle',
    list,
    active,
    info,
    defaultStart: start.toISOString().slice(0, 10),
    defaultEnd: end.toISOString().slice(0, 10),
    error: req.query.error || '',
  });
});

router.post('/', async (req, res) => {
  try {
    const startDate = new Date(req.body.startDate);
    const endDate = new Date(req.body.endDate);
    if (!(endDate > startDate)) {
      return res.redirect('/cycles?error=' + encodeURIComponent(res.locals.t('cyc.err_order')));
    }
    const hasAny = await Cycle.countDocuments();
    const makeActive = req.body.isActive === 'on' || hasAny === 0;
    if (makeActive) await Cycle.updateMany({}, { isActive: false });
    await Cycle.create({
      name: req.body.name,
      startDate,
      endDate,
      followUpEveryDays: Number(req.body.followUpEveryDays) || 30,
      isActive: makeActive,
    });
    res.redirect('/cycles');
  } catch (err) {
    res.redirect('/cycles?error=' + encodeURIComponent(err.message));
  }
});

router.post('/:id/activate', async (req, res) => {
  await Cycle.updateMany({}, { isActive: false });
  await Cycle.updateOne({ _id: req.params.id }, { isActive: true });
  res.redirect('/cycles');
});

router.post('/:id/delete', async (req, res) => {
  await Cycle.findByIdAndDelete(req.params.id);
  res.redirect('/cycles');
});

module.exports = router;