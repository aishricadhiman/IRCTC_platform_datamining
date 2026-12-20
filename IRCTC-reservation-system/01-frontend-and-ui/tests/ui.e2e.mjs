// Browser test of the website, in Google Chrome (driven by playwright-core).
//
//   npm run build && npm run test:ui                     # starts its own monolith on :5188
//   UI_GATEWAY=razorpay npm run test:ui                  # same, paying through Razorpay (local stand-in)
//   APP_URL=http://127.0.0.1:5050 npm run test:ui        # against a running server (e.g. the microservices
//                                                        # gateway), which must run with CAPTCHA_DEBUG=1
//
// Walks the passenger journey (search → results → forecast → sign in → travellers
// → review → pay → e-ticket → PNR → my bookings), the staff console, and phone
// width. Fails on any failed check or uncaught page error. Screenshots go to
// UI_SHOTS (default: the system temp folder).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const razorpay = process.env.UI_GATEWAY === 'razorpay';
const PORT = Number(process.env.TEST_PORT || 5188);
const APP = process.env.APP_URL ?? `http://127.0.0.1:${PORT}`;
const API = `${APP}/api`;
const SHOTS = process.env.UI_SHOTS ?? path.join(os.tmpdir(), `irctc-ui-${razorpay ? 'razorpay' : 'mock'}`);
fs.mkdirSync(SHOTS, { recursive: true });

let failures = 0;
const check = (name, ok, extra) => {
  console.log(`  ${ok ? '✔' : '✘'} ${name}`);
  if (!ok) {
    failures += 1;
    if (extra !== undefined) console.log('     ', String(extra).slice(0, 300));
  }
};
const step = (title) => console.log(title);
const istDate = (d) => new Date(Date.now() + 5.5 * 3600e3 + d * 864e5).toISOString().slice(0, 10);

// ---- server (unless one is given) ------------------------------------------------
let server = null;
let stub = null;
const dbFile = path.join(os.tmpdir(), `irctc-ui-${process.pid}.json`);
if (!process.env.APP_URL) {
  if (!fs.existsSync(path.join(root, '01-frontend-and-ui', 'dist', 'index.html'))) {
    console.error('Build the website first: npm run build');
    process.exit(1);
  }
  const env = { ...process.env, PORT: String(PORT), DB_FILE: dbFile, CAPTCHA_DEBUG: '1', LOG_REQUESTS: 'false' };
  if (razorpay) {
    const { TEST_KEYS, startRazorpayStub } = await import('../../07-payment-gateway/tests/razorpayStub.mjs');
    stub = await startRazorpayStub();
    Object.assign(env, TEST_KEYS, { PAYMENT_GATEWAY: 'razorpay', RAZORPAY_API_URL: stub.apiUrl, RAZORPAY_CHECKOUT_URL: stub.checkoutUrl });
  }
  server = spawn(process.execPath, [path.join(root, '03-monolith-and-microservices/monolith/server.js')], { env, stdio: 'ignore' });
}
for (let i = 0; i < 160; i += 1) {
  if ((await fetch(`${API}/health`).catch(() => null))?.ok) break;
  await new Promise((r) => setTimeout(r, 250));
}

async function api(method, url, body, token) {
  const res = await fetch(`${API}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
  return res.json();
}
async function apiLogin(username, password) {
  const c = await api('GET', '/auth/captcha');
  if (!c.answer) throw new Error('The server must run with CAPTCHA_DEBUG=1');
  return (await api('POST', '/auth/login', { username, password, captchaId: c.captchaId, captchaText: c.answer })).token;
}

// A first date on which 3A on the Mumbai Rajdhani still has berths (the booking below).
let bookDate = istDate(12);
for (let d = 8; d < 40; d += 1) {
  const { days } = await api('GET', `/trains/12951/availability?from=MMCT&to=NDLS&date=${istDate(d)}&classCode=3A&quota=GN&days=1`);
  if (days?.[0]?.availability.type === 'AVAILABLE' && days[0].availability.count >= 4) {
    bookDate = istDate(d);
    break;
  }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const pageErrors = [];

async function newPage(viewport = { width: 1366, height: 900 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.captcha = null;
  page.on('response', async (res) => {
    if (res.url().includes('/api/auth/captcha')) page.captcha = (await res.json().catch(() => ({}))).answer ?? page.captcha;
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  return page;
}
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false });
async function typeCaptcha(page, selector) {
  await page.waitForFunction(() => document.querySelector('img[src^="data:image/svg"]'));
  await page.waitForTimeout(200);
  await page.fill(selector, page.captcha);
}

let pnr = null;
let current = null; // the page to photograph if a step fails
try {
  const page = await newPage();
  current = page;

  step('Home and search');
  await page.goto(APP, { waitUntil: 'networkidle' });
  await page.waitForSelector('.language-alert');
  check('first visit shows the language alert', true);
  await page.click('[data-testid="choose-english"]');
  await page.waitForSelector('.language-alert', { state: 'detached' });
  await shot(page, '01-home');
  await page.click('#hero-from');
  await page.locator('#hero-from').pressSequentially('mumbai', { delay: 20 });
  await page.click('.combobox-option:has-text("MUMBAI CENTRAL")');
  await page.click('#hero-to');
  await page.locator('#hero-to').pressSequentially('new delhi', { delay: 20 });
  await page.click('.combobox-option:has-text("NEW DELHI - NDLS")');
  await page.fill('#hero-date', bookDate);
  await page.click('.book-ticket-submit');
  await page.waitForURL('**/train-list**');
  await page.waitForSelector('.train-card h3');
  const cards = await page.locator('.train-card').count();
  check(`search MMCT → NDLS lists trains (${cards})`, cards > 0);

  step('Availability and fare');
  const rajdhani = page.locator('.train-card', { hasText: 'MUMBAI RAJDHANI' });
  await rajdhani.locator('.class-box', { hasText: 'AC 3 Tier' }).click();
  await rajdhani.locator('.availability-day:not(.skeleton)').first().waitFor();
  const days = await rajdhani.locator('.availability-day').count();
  check(`the class shows a ${days}-day availability outlook`, days >= 5);
  await shot(page, '02-train-list');

  step('Sign in and book');
  await rajdhani.locator('button:has-text("Book Now")').click();
  await page.waitForSelector('#login-username');
  await page.fill('#login-username', 'demo');
  await page.fill('#login-password', 'Demo@1234');
  await typeCaptcha(page, '#login-captcha');
  await page.click('.modal button:has-text("SIGN IN")');
  await page.waitForURL('**/booking/passengers');
  check('sign-in leads to passenger details', true);
  await page.waitForLoadState('networkidle');
  await page.click('.chip:has-text("PRIYA SHARMA")');
  await page.click('.chip:has-text("ROHAN SHARMA")');
  await page.check('input[name="insurance"] >> nth=0'); // travel insurance: a choice is required
  await page.click('button:has-text("Continue")');
  await page.waitForURL('**/booking/review');
  await page.waitForLoadState('networkidle');
  check('saved travellers fill the form and the review page opens', true);
  await typeCaptcha(page, '#review-captcha');
  await shot(page, '03-review');
  await page.click('button:has-text("Continue to Payment")');
  await page.waitForURL('**/booking/payment/**');
  await page.waitForLoadState('networkidle');

  step(`Payment (${razorpay ? 'Razorpay' : 'simulated IRCTC iPay'})`);
  await page.click('.payment-method:has-text("BHIM / UPI")');
  await page.click('button:has-text("Pay & Book")');
  if (razorpay) {
    await page.waitForSelector('[data-testid="razorpay-checkout"]');
    check('Razorpay Checkout opens (script from the server’s checkout.scriptUrl)', true);
  } else {
    await page.waitForSelector('#upi-id');
    await page.fill('#upi-id', 'priya@okaxis');
    await page.click('button:has-text("Verify & Pay")');
    await page.waitForSelector('button:has-text("Approve Payment")');
    await shot(page, '04-gateway');
    await page.click('button:has-text("Approve Payment")');
  }
  await page.waitForURL('**/booking/confirmation/**', { timeout: 20000 });
  await page.waitForLoadState('networkidle');
  pnr = (await page.locator('.confirmation-pnr').textContent()).trim();
  check(`booking confirmed with PNR ${pnr}`, /^\d{10}$/.test(pnr));
  await shot(page, '05-confirmation');

  step('PNR status and my bookings');
  await page.goto(`${APP}/pnr-status`, { waitUntil: 'networkidle' });
  await page.fill('#pnr-input', pnr);
  await page.click('button:has-text("Get Status")');
  await page.waitForSelector('.pnr-result');
  check('public PNR enquiry finds the ticket', (await page.locator('.pnr-result').getAttribute('aria-label')).includes(pnr));
  const legend = await page.locator('.pnr-help').textContent();
  check('the status legend explains GNWL, RLWL, PQWL, RSWL and TQWL', ['GNWL', 'RLWL', 'PQWL', 'RSWL', 'TQWL'].every((c) => legend.includes(c)));
  await shot(page, '06-pnr');
  await page.goto(`${APP}/my-account/bookings`, { waitUntil: 'networkidle' });
  check('the new ticket is in My bookings', (await page.locator('.history-card', { hasText: pnr }).count()) === 1);

  step('Waitlist forecast in the train list');
  const admin = await apiLogin('admin', 'Admin@1234');
  const { items } = await api('GET', `/admin/bookings?pageSize=100&from=${istDate(1)}&to=${istDate(45)}`, null, admin);
  let shown = null;
  for (const b of items.filter((x) => x.wl > 0)) {
    const { days: d } = await api('GET', `/trains/${b.trainNumber}/availability?from=${b.from}&to=${b.to}&date=${b.journeyDate}&classCode=${b.classCode}&quota=${b.quota}&days=1`);
    if (d?.[0]?.availability.prediction) {
      shown = { ...b, availability: d[0].availability };
      break;
    }
  }
  check('found a waitlisted date to look at', Boolean(shown));
  if (shown) {
    const q = new URLSearchParams({ from: shown.from, fromName: shown.from, to: shown.to, toName: shown.to, date: shown.journeyDate, classCode: 'ALL', quota: shown.quota });
    await page.goto(`${APP}/train-list?${q}`, { waitUntil: 'networkidle' });
    const card = page.locator('.train-card', { hasText: shown.trainNumber });
    await card.locator('.class-box', { hasText: `(${shown.classCode})` }).first().click();
    await card.locator('.day-prediction').first().waitFor({ timeout: 10000 });
    const text = (await card.locator('.day-prediction').first().textContent()).trim();
    check(`${shown.availability.label} shows the model's chance: "${text}"`, /^\d{1,3}% · /.test(text), text);
    await shot(page, '07-forecast');
  }

  step('Staff console');
  const staff = await newPage();
  current = staff;
  await staff.goto(`${APP}/console`, { waitUntil: 'networkidle' });
  await staff.getByLabel('Staff username').fill('admin');
  await staff.getByLabel('Password').fill('Admin@1234');
  await typeCaptcha(staff, '.cx-captcha input');
  await staff.click('button:has-text("Sign in")');
  await staff.waitForSelector('text=Bookings by hour', { timeout: 15000 });
  check('admin signs in and the overview loads', true);
  await shot(staff, '08-console-overview');
  await staff.goto(`${APP}/console/trains/12951`, { waitUntil: 'networkidle' });
  await staff.waitForSelector('.cx-inv-table');
  const quotas = await staff.locator('.cx-inv-table tbody tr td:nth-child(2) .mono').allTextContents();
  check(`train inventory lists the quota buckets (${[...new Set(quotas)].join(', ')})`, ['GN', 'RL-KOTA', 'PQ', 'RS', 'TQ'].every((qb) => quotas.includes(qb)));
  check('remote-location rows are labelled', (await staff.locator('.cx-inv-table', { hasText: 'Remote location (KOTA)' }).count()) === 1);
  await shot(staff, '09-console-inventory');
  for (const [route, marker] of [['bookings', 'table'], ['payments', 'table'], ['reports', 'text=Revenue'], ['audit', '.cx-audit-item']]) {
    await staff.goto(`${APP}/console/${route}`, { waitUntil: 'networkidle' });
    const ok = await staff.waitForSelector(marker, { timeout: 10000 }).then(() => true).catch(() => false);
    check(`console ${route} page loads`, ok);
  }

  step('Phone width');
  const phone = await newPage({ width: 390, height: 844 });
  current = phone;
  for (const url of [APP, `${APP}/pnr-status`, `${APP}/train-list?from=MMCT&fromName=MUMBAI&to=NDLS&toName=DELHI&date=${bookDate}&classCode=ALL&quota=GN`]) {
    await phone.goto(url, { waitUntil: 'networkidle' });
    await phone.locator('[data-testid="choose-english"]').click({ timeout: 2000 }).catch(() => {});
    const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(`${url.replace(APP, '') || '/'} fits a 390 px screen (overflow ${overflow}px)`.slice(0, 110), overflow <= 1);
  }
  await shot(phone, '10-phone-train-list');
} catch (err) {
  failures += 1;
  console.error(`  ✘ ${err.message.split('\n')[0]}`);
  await current?.screenshot({ path: path.join(SHOTS, 'failure.png'), fullPage: true }).catch(() => {});
  const alert = await current?.locator('[role="alert"], .field-error').allTextContents().catch(() => []);
  if (alert?.length) console.error(`    on screen: ${alert.join(' | ').slice(0, 300)}`);
} finally {
  await browser.close();
  server?.kill('SIGTERM');
  await stub?.close();
  fs.rmSync(dbFile, { force: true });
}

check(`no uncaught errors in the pages${pageErrors.length ? `: ${pageErrors.join(' | ')}` : ''}`, pageErrors.length === 0);
console.log(`\nScreenshots: ${SHOTS}`);
console.log(failures ? `${failures} check(s) failed` : 'All checks passed');
process.exit(failures ? 1 : 0);
