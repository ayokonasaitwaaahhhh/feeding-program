const crypto = require('crypto');

const COOKIE = 'fp_auth';
const MAX_AGE_MS = 12 * 60 * 60 * 1000;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 8;

// Naka-on lang ang gate kapag may APP_PASSWORD sa .env
const enabled = () => !!process.env.APP_PASSWORD;
const secret = () => process.env.SESSION_SECRET || '';

const hmac = (s) => crypto.createHmac('sha256', secret()).update(s).digest('hex');
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();

// Itigil ang pag-start kung naka-on ang gate pero mahina ang SESSION_SECRET
function checkConfig() {
  if (enabled() && secret().length < 16) {
    throw new Error('Ilagay sa .env ang SESSION_SECRET na hindi bababa sa 16 na character kapag may APP_PASSWORD.');
  }
}

function makeToken() {
  const exp = String(Date.now() + MAX_AGE_MS);
  return `${exp}.${hmac(exp)}`;
}

function validToken(tok) {
  if (!tok || typeof tok !== 'string') return false;
  const [exp, sig] = tok.split('.');
  if (!exp || !sig) return false;
  const a = Buffer.from(sig);
  const b = Buffer.from(hmac(exp));
  return a.length === b.length && crypto.timingSafeEqual(a, b) && Number(exp) > Date.now();
}

function cookies(req) {
  const out = {};
  String(req.headers.cookie || '')
    .split(';')
    .forEach((p) => {
      const i = p.indexOf('=');
      if (i > 0) out[p.slice(0, i).trim()] = p.slice(i + 1).trim();
    });
  return out;
}

const isAuthed = (req) => validToken(cookies(req)[COOKIE]);
const passwordOk = (input) => crypto.timingSafeEqual(sha(input), sha(process.env.APP_PASSWORD || ''));

function safeNext(v) {
  const s = String(v || '');
  return s.startsWith('/') && !s.startsWith('//') && !/[\\\r\n]/.test(s) ? s : '/';
}

// Limitasyon sa maling subok (kada IP)
const fails = new Map();
function blocked(ip) {
  const f = fails.get(ip);
  if (!f) return false;
  if (Date.now() - f.first > WINDOW_MS) {
    fails.delete(ip);
    return false;
  }
  return f.n >= MAX_FAILS;
}
function recordFail(ip) {
  const f = fails.get(ip);
  if (!f || Date.now() - f.first > WINDOW_MS) fails.set(ip, { n: 1, first: Date.now() });
  else f.n++;
}
const clearFails = (ip) => fails.delete(ip);

function setCookie(req, res) {
  const secure = req.secure ? '; Secure' : '';
  res.append(
    'Set-Cookie',
    `${COOKIE}=${makeToken()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_MS / 1000}${secure}`
  );
}

function clearCookie(res) {
  res.append('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

// Harang sa lahat ng page maliban sa /login at /healthz
function gate(req, res, next) {
  if (!enabled() || req.path === '/login' || req.path === '/healthz') return next();
  if (isAuthed(req)) return next();
  if (req.method === 'GET') return res.redirect('/login?next=' + encodeURIComponent(req.originalUrl));
  res.status(401).type('text').send('Login required');
}

module.exports = {
  enabled, checkConfig, isAuthed, passwordOk, safeNext,
  blocked, recordFail, clearFails, setCookie, clearCookie, gate,
};