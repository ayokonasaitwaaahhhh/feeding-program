const express = require('express');
const router = express.Router();
const Beneficiary = require('../models/Beneficiary');
const Section = require('../models/Section');
const Cycle = require('../models/Cycle');
const Attendance = require('../models/Attendance');
const Item = require('../models/Item');
const inv = require('../utils/inventory');
const { evaluate } = require('../utils/progress');
const { localDateStr, checkDate } = require('../utils/attendance');

const GRADES = ['Kinder', '1', '2', '3', '4', '5', '6'];

const NUTRITION = [
  { label: 'Severely Wasted', color: '#ff6b6b' },
  { label: 'Wasted', color: '#ff9f43' },
  { label: 'Normal', color: '#6bcf7f' },
  { label: 'Overweight', color: '#5bc0f8' },
  { label: 'Obese', color: '#9b7ede' },
  { label: 'Not Assessed', color: '#b0b0c3' },
];

const BAR_COLORS = ['#ff6b6b', '#ff9f43', '#ffd23f', '#6bcf7f', '#5bc0f8', '#9b7ede', '#f783ac'];
const CAT_EMOJI = Object.fromEntries(Object.entries(inv.CATEGORIES).map(([k, c]) => [k, c.emoji]));

// Ibinabalik ang mga key ng salin (hindi ang mismong salita)
function reasonsFor(b) {
  const r = [];
  if (b.nutritionalStatus === 'Severely Wasted') r.push('reason.severe');
  if (!b.weightKg || !b.heightCm) r.push('reason.nomeasure');
  if (!b.guardianContact) r.push('reason.nocontact');
  return r;
}

function greetKey() {
  const h = new Date().getHours();
  if (h < 12) return 'dash.greet_morning';
  if (h < 13) return 'dash.greet_noon';
  if (h < 18) return 'dash.greet_afternoon';
  return 'dash.greet_evening';
}

router.get('/', async (req, res) => {
  const grade = GRADES.includes(req.query.grade) ? req.query.grade : '';
  const cycle = await Cycle.findOne({ isActive: true });

  // Saklaw: Active na bata lang, at kung may napiling grade, sa grade na yun lang
  const scope = { status: 'Active' };
  if (grade) scope.section = { $in: await Section.find({ grade }).distinct('_id') };

  const needsAttention = {
    $or: [
      { nutritionalStatus: 'Severely Wasted' },
      { weightKg: null },
      { heightCm: null },
      { guardianContact: { $in: [null, ''] } },
    ],
  };

  const ids = await Beneficiary.find(scope).distinct('_id');
  const totalActive = ids.length;

  const [attentionCount, sectionCount, nutriRaw, groupRaw, attentionRaw, withHistory, items] =
    await Promise.all([
      Beneficiary.countDocuments({ $and: [scope, needsAttention] }),
      Section.countDocuments(grade ? { grade } : {}),
      Beneficiary.aggregate([
        { $match: scope },
        { $group: { _id: '$nutritionalStatus', n: { $sum: 1 } } },
      ]),
      Beneficiary.aggregate([
        { $match: scope },
        { $lookup: { from: 'sections', localField: 'section', foreignField: '_id', as: 'sec' } },
        { $unwind: '$sec' },
        { $group: { _id: grade ? '$sec.name' : '$sec.grade', n: { $sum: 1 } } },
      ]),
      Beneficiary.find({ $and: [scope, needsAttention] })
        .sort({ updatedAt: -1 })
        .limit(5)
        .populate('section'),
      Beneficiary.find({ ...scope, 'measurements.1': { $exists: true } }).select(
        'birthdate measurements targetStatus'
      ),
      Item.find(),
    ]);

  // Doughnut: nutritional status (itatago ang may 0)
  const nutriMap = Object.fromEntries(nutriRaw.map((x) => [x._id, x.n]));
  const nutrition = NUTRITION.map((x) => ({ ...x, count: nutriMap[x.label] || 0 })).filter((x) => x.count > 0);

  // Bar: kada grade (o kada section kung may napiling grade)
  const groups = groupRaw
    .sort((a, b) =>
      grade ? String(a._id).localeCompare(String(b._id)) : GRADES.indexOf(a._id) - GRADES.indexOf(b._id)
    )
    .map((x) => ({ key: x._id, count: x.n }));

  const attentionList = attentionRaw.map((b) => ({ b, reasons: reasonsFor(b) }));

  // Progress ng nutrisyon (sa loob ng aktibong cycle)
  const progress = { improved: 0, same: 0, declined: 0 };
  withHistory.forEach((b) => {
    const ev = evaluate(b, cycle);
    if (ev.state === 'tracked') progress[ev.progress]++;
  });
  progress.tracked = progress.improved + progress.same + progress.declined;
  progress.noFollowUp = Math.max(totalActive - progress.tracked, 0);

  // Fed Today
  let fed = { state: 'nocycle' };
  if (cycle) {
    const todayStr = localDateStr();
    if (checkDate(todayStr, cycle)) {
      fed = { state: 'noday' };
    } else {
      const recorded = await Attendance.countDocuments({ beneficiary: { $in: ids }, date: todayStr });
      if (recorded === 0) {
        fed = { state: 'pending' };
      } else {
        const present = await Attendance.countDocuments({
          beneficiary: { $in: ids },
          date: todayStr,
          status: 'Present',
        });
        fed = {
          state: 'ok',
          present,
          recorded,
          total: totalActive,
          pct: Math.round((present / recorded) * 100),
        };
      }
    }
  }

  // Araw X ng Y ng feeding cycle
  let cycleInfo = null;
  if (cycle) {
    const total = Math.max(Math.round((cycle.endDate - cycle.startDate) / inv.DAY) + 1, 1);
    const rawElapsed = Math.floor((Date.now() - cycle.startDate) / inv.DAY) + 1;
    const elapsed = Math.max(0, Math.min(rawElapsed, total));
    cycleInfo = {
      name: cycle.name,
      total,
      elapsed,
      left: total - elapsed,
      pct: Math.round((elapsed / total) * 100),
      state: rawElapsed < 1 ? 'notstarted' : rawElapsed > total ? 'ended' : 'running',
    };
  }

  // Inventory alerts
  const today = inv.todayUtc();
  const sums = await inv.summarize(items.map((i) => i._id));
  const rows = items.map((item) => {
    const s = sums[String(item._id)] || inv.emptySummary();
    return { item, s, status: inv.stockStatus(item, s) };
  });
  const alerts = [];
  rows.forEach(({ item, s, status }) => {
    if (s.expired > 0) alerts.push({ item, type: 'expired', n: s.expired, p: 0 });
    if (status === 'out') alerts.push({ item, type: 'out', p: 1 });
    if (s.expiringSoon > 0 && s.nearest) {
      alerts.push({
        item,
        type: 'expiring',
        n: s.expiringSoon,
        days: Math.max(Math.round((s.nearest - today) / inv.DAY), 0),
        p: 2,
      });
    }
    if (status === 'low') alerts.push({ item, type: 'low', n: s.usable, p: 3 });
  });
  alerts.sort((a, b) => a.p - b.p || (a.days || 0) - (b.days || 0));

  const stock = {
    totalItems: items.length,
    low: rows.filter((r) => r.status === 'low').length,
    out: rows.filter((r) => r.status === 'out').length,
    expiring: rows.filter((r) => r.s.expiringSoon > 0).length,
    expired: rows.filter((r) => r.s.expired > 0).length,
    alerts: alerts.slice(0, 6),
  };

  res.render('dashboard', {
    title: 'Dashboard',
    greetKey: greetKey(),
    dateText: new Date().toLocaleDateString(res.locals.lang === 'fil' ? 'fil-PH' : 'en-PH', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
    grade,
    totalActive,
    attentionCount,
    sectionCount,
    nutrition,
    groups,
    barColors: BAR_COLORS,
    attentionList,
    progress,
    fed,
    cycleInfo,
    stock,
    CAT_EMOJI,
  });
});

module.exports = router;