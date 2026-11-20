function calcAge(birthdate, onDate = new Date()) {
  if (!birthdate) return null;
  const b = new Date(birthdate);
  let age = onDate.getFullYear() - b.getFullYear();
  const m = onDate.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && onDate.getDate() < b.getDate())) age--;
  return age >= 0 ? age : null;
}

function calcBmi(weightKg, heightCm) {
  if (!weightKg || !heightCm) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

// APPROXIMATE cutoffs lang ito para sa demo.
// Ang totoong DepEd/WHO ay gumagamit ng BMI-for-age table (kada edad at kasarian).
const BANDS = [
  { maxAge: 6,  sw: 12.0, w: 13.0, ow: 16.8, ob: 18.5 },
  { maxAge: 8,  sw: 12.3, w: 13.3, ow: 17.4, ob: 19.5 },
  { maxAge: 10, sw: 12.8, w: 13.9, ow: 18.4, ob: 21.0 },
  { maxAge: 12, sw: 13.5, w: 14.7, ow: 19.8, ob: 23.0 },
  { maxAge: 99, sw: 14.5, w: 15.7, ow: 21.5, ob: 25.0 },
];

function bandFor(age) {
  if (age == null) return null;
  return BANDS.find((b) => age <= b.maxAge);
}

function classifyBmi(bmi, age) {
  const c = bandFor(age);
  if (bmi == null || !c) return 'Not Assessed';
  if (bmi < c.sw) return 'Severely Wasted';
  if (bmi < c.w) return 'Wasted';
  if (bmi >= c.ob) return 'Obese';
  if (bmi >= c.ow) return 'Overweight';
  return 'Normal';
}

// Layo ng BMI sa "Normal" range.
// 0 = nasa Normal, negatibo = kulang, positibo = sobra.
function distanceToNormal(bmi, age) {
  const c = bandFor(age);
  if (bmi == null || !c) return null;
  if (bmi < c.w) return Math.round((bmi - c.w) * 10) / 10;
  if (bmi >= c.ow) return Math.round((bmi - c.ow) * 10) / 10;
  return 0;
}

// Mas malapit sa 0 = mas malapit sa Normal
const RANK = { 'Severely Wasted': -2, Wasted: -1, Normal: 0, Overweight: 1, Obese: 2 };

function trend(first, last) {
  if (!(first in RANK) || !(last in RANK)) return null;
  const a = Math.abs(RANK[first]);
  const b = Math.abs(RANK[last]);
  if (b < a) return 'better';
  if (b > a) return 'worse';
  return 'same';
}

module.exports = { calcAge, calcBmi, classifyBmi, distanceToNormal, trend, RANK };