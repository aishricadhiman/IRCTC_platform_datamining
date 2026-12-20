import { redis, rkey, useRedis } from './redis.js';

// Cache-aside for read-mostly responses (station list, reference data, schedules).
// Returns { value, hit } so callers can report X-Cache: HIT/MISS.

const memory = new Map();
const MAX_MEMORY_ENTRIES = 500;

export async function cached(name, ttlSeconds, produce) {
  if (!useRedis()) {
    const entry = memory.get(name);
    if (entry && entry.expiresAt > Date.now()) return { value: entry.value, hit: true };
    const value = await produce();
    if (memory.size >= MAX_MEMORY_ENTRIES) memory.delete(memory.keys().next().value);
    memory.set(name, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    return { value, hit: false };
  }
  const client = await redis();
  const key = rkey('cache', name);
  const stored = await client.get(key);
  if (stored !== null) return { value: JSON.parse(stored), hit: true };
  const value = await produce();
  await client.set(key, JSON.stringify(value), { expiration: { type: 'EX', value: ttlSeconds } });
  return { value, hit: false };
}

export async function invalidate(prefix) {
  if (!useRedis()) {
    for (const key of memory.keys()) if (key.startsWith(prefix)) memory.delete(key);
    return;
  }
  const client = await redis();
  for await (const keys of client.scanIterator({ MATCH: `${rkey('cache', prefix)}*`, COUNT: 200 })) {
    if (keys.length) await client.del(keys);
  }
}
