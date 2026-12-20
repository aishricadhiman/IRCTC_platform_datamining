import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The microservice decomposition, in one table.
//
//   owns        collections this service alone writes (its own database file)
//   replicates  read-only copies of other services' collections, kept current through Redis
//   routes      public URL prefixes the gateway sends to it
//
// This file must stay free of project imports: each service's env.js loads it
// before config.js is evaluated, to set SERVICE_NAME, PORT, DB_FILE, ...

export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export const SERVICES = {
  'user-service': {
    slot: 1,
    summary: 'Accounts, login, captcha, profiles, saved passengers; staff user management',
    owns: ['users', 'masterPassengers'],
    replicates: ['bookings', 'payments', 'charts'],
    routes: ['/api/auth', '/api/users', '/api/admin/users'],
  },
  'reservation-service': {
    slot: 2,
    summary: 'Stations, train search, availability, quotas and seat allotment (RAC/WL), bookings, cancellation, PNR, charts',
    owns: ['bookings', 'inventory', 'inventoryOverrides', 'trainOverrides', 'charts', 'generatedTrains', 'generatedPairs'],
    replicates: ['users', 'payments'],
    routes: ['/api/meta', '/api/stations', '/api/trains', '/api/bookings', '/api/pnr', '/api/admin/bookings', '/api/admin/trains'],
  },
  'payment-service': {
    slot: 3,
    summary: 'Payment gateway: initiate, complete, webhooks; refunds owed and settled',
    owns: ['payments'],
    replicates: ['users', 'bookings', 'charts'],
    routes: ['/api/payments', '/api/admin/payments'],
  },
  'forecast-service': {
    slot: 4,
    summary: 'Waitlist confirmation model: predictions, model card, real outcomes, retraining',
    owns: ['forecastObservations'],
    replicates: ['users'],
    routes: ['/api/forecast'],
  },
  'console-service': {
    slot: 5,
    summary: 'Staff dashboard, reports, announcements, audit log',
    owns: ['announcements', 'auditLog'],
    replicates: ['users', 'bookings', 'payments', 'inventory', 'inventoryOverrides', 'trainOverrides', 'charts', 'generatedTrains', 'generatedPairs'],
    routes: ['/api/announcements', '/api/live', '/api/admin/live', '/api/admin/overview', '/api/admin/reports', '/api/admin/announcements', '/api/admin/audit'],
  },
};

export const SERVICE_NAMES = Object.keys(SERVICES);

const envName = (name) => `${name.replace(/-/g, '_').toUpperCase()}_URL`; // e.g. RESERVATION_SERVICE_URL

export const portOf = (name) => Number(process.env.MICRO_PORT_BASE || 5100) + SERVICES[name].slot;
export const gatewayPort = () => Number(process.env.GATEWAY_PORT || process.env.PORT || 5050);

// In docker-compose every service has its own host name; locally they share 127.0.0.1.
export const serviceUrl = (name) => process.env[envName(name)] || `http://127.0.0.1:${portOf(name)}`;

// One data file per service (MICRO_DATA_DIR moves them, e.g. for tests).
export const serviceDataFile = (name) =>
  path.join(process.env.MICRO_DATA_DIR || path.join(projectRoot, '06-er-diagram-and-database', 'data', 'services'), `${name}.json`);

// Sets the environment of one service before any project module reads it.
export function applyServiceEnv(name) {
  const spec = SERVICES[name];
  if (!spec) throw new Error(`Unknown service ${name}`);
  process.env.SERVICE_NAME = name;
  process.env.SYNC_DRIVER ||= 'redis';
  process.env.PORT = String(portOf(name));
  process.env.DB_FILE = serviceDataFile(name); // never a shared file, even if DB_FILE is set in the shell
  process.env.DB_PERSIST = spec.owns.join(',');
  process.env.SEED_DEMO_DATA = '0'; // the launcher seeds once for all services (seed.js)
  if (name === 'payment-service') process.env.RESERVATION_URL ||= serviceUrl('reservation-service');
}
