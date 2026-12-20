import { z } from 'zod';
import { CLASSES, CLASS_ORDER, QUOTAS, TRAIN_TYPES } from '../../../backend/src/shared/data/meta.js';
import { stationByCode } from '../../../backend/src/shared/data/stations.js';
import { db } from '../../../06-er-diagram-and-database/src/db.js';
import { DAY_CODES, addDays, diffDays, isValidDateString, todayIst } from '../../../backend/src/shared/lib/dates.js';
import { unprocessable } from '../../../backend/src/shared/lib/errors.js';
import { parse } from '../../../backend/src/shared/lib/validate.js';
import { publish } from '../../../05-redis-and-service-sync/src/bus.js';
import { EVENTS } from '../../../05-redis-and-service-sync/src/events.js';
import { addRefundDue, applyStatusChange, bucketOf } from '../bookingService.js';
import { poolCapacity, poolSnapshot, prepareChartForPool, releaseUnusedBerths, setPoolLimits } from '../inventoryService.js';
import { bucketKind, bucketLabel, poolCodesFor } from '../quotaRules.js';
import { TRAIN_STATUSES, allTrains, getSchedule, getTrain, updateTrainDefinition } from '../trainService.js';
import { pageSchema, paginate, round2 } from '../../../backend/src/staff-console/adminShared.js';

const UPCOMING_DAYS = 14;

const listSchema = pageSchema.extend({
  q: z.string().trim().optional(),
  status: z.enum(TRAIN_STATUSES).optional(),
});

const patchSchema = z
  .object({
    name: z.string().trim().min(3).max(60).optional(),
    type: z.enum(Object.keys(TRAIN_TYPES), 'Unknown train type').optional(),
    status: z.enum(TRAIN_STATUSES, 'Status must be RUNNING, CANCELLED or DIVERTED').optional(),
    remarks: z.string().trim().max(200).nullish(),
    pantry: z.boolean().optional(),
    runsOn: z.array(z.enum(DAY_CODES)).min(1, 'A train must run on at least one day').optional(),
    classes: z.array(z.enum(CLASS_ORDER)).min(1, 'A train must offer at least one class').optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');

const inventorySchema = z.object({
  date: z.string().refine(isValidDateString, 'Use a YYYY-MM-DD date'),
  classCode: z.enum(CLASS_ORDER, 'Invalid class'),
  // A quota (GN, TQ, ...) or a general-quota bucket (RL-<station>, PQ, RS).
  quota: z.string().trim().toUpperCase().default('GN'),
  total: z.coerce.number().int().min(0).optional(),
  racSeats: z.coerce.number().int().min(0).optional(),
  wlLimit: z.coerce.number().int().min(0).optional(),
});

const chartSchema = z.object({
  date: z.string().refine(isValidDateString, 'Use a YYYY-MM-DD date'),
});

const runsOnCodes = (flags) => DAY_CODES.filter((_, i) => flags[i]);
const runsOnFlags = (codes) => DAY_CODES.map((day) => codes.includes(day));

const runsOnDate = (train, date) => train.runsOn[new Date(`${date}T00:00:00Z`).getUTCDay()];

export function upcomingDates(train, from = todayIst(), days = UPCOMING_DAYS) {
  const dates = [];
  for (let i = 0; i < days; i += 1) {
    const date = addDays(from, i);
    if (runsOnDate(train, date)) dates.push(date);
  }
  return dates;
}

// Load over the next week, so the train list can be sorted by how busy a service is.
function next7(train) {
  const dates = upcomingDates(train, todayIst(), 7);
  let bookings = 0;
  let passengers = 0;
  let capacity = 0;
  let booked = 0;

  for (const booking of db.data.bookings) {
    if (booking.train.number !== train.number) continue;
    if (!dates.includes(booking.journey.runDate)) continue;
    if (!['BOOKED', 'PARTIALLY_CANCELLED'].includes(booking.status)) continue;
    bookings += 1;
    passengers += booking.passengers.filter((p) => !p.cancelled).length;
  }
  for (const date of dates) {
    for (const classCode of train.classes) {
      for (const quota of poolCodesFor(train)) {
        const snapshot = poolSnapshot({ trainNumber: train.number, runDate: date, classCode, quota });
        capacity += snapshot.total;
        booked += snapshot.booked;
      }
    }
  }
  return { bookings, passengers, occupancyPct: capacity ? round2((booked / capacity) * 100) : 0 };
}

export function trainListItem(train, { withLoad = true } = {}) {
  const first = train.stops[0];
  const last = train.stops[train.stops.length - 1];
  return {
    number: train.number,
    name: train.name,
    type: train.type,
    typeLabel: TRAIN_TYPES[train.type].label,
    from: first.code,
    to: last.code,
    fromName: stationByCode.get(first.code)?.name ?? first.code,
    toName: stationByCode.get(last.code)?.name ?? last.code,
    departure: first.departure,
    arrival: last.arrival,
    runsOn: runsOnCodes(train.runsOn),
    classes: train.classes,
    status: train.status,
    remarks: train.remarks,
    pantry: train.pantry,
    distanceKm: last.distance,
    ...(withLoad ? { next7: next7(train) } : {}),
  };
}

export function listAdminTrains(query) {
  const q = parse(listSchema, query ?? {});
  const needle = q.q?.trim().toUpperCase();
  const matched = allTrains()
    .filter((t) => !needle || t.number.includes(needle) || t.name.includes(needle) || t.stops.some((s) => s.code === needle))
    .filter((t) => !q.status || t.status === q.status)
    .sort((a, b) => Number(a.generated) - Number(b.generated) || a.number.localeCompare(b.number));
  // next7 walks every pool, so only compute it for the page being shown.
  const page = paginate(matched, q);
  return { ...page, items: page.items.map((t) => trainListItem(t)) };
}

export function getAdminTrain(number) {
  const train = getTrain(number);
  const schedule = getSchedule(number);
  const dates = upcomingDates(train);
  const inventory = [];
  for (const date of dates.slice(0, 7)) {
    for (const classCode of train.classes) {
      for (const quota of poolCodesFor(train)) {
        const snapshot = poolSnapshot({ trainNumber: train.number, runDate: date, classCode, quota });
        inventory.push({ date, classCode, quota, quotaLabel: QUOTAS[quota]?.label ?? bucketLabel(quota), ...snapshot, charted: Boolean(db.data.charts[`${train.number}|${date}`]) });
      }
    }
  }
  return {
    train: trainListItem(train),
    schedule: schedule.stops,
    classes: train.classes.map((code) => ({ code, label: CLASSES[code].label, ac: CLASSES[code].ac })),
    inventory,
    upcomingDates: dates,
  };
}

export function updateTrain(number, input) {
  const data = parse(patchSchema, input ?? {});
  const patch = { ...data };
  if (data.runsOn) patch.runsOn = runsOnFlags(data.runsOn);
  if (data.classes) patch.classes = [...new Set(data.classes)].sort((a, b) => CLASS_ORDER.indexOf(a) - CLASS_ORDER.indexOf(b));
  const { train, before } = updateTrainDefinition(number, patch);
  const readable = (key, value) => (key === 'runsOn' ? runsOnCodes(value) : value);
  return {
    train: trainListItem(train),
    diff: Object.fromEntries(Object.keys(patch).map((k) => [k, { from: readable(k, before[k]), to: readable(k, patch[k]) }])),
  };
}

export function updateInventory(number, input) {
  const train = getTrain(number);
  const data = parse(inventorySchema, input ?? {});
  if (!poolCodesFor(train).includes(data.quota)) {
    throw unprocessable('INVALID_QUOTA', `Train ${train.number} has no ${data.quota} quota. Use one of ${poolCodesFor(train).join(', ')}.`, [{ field: 'quota', message: 'Unknown quota for this train' }]);
  }
  if (!train.classes.includes(data.classCode)) {
    throw unprocessable('CLASS_NOT_AVAILABLE', `${CLASSES[data.classCode].label} is not available in train ${train.number}.`);
  }
  const pool = { trainNumber: train.number, runDate: data.date, classCode: data.classCode, quota: data.quota };
  const before = poolSnapshot(pool);
  if (data.total !== undefined && data.total < before.booked) {
    throw unprocessable(
      'INVENTORY_BELOW_BOOKED',
      `${before.booked} seats are already booked in ${data.classCode}/${data.quota} on ${data.date}; the total cannot be lower.`,
      [{ field: 'total', message: `Minimum allowed total is ${before.booked}` }],
    );
  }
  const limits = setPoolLimits(pool, data);
  return { date: data.date, classCode: data.classCode, quota: data.quota, before, after: poolSnapshot(pool), limits };
}

// Preparing the chart settles the waiting list for one departure across every class and quota.
//
// Per class:
//   1. every quota other than general is charted on its own berths;
//   2. quota release — berths those quotas did not sell move to the general quota;
//   3. the general quota is charted with them, so its RAC and waiting list benefit.
// Passengers still waitlisted afterwards are dropped and refunded in full.
export function prepareChart(actor, number, input) {
  const train = getTrain(number);
  const { date } = parse(chartSchema, input ?? {});
  const key = `${train.number}|${date}`;
  if (db.data.charts[key]) throw unprocessable('CHART_ALREADY_PREPARED', `The chart for ${train.number} on ${date} is already prepared.`);
  if (!runsOnDate(train, date)) throw unprocessable('NOT_RUNNING', `Train ${train.number} does not run on ${date}.`);

  const promoted = { racToCnf: 0, wlToCnf: 0, wlToRac: 0, quotaReleased: 0 };
  let droppedWl = 0;
  const droppedRefs = [];
  const tally = (result) => {
    promoted.racToCnf += result.racToCnf;
    promoted.wlToCnf += result.wlToCnf;
    promoted.wlToRac += result.wlToRac;
    droppedWl += result.dropped ?? 0;
    droppedRefs.push(...(result.droppedWl ?? []));
  };

  const codes = poolCodesFor(train);
  for (const classCode of train.classes) {
    const poolFor = (quota) => ({ trainNumber: train.number, runDate: date, classCode, quota });
    const others = codes.filter((code) => code !== 'GN');
    for (const code of others) tally(prepareChartForPool(poolFor(code), applyStatusChange));
    for (const code of others) promoted.quotaReleased += releaseUnusedBerths(poolFor(code), poolFor('GN'));
    tally(prepareChartForPool(poolFor('GN'), applyStatusChange));
  }

  // Passengers still waitlisted when the chart is drawn lose their seat and are refunded in full.
  const dropped = new Set(droppedRefs);
  for (const ref of droppedRefs) {
    const [bookingId, no] = ref.split(':');
    const booking = db.data.bookings.find((b) => b.id === bookingId);
    const passenger = booking?.passengers.find((p) => p.no === Number(no));
    if (!passenger || passenger.cancelled) continue;
    passenger.cancelled = true;
    passenger.droppedAtChart = true;
    passenger.refund = passenger.fare.total;
    passenger.cancelledAt = new Date().toISOString();
    passenger.currentStatus = { status: 'CAN' };
    booking.cancellations.push({
      id: `CHW${String(Date.now()).slice(-9)}`,
      passengerNos: [passenger.no],
      charges: 0,
      refundAmount: passenger.refund,
      cancelledAt: passenger.cancelledAt,
      refundStatus: 'REFUND PROCESSED',
      refundMode: 'Waitlisted ticket dropped at chart preparation — full refund',
    });
    booking.refundTotal = round2(booking.refundTotal + passenger.refund);
    addRefundDue(booking, passenger.refund, 'WL_DROPPED_AT_CHART');
    booking.status = booking.passengers.every((p) => p.cancelled) ? 'CANCELLED' : 'PARTIALLY_CANCELLED';
  }

  db.data.charts[key] = { trainNumber: train.number, date, preparedAt: new Date().toISOString(), preparedBy: actor.username };
  db.save();

  // What happened to every ticket that was waitlisted when it was booked: the
  // forecasting service learns from these real outcomes.
  const outcomes = waitlistOutcomes(train.number, date, dropped);
  publish(EVENTS.CHART_PREPARED, { trainNumber: train.number, date, outcomes });

  return { trainNumber: train.number, date, promoted, droppedWl, waitlistOutcomes: outcomes.length };
}

function waitlistOutcomes(trainNumber, date, droppedRefs) {
  const outcomes = [];
  for (const booking of db.data.bookings) {
    if (booking.train.number !== trainNumber || booking.journey.runDate !== date) continue;
    const pool = { trainNumber, runDate: date, classCode: booking.classCode, quota: bucketOf(booking) };
    for (const p of booking.passengers) {
      if (p.bookingStatus?.status !== 'WL') continue;
      const droppedHere = droppedRefs.has(`${booking.id}:${p.no}`);
      if (p.cancelled && !droppedHere && !p.droppedAtChart) continue; // cancelled by the passenger: no outcome
      outcomes.push({
        classCode: booking.classCode,
        quota: booking.quota,
        wlType: bucketKind(bucketOf(booking)),
        positionAtBooking: p.bookingStatus.position,
        daysAheadAtBooking: Math.max(0, diffDays(date, booking.createdAt.slice(0, 10))),
        poolSize: poolCapacity(pool),
        confirmed: p.currentStatus?.status === 'CNF',
      });
    }
  }
  return outcomes;
}
