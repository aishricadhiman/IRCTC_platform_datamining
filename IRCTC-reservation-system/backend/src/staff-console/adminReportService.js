import { z } from 'zod';
import { CLASSES, PAYMENT_METHODS } from '../shared/data/meta.js';
import { stationByCode } from '../shared/data/stations.js';
import { db } from '../../../06-er-diagram-and-database/src/db.js';
import { addDays, todayIst } from '../shared/lib/dates.js';
import { parse } from '../shared/lib/validate.js';
import { isChartPrepared, poolOf } from '../../../04-reservation-quota-seat-allotment/src/bookingService.js';
import { poolKey, poolSnapshot } from '../../../04-reservation-quota-seat-allotment/src/inventoryService.js';
import { allTrains } from '../../../04-reservation-quota-seat-allotment/src/trainService.js';
import {
  bookingListItem,
  deltaPct,
  istDay,
  istHour,
  optionalDate,
  publicPaymentStatus,
  round2,
  toCsv,
} from './adminShared.js';

const HOUR_MS = 60 * 60 * 1000;
const PAID_BOOKING_STATUSES = ['BOOKED', 'PARTIALLY_CANCELLED', 'CANCELLED'];

const overviewSchema = z.object({ date: optionalDate });

const revenueSchema = z.object({
  from: optionalDate,
  to: optionalDate,
  interval: z.enum(['day', 'week']).default('day'),
});

const occupancySchema = z.object({
  from: optionalDate,
  to: optionalDate,
  groupBy: z.enum(['route', 'class', 'train']).default('route'),
});

const exportSchema = z.object({
  type: z.enum(['bookings', 'payments', 'occupancy'], 'Export type must be bookings, payments or occupancy'),
  from: optionalDate,
  to: optionalDate,
  groupBy: z.enum(['route', 'class', 'train']).default('route'),
});

const stationName = (code) => stationByCode.get(code)?.name ?? code;
const bookedOn = (booking) => istDay(booking.bookedAt ?? booking.createdAt);
const isPaid = (booking) => PAID_BOOKING_STATUSES.includes(booking.status);

// A booking's contribution to revenue: what was actually collected for it.
const revenueOf = (booking) => (isPaid(booking) ? booking.fare.totalAmount : 0);

function bookingsBookedOn(date) {
  return db.data.bookings.filter((b) => bookedOn(b) === date);
}

function departuresOn(date) {
  return db.data.bookings.filter((b) => b.journey.runDate === date && isPaid(b));
}

// Occupancy and waitlist describe the trains leaving on `date`; the other KPIs
// describe the counter activity on `date`. Both are what a duty officer watches.
function departureLoad(date) {
  let total = 0;
  let booked = 0;
  for (const key of Object.keys(db.data.inventory)) {
    const [trainNumber, runDate, classCode, quota] = key.split('|');
    if (runDate !== date) continue;
    const snapshot = poolSnapshot({ trainNumber, runDate, classCode, quota });
    total += snapshot.total;
    booked += Math.min(snapshot.booked, snapshot.total);
  }
  const waitlisted = departuresOn(date).reduce(
    (sum, b) => sum + b.passengers.filter((p) => !p.cancelled && p.currentStatus?.status === 'WL').length,
    0,
  );
  return { occupancyPct: total ? round2((booked / total) * 100) : 0, waitlisted };
}

function dayStats(date) {
  const bookings = bookingsBookedOn(date);
  const paid = bookings.filter(isPaid);
  const cancellations = db.data.bookings.reduce(
    (sum, b) => sum + b.cancellations.filter((c) => istDay(c.cancelledAt) === date).length,
    0,
  );
  const failedPayments = db.data.payments.filter(
    (p) => p.status === 'FAILED' && istDay(p.completedAt ?? p.createdAt) === date,
  ).length;
  const load = departureLoad(date);
  return {
    bookings: bookings.length,
    revenue: round2(paid.reduce((s, b) => s + b.fare.totalAmount, 0)),
    passengers: bookings.reduce((s, b) => s + b.passengers.length, 0),
    cancellations,
    failedPayments,
    occupancyPct: load.occupancyPct,
    waitlistedPax: load.waitlisted,
  };
}

function buildAlerts(date) {
  const alerts = [];
  const now = Date.now();
  const soon = new Map();

  for (const booking of db.data.bookings) {
    if (!isPaid(booking)) continue;
    const hours = (booking.journey.departureEpoch - now) / HOUR_MS;
    if (hours <= 0 || hours > 12 || isChartPrepared(booking)) continue;
    const key = `${booking.train.number}|${booking.journey.runDate}`;
    if (!soon.has(key)) soon.set(key, { booking, hours: Math.round(hours) });
  }
  for (const [key, { booking, hours }] of [...soon].slice(0, 4)) {
    alerts.push({
      id: `chart-${key}`,
      severity: 'warning',
      title: 'Chart not prepared',
      detail: `${booking.train.number} ${booking.journey.from.code}→${booking.journey.to.code} departs in ${hours}h`,
      action: `/console/trains/${booking.train.number}`,
    });
  }

  const cancelledTrains = allTrains().filter((t) => t.status === 'CANCELLED');
  for (const train of cancelledTrains.slice(0, 3)) {
    alerts.push({
      id: `cancelled-${train.number}`,
      severity: 'critical',
      title: 'Train cancelled',
      detail: `${train.number} ${train.name} is marked CANCELLED${train.remarks ? ` — ${train.remarks}` : ''}`,
      action: `/console/trains/${train.number}`,
    });
  }

  const pending = db.data.payments.filter((p) => (p.refundAmount ?? 0) > 0 && p.refundStatus !== 'SETTLED');
  if (pending.length) {
    alerts.push({
      id: 'refunds-pending',
      severity: pending.length > 10 ? 'warning' : 'info',
      title: 'Refunds awaiting settlement',
      detail: `${pending.length} refund(s) worth ₹${round2(pending.reduce((s, p) => s + p.refundAmount, 0))} are pending`,
      action: '/console/payments',
    });
  }

  const failed = db.data.payments.filter((p) => p.status === 'FAILED' && istDay(p.completedAt ?? p.createdAt) === date).length;
  if (failed >= 5) {
    alerts.push({
      id: 'failed-payments',
      severity: 'warning',
      title: 'Elevated payment failures',
      detail: `${failed} payments failed today`,
      action: '/console/payments?status=FAILED',
    });
  }
  return alerts;
}

export function buildOverview(query) {
  const { date = todayIst() } = parse(overviewSchema, query ?? {});
  const previous = addDays(date, -1);
  const today = dayStats(date);
  const yesterday = dayStats(previous);
  const bookings = bookingsBookedOn(date);
  const paid = bookings.filter(isPaid);

  const kpi = (key) => ({ value: today[key], deltaPct: deltaPct(today[key], yesterday[key]) });
  const pendingRefunds = db.data.payments.filter((p) => (p.refundAmount ?? 0) > 0 && p.refundStatus !== 'SETTLED');

  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, bookings: 0, revenue: 0 }));
  for (const booking of bookings) {
    const slot = hours[istHour(booking.bookedAt ?? booking.createdAt)];
    slot.bookings += 1;
    slot.revenue = round2(slot.revenue + revenueOf(booking));
  }

  const byClass = new Map();
  for (const booking of paid) {
    const row = byClass.get(booking.classCode) ?? { classCode: booking.classCode, classLabel: CLASSES[booking.classCode].label, bookings: 0, revenue: 0 };
    row.bookings += 1;
    row.revenue = round2(row.revenue + booking.fare.totalAmount);
    byClass.set(booking.classCode, row);
  }

  const statuses = { CNF: 0, RAC: 0, WL: 0, CAN: 0 };
  for (const booking of bookings) {
    for (const p of booking.passengers) {
      const status = p.cancelled ? 'CAN' : p.currentStatus?.status;
      if (status in statuses) statuses[status] += 1;
    }
  }

  const routes = new Map();
  for (const booking of paid) {
    const key = `${booking.journey.from.code}|${booking.journey.to.code}`;
    const row = routes.get(key) ?? {
      from: booking.journey.from.code,
      to: booking.journey.to.code,
      fromName: booking.journey.from.name,
      toName: booking.journey.to.name,
      bookings: 0,
      revenue: 0,
    };
    row.bookings += 1;
    row.revenue = round2(row.revenue + booking.fare.totalAmount);
    routes.set(key, row);
  }

  const recent = [...db.data.bookings]
    .sort((a, b) => String(b.bookedAt ?? b.createdAt).localeCompare(String(a.bookedAt ?? a.createdAt)))
    .slice(0, 8)
    .map(bookingListItem);

  return {
    date,
    comparedWith: previous,
    kpis: {
      bookings: kpi('bookings'),
      revenue: kpi('revenue'),
      passengers: kpi('passengers'),
      cancellations: kpi('cancellations'),
      refundsDue: { value: round2(pendingRefunds.reduce((s, p) => s + p.refundAmount, 0)), count: pendingRefunds.length },
      failedPayments: kpi('failedPayments'),
      occupancyPct: kpi('occupancyPct'),
      waitlistedPax: kpi('waitlistedPax'),
    },
    bookingsByHour: hours,
    revenueByClass: [...byClass.values()].sort((a, b) => b.revenue - a.revenue),
    statusSplit: Object.entries(statuses).map(([status, passengers]) => ({ status, passengers })),
    topRoutes: [...routes.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 8),
    alerts: buildAlerts(date),
    recentBookings: recent,
  };
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

function defaultRange(from, to) {
  const end = to ?? todayIst();
  return { from: from ?? addDays(end, -29), to: end };
}

// Weeks start on the Monday of the bucket, so labels line up with railway rosters.
function weekStart(date) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((day + 6) % 7));
}

export function revenueReport(query) {
  const q = parse(revenueSchema, query ?? {});
  const range = defaultRange(q.from, q.to);
  const buckets = new Map();

  const bucketOf = (date) => (q.interval === 'week' ? weekStart(date) : date);
  for (let date = range.from; date <= range.to; date = addDays(date, 1)) {
    const key = bucketOf(date);
    if (!buckets.has(key)) buckets.set(key, { bucket: key, bookings: 0, revenue: 0, refunds: 0, net: 0 });
  }

  for (const booking of db.data.bookings) {
    const day = bookedOn(booking);
    if (day < range.from || day > range.to) continue;
    const row = buckets.get(bucketOf(day));
    if (!row) continue;
    row.bookings += 1;
    row.revenue = round2(row.revenue + revenueOf(booking));
  }
  for (const booking of db.data.bookings) {
    for (const cancellation of booking.cancellations) {
      const day = istDay(cancellation.cancelledAt);
      if (day < range.from || day > range.to) continue;
      const row = buckets.get(bucketOf(day));
      if (row) row.refunds = round2(row.refunds + cancellation.refundAmount);
    }
  }

  const series = [...buckets.values()].map((row) => ({ ...row, net: round2(row.revenue - row.refunds) }));
  const totals = series.reduce(
    (acc, row) => ({
      bookings: acc.bookings + row.bookings,
      revenue: round2(acc.revenue + row.revenue),
      refunds: round2(acc.refunds + row.refunds),
      net: round2(acc.net + row.net),
    }),
    { bookings: 0, revenue: 0, refunds: 0, net: 0 },
  );
  return { from: range.from, to: range.to, interval: q.interval, series, totals };
}

function groupKeyFor(booking, groupBy) {
  if (groupBy === 'class') return { key: booking.classCode, label: CLASSES[booking.classCode].label };
  if (groupBy === 'train') return { key: booking.train.number, label: `${booking.train.number} ${booking.train.name}` };
  const key = `${booking.journey.from.code}-${booking.journey.to.code}`;
  return { key, label: `${stationName(booking.journey.from.code)} → ${stationName(booking.journey.to.code)}` };
}

export function occupancyReport(query) {
  const q = parse(occupancySchema, query ?? {});
  const range = defaultRange(q.from, q.to);
  const rows = new Map();

  for (const booking of db.data.bookings) {
    const date = booking.journey.runDate;
    if (date < range.from || date > range.to || !isPaid(booking)) continue;
    const { key, label } = groupKeyFor(booking, q.groupBy);
    const row = rows.get(key) ?? { key, label, capacity: 0, booked: 0, waitlisted: 0, bookings: 0, pools: new Set() };
    row.bookings += 1;
    row.waitlisted += booking.passengers.filter((p) => !p.cancelled && p.currentStatus?.status === 'WL').length;

    // Capacity is counted once per seat pool, however many tickets were sold from it.
    const pool = poolOf(booking);
    const poolId = poolKey(pool);
    if (!row.pools.has(poolId)) {
      row.pools.add(poolId);
      const snapshot = poolSnapshot(pool);
      row.capacity += snapshot.total;
      row.booked += Math.min(snapshot.booked, snapshot.total);
    }
    rows.set(key, row);
  }

  const out = [...rows.values()]
    .map(({ pools, ...row }) => ({ ...row, occupancyPct: row.capacity ? round2((row.booked / row.capacity) * 100) : 0 }))
    .sort((a, b) => b.booked - a.booked);
  return { from: range.from, to: range.to, groupBy: q.groupBy, rows: out };
}

// ---------------------------------------------------------------------------
// CSV export
// ---------------------------------------------------------------------------

const BOOKING_COLUMNS = [
  { header: 'PNR', value: (r) => r.pnr ?? '' },
  { header: 'Booking ID', value: (r) => r.id },
  { header: 'Status', value: (r) => r.status },
  { header: 'Booked At', value: (r) => r.bookedAt },
  { header: 'Train', value: (r) => r.trainNumber },
  { header: 'Train Name', value: (r) => r.trainName },
  { header: 'From', value: (r) => r.from },
  { header: 'To', value: (r) => r.to },
  { header: 'Journey Date', value: (r) => r.journeyDate },
  { header: 'Class', value: (r) => r.classCode },
  { header: 'Quota', value: (r) => r.quota },
  { header: 'Passengers', value: (r) => r.passengers },
  { header: 'CNF', value: (r) => r.cnf },
  { header: 'RAC', value: (r) => r.rac },
  { header: 'WL', value: (r) => r.wl },
  { header: 'Amount', value: (r) => r.amount },
  { header: 'Payment', value: (r) => r.paymentStatus ?? '' },
  { header: 'Method', value: (r) => r.paymentMethod ?? '' },
  { header: 'User', value: (r) => r.user?.username ?? '' },
];

const PAYMENT_COLUMNS = [
  { header: 'Payment ID', value: (p) => p.id },
  { header: 'Gateway Ref', value: (p) => p.reference },
  { header: 'PNR', value: (p) => p.pnr ?? '' },
  { header: 'Method', value: (p) => PAYMENT_METHODS[p.method] },
  { header: 'Status', value: (p) => publicPaymentStatus(p.status) },
  { header: 'Amount', value: (p) => p.amount },
  { header: 'Refund', value: (p) => p.refundAmount ?? 0 },
  { header: 'Refund Status', value: (p) => p.refundStatus ?? '' },
  { header: 'Created At', value: (p) => p.createdAt },
  { header: 'Completed At', value: (p) => p.completedAt ?? '' },
];

const OCCUPANCY_COLUMNS = [
  { header: 'Key', value: (r) => r.key },
  { header: 'Label', value: (r) => r.label },
  { header: 'Capacity', value: (r) => r.capacity },
  { header: 'Booked', value: (r) => r.booked },
  { header: 'Occupancy %', value: (r) => r.occupancyPct },
  { header: 'Waitlisted', value: (r) => r.waitlisted },
];

export function buildExport(query) {
  const q = parse(exportSchema, query ?? {});
  const range = defaultRange(q.from, q.to);
  const filename = `${q.type}-${range.from}-to-${range.to}.csv`;

  if (q.type === 'bookings') {
    const rows = db.data.bookings
      .filter((b) => bookedOn(b) >= range.from && bookedOn(b) <= range.to)
      .sort((a, b) => String(a.bookedAt ?? a.createdAt).localeCompare(String(b.bookedAt ?? b.createdAt)))
      .map(bookingListItem);
    return { filename, csv: toCsv(BOOKING_COLUMNS, rows), rows: rows.length };
  }
  if (q.type === 'payments') {
    const rows = db.data.payments
      .filter((p) => istDay(p.createdAt) >= range.from && istDay(p.createdAt) <= range.to)
      .map((p) => ({ ...p, pnr: db.data.bookings.find((b) => b.id === p.bookingId)?.pnr ?? null }));
    return { filename, csv: toCsv(PAYMENT_COLUMNS, rows), rows: rows.length };
  }
  const report = occupancyReport({ from: range.from, to: range.to, groupBy: q.groupBy });
  return { filename, csv: toCsv(OCCUPANCY_COLUMNS, report.rows), rows: report.rows.length };
}
