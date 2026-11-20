const Attendance = require('../models/Attendance');

const DAY = 24 * 60 * 60 * 1000;
const LOW_RATE = 80;
const STATUSES = ['Present', 'Absent', 'Excused'];

const pad = (n) => String(n).padStart(2, '0');

// Petsa ngayon (oras ng computer) bilang "YYYY-MM-DD"
function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const parse = (str) => new Date(str + 'T00:00:00Z');
const utcDateStr = (d) => new Date(d).toISOString().slice(0, 10);

function isWeekday(str) {
  const w = parse(str).getUTCDay();
  return w >= 1 && w <= 5;
}

function addDays(str, n) {
  return utcDateStr(new Date(parse(str).getTime() + n * DAY));
}

// Bilang ng Lunes hanggang Biyernes mula start hanggang end (kasama ang dalawa)
function countWeekdays(startStr, endStr) {
  let n = 0;
  for (let d = startStr; d <= endStr; d = addDays(d, 1)) if (isWeekday(d)) n++;
  return n;
}

function cycleRange(cycle) {
  return { start: utcDateStr(cycle.startDate), end: utcDateStr(cycle.endDate) };
}

// Pinakahuling puwedeng i-record (ngayon, o ang huling araw ng cycle)
function maxDate(cycle) {
  const today = localDateStr();
  const { end } = cycleRange(cycle);
  return today < end ? today : end;
}

// Ibabalik ang { key, vars } ng mensaheng kailangang isalin kung hindi puwede ang petsa, o null kung okay
function checkDate(date, cycle) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || isNaN(parse(date))) return { key: 'att.err_date' };
  if (!cycle) return { key: 'att.err_nocycle' };
  if (!isWeekday(date)) return { key: 'att.err_weekend' };
  const { start, end } = cycleRange(cycle);
  if (date < start || date > end) return { key: 'att.err_outside', vars: { start, end } };
  if (date > localDateStr()) return { key: 'att.err_future' };
  return null;
}

function dayParts(str, locale = 'en-PH') {
  const d = parse(str);
  return {
    dow: d.toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' }),
    md: d.toLocaleDateString(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }),
  };
}

function longDate(str, locale = 'en-PH') {
  return parse(str).toLocaleDateString(locale, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

// Ang huling n na feeding days (Lunes hanggang Biyernes) sa loob ng cycle, mula luma hanggang bago
function recentFeedingDays(cycle, n) {
  if (!cycle) return [];
  const { start } = cycleRange(cycle);
  let d = maxDate(cycle);
  while (!isWeekday(d)) d = addDays(d, -1);
  const out = [];
  while (d >= start && out.length < n) {
    out.push(d);
    d = addDays(d, -1);
    while (!isWeekday(d)) d = addDays(d, -1);
  }
  return out.reverse();
}

// Susunod (dir = 1) o nakaraang (dir = -1) feeding day; null kung wala na sa saklaw
function neighborDay(date, dir, cycle) {
  if (!cycle) return null;
  const { start } = cycleRange(cycle);
  let d = addDays(date, dir);
  while (!isWeekday(d)) d = addDays(d, dir);
  return d >= start && d <= maxDate(cycle) ? d : null;
}

// Attendance stats ng isang bata sa aktibong cycle (para sa profile page)
async function profileStats(beneficiaryId, cycle, locale = 'en-PH') {
  if (!cycle) return null;
  const { start, end } = cycleRange(cycle);
  const today = localDateStr();
  const upTo = today < end ? today : end;

  const recs = await Attendance.find({
    beneficiary: beneficiaryId,
    date: { $gte: start, $lte: end },
  }).select('date status');

  const byDate = Object.fromEntries(recs.map((r) => [r.date, r.status]));
  const count = (s) => recs.filter((r) => r.status === s).length;
  const present = count('Present');
  const absent = count('Absent');
  const excused = count('Excused');
  const recorded = present + absent + excused;
  const rate = recorded ? Math.round((present / recorded) * 100) : null;

  return {
    present,
    absent,
    excused,
    recorded,
    expected: upTo >= start ? countWeekdays(start, upTo) : 0,
    rate,
    low: rate !== null && rate < LOW_RATE,
    strip: recentFeedingDays(cycle, 14).map((d) => ({
      date: d,
      ...dayParts(d, locale),
      status: byDate[d] || null,
    })),
  };
}

module.exports = {
  LOW_RATE,
  STATUSES,
  localDateStr,
  isWeekday,
  addDays,
  countWeekdays,
  cycleRange,
  maxDate,
  checkDate,
  dayParts,
  longDate,
  recentFeedingDays,
  neighborDay,
  profileStats,
};