import path from 'node:path';
import { fileURLToPath } from 'node:url';

// backend/src/config.js → the project root is two folders up.
export const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const flag = (value) => ['1', 'true', 'yes'].includes(String(value).toLowerCase());

export const config = {
  port: Number(process.env.PORT) || 5050,
  jwtSecret: process.env.JWT_SECRET || 'junction-dev-secret-change-me',
  tokenTtl: process.env.TOKEN_TTL || '2h',
  dbFile: process.env.DB_FILE || path.join(projectRoot, '06-er-diagram-and-database', 'data', 'db.json'),
  corsOrigin: process.env.CORS_ORIGIN || '*',
  // Returns the captcha answer in the API response. Only for automated tests/demos.
  captchaDebug: flag(process.env.CAPTCHA_DEBUG),
  bookingHoldMinutes: Number(process.env.BOOKING_HOLD_MINUTES) || 15,
  seedDemoData: process.env.SEED_DEMO_DATA === undefined ? true : flag(process.env.SEED_DEMO_DATA),
  // Which process this is: 'monolith', or one of the services in
  // 03-monolith-and-microservices/microservices/services.js.
  serviceName: process.env.SERVICE_NAME || 'monolith',
  // Shared secret on service-to-service calls (/internal/*), never exposed by the gateway.
  internalToken: process.env.INTERNAL_TOKEN || 'junction-internal-dev-token',
};
