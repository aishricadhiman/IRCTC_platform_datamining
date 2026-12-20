import { redis, rkey, useRedis } from './redis.js';

// Fixed-window rate limiter as Express middleware. With Redis the counter is
// shared, so the limit holds no matter which gateway instance a request reaches.

const memory = new Map();

async function hit(name, windowSeconds) {
  const windowId = Math.floor(Date.now() / 1000 / windowSeconds);
  const key = `${name}:${windowId}`;
  if (!useRedis()) {
    const count = (memory.get(key) ?? 0) + 1;
    memory.set(key, count);
    if (memory.size > 5000) memory.clear();
    return count;
  }
  const client = await redis();
  const redisKey = rkey('rate', key);
  const [count] = await client.multi().incr(redisKey).expire(redisKey, windowSeconds * 2).exec();
  return Number(count);
}

export function rateLimit({ name, limit, windowSeconds = 60, keyOf = (req) => req.ip }) {
  return async (req, res, next) => {
    try {
      const count = await hit(`${name}:${keyOf(req)}`, windowSeconds);
      res.set('X-RateLimit-Limit', String(limit));
      res.set('X-RateLimit-Remaining', String(Math.max(0, limit - count)));
      if (count > limit) {
        res.set('Retry-After', String(windowSeconds));
        return res.status(429).json({ error: { code: 'TOO_MANY_REQUESTS', message: 'Too many attempts. Please wait a minute and try again.' } });
      }
      return next();
    } catch (err) {
      // If Redis is unreachable, fail open: a limiter must not take logins down.
      console.error(`[rate-limit] ${err.message}`);
      return next();
    }
  };
}
