import { Router } from 'express';
import {
  ADVANCE_RESERVATION_DAYS,
  BERTH_PREFERENCES_BY_LAYOUT,
  BERTH_TYPES,
  CHART_PREPARATION_HOURS,
  CLASSES,
  CLASS_ORDER,
  FOOD_CHOICES,
  MAX_INFANTS,
  PAYMENT_METHODS,
  QUOTAS,
  TRAIN_TYPES,
} from '../../../backend/src/shared/data/meta.js';
import { nowIst } from '../../../backend/src/shared/lib/dates.js';

const router = Router();

router.get('/', (_req, res) => {
  res.json({
    serverTime: nowIst(),
    classes: CLASS_ORDER.map((code) => {
      const { label, ac, sleeper, layout } = CLASSES[code];
      return { code, label, ac, sleeper, berthPreferences: BERTH_PREFERENCES_BY_LAYOUT[layout] };
    }),
    quotas: Object.values(QUOTAS),
    berthTypes: BERTH_TYPES,
    foodChoices: Object.entries(FOOD_CHOICES).map(([code, label]) => ({ code, label })),
    paymentMethods: Object.entries(PAYMENT_METHODS).map(([code, label]) => ({ code, label })),
    trainTypes: Object.entries(TRAIN_TYPES).map(([code, t]) => ({ code, label: t.label, catering: t.catering })),
    rules: {
      advanceReservationDays: ADVANCE_RESERVATION_DAYS,
      chartPreparationHours: CHART_PREPARATION_HOURS,
      maxInfants: MAX_INFANTS,
    },
  });
});

export default router;
