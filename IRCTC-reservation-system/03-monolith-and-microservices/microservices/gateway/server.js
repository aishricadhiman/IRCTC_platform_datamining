import './env.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream';
import cors from 'cors';
import express from 'express';
import { config } from '../../../backend/src/config.js';
import { cached } from '../../../05-redis-and-service-sync/src/cache.js';
import { rateLimit } from '../../../05-redis-and-service-sync/src/rateLimit.js';
import { SERVICES, gatewayPort, projectRoot, serviceUrl } from '../services.js';

// API gateway — the only address the browser knows (port 5050, same as the monolith).
//
//   * routes /api/<prefix> to the service that owns it (longest prefix wins)
//   * never exposes /internal (service-to-service) endpoints
//   * rate-limits logins, counted in Redis so the limit holds across gateway instances
//   * caches read-mostly reference data (meta, stations) in Redis
//   * /api/health reports every service, 503 until all are ready
//   * serves the built website, like the monolith
//
// The frontend cannot tell the gateway from the monolith: same URLs, same answers.

const table = Object.entries(SERVICES)
  .flatMap(([name, spec]) => spec.routes.map((prefix) => ({ prefix, name })))
  .sort((a, b) => b.prefix.length - a.prefix.length);

const serviceFor = (pathname) => table.find((r) => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`))?.name;

const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((o) => o.trim()) }));

app.use('/api', (req, res, next) => {
  req.id = req.get('X-Request-Id') || crypto.randomUUID();
  res.set('X-Request-Id', req.id);
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    if (process.env.LOG_REQUESTS === 'false') return;
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    console.log(`${req.method} ${req.originalUrl} → ${res.get('X-Served-By') ?? 'gateway'} ${res.statusCode} (${ms.toFixed(1)} ms)`);
  });
  next();
});

app.get('/api/health', async (_req, res) => {
  const checks = await Promise.all(
    Object.keys(SERVICES).map(async (name) => {
      try {
        const r = await fetch(`${serviceUrl(name)}/health`, { signal: AbortSignal.timeout(1500) });
        const body = await r.json();
        return [name, { status: r.ok ? 'ok' : 'starting', waitingFor: body.waitingFor ?? [] }];
      } catch {
        return [name, { status: 'down' }];
      }
    }),
  );
  const services = Object.fromEntries(checks);
  const ok = checks.every(([, s]) => s.status === 'ok');
  res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'degraded', architecture: 'microservices', services });
});

app.post(
  ['/api/auth/login', '/api/auth/register'],
  rateLimit({ name: 'auth', limit: Number(process.env.LOGIN_RATE_LIMIT || 30), windowSeconds: 60 }),
);

// Cache-aside for reference data: same answer for everyone, changes rarely.
app.get(/^\/api\/(meta|stations)(\/.*)?$/, async (req, res, next) => {
  try {
    const { value, hit } = await cached(`gateway:${req.originalUrl}`, 300, async () => {
      const upstream = await fetch(`${serviceUrl(serviceFor(req.path))}${req.originalUrl}`);
      if (!upstream.ok) throw new Error(`upstream ${upstream.status}`);
      return upstream.json();
    });
    res.set({ 'X-Cache': hit ? 'HIT' : 'MISS', 'X-Served-By': hit ? 'gateway-cache' : serviceFor(req.path) }).json(value);
  } catch {
    next(); // not cacheable (e.g. 404) — let the service answer directly
  }
});

// Reverse proxy: stream the request to the owning service and its answer back.
app.use('/api', (req, res) => {
  const name = serviceFor(req.originalUrl.split('?')[0]);
  if (!name) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: `No API route for ${req.method} ${req.originalUrl}` } });
  }
  const target = new URL(req.originalUrl, serviceUrl(name));
  const headers = { ...req.headers, host: target.host, 'x-request-id': req.id, 'x-forwarded-for': req.ip };
  delete headers['x-internal-token']; // only services may send it
  const upstream = http.request(target, { method: req.method, headers }, (reply) => {
    res.writeHead(reply.statusCode, { ...reply.headers, 'x-served-by': name });
    // pipeline, not pipe: when the browser goes away it also closes the upstream
    // response, so a live stream (/api/live) doesn't stay open in the service.
    pipeline(reply, res, () => {});
  });
  upstream.on('error', () => {
    if (!res.headersSent) res.status(502).json({ error: { code: 'SERVICE_UNAVAILABLE', message: `The ${name} is not responding. Please try again.` } });
  });
  req.pipe(upstream);
  return undefined;
});

const dist = path.join(projectRoot, '01-frontend-and-ui', 'dist');
if (fs.existsSync(path.join(dist, 'index.html'))) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(gatewayPort(), () => {
  console.log(`[gateway] http://localhost:${gatewayPort()}/api → ${Object.keys(SERVICES).map((n) => `${n} ${serviceUrl(n)}`).join(', ')}`);
});
