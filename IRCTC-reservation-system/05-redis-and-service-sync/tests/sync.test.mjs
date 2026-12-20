import assert from 'node:assert/strict';
import test from 'node:test';

// Runs the same checks against both drivers. The Redis half runs when REDIS_URL
// points at a server (use a scratch database or a throwaway prefix):
//   REDIS_URL=redis://127.0.0.1:6379 REDIS_PREFIX=irctc-test: node --test 05-redis-and-service-sync/tests

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function load(driver) {
  process.env.SYNC_DRIVER = driver;
  const stamp = Date.now();
  return {
    kv: await import(`../src/kv.js?${driver}${stamp}`),
    lock: await import(`../src/lock.js?${driver}${stamp}`),
    cache: await import(`../src/cache.js?${driver}${stamp}`),
  };
}

for (const driver of ['memory', ...(process.env.REDIS_URL ? ['redis'] : [])]) {
  test(`${driver}: a temporary value can be taken exactly once`, async () => {
    const { kv } = await load(driver);
    await kv.putTemp('unit:captcha', 'ABCDE', 5000);
    assert.equal(await kv.takeTemp('unit:captcha'), 'ABCDE');
    assert.equal(await kv.takeTemp('unit:captcha'), null);
  });

  test(`${driver}: a temporary value expires`, async () => {
    const { kv } = await load(driver);
    await kv.putTemp('unit:short', 1, 30);
    await sleep(60);
    assert.equal(await kv.takeTemp('unit:short'), null);
  });

  test(`${driver}: a lock serialises work on the same name`, async () => {
    const { lock } = await load(driver);
    const log = [];
    const job = (id) => lock.withLock('unit:pool', async () => {
      log.push(`start ${id}`);
      await sleep(20);
      log.push(`end ${id}`);
    });
    await Promise.all([job(1), job(2), job(3)]);
    for (let i = 0; i < log.length; i += 2) assert.equal(log[i].split(' ')[1], log[i + 1].split(' ')[1], log.join(', '));
  });

  test(`${driver}: cache-aside returns the stored value on the second call`, async () => {
    const { cache } = await load(driver);
    let calls = 0;
    const produce = async () => ({ n: (calls += 1) });
    const name = `unit:${Date.now()}`;
    const first = await cache.cached(name, 5, produce);
    const second = await cache.cached(name, 5, produce);
    assert.deepEqual([first.hit, second.hit, second.value.n, calls], [false, true, 1, 1]);
  });
}

test('memory bus delivers synchronously, like a direct call', async () => {
  process.env.SYNC_DRIVER = 'memory';
  const bus = await import(`../src/bus.js?bus${Date.now()}`);
  let seen = null;
  bus.subscribe('unit.event', (payload) => {
    seen = payload;
  });
  bus.publish('unit.event', { ok: true });
  assert.deepEqual(seen, { ok: true });
});

test.after(async () => {
  if (!process.env.REDIS_URL) return;
  const { closeRedis } = await import('../src/redis.js');
  await closeRedis();
});
