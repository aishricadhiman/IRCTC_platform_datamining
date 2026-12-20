// Train the waitlist confirmation model from the command line.
//
//   npm run forecast:train                      # 40 000 simulated tickets + recorded outcomes
//   npm run forecast:train -- --samples 80000 --seed my-seed
//
// Writes model/wl-confirmation-model.json, model/evaluation.json and
// data/training-sample.csv, and prints how the model compares with the old rule.
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../../06-er-diagram-and-database/src/db.js';
import { MODEL_DIR, publishModel } from './registry.js';
import { trainModel } from './trainer.js';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};

const samples = Number(arg('samples', 40000));
const seed = arg('seed', 'irctc-wl-v1');
const observations = db.data.forecastObservations ?? [];

const started = Date.now();
const { model, evaluation, sample } = trainModel({ samples, seed, observations });
await publishModel(model, evaluation);

const dataDir = path.join(MODEL_DIR, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });
const columns = ['classCode', 'wlType', 'poolSize', 'racTotal', 'daysAhead', 'position', 'weekend', 'confirmed'];
fs.writeFileSync(path.join(dataDir, 'training-sample.csv'), [columns.join(','), ...sample.map((r) => columns.map((c) => r[c]).join(','))].join('\n') + '\n');

const pct = (v) => `${(v * 100).toFixed(1)}%`;
console.log(`Trained ${model.version} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
console.log(`  rows: ${model.training.trainRows} (${model.training.simulatedSamples} simulated, ${model.training.realObservations} real outcomes)`);
console.log(`  test AUC ${evaluation.test.auc}  log loss ${evaluation.test.logLoss}  Brier ${evaluation.test.brier}  accuracy ${pct(evaluation.test.atHalf.accuracy)}`);
console.log(`  old rule AUC ${evaluation.baselineOnTest.auc}  log loss ${evaluation.baselineOnTest.logLoss}  Brier ${evaluation.baselineOnTest.brier}  accuracy ${pct(evaluation.baselineOnTest.atHalf.accuracy)}`);
console.log(`  confirmation rate by waiting list: ${Object.entries(evaluation.confirmationRateByWaitlist).map(([k, v]) => `${k} ${pct(v.confirmedRate)}`).join(', ')}`);
if (evaluation.realOutcomes) console.log(`  on real outcomes: AUC ${evaluation.realOutcomes.auc}, Brier ${evaluation.realOutcomes.brier} (${evaluation.realOutcomes.samples} tickets)`);
console.log(`Saved ${path.relative(process.cwd(), path.join(MODEL_DIR, 'wl-confirmation-model.json'))}`);
