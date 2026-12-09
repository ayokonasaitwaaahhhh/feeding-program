// Sino ang puwede sa anong pahina. Admin ang may lahat (maliban sa demo).
function allowed(role, method, path, isDemo = false) {
  const read = method === 'GET' || method === 'HEAD';
  const at = (p) => path === p || path.startsWith(p + '/');

  // ----- Demo account -----
  // Walang Users page, walang resulta ng Evaluation (pagsumite lang),
  // at Settings ay para sa demo Coordinator lang.
  if (isDemo) {
    if (at('/users')) return false;
    if (at('/evaluations')) return method === 'POST' && path === '/evaluations';
    if (at('/settings')) return role === 'coordinator';
  }

  if (role === 'admin') return true;
  if (at('/users') || at('/settings')) return false;
  if (at('/evaluations')) return method === 'POST' && path === '/evaluations'; // lahat puwedeng magsumite
  if (role === 'coordinator') return true;

  // ----- Teacher -----
  if (path === '/') return read;
  if (at('/beneficiaries')) return !/^\/beneficiaries\/[^/]+\/delete$/.test(path);
  if (at('/attendance')) return true;
  if (at('/menu') || at('/cycles') || at('/reports') || at('/gallery')) return read;
  if (at('/photos')) return read || path === '/photos/upload';
  return false; // sections, inventory, at iba pa
}

function guard(req, res, next) {
  if (!req.user || allowed(req.user.role, req.method, req.path, req.user.isDemo)) return next();
  if (req.method === 'GET') return res.status(403).render('error', { title: 'Error', code: 403 });
  res.status(403).type('text').send('Forbidden');
}

module.exports = { allowed, guard };