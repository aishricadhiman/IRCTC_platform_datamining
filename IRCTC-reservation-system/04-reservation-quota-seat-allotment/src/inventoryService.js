import { CLASSES, LAYOUT_PATTERNS } from '../../backend/src/shared/data/meta.js';
import { db } from '../../06-er-diagram-and-database/src/db.js';
import { createRng, shuffle } from '../../backend/src/shared/lib/random.js';
import { dayOfWeek, diffDays, todayIst } from '../../backend/src/shared/lib/dates.js';
import { bucketKind, queueLimits, quotaBucket, quotaSizes, remoteLocations, wlCode } from './quotaRules.js';
import { getTrain } from './trainService.js';
import { predictWaitlist } from '../../02-forecasting-model/src/predictor.js';

// Seat inventory per train run, class and quota ("pool").
//
// A pool is identified by train|runDate|class|bucket, where the bucket is the
// quota the journey books from (GN, RL-<station>, PQ, RS, TQ, PT, LD, SS, HP —
// see quotaRules.js). Each pool has its own berths, its own RAC queue (GN and
// TQ only) and its own waiting list.
//
// Seats already sold to other (simulated) travellers are derived from a seeded
// demand model, so every search shows believable availability. Once someone
// books in a pool, its state is persisted and changes only through bookings
// and cancellations: CNF berths, then RAC, then the waiting list, with
// automatic promotion when a berth is released.

const SIMULATED = 'SIM';
export const isSimulated = (holder) => holder === SIMULATED;
const layoutCache = new Map();

export const poolKey = ({ trainNumber, runDate, classCode, quota }) => `${trainNumber}|${runDate}|${classCode}|${quota}`;

export const parsePoolKey = (key) => {
  const [trainNumber, runDate, classCode, quota] = key.split('|');
  return { trainNumber, runDate, classCode, quota };
};

function classBerths(classCode) {
  const cls = CLASSES[classCode];
  const pattern = LAYOUT_PATTERNS[cls.layout];
  const berths = [];
  for (let coach = 1; coach <= cls.coaches; coach += 1) {
    for (let number = 1; number <= cls.perCoach; number += 1) {
      const coachName = `${cls.coachPrefix}${coach}`;
      berths.push({ id: `${coachName}-${number}`, coach: coachName, number, type: pattern[(number - 1) % pattern.length] });
    }
  }
  return berths;
}

function remoteCodesOf(trainNumber) {
  try {
    return remoteLocations(getTrain(trainNumber));
  } catch {
    return [];
  }
}

// Splits a run's berths between quotas. Senior citizen and disability quotas get lower berths/window seats.
function quotaBerths(trainNumber, runDate, classCode) {
  const key = `${trainNumber}|${runDate}|${classCode}`;
  if (layoutCache.has(key)) return layoutCache.get(key);

  const berths = shuffle(createRng(`berths:${key}`), classBerths(classCode));
  const remoteCodes = remoteCodesOf(trainNumber);
  const sizes = quotaSizes(classCode, berths.length, remoteCodes);
  const preferred = CLASSES[classCode].sleeper ? 'LB' : 'WS';
  const used = new Set();
  const pools = {};

  const take = (quota, preferType) => {
    const chosen = [];
    const grab = (predicate) => {
      for (const berth of berths) {
        if (chosen.length >= sizes[quota]) return;
        if (!used.has(berth.id) && predicate(berth)) {
          used.add(berth.id);
          chosen.push(berth);
        }
      }
    };
    if (preferType) grab((b) => b.type === preferType);
    grab(() => true);
    pools[quota] = chosen;
  };
  take('SS', preferred);
  take('HP', preferred);
  for (const quota of ['LD', 'TQ', 'PT', ...remoteCodes.map((c) => `RL-${c}`), 'PQ', 'RS', 'GN']) take(quota);

  if (layoutCache.size > 2000) layoutCache.clear();
  layoutCache.set(key, pools);
  return pools;
}

function baseline(pool) {
  const { trainNumber, runDate, classCode, quota } = pool;
  const berths = quotaBerths(trainNumber, runDate, classCode)[quota] ?? [];
  const total = berths.length;
  const kind = bucketKind(quota);
  const rng = createRng(`demand:${poolKey(pool)}`);
  const daysAhead = diffDays(runDate, todayIst());

  let demand = 0.15 + rng();
  if (daysAhead <= 2) demand += 0.35;
  else if (daysAhead <= 7) demand += 0.2;
  else if (daysAhead >= 45) demand -= 0.25;
  else if (daysAhead >= 25) demand -= 0.1;
  if (classCode === 'SL' || classCode === '3A') demand += 0.1;
  if (classCode === '1A' || classCode === 'EC') demand -= 0.15;
  if ([0, 5].includes(dayOfWeek(runDate))) demand += 0.1;
  if (quota === 'LD' || quota === 'HP') demand = Math.min(demand, 0.8) * 0.6;
  if (quota === 'SS') demand += 0.2;
  if (kind === 'PQ' || kind === 'RS' || kind === 'RL') demand += 0.15; // small shares fill first
  if (quota === 'TQ' || quota === 'PT') demand = 0.5 + rng() * 0.9;
  demand = Math.min(1.6, Math.max(0.05, demand));

  const { racTotal, wlLimit } = queueLimits(classCode, quota, total);

  let prebooked = Math.floor(total * demand);
  let racSimulated = 0;
  let wlSimulated = 0;
  if (demand >= 1) {
    prebooked = total;
    let overflow = Math.round((demand - 1) * total);
    racSimulated = Math.min(racTotal, overflow);
    overflow -= racSimulated;
    wlSimulated = Math.min(wlLimit, overflow);
  }

  const override = db.data.inventoryOverrides[poolKey(pool)];
  if (override) {
    const seats = Math.min(override.total ?? total, berths.length);
    return {
      berths: berths.slice(0, seats),
      total: seats,
      racTotal: override.racSeats ?? racTotal,
      wlLimit: override.wlLimit ?? wlLimit,
      prebooked: Math.min(prebooked, seats),
      racSimulated,
      wlSimulated,
    };
  }
  return { berths, total, racTotal, wlLimit, prebooked, racSimulated, wlSimulated };
}

// Berths a pool was given by the quota split (before any chart-time release).
export const poolCapacity = (pool) => baseline(pool).total;

// Read-only view of a pool used by the staff console (inventory grids, occupancy reports).
export function poolSnapshot(pool) {
  const base = baseline(pool);
  const state = readState(pool, base);
  const berths = berthsOf(base, state);
  const booked = berths.filter((b) => state.occupied[b.id]).length;
  return {
    total: berths.length,
    booked,
    rac: state.rac.length,
    racTotal: base.racTotal,
    wl: state.wl.length,
    wlLimit: base.wlLimit,
    available: Math.max(0, berths.length - booked),
    releasedAtChart: state.released?.length ?? 0,
    receivedAtChart: state.extra?.length ?? 0,
  };
}

// The berths a pool can use right now: its own share, minus berths it handed to
// the general quota at chart time, plus berths it received from other quotas.
function berthsOf(base, state) {
  if (!state.released?.length && !state.extra?.length) return base.berths;
  const released = new Set(state.released ?? []);
  return [...base.berths.filter((b) => !released.has(b.id)), ...(state.extra ?? [])];
}

// Demo seeding only: pushes a pool to a given pressure so that the seeded data
// contains genuine RAC and waiting-list tickets instead of only confirmed ones.
export function simulateDemand(pool, level) {
  const base = baseline(pool);
  const state = readState(pool, base, true);
  for (const berth of base.berths) state.occupied[berth.id] ??= SIMULATED;
  if (level === 'RAC_FULL') while (state.rac.length < base.racTotal) state.rac.push(SIMULATED);
  return base;
}

// Demo seeding only: a journey that has already happened gets confirmed berths
// of the preferred type, taking them from simulated travellers if the pool is
// full, so the ticket's berths are really held in the inventory.
export function seatForSeed(pool, requests) {
  const base = baseline(pool);
  const state = readState(pool, base, true);
  const berths = berthsOf(base, state);
  return requests.map(({ ref, preference }) => {
    const open = berths.filter((b) => !state.occupied[b.id] || state.occupied[b.id] === SIMULATED);
    const berth =
      open.find((b) => b.type === preference && !state.occupied[b.id]) ??
      open.find((b) => b.type === preference) ??
      open.find((b) => !state.occupied[b.id]) ??
      open[0];
    state.occupied[berth.id] = ref;
    return { status: 'CNF', coach: berth.coach, berth: berth.number, berthType: berth.type };
  });
}

export function setPoolLimits(pool, { total, racSeats, wlLimit }) {
  const key = poolKey(pool);
  const existing = db.data.inventoryOverrides[key] ?? {};
  const base = baseline(pool);
  const next = {
    total: total ?? existing.total ?? base.total,
    racSeats: racSeats ?? existing.racSeats ?? base.racTotal,
    wlLimit: wlLimit ?? existing.wlLimit ?? base.wlLimit,
  };
  db.data.inventoryOverrides[key] = next;
  db.save();
  return next;
}

// Chart preparation for one pool: every free berth goes to the RAC queue first,
// then straight to the waiting list; the RAC queue is refilled from the waiting
// list; whoever is still waitlisted afterwards is dropped from the train.
export function prepareChartForPool(pool, onChange) {
  const base = baseline(pool);
  // Materialise the pool first: the queue of simulated travellers is charted too,
  // otherwise a train nobody booked through this API would chart as empty.
  const state = readState(pool, base, true);

  let racToCnf = 0;
  let wlToCnf = 0;
  let wlToRac = 0;
  const free = berthsOf(base, state).filter((b) => !state.occupied[b.id]);
  for (const berth of free) {
    const fromRac = state.rac.length > 0;
    const holder = fromRac ? state.rac.shift() : state.wl.shift();
    if (!holder) break;
    state.occupied[berth.id] = holder;
    if (fromRac) racToCnf += 1;
    else wlToCnf += 1;
    if (holder !== SIMULATED) onChange(holder, { status: 'CNF', coach: berth.coach, berth: berth.number, berthType: berth.type });
  }
  while (base.racTotal > state.rac.length && state.wl.length) {
    state.rac.push(state.wl.shift());
    wlToRac += 1;
  }
  state.rac.forEach((holder, i) => holder !== SIMULATED && onChange(holder, { status: 'RAC', position: i + 1 }));

  const droppedWl = state.wl.filter((holder) => holder !== SIMULATED);
  const dropped = state.wl.length;
  state.wl = [];
  db.save();
  return { racToCnf, wlToCnf, wlToRac, dropped, droppedWl };
}

// Quota release at chart time: berths a quota did not sell are handed to the
// general quota, whose RAC and waiting-list passengers then get them.
// Returns the number of berths moved.
export function releaseUnusedBerths(fromPool, toPool) {
  const fromBase = baseline(fromPool);
  const fromState = readState(fromPool, fromBase, true);
  const toState = readState(toPool, baseline(toPool), true);
  const free = berthsOf(fromBase, fromState).filter((b) => !fromState.occupied[b.id]);
  if (!free.length) return 0;
  fromState.released = [...(fromState.released ?? []), ...free.map((b) => b.id)];
  toState.extra = [...(toState.extra ?? []), ...free];
  db.save();
  return free.length;
}

function readState(pool, base, persist = false) {
  const key = poolKey(pool);
  if (db.data.inventory[key]) return db.data.inventory[key];

  const state = { occupied: {}, rac: [], wl: [] };
  for (const berth of base.berths.slice(0, base.prebooked)) state.occupied[berth.id] = SIMULATED;
  state.rac = Array(base.racSimulated).fill(SIMULATED);
  state.wl = Array(base.wlSimulated).fill(SIMULATED);
  if (persist) db.data.inventory[key] = state;
  return state;
}

// Chance that this waiting-list place is confirmed by chart time, from the
// forecasting model (02-forecasting-model). Inputs are what the pool knows now.
function prediction(pool, base, position) {
  return predictWaitlist({
    wlType: bucketKind(pool.quota),
    position,
    poolSize: base.total,
    racTotal: base.racTotal,
    daysAhead: Math.max(0, diffDays(pool.runDate, todayIst())),
    classCode: pool.classCode,
    weekend: [0, 5].includes(dayOfWeek(pool.runDate)),
  });
}

// The pool a journey books from: which bucket depends on where it boards and alights.
export function poolForJourney(journey, classCode, quota) {
  const train = getTrain(journey.trainNumber);
  return { trainNumber: train.number, runDate: journey.runDate, classCode, quota: quotaBucket(train, journey.fromIndex, journey.toIndex, quota) };
}

export function getAvailability(pool) {
  const base = baseline(pool);
  const state = readState(pool, base);
  const berths = berthsOf(base, state);
  const available = berths.filter((b) => !state.occupied[b.id]).length;
  const quotaBucket = pool.quota;

  if (available > 0) {
    return { type: 'AVAILABLE', label: `AVAILABLE-${String(available).padStart(4, '0')}`, count: available, bookable: true, quotaBucket };
  }
  if (base.racTotal > state.rac.length) {
    const position = state.rac.length + 1;
    return { type: 'RAC', label: `RAC${position}`, position, bookable: true, quotaBucket };
  }
  if (state.wl.length < base.wlLimit) {
    const position = state.wl.length + 1;
    return {
      type: 'WL',
      label: `${wlCode(quotaBucket)}${position}`,
      wlType: wlCode(quotaBucket),
      position,
      bookable: true,
      quotaBucket,
      prediction: prediction(pool, base, position),
    };
  }
  return { type: 'REGRET', label: 'REGRET/WL', bookable: false, quotaBucket };
}

export function describeStatus(status, quota) {
  if (!status) return null;
  switch (status.status) {
    case 'CNF':
      return { ...status, label: `CNF/${status.coach}/${status.berth}/${berthName(status.berthType)}` };
    case 'RAC':
      return { ...status, label: `RAC/${status.position}` };
    case 'WL':
      return { ...status, label: `${wlCode(quota)}/${status.position}` };
    case 'CAN':
      return { ...status, label: 'CAN' };
    default:
      return { ...status, label: status.status };
  }
}

const BERTH_NAMES = { LB: 'LOWER', MB: 'MIDDLE', UB: 'UPPER', SL: 'SIDE LOWER', SU: 'SIDE UPPER', WS: 'WINDOW SIDE', MS: 'MIDDLE', AS: 'AISLE' };
const berthName = (type) => BERTH_NAMES[type] ?? type;

// Allocates a group of passengers, keeping them in the same coach where possible.
// Returns one status per request, or null for passengers that could not be accommodated.
export function allocateGroup(pool, requests) {
  const base = baseline(pool);
  const state = readState(pool, base, true);
  let groupCoach = null;

  const berths = berthsOf(base, state);
  return requests.map(({ ref, preference }) => {
    const free = berths.filter((b) => !state.occupied[b.id]);
    if (free.length > 0) {
      const berth =
        free.find((b) => b.coach === groupCoach && b.type === preference) ??
        (preference ? free.find((b) => b.type === preference) : undefined) ??
        free.find((b) => b.coach === groupCoach) ??
        free[0];
      state.occupied[berth.id] = ref;
      groupCoach ??= berth.coach;
      return { status: 'CNF', coach: berth.coach, berth: berth.number, berthType: berth.type };
    }
    if (base.racTotal > state.rac.length) {
      state.rac.push(ref);
      return { status: 'RAC', position: state.rac.length };
    }
    if (state.wl.length < base.wlLimit) {
      state.wl.push(ref);
      return { status: 'WL', position: state.wl.length };
    }
    return null;
  });
}

// Frees a passenger's berth or queue slot and promotes RAC/WL travellers.
// `onChange(ref, status)` is called for every real passenger whose status changed.
export function releasePassenger(pool, ref, onChange) {
  const state = db.data.inventory[poolKey(pool)];
  if (!state) return;
  const base = baseline(pool);

  for (const [berthId, holder] of Object.entries(state.occupied)) {
    if (holder === ref) delete state.occupied[berthId];
  }
  state.rac = state.rac.filter((holder) => holder !== ref);
  state.wl = state.wl.filter((holder) => holder !== ref);

  const free = berthsOf(base, state).filter((b) => !state.occupied[b.id]);
  for (const berth of free) {
    const holder = state.rac.length ? state.rac.shift() : state.wl.shift();
    if (!holder) break;
    state.occupied[berth.id] = holder;
    if (holder !== SIMULATED) onChange(holder, { status: 'CNF', coach: berth.coach, berth: berth.number, berthType: berth.type });
  }
  while (base.racTotal > state.rac.length && state.wl.length) state.rac.push(state.wl.shift());

  state.rac.forEach((holder, i) => holder !== SIMULATED && onChange(holder, { status: 'RAC', position: i + 1 }));
  state.wl.forEach((holder, i) => holder !== SIMULATED && onChange(holder, { status: 'WL', position: i + 1 }));
}
