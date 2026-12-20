import fs from 'node:fs';
import path from 'node:path';
import { projectRoot } from '../../backend/src/config.js';
import { publish } from '../../05-redis-and-service-sync/src/bus.js';
import { EVENTS } from '../../05-redis-and-service-sync/src/events.js';
import { redis, rkey, useRedis } from '../../05-redis-and-service-sync/src/redis.js';

// Model registry: where the current model lives and how services learn about a new one.
//
//   file   02-forecasting-model/model/wl-confirmation-model.json  (shipped with the code)
//   redis  irctc:forecast:model                                   (the live model, microservices)
//
// Publishing a model writes both and announces forecast.model-updated; every
// service that serves predictions reloads it without a restart.

// FORECAST_MODEL_DIR moves the registry's files (a docker volume, a test folder).
export const MODEL_DIR = process.env.FORECAST_MODEL_DIR || path.join(projectRoot, '02-forecasting-model', 'model');
export const MODEL_FILE = path.join(MODEL_DIR, 'wl-confirmation-model.json');
export const EVALUATION_FILE = path.join(MODEL_DIR, 'evaluation.json');

export function readModelFile() {
  try {
    return JSON.parse(fs.readFileSync(MODEL_FILE, 'utf8'));
  } catch {
    return null;
  }
}

export async function publishModel(model, evaluation) {
  fs.mkdirSync(MODEL_DIR, { recursive: true });
  fs.writeFileSync(MODEL_FILE, `${JSON.stringify(model, null, 2)}\n`);
  if (evaluation) fs.writeFileSync(EVALUATION_FILE, `${JSON.stringify(evaluation, null, 2)}\n`);
  if (useRedis()) await (await redis()).set(rkey('forecast', 'model'), JSON.stringify(model));
  await publish(EVENTS.MODEL_UPDATED, { version: model.version });
}

export async function latestModel() {
  if (useRedis()) {
    const stored = await (await redis()).get(rkey('forecast', 'model'));
    if (stored) return JSON.parse(stored);
  }
  return readModelFile();
}
