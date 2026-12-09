const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const User = require('../models/User');
const Section = require('../models/Section');
const auth = require('../utils/auth');

const ROLES = ['admin', 'coordinator', 'teacher'];
const GRADES = ['Kinder', '1', '2', '3', '4', '5', '6'];
const USERNAME = /^[a-z0-9._@+-]{3,80}$/;
const isId = (id) => mongoose.isValidObjectId(id);

async function sortedSections() {
  return (await Section.find()).sort(
    (a, b) => GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade) || a.name.localeCompare(b.name)
  );
}
async function form(res, { u, action, isEdit, error = '' }) {
  res.render('user-form', { title: 'Users', u, action, isEdit, error, sections: await sortedSections() });
}
function body(b) {
  const role = ROLES.includes(b.role) ? b.role : 'teacher';
  return {
    name: String(b.name || '').trim().slice(0, 80),
    username: String(b.username || '').trim().toLowerCase(),
    role,
    sections: role === 'teacher' ? [].concat(b.sections || []).filter(isId) : [],
    isActive: b.isActive === 'on',
  };
}
// Hindi binibilang ang demo account sa "natitirang admin"
const lastAdmin = async (id) =>
  !(await User.countDocuments({ role: 'admin', isActive: true, isDemo: { $ne: true }, _id: { $ne: id } }));

router.get('/', async (req, res) => {
  const list = await User.find().populate('sections').sort({ role: 1, name: 1 });
  res.render('users', { title: 'Users', list, ok: req.query.ok === '1', error: req.query.e || '' });
});

router.get('/new', (req, res) =>
  form(res, { u: { role: 'teacher', sections: [], isActive: true }, action: '/users', isEdit: false })
);

router.post('/', async (req, res) => {
  const t = res.locals.t;
  const d = body(req.body);
  const pw = String(req.body.password || '');
  const fail = (m) => form(res, { u: d, action: '/users', isEdit: false, error: m });
  if (!d.name || !USERNAME.test(d.username)) return fail(t('users.err_username'));
  if (pw.length < 8) return fail(t('users.err_password'));
  try {
    await User.create({ ...d, passwordHash: auth.hashPassword(pw) });
    res.redirect('/users?ok=1');
  } catch (e) {
    fail(e.code === 11000 ? t('users.err_dup') : e.message);
  }
});

router.get('/:id/edit', async (req, res) => {
  const u = isId(req.params.id) ? await User.findById(req.params.id) : null;
  if (!u) return res.redirect('/users');
  form(res, { u, action: `/users/${u._id}/edit`, isEdit: true });
});

router.post('/:id/edit', async (req, res) => {
  const t = res.locals.t;
  const u = isId(req.params.id) ? await User.findById(req.params.id) : null;
  if (!u) return res.redirect('/users');
  const d = body(req.body);
  const pw = String(req.body.password || '');
  const fail = (m) => form(res, { u: { ...d, _id: u._id }, action: `/users/${u._id}/edit`, isEdit: true, error: m });
  if (!d.name || !USERNAME.test(d.username)) return fail(t('users.err_username'));
  if (pw && pw.length < 8) return fail(t('users.err_password'));
  if (u.role === 'admin' && (d.role !== 'admin' || !d.isActive) && (await lastAdmin(u._id))) {
    return fail(t('users.err_last_admin'));
  }
  u.set(d);
  if (pw) u.passwordHash = auth.hashPassword(pw);
  try {
    await u.save();
    res.redirect('/users?ok=1');
  } catch (e) {
    fail(e.code === 11000 ? t('users.err_dup') : e.message);
  }
});

router.post('/:id/delete', async (req, res) => {
  const t = res.locals.t;
  const u = isId(req.params.id) ? await User.findById(req.params.id) : null;
  if (!u) return res.redirect('/users');
  if (String(u._id) === String(req.user._id)) return res.redirect('/users?e=' + encodeURIComponent(t('users.err_self')));
  if (u.role === 'admin' && (await lastAdmin(u._id))) {
    return res.redirect('/users?e=' + encodeURIComponent(t('users.err_last_admin')));
  }
  await u.deleteOne();
  res.redirect('/users?ok=1');
});

module.exports = router;