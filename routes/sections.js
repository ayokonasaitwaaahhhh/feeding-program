const express = require('express');
const router = express.Router();
const Section = require('../models/Section');

const GRADE_ORDER = ['Kinder', '1', '2', '3', '4', '5', '6'];

router.get('/', async (req, res) => {
  const list = (await Section.find()).sort(
    (a, b) => GRADE_ORDER.indexOf(a.grade) - GRADE_ORDER.indexOf(b.grade) || a.name.localeCompare(b.name)
  );
  res.render('sections', { title: 'Sections', list, error: req.query.error || '' });
});

router.post('/', async (req, res) => {
  try {
    await Section.create(req.body);
    res.redirect('/sections');
  } catch (err) {
    const msg = res.locals.t(err.code === 11000 ? 'sec.err_dup' : 'sec.err_generic');
    res.redirect('/sections?error=' + encodeURIComponent(msg));
  }
});

router.post('/:id/delete', async (req, res) => {
  await Section.findByIdAndDelete(req.params.id);
  res.redirect('/sections');
});

module.exports = router;