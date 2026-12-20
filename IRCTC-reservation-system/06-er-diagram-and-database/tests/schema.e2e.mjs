// Loads a freshly seeded database into PostgreSQL and checks the schema holds it.
//
//   npm run test:db          # needs createdb / psql / dropdb on PATH and a local server
//
// 1. seeds a throwaway JSON database (starts the monolith once, on a spare port)
// 2. exports it with src/exportToSql.js
// 3. creates a temporary PostgreSQL database, loads schema/postgres-schema.sql and the export
//    (every foreign key and CHECK constraint is enforced while loading)
// 4. runs the integrity checks from schema/queries.sql, which must all return 0
// 5. drops the database
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'irctc-db-'));
const jsonFile = path.join(tmp, 'db.json');
const sqlFile = path.join(tmp, 'export.sql');
const dbName = `irctc_test_${process.pid}`;
const PORT = Number(process.env.TEST_PORT || 5186);

let failures = 0;
const check = (name, ok, extra) => {
  console.log(`  ${ok ? '✔' : '✘'} ${name}`);
  if (!ok) {
    failures += 1;
    if (extra) console.log('     ', String(extra).slice(0, 500));
  }
};
const psql = (...args) =>
  execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', dbName, ...args], { encoding: 'utf8', env: { ...process.env, PGOPTIONS: '-c client_min_messages=warning' } });

try {
  console.log('Seed');
  const server = spawn(process.execPath, [path.join(root, '03-monolith-and-microservices/monolith/server.js')], {
    env: { ...process.env, PORT: String(PORT), DB_FILE: jsonFile, LOG_REQUESTS: 'false' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 160 && !(await fetch(`http://127.0.0.1:${PORT}/api/health`).catch(() => null))?.ok; i += 1) await new Promise((r) => setTimeout(r, 250));
  server.kill('SIGTERM');
  await new Promise((r) => server.on('exit', r));
  check('a fresh demo database was seeded', fs.existsSync(jsonFile));

  console.log('Export');
  const exported = execFileSync(process.execPath, [path.join(root, '06-er-diagram-and-database/src/exportToSql.js'), '--db', jsonFile, '--out', sqlFile], { encoding: 'utf8' });
  check(`exported to SQL (${(fs.statSync(sqlFile).size / 1e6).toFixed(1)} MB)`, fs.existsSync(sqlFile), exported);

  console.log('Load into PostgreSQL');
  execFileSync('createdb', [dbName]);
  psql('-f', path.join(root, '06-er-diagram-and-database/schema/postgres-schema.sql'));
  const tables = psql('-At', '-c', "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'irctc'").trim();
  check(`schema created: ${tables} tables`, tables === '24');
  let loadError = null;
  try {
    psql('-f', sqlFile);
  } catch (err) {
    loadError = err.stderr || err.message;
  }
  check('all rows loaded with every foreign key and CHECK constraint enforced', !loadError, loadError);

  const count = (table) => Number(psql('-At', '-c', `SELECT count(*) FROM irctc.${table}`).trim());
  const source = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
  check(`bookings: ${count('bookings')} rows = ${source.bookings.length} in JSON`, count('bookings') === source.bookings.length);
  check(`payments: ${count('payments')} rows = ${source.payments.length} in JSON`, count('payments') === source.payments.length);
  const passengers = source.bookings.reduce((n, b) => n + b.passengers.length, 0);
  check(`booking_passengers: ${count('booking_passengers')} rows = ${passengers} in JSON`, count('booking_passengers') === passengers);
  check(`users: ${count('users')} rows = ${source.users.length} in JSON`, count('users') === source.users.length);

  console.log('Integrity');
  const out = psql('-At', '-F', '|', '-c', 'SET search_path TO irctc;\n' + fs.readFileSync(path.join(root, '06-er-diagram-and-database/schema/queries.sql'), 'utf8').split("\\echo '8.")[1].split('\n').slice(1).join('\n'));
  for (const line of out.trim().split('\n')) {
    const [name, value] = line.split('|');
    check(`${name}: ${value}`, value === '0');
  }
  const buckets = psql('-At', '-c', "SELECT string_agg(DISTINCT wl_kind, ',' ORDER BY wl_kind) FROM irctc.seat_pools").trim();
  check(`seat pools cover every waitlist kind (${buckets})`, ['GN', 'RL', 'PQ', 'RS', 'TQ'].every((k) => buckets.split(',').includes(k)));
} catch (err) {
  failures += 1;
  console.error(`  ✘ ${err.stderr || err.message}`);
} finally {
  try {
    execFileSync('dropdb', ['--if-exists', dbName]);
  } catch {
    /* nothing to drop */
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
