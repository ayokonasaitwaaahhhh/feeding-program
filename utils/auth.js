const crypto = require('crypto');
const User = require('../models/User');
const Beneficiary = require('../models/Beneficiary');

const COOKIE = 'wn_auth';
const MAX_AGE_MS = 12 * 60 * 60 * 1000;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 8;

const secret = () => process.env.SESSION_SECRET || '';
const hmac = (s) => crypto.createHmac('sha256', secret()).update(s).digest('hex');

function checkConfig() {
  if (secret().length < 16) throw new Error('Ilagay sa .env ang SESSION_SECRET (hindi bababa sa 16 na character).');
}

// ---------- Password (scrypt; walang dagdag na package) ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${crypto.scryptSync(String(pw), salt, 64).toString('hex')}`;
}
function verifyPassword(pw, stored) {
  try {
    const [s, h] = String(stored).split(':');
    const a = crypto.scryptSync(String(pw), Buffer.from(s, 'hex'), 64);
    const b = Buffer.from(h, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch (e) {
    return false;
  }
}
const DUMMY = hashPassword('dummy-password'); // para pantay ang oras ng sagot kahit walang user

// ---------- Session cookie (naka-sign) ----------
function makeToken(userId) {
  const body = `${userId}.${Date.now() + MAX_AGE_MS}`;
  return `${body}.${hmac(body)}`;
}
function readToken(tok) {
  const p = String(tok || '').split('.');
  if (p.length !== 3) return null;
  const [id, exp, sig] = p;
  const a = Buffer.from(sig);
  const b = Buffer.from(hmac(`${id}.${exp}`));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b) || Number(exp) <= Date.now()) return null;
  return /^[a-f0-9]{24}$/.test(id) ? id : null;
}
function cookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((c) => {
    const i = c.indexOf('=');
    if (i > 0) out[c.slice(0, i).trim()] = c.slice(i + 1).trim();
  });
  return out;
}
function setCookie(req, res, userId) {
  res.append(
    'Set-Cookie',
    `${COOKIE}=${makeToken(userId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_MS / 1000}${req.secure ? '; Secure' : ''}`
  );
}
const clearCookie = (res) => res.append('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);

async function loadUser(req, res, next) {
  try {
    const id = readToken(cookies(req)[COOKIE]);
    const u = id ? await User.findById(id) : null;
    if (u && u.isActive) req.user = u;
    res.locals.user = req.user || null;
    next();
  } catch (e) {
    next(e);
  }
}

// Harang sa lahat ng page maliban sa login (at demo login) at /healthz
function gate(req, res, next) {
  if (req.user || req.path === '/login' || req.path.startsWith('/login/') || req.path === '/healthz') return next();
  if (req.method === 'GET') return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
  res.status(401).type('text').send('Login required');
}

const safeNext = (v) => {
  const s = String(v || '');
  return s.startsWith('/') && !s.startsWith('//') && !/[\\\r\n]/.test(s) ? s : '/';
};

// ---------- Limitasyon sa maling subok ----------
const fails = new Map();
function blocked(key) {
  const f = fails.get(key);
  if (!f) return false;
  if (Date.now() - f.first > WINDOW_MS) {
    fails.delete(key);
    return false;
  }
  return f.n >= MAX_FAILS;
}
function recordFail(key) {
  const f = fails.get(key);
  if (!f || Date.now() - f.first > WINDOW_MS) fails.set(key, { n: 1, first: Date.now() });
  else f.n++;
}
const clearFails = (key) => fails.delete(key);

// ---------- Demo mode (naka-off maliban kung DEMO_MODE=on) ----------
// Dalawa lang ang demo role. WALANG demo para sa Admin.
const demoEnabled = () => /^(on|true|1|yes)$/i.test(process.env.DEMO_MODE || '');
const DEMO_ROLES = {
  coordinator: 'Demo Head Feeding Coordinator',
  teacher: 'Demo Teacher',
};

async function demoUser(role) {
  if (!demoEnabled() || !DEMO_ROLES[role]) return null;
  const username = `demo-${role}`;
  let u = await User.findOne({ username });
  if (u && !u.isDemo) return null; // huwag galawin ang totoong account na may ganitong pangalan

  if (!u) {
    u = new User({
      username,
      name: DEMO_ROLES[role],
      role,
      isDemo: true,
      passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')), // walang nakakaalam nito
    });
  }
  u.role = role; // laging tama ang role, kahit may nagbago sa database

  if (role === 'teacher') {
    // Ang section na pinakamarami ang bata, para hindi blangko ang demo
    const top = await Beneficiary.aggregate([
      { $match: { status: 'Active' } },
      { $group: { _id: '$section', n: { $sum: 1 } } },
      { $sort: { n: -1 } },
      { $limit: 1 },
    ]);
    u.sections = top.length && top[0]._id ? [top[0]._id] : [];
  } else {
    u.sections = [];
  }

  u.isActive = true;
  u.lastLoginAt = new Date();
  await u.save();
  return u;
}

// ---------- Unang Admin (isang beses lang, kapag walang user) ----------
async function ensureAdmin() {
  if (await User.countDocuments()) return;
  const pw = process.env.ADMIN_PASSWORD || process.env.APP_PASSWORD;
  if (!pw || pw.length < 8) {
    throw new Error('Wala pang user. Ilagay sa .env ang ADMIN_PASSWORD (hindi bababa sa 8 na character).');
  }
  const username = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
  await User.create({ username, name: 'Administrator', role: 'admin', passwordHash: hashPassword(pw) });
  console.log(`✅ Nagawa ang unang Admin: ${username}`);
}

module.exports = {
  checkConfig, hashPassword, verifyPassword, DUMMY, setCookie, clearCookie,
  loadUser, gate, safeNext, blocked, recordFail, clearFails, ensureAdmin,
  demoEnabled, demoUser,
};