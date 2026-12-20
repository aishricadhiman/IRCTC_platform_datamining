import assert from 'node:assert/strict';
import test from 'node:test';
import { FEATURE_NAMES, featureVector } from '../src/features.js';
import { auc, brier, calibration } from '../src/metrics.js';
import { predictWaitlist } from '../src/predictor.js';
import { generateDataset } from '../src/simulator.js';
import { trainModel } from '../src/trainer.js';

const base = { wlType: 'GN', position: 10, poolSize: 210, racTotal: 17, daysAhead: 20, classCode: '3A', weekend: 0 };

test('feature vector matches the feature names', () => {
  assert.equal(featureVector(base).length, FEATURE_NAMES.length);
});

test('metrics on known inputs', () => {
  assert.equal(auc([0, 0, 1, 1], [0.1, 0.2, 0.8, 0.9]), 1);
  assert.equal(auc([1, 1, 0, 0], [0.1, 0.2, 0.8, 0.9]), 0);
  assert.equal(brier([1, 0], [1, 0]), 0);
  assert.equal(calibration([1, 0, 1], [0.9, 0.1, 0.95]).length, 2);
});

test('the simulator is deterministic for a seed', () => {
  assert.deepEqual(generateDataset(50, 's'), generateDataset(50, 's'));
});

test('a trained model beats the old rule and is calibrated', () => {
  const { evaluation } = trainModel({ samples: 12000, seed: 'unit-test', epochs: 25 });
  assert.ok(evaluation.test.auc > 0.85, `AUC ${evaluation.test.auc}`);
  assert.ok(evaluation.test.auc > evaluation.baselineOnTest.auc);
  assert.ok(evaluation.test.brier < evaluation.baselineOnTest.brier);
  for (const band of evaluation.test.calibration.filter((b) => b.count > 200)) {
    assert.ok(Math.abs(band.predicted - band.observed) < 0.12, `${band.band}: ${band.predicted} vs ${band.observed}`);
  }
});

test('predictions move the right way', () => {
  const p = (change) => predictWaitlist({ ...base, ...change }).probability;
  assert.ok(p({ position: 5 }) > p({ position: 60 }), 'further back in the queue → lower');
  assert.ok(p({ daysAhead: 30 }) > p({ daysAhead: 1 }), 'more time for cancellations → higher');
  assert.ok(p({ wlType: 'GN' }) > p({ wlType: 'RS' }), 'GNWL beats RSWL');
  assert.ok(p({ wlType: 'GN', poolSize: 210 }) > p({ wlType: 'TQ', poolSize: 86, racTotal: 7, daysAhead: 1 }), 'tatkal waitlist rarely clears');
  const out = predictWaitlist(base);
  assert.ok(['HIGH', 'MEDIUM', 'LOW'].includes(out.level) && out.percent >= 0 && out.percent <= 100);
});
