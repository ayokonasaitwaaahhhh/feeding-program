const express = require('express');
const router = express.Router();
const { getSettings, saveSettings } = require('../utils/settings');

const LANGUAGES = ['taglish', 'en', 'fil'];
const ANIMATIONS = ['full', 'reduced', 'off'];
const MASCOTS = ['🍎', '🐥', '🦉', '🐻', '🐰', '🦊'];

router.get('/', async (req, res) => {
  res.render('settings', {
    title: 'Settings',
    settings: await getSettings(),
    saved: req.query.saved === '1',
    LANGUAGES,
    ANIMATIONS,
    MASCOTS,
  });
});

router.post('/', async (req, res) => {
  const b = req.body;
  const clean = (v) => String(v || '').trim().slice(0, 80);
  const data = {
    schoolName: clean(b.schoolName),
    schoolYear: clean(b.schoolYear),
    coordinatorName: clean(b.coordinatorName),
    principalName: clean(b.principalName),
    showPhotosInLists: b.showPhotosInLists === 'on',
  };
  if (LANGUAGES.includes(b.language)) data.language = b.language;
  if (ANIMATIONS.includes(b.animations)) data.animations = b.animations;
  if (MASCOTS.includes(b.mascot)) data.mascot = b.mascot;

  await saveSettings(data);
  res.redirect('/settings?saved=1');
});

module.exports = router;