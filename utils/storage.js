const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const sharp = require('sharp');

// 'local' = folder na /uploads sa computer. 'cloudinary' = cloud (para sa naka-publish na website)
const PROVIDER = process.env.STORAGE === 'cloudinary' ? 'cloudinary' : 'local';
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'));
const CLOUD_FOLDER = process.env.CLOUDINARY_FOLDER || 'feeding-program';
const ALLOWED = ['jpeg', 'png', 'webp'];
const LIMIT_PIXELS = 40000000;

let cloudinary = null;
function cloud() {
  if (!cloudinary) {
    cloudinary = require('cloudinary').v2; // binabasa ang CLOUDINARY_URL mula sa .env
    cloudinary.config({ secure: true });
  }
  return cloudinary;
}

const badType = () => Object.assign(new Error('Unsupported image'), { code: 'BAD_TYPE' });

// Resize, ayusin ang pagkakatayo ng larawan, at TANGGALIN ang lahat ng metadata (EXIF/GPS)
async function processImage(buffer) {
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: LIMIT_PIXELS }).metadata();
  } catch (e) {
    throw badType();
  }
  if (!ALLOWED.includes(meta.format)) throw badType();

  try {
    const base = () =>
      sharp(buffer, { limitInputPixels: LIMIT_PIXELS }).rotate().flatten({ background: '#ffffff' });
    const main = await base()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    const thumb = await base().resize(400, 400, { fit: 'cover' }).jpeg({ quality: 72 }).toBuffer();
    return { main: main.data, thumb, width: main.info.width, height: main.info.height };
  } catch (e) {
    if (/pixel limit/i.test(e.message || '')) throw badType();
    throw e;
  }
}

// I-save ang larawan (at thumbnail nito). Ibinabalik ang mga detalyeng ilalagay sa Photo.
async function savePhoto(buffer, folder) {
  const p = await processImage(buffer);
  const id = crypto.randomBytes(12).toString('hex');
  const base = { width: p.width, height: p.height, bytes: p.main.length };

  if (PROVIDER === 'local') {
    const month = new Date().toISOString().slice(0, 7);
    await fs.promises.mkdir(path.join(UPLOAD_DIR, month), { recursive: true });
    const mainRef = `${month}/${id}.jpg`;
    const thumbRef = `${month}/${id}_t.jpg`;
    await fs.promises.writeFile(path.join(UPLOAD_DIR, mainRef), p.main);
    await fs.promises.writeFile(path.join(UPLOAD_DIR, thumbRef), p.thumb);
    return { provider: 'local', mainRef, thumbRef, ...base };
  }

  const c = cloud();
  const up = (buf, name) =>
    new Promise((resolve, reject) =>
      c.uploader
        .upload_stream(
          { folder: `${CLOUD_FOLDER}/${folder}`, public_id: name, resource_type: 'image' },
          (err, r) => (err ? reject(err) : resolve(r))
        )
        .end(buf)
    );
  const [m, t] = await Promise.all([up(p.main, id), up(p.thumb, `${id}_t`)]);
  return {
    provider: 'cloudinary',
    mainRef: m.public_id,
    thumbRef: t.public_id,
    mainUrl: m.secure_url,
    thumbUrl: t.secure_url,
    ...base,
  };
}

// Burahin ang mga file ng isang Photo (ayon sa provider na ginamit nang i-save ito)
async function removeFiles(photo) {
  try {
    if (photo.provider === 'local') {
      for (const ref of [photo.mainRef, photo.thumbRef]) {
        const full = path.join(UPLOAD_DIR, ref);
        if (full.startsWith(UPLOAD_DIR)) await fs.promises.unlink(full).catch(() => {});
      }
    } else {
      const c = cloud();
      await Promise.all(
        [photo.mainRef, photo.thumbRef].map((pid) =>
          c.uploader.destroy(pid, { resource_type: 'image', invalidate: true }).catch(() => {})
        )
      );
    }
  } catch (e) {
    console.error('Photo cleanup error:', e.message);
  }
}

// Ihatid ang larawan sa browser. Ang server ang tagapamagitan, kaya hindi nakikita ng browser ang URL ng Cloudinary.
async function send(photo, size, res, { download = false } = {}) {
  const ref = size === 'thumb' ? photo.thumbRef : photo.mainRef;
  res.set('Cache-Control', 'private, max-age=86400');
  if (download) res.attachment(`photo-${photo._id}.jpg`);

  if (photo.provider === 'local') {
    return res.sendFile(ref, { root: UPLOAD_DIR, headers: { 'Content-Type': 'image/jpeg' } }, (err) => {
      if (err && !res.headersSent) res.sendStatus(404);
    });
  }

  const r = await fetch(size === 'thumb' ? photo.thumbUrl : photo.mainUrl);
  if (!r.ok || !r.body) return res.sendStatus(502);
  res.type('image/jpeg');
  Readable.fromWeb(r.body).pipe(res);
}

module.exports = { PROVIDER, UPLOAD_DIR, savePhoto, removeFiles, send };