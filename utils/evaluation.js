const F_KEYS = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8']; // Functionality
const U_KEYS = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8']; // Usability
const ALL_KEYS = [...F_KEYS, ...U_KEYS];
const ROLES = ['Teacher', 'Coordinator', 'Head', 'Other'];

const mean = (arr) =>
  arr.length ? Math.round((arr.reduce((a, n) => a + n, 0) / arr.length) * 100) / 100 : null;

// Batayan ng interpretasyon (5-point Likert): 5 hanggang 1
function interpKey(m) {
  if (m == null) return null;
  if (m >= 4.21) return 5;
  if (m >= 3.41) return 4;
  if (m >= 2.61) return 3;
  if (m >= 1.81) return 2;
  return 1;
}

module.exports = { F_KEYS, U_KEYS, ALL_KEYS, ROLES, mean, interpKey };