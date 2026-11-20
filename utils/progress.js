const { calcAge, calcBmi, classifyBmi, distanceToNormal, RANK } = require('./nutrition');

const DAY = 24 * 60 * 60 * 1000;
const MIN_CHANGE = 0.2; // BMI points; mas maliit dito ay "pareho" lang
const round1 = (n) => Math.round(n * 10) / 10;

function snapshot(b, m) {
  const bmi = calcBmi(m.weightKg, m.heightCm);
  const age = calcAge(b.birthdate, new Date(m.date));
  return {
    date: m.date,
    weightKg: m.weightKg,
    heightCm: m.heightCm,
    bmi,
    status: classifyBmi(bmi, age),
    dist: distanceToNormal(bmi, age),
  };
}

// Mga sukat na pasok sa aktibong feeding cycle (kung wala, lahat ng sukat)
function windowMeasurements(b, cycle) {
  let ms = b.measurements.filter((m) => m.weightKg && m.heightCm);
  if (cycle) {
    // -1 araw na palugit dahil sa pagkakaiba ng oras (UTC vs oras sa Pilipinas)
    const start = new Date(new Date(cycle.startDate).getTime() - DAY);
    const end = new Date(new Date(cycle.endDate).getTime() + DAY);
    ms = ms.filter((m) => new Date(m.date) >= start && new Date(m.date) < end);
  }
  return ms.sort((x, y) => new Date(x.date) - new Date(y.date));
}

// state: none (walang sukat), baseline (isa pa lang), tracked (may dalawa o higit)
function evaluate(b, cycle) {
  const ms = windowMeasurements(b, cycle);
  if (ms.length === 0) return { state: 'none' };

  const first = snapshot(b, ms[0]);
  const last = snapshot(b, ms[ms.length - 1]);
  if (ms.length < 2) return { state: 'baseline', first, last };

  const rf = RANK[first.status];
  const rl = RANK[last.status];
  let progress = 'same';
  if (rf != null && rl != null) {
    if (Math.abs(rl) < Math.abs(rf)) progress = 'improved';
    else if (Math.abs(rl) > Math.abs(rf)) progress = 'declined';
  }
  if (progress === 'same' && first.dist != null && last.dist != null) {
    const d = Math.abs(first.dist) - Math.abs(last.dist);
    if (d >= MIN_CHANGE) progress = 'improved';
    else if (d <= -MIN_CHANGE) progress = 'declined';
  }

  // Ilang % na ng layo papuntang Normal ang nalakbay
  let towardNormal = null;
  if (first.dist != null && last.dist != null) {
    const a = Math.abs(first.dist);
    const z = Math.abs(last.dist);
    towardNormal = a === 0 ? (z === 0 ? 100 : 0) : Math.max(0, Math.min(100, Math.round(((a - z) / a) * 100)));
  }

  const target = b.targetStatus || 'Normal';
  const reached = RANK[last.status] != null && Math.abs(RANK[last.status]) <= Math.abs(RANK[target]);

  return {
    state: 'tracked',
    first,
    last,
    count: ms.length,
    days: Math.round((new Date(last.date) - new Date(first.date)) / DAY),
    bmiChange: round1(last.bmi - first.bmi),
    progress,
    towardNormal,
    reached,
    target,
  };
}

// Kailan ang susunod na weigh-in?
function followUp(b, cycle) {
  if (b.status !== 'Active') return null;
  const every = cycle ? cycle.followUpEveryDays : 30;
  const ended = !!(cycle && new Date(cycle.endDate).getTime() + DAY < Date.now());

  if (!b.lastMeasuredAt) return { never: true, overdue: true, every, ended };

  const last = new Date(b.lastMeasuredAt).getTime();
  const daysSince = Math.floor((Date.now() - last) / DAY);
  return {
    never: false,
    overdue: !ended && daysSince > every,
    daysSince,
    dueDate: new Date(last + every * DAY),
    every,
    ended,
  };
}

module.exports = { evaluate, followUp, DAY, round1 };