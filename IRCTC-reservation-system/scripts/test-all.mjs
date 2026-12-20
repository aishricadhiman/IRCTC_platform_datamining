// Runs every self-contained suite. Starts its own API on a spare port with CAPTCHA_DEBUG=1.
import { spawn, spawnSync } from 'node:child_process';
const PORT = process.env.TEST_PORT || '5055';
const run = (script, env = {}) =>
  spawnSync('npm', ['run', script, '--silent'], { stdio: 'inherit', env: { ...process.env, ...env } }).status === 0;

const results = {};
results['test:unit'] = run('test:unit');
results['test:db'] = run('test:db');

const api = spawn('node', ['03-monolith-and-microservices/monolith/server.js'], {
  stdio: 'ignore',
  env: { ...process.env, PORT, CAPTCHA_DEBUG: '1', DB_FILE: `/tmp/irctc-test-${PORT}.json` },
});
await new Promise((r) => setTimeout(r, 4000));
const env = { API_URL: `http://localhost:${PORT}/api`, TEST_PORT: PORT };
results['test:api'] = run('test:api', env);
results['test:admin'] = run('test:admin', env);
api.kill();

console.log('\nSummary');
for (const [k, v] of Object.entries(results)) console.log(`  ${v ? 'PASS' : 'FAIL'}  ${k}`);
process.exit(Object.values(results).every(Boolean) ? 0 : 1);
