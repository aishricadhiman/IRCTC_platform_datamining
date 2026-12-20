import { CLASSES } from '../../backend/src/shared/data/meta.js';
import { createRng } from '../../backend/src/shared/lib/random.js';
import { queueLimits, quotaSizes } from '../../04-reservation-quota-seat-allotment/src/quotaRules.js';

// Monte-Carlo simulator that produces labelled waitlist histories.
//
// Real outcome data (which waitlisted tickets finally got a berth) is not
// published by Indian Railways, so the model is trained on simulated histories
// and then keeps learning from the real outcomes this system records at every
// chart preparation (see observations.js).
//
// The simulation uses the booking engine's own quota split and queue limits
// (04-reservation-quota-seat-allotment/src/quotaRules.js) and plays out what
// happens between booking and chart:
//
//   1. each confirmed passenger in the pool may cancel. The chance grows with
//      the days left, depends on the class (sleeper cancels more than 1A),
//      is much lower for Tatkal (no refund) and a little lower on weekend trains;
//   2. people ahead in the RAC and waiting-list queue may cancel too
//      (waitlisted ones more often: they make other plans);
//   3. at chart preparation the general quota also receives the unsold berths
//      of every other quota (quota release);
//   4. every freed berth goes to the head of the queue. The ticket is
//      confirmed if the freed berths reach its place in the queue.

const CANCEL_RATE = { '1A': 0.08, EC: 0.07, '2A': 0.1, '3A': 0.11, '3E': 0.1, CC: 0.09, SL: 0.14, '2S': 0.12 };
const CLASS_WEIGHTS = [['SL', 30], ['3A', 28], ['2A', 12], ['CC', 12], ['2S', 7], ['3E', 5], ['1A', 3], ['EC', 3]];
const WL_WEIGHTS = [['GN', 55], ['TQ', 12], ['PQ', 12], ['RL', 8], ['RS', 6], ['OTHER', 7]];
const QUOTA_RELEASE_SHARE = 0.035;

function weighted(rng, table) {
  const total = table.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [value, w] of table) {
    r -= w;
    if (r < 0) return value;
  }
  return table[table.length - 1][0];
}

function gaussian(rng) {
  const u = Math.max(rng(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

function binomial(rng, n, p) {
  let k = 0;
  for (let i = 0; i < n; i += 1) if (rng() < p) k += 1;
  return k;
}

function poisson(rng, lambda) {
  if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * gaussian(rng)));
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k += 1;
    p *= rng();
  } while (p > limit);
  return k - 1;
}

// One waitlisted ticket, as the engine would describe it at booking time.
export function sampleTicket(rng) {
  const classCode = weighted(rng, CLASS_WEIGHTS);
  let wlType = weighted(rng, WL_WEIGHTS);
  if (wlType === 'TQ' && classCode === '1A') wlType = 'GN';
  const cls = CLASSES[classCode];
  const totalBerths = cls.coaches * cls.perCoach;
  const sizes = quotaSizes(classCode, totalBerths, ['R1', 'R2']);
  const bucket = wlType === 'RL' ? 'RL-R1' : wlType === 'OTHER' ? ['LD', 'SS', 'HP'][Math.floor(rng() * 3)] : wlType;
  const poolSize = sizes[bucket];
  const { racTotal, wlLimit } = queueLimits(classCode, bucket, poolSize);
  if (!wlLimit || !poolSize) return null;
  return {
    classCode,
    wlType,
    poolSize,
    racTotal,
    daysAhead: wlType === 'TQ' ? Math.floor(rng() * 2) : Math.floor(60 * rng() ** 1.4),
    position: Math.max(1, Math.ceil(wlLimit * rng() ** 1.5)),
    weekend: rng() < 2 / 7 ? 1 : 0,
    totalBerths,
  };
}

// Plays the ticket forward to chart preparation. true = confirmed berth.
export function simulateOutcome(rng, t) {
  const popularity = Math.exp(gaussian(rng) * 0.35);
  const festival = rng() < 0.08 ? 0.5 : 1;
  const horizon = 1 - Math.exp(-(t.daysAhead + 1) / 12);
  let cancel = CANCEL_RATE[t.classCode] * horizon * popularity * festival * (t.weekend ? 0.85 : 1);
  if (t.wlType === 'TQ') cancel *= 0.4;
  cancel = Math.min(0.6, cancel);

  const freedBerths = binomial(rng, t.poolSize, cancel);
  const released = t.wlType === 'GN' ? poisson(rng, t.totalBerths * QUOTA_RELEASE_SHARE * Math.exp(gaussian(rng) * 0.6)) : 0;
  const racAhead = t.racTotal - binomial(rng, t.racTotal, cancel * 0.9);
  const wlAhead = t.position - 1 - binomial(rng, t.position - 1, Math.min(0.8, cancel * 1.6));
  return freedBerths + released >= racAhead + wlAhead + 1;
}

export function generateDataset(count, seed = 'irctc-wl-v1') {
  const rng = createRng(`simulate:${seed}`);
  const rows = [];
  while (rows.length < count) {
    const ticket = sampleTicket(rng);
    if (!ticket) continue;
    rows.push({ ...ticket, confirmed: simulateOutcome(rng, ticket) ? 1 : 0, source: 'simulated' });
  }
  return rows;
}
