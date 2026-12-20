import cors from 'cors';
import express from 'express';
import { config } from '../../config.js';
import { errorHandler, notFoundHandler, requestLogger } from '../middleware/errors.js';

// The Express setup every process shares: the monolith, each microservice and the gateway.

export function createBaseApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((o) => o.trim()) }));
  // Keep the raw bytes as well: payment webhooks are signed over the exact body received.
  app.use(express.json({ limit: '200kb', verify: (req, _res, buf) => { req.rawBody = buf.toString('utf8'); } }));
  app.use(requestLogger);
  return app;
}

// Mounts [path, router] pairs, then the JSON 404 and error handlers.
export function mountRoutes(app, routes) {
  for (const [path, router] of routes) app.use(path, router);
}

export function finishApp(app) {
  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}
