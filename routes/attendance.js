const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Attendance = require('../models/Attendance');
const Beneficiary = require('../models/Beneficiary');
const Section = require('../models/Section');
const Cycle = require('../models/Cycle');
const {
  STATUSES,
  isWeekday,
  addDays,
  countWeekdays,
  cycleRange,
  maxDate,
  checkDate,
  dayParts,
  longDate,
  recentFeedingDays,
  neighborDay,
  localDateStr,
} = require('../utils/attendance');

const GRADE_ORDER = ['Kinder', '1', '2', '3', '4', '5', '6'];

async function getSections() {
  const sections = await Section.find();
  return sections.sort(
    (a, b) =>
      GRADE_ORDER.indexOf(a.grade) - GRADE_ORDER.indexOf(b.grade) || a.name.localeCompare(b.name)
  );
}

// Default na petsa: ngayon (o ang pinakamalapit na feeding day sa loob ng cycle)
function defaultDate(cycle) {
  let d = localDateStr();
  if (cycle) {
    const { start, end } = cycleRange(cycle);
    if (d > end) d = end;
    if (d < start) d = start;
  }
  while (!isWeekday(d)) d = addDays(d, -1);
  return d;
}

const localeOf = (res) => (res.locals.lang === 'fil' ? 'fil-PH' : 'en-PH');
// Isinasalin ang { key, vars } mula sa checkDate
const problemText = (res, p) => (p ? res.locals.t(p.key, p.vars) : null);

router.get('/', async (req, res) => {
  const locale = localeOf(res);
  const cycle = await Cycle.findOne({ isActive: true });
  const sections = await getSections();

  const wanted = String(req.query.section || '');
  const section = sections.find((s) => String(s._id) === wanted) || sections[0] || null;
  const sectionId = section ? String(section._id) : '';

  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : defaultDate(cycle);
  const dateError = problemText(res, checkDate(date, cycle));

  let children = [];
  let saved = {};
  let recent = [];

  if (section) {
    children = await Beneficiary.find({ section: section._id, status: 'Active' }).sort({
      lastName: 1,
      firstName: 1,
    });
    const ids = children.map((c) => c._id);

    if (ids.length && !dateError) {
      const recs = await Attendance.find({ beneficiary: { $in: ids }, date });
      saved = Object.fromEntries(recs.map((r) => [String(r.beneficiary), r.status]));
    }

    if (cycle && ids.length) {
      const days = recentFeedingDays(cycle, 7);
      const have = new Set(await Attendance.distinct('date', { beneficiary: { $in: ids }, date: { $in: days } }));
      recent = days.map((d) => ({ date: d, ...dayParts(d, locale), saved: have.has(d) }));
    }
  }

  let range = null;
  let dayInfo = null;
  if (cycle) {
    const { start, end } = cycleRange(cycle);
    range = { start, max: maxDate(cycle) };
    if (!dateError) dayInfo = { n: countWeekdays(start, date), total: countWeekdays(start, end) };
  }

  res.render('attendance', {
    title: 'Attendance',
    cycle,
    sections,
    sectionId,
    section: section ? { grade: section.grade, name: section.name, adviser: section.adviser } : null,
    date,
    dateText: longDate(date, locale),
    dateError,
    children,
    saved,
    hasSaved: Object.keys(saved).length > 0,
    recent,
    range,
    dayInfo,
    prevDate: neighborDay(date, -1, cycle),
    nextDate: neighborDay(date, 1, cycle),
    flash: {
      saved: req.query.saved === '1',
      cleared: req.query.cleared === '1',
      error: req.query.error || '',
    },
  });
});

// I-SAVE ang attendance ng buong section para sa isang araw
router.post('/', async (req, res) => {
  const t = res.locals.t;
  const sectionId = String(req.body.section || '');
  const date = String(req.body.date || '');
  const back = (extra) =>
    '/attendance?' + new URLSearchParams({ section: sectionId, date }).toString() + extra;

  try {
    if (!mongoose.isValidObjectId(sectionId)) {
      return res.redirect(back('&error=' + encodeURIComponent(t('att.err_section'))));
    }
    const cycle = await Cycle.findOne({ isActive: true });
    const problem = problemText(res, checkDate(date, cycle));
    if (problem) return res.redirect(back('&error=' + encodeURIComponent(problem)));

    const children = await Beneficiary.find({ section: sectionId, status: 'Active' }).select('_id');
    const ops = children.map((c) => {
      const v = req.body['status_' + c._id];
      return {
        updateOne: {
          filter: { beneficiary: c._id, date },
          update: { $set: { section: sectionId, status: STATUSES.includes(v) ? v : 'Present' } },
          upsert: true,
        },
      };
    });
    if (ops.length) await Attendance.bulkWrite(ops);

    res.redirect(back('&saved=1'));
  } catch (err) {
    res.redirect(back('&error=' + encodeURIComponent(err.message)));
  }
});

// BURAHIN ang record ng section sa isang araw
router.post('/clear', async (req, res) => {
  const sectionId = String(req.body.section || '');
  const date = String(req.body.date || '');
  const back = (extra) =>
    '/attendance?' + new URLSearchParams({ section: sectionId, date }).toString() + extra;

  try {
    if (!mongoose.isValidObjectId(sectionId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.redirect('/attendance');
    }
    const ids = await Beneficiary.find({ section: sectionId }).distinct('_id');
    await Attendance.deleteMany({ beneficiary: { $in: ids }, date });
    res.redirect(back('&cleared=1'));
  } catch (err) {
    res.redirect(back('&error=' + encodeURIComponent(err.message)));
  }
});

module.exports = router;