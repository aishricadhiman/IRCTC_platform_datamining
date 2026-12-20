// Formatting helpers. Railway dates are 'YYYY-MM-DD' strings in IST, so they are
// handled as plain calendar dates and never shifted by the viewer's timezone.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const IST_OFFSET_MS = 330 * 60 * 1000;
const pad = (n) => String(n).padStart(2, '0');

export function dayIndex(dateStr) {
  return new Date(`${dateStr}T00:00:00Z`).getUTCDay();
}

export function formatDate(dateStr, style = 'short') {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const day = DAYS[dayIndex(dateStr)];
  switch (style) {
    case 'long':
      return `${day}, ${pad(d)} ${MONTHS[m - 1]} ${y}`;
    case 'irctc':
      return `${pad(d)}-${MONTHS[m - 1]}-${y}`;
    case 'numeric':
      return `${pad(d)}/${pad(m)}/${y}`;
    case 'dayMonth':
      return `${pad(d)} ${MONTHS[m - 1]}`;
    default:
      return `${day}, ${pad(d)} ${MONTHS[m - 1]}`;
  }
}

export function nowIst() {
  const shifted = new Date(Date.now() + IST_OFFSET_MS);
  return {
    date: shifted.toISOString().slice(0, 10),
    time: `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}`,
  };
}

export const todayIst = () => nowIst().date;

export function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function formatDateTime(iso) {
  if (!iso) return '';
  const shifted = new Date(Date.parse(iso) + IST_OFFSET_MS);
  const date = shifted.toISOString().slice(0, 10);
  return `${formatDate(date, 'irctc')} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())} IST`;
}

export function formatDuration(minutes) {
  if (minutes == null) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${pad(h)}:${pad(m)}`;
}

export function formatDurationWords(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h ? `${h} hr ` : ''}${m} min`;
}

const rupee = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
const rupee2 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export function formatCurrency(amount, { decimals = false } = {}) {
  if (amount == null || Number.isNaN(Number(amount))) return '₹ --';
  const value = Number(amount);
  const useDecimals = decimals || !Number.isInteger(value);
  return `₹${(useDecimals ? rupee2 : rupee).format(value)}`;
}

export function titleCase(text = '') {
  return text
    .toLowerCase()
    .replace(/\b([a-z])/g, (c) => c.toUpperCase())
    .replace(/\b(Jn|Mgr|Ksr|Csmt|Smvt|Nr|Cntl|Ctl|Bg|Trm|Sss|Pt|Dd)\b/g, (w) => w.toUpperCase());
}

export const stationLabel = (station) => (station ? `${station.name} - ${station.code}` : '');

export function availabilityTone(type) {
  switch (type) {
    case 'AVAILABLE':
    case 'CNF':
      return 'available';
    case 'RAC':
      return 'rac';
    case 'WL':
      return 'waitlist';
    case 'REGRET':
      return 'regret';
    case 'CAN':
      return 'cancelled';
    case 'TRAIN_CANCELLED':
      return 'alert';
    default:
      return 'closed';
  }
}

export function minutesOfDay(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

// Which waiting list a code belongs to (see 04-reservation-quota-seat-allotment/src/quotaRules.js).
const WAITLIST_KINDS = [
  ['GNWL', 'Waitlist'],
  ['RLWL', 'Remote location waitlist'],
  ['PQWL', 'Pooled quota waitlist'],
  ['RSWL', 'Road-side waitlist'],
  ['TQWL', 'Tatkal waitlist'],
];

// "72% · High chance of confirmation", from the forecasting model.
export function predictionText(prediction) {
  if (!prediction) return '';
  return prediction.percent === undefined ? prediction.label : `${prediction.percent}% · ${prediction.label}`;
}

// Turns a railway availability code into something a passenger can read.
//
// The reservation system speaks in codes: AVAILABLE-0123, GNWL4, RAC12, REGRET.
// People do not. This splits the code into a word and a number so the UI can show
// "Available · 123 left" while keeping the original code as a tooltip for anyone
// who wants it (and for staff, who do read the codes).
export function availabilityParts(availability) {
  if (!availability) return { word: '', detail: '', code: '' };
  const code = availability.label ?? '';
  const digits = Number((code.match(/(\d+)\s*$/) ?? [])[1] ?? NaN);
  const count = Number.isFinite(digits) ? digits : null;

  switch (availability.type) {
    case 'AVAILABLE':
      return { word: 'Available', detail: count ? `${count} left` : '', code };
    case 'CNF':
      return { word: 'Confirmed', detail: '', code };
    case 'RAC':
      return { word: 'RAC', detail: count ? `position ${count}` : 'shared berth', code };
    case 'WL': {
      const kind = WAITLIST_KINDS.find(([prefix]) => code.startsWith(prefix))?.[1] ?? 'Waitlist';
      return { word: kind, detail: count ? `${count} ahead` : '', code };
    }
    case 'REGRET':
      return { word: 'No berths', detail: 'booking closed', code };
    case 'CAN':
      return { word: 'Cancelled', detail: '', code };
    default:
      return { word: code || 'Not available', detail: '', code };
  }
}
