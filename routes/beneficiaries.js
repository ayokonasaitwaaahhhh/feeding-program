const express = require('express');
const router = express.Router();
const Beneficiary = require('../models/Beneficiary');
const Section = require('../models/Section');
const Cycle = require('../models/Cycle');
const { calcAge, calcBmi, classifyBmi, trend } = require('../utils/nutrition');
const { evaluate, followUp, DAY } = require('../utils/progress');

const AVATARS = ['🐻', '🐰', '🦁', '🐯', '🐼', '🐨', '🐸', '🐵', '🦊', '🐶', '🐱', '🐥'];
const GRADE_ORDER = ['Kinder', '1', '2', '3', '4', '5', '6'];
const TARGETS = ['Severely Wasted', 'Wasted', 'Normal', 'Overweight', 'Obese'];
const KINDS = ['Follow-up', 'Endline', 'Regular'];
const PAGE_SIZE = 10;

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const round1 = (n) => Math.round(n * 10) / 10;

async function getSections() {
  const sections = await Section.find();
  return sections.sort(
    (a, b) =>
      GRADE_ORDER.indexOf(a.grade) - GRADE_ORDER.indexOf(b.grade) ||
      a.name.localeCompare(b.name)
  );
}

function cleanBody(body) {
  const text = (v) => (v && v.trim() ? v.trim() : undefined);
  const num = (v) => (v === '' || v === undefined ? undefined : Number(v));
  return {
    lrn: text(body.lrn),
    lastName: body.lastName,
    firstName: body.firstName,
    sex: body.sex,
    birthdate: body.birthdate || undefined,
    section: body.section || undefined,
    guardianName: text(body.guardianName),
    guardianContact: text(body.guardianContact),
    allergies: text(body.allergies),
    notes: text(body.notes),
    avatar: body.avatar || '🐻',
    weightKg: num(body.weightKg),
    heightCm: num(body.heightCm),
    targetStatus: TARGETS.includes(body.targetStatus) ? body.targetStatus : 'Normal',
    status: body.status || 'Active',
  };
}

// Mag-save ng bagong sukat sa kasaysayan kung nagbago ang timbang o taas
function recordMeasurement(doc, kind) {
  if (!doc.weightKg || !doc.heightCm) return;
  const last = doc.measurements[doc.measurements.length - 1];
  if (last && last.weightKg === doc.weightKg && last.heightCm === doc.heightCm) return;
  doc.measurements.push({
    weightKg: doc.weightKg,
    heightCm: doc.heightCm,
    kind: doc.measurements.length === 0 ? 'Baseline' : kind,
  });
}

// Ang pinakabagong sukat (ayon sa date) ang nagiging current na timbang at taas
function syncLatest(b) {
  const latest = [...b.measurements].sort((x, y) => new Date(y.date) - new Date(x.date))[0];
  b.weightKg = latest ? latest.weightKg : undefined;
  b.heightCm = latest ? latest.heightCm : undefined;
}

// Kasaysayan ng sukat, na may BMI at status noong petsang yun
function buildHistory(b) {
  return [...b.measurements]
    .sort((x, y) => new Date(x.date) - new Date(y.date))
    .map((m) => {
      const bmi = calcBmi(m.weightKg, m.heightCm);
      return {
        _id: m._id,
        date: m.date,
        weightKg: m.weightKg,
        heightCm: m.heightCm,
        kind: m.kind,
        bmi,
        status: classifyBmi(bmi, calcAge(b.birthdate, new Date(m.date))),
      };
    });
}

// Mga dahilan kung bakit kailangan ng atensyon ang bata (mga key ng salin)
function attention(b) {
  if (b.status !== 'Active') return [];
  const reasons = [];
  if (b.nutritionalStatus === 'Severely Wasted') reasons.push('reason.severe');
  if (!b.weightKg || !b.heightCm) reasons.push('reason.nomeasure');
  if (!b.guardianContact) reasons.push('reason.nocontact');
  return reasons;
}

function errorMessage(err, t) {
  if (err.code === 11000) return t('ben.err_lrn');
  return err.message;
}

async function renderForm(res, { b, action, isEdit, error = '' }) {
  res.render('beneficiary-form', {
    title: 'Beneficiaries',
    b,
    action,
    isEdit,
    error,
    sections: await getSections(),
    avatars: AVATARS,
  });
}

// LIST + search + filters + pagination + summary
router.get('/', async (req, res) => {
  const t = res.locals.t;
  const gl = (g) => (g === 'Kinder' ? t('common.kinder') : t('common.grade', { n: g }));
  const { q = '', grade = '', section = '', nutrition = '', status = '', group = '' } = req.query;
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const cycle = await Cycle.findOne({ isActive: true });

  // SAKLAW (grade o section): ito ang basehan ng summary cards
  const scope = {};
  if (section) scope.section = section;
  else if (grade) scope.section = { $in: await Section.find({ grade }).distinct('_id') };

  let scopeLabel = t('dash.all_school');
  if (section) {
    const s = await Section.findById(section);
    if (s) scopeLabel = `${gl(s.grade)} - ${s.name}`;
  } else if (grade) {
    scopeLabel = gl(grade);
  }

  // Overdue na weigh-in: huling sukat ay lampas na sa pagitan (o wala pang sukat)
  const every = cycle ? cycle.followUpEveryDays : 30;
  const cutoff = new Date(Date.now() - every * DAY);
  const cycleEnded = cycle && new Date(cycle.endDate).getTime() + DAY < Date.now();
  const overdueCond = cycleEnded
    ? [{ lastMeasuredAt: null }]
    : [{ lastMeasuredAt: null }, { lastMeasuredAt: { $lt: cutoff } }];

  // Mga grupo ng summary cards (ito rin ang gamit kapag nag-click ng card)
  const GROUPS = {
    active: { status: 'Active' },
    attention: {
      status: 'Active',
      $or: [
        { nutritionalStatus: 'Severely Wasted' },
        { weightKg: null },
        { heightCm: null },
        { guardianContact: { $in: [null, ''] } },
      ],
    },
    under: { status: 'Active', nutritionalStatus: { $in: ['Severely Wasted', 'Wasted'] } },
    normal: { status: 'Active', nutritionalStatus: 'Normal' },
    over: { status: 'Active', nutritionalStatus: { $in: ['Overweight', 'Obese'] } },
    allergy: { status: 'Active', allergies: { $nin: [null, ''] } },
    overdue: { status: 'Active', $or: overdueCond },
  };

  // Filter ng listahan
  const conditions = [scope];
  if (q.trim()) {
    const rx = new RegExp(escapeRegex(q.trim()), 'i');
    conditions.push({ $or: [{ lastName: rx }, { firstName: rx }, { lrn: rx }] });
  }
  if (status) conditions.push({ status });
  if (nutrition) conditions.push({ nutritionalStatus: nutrition });
  if (GROUPS[group]) conditions.push(GROUPS[group]);
  const filter = { $and: conditions };

  const total = await Beneficiary.countDocuments(filter);
  const totalPages = Math.max(Math.ceil(total / PAGE_SIZE), 1);
  const currentPage = Math.min(page, totalPages);

  const list = await Beneficiary.find(filter)
    .sort({ lastName: 1, firstName: 1 })
    .skip((currentPage - 1) * PAGE_SIZE)
    .limit(PAGE_SIZE)
    .populate('section');

  // Summary: bilang lang ang kinukuha sa database
  const keys = Object.keys(GROUPS);
  const counts = await Promise.all(
    keys.map((k) => Beneficiary.countDocuments({ $and: [scope, GROUPS[k]] }))
  );
  const summary = Object.fromEntries(keys.map((k, i) => [k, counts[i]]));

  const pageUrl = (p) =>
    '/beneficiaries?' +
    new URLSearchParams({ q, grade, section, nutrition, status, group, page: p }).toString();
  const cardUrl = (g) =>
    '/beneficiaries?' + new URLSearchParams({ grade, section, group: g }).toString();

  res.render('beneficiaries', {
    title: 'Beneficiaries',
    list,
    total,
    totalPages,
    currentPage,
    pageUrl,
    cardUrl,
    calcAge,
    attention,
    trendOf: (b) => evaluate(b, cycle),
    summary,
    scopeLabel,
    sections: await getSections(),
    f: { q, grade, section, nutrition, status, group },
  });
});

// NEW
router.get('/new', (req, res) =>
  renderForm(res, { b: null, action: '/beneficiaries', isEdit: false })
);

router.post('/', async (req, res) => {
  try {
    const doc = new Beneficiary(cleanBody(req.body));
    recordMeasurement(doc, 'Baseline');
    await doc.save();
    res.redirect('/beneficiaries');
  } catch (err) {
    renderForm(res, {
      b: req.body,
      action: '/beneficiaries',
      isEdit: false,
      error: errorMessage(err, res.locals.t),
    });
  }
});

// EDIT
router.get('/:id/edit', async (req, res) => {
  const b = await Beneficiary.findById(req.params.id);
  if (!b) return res.redirect('/beneficiaries');
  renderForm(res, { b, action: `/beneficiaries/${b._id}/edit`, isEdit: true });
});

router.post('/:id/edit', async (req, res) => {
  const b = await Beneficiary.findById(req.params.id);
  if (!b) return res.redirect('/beneficiaries');
  try {
    b.set(cleanBody(req.body));
    recordMeasurement(b, 'Regular');
    await b.save();
    res.redirect('/beneficiaries');
  } catch (err) {
    renderForm(res, {
      b: { ...req.body, _id: b._id },
      action: `/beneficiaries/${b._id}/edit`,
      isEdit: true,
      error: errorMessage(err, res.locals.t),
    });
  }
});

// WEIGH-IN (bagong sukat mula sa profile page)
router.post('/:id/weigh-in', async (req, res) => {
  const b = await Beneficiary.findById(req.params.id);
  if (!b) return res.redirect('/beneficiaries');
  const weightKg = Number(req.body.weightKg);
  const heightCm = Number(req.body.heightCm);
  if (!weightKg || !heightCm) {
    return res.redirect(`/beneficiaries/${b._id}?error=${encodeURIComponent(res.locals.t('ben.err_wh'))}`);
  }
  b.measurements.push({
    date: req.body.date || new Date(),
    weightKg,
    heightCm,
    kind: b.measurements.length === 0 ? 'Baseline' : KINDS.includes(req.body.kind) ? req.body.kind : 'Regular',
  });
  syncLatest(b);
  await b.save();
  res.redirect(`/beneficiaries/${b._id}`);
});

// BURAHIN ang isang maling sukat
router.post('/:id/measurements/:mid/delete', async (req, res) => {
  const b = await Beneficiary.findById(req.params.id);
  if (!b) return res.redirect('/beneficiaries');
  b.measurements.pull({ _id: req.params.mid });
  syncLatest(b);
  await b.save();
  res.redirect(`/beneficiaries/${b._id}`);
});

// DELETE
router.post('/:id/delete', async (req, res) => {
  await Beneficiary.findByIdAndDelete(req.params.id);
  res.redirect('/beneficiaries');
});

// PROFILE PAGE (dapat nasa pinakailalim para hindi maunahan ang /new)
router.get('/:id', async (req, res) => {
  try {
    const b = await Beneficiary.findById(req.params.id).populate('section');
    if (!b) return res.redirect('/beneficiaries');
    const cycle = await Cycle.findOne({ isActive: true });

    const history = buildHistory(b);
    let compare = null;
    if (history.length >= 2) {
      const first = history[0];
      const last = history[history.length - 1];
      compare = {
        first,
        last,
        trend: trend(first.status, last.status),
        weightDiff: round1(last.weightKg - first.weightKg),
        heightDiff: round1(last.heightCm - first.heightCm),
        bmiDiff: first.bmi != null && last.bmi != null ? round1(last.bmi - first.bmi) : null,
      };
    }

    res.render('beneficiary-profile', {
      title: 'Beneficiaries',
      b,
      age: calcAge(b.birthdate),
      history,
      compare,
      tracking: evaluate(b, cycle),
      fu: followUp(b, cycle),
      cycle,
      reasons: attention(b),
      error: req.query.error || '',
    });
  } catch (err) {
    res.redirect('/beneficiaries');
  }
});

module.exports = router;