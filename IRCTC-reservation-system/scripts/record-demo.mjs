#!/usr/bin/env node
// Records a walkthrough of the IRCTC site (search → book → pay → e-ticket → cancel) as a
// WebM video and saves a screenshot of every screen into docs/screenshots.
//
// Prerequisites
//   1. Both servers running:   CAPTCHA_DEBUG=1 npm run dev
//      (CAPTCHA_DEBUG lets the script read captcha answers; never use it in production)
//   2. Google Chrome installed (Playwright drives it through the "chrome" channel).
//
// Usage:  node scripts/record-demo.mjs            (or: npm run demo:record)
//         DEMO_PACE=1.5 node scripts/record-demo.mjs   → slower, easier to follow

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = process.env.APP_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? `${APP}/api`;
const DEMO_DIR = path.join(root, 'docs', 'demo');
const SHOT_DIR = path.join(root, 'docs', 'screenshots');
const SIZE = { width: 1440, height: 900 };
const PACE = Number(process.env.DEMO_PACE ?? 1);
const USER = { username: 'demo', password: 'Demo@1234' };

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms * PACE));
const TYPE_DELAY = 55 * PACE;

const istDate = (daysAhead) => {
  const d = new Date(Date.now() + 5.5 * 3600e3);
  d.setUTCDate(d.getUTCDate() + daysAhead);
  return d.toISOString().slice(0, 10);
};

async function preflight() {
  const health = await fetch(`${API}/health`).catch(() => null);
  if (!health?.ok) throw new Error(`Backend not reachable at ${API}. Start it with: CAPTCHA_DEBUG=1 npm run dev`);
  const captcha = await (await fetch(`${API}/auth/captcha`)).json();
  if (!captcha.answer) throw new Error('Backend must run with CAPTCHA_DEBUG=1 so the recorder can solve captchas.');
  const home = await fetch(APP).catch(() => null);
  if (!home?.ok) throw new Error(`Frontend not reachable at ${APP}. Start it with: npm run dev`);
}

// First date (from 8 days ahead) on which 3A on the Mumbai Rajdhani has confirmed berths.
async function pickJourneyDate() {
  for (let ahead = 8; ahead < 40; ahead += 1) {
    const date = istDate(ahead);
    const res = await fetch(`${API}/trains/12951/availability?from=MMCT&to=NDLS&date=${date}&classCode=3A&quota=GN&days=1`);
    if (!res.ok) continue;
    const { days } = await res.json();
    if (days[0]?.availability.type === 'AVAILABLE' && days[0].availability.count >= 4) return date;
  }
  return istDate(10);
}

await preflight();
const journeyDate = await pickJourneyDate();
fs.mkdirSync(DEMO_DIR, { recursive: true });
fs.mkdirSync(SHOT_DIR, { recursive: true });
for (const file of fs.readdirSync(SHOT_DIR)) if (file.endsWith('.png')) fs.unlinkSync(path.join(SHOT_DIR, file));

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: SIZE, recordVideo: { dir: DEMO_DIR, size: SIZE } });
const page = await context.newPage();

let captchaAnswer = null;
page.on('response', async (res) => {
  if (res.url().includes('/api/auth/captcha')) {
    try {
      captchaAnswer = (await res.json()).answer;
    } catch {
      /* not JSON */
    }
  }
});
const issues = [];
page.on('pageerror', (err) => issues.push(err.message));

let shotIndex = 0;
async function shot(name, { fullPage = false, hold = 1400 } = {}) {
  shotIndex += 1;
  const file = path.join(SHOT_DIR, `${String(shotIndex).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path: file, fullPage });
  console.log(`  📸 ${path.relative(root, file)}`);
  await pause(hold);
}

async function type(selector, text) {
  await page.click(selector);
  await page.locator(selector).pressSequentially(text, { delay: TYPE_DELAY });
}

async function solveCaptcha(selector) {
  await page.waitForFunction(() => document.querySelector('.captcha-image img'));
  await pause(400);
  await type(selector, captchaAnswer);
}

function step(title) {
  console.log(`\n▶ ${title}`);
}

try {
  step('Welcome alert → choose language');
  await page.goto(APP, { waitUntil: 'networkidle' });
  await page.waitForSelector('.language-alert');
  await pause(1400);
  await shot('language-alert');
  await page.click('[data-testid="choose-english"]');
  await page.waitForSelector('.language-alert', { state: 'detached' });

  step('Home page');
  await pause(1000);
  await shot('home');

  step('Search for trains');
  await type('#hero-from', 'mumbai');
  await page.click('.combobox-option:has-text("MUMBAI CENTRAL")');
  await type('#hero-to', 'new delhi');
  await page.click('.combobox-option:has-text("NEW DELHI - NDLS")');
  await page.fill('#hero-date', journeyDate);
  await page.check('.book-ticket-checks .check:has-text("Flexible With Date") input');
  await shot('search-form');
  await page.click('.book-ticket-submit');
  await page.waitForURL('**/train-list**');
  await page.waitForSelector('.train-card h3');
  await pause(800);
  await shot('train-list');

  step('Check availability and fare');
  const rajdhani = page.locator('.train-card', { hasText: 'MUMBAI RAJDHANI' });
  await rajdhani.scrollIntoViewIfNeeded();
  await rajdhani.locator('.class-box', { hasText: 'AC 3 Tier' }).click();
  await rajdhani.locator('.availability-day:not(.skeleton)').first().waitFor();
  await pause(600);
  await rajdhani.locator('button[aria-label="Fare breakup"]').click();
  await pause(400);
  await shot('availability-and-fare');
  await rajdhani.locator('button:has-text("Train Schedule")').click();
  await page.waitForSelector('.schedule-table');
  await pause(300);
  await shot('train-schedule-modal');
  await page.keyboard.press('Escape');

  step('Book Now → login');
  await rajdhani.locator('button:has-text("Book Now")').click();
  await page.waitForSelector('#login-username');
  await type('#login-username', USER.username);
  await type('#login-password', USER.password);
  await solveCaptcha('#login-captcha');
  await shot('login');
  await page.click('.modal button:has-text("SIGN IN")');
  await page.waitForURL('**/booking/passengers');
  await page.waitForLoadState('networkidle');

  step('Passenger details');
  await pause(600);
  await page.click('.chip:has-text("PRIYA SHARMA")');
  await pause(500);
  await page.click('.chip:has-text("ROHAN SHARMA")');
  await pause(500);
  await page.click('button:has-text("Add Infant")');
  await type('#inf-0-name', 'Aarav Sharma');
  await page.selectOption('#inf-0-age', '2');
  await page.selectOption('#inf-0-gender', 'M');
  await page.check('input[name="insurance"] >> nth=0');
  await pause(400);
  await shot('passenger-details', { fullPage: true });
  await page.click('button:has-text("Continue")');
  await page.waitForURL('**/booking/review');
  await page.waitForLoadState('networkidle');

  step('Review journey');
  await pause(800);
  await shot('review-journey', { fullPage: true });
  await solveCaptcha('#review-captcha');
  await page.click('button:has-text("Continue to Payment")');
  await page.waitForURL('**/booking/payment/**');
  await page.waitForLoadState('networkidle');

  step('Payment');
  await pause(800);
  await shot('payment-methods');
  await page.click('.payment-method:has-text("BHIM / UPI")');
  await page.click('button:has-text("Pay & Book")');
  await page.waitForSelector('#upi-id');
  await type('#upi-id', 'priya@okaxis');
  await pause(300);
  await shot('gateway-upi');
  await page.click('button:has-text("Verify & Pay")');
  await page.waitForSelector('button:has-text("Approve Payment")');
  await pause(1200);
  await shot('gateway-approve');
  await page.click('button:has-text("Approve Payment")');
  await page.waitForURL('**/booking/confirmation/**', { timeout: 20000 });
  await page.waitForLoadState('networkidle');

  step('Booking confirmation & e-ticket');
  await pause(800);
  const pnr = (await page.locator('.confirmation-pnr').textContent()).trim();
  console.log(`  PNR ${pnr}`);
  await shot('booking-confirmed');
  await shot('e-ticket', { fullPage: true });

  step('PNR enquiry (public)');
  await page.goto(`${APP}/pnr-status`, { waitUntil: 'networkidle' });
  await type('#pnr-input', pnr);
  await page.click('button:has-text("Get Status")');
  await page.waitForSelector('.pnr-result');
  await pause(600);
  await shot('pnr-status', { fullPage: true });

  step('My bookings → cancel one passenger');
  await page.goto(`${APP}/my-account/bookings`, { waitUntil: 'networkidle' });
  await pause(600);
  await shot('my-bookings', { fullPage: true });
  const card = page.locator('.history-card', { hasText: pnr });
  await card.locator('button:has-text("Cancel Ticket")').click();
  await page.waitForSelector('.modal');
  await page.locator('.cancel-passenger').nth(0).locator('input').uncheck();
  await page.waitForSelector('.modal table');
  await pause(500);
  await page.check('.modal label:has-text("I understand") input');
  await pause(400);
  await shot('cancel-ticket');
  await page.click('.modal-footer button:has-text("Cancel Ticket")');
  await page.waitForSelector('.modal', { state: 'detached' });
  await pause(900);
  await shot('after-cancellation');

  step('Master list & profile');
  await page.goto(`${APP}/my-account/master-list`, { waitUntil: 'networkidle' });
  await pause(500);
  await shot('master-list');
  await page.goto(`${APP}/my-account/profile`, { waitUntil: 'networkidle' });
  await pause(500);
  await shot('profile', { fullPage: true });

  step('Train schedule page & logout');
  await page.goto(`${APP}/train-schedule?train=22436`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.schedule-table');
  await pause(500);
  await shot('train-schedule', { fullPage: true });
  await page.goto(APP, { waitUntil: 'networkidle' });
  await page.click('.nav-button:has-text("LOGOUT")');
  await pause(1200);
  await shot('logged-out');
} finally {
  await context.close();
  const target = path.join(DEMO_DIR, 'irctc-demo.webm');
  await page.video().saveAs(target);
  for (const file of fs.readdirSync(DEMO_DIR)) {
    if (file.endsWith('.webm') && file !== path.basename(target)) fs.unlinkSync(path.join(DEMO_DIR, file));
  }
  await browser.close();
  console.log(`\n🎬 Video saved to ${path.relative(root, target)}`);
  if (issues.length) console.log(`⚠ Page errors:\n${issues.join('\n')}`);
}
