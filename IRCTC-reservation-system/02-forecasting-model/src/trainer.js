import { createRng, shuffle } from '../../backend/src/shared/lib/random.js';
import { FEATURE_NAMES, featureVector, wlKind } from './features.js';
import { predictProba, trainLogistic } from './logisticRegression.js';
import { evaluate } from './metrics.js';
import { generateDataset } from './simulator.js';

// The training pipeline: data → split → fit → evaluate → model card.

export const THRESHOLDS = { high: 0.65, medium: 0.35 };
const REAL_WEIGHT = 3; // a real outcome counts three times a simulated one

// The rule this model replaces (position ÷ pool size, three fixed bands).
function baselineProbability(row) {
  const ratio = row.position / Math.max(row.poolSize, 1);
  if (ratio <= 0.04) return 0.8;
  if (ratio <= 0.12) return 0.5;
  return 0.2;
}

// Chart outcomes recorded by the system → training rows.
export function observationRows(observations) {
  return observations.map((o) => ({
    classCode: o.classCode,
    wlType: wlKind(o.wlType),
    poolSize: o.poolSize,
    racTotal: o.racTotal ?? 0,
    daysAhead: o.daysAheadAtBooking,
    position: o.positionAtBooking,
    weekend: o.weekend ?? 0,
    confirmed: o.confirmed ? 1 : 0,
    source: 'real',
  }));
}

function split(rows, seed, fractions) {
  const shuffled = shuffle(createRng(`split:${seed}`), rows);
  const out = [];
  let start = 0;
  for (const f of fractions) {
    const end = start + Math.round(shuffled.length * f);
    out.push(shuffled.slice(start, end));
    start = end;
  }
  out[out.length - 1].push(...shuffled.slice(start));
  return out;
}

function groupRates(rows, key) {
  const groups = {};
  for (const r of rows) {
    const g = (groups[r[key]] ??= { count: 0, confirmed: 0 });
    g.count += 1;
    g.confirmed += r.confirmed;
  }
  return Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, { count: g.count, confirmedRate: Math.round((g.confirmed / g.count) * 1000) / 1000 }]));
}

export function trainModel({ samples = 40000, seed = 'irctc-wl-v1', observations = [], epochs = 40 } = {}) {
  const simulated = generateDataset(samples, seed);
  const [simTrain, simValid, simTest] = split(simulated, seed, [0.7, 0.15, 0.15]);
  const real = observationRows(observations);
  const [realTrain, realTest] = real.length >= 20 ? split(real, seed, [0.7, 0.3]) : [real, []];

  const trainRows = [...simTrain, ...realTrain];
  const X = trainRows.map(featureVector);
  const y = trainRows.map((r) => r.confirmed);
  const weights = trainRows.map((r) => (r.source === 'real' ? REAL_WEIGHT : 1));
  const fit = trainLogistic(X, y, { epochs, sampleWeight: weights, seed });

  const model = { weights: fit.weights, bias: fit.bias, mean: fit.mean, std: fit.std };
  const scoreRows = (rows) => rows.map((r) => predictProba(model, featureVector(r)));
  const yOf = (rows) => rows.map((r) => r.confirmed);

  const trainedAt = new Date().toISOString();
  const version = `wl-${trainedAt.slice(0, 10).replace(/-/g, '')}-${trainedAt.slice(11, 19).replace(/:/g, '')}`;
  const testMetrics = evaluate(yOf(simTest), scoreRows(simTest));
  const baselineMetrics = evaluate(yOf(simTest), simTest.map(baselineProbability));

  const card = {
    name: 'Waitlist confirmation model',
    version,
    trainedAt,
    algorithm: 'Logistic regression (Adam, L2 = 0.001), standardised inputs',
    target: 'Probability that a ticket waitlisted at booking holds a confirmed berth (CNF) after chart preparation',
    featureNames: FEATURE_NAMES,
    ...model,
    thresholds: THRESHOLDS,
    training: {
      simulatedSamples: simulated.length,
      realObservations: real.length,
      trainRows: trainRows.length,
      epochs,
      seed,
      lossByEpoch: fit.history.map((l) => Math.round(l * 10000) / 10000),
    },
    metrics: { test: { auc: testMetrics.auc, logLoss: testMetrics.logLoss, brier: testMetrics.brier, accuracy: testMetrics.atHalf.accuracy } },
  };

  const coefficients = FEATURE_NAMES.map((name, i) => ({ feature: name, weight: Math.round(fit.weights[i] * 1000) / 1000 })).sort(
    (a, b) => Math.abs(b.weight) - Math.abs(a.weight),
  );

  const evaluation = {
    version,
    trainedAt,
    datasets: { train: trainRows.length, validation: simValid.length, test: simTest.length, realTest: realTest.length },
    validation: evaluate(yOf(simValid), scoreRows(simValid)),
    test: testMetrics,
    baselineOnTest: { rule: 'position ÷ pool size ≤ 4% → 80%, ≤ 12% → 50%, else 20%', ...baselineMetrics },
    realOutcomes: realTest.length ? evaluate(yOf(realTest), scoreRows(realTest)) : null,
    confirmationRateByWaitlist: groupRates(simulated, 'wlType'),
    confirmationRateByClass: groupRates(simulated, 'classCode'),
    coefficients,
  };

  return { model: card, evaluation, sample: simulated.slice(0, 1000) };
}
