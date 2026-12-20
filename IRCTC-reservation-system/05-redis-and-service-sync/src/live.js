import { Router } from 'express';
import { db } from '../../06-er-diagram-and-database/src/db.js';
import { requireAuth, requireStaff } from '../../backend/src/shared/middleware/auth.js';
import { subscribe } from './bus.js';
import { EVENTS } from './events.js';

// Live updates for open pages, pushed over Server-Sent Events (GET /api/live).
//
// Domain events from the bus become small notices that say *what* changed:
// seats on a train, the alerts strip, a train's status, one PNR. A notice never
// says who or how much, so the stream needs no login. Staff pages pull that
// detail (PNRs, amounts, actors) from GET /api/admin/live/activity with their
// token when an `activity` notice arrives.
//
// Each notice is one `data:` line of JSON with a `type`:
//   hello          { serverTime, seq }              on every (re)connect
//   seats          { trainNumber, runDate, classCode? }
//   announcements  {}
//   train          { trainNumber, status? }
//   pnr            { pnr }                          only to pages watching it (?pnr=a,b)
//   activity       { seq, kind }

const HEARTBEAT_MS = 20_000;
const MAX_WATCHED_PNRS = 10;
const ACTIVITY_LIMIT = 200;
const BACKFILL = 12;

const clients = new Set();
const activity = []; // oldest first
let seq = 0;

const runKey = (trainNumber, runDate) => `${trainNumber}|${runDate}`;

function send(client, notice) {
  try {
    client.res.write(`data: ${JSON.stringify(notice)}\n\n`);
  } catch {
    // The page went away between the event and the write; 'close' cleans up.
  }
}

function broadcast(notice, wants = () => true) {
  for (const client of clients) if (wants(client)) send(client, notice);
}

const seatsChanged = (trainNumber, runDate, classCode) =>
  broadcast({ type: 'seats', trainNumber, runDate, ...(classCode ? { classCode } : {}) });

const pnrChanged = (pnr) => broadcast({ type: 'pnr', pnr }, (client) => client.watch.has(pnr));

// A chart touches every PNR on that run: chart status, and often promotions.
function runChanged(trainNumber, runDate) {
  const key = runKey(trainNumber, runDate);
  for (const client of clients) {
    for (const [pnr, run] of client.watch) if (run === key) send(client, { type: 'pnr', pnr });
  }
}

function record(kind, detail, at = new Date().toISOString()) {
  seq += 1;
  activity.push({ seq, at, kind, ...detail });
  if (activity.length > ACTIVITY_LIMIT) activity.shift();
  broadcast({ type: 'activity', seq, kind });
}

const actorOf = (entry) => ({ username: entry.actor?.username ?? null, role: entry.actor?.role ?? null });

// Staff actions arrive as audit entries. A staff cancellation is shown once, as a
// cancellation with its actor and reason (the domain event carries neither).
function auditDetail(entry) {
  const meta = entry.meta ?? {};
  if (entry.action === 'BOOKING_CANCELLED') {
    return {
      kind: 'booking.cancelled',
      detail: { by: 'staff', pnr: meta.pnr, passengerNos: meta.passengerNos, refundAmount: meta.refundAmount, reason: meta.reason, actor: actorOf(entry) },
    };
  }
  return { kind: 'staff', detail: { action: entry.action, summary: entry.summary, target: entry.target, meta, actor: actorOf(entry) } };
}

function onAudit(entry) {
  const meta = entry.meta ?? {};
  const trainNumber = String(entry.target ?? '').replace(/^train:/, '');
  if (entry.action.startsWith('ANNOUNCEMENT_')) broadcast({ type: 'announcements' });
  if (entry.action === 'TRAIN_UPDATED') broadcast({ type: 'train', trainNumber, ...(meta.status ? { status: meta.status.to } : {}) });
  if (entry.action === 'INVENTORY_UPDATED') seatsChanged(trainNumber, meta.date, meta.classCode);
  const { kind, detail } = auditDetail(entry);
  record(kind, detail, entry.at);
}

function bookedDetail(booking) {
  const statuses = booking.passengers.map((p) => p.bookingStatus?.status);
  const user = db.data.users.find((u) => u.id === booking.userId);
  return {
    pnr: booking.pnr,
    trainNumber: booking.train.number,
    trainName: booking.train.name,
    from: booking.journey.from.code,
    to: booking.journey.to.code,
    journeyDate: booking.journey.departureDate,
    classCode: booking.classCode,
    quota: booking.quota,
    passengers: booking.passengers.length,
    cnf: statuses.filter((s) => s === 'CNF').length,
    rac: statuses.filter((s) => s === 'RAC').length,
    wl: statuses.filter((s) => s === 'WL').length,
    amount: booking.fare.totalAmount,
    user: { username: user?.username ?? null, fullName: user?.fullName ?? null },
  };
}

// After a restart the feed starts from the latest stored bookings and staff
// actions rather than empty.
function backfill() {
  const now = new Date().toISOString();
  const booked = db.data.bookings
    .filter((b) => b.pnr && b.bookedAt && b.bookedAt <= now)
    .sort((a, b) => a.bookedAt.localeCompare(b.bookedAt))
    .slice(-BACKFILL)
    .map((b) => ({ at: b.bookedAt, kind: 'booking.confirmed', detail: bookedDetail(b) }));
  const staff = db.data.auditLog.slice(-BACKFILL).map((entry) => ({ at: entry.at, ...auditDetail(entry) }));
  [...booked, ...staff]
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(-BACKFILL)
    .forEach(({ at, kind, detail }) => record(kind, detail, at));
}

const withoutKeys = (payload, keys) => Object.fromEntries(Object.entries(payload).filter(([key]) => !keys.includes(key)));

// The monolith calls this after seeding, so demo data is history, not live activity.
export function registerLiveSubscriptions() {
  backfill();
  subscribe(EVENTS.BOOKING_CONFIRMED, (payload, event) => {
    record('booking.confirmed', withoutKeys(payload, ['bookingId', 'runDate']), event?.at);
    seatsChanged(payload.trainNumber, payload.runDate, payload.classCode);
  });
  subscribe(EVENTS.BOOKING_CANCELLED, (payload, event) => {
    if (payload.by === 'passenger') record('booking.cancelled', withoutKeys(payload, ['bookingId', 'runDate']), event?.at);
    seatsChanged(payload.trainNumber, payload.runDate, payload.classCode);
    pnrChanged(payload.pnr);
  });
  subscribe(EVENTS.BOOKING_STATUS_CHANGED, (payload) => pnrChanged(payload.pnr));
  subscribe(EVENTS.PAYMENT_FAILED, (payload, event) => record('payment.failed', withoutKeys(payload, ['bookingId', 'runDate']), event?.at));
  subscribe(EVENTS.CHART_PREPARED, (payload) => {
    seatsChanged(payload.trainNumber, payload.date);
    runChanged(payload.trainNumber, payload.date);
  });
  subscribe(EVENTS.AUDIT_RECORDED, onAudit);
}

function watchList(query) {
  const pnrs = String(query ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter((p) => /^\d{10}$/.test(p))
    .slice(0, MAX_WATCHED_PNRS);
  return new Map(
    pnrs.map((pnr) => {
      const booking = db.data.bookings.find((b) => b.pnr === pnr);
      return [pnr, booking ? runKey(booking.train.number, booking.journey.runDate) : null];
    }),
  );
}

export const liveRouter = Router();

liveRouter.get('/', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  const client = { res, watch: watchList(req.query.pnr), heartbeat: null };
  client.heartbeat = setInterval(() => res.write(': keep-alive\n\n'), HEARTBEAT_MS);
  clients.add(client);
  send(client, { type: 'hello', serverTime: new Date().toISOString(), seq });
  res.on('close', () => {
    clearInterval(client.heartbeat);
    clients.delete(client);
  });
});

export const adminLiveRouter = Router();

// Newest first. `since` is the last seq the page has seen.
adminLiveRouter.get('/activity', requireAuth, requireStaff, (req, res) => {
  const since = Math.max(0, Number(req.query.since) || 0);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  res.json({ seq, items: activity.filter((entry) => entry.seq > since).slice(-limit).reverse() });
});

// Open streams would otherwise keep server.close() waiting forever.
export function closeLiveStreams() {
  for (const client of clients) {
    clearInterval(client.heartbeat);
    client.res.end();
  }
  clients.clear();
}
