// What happens to the microservices when things fail.
//
//   npm run test:resilience          # needs redis-server on PATH; uses its own Redis, ports and data
//
// Starts a private Redis (with append-only persistence, like docker-compose),
// seeds, starts the five services and the gateway, then:
//   1. stops the payment service   → its routes answer 502, the rest keep working;
//                                     an event published meanwhile is processed when it returns
//   2. delivers an event twice     → it takes effect once
//   3. stops Redis                 → public search keeps working, requests needing Redis get a
//                                     quick 503; after Redis returns everything recovers by itself
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const micro = path.join(root, '03-monolith-and-microservices/microservices');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'irctc-resilience-'));
const REDIS_PORT = Number(process.env.RESILIENCE_REDIS_PORT || 6391);
const GATEWAY = Number(process.env.RESILIENCE_GATEWAY_PORT || 5299);
const API = `http://127.0.0.1:${GATEWAY}/api`;
const PREFIX = 'irctc-res:';
const env = {
  ...process.env,
  REDIS_URL: `redis://127.0.0.1:${REDIS_PORT}`,
  REDIS_PREFIX: PREFIX,
  MICRO_PORT_BASE: '5300',
  GATEWAY_PORT: String(GATEWAY),
  MICRO_DATA_DIR: path.join(tmp, 'data'),
  FORECAST_MODEL_DIR: path.join(tmp, 'model'),
  CAPTCHA_DEBUG: '1',
  LOG_REQUESTS: 'false',
  SYNC_DRIVER: 'redis',
};
fs.cpSync(path.join(root, '02-forecasting-model/model'), env.FORECAST_MODEL_DIR, { recursive: true });

let failures = 0;
const check = (name, ok, extra) => {
  console.log(`  ${ok ? '✔' : '✘'} ${name}`);
  if (!ok) {
    failures += 1;
    if (extra !== undefined) console.log('     ', JSON.stringify(extra).slice(0, 300));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const redisCli = (...args) => spawnSync('redis-cli', ['-p', String(REDIS_PORT), ...args], { encoding: 'utf8' }).stdout.trim();
const startRedis = () => spawnSync('redis-server', ['--port', String(REDIS_PORT), '--appendonly', 'yes', '--dir', tmp, '--daemonize', 'yes', '--save', '']);

const procs = {};
let log = '';
function start(name) {
  const entry = path.join(micro, name, 'server.js');
  const child = spawn(process.execPath, [entry], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (c) => (log += `[${name}] ${c}`));
  child.stderr.on('data', (c) => (log += `[${name}] ${c}`));
  procs[name] = child;
}
async function stop(name) {
  const child = procs[name];
  child.kill('SIGTERM');
  await new Promise((r) => child.on('exit', r));
}
async function healthy(timeoutMs = 60000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if ((await fetch(`${API}/health`).catch(() => null))?.ok) return true;
    await sleep(300);
  }
  return false;
}
async function call(method, url, body, token) {
  const started = Date.now();
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  }).catch((err) => ({ status: 0, json: async () => ({ error: { code: err.name } }) }));
  return { status: res.status, data: await res.json().catch(() => ({})), ms: Date.now() - started };
}
async function login(username, password) {
  const c = await call('GET', '/auth/captcha');
  return (await call('POST', '/auth/login', { username, password, captchaId: c.data.captchaId, captchaText: c.data.answer })).data.token;
}
const istDate = (d) => new Date(Date.now() + 5.5 * 3600e3 + d * 864e5).toISOString().slice(0, 10);
async function refundDue(admin, pnr) {
  const { data } = await call('GET', `/admin/bookings/${pnr}`, undefined, admin);
  const current = data.booking?.payments?.find((p) => p.id === data.booking.payment?.id) ?? data.booking?.payments?.at(-1);
  return current?.refundAmount ?? 0;
}
async function waitFor(read, ok, timeoutMs = 8000) {
  const end = Date.now() + timeoutMs;
  let value = await read();
  while (!ok(value) && Date.now() < end) {
    await sleep(200);
    value = await read();
  }
  return value;
}

try {
  startRedis();
  await sleep(500);
  check('private Redis started (append-only persistence on)', redisCli('ping') === 'PONG');
  const seed = spawnSync(process.execPath, [path.join(micro, 'seed.js'), '--force'], { env, encoding: 'utf8' });
  check('seeded the services’ data', seed.status === 0, seed.stderr);
  for (const name of ['user-service', 'reservation-service', 'payment-service', 'forecast-service', 'console-service', 'gateway']) start(name);
  check('all services healthy behind the gateway', await healthy());

  const admin = await login('admin', 'Admin@1234');
  const list = await call('GET', `/admin/bookings?status=CONFIRMED&pageSize=100&from=${istDate(4)}&to=${istDate(40)}`, undefined, admin);
  const targets = list.data.items.filter((b) => b.cnf >= 1 && b.passengers - b.cancelledPassengers >= 2).slice(0, 3);
  check(`found bookings to cancel (${targets.length})`, targets.length === 3);

  console.log('1. A service goes down');
  await stop('payment-service');
  const search = await call('GET', `/trains/search?from=MMCT&to=NDLS&date=${istDate(10)}`);
  check(`search still works (${search.data.count} trains)`, search.status === 200 && search.data.count > 0);
  const pay = await call('POST', '/payments/initiate', { bookingId: 'x', method: 'UPI' }, admin);
  check(`payment routes answer 502 SERVICE_UNAVAILABLE (${pay.ms} ms)`, pay.status === 502 && pay.data.error?.code === 'SERVICE_UNAVAILABLE', pay.data);
  const before = await refundDue(admin, targets[0].pnr);
  const cancel = await call('POST', `/admin/bookings/${targets[0].pnr}/cancel`, { passengerNos: [1], reason: 'resilience test' }, admin);
  const owed = cancel.data.cancellation?.refundAmount ?? 0;
  check(`a staff cancellation still works while payments are down (₹${owed} owed)`, cancel.status === 200 && owed > 0, cancel.data);
  await sleep(500);
  const groups = redisCli('XINFO', 'GROUPS', `${PREFIX}events`).split('\n');
  // XINFO GROUPS lists name, consumers, pending, last-delivered-id, entries-read, lag for each group.
  const paymentLag = Number(groups[groups.indexOf('payment-service') + 10]);
  check(`the refund-due event waits in the stream for the payment group (lag ${paymentLag})`, paymentLag >= 1, groups.join(' '));
  start('payment-service');
  check('payment service back and healthy', await healthy());
  const after = await waitFor(() => refundDue(admin, targets[0].pnr), (v) => v >= before + owed);
  check(`the waiting event was processed on return: refund owed ₹${before} → ₹${after}`, Math.abs(after - (before + owed)) < 0.01);

  console.log('2. The same event delivered twice');
  const raw = spawnSync('redis-cli', ['-p', String(REDIS_PORT), '--raw', 'XREVRANGE', `${PREFIX}events`, '+', '-', 'COUNT', '50'], { encoding: 'utf8' }).stdout.split('\n');
  const eventJson = raw.find((line) => line.startsWith('{') && line.includes('"booking.refund-due"'));
  check('found the delivered refund-due event', Boolean(eventJson));
  redisCli('XADD', `${PREFIX}events`, '*', 'type', 'booking.refund-due', 'event', eventJson);
  await sleep(1500);
  const again = await refundDue(admin, targets[0].pnr);
  check(`a redelivered event has no second effect (still ₹${again})`, Math.abs(again - after) < 0.01);

  console.log('3. Redis goes down');
  const passenger = await login('demo', 'Demo@1234');
  redisCli('SHUTDOWN');
  await sleep(1000);
  const searchNoRedis = await call('GET', `/trains/search?from=NDLS&to=HWH&date=${istDate(9)}`);
  check(`public search keeps working without Redis (${searchNoRedis.ms} ms)`, searchNoRedis.status === 200);
  const mine = await call('GET', '/bookings', undefined, passenger);
  check(`a signed-in request gets a quick 503 (${mine.status} in ${mine.ms} ms)`, mine.status === 503 && mine.ms < 5000, mine.data);
  const cap = await call('GET', '/auth/captcha');
  check(`captcha (shared store) answers 503 (${cap.ms} ms)`, cap.status === 503 && cap.ms < 5000, cap.data);

  startRedis();
  const recovered = await waitFor(() => call('GET', '/bookings', undefined, passenger), (r) => r.status === 200, 20000);
  check('after Redis returns, signed-in requests work again without restarting anything', recovered.status === 200);
  const before2 = await refundDue(admin, targets[1].pnr);
  const cancel2 = await call('POST', `/admin/bookings/${targets[1].pnr}/cancel`, { passengerNos: [1], reason: 'after recovery' }, admin);
  const after2 = await waitFor(() => refundDue(admin, targets[1].pnr), (v) => v > before2, 10000);
  check(`events flow again after the outage (refund ₹${before2} → ₹${after2})`, cancel2.status === 200 && after2 > before2, cancel2.data);
  const groupsAfter = redisCli('XINFO', 'GROUPS', `${PREFIX}events`).split('\n');
  const pendings = groupsAfter.map((v, i) => (v === 'pending' ? Number(groupsAfter[i + 1]) : null)).filter((v) => v !== null);
  check(`every consumer group is caught up (pending ${pendings.join(', ')})`, pendings.length === 5 && pendings.every((n) => n === 0));
} catch (err) {
  failures += 1;
  console.error(err);
} finally {
  for (const child of Object.values(procs)) child.kill('SIGTERM');
  await sleep(1000);
  redisCli('SHUTDOWN', 'NOSAVE');
  if (failures) fs.writeFileSync(path.join(os.tmpdir(), 'irctc-resilience.log'), log);
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} check(s) failed (service logs: ${path.join(os.tmpdir(), 'irctc-resilience.log')})` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
