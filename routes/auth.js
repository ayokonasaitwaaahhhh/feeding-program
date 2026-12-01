const express = require('express');
const router = express.Router();
const User = require('../models/User');
const auth = require('../utils/auth');

router.get('/login', (req, res) => {
  const dest = auth.safeNext(req.query.next);
  if (req.user) return res.redirect(dest);
  res.render('login', { error: '', dest, username: '' });
});

router.post('/login', async (req, res) => {
  const t = res.locals.t;
  const b = req.body || {};
  const username = String(b.username || '').trim().toLowerCase();
  const dest = auth.safeNext(b.next);
  const key = `${req.ip}|${username}`;

  if (auth.blocked(key)) return res.status(429).render('login', { error: t('login.blocked'), dest, username });

  const user = username ? await User.findOne({ username }) : null;
  const good = auth.verifyPassword(b.password, user ? user.passwordHash : auth.DUMMY);
  if (!user || !user.isActive || !good) {
    auth.recordFail(key);
    return res.status(401).render('login', { error: t('login.err'), dest, username });
  }
  auth.clearFails(key);
  user.lastLoginAt = new Date();
  await user.save();
  auth.setCookie(req, res, user._id);
  res.redirect(dest);
});

router.get('/logout', (req, res) => {
  auth.clearCookie(res);
  res.redirect('/login');
});

module.exports = router;