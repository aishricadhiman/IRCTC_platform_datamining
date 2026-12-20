import { createClient } from 'redis';

// The one place that knows how to reach Redis.
//
// SYNC_DRIVER picks how services share state:
//   memory — everything stays inside one Node process (the monolith, tests)
//   redis  — state and events go through Redis (the microservices)
// When SYNC_DRIVER is not set, a REDIS_URL switches Redis on.

export const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
export const PREFIX = process.env.REDIS_PREFIX || 'irctc:';

export const useRedis = () => (process.env.SYNC_DRIVER || (process.env.REDIS_URL ? 'redis' : 'memory')) === 'redis';

// Every key this project writes starts with the prefix, so it can share a Redis
// server with other apps and be wiped with one pattern (irctc:*).
export const rkey = (...parts) => PREFIX + parts.join(':');

let mainClient = null;
const dedicated = [];

// While Redis is unreachable, commands fail at once (disableOfflineQueue) instead of
// queueing, so a request gets a quick 503 rather than hanging; the client keeps
// reconnecting in the background (up to every 2 s) and recovers by itself.
function connect(label) {
  const client = createClient({
    url: REDIS_URL,
    disableOfflineQueue: true,
    socket: { connectTimeout: 3000, reconnectStrategy: (retries) => Math.min(100 * 2 ** retries, 2000) },
  });
  let lastLogged = 0;
  client.on('error', (err) => {
    if (Date.now() - lastLogged > 5000) console.error(`[redis:${label}] ${err.message || err.name}`);
    lastLogged = Date.now();
  });
  // The first connection gets 3 s; after that the caller gets an error and the next call retries.
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      client.destroy?.();
      reject(err);
    };
    const timer = setTimeout(() => fail(Object.assign(new Error(`Redis at ${REDIS_URL} is not reachable`), { name: 'ClientOfflineError' })), 3000);
    client.connect().then(
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(client);
      },
      (err) => {
        clearTimeout(timer);
        fail(err);
      },
    );
  });
}

// Shared connection for ordinary commands (GET, SET, HSET, XADD, EVAL, ...).
// A failed first connection is forgotten, so a later call tries again; for 2 s
// after a failure calls fail at once instead of each waiting for a timeout.
let unreachableUntil = 0;
export function redis() {
  if (!mainClient && Date.now() < unreachableUntil) {
    return Promise.reject(Object.assign(new Error(`Redis at ${REDIS_URL} is not reachable`), { name: 'ClientOfflineError' }));
  }
  mainClient ??= connect('main').catch((err) => {
    mainClient = null;
    unreachableUntil = Date.now() + 2000;
    throw err;
  });
  return mainClient;
}

// True for "Redis is not reachable right now" (as opposed to a bad command).
const DOWN = new Set(['ClientOfflineError', 'ClientClosedError', 'ConnectionTimeoutError', 'SocketClosedUnexpectedlyError', 'ReconnectStrategyError']);
export const isRedisUnavailable = (err) => DOWN.has(err?.constructor?.name) || DOWN.has(err?.name) || err?.code === 'ECONNREFUSED';

// SUBSCRIBE and blocking XREADGROUP hold their connection, so they get their own.
export async function dedicatedConnection(label) {
  const client = await connect(label);
  dedicated.push(client);
  return client;
}

export async function closeRedis() {
  const clients = [...dedicated];
  if (mainClient) clients.push(await mainClient);
  await Promise.allSettled(clients.map((c) => c.close?.() ?? c.quit()));
  mainClient = null;
  dedicated.length = 0;
}
