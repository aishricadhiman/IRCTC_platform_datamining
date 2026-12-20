import { addDays, formatCurrency, formatDate, todayIst } from '../shared/utils/format';

export { addDays, formatCurrency, formatDate, todayIst };

export const DATE_PRESETS = [
  { id: 'today', label: 'Today', days: 0 },
  { id: '7d', label: 'Last 7 days', days: 6 },
  { id: '30d', label: 'Last 30 days', days: 29 },
  { id: '90d', label: 'Last 90 days', days: 89 },
];

export const rangeFor = (preset) => {
  const to = todayIst();
  const found = DATE_PRESETS.find((p) => p.id === preset) ?? DATE_PRESETS[1];
  return { from: addDays(to, -found.days), to };
};

// ₹2.14L / ₹21.4K — KPI tiles need the magnitude, not the last rupee.
export function compactCurrency(value) {
  const n = Number(value ?? 0);
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}K`;
  return `${sign}₹${Math.round(abs)}`;
}

export function compactNumber(value) {
  const n = Number(value ?? 0);
  if (Math.abs(n) >= 100000) return `${(n / 100000).toFixed(1)}L`;
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return new Intl.NumberFormat('en-IN').format(n);
}

export const formatPct = (value, digits = 1) => `${Number(value ?? 0).toFixed(digits)}%`;

export function relativeTime(iso) {
  if (!iso) return '--';
  const diff = Date.now() - Date.parse(iso);
  const mins = Math.round(diff / 60000);
  if (Number.isNaN(mins)) return '--';
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(iso.slice(0, 10), 'irctc');
}

export function shortDateTime(iso) {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  const time = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
  return `${formatDate(new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10), 'dayMonth')} · ${time}`;
}

// One colour per meaning, shared by every screen (see DESIGN_BRIEF).
export const BOOKING_STATUS_TONE = {
  CONFIRMED: 'success',
  BOOKED: 'success',
  PENDING: 'warning',
  CANCELLED: 'danger',
  FAILED: 'danger',
  EXPIRED: 'neutral',
};

export const PAYMENT_STATUS_TONE = {
  PAID: 'success',
  SUCCESS: 'success',
  INITIATED: 'warning',
  PENDING: 'warning',
  FAILED: 'danger',
  REFUNDED: 'info',
};

export const PAX_STATUS_TONE = { CNF: 'success', RAC: 'warning', WL: 'danger', CAN: 'neutral' };

export const SEVERITY_TONE = { info: 'info', warning: 'warning', critical: 'danger' };

export const CLASS_OPTIONS = ['1A', 'EC', '2A', '3A', '3E', 'CC', 'SL', '2S'];
export const QUOTA_OPTIONS = ['GN', 'TQ', 'PT', 'LD', 'SS', 'HP'];
export const PAYMENT_METHODS = ['UPI', 'CARD', 'NETBANKING', 'WALLET'];

export const trainLabel = (train) => `${train.number} · ${train.name}`;

// Backend list responses are { items, page, pageSize, total, totalPages }.
export const emptyPage = { items: [], page: 1, pageSize: 20, total: 0, totalPages: 1 };
