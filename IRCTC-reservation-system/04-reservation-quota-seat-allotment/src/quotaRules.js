import { CLASSES } from '../../backend/src/shared/data/meta.js';
import { timeToMinutes } from '../../backend/src/shared/lib/dates.js';

// Which pool of berths a journey draws from, and so which waiting list it joins.
//
// Indian Railways does not sell every berth from one pool. A train's berths are
// split between quotas, and the general quota is further split by *where the
// journey starts and ends* on the route:
//
//   GN  General quota          GNWL   origin → terminus, or origin → a remote-location station
//   RL  Remote location quota  RLWL   starts at a major intermediate station that has its own share
//   PQ  Pooled quota           PQWL   shorter journeys shared by the small stations
//                                      (origin → a roadside station, or intermediate → intermediate)
//   RS  Road-side quota        RSWL   a roadside station → the terminus
//   TQ  Tatkal                 TQWL   opens one day before the train runs
//   PT  Premium tatkal         —      no waiting list: when it is full it shows REGRET
//   LD / SS / HP               WL     ladies, senior citizen / lower berth, disability
//
// A remote-location station is chosen per train: the intermediate stops with
// the longest halts (junctions where many passengers board), up to two.
//
// Chances of confirmation fall in the order GNWL > RLWL > PQWL > RSWL: the
// general pool is the largest, gets most cancellations, and receives unused
// berths of the other quotas at chart preparation (see prepareChart).

export const WL_TYPES = {
  GN: { code: 'GNWL', label: 'General waiting list' },
  RL: { code: 'RLWL', label: 'Remote location waiting list' },
  PQ: { code: 'PQWL', label: 'Pooled quota waiting list' },
  RS: { code: 'RSWL', label: 'Road-side waiting list' },
  TQ: { code: 'TQWL', label: 'Tatkal waiting list' },
  PT: { code: 'PTWL', label: 'Premium tatkal (no waiting list)' },
  LD: { code: 'WL', label: 'Ladies quota waiting list' },
  SS: { code: 'WL', label: 'Senior citizen quota waiting list' },
  HP: { code: 'WL', label: 'Divyangjan quota waiting list' },
};

// Share of a class's berths set aside for each carve-out of the general quota.
export const GENERAL_QUOTA_SPLIT = { RL_EACH: 0.06, PQ: 0.07, RS: 0.02 };

// How a class's berths are shared out between quotas and the general-quota carve-outs.
export function quotaSizes(classCode, total, remoteCodes = []) {
  const ld = Math.min(6, Math.floor(total * 0.05));
  const hp = Math.max(2, Math.floor(total * 0.01));
  const ss = Math.max(2, Math.floor(total * 0.04));
  const tq = Math.floor(total * (CLASSES[classCode].ac ? 0.2 : 0.25));
  const pt = Math.floor(total * 0.06);
  const general = total - ld - hp - ss - tq - pt;
  const rl = remoteCodes.length ? Math.max(1, Math.floor(total * GENERAL_QUOTA_SPLIT.RL_EACH)) : 0;
  const pq = Math.floor(total * GENERAL_QUOTA_SPLIT.PQ);
  const rs = Math.floor(total * GENERAL_QUOTA_SPLIT.RS);
  const sizes = { SS: ss, HP: hp, LD: ld, TQ: tq, PT: pt, PQ: pq, RS: rs };
  for (const code of remoteCodes) sizes[`RL-${code}`] = rl;
  sizes.GN = general - pq - rs - rl * remoteCodes.length;
  return sizes;
}

// RAC seats and waiting-list length of a pool. Only the general and tatkal
// quotas of sleeper classes have RAC; premium tatkal has no waiting list.
export function queueLimits(classCode, quota, total) {
  const kind = bucketKind(quota);
  const racTotal = CLASSES[classCode].rac && (kind === 'GN' || kind === 'TQ') ? Math.max(2, Math.round(total * 0.08)) : 0;
  const wlLimits = {
    GN: Math.max(10, Math.round(total * 0.25)),
    // Longer lists relative to the share mean lower confirmation: RL > PQ > RS.
    RL: Math.max(5, Math.round(total * 0.4)),
    PQ: Math.max(5, Math.round(total * 0.6)),
    RS: Math.max(3, Math.round(total * 0.8)),
    TQ: Math.max(5, Math.round(total * 0.15)),
    PT: 0,
  };
  return { racTotal, wlLimit: wlLimits[kind] ?? 5 };
}

const remoteCache = new WeakMap();

function haltMinutes(stop) {
  if (!stop.arrival || !stop.departure) return 0;
  return (timeToMinutes(stop.departure) - timeToMinutes(stop.arrival) + 1440) % 1440;
}

export function remoteLocations(train) {
  if (remoteCache.has(train)) return remoteCache.get(train);
  const intermediate = train.stops.slice(1, -1);
  const count = intermediate.length >= 8 ? 2 : intermediate.length >= 3 ? 1 : 0;
  const codes = intermediate
    .map((stop) => ({ code: stop.code, seq: stop.seq, halt: haltMinutes(stop) }))
    .sort((a, b) => b.halt - a.halt || a.seq - b.seq)
    .slice(0, count)
    .map((s) => s.code);
  remoteCache.set(train, codes);
  return codes;
}

// The pool ("bucket") a journey from stop `fromIndex` to stop `toIndex` books from.
export function quotaBucket(train, fromIndex, toIndex, quota) {
  if (quota !== 'GN') return quota;
  const last = train.stops.length - 1;
  const remote = remoteLocations(train);
  const fromCode = train.stops[fromIndex].code;
  const toCode = train.stops[toIndex].code;

  if (fromIndex === 0) return toIndex === last || remote.includes(toCode) ? 'GN' : 'PQ';
  if (remote.includes(fromCode)) return `RL-${fromCode}`;
  return toIndex === last ? 'RS' : 'PQ';
}

// Every pool one train run has in one class.
export function poolCodesFor(train) {
  return ['GN', ...remoteLocations(train).map((code) => `RL-${code}`), 'PQ', 'RS', 'LD', 'SS', 'HP', 'TQ', 'PT'];
}

export const bucketKind = (bucket) => (bucket?.startsWith('RL-') ? 'RL' : bucket);
export const wlCode = (bucket) => WL_TYPES[bucketKind(bucket)]?.code ?? 'WL';

export function bucketLabel(bucket) {
  const kind = bucketKind(bucket);
  if (kind === 'RL') return `Remote location quota (${bucket.slice(3)})`;
  return { GN: 'General quota', PQ: 'Pooled quota', RS: 'Road-side quota' }[kind] ?? kind;
}

export const isGeneralCarveOut = (bucket) => ['RL', 'PQ', 'RS'].includes(bucketKind(bucket));
