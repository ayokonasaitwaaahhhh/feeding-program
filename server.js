require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const Beneficiary = require('./models/Beneficiary');
const Cycle = require('./models/Cycle');
const Item = require('./models/Item');
const Photo = require('./models/Photo');
const { profileStats } = require('./utils/attendance');
const { getSettings } = require('./utils/settings');
const { makeT, LANG_CODES } = require('./utils/i18n');
const { removePhotos } = require('./utils/photos');
const { CATEGORIES } = require('./utils/evaluation');
const auth = require('./utils/auth');
const access = require('./utils/access');
const scope = require('./utils/scope');

auth.checkConfig();

const app = express();
app.disable('x-powered-by');
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.get('/healthz', (req, res) => res.type('text').send('ok'));
app.get('/favicon.ico', (req, res) => res.status(204).end());

app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'SAMEORIGIN' });
  next();
});

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const escHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Settings, wika, at mga tulong para sa lahat ng view
app.use(async (req, res, next) => {
  try {
    const settings = await getSettings();
    res.locals.settings = settings;
    res.locals.lang = settings.language;
    res.locals.langCode = LANG_CODES[settings.language] || 'tl';
    res.locals.fx = settings.animations;
    res.locals.t = makeT(settings.language);
    res.locals.evalCats = CATEGORIES;
    res.locals.photoFlash = {
      ok: ['up', 'del'].includes(req.query.po) ? req.query.po : '',
      error: String(req.query.pe || '').slice(0, 200),
    };
    res.locals.av = (b, ctx) => {
      if (b && b.photo && b.photoConsent && (ctx === 'profile' || settings.showPhotosInLists)) {
        return `<img class="av-img" src="/photos/${b.photo}/thumb" alt="" loading="lazy">`;
      }
      return escHtml((b && b.avatar) || '🐻');
    };
    next();
  } catch (err) {
    next(err);
  }
});

// ----- Login, role, at saklaw -----
app.use(auth.loadUser);
app.use((req, res, next) => {
  res.locals.can = (p) => !!req.user && access.allowed(req.user.role, 'GET', p, req.user.isDemo);
  next();
});
app.use('/', require('./routes/auth'));
app.use(auth.gate);
app.use(access.guard);
app.use((req, res, next) => {
  // Teacher: lahat ng query sa Beneficiary at Section ay limitado sa sariling section
  if (req.user && req.user.role === 'teacher') {
    return scope.run({ role: 'teacher', sectionIds: [...req.user.sections] }, next);
  }
  next();
});

// ----- Paglilinis ng litrato kapag may binurang record -----
const validId = (id) => mongoose.isValidObjectId(id);
const cleanup = (fn) => async (req, res, next) => {
  try {
    await fn(req);
  } catch (e) {
    console.error('Photo cleanup:', e.message);
  }
  next();
};
app.post('/beneficiaries/:id/delete', cleanup(async (req) => {
  if (validId(req.params.id)) await removePhotos({ beneficiary: req.params.id });
}));
app.post('/inventory/:id/delete', cleanup(async (req) => {
  if (validId(req.params.id)) await removePhotos({ item: req.params.id });
}));
app.post('/inventory/sample/clear', cleanup(async () => {
  const ids = await Item.find({ isSample: true }).distinct('_id');
  if (ids.length) await removePhotos({ item: { $in: ids } });
}));

// ----- Datos para sa mga pahina ng Inventory -----
app.get('/inventory', async (req, res, next) => {
  try {
    const rows = await Photo.find({ kind: 'item' }).sort({ createdAt: -1 }).select('item');
    const covers = {};
    rows.forEach((r) => {
      if (r.item && !covers[r.item]) covers[r.item] = String(r._id);
    });
    res.locals.itemCovers = covers;
  } catch (e) {
    console.error('Cover error:', e.message);
  }
  next();
});
app.get('/inventory/:id', async (req, res, next) => {
  try {
    if (validId(req.params.id)) {
      res.locals.itemPhotos = await Photo.find({ item: req.params.id }).sort({ takenOn: -1, createdAt: -1 });
    }
  } catch (e) {
    console.error('Item photos error:', e.message);
  }
  next();
});

// Attendance stats para sa profile ng bata
app.get('/beneficiaries/:id', async (req, res, next) => {
  try {
    if (validId(req.params.id)) {
      const cycle = await Cycle.findOne({ isActive: true });
      const locale = res.locals.lang === 'fil' ? 'fil-PH' : 'en-PH';
      res.locals.attendance = await profileStats(req.params.id, cycle, locale);
    }
  } catch (err) {
    console.error('Attendance stats error:', err.message);
  }
  next();
});

app.use('/', require('./routes/dashboard'));
app.use('/beneficiaries', require('./routes/beneficiaries'));
app.use('/sections', require('./routes/sections'));
app.use('/cycles', require('./routes/cycles'));
app.use('/menu', require('./routes/menu'));
app.use('/attendance', require('./routes/attendance'));
app.use('/inventory', require('./routes/inventory'));
app.use('/gallery', require('./routes/gallery'));
app.use('/photos', require('./routes/photos'));
app.use('/reports', require('./routes/reports'));
app.use('/users', require('./routes/users'));
app.use('/settings', require('./routes/settings'));
app.use('/evaluations', require('./routes/evaluation'));

app.use((req, res) => {
  if (!res.locals.t) return res.status(404).type('text').send('Not found');
  res.status(404).render('error', { title: 'Error', code: 404 });
});
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  if (!res.locals.t) return res.status(500).type('text').send('Server error');
  res.status(500).render('error', { title: 'Error', code: 500 });
});

async function backfillLastMeasured() {
  const docs = await Beneficiary.find({
    lastMeasuredAt: { $exists: false },
    'measurements.0': { $exists: true },
  }).select('measurements');
  for (const d of docs) {
    const last = Math.max(...d.measurements.map((m) => new Date(m.date).getTime()));
    await Beneficiary.updateOne({ _id: d._id }, { $set: { lastMeasuredAt: new Date(last) } });
  }
}

const PORT = process.env.PORT || 3000;

mongoose
  .connect(process.env.MONGODB_URI)
  .then(async () => {
    console.log('MongoDB connected');
    await auth.ensureAdmin();
    await backfillLastMeasured();
    if (process.env.NODE_ENV === 'production' && process.env.STORAGE !== 'cloudinary') {
      console.warn('⚠️  Local ang storage ng litrato; nabubura ito sa karamihan ng libreng hosting.');
    }
    if (auth.demoEnabled()) console.warn('⚠️  DEMO_MODE ay naka-on: kahit sino na may link ay makakapasok bilang demo.');
    app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
  })
  .catch((err) => console.error('Startup error:', err.message));