import { subscribe } from '../../05-redis-and-service-sync/src/bus.js';
import { EVENTS } from '../../05-redis-and-service-sync/src/events.js';
import { FEATURE_NAMES, featureVector } from './features.js';
import { linear, sigmoid } from './logisticRegression.js';
import { latestModel, readModelFile } from './registry.js';

// Serving: turns "GNWL 14 on 3A, 12 days out" into "72% · High chance".
// Called by the reservation engine for every waitlisted availability it shows,
// so it is a plain synchronous function over an in-memory model.

let model = readModelFile();

const LABELS = { HIGH: 'High chance of confirmation', MEDIUM: 'Probable', LOW: 'Less chance of confirmation' };

export function useModel(next) {
  if (next?.weights?.length === FEATURE_NAMES.length) model = next;
}

export const currentModel = () => model;

// Without a trained model: the old three-band rule on position ÷ pool size.
function fallback(input) {
  const ratio = input.position / Math.max(input.poolSize, 1);
  const probability = ratio <= 0.04 ? 0.8 : ratio <= 0.12 ? 0.5 : 0.2;
  return probability;
}

export function predictWaitlist(input) {
  const probability = model ? sigmoid(linear(model, featureVector(input))) : fallback(input);
  const { high, medium } = model?.thresholds ?? { high: 0.65, medium: 0.35 };
  const level = probability >= high ? 'HIGH' : probability >= medium ? 'MEDIUM' : 'LOW';
  return {
    probability: Math.round(probability * 1000) / 1000,
    percent: Math.round(probability * 100),
    level,
    label: LABELS[level],
    model: model?.version ?? 'rule-of-thumb',
  };
}

// Which inputs pushed this prediction up or down (weight × standardised value).
export function explainWaitlist(input) {
  if (!model) return [];
  const x = featureVector(input);
  return FEATURE_NAMES.map((feature, j) => ({ feature, contribution: model.weights[j] * ((x[j] - model.mean[j]) / model.std[j]) }))
    .filter((f) => Math.abs(f.contribution) > 0.05)
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
    .slice(0, 6)
    .map((f) => ({ feature: f.feature, effect: f.contribution > 0 ? 'raises' : 'lowers', contribution: Math.round(f.contribution * 100) / 100 }));
}

// On start: the registry's model may be newer than the one shipped with the code.
export async function loadLatestModel() {
  useModel(await latestModel());
}

// Hot reload when a new model is published (forecast.model-updated).
export function registerPredictorSubscriptions() {
  subscribe(EVENTS.MODEL_UPDATED, async ({ version }) => {
    useModel(await latestModel());
    console.log(`[forecast] now serving model ${model?.version} (announced ${version})`);
  });
}
