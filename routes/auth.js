const express = require('express');
const router = express.Router();
const auth = require('../utils/auth');

router.get('/login', (req, res) => {
  if (!auth.enabled()) return res.redirect('/');
  const dest = auth.safeNext(req.query.next);
  if (auth.isAuthed(req)) return res.redirect(dest);
  res.render('login', { error: '', dest });
});

router.post('/login', (req, res) => {
  const t = res.locals.t;
  if (!auth.enabled()) return res.redirect('/');
  const body = req.body || {};
  const dest = auth.safeNext(body.next);

  if (auth.blocked(req.ip)) return res.status(429).render('login', { error: t('login.blocked'), dest });

  if (auth.passwordOk(body.password)) {
    auth.clearFails(req.ip);
    auth.setCookie(req, res);
    return res.redirect(dest);
  }
  auth.recordFail(req.ip);
  res.status(401).render('login', { error: t('login.err'), dest });
});

router.get('/logout', (req, res) => {
  auth.clearCookie(res);
  res.redirect('/login');
});

module.exports = router;