// Prepares the microservices' data, once.
//
//   node 03-monolith-and-microservices/microservices/seed.js          # only if missing
//   node 03-monolith-and-microservices/microservices/seed.js --force  # rebuild
//
// The demo seed builds one consistent dataset (users, bookings, payments, ...
// all referring to each other), so it runs once, in memory, and each service
// then receives only the collections it owns:
//   06-er-diagram-and-database/data/services/<service>.json
//
// It also prepares Redis: clears this project's keys after a fresh seed and
// creates one consumer group per service on the event stream, so no event is
// missed while the services start.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SERVICES, SERVICE_NAMES, serviceDataFile } from './services.js';

const force = process.argv.includes('--force');
const files = SERVICE_NAMES.map(serviceDataFile);
let seeded = false;

if (!force && files.every((f) => fs.existsSync(f))) {
  console.log('[seed] service data already present (use --force to rebuild)');
} else {
  const scratch = path.join(os.tmpdir(), `irctc-seed-${process.pid}.json`);
  fs.rmSync(scratch, { force: true });
  Object.assign(process.env, { SERVICE_NAME: 'seed', SYNC_DRIVER: 'memory', DB_FILE: scratch, SEED_DEMO_DATA: '1' });

  // Imported only now, so they read the environment set above.
  const { db } = await import('../../06-er-diagram-and-database/src/db.js');
  const { seedDemoData } = await import('../../06-er-diagram-and-database/src/seed/seedService.js');
  const { registerAllSubscriptions } = await import('../monolith/routes.js');
  registerAllSubscriptions();
  seedDemoData();

  for (const name of SERVICE_NAMES) {
    const file = serviceDataFile(name);
    const owned = Object.fromEntries(SERVICES[name].owns.map((c) => [c, db.data[c]]));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ meta: db.data.meta, ...owned }, null, 2));
    const counts = SERVICES[name].owns.map((c) => `${c} ${Array.isArray(db.data[c]) ? db.data[c].length : Object.keys(db.data[c]).length}`);
    console.log(`[seed] ${name}: ${counts.join(', ') || 'no collections'}`);
  }
  fs.rmSync(scratch, { force: true });
  seeded = true;
}

const { redis, rkey, closeRedis, REDIS_URL, PREFIX } = await import('../../05-redis-and-service-sync/src/redis.js');
const { ensureGroup } = await import('../../05-redis-and-service-sync/src/bus.js');
try {
  const client = await Promise.race([redis(), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000))]);
  if (seeded) {
    let removed = 0;
    for await (const keys of client.scanIterator({ MATCH: `${PREFIX}*`, COUNT: 500 })) {
      if (keys.length) removed += await client.del(keys);
    }
    console.log(`[seed] cleared ${removed} old ${PREFIX}* keys in Redis`);
  }
  for (const name of SERVICE_NAMES) await ensureGroup(client, name);
  console.log(`[seed] event stream ${rkey('events')} has a consumer group per service`);
} catch (err) {
  console.error(`[seed] Redis at ${REDIS_URL} is not reachable (${err.message}). Start it before the services.`);
  process.exitCode = 1;
} finally {
  await closeRedis();
}
