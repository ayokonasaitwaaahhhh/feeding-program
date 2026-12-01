// 9 categories x 5 tanong (ayon sa ISO/IEC 25010). Key ng sagot: c1q1 ... c9q5
const CATEGORIES = Array.from({ length: 9 }, (_, i) => ({
  id: i + 1,
  keys: [1, 2, 3, 4, 5].map((q) => `c${i + 1}q${q}`),
}));
const ALL_KEYS = CATEGORIES.flatMap((c) => c.keys);
const ROLES = ['Teacher', 'Coordinator', 'Head', 'Expert', 'Other'];

const mean = (arr) => {
  const a = arr.filter((n) => Number.isFinite(n));
  return a.length ? Math.round((a.reduce((s, n) => s + n, 0) / a.length) * 100) / 100 : null;
};

function interpKey(m) {
  if (m == null) return null;
  if (m >= 4.21) return 5;
  if (m >= 3.41) return 4;
  if (m >= 2.61) return 3;
  if (m >= 1.81) return 2;
  return 1;
}

module.exports = { CATEGORIES, ALL_KEYS, ROLES, mean, interpKey };