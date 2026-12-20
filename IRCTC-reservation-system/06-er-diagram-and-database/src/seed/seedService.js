import { config } from '../../../backend/src/config.js';
import { BERTH_PREFERENCES_BY_LAYOUT, CLASSES, TRAIN_TYPES } from '../../../backend/src/shared/data/meta.js';
import { CITIES, EMAIL_DOMAINS, FEMALE_NAMES, MALE_NAMES, OCCUPATIONS, STREETS, SURNAMES } from '../../../backend/src/shared/data/people.js';
import { db } from '../db.js';
import { addDays, dayOfWeek, istToEpoch, nowIst, todayIst } from '../../../backend/src/shared/lib/dates.js';
import { createRng, pick, randInt, shuffle } from '../../../backend/src/shared/lib/random.js';
import { buildBookingRecord, cancelBooking, confirmBooking, paxRefOf, poolOf, prepareBooking } from '../../../04-reservation-quota-seat-allotment/src/bookingService.js';
import { recordPayment } from '../../../07-payment-gateway/src/paymentService.js';
import { getAvailability, poolForJourney, seatForSeed, simulateDemand } from '../../../04-reservation-quota-seat-allotment/src/inventoryService.js';
import { buildJourney, getTrain, allTrains } from '../../../04-reservation-quota-seat-allotment/src/trainService.js';
import { applyUserDefaults, createUserAccount, hashPassword, saveMasterPassenger } from '../../../backend/src/account/userService.js';

export const DEMO_USER = { username: 'demo', password: 'Demo@1234' };

export const STAFF_USERS = [
  { username: 'admin', password: 'Admin@1234', role: 'admin', fullName: 'Rakesh Menon', email: 'admin@junction.app', mobile: '9810000001' },
  { username: 'counter1', password: 'Counter@1234', role: 'staff', fullName: 'Shalini Rao', email: 'counter1@junction.app', mobile: '9810000002' },
];

// Everything generated below comes off this one seed, so a fresh database is
// byte-for-byte comparable between runs (apart from record UUIDs).
const SEED = 'irctc-junction-console-v1';
const SEED_PASSENGERS = 40;
const SEED_BOOKINGS = 820;
const HISTORY_DAYS = 21;
const HORIZON_DAYS = 45;

// Booking volume through an IST day: a morning rush, a lunch lull and an evening peak.
const HOUR_WEIGHTS = [3, 2, 1, 1, 1, 3, 7, 13, 23, 31, 28, 24, 17, 14, 13, 16, 19, 25, 31, 28, 21, 15, 9, 5];

const STATUS_MIX = [
  ['CNF', 0.78],
  ['RAC', 0.07],
  ['WL', 0.06],
  ['CANCELLED', 0.06],
  ['FAILED', 0.03],
];

const contact = { mobile: '9876543210', email: 'demo@junction.app' };
const priya = { name: 'PRIYA SHARMA', age: 29, gender: 'F', berthPreference: 'LB', foodChoice: 'VEG' };
const rohan = { name: 'ROHAN SHARMA', age: 32, gender: 'M', berthPreference: 'UB', foodChoice: 'VEG' };
const kamala = { name: 'KAMALA SHARMA', age: 64, gender: 'F', berthPreference: 'LB', foodChoice: 'VEG' };

// Picks the first date the train runs with confirmed berths, so seeded tickets look realistic.
function confirmableDate(trainNumber, from, to, classCode, startDate) {
  const train = getTrain(trainNumber);
  let fallback = null;
  for (let i = 0; i < 21; i += 1) {
    const date = addDays(startDate, i);
    const journey = buildJourney(train, from, to, date);
    if (!journey?.runsOnDate) continue;
    fallback ??= date;
    const availability = getAvailability(poolForJourney(journey, classCode, 'GN'));
    if (availability.type === 'AVAILABLE' && availability.count >= 4) return date;
  }
  return fallback ?? startDate;
}

function bookAndPay(user, payload, method = 'UPI') {
  const booking = buildBookingRecord(user, prepareBooking({ contact, paymentMethod: method, ...payload }));
  db.data.bookings.push(booking);
  const result = confirmBooking(booking);
  if (!result.ok) {
    booking.status = 'FAILED';
    booking.failureReason = result.reason;
  }
  recordPayment(booking, method);
  return booking;
}

function seedDemoUser(today) {
  const user = createUserAccount(
    {
      username: DEMO_USER.username,
      password: DEMO_USER.password,
      fullName: 'Priya Sharma',
      email: contact.email,
      mobile: contact.mobile,
      gender: 'F',
      dob: '1996-04-12',
      occupation: 'Private Sector',
      nationality: 'India',
      address: { line1: '21, Janpath Road', city: 'New Delhi', state: 'Delhi', pincode: '110001' },
    },
    {},
  );

  for (const p of [priya, rohan, kamala]) saveMasterPassenger(user, p);

  // Upcoming Rajdhani journey for two.
  bookAndPay(user, {
    trainNumber: '12951', from: 'MMCT', to: 'NDLS', date: confirmableDate('12951', 'MMCT', 'NDLS', '3A', addDays(today, 14)), classCode: '3A', quota: 'GN',
    passengers: [priya, rohan], travelInsurance: true,
  });

  // Upcoming Vande Bharat day trip.
  const vbDate = confirmableDate('20833', 'VSKP', 'SC', 'CC', addDays(today, 6));
  bookAndPay(user, {
    trainNumber: '20833', from: 'VSKP', to: 'SC', date: vbDate, classCode: 'CC', quota: 'GN',
    passengers: [{ ...kamala, berthPreference: 'WS' }],
  }, 'CARD');

  // A cancelled ticket so the history and refund screens have data.
  const cancelled = bookAndPay(user, {
    trainNumber: '12004', from: 'NDLS', to: 'LKO', date: confirmableDate('12004', 'NDLS', 'LKO', 'CC', addDays(today, 20)), classCode: 'CC', quota: 'GN',
    passengers: [{ ...priya, berthPreference: 'WS' }],
  });
  if (cancelled.status === 'BOOKED') cancelBooking(user, cancelled.id, { passengerNos: [1] });

  // A completed journey from last month (bypasses the "no past dates" rule).
  const past = buildBookingRecord(
    user,
    prepareBooking(
      {
        trainNumber: '12723', from: 'HYB', to: 'NDLS', date: addDays(today, -18), classCode: 'SL', quota: 'GN',
        passengers: [{ ...rohan, berthPreference: 'SU', foodChoice: null }, { ...priya, foodChoice: null }],
        contact, paymentMethod: 'UPI',
      },
      { allowPast: true },
    ),
  );
  past.status = 'BOOKED';
  past.pnr = '4521876390';
  past.createdAt = new Date(Date.now() - 40 * 86400000).toISOString();
  past.bookedAt = past.createdAt;
  // Hold real berths for it in the inventory (a side upper and a lower, as preferred).
  const statuses = seatForSeed(poolOf(past), past.passengers.map((p) => ({ ref: paxRefOf(past, p), preference: p.berthPreference })));
  past.passengers.forEach((p, i) => {
    p.bookingStatus = statuses[i];
    p.currentStatus = statuses[i];
  });
  db.data.bookings.push(past);
  recordPayment(past, 'UPI');
  return user;
}

// ---------------------------------------------------------------------------
// Operating history: accounts, bookings, payments, announcements, audit trail
// ---------------------------------------------------------------------------

const weightedPick = (rng, weights) => {
  const total = weights.reduce((s, w) => s + w, 0);
  let roll = rng() * total;
  for (let i = 0; i < weights.length; i += 1) {
    roll -= weights[i];
    if (roll <= 0) return i;
  }
  return weights.length - 1;
};

const shortName = (first, last) => (`${first} ${last}`.length <= 16 ? `${first} ${last}` : first);

function seedAccounts(rng, sharedHash) {
  const users = [];
  const usedMobiles = new Set(db.data.users.map((u) => u.mobile));
  const usedNames = new Set(db.data.users.map((u) => u.username));

  for (let i = 0; i < SEED_PASSENGERS; i += 1) {
    const female = rng() < 0.45;
    const first = pick(rng, female ? FEMALE_NAMES : MALE_NAMES);
    const last = pick(rng, SURNAMES);
    let username = `${first}_${last}`.toLowerCase();
    while (usedNames.has(username)) username = `${first}_${last}${randInt(rng, 10, 99)}`.toLowerCase();
    usedNames.add(username);

    let mobile = `${pick(rng, ['9', '8', '7', '6'])}${randInt(rng, 100000000, 999999999)}`;
    while (usedMobiles.has(mobile)) mobile = `9${randInt(rng, 100000000, 999999999)}`;
    usedMobiles.add(mobile);

    const home = pick(rng, CITIES);
    const birthYear = randInt(rng, 1958, 2004);
    const user = createUserAccount(
      {
        username,
        password: 'Travel@1234',
        fullName: `${first} ${last}`,
        email: `${username}@${pick(rng, EMAIL_DOMAINS)}`,
        mobile,
        gender: female ? 'F' : 'M',
        dob: `${birthYear}-${String(randInt(rng, 1, 12)).padStart(2, '0')}-${String(randInt(rng, 1, 28)).padStart(2, '0')}`,
        occupation: pick(rng, OCCUPATIONS),
        nationality: 'India',
        address: { line1: `${randInt(rng, 1, 240)}, ${pick(rng, STREETS)}`, ...home },
      },
      { passwordHash: sharedHash },
    );
    user.createdAt = new Date(Date.now() - randInt(rng, 25, 900) * 86400000).toISOString();
    user.lastLoginAt = new Date(Date.now() - randInt(rng, 0, 20) * 86400000).toISOString();
    users.push({ record: user, first, last, female, home });

    if (rng() < 0.35) {
      saveMasterPassenger(user, {
        name: shortName(first, last).toUpperCase(),
        age: new Date().getUTCFullYear() - birthYear,
        gender: female ? 'F' : 'M',
        berthPreference: pick(rng, ['LB', 'UB', 'MB', '']),
      });
    }
  }

  // A couple of accounts blocked for payment abuse, so the console has something to unblock.
  for (const index of [7, 23]) {
    if (users[index]) users[index].record.status = 'BLOCKED';
  }
  return users;
}

// Every curated service contributes its end-to-end run plus a couple of sectors,
// so bookings spread over many routes instead of clustering on a handful.
function buildRoutes() {
  const routes = [];
  const curated = allTrains().filter((t) => !t.generated);

  curated.forEach((train, index) => {
    const stops = train.stops;
    const add = (a, b, copies) => {
      if (b - a < 1) return;
      const route = { trainNumber: train.number, from: stops[a].code, to: stops[b].code, classes: train.classes, catering: TRAIN_TYPES[train.type].catering };
      for (let i = 0; i < copies; i += 1) routes.push(route);
    };
    // The trunk services at the top of the timetable carry most of the traffic, so
    // they appear many times in the draw and the "top routes" panel has real peaks.
    add(0, stops.length - 1, index < 20 ? 10 : 2);
    if (stops.length >= 4) {
      add(0, Math.ceil(stops.length / 2), 1);
      add(Math.floor(stops.length / 3), stops.length - 1, 1);
    }
  });
  return routes;
}

const QUOTA_WEIGHTS = [['GN', 78], ['TQ', 8], ['LD', 4], ['SS', 4], ['PT', 3], ['HP', 3]];

const FOODS = ['VEG', 'VEG', 'NON_VEG', 'JAIN', 'NO_FOOD'];

// The account holder travels on the first berth where the quota allows it; the
// rest of the party shares their surname often enough to read like a family.
function buildPassengers(rng, { count, classCode, quota, catering, holder }) {
  const berths = BERTH_PREFERENCES_BY_LAYOUT[CLASSES[classCode].layout];
  const familyName = holder.last;
  const passengers = [];

  for (let i = 0; i < count; i += 1) {
    let female = quota === 'LD' ? true : rng() < 0.45;
    let age = randInt(rng, 18, 72);
    if (quota === 'SS') {
      female = rng() < 0.5;
      age = female ? randInt(rng, 46, 78) : randInt(rng, 60, 82);
    }
    const useHolder = i === 0 && quota !== 'SS' && (quota !== 'LD' || holder.female);
    if (useHolder) female = holder.female;
    const first = useHolder ? holder.first : pick(rng, female ? FEMALE_NAMES : MALE_NAMES);
    const last = useHolder || rng() < 0.6 ? familyName : pick(rng, SURNAMES);
    passengers.push({
      name: shortName(first, last),
      age,
      gender: female ? 'F' : 'M',
      berthPreference: rng() < 0.7 ? pick(rng, berths) : null,
      foodChoice: catering ? pick(rng, FOODS) : null,
    });
  }
  return passengers;
}

function seedBookings(rng, users) {
  const today = todayIst();
  const routes = buildRoutes();
  const methods = ['UPI', 'UPI', 'UPI', 'CARD', 'CARD', 'NETBANKING', 'WALLET'];

  // How many tickets were sold on each of the last 21 days (plus today).
  const days = Array.from({ length: HISTORY_DAYS + 1 }, (_, i) => addDays(today, i - HISTORY_DAYS));
  const dayWeights = days.map((date, i) => {
    const dow = dayOfWeek(date);
    let weight = 1;
    if (dow === 0 || dow === 5) weight += 0.35;
    if (dow === 2) weight -= 0.2;
    weight *= 0.7 + rng() * 0.7;
    weight *= 0.55 + (i / days.length) * 0.9;
    return Math.max(0.15, weight);
  });
  const weightTotal = dayWeights.reduce((s, w) => s + w, 0);
  const perDay = dayWeights.map((w) => Math.max(1, Math.round((w / weightTotal) * SEED_BOOKINGS)));

  const targets = [];
  for (const [status, share] of STATUS_MIX) {
    for (let i = 0; i < Math.round(SEED_BOOKINGS * share); i += 1) targets.push(status);
  }
  const plan = shuffle(rng, targets);

  const counts = { CNF: 0, RAC: 0, WL: 0, CANCELLED: 0, FAILED: 0, EXPIRED: 0, skipped: 0 };
  let cursor = 0;

  // Today is only part-way through, so today's tickets are packed into the hours
  // that have actually happened rather than being stamped in the future.
  const currentHour = nowIst().time.slice(0, 2);
  days.forEach((bookedDate, dayIndex) => {
    const hourWeights = dayIndex === days.length - 1 ? HOUR_WEIGHTS.slice(0, Number(currentHour) + 1) : HOUR_WEIGHTS;
    for (let n = 0; n < perDay[dayIndex] && cursor < plan.length; n += 1) {
      const target = plan[cursor];
      cursor += 1;
      const hour = weightedPick(rng, hourWeights);
      const bookedAt = new Date(istToEpoch(bookedDate, `${String(hour).padStart(2, '0')}:${String(randInt(rng, 0, 59)).padStart(2, '0')}`) + randInt(rng, 0, 59) * 1000);
      const made = makeBooking(rng, { target, users, routes, bookedDate, bookedAt, today, methods });
      counts[made] = (counts[made] ?? 0) + 1;
    }
  });
  return counts;
}

// Journeys land anywhere from the booking day up to 45 days out, skewed towards
// the next fortnight — the shape of a real advance-reservation curve.
function journeyDateFor(rng, bookedDate, today) {
  const offset = Math.floor(Math.abs(rng() - rng()) * HORIZON_DAYS) + (rng() < 0.15 ? 0 : 1);
  const date = addDays(bookedDate, offset);
  return date > addDays(today, HORIZON_DAYS) ? addDays(today, HORIZON_DAYS) : date;
}

// Finds a train, date, class and quota whose seat pool can still take the whole
// party. Working forward from a free pool is what lets the seed hit its target
// mix: the RAC and waitlist cases are then created on purpose, not by accident.
function chooseSlot(rng, { target, routes, bookedDate, today, count }) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const route = pick(rng, routes);
    const racClasses = route.classes.filter((c) => CLASSES[c].rac);
    // Chair-car services have no RAC queue at all, so keep looking for a sleeper.
    if (target === 'RAC' && racClasses.length === 0) continue;
    const classCode = target === 'RAC' ? pick(rng, racClasses) : pick(rng, route.classes);

    let quota = QUOTA_WEIGHTS[weightedPick(rng, QUOTA_WEIGHTS.map(([, w]) => w))][0];
    if (classCode === '1A' && (quota === 'TQ' || quota === 'PT')) quota = 'GN';
    // Only the general and tatkal pools carry an RAC queue, and premium tatkal has no waiting list.
    if (target === 'RAC' && quota !== 'TQ') quota = 'GN';
    if (target === 'WL' && quota === 'PT') quota = 'GN';

    // Cancellations need a departure comfortably ahead (IRCTC blocks them 4h before).
    const wanted = target === 'CANCELLED' ? addDays(today, randInt(rng, 3, HORIZON_DAYS)) : journeyDateFor(rng, bookedDate, today);
    const train = getTrain(route.trainNumber);
    let journey = null;
    for (let i = 0; i < 7 && !journey; i += 1) {
      const candidate = buildJourney(train, route.from, route.to, addDays(wanted, i));
      if (candidate?.runsOnDate) journey = candidate;
    }
    if (!journey) continue;

    const pool = poolForJourney(journey, classCode, quota);
    const availability = getAvailability(pool);
    if (availability.type !== 'AVAILABLE' || availability.count < count) continue;
    return { route, train, classCode, quota, journey, pool, hasRac: CLASSES[classCode].rac };
  }
  return null;
}

function makeBooking(rng, { target, users, routes, bookedDate, bookedAt, today, methods }) {
  const holder = pick(rng, users);
  const maxPax = 6;
  const count = Math.min(maxPax, 1 + weightedPick(rng, [42, 30, 14, 9, 3, 2]));
  const slot = chooseSlot(rng, { target, routes, bookedDate, today, count });
  if (!slot) return 'skipped';

  const { route, train, classCode, quota, journey, pool } = slot;
  const quotaMax = quota === 'SS' || quota === 'HP' ? 2 : quota === 'TQ' || quota === 'PT' ? 4 : 6;
  const party = Math.min(count, quotaMax);

  if (target === 'RAC' && slot.hasRac) simulateDemand(pool, 'FULL');
  else if (target === 'WL') simulateDemand(pool, slot.hasRac ? 'RAC_FULL' : 'FULL');

  const method = pick(rng, methods);
  let prepared;
  try {
    prepared = prepareBooking(
      {
        trainNumber: train.number, from: route.from, to: route.to, date: journey.departureDate, classCode, quota,
        passengers: buildPassengers(rng, { count: party, classCode, quota, catering: route.catering, holder }),
        contact: { mobile: holder.record.mobile, email: holder.record.email },
        travelInsurance: rng() < 0.4,
        paymentMethod: method,
      },
      { allowPast: true },
    );
  } catch {
    return 'skipped';
  }

  const booking = buildBookingRecord(holder.record, prepared);
  booking.createdAt = bookedAt.toISOString();
  booking.expiresAt = new Date(bookedAt.getTime() + 15 * 60000).toISOString();
  db.data.bookings.push(booking);

  if (target === 'FAILED') {
    const expired = rng() < 0.6;
    booking.status = expired ? 'EXPIRED' : 'PAYMENT_FAILED';
    booking.failureReason = expired
      ? 'Payment was not completed within the allowed time.'
      : 'Transaction was declined by the bank or cancelled by the user.';
    // A retryable failure only makes sense while the 15 minute hold is still alive.
    if (!expired) booking.expiresAt = new Date(Date.now() + 10 * 60000).toISOString();
    recordPayment(booking, method, { status: 'FAILED', at: booking.createdAt });
    return expired ? 'EXPIRED' : 'FAILED';
  }

  const result = confirmBooking(booking);
  booking.bookedAt = booking.createdAt;
  if (!result.ok) {
    booking.status = 'FAILED';
    booking.failureReason = result.reason;
    recordPayment(booking, method, { status: 'REFUNDED', at: booking.createdAt, message: result.reason });
    return 'FAILED';
  }
  const payment = recordPayment(booking, method, { at: booking.createdAt });

  if (target === 'CANCELLED') {
    const nos = booking.passengers.length > 1 && rng() < 0.4
      ? [booking.passengers[booking.passengers.length - 1].no]
      : booking.passengers.map((p) => p.no);
    try {
      cancelBooking(holder.record, booking.id, { passengerNos: nos });
      const last = booking.cancellations[booking.cancellations.length - 1];
      last.cancelledAt = new Date(bookedAt.getTime() + randInt(rng, 2, 96) * 3600000).toISOString();
      // Roughly two thirds of refunds have already been settled by the accounts desk.
      if (rng() < 0.65) {
        payment.refundStatus = 'SETTLED';
        payment.refundedAt = last.cancelledAt;
        payment.status = 'REFUNDED';
      }
      return 'CANCELLED';
    } catch {
      return 'CNF';
    }
  }

  const statuses = booking.passengers.map((p) => p.currentStatus?.status);
  if (statuses.includes('WL')) return 'WL';
  if (statuses.includes('RAC')) return 'RAC';
  return 'CNF';
}

function seedAnnouncements(rng, staff) {
  const now = Date.now();
  const rows = [
    { severity: 'critical', message: 'Trains on the Delhi–Kanpur section are running late due to dense fog. Check live status before you travel.', messageHi: 'घने कोहरे के कारण दिल्ली-कानपुर खंड की ट्रेनें विलंब से चल रही हैं।', link: '/train-schedule', days: 3 },
    { severity: 'warning', message: 'Tatkal booking for 12951 Mumbai Rajdhani opens at 10:00 AM. Keep your ID ready.', messageHi: '12951 मुंबई राजधानी की तत्काल बुकिंग सुबह 10 बजे खुलेगी।', link: '/train-list', days: 7 },
    { severity: 'info', message: 'e-Ticket cancellation is now available up to 4 hours before departure for confirmed tickets.', messageHi: 'कन्फर्म टिकट अब प्रस्थान से 4 घंटे पहले तक रद्द किए जा सकते हैं।', link: '/my-account/bookings', days: 30 },
    { severity: 'info', message: 'Pay with UPI and save on convenience fee — ₹11.80 for non-AC and ₹23.60 for AC classes.', messageHi: 'यूपीआई से भुगतान करें और सुविधा शुल्क बचाएं।', link: null, days: 45 },
    { severity: 'warning', message: 'Scheduled maintenance on 28 September, 01:00–03:00 IST. Booking will be unavailable.', messageHi: '28 सितंबर को रखरखाव के कारण बुकिंग उपलब्ध नहीं होगी।', link: null, days: -2 },
  ];

  rows.forEach((row, i) => {
    const createdAt = new Date(now - randInt(rng, 1, 20) * 86400000).toISOString();
    db.data.announcements.push({
      id: `ann_${i + 1}`,
      severity: row.severity,
      message: row.message,
      messageHi: row.messageHi,
      link: row.link,
      active: row.days > 0,
      startsAt: createdAt,
      endsAt: new Date(now + row.days * 86400000).toISOString(),
      createdBy: pick(rng, staff).username,
      createdAt,
      updatedAt: createdAt,
    });
  });
}

// A believable back-office trail: the console's audit page should not be empty on day one.
function seedAuditLog(rng, staff) {
  const now = Date.now();
  const cancelled = db.data.bookings.filter((b) => b.status === 'CANCELLED' && b.pnr).slice(0, 6);
  const entries = [];

  const push = (actor, action, target, summary, meta, agoDays) => {
    entries.push({
      id: `aud_${entries.length + 1}`,
      at: new Date(now - agoDays * 86400000 - randInt(rng, 0, 20) * 3600000).toISOString(),
      actor: { id: actor.id, username: actor.username, role: actor.role },
      action,
      target,
      summary,
      meta,
    });
  };

  cancelled.forEach((booking, i) => {
    const actor = pick(rng, staff);
    push(actor, 'BOOKING_CANCELLED', `booking:${booking.id}`, `Cancelled all passengers on PNR ${booking.pnr}`, { pnr: booking.pnr, reason: pick(rng, ['Passenger request at counter', 'Train cancelled by control office', 'Duplicate booking', 'Medical emergency']), refundAmount: booking.refundTotal }, i + 1);
  });

  for (const payment of db.data.payments.filter((p) => p.refundStatus === 'SETTLED').slice(0, 5)) {
    push(pick(rng, staff), 'REFUND_SETTLED', `payment:${payment.id}`, `Settled ₹${payment.refundAmount} refund`, { amount: payment.refundAmount, gatewayRef: payment.reference }, randInt(rng, 1, 12));
  }

  const admin = staff.find((s) => s.role === 'admin') ?? staff[0];
  push(admin, 'TRAIN_UPDATED', 'train:12951', 'Updated remarks on 12951', { remarks: { from: null, to: 'Pantry car attached from 1 October' } }, 4);
  push(admin, 'INVENTORY_UPDATED', 'train:12301', '3A/GN on next Monday: 432 → 420 seats', { classCode: '3A', quota: 'GN' }, 6);
  push(pick(rng, staff), 'CHART_PREPARED', 'train:12002', 'Chart prepared for 12002', { promoted: { racToCnf: 3, wlToRac: 2 } }, 2);
  push(admin, 'USER_STATUS_CHANGED', 'user:seed', 'Blocked account after repeated payment failures', { from: 'ACTIVE', to: 'BLOCKED' }, 9);
  push(pick(rng, staff), 'TICKET_RESENT', 'booking:seed', 'Resent e-ticket by email', { channel: 'email' }, 1);
  for (const announcement of db.data.announcements.slice(0, 3)) {
    push(pick(rng, staff), 'ANNOUNCEMENT_CREATED', `announcement:${announcement.id}`, announcement.message, { severity: announcement.severity }, randInt(rng, 1, 18));
  }

  db.data.auditLog.push(...entries.sort((a, b) => a.at.localeCompare(b.at)));
}

export function seedDemoData() {
  applyUserDefaults();
  if (!config.seedDemoData || db.data.users.length > 0) return false;

  const today = todayIst();
  const rng = createRng(SEED);
  // PNRs and transaction ids come off Math.random; borrowing the seeded stream for
  // the duration of seeding keeps a freshly built demo database reproducible.
  const realRandom = Math.random;
  Math.random = rng;

  try {
    seedDemoUser(today);

    const sharedHash = hashPassword('Travel@1234');
    const staff = STAFF_USERS.map(({ username, password, role, fullName, email, mobile }) =>
      createUserAccount(
        {
          username, password, fullName, email, mobile,
          gender: role === 'admin' ? 'M' : 'F',
          dob: '1985-07-14',
          occupation: 'Government',
          nationality: 'India',
          address: { line1: 'Rail Bhavan, 1 Raisina Road', city: 'New Delhi', state: 'Delhi', pincode: '110001' },
        },
        { role },
      ),
    );

    const users = seedAccounts(rng, sharedHash);
    const counts = seedBookings(rng, users);
    seedAnnouncements(rng, staff);
    seedAuditLog(rng, staff);

    db.saveNow();
    console.log(
      `[seed] ${db.data.users.length} users, ${db.data.bookings.length} bookings ` +
        `(CNF ${counts.CNF}, RAC ${counts.RAC}, WL ${counts.WL}, cancelled ${counts.CANCELLED}, failed ${counts.FAILED}, expired ${counts.EXPIRED}), ` +
        `${db.data.payments.length} payments, ${db.data.announcements.length} announcements, ${db.data.auditLog.length} audit entries`,
    );
  } finally {
    Math.random = realRandom;
  }
  return true;
}
