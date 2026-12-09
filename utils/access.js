// Sino ang puwede sa anong pahina. Admin ang may lahat.
function allowed(role, method, path) {
  const read = method === 'GET' || method === 'HEAD';
  const at = (p) => path === p || path.startsWith(p + '/');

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
  if (!req.user || allowed(req.user.role, req.method, req.path)) return next();
  if (req.method === 'GET') return res.status(403).render('error', { title: 'Error', code: 403 });
  res.status(403).type('text').send('Forbidden');
}

module.exports = { allowed, guard };