// The model's inputs, defined once and used by both training and serving, so
// the numbers the model was trained on and the numbers it is asked about are
// computed by the same code (no training/serving skew).
//
// Raw input (what the reservation engine knows when it shows "GNWL 14"):
//   wlType      GN | RL | PQ | RS | TQ | LD | SS | HP   which waiting list
//   position    1, 2, ...                                place in that list
//   poolSize    berths in that quota's pool
//   racTotal    RAC seats ahead of the waiting list (0 for most quotas)
//   daysAhead   days until the train leaves (≈ time for cancellations to happen)
//   classCode   1A EC 2A 3A 3E CC SL 2S
//   weekend     1 if the train runs on a Friday or Sunday (busier, fewer cancellations)

export const WL_KINDS = ['GN', 'RL', 'PQ', 'RS', 'TQ', 'OTHER'];
export const CLASS_CODES = ['1A', 'EC', '2A', '3A', '3E', 'CC', 'SL', '2S'];

const BASE_WL = 'GN';
const BASE_CLASS = 'SL';

export const FEATURE_NAMES = [
  'log_position',
  'wl_ratio',
  'queue_ratio',
  'log_pool_size',
  'days_ahead',
  'sqrt_days_ahead',
  'ratio_x_little_time',
  'weekend',
  ...WL_KINDS.filter((k) => k !== BASE_WL).map((k) => `wl_${k}`),
  ...CLASS_CODES.filter((c) => c !== BASE_CLASS).map((c) => `class_${c}`),
];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function wlKind(wlType) {
  const kind = String(wlType ?? 'GN').toUpperCase().replace(/WL$/, '').replace(/^RL-.*/, 'RL');
  return WL_KINDS.includes(kind) ? kind : 'OTHER';
}

export function normaliseInput(raw) {
  return {
    wlType: wlKind(raw.wlType),
    position: Math.max(1, Math.round(Number(raw.position) || 1)),
    poolSize: Math.max(1, Math.round(Number(raw.poolSize) || 1)),
    racTotal: Math.max(0, Math.round(Number(raw.racTotal) || 0)),
    daysAhead: clamp(Number(raw.daysAhead) || 0, 0, 120),
    classCode: CLASS_CODES.includes(raw.classCode) ? raw.classCode : BASE_CLASS,
    weekend: raw.weekend ? 1 : 0,
  };
}

export function featureVector(raw) {
  const x = normaliseInput(raw);
  const wlRatio = clamp(x.position / x.poolSize, 0, 3);
  const queueRatio = clamp((x.racTotal + x.position) / x.poolSize, 0, 3);
  const days = clamp(x.daysAhead / 60, 0, 1.2);
  return [
    Math.log1p(x.position),
    wlRatio,
    queueRatio,
    Math.log1p(x.poolSize),
    days,
    Math.sqrt(days),
    wlRatio * (1 - Math.min(days, 1)),
    x.weekend,
    ...WL_KINDS.filter((k) => k !== BASE_WL).map((k) => (x.wlType === k ? 1 : 0)),
    ...CLASS_CODES.filter((c) => c !== BASE_CLASS).map((c) => (x.classCode === c ? 1 : 0)),
  ];
}
