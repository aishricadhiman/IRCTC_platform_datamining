import { z } from 'zod';
import { db } from '../../../06-er-diagram-and-database/src/db.js';
import { isValidDateString } from '../shared/lib/dates.js';
import { bucketOf, isChartPrepared } from '../../../04-reservation-quota-seat-allotment/src/bookingService.js';
import { wlCode } from '../../../04-reservation-quota-seat-allotment/src/quotaRules.js';

// Helpers shared by the staff console services: IST bucketing, the list envelope
// documented in docs/ADMIN_API.md, and the booking row every screen renders.

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export const istDay = (iso) => (iso ? new Date(Date.parse(iso) + IST_OFFSET_MS).toISOString().slice(0, 10) : null);
export const istHour = (iso) => new Date(Date.parse(iso) + IST_OFFSET_MS).getUTCHours();

export const round2 = (n) => Math.round(n * 100) / 100;

// Percentage change against the previous window. 0 → 0 is flat, 0 → n is +100%.
export const deltaPct = (current, previous) => {
  if (!previous) return current ? 100 : 0;
  return round2(((current - previous) / previous) * 100);
};

export const optionalDate = z
  .string()
  .refine(isValidDateString, 'Use a YYYY-MM-DD date')
  .optional();

export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.string().trim().optional(),
});

export function sortItems(items, sort, allowed, fallback) {
  const [field, direction] = String(sort ?? fallback ?? '').split(':');
  const key = allowed[field] ?? allowed[String(fallback ?? '').split(':')[0]];
  if (!key) return items;
  const sign = direction === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => {
    const x = key(a);
    const y = key(b);
    if (x === y) return 0;
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    return (x > y ? 1 : -1) * sign;
  });
}

export function paginate(items, { page, pageSize }) {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), page, pageSize, total, totalPages };
}

const PAYMENT_STATUS = { SUCCESS: 'PAID', REFUNDED: 'REFUNDED', FAILED: 'FAILED', INITIATED: 'INITIATED', ABANDONED: 'INITIATED' };
export const publicPaymentStatus = (status) => PAYMENT_STATUS[status] ?? status;

// The five booking states the console filters by, mapped from the internal ones.
const BOOKING_STATUS = {
  BOOKED: 'CONFIRMED',
  PARTIALLY_CANCELLED: 'CONFIRMED',
  CANCELLED: 'CANCELLED',
  PENDING_PAYMENT: 'PENDING',
  PAYMENT_FAILED: 'FAILED',
  FAILED: 'FAILED',
  EXPIRED: 'EXPIRED',
};
export const adminBookingStatus = (booking) => BOOKING_STATUS[booking.status] ?? booking.status;
export const BOOKING_STATUS_VALUES = ['CONFIRMED', 'PENDING', 'CANCELLED', 'FAILED', 'EXPIRED'];

export function userRef(userId) {
  const user = db.data.users.find((u) => u.id === userId);
  if (!user) return null;
  return { id: user.id, username: user.username, fullName: user.fullName, mobile: user.mobile, email: user.email };
}

export function paymentOf(booking) {
  return db.data.payments.find((p) => p.id === booking.paymentId) ?? null;
}

export function bookingListItem(booking) {
  const payment = paymentOf(booking);
  const active = booking.passengers.filter((p) => !p.cancelled);
  const countOf = (status) => active.filter((p) => p.currentStatus?.status === status).length;
  return {
    id: booking.id,
    pnr: booking.pnr,
    status: adminBookingStatus(booking),
    rawStatus: booking.status,
    trainNumber: booking.train.number,
    trainName: booking.train.name,
    from: booking.journey.from.code,
    to: booking.journey.to.code,
    journeyDate: booking.journey.departureDate,
    classCode: booking.classCode,
    quota: booking.quota,
    quotaBucket: bucketOf(booking),
    wlType: wlCode(bucketOf(booking)),
    passengers: booking.passengers.length,
    cnf: countOf('CNF'),
    rac: countOf('RAC'),
    wl: countOf('WL'),
    cancelledPassengers: booking.passengers.length - active.length,
    amount: booking.fare.totalAmount,
    paymentStatus: payment ? publicPaymentStatus(payment.status) : null,
    paymentMethod: payment?.method ?? booking.paymentMethod,
    user: userRef(booking.userId),
    bookedAt: booking.bookedAt ?? booking.createdAt,
    chartPrepared: isChartPrepared(booking),
  };
}

// Minimal RFC 4180 quoting — enough for the spreadsheet exports the console offers.
export function toCsv(columns, rows) {
  const cell = (value) => {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [columns.map((c) => cell(c.header)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => cell(c.value(row))).join(','));
  return `${lines.join('\n')}\n`;
}
