import crypto from 'node:crypto';
import { HttpError } from '../../backend/src/shared/lib/errors.js';
import { redis, rkey, useRedis } from './redis.js';

// Mutual exclusion around work that must not run twice at the same time:
// completing one payment, allotting berths from one seat pool.
//
//   memory — a promise chain per lock name (enough inside one process)
//   redis  — SET key token NX PX ttl; released with a Lua script that deletes the
//            key only if it still holds our token, so a slow request can never
//            release a lock another request has since acquired.

const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;
const chains = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function withMemoryLock(name, fn) {
  const previous = chains.get(name) ?? Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => current);
  chains.set(name, tail);
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (chains.get(name) === tail) chains.delete(name);
  }
}

export async function withLock(name, fn, { ttlMs = 10000, waitMs = 5000 } = {}) {
  if (!useRedis()) return withMemoryLock(name, fn);

  const client = await redis();
  const key = rkey('lock', name);
  const token = crypto.randomUUID();
  const deadline = Date.now() + waitMs;
  let delay = 15;
  while ((await client.set(key, token, { condition: 'NX', expiration: { type: 'PX', value: ttlMs } })) === null) {
    if (Date.now() > deadline) {
      throw new HttpError(409, 'RESOURCE_BUSY', 'This record is being updated by another request. Please try again.');
    }
    await sleep(delay);
    delay = Math.min(delay * 2, 200);
  }
  try {
    return await fn();
  } finally {
    await client.eval(RELEASE, { keys: [key], arguments: [token] }).catch(() => {});
  }
}
