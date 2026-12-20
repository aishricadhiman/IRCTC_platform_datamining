import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { config, projectRoot } from '../../backend/src/config.js';
import { nowIst } from '../../backend/src/shared/lib/dates.js';
import { createBaseApp, finishApp, mountRoutes } from '../../backend/src/shared/http/baseApp.js';
import { db } from '../../06-er-diagram-and-database/src/db.js';
import { DEMO_USER, STAFF_USERS, seedDemoData } from '../../06-er-diagram-and-database/src/seed/seedService.js';
import { expireStaleBookings } from '../../04-reservation-quota-seat-allotment/src/bookingService.js';
import { closeLiveStreams, registerLiveSubscriptions } from '../../05-redis-and-service-sync/src/live.js';
import { ROUTES, registerAllSubscriptions } from './routes.js';

// The monolith: every module in one Node process, one port, one data file.
// Modules still talk through the same seams the microservices use (events,
// the reservation client, locks), with in-memory drivers behind them.

export function createApp() {
  const app = createBaseApp();
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', architecture: 'monolith', time: nowIst() }));
  mountRoutes(app, ROUTES);

  // After `npm run build`, the same process serves the website too.
  const dist = path.join(projectRoot, '01-frontend-and-ui', 'dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  return finishApp(app);
}

const isEntryPoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntryPoint) {
  registerAllSubscriptions();
  const seeded = seedDemoData();
  // After seeding, so the demo data is history rather than live activity.
  registerLiveSubscriptions();
  expireStaleBookings();
  setInterval(expireStaleBookings, 60_000).unref();

  const server = createApp().listen(config.port, () => {
    console.log(`IRCTC API (monolith) running at http://localhost:${config.port}/api`);
    console.log(`Data file: ${config.dbFile}${seeded ? ' (seeded with demo data)' : ''}`);
    console.log(`Demo login: ${DEMO_USER.username} / ${DEMO_USER.password}`);
    console.log(`Staff login: ${STAFF_USERS.map((s) => `${s.username} / ${s.password} (${s.role})`).join(', ')}`);
  });

  const shutdown = () => {
    db.saveNow();
    closeLiveStreams();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
