import crypto from 'node:crypto';
import { db } from '../../06-er-diagram-and-database/src/db.js';
import { subscribe } from '../../05-redis-and-service-sync/src/bus.js';
import { EVENTS } from '../../05-redis-and-service-sync/src/events.js';

// Real outcomes, the feedback loop of the model. Every chart preparation tells
// us what finally happened to each ticket that was waitlisted when booked
// (chart.prepared event). They are stored in the forecastObservations
// collection and used, weighted above simulated data, the next time the model
// is retrained (POST /api/forecast/retrain or npm run forecast:train).

export function recordChartOutcomes({ trainNumber, date, outcomes = [] }) {
  if (!outcomes.length) return;
  const recordedAt = new Date().toISOString();
  for (const outcome of outcomes) {
    db.data.forecastObservations.push({ id: crypto.randomUUID(), trainNumber, date, recordedAt, ...outcome });
  }
  db.save();
}

export function observationSummary() {
  const rows = db.data.forecastObservations;
  const byType = {};
  for (const o of rows) {
    const g = (byType[o.wlType] ??= { count: 0, confirmed: 0 });
    g.count += 1;
    g.confirmed += o.confirmed ? 1 : 0;
  }
  return {
    total: rows.length,
    confirmed: rows.filter((o) => o.confirmed).length,
    byWaitlistType: Object.fromEntries(Object.entries(byType).map(([k, g]) => [k, { ...g, confirmedRate: Math.round((g.confirmed / g.count) * 1000) / 1000 }])),
    latest: rows.slice(-10).reverse(),
  };
}

export function registerObservationSubscriptions() {
  subscribe(EVENTS.CHART_PREPARED, recordChartOutcomes);
}
