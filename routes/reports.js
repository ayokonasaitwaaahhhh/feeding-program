const express = require('express');
const router = express.Router();
const Beneficiary = require('../models/Beneficiary');
const Section = require('../models/Section');
const Cycle = require('../models/Cycle');
const { evaluate, followUp, round1 } = require('../utils/progress');

const GRADE_ORDER = ['Kinder', '1', '2', '3', '4', '5', '6'];
const avg = (arr) => (arr.length ? round1(arr.reduce((a, n) => a + n, 0) / arr.length) : null);
const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

async function getSections() {
  const sections = await Section.find();
  return sections.sort(
    (a, b) =>
      GRADE_ORDER.indexOf(a.grade) - GRADE_ORDER.indexOf(b.grade) || a.name.localeCompare(b.name)
  );
}

router.get('/', async (req, res) => {
  const t = res.locals.t;
  const gl = (g) => (g === 'Kinder' ? t('common.kinder') : t('common.grade', { n: g }));
  const { grade = '', section = '', csv = '' } = req.query;
  const cycle = await Cycle.findOne({ isActive: true });

  const scope = { status: 'Active' };
  if (section) scope.section = section;
  else if (grade) scope.section = { $in: await Section.find({ grade }).distinct('_id') };

  let scopeLabel = t('dash.all_school');
  if (section) {
    const s = await Section.findById(section);
    if (s) scopeLabel = `${gl(s.grade)} - ${s.name}`;
  } else if (grade) scopeLabel = gl(grade);

  const docs = await Beneficiary.find(scope).populate('section');
  const rows = docs.map((b) => ({ b, ev: evaluate(b, cycle), fu: followUp(b, cycle) }));
  const tracked = rows.filter((r) => r.ev.state === 'tracked');
  const countP = (arr, p) => arr.filter((r) => r.ev.progress === p).length;

  const stats = {
    active: rows.length,
    tracked: tracked.length,
    improved: countP(tracked, 'improved'),
    same: countP(tracked, 'same'),
    declined: countP(tracked, 'declined'),
    reached: tracked.filter((r) => r.ev.reached).length,
    noFollowUp: rows.length - tracked.length,
    overdue: rows.filter((r) => r.fu && r.fu.overdue).length,
    avgFirst: avg(tracked.map((r) => r.ev.first.bmi)),
    avgLast: avg(tracked.map((r) => r.ev.last.bmi)),
  };
  stats.avgChange =
    stats.avgFirst != null && stats.avgLast != null ? round1(stats.avgLast - stats.avgFirst) : null;
  stats.improvedPct = stats.tracked ? Math.round((stats.improved / stats.tracked) * 100) : 0;

  // Priority group: Severely Wasted o Wasted sa simula
  const isPrio = (r) => ['Severely Wasted', 'Wasted'].includes(r.ev.first && r.ev.first.status);
  const prioAll = rows.filter((r) => r.ev.state !== 'none' && isPrio(r));
  const prioTracked = prioAll.filter((r) => r.ev.state === 'tracked');
  const prio = {
    total: prioAll.length,
    tracked: prioTracked.length,
    improved: countP(prioTracked, 'improved'),
    nowNormal: prioTracked.filter((r) => r.ev.last.status === 'Normal').length,
    waiting: prioAll.length - prioTracked.length,
  };

  // Kada section
  const map = new Map();
  rows.forEach((r) => {
    const s = r.b.section;
    const key = s ? String(s._id) : 'none';
    if (!map.has(key)) {
      map.set(key, {
        label: s ? `${gl(s.grade)} - ${s.name}` : t('rep.section_none'),
        adviser: s ? s.adviser : '—',
        order: s ? GRADE_ORDER.indexOf(s.grade) : 99,
        name: s ? s.name : '',
        total: 0,
        tracked: [],
      });
    }
    const g = map.get(key);
    g.total++;
    if (r.ev.state === 'tracked') g.tracked.push(r);
  });
  const bySection = [...map.values()]
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    .map((g) => ({
      label: g.label,
      adviser: g.adviser,
      total: g.total,
      tracked: g.tracked.length,
      improved: countP(g.tracked, 'improved'),
      same: countP(g.tracked, 'same'),
      declined: countP(g.tracked, 'declined'),
      avgFirst: avg(g.tracked.map((r) => r.ev.first.bmi)),
      avgLast: avg(g.tracked.map((r) => r.ev.last.bmi)),
    }));

  // Pag-uuri ng mga bata: lumala muna, tapos pareho, tapos gumanda, tapos wala pang follow-up
  const order = { declined: 0, same: 1, improved: 2 };
  const sorted = [...rows].sort((a, b) => {
    const oa = a.ev.state === 'tracked' ? order[a.ev.progress] : 3;
    const ob = b.ev.state === 'tracked' ? order[b.ev.progress] : 3;
    return oa - ob || a.b.lastName.localeCompare(b.b.lastName);
  });

  // CSV export (ang mga header at label ay sa napiling wika; English ang mga status sa loob ng database)
  if (csv) {
    const head = t('rep.csv_head').split('|');
    const lines = sorted.map(({ b, ev }) => {
      const s = b.section;
      const tr = ev.state === 'tracked';
      return [
        b.lrn, b.lastName, b.firstName, s ? gl(s.grade) : '', s ? s.name : '', s ? s.adviser : '',
        ev.first ? iso(ev.first.date) : '', ev.first ? ev.first.bmi : '', ev.first ? t('status.' + ev.first.status) : '',
        tr ? iso(ev.last.date) : '', tr ? ev.last.bmi : '', tr ? t('status.' + ev.last.status) : '',
        tr ? ev.bmiChange : '', tr ? t('dash.prog_' + ev.progress) : t('rep.csv_nofollow'),
        t('status.' + (b.targetStatus || 'Normal')), tr ? (ev.reached ? t('rep.yes') : t('rep.not_yet')) : '',
      ].map(esc).join(',');
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bmi-improvement-report.csv"');
    return res.send('\ufeff' + [head.map(esc).join(','), ...lines].join('\r\n'));
  }

  res.render('report-improvement', {
    title: 'Reports',
    cycle,
    scopeLabel,
    stats,
    prio,
    bySection,
    rows: sorted,
    sections: await getSections(),
    f: { grade, section },
  });
});

module.exports = router;