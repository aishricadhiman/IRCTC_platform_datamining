import { redis, rkey, useRedis } from './redis.js';

// Short-lived values that one service writes and another reads once:
// the captcha answer is issued by the user service (login) and checked by the
// reservation service (booking review), so it cannot live in either's memory.
//
//   memory — Map with an expiry time
//   redis  — SET … PX ttl, then GETDEL: reading and deleting is one atomic step,
//            so the same captcha can never be accepted twice.

const memory = new Map();

function sweep(now) {
  for (const [key, entry] of memory) if (entry.expiresAt <= now) memory.delete(key);
}

export async function putTemp(name, value, ttlMs) {
  const json = JSON.stringify(value);
  if (!useRedis()) {
    const now = Date.now();
    sweep(now);
    memory.set(name, { json, expiresAt: now + ttlMs });
    return;
  }
  const client = await redis();
  await client.set(rkey('tmp', name), json, { expiration: { type: 'PX', value: ttlMs } });
}

export async function takeTemp(name) {
  if (!useRedis()) {
    const entry = memory.get(name);
    memory.delete(name);
    if (!entry || entry.expiresAt <= Date.now()) return null;
    return JSON.parse(entry.json);
  }
  const client = await redis();
  const json = await client.getDel(rkey('tmp', name));
  return json === null ? null : JSON.parse(json);
}
