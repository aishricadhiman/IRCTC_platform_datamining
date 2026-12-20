// All railway times are Indian Standard Time. Dates travel through the API as
// 'YYYY-MM-DD' strings and times as 'HH:MM', so the server's own timezone never matters.

const IST_OFFSET_MINUTES = 330;
const DAY_MS = 24 * 60 * 60 * 1000;
export const DAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

const pad = (n) => String(n).padStart(2, '0');

export function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function diffDays(laterDateStr, earlierDateStr) {
  const a = Date.parse(`${laterDateStr}T00:00:00Z`);
  const b = Date.parse(`${earlierDateStr}T00:00:00Z`);
  return Math.round((a - b) / DAY_MS);
}

export function dayOfWeek(dateStr) {
  return new Date(`${dateStr}T00:00:00Z`).getUTCDay();
}

export function timeToMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes) {
  const minutes = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

// Epoch milliseconds for an IST wall-clock date and time.
export function istToEpoch(dateStr, hhmm = '00:00') {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  return Date.UTC(y, mo - 1, d, h, mi) - IST_OFFSET_MINUTES * 60 * 1000;
}

export function nowIst(nowMs = Date.now()) {
  const shifted = new Date(nowMs + IST_OFFSET_MINUTES * 60 * 1000);
  return {
    date: shifted.toISOString().slice(0, 10),
    time: `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`,
    epoch: nowMs,
  };
}

export function todayIst() {
  return nowIst().date;
}
