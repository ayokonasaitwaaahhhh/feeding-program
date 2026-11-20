const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Photo = require('../models/Photo');
const Section = require('../models/Section');
const { localDateStr } = require('../utils/attendance');

// Hindi isinasama sa Gallery ang litrato ng mga estudyante
const SHOWN = ['general', 'feeding', 'item', 'batch'];
const GRADE_ORDER = ['Kinder', '1', '2', '3', '4', '5', '6'];
const PAGE = 24;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get('/', async (req, res) => {
  const kind = String(req.query.kind || '');
  const section = String(req.query.section || '');
  const month = String(req.query.month || '');
  const q = String(req.query.q || '');
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);

  const filter = { kind: SHOWN.includes(kind) ? kind : { $in: SHOWN } };
  if (mongoose.isValidObjectId(section)) filter.section = section;
  if (/^\d{4}-\d{2}$/.test(month)) filter.takenOn = new RegExp('^' + month);
  if (q.trim()) filter.caption = new RegExp(escapeRegex(q.trim()), 'i');

  const total = await Photo.countDocuments(filter);
  const pages = Math.max(Math.ceil(total / PAGE), 1);
  const current = Math.min(page, pages);

  const [photos, countsRaw, dates, sectionsRaw] = await Promise.all([
    Photo.find(filter)
      .sort({ takenOn: -1, createdAt: -1 })
      .skip((current - 1) * PAGE)
      .limit(PAGE)
      .populate('item', 'name')
      .populate('section', 'grade name'),
    Photo.aggregate([{ $match: { kind: { $in: SHOWN } } }, { $group: { _id: '$kind', n: { $sum: 1 } } }]),
    Photo.distinct('takenOn', { kind: { $in: SHOWN } }),
    Section.find(),
  ]);

  const counts = { all: 0, general: 0, feeding: 0, item: 0, batch: 0 };
  countsRaw.forEach((c) => {
    counts[c._id] = c.n;
    counts.all += c.n;
  });

  const months = [...new Set(dates.filter(Boolean).map((d) => d.slice(0, 7)))].sort().reverse();
  const sections = sectionsRaw.sort(
    (a, b) => GRADE_ORDER.indexOf(a.grade) - GRADE_ORDER.indexOf(b.grade) || a.name.localeCompare(b.name)
  );

  // Pre-fill ng upload form (galing sa link ng Attendance)
  const prefill = {
    open: req.query.upload === '1',
    kind: kind === 'general' ? 'general' : 'feeding',
    section: mongoose.isValidObjectId(section) ? section : '',
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')) ? String(req.query.date) : localDateStr(),
  };

  res.render('gallery', {
    title: 'Gallery',
    photos,
    total,
    pages,
    current,
    counts,
    months,
    sections,
    prefill,
    today: localDateStr(),
    returnTo: req.originalUrl,
    f: { kind, section, month, q },
  });
});

module.exports = router;