// Starts the whole microservice system locally: seed (if needed), five services, the gateway.
//
//   npm run micro:start          # needs Redis on REDIS_URL (default redis://127.0.0.1:6379)
//
// Each service is its own Node process with its own port and data file; they
// share nothing but Redis. Ctrl+C stops them all.
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERVICES, SERVICE_NAMES, gatewayPort, portOf } from './services.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const colors = [36, 33, 35, 32, 34, 31];
const children = [];

const seed = spawnSync(process.execPath, [path.join(here, 'seed.js')], { stdio: 'inherit' });
if (seed.status !== 0) {
  console.error('\nRedis is needed for the microservices. Start it with one of:\n  brew services start redis\n  docker run -d -p 6379:6379 redis:7\nor point REDIS_URL at a running server.');
  process.exit(1);
}

function start(name, entry, color) {
  const child = spawn(process.execPath, [entry], { env: { ...process.env, SYNC_DRIVER: 'redis' }, stdio: ['ignore', 'pipe', 'pipe'] });
  const label = `\x1b[${color}m${name.padEnd(19)}\x1b[0m`;
  for (const stream of [child.stdout, child.stderr]) {
    let buffer = '';
    stream.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) console.log(`${label} ${line}`);
    });
  }
  child.on('exit', (code) => {
    if (!stopping) console.log(`${label} exited with code ${code}`);
  });
  children.push(child);
}

let stopping = false;
const stop = () => {
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  setTimeout(() => process.exit(0), 1500);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

SERVICE_NAMES.forEach((name, i) => start(name, path.join(here, name, 'server.js'), colors[i]));
start('gateway', path.join(here, 'gateway', 'server.js'), colors[5]);

// Wait until every service reports ready through the gateway.
const deadline = Date.now() + 90_000;
while (Date.now() < deadline) {
  try {
    const res = await fetch(`http://127.0.0.1:${gatewayPort()}/api/health`);
    if (res.ok) {
      console.log('\nAll services ready:');
      for (const name of SERVICE_NAMES) console.log(`  ${name.padEnd(20)} :${portOf(name)}  ${SERVICES[name].summary}`);
      console.log(`  ${'gateway'.padEnd(20)} :${gatewayPort()}  http://localhost:${gatewayPort()}/api  (the frontend's /api proxy points here)\n`);
      break;
    }
  } catch {
    // not up yet
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
}
if (Date.now() >= deadline) console.error('Services did not become ready within 90 s — see the logs above.');
