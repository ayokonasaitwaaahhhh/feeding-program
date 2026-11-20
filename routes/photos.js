const express = require('express');
const router = express.Router();
const multer = require('multer');
const mongoose = require('mongoose');
const Photo = require('../models/Photo');
const Item = require('../models/Item');
const StockBatch = require('../models/StockBatch');
const Section = require('../models/Section');
const Beneficiary = require('../models/Beneficiary');
const storage = require('../utils/storage');
const { removePhotos, safeReturn } = require('../utils/photos');
const { localDateStr } = require('../utils/attendance');

const isId = (id) => mongoose.isValidObjectId(id);
const KINDS = ['general', 'feeding', 'item', 'batch', 'student'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024, files: 6 },
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpeg|png|webp)$/.test(file.mimetype)) return cb(null, true);
    cb(Object.assign(new Error('Unsupported type'), { code: 'BAD_TYPE' }));
  },
}).array('photos', 6);

// Idagdag ang mensahe sa URL na babalikan (po = ok, pe = error)
function flag(url, key, val) {
  const u = new URL(url, 'http://x');
  u.searchParams.delete('po');
  u.searchParams.delete('pe');
  u.searchParams.set(key, val);
  return u.pathname + u.search + u.hash;
}

// ---------- UPLOAD ----------
// Sa form, ilagay muna ang mga hidden field (hal. returnTo) bago ang file input.
router.post('/upload', (req, res) => {
  upload(req, res, async (err) => {
    const t = res.locals.t;
    const b = req.body || {};
    const back = safeReturn(b.returnTo);
    const fail = (m) => res.redirect(flag(back, 'pe', m));

    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') return fail(t('photo.err_size'));
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') return fail(t('photo.err_count'));
      return fail(t('photo.err_type'));
    }

    try {
      const files = req.files || [];
      if (!files.length) return fail(t('photo.err_none'));

      const kind = KINDS.includes(b.kind) ? b.kind : 'general';
      const today = localDateStr();
      const takenOn = /^\d{4}-\d{2}-\d{2}$/.test(b.takenOn || '') && b.takenOn <= today ? b.takenOn : today;
      const caption = String(b.caption || '').trim().slice(0, 200) || undefined;
      const doc = { kind, caption, takenOn };

      // ----- Litrato ng estudyante: kailangan ang pahintulot -----
      if (kind === 'student') {
        if (!isId(b.beneficiary)) return fail(t('photo.err_notfound'));
        if (b.consent !== 'on') return fail(t('photo.err_consent_student'));
        const child = await Beneficiary.findById(b.beneficiary).select('photo');
        if (!child) return fail(t('photo.err_notfound'));

        const saved = await storage.savePhoto(files[0].buffer, 'student');
        const photo = await Photo.create({
          kind: 'student',
          beneficiary: child._id,
          takenOn,
          hasChildren: true,
          ...saved,
        });
        const oldId = child.photo;
        await Beneficiary.updateOne({ _id: child._id }, { $set: { photo: photo._id, photoConsent: true } });
        if (oldId) await removePhotos({ _id: oldId });
        return res.redirect(flag(back, 'po', 'up'));
      }

      // ----- Inventory: item o batch -----
      if (kind === 'item' || kind === 'batch') {
        let item = null;
        if (kind === 'batch') {
          if (!isId(b.batch)) return fail(t('photo.err_notfound'));
          const batch = await StockBatch.findById(b.batch);
          if (!batch) return fail(t('photo.err_notfound'));
          doc.batch = batch._id;
          item = await Item.findById(batch.item);
        } else {
          if (!isId(b.item)) return fail(t('photo.err_notfound'));
          item = await Item.findById(b.item);
        }
        if (!item) return fail(t('photo.err_notfound'));
        doc.item = item._id;
      } else {
        // ----- Feeding o iba pa -----
        doc.hasChildren = b.hasChildren === 'on';
        if (doc.hasChildren && b.consent !== 'on') return fail(t('photo.err_consent'));
        if (kind === 'feeding' && isId(b.section) && (await Section.exists({ _id: b.section }))) {
          doc.section = b.section;
        }
      }

      let ok = 0;
      for (const f of files) {
        try {
          const saved = await storage.savePhoto(f.buffer, kind);
          await Photo.create({ ...doc, ...saved });
          ok++;
        } catch (e) {
          if (e.code !== 'BAD_TYPE') throw e;
        }
      }
      if (!ok) return fail(t('photo.err_type'));
      res.redirect(flag(back, 'po', 'up'));
    } catch (e) {
      console.error('Photo upload error:', e.message);
      fail(t('photo.err_upload'));
    }
  });
});

// ---------- BURAHIN ----------
router.post('/:id/delete', async (req, res) => {
  const back = safeReturn((req.body || {}).returnTo);
  if (isId(req.params.id)) {
    const p = await Photo.findById(req.params.id);
    if (p) {
      if (p.kind === 'student' && p.beneficiary) {
        await Beneficiary.updateOne(
          { _id: p.beneficiary, photo: p._id },
          { $unset: { photo: 1 }, $set: { photoConsent: false } }
        );
      }
      await removePhotos({ _id: p._id });
    }
  }
  res.redirect(flag(back, 'po', 'del'));
});

// ---------- IHATID ANG LARAWAN ----------
async function serve(req, res, size) {
  if (!isId(req.params.id)) return res.sendStatus(404);
  const p = await Photo.findById(req.params.id);
  if (!p) return res.sendStatus(404);
  await storage.send(p, size, res, { download: req.query.dl === '1' });
}
router.get('/:id/file', (req, res, next) => serve(req, res, 'main').catch(next));
router.get('/:id/thumb', (req, res, next) => serve(req, res, 'thumb').catch(next));

module.exports = router;