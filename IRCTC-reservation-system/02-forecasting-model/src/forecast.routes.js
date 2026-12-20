import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../06-er-diagram-and-database/src/db.js';
import { parse } from '../../backend/src/shared/lib/validate.js';
import { requireAdmin, requireAuth, requireStaff } from '../../backend/src/shared/middleware/auth.js';
import { recordAudit } from '../../backend/src/staff-console/auditService.js';
import { WL_KINDS, CLASS_CODES } from './features.js';
import { observationSummary } from './observations.js';
import { currentModel, explainWaitlist, predictWaitlist } from './predictor.js';
import { publishModel } from './registry.js';
import { trainModel } from './trainer.js';

// /api/forecast — the forecasting service's API.

const router = Router();

const predictSchema = z.object({
  wlType: z.string().trim().toUpperCase().transform((v) => v.replace(/WL$/, '')).refine((v) => [...WL_KINDS, 'LD', 'SS', 'HP'].includes(v) || v.startsWith('RL'), 'Unknown waiting list type'),
  position: z.coerce.number().int().min(1),
  poolSize: z.coerce.number().int().min(1),
  racTotal: z.coerce.number().int().min(0).default(0),
  daysAhead: z.coerce.number().min(0).max(120),
  classCode: z.enum(CLASS_CODES),
  weekend: z.coerce.boolean().default(false),
});

// The model card: what it predicts, how it was trained and how well it does.
router.get('/model', (_req, res) => {
  const model = currentModel();
  if (!model) return res.json({ model: null, note: 'No trained model; predictions use the rule of thumb. Run npm run forecast:train.' });
  const { weights, mean, std, ...card } = model;
  return res.json({
    model: {
      ...card,
      coefficients: card.featureNames.map((feature, i) => ({ feature, weight: Math.round(weights[i] * 1000) / 1000 })),
    },
  });
});

// Ask directly: "what is the chance for PQWL 5 in SL, 20 days out?"
router.post('/waitlist', (req, res) => {
  const input = parse(predictSchema, req.body ?? {});
  res.json({ input, prediction: predictWaitlist(input), factors: explainWaitlist(input) });
});

router.get('/observations', requireAuth, requireStaff, (_req, res) => {
  res.json(observationSummary());
});

// Retrain on fresh simulated data plus every real outcome recorded so far, then
// publish the new model to the registry (services reload it immediately).
router.post('/retrain', requireAuth, requireAdmin, async (req, res) => {
  const samples = Math.min(80000, Math.max(5000, Number(req.body?.samples) || 30000));
  const { model, evaluation } = trainModel({ samples, observations: db.data.forecastObservations });
  await publishModel(model, evaluation);
  recordAudit(req.user, 'MODEL_RETRAINED', `model:${model.version}`, `Retrained waitlist model on ${model.training.trainRows} rows (${model.training.realObservations} real)`, model.metrics.test);
  res.status(201).json({ version: model.version, training: { ...model.training, lossByEpoch: undefined }, test: evaluation.test, baseline: evaluation.baselineOnTest, realOutcomes: evaluation.realOutcomes });
});

export default router;
