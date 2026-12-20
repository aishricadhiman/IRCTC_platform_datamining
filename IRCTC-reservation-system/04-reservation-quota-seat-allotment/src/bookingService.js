import crypto from 'node:crypto';
import { z } from 'zod';
import { config } from '../../backend/src/config.js';
import {
  ADVANCE_RESERVATION_DAYS,
  BERTH_PREFERENCES_BY_LAYOUT,
  BERTH_TYPES,
  CHART_PREPARATION_HOURS,
  CLASSES,
  CLASS_ORDER,
  FOOD_CHOICES,
  MAX_INFANTS,
  PAYMENT_METHODS,
  QUOTAS,
  TRAIN_TYPES,
} from '../../backend/src/shared/data/meta.js';
import { stationByCode } from '../../backend/src/shared/data/stations.js';
import { db } from '../../06-er-diagram-and-database/src/db.js';
import { addDays, diffDays, isValidDateString, nowIst } from '../../backend/src/shared/lib/dates.js';
import { notFound, unprocessable } from '../../backend/src/shared/lib/errors.js';
import { randomDigits } from '../../backend/src/shared/lib/random.js';
import { parse } from '../../backend/src/shared/lib/validate.js';
import { verifyCaptcha } from '../../backend/src/account/captchaService.js';
import { publish } from '../../05-redis-and-service-sync/src/bus.js';
import { EVENTS } from '../../05-redis-and-service-sync/src/events.js';
import { cancellationTerms, ticketFare } from './fareService.js';
import { allocateGroup, describeStatus, getAvailability, poolForJourney, releasePassenger } from './inventoryService.js';
import { bucketLabel, wlCode } from './quotaRules.js';
import { buildJourney, getTrain } from './trainService.js';

const HOUR_MS = 60 * 60 * 1000;
const round2 = (n) => Math.round(n * 100) / 100;

const personName = z
  .string({ error: 'Enter passenger name' })
  .trim()
  .min(3, 'Passenger name must be at least 3 characters')
  .max(16, 'Passenger name can be at most 16 characters')
  .regex(/^[A-Za-z .]+$/, 'Passenger name can contain only letters, spaces and dots');

const gender = z.enum(['M', 'F', 'T'], 'Select gender');
const stationCode = z.string().trim().toUpperCase().regex(/^[A-Z]{1,5}$/, 'Invalid station code');

const passengerSchema = z.object({
  name: personName,
  age: z.coerce
    .number({ error: 'Enter age' })
    .int('Enter a valid age')
    .min(5, 'Children below 5 years travel free — add them as infants')
    .max(125, 'Enter a valid age'),
  gender,
  berthPreference: z.string().trim().nullish(),
  foodChoice: z.string().trim().nullish(),
  nationality: z.string().trim().optional().default('India'),
});

const infantSchema = z.object({
  name: personName,
  age: z.coerce.number({ error: 'Enter infant age' }).int().min(0, 'Enter a valid age').max(4, 'Infants must be below 5 years'),
  gender,
});

export const journeySchema = z.object({
  trainNumber: z.string().trim().regex(/^\d{5}$/, 'Invalid train number'),
  from: stationCode,
  to: stationCode,
  date: z.string().refine(isValidDateString, 'Invalid journey date'),
  classCode: z.enum(CLASS_ORDER, 'Invalid class'),
  quota: z.enum(Object.keys(QUOTAS), 'Invalid quota').default('GN'),
});

const bookingSchema = journeySchema.extend({
  boardingStation: stationCode.nullish(),
  passengers: z.array(passengerSchema).min(1, 'Add at least one passenger').max(6, 'Maximum 6 passengers allowed per ticket'),
  infants: z.array(infantSchema).max(MAX_INFANTS, `Maximum ${MAX_INFANTS} infants allowed per ticket`).default([]),
  contact: z.object({
    mobile: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10 digit mobile number'),
    email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  }),
  preferences: z
    .object({
      autoUpgrade: z.boolean().default(true),
      confirmBerthsOnly: z.boolean().default(false),
      lowerBerthOnly: z.boolean().default(false),
    })
    .default({ autoUpgrade: true, confirmBerthsOnly: false, lowerBerthOnly: false }),
  travelInsurance: z.boolean().default(false),
  paymentMethod: z.enum(Object.keys(PAYMENT_METHODS), 'Select a payment method').default('UPI'),
  captchaId: z.string().optional(),
  captchaText: z.string().optional(),
});

const cancelSchema = z.object({
  passengerNos: z.array(z.coerce.number().int().min(1)).min(1, 'Select at least one passenger to cancel'),
});

const STATUS_LABELS = {
  PENDING_PAYMENT: 'Payment Pending',
  PAYMENT_FAILED: 'Payment Failed',
  BOOKED: 'Booked',
  PARTIALLY_CANCELLED: 'Partially Cancelled',
  CANCELLED: 'Cancelled',
  FAILED: 'Booking Failed',
  EXPIRED: 'Session Expired',
};

const GENDER_LABELS = { M: 'Male', F: 'Female', T: 'Transgender' };

const stationRef = (code) => {
  const s = stationByCode.get(code);
  return { code: s.code, name: s.name };
};

// A booking's seat pool. `quotaBucket` is the pool it actually booked from
// (GN, RL-<station>, PQ, RS, ...); bookings made before buckets existed used `quota`.
export const bucketOf = (booking) => booking.quotaBucket ?? booking.quota;

export const poolOf = (booking) => ({
  trainNumber: booking.train.number,
  runDate: booking.journey.runDate,
  classCode: booking.classCode,
  quota: bucketOf(booking),
});

// Tatkal opens one day before the train leaves its origin; general quota opens ARP days before.
export function bookingWindow(journey, quota, classCode) {
  const now = nowIst();
  if (journey.trainStatus === 'CANCELLED') return { open: false, code: 'TRAIN_CANCELLED', message: 'Train cancelled' };
  if (journey.departureEpoch <= now.epoch) return { open: false, code: 'TRAIN_DEPARTED', message: 'Train has already departed' };
  if (journey.departureDate > addDays(now.date, ADVANCE_RESERVATION_DAYS)) {
    return { open: false, code: 'ARP_EXCEEDED', message: `Booking opens ${ADVANCE_RESERVATION_DAYS} days in advance` };
  }
  if (quota === 'TQ' || quota === 'PT') {
    if (classCode === '1A') return { open: false, code: 'QUOTA_NOT_ALLOWED', message: 'Tatkal is not available in AC First Class (1A)' };
    if (diffDays(journey.runDate, now.date) > 1) {
      return { open: false, code: 'TATKAL_NOT_OPEN', message: `Tatkal opens on ${addDays(journey.runDate, -1)}` };
    }
  }
  return { open: true };
}

export function resolveJourney(input, { allowPast = false } = {}) {
  const train = getTrain(input.trainNumber);
  const journey = buildJourney(train, input.from, input.to, input.date);
  if (!journey) {
    throw unprocessable('INVALID_ROUTE', `Train ${train.number} does not run from ${input.from} to ${input.to}.`);
  }
  if (!journey.runsOnDate) {
    throw unprocessable('NOT_RUNNING', `Train ${train.number} does not run from ${journey.from.name} on the selected date.`);
  }
  if (!train.classes.includes(input.classCode)) {
    throw unprocessable('CLASS_NOT_AVAILABLE', `${CLASSES[input.classCode].label} is not available in train ${train.number}.`);
  }
  if (!allowPast) {
    const window = bookingWindow(journey, input.quota, input.classCode);
    if (!window.open) throw unprocessable(window.code, `${window.message}.`);
  }
  return { train, journey };
}

function validatePassengers({ train, journey }, data) {
  const quota = QUOTAS[data.quota];
  const allowedBerths = BERTH_PREFERENCES_BY_LAYOUT[CLASSES[data.classCode].layout];
  const catering = TRAIN_TYPES[train.type].catering;
  const details = [];

  if (data.passengers.length > quota.maxPassengers) {
    details.push({ field: 'passengers', message: `Maximum ${quota.maxPassengers} passengers are allowed in ${quota.label} quota.` });
  }
  data.passengers.forEach((p, i) => {
    const field = (name) => `passengers.${i}.${name}`;
    if (p.berthPreference && !allowedBerths.includes(p.berthPreference)) {
      details.push({ field: field('berthPreference'), message: `Passenger ${i + 1}: berth preference is not valid for this class` });
    }
    if (catering && !FOOD_CHOICES[p.foodChoice]) {
      details.push({ field: field('foodChoice'), message: `Passenger ${i + 1}: select a food choice` });
    }
    if (data.quota === 'LD' && p.gender !== 'F') {
      details.push({ field: field('gender'), message: `Passenger ${i + 1}: only female passengers can travel in Ladies quota` });
    }
    const senior = (p.gender === 'F' && p.age >= 45) || (p.gender !== 'F' && p.age >= 60);
    if (data.quota === 'SS' && !senior) {
      details.push({ field: field('age'), message: `Passenger ${i + 1}: Senior Citizen quota is for men aged 60+ and women aged 45+` });
    }
  });
  if (data.boardingStation) {
    const valid = train.stops.some((s, i) => s.code === data.boardingStation && i >= journey.fromIndex && i < journey.toIndex);
    if (!valid) details.push({ field: 'boardingStation', message: 'Boarding station must be on the route before your destination' });
  }
  if (details.length) throw unprocessable('VALIDATION_ERROR', details[0].message, details);
}

function journeySnapshot(train, journey, boardingCode) {
  const code = boardingCode || journey.from.code;
  const boardingIndex = train.stops.findIndex((s, i) => s.code === code && i >= journey.fromIndex && i < journey.toIndex);
  const boardingStop = train.stops[boardingIndex];
  return {
    from: journey.from,
    to: journey.to,
    source: journey.source,
    destination: journey.destination,
    boarding: {
      ...stationRef(boardingStop.code),
      date: addDays(journey.runDate, boardingStop.depDay),
      time: boardingStop.departure,
    },
    departureDate: journey.departureDate,
    departureTime: journey.departureTime,
    arrivalDate: journey.arrivalDate,
    arrivalTime: journey.arrivalTime,
    duration: journey.duration,
    distance: journey.distance,
    runDate: journey.runDate,
    departureEpoch: journey.departureEpoch,
    arrivalEpoch: journey.arrivalEpoch,
  };
}

// Shared by quote, booking and seeding: validates input and prices the ticket.
export function prepareBooking(input, { allowPast = false } = {}) {
  const data = parse(bookingSchema, input);
  const ctx = resolveJourney(data, { allowPast });
  validatePassengers(ctx, data);
  const catering = TRAIN_TYPES[ctx.train.type].catering;
  data.passengers = data.passengers.map((p) => ({
    ...p,
    name: p.name.replace(/\s+/g, ' ').toUpperCase(),
    berthPreference: p.berthPreference || null,
    foodChoice: catering ? p.foodChoice : null,
  }));

  const pool = poolForJourney(ctx.journey, data.classCode, data.quota);
  const availability = getAvailability(pool);
  const fare = ticketFare({
    trainType: ctx.train.type,
    classCode: data.classCode,
    quota: data.quota,
    distance: ctx.journey.distance,
    duration: ctx.journey.duration,
    passengers: data.passengers,
    travelInsurance: data.travelInsurance,
    paymentMethod: data.paymentMethod,
  });
  return { data, ...ctx, pool, availability, fare };
}

export function quoteBooking(input) {
  const { data, train, journey, availability, fare } = prepareBooking(input);
  if (!availability.bookable) {
    throw unprocessable('NO_AVAILABILITY', 'No seats available (REGRET/WL). Please choose another train, class or date.');
  }
  return {
    train: { number: train.number, name: train.name, type: train.type, typeLabel: TRAIN_TYPES[train.type].label },
    journey: journeySnapshot(train, journey, data.boardingStation),
    classCode: data.classCode,
    classLabel: CLASSES[data.classCode].label,
    quota: data.quota,
    quotaLabel: QUOTAS[data.quota].label,
    quotaBucket: availability.quotaBucket,
    quotaBucketLabel: bucketLabel(availability.quotaBucket),
    availability,
    fare,
  };
}

export function buildBookingRecord(user, prepared) {
  const { data, train, journey, pool, availability, fare } = prepared;
  const { perPassenger, ...totals } = fare;
  const now = new Date();
  return {
    id: crypto.randomUUID(),
    userId: user.id,
    status: 'PENDING_PAYMENT',
    pnr: null,
    transactionId: `1${randomDigits(11)}`,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + config.bookingHoldMinutes * 60000).toISOString(),
    bookedAt: null,
    train: { number: train.number, name: train.name, type: train.type, typeLabel: TRAIN_TYPES[train.type].label },
    journey: journeySnapshot(train, journey, data.boardingStation),
    classCode: data.classCode,
    quota: data.quota,
    quotaBucket: pool.quota,
    passengers: data.passengers.map((p, i) => ({
      no: i + 1,
      name: p.name,
      age: p.age,
      gender: p.gender,
      nationality: p.nationality,
      berthPreference: p.berthPreference,
      foodChoice: p.foodChoice,
      fare: perPassenger[i],
      bookingStatus: null,
      currentStatus: null,
      cancelled: false,
      refund: 0,
    })),
    infants: data.infants.map((inf, i) => ({ no: i + 1, name: inf.name.toUpperCase(), age: inf.age, gender: inf.gender })),
    contact: data.contact,
    preferences: data.preferences,
    travelInsurance: data.travelInsurance,
    paymentMethod: data.paymentMethod,
    fare: totals,
    availabilityAtBooking: availability.label,
    cancellations: [],
    refundTotal: 0,
    paymentId: null,
    failureReason: null,
  };
}

export async function createBooking(user, input) {
  const prepared = prepareBooking(input);
  await verifyCaptcha(prepared.data.captchaId, prepared.data.captchaText);
  if (!prepared.availability.bookable) {
    throw unprocessable('NO_AVAILABILITY', 'No seats available (REGRET/WL). Please choose another train, class or date.');
  }
  const booking = buildBookingRecord(user, prepared);
  db.data.bookings.push(booking);
  db.save();
  return booking;
}

export function refreshExpiry(booking) {
  const holdOver = Date.parse(booking.expiresAt) < Date.now();
  if (holdOver && ['PENDING_PAYMENT', 'PAYMENT_FAILED'].includes(booking.status)) {
    booking.status = 'EXPIRED';
    booking.failureReason ??= 'Payment was not completed within the allowed time.';
    db.save();
  }
  return booking;
}

export function expireStaleBookings() {
  db.data.bookings.forEach(refreshExpiry);
}

function generatePnr() {
  let pnr;
  do pnr = `${1 + Math.floor(Math.random() * 8)}${randomDigits(9)}`;
  while (db.data.bookings.some((b) => b.pnr === pnr));
  return pnr;
}

const paxRef = (booking, passenger) => `${booking.id}:${passenger.no}`;

const travellerOf = (booking) => {
  const user = db.data.users.find((u) => u.id === booking.userId);
  return { id: booking.userId, username: user?.username ?? null, fullName: user?.fullName ?? null };
};

const trainRunOf = (booking) => ({
  bookingId: booking.id,
  pnr: booking.pnr,
  trainNumber: booking.train.number,
  runDate: booking.journey.runDate,
  classCode: booking.classCode,
});

function applyStatusChange(ref, status) {
  const [bookingId, no] = ref.split(':');
  const booking = db.data.bookings.find((b) => b.id === bookingId);
  const passenger = booking?.passengers.find((p) => p.no === Number(no));
  if (!passenger || passenger.cancelled) return;
  passenger.currentStatus = status;
  if (booking.pnr) publish(EVENTS.BOOKING_STATUS_CHANGED, { ...trainRunOf(booking), passengerNo: passenger.no, status: status?.status ?? null });
}

// Allots berths once payment succeeds. Returns { ok } or { ok: false, reason }.
export function confirmBooking(booking) {
  const pool = poolOf(booking);
  const cls = CLASSES[booking.classCode];
  const availability = getAvailability(pool);
  const count = booking.passengers.length;

  if (!availability.bookable) {
    return { ok: false, reason: 'Seats are no longer available (REGRET/WL). The amount will be refunded to your account.' };
  }
  if (booking.preferences.confirmBerthsOnly && (availability.type !== 'AVAILABLE' || availability.count < count)) {
    return { ok: false, reason: 'Confirmed berths could not be allotted to all passengers and you chose "Book only if confirm berths are allotted". The amount will be refunded.' };
  }

  const requests = booking.passengers.map((p) => {
    const senior = (p.gender === 'F' && p.age >= 45) || p.age >= 60;
    return { ref: paxRef(booking, p), preference: p.berthPreference ?? (senior && cls.sleeper ? 'LB' : null) };
  });
  const results = allocateGroup(pool, requests);

  const missingLower = booking.preferences.lowerBerthOnly && cls.sleeper && !results.some((r) => r?.status === 'CNF' && r.berthType === 'LB');
  if (results.some((r) => r === null) || missingLower) {
    [...requests].reverse().forEach(({ ref }) => releasePassenger(pool, ref, applyStatusChange));
    return {
      ok: false,
      reason: missingLower
        ? 'No lower berth could be allotted and you chose "Book only if at least one lower berth is allotted". The amount will be refunded.'
        : 'Waiting list is full for the selected class. The amount will be refunded.',
    };
  }

  booking.passengers.forEach((p, i) => {
    p.bookingStatus = results[i];
    p.currentStatus = results[i];
  });
  booking.status = 'BOOKED';
  booking.pnr = generatePnr();
  booking.bookedAt = new Date().toISOString();
  db.save();

  const allotted = (status) => results.filter((r) => r.status === status).length;
  publish(EVENTS.BOOKING_CONFIRMED, {
    ...trainRunOf(booking),
    trainName: booking.train.name,
    from: booking.journey.from.code,
    to: booking.journey.to.code,
    journeyDate: booking.journey.departureDate,
    quota: booking.quota,
    passengers: booking.passengers.length,
    cnf: allotted('CNF'),
    rac: allotted('RAC'),
    wl: allotted('WL'),
    amount: booking.fare.totalAmount,
    user: travellerOf(booking),
  });
  return { ok: true };
}

export function findOwnedBooking(user, idOrPnr) {
  const booking = db.data.bookings.find((b) => b.userId === user.id && (b.id === idOrPnr || (b.pnr && b.pnr === idOrPnr)));
  if (!booking) throw notFound('Booking not found');
  return refreshExpiry(booking);
}

// Staff look up any ticket, not just their own.
export function findAnyBooking(idOrPnr) {
  const booking = db.data.bookings.find((b) => b.id === idOrPnr || (b.pnr && b.pnr === idOrPnr));
  if (!booking) throw notFound('Booking not found');
  return refreshExpiry(booking);
}

const resolveBooking = (user, idOrPnr, anyOwner) => (anyOwner ? findAnyBooking(idOrPnr) : findOwnedBooking(user, idOrPnr));

export const paxRefOf = paxRef;
export { applyStatusChange };

// A booking's chart is prepared either by a staff member or automatically 8 hours
// before departure, whichever happens first.
export function isChartPrepared(booking) {
  if (db.data.charts[`${booking.train.number}|${booking.journey.runDate}`]) return true;
  return Date.now() >= booking.journey.departureEpoch - CHART_PREPARATION_HOURS * HOUR_MS;
}

// Cancellations leave money owed on the payment until staff settle it. Payments
// belong to the payment module, so this only announces the debt; the payment
// module records it (07-payment-gateway/src/paymentService.js, applyRefundDue).
export function addRefundDue(booking, amount, reason = 'CANCELLATION') {
  if (!booking.paymentId || !(amount > 0)) return;
  publish(EVENTS.REFUND_DUE, { bookingId: booking.id, paymentId: booking.paymentId, amount: round2(amount), reason });
}

const hoursUntil = (epoch) => (epoch - Date.now()) / HOUR_MS;

function publicPayment(paymentId) {
  const payment = paymentId && db.data.payments.find((p) => p.id === paymentId);
  if (!payment) return null;
  return {
    id: payment.id,
    reference: payment.reference,
    method: payment.method,
    methodLabel: PAYMENT_METHODS[payment.method],
    amount: payment.amount,
    status: payment.status,
    message: payment.message,
    createdAt: payment.createdAt,
    completedAt: payment.completedAt,
  };
}

export function formatBooking(booking) {
  refreshExpiry(booking);
  const now = Date.now();
  const chartPrepared = isChartPrepared(booking);
  const completed = now > booking.journey.arrivalEpoch;
  const hours = hoursUntil(booking.journey.departureEpoch);
  const active = booking.passengers.filter((p) => !p.cancelled);
  const cancellable =
    ['BOOKED', 'PARTIALLY_CANCELLED'].includes(booking.status) &&
    active.some(
      (p) => cancellationTerms({ classCode: booking.classCode, quota: booking.quota, status: p.currentStatus?.status, fare: p.fare.total, hoursToDeparture: hours }).allowed,
    );

  return {
    id: booking.id,
    pnr: booking.pnr,
    transactionId: booking.transactionId,
    status: booking.status,
    statusLabel: STATUS_LABELS[booking.status],
    failureReason: booking.failureReason,
    createdAt: booking.createdAt,
    expiresAt: booking.expiresAt,
    bookedAt: booking.bookedAt,
    train: booking.train,
    journey: booking.journey,
    classCode: booking.classCode,
    classLabel: CLASSES[booking.classCode].label,
    quota: booking.quota,
    quotaLabel: QUOTAS[booking.quota].label,
    quotaBucket: bucketOf(booking),
    quotaBucketLabel: bucketLabel(bucketOf(booking)),
    wlType: wlCode(bucketOf(booking)),
    passengers: booking.passengers.map((p) => ({
      no: p.no,
      name: p.name,
      age: p.age,
      gender: p.gender,
      genderLabel: GENDER_LABELS[p.gender],
      nationality: p.nationality,
      berthPreference: p.berthPreference,
      berthPreferenceLabel: p.berthPreference ? BERTH_TYPES[p.berthPreference] : 'No Preference',
      foodChoice: p.foodChoice,
      foodChoiceLabel: p.foodChoice ? FOOD_CHOICES[p.foodChoice] : null,
      fare: p.fare.total,
      fareBreakup: p.fare,
      bookingStatus: describeStatus(p.bookingStatus, bucketOf(booking)),
      currentStatus: p.cancelled ? { status: 'CAN', label: 'CAN' } : describeStatus(p.currentStatus, bucketOf(booking)),
      cancelled: p.cancelled,
      refund: p.refund,
    })),
    infants: booking.infants.map((inf) => ({ ...inf, genderLabel: GENDER_LABELS[inf.gender] })),
    contact: booking.contact,
    preferences: booking.preferences,
    travelInsurance: booking.travelInsurance,
    paymentMethod: booking.paymentMethod,
    paymentMethodLabel: PAYMENT_METHODS[booking.paymentMethod],
    fare: booking.fare,
    cancellations: booking.cancellations,
    refundTotal: booking.refundTotal,
    availabilityAtBooking: booking.availabilityAtBooking,
    chartStatus: chartPrepared ? 'CHART PREPARED' : 'CHART NOT PREPARED',
    journeyState: completed ? 'COMPLETED' : 'UPCOMING',
    canCancel: cancellable,
    payment: publicPayment(booking.paymentId),
  };
}

export function listBookings(user) {
  return db.data.bookings
    .filter((b) => b.userId === user.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map(formatBooking);
}

export function cancellationQuote(user, idOrPnr, input, { anyOwner = false } = {}) {
  const booking = resolveBooking(user, idOrPnr, anyOwner);
  const { passengerNos } = parse(cancelSchema, input);
  if (!['BOOKED', 'PARTIALLY_CANCELLED'].includes(booking.status)) {
    throw unprocessable('NOT_CANCELLABLE', 'Only booked tickets can be cancelled.');
  }
  const hoursToDeparture = hoursUntil(booking.journey.departureEpoch);
  const rows = [...new Set(passengerNos)].map((no) => {
    const p = booking.passengers.find((x) => x.no === no);
    if (!p) throw unprocessable('INVALID_PASSENGER', `Passenger ${no} is not on this ticket.`);
    if (p.cancelled) throw unprocessable('ALREADY_CANCELLED', `Passenger ${no} (${p.name}) is already cancelled.`);
    const terms = cancellationTerms({
      classCode: booking.classCode,
      quota: booking.quota,
      status: p.currentStatus.status,
      fare: p.fare.total,
      hoursToDeparture,
    });
    if (!terms.allowed) throw unprocessable('CANCELLATION_NOT_ALLOWED', terms.reason);
    return {
      no: p.no,
      name: p.name,
      currentStatus: describeStatus(p.currentStatus, bucketOf(booking)).label,
      fare: p.fare.total,
      charge: terms.charge,
      refund: terms.refund,
      rule: terms.rule,
    };
  });
  return {
    pnr: booking.pnr,
    passengers: rows,
    totalFare: round2(rows.reduce((s, r) => s + r.fare, 0)),
    totalCharges: round2(rows.reduce((s, r) => s + r.charge, 0)),
    totalRefund: round2(rows.reduce((s, r) => s + r.refund, 0)),
    hoursToDeparture: Math.round(hoursToDeparture * 10) / 10,
    note: 'Convenience fee and travel insurance premium are non-refundable.',
  };
}

export function cancelBooking(user, idOrPnr, input, { anyOwner = false } = {}) {
  const quote = cancellationQuote(user, idOrPnr, input, { anyOwner });
  const booking = resolveBooking(user, idOrPnr, anyOwner);
  const pool = poolOf(booking);
  const cancelledAt = new Date().toISOString();

  for (const row of quote.passengers) {
    const passenger = booking.passengers.find((p) => p.no === row.no);
    passenger.cancelled = true;
    passenger.refund = row.refund;
    passenger.cancelledAt = cancelledAt;
    releasePassenger(pool, paxRef(booking, passenger), applyStatusChange);
    passenger.currentStatus = { status: 'CAN' };
  }

  const cancellation = {
    id: `CAN${randomDigits(9)}`,
    passengerNos: quote.passengers.map((r) => r.no),
    charges: quote.totalCharges,
    refundAmount: quote.totalRefund,
    cancelledAt,
    refundStatus: 'REFUND PROCESSED',
    refundMode: `Original payment source (${PAYMENT_METHODS[booking.paymentMethod]})`,
  };
  booking.cancellations.push(cancellation);
  booking.refundTotal = round2(booking.refundTotal + quote.totalRefund);
  booking.status = booking.passengers.every((p) => p.cancelled) ? 'CANCELLED' : 'PARTIALLY_CANCELLED';
  addRefundDue(booking, quote.totalRefund);
  db.save();
  publish(EVENTS.BOOKING_CANCELLED, {
    ...trainRunOf(booking),
    passengerNos: cancellation.passengerNos,
    refundAmount: cancellation.refundAmount,
    status: booking.status,
    by: anyOwner ? 'staff' : 'passenger',
    user: travellerOf(booking),
  });
  return { cancellation, booking: formatBooking(booking) };
}

export function getPnrStatus(pnr) {
  if (!/^\d{10}$/.test(String(pnr))) throw unprocessable('INVALID_PNR', 'Please enter a valid 10 digit PNR number.');
  const booking = db.data.bookings.find((b) => b.pnr === pnr);
  if (!booking) throw notFound('PNR not found. It may be invalid or flushed.');
  const view = formatBooking(booking);
  return {
    pnr: view.pnr,
    ticketStatus: view.statusLabel,
    train: view.train,
    journey: {
      from: view.journey.from,
      to: view.journey.to,
      boarding: view.journey.boarding,
      departureDate: view.journey.departureDate,
      departureTime: view.journey.departureTime,
      arrivalDate: view.journey.arrivalDate,
      arrivalTime: view.journey.arrivalTime,
      distance: view.journey.distance,
      duration: view.journey.duration,
      runDate: view.journey.runDate,
    },
    classCode: view.classCode,
    classLabel: view.classLabel,
    quota: view.quota,
    quotaLabel: view.quotaLabel,
    quotaBucket: view.quotaBucket,
    wlType: view.wlType,
    chartStatus: view.chartStatus,
    bookingFare: view.fare.ticketFare,
    passengers: view.passengers.map((p) => ({
      no: p.no,
      bookingStatus: p.bookingStatus?.label ?? '-',
      currentStatus: p.currentStatus?.label ?? '-',
    })),
    infants: view.infants.length,
  };
}
