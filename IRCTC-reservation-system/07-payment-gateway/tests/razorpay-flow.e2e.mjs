// End-to-end test of the real-gateway path: a server with PAYMENT_GATEWAY=razorpay
// talking to a local Razorpay stand-in (razorpayStub.mjs).
//
//   npm run test:razorpay
//
// Starts its own server on a spare port with a throwaway database; needs nothing running.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEST_KEYS, signCheckout, signWebhook, startRazorpayStub } from './razorpayStub.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = Number(process.env.TEST_PORT || 5189);
const API = `http://127.0.0.1:${PORT}/api`;
const dbFile = path.join(os.tmpdir(), `irctc-razorpay-${process.pid}.json`);

let failures = 0;
const check = (name, ok, extra) => {
  console.log(`  ${ok ? '✔' : '✘'} ${name}`);
  if (!ok) {
    failures += 1;
    if (extra !== undefined) console.log('     ', JSON.stringify(extra).slice(0, 400));
  }
};

const stub = await startRazorpayStub();
const server = spawn(process.execPath, [path.join(root, '03-monolith-and-microservices/monolith/server.js')], {
  env: {
    ...process.env,
    ...TEST_KEYS,
    PORT: String(PORT),
    DB_FILE: dbFile,
    CAPTCHA_DEBUG: '1',
    LOG_REQUESTS: 'false',
    PAYMENT_GATEWAY: 'razorpay',
    RAZORPAY_API_URL: stub.apiUrl,
    RAZORPAY_CHECKOUT_URL: stub.checkoutUrl,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (c) => (serverLog += c));
server.stderr.on('data', (c) => (serverLog += c));

async function call(method, url, body, token, headers = {}) {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const captcha = async () => {
  const { data } = await call('GET', '/auth/captcha');
  return { captchaId: data.captchaId, captchaText: data.answer };
};
const login = async (username, password) => (await call('POST', '/auth/login', { username, password, ...(await captcha()) })).data.token;
const istDate = (d) => new Date(Date.now() + 5.5 * 3600e3 + d * 864e5).toISOString().slice(0, 10);

try {
  for (let i = 0; i < 120; i += 1) {
    if ((await fetch(`${API}/health`).catch(() => null))?.ok) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  const token = await login('demo', 'Demo@1234');
  check('signed in against the razorpay-configured server', Boolean(token));

  let date = istDate(12);
  for (let d = 8; d < 40; d += 1) {
    const { data } = await call('GET', `/trains/12951/availability?from=MMCT&to=NDLS&date=${istDate(d)}&classCode=3A&quota=GN&days=1`);
    if (data.days?.[0]?.availability.type === 'AVAILABLE') {
      date = istDate(d);
      break;
    }
  }
  const booking = async () => {
    const res = await call('POST', '/bookings', {
      trainNumber: '12951', from: 'MMCT', to: 'NDLS', date, classCode: '3A', quota: 'GN',
      passengers: [{ name: 'Meera Iyer', age: 31, gender: 'F', foodChoice: 'VEG' }, { name: 'Arjun Iyer', age: 34, gender: 'M', foodChoice: 'VEG' }],
      contact: { mobile: '9876500000', email: 'meera@example.com' },
      ...(await captcha()),
    }, token);
    return res.data.booking;
  };

  console.log('Checkout with signature verification');
  const b1 = await booking();
  const init = await call('POST', '/payments/initiate', { bookingId: b1.id, method: 'UPI' }, token);
  check('initiate creates a Razorpay order', init.status === 201 && init.data.payment.gateway === 'razorpay' && /^order_/.test(init.data.checkout?.orderId), init.data);
  check('the order is for the exact amount, in paise', stub.orders.get(init.data.checkout.orderId)?.amount === Math.round(init.data.payment.amount * 100));
  check('checkout tells the browser which script and key to use', init.data.checkout.scriptUrl === stub.checkoutUrl && init.data.checkout.keyId === TEST_KEYS.RAZORPAY_KEY_ID);

  const forged = await call('POST', `/payments/${init.data.payment.id}/complete`, { gatewayPaymentId: 'pay_forged', gatewaySignature: 'deadbeef' }, token);
  check('a forged signature is rejected (422 INVALID_SIGNATURE)', forged.status === 422 && forged.data.error.code === 'INVALID_SIGNATURE', forged.data);
  const noSignature = await call('POST', `/payments/${init.data.payment.id}/complete`, { outcome: 'SUCCESS' }, token);
  check('"outcome: SUCCESS" alone no longer books a ticket', noSignature.status === 422, noSignature.data);

  const paymentId = 'pay_localstub0001';
  const good = await call('POST', `/payments/${init.data.payment.id}/complete`, { gatewayPaymentId: paymentId, gatewaySignature: signCheckout(init.data.checkout.orderId, paymentId) }, token);
  check(`a valid signature books the ticket (PNR ${good.data.booking?.pnr})`, good.status === 200 && good.data.booking?.status === 'BOOKED' && good.data.payment.status === 'SUCCESS', good.data);
  check('the gateway payment id is stored', good.data.payment.gatewayPaymentId === paymentId);

  console.log('Webhook');
  const b2 = await booking();
  const init2 = await call('POST', '/payments/initiate', { bookingId: b2.id, method: 'CARD' }, token);
  const event = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_webhook0001', order_id: init2.data.checkout.orderId, amount: init2.data.checkout.amount } } } });
  const badHook = await call('POST', '/payments/webhook', event, null, { 'X-Razorpay-Signature': 'not-the-signature' });
  check('a webhook with a wrong signature is rejected', badHook.status === 422 && badHook.data.error.code === 'INVALID_WEBHOOK', badHook.data);
  const hook = await call('POST', '/payments/webhook', event, null, { 'X-Razorpay-Signature': signWebhook(event) });
  check('payment.captured webhook confirms a payment the browser never completed', hook.status === 200 && hook.data.status === 'SUCCESS', hook.data);
  const b2After = await call('GET', `/bookings/${b2.id}`, undefined, token);
  check(`…and the booking is BOOKED (PNR ${b2After.data.booking?.pnr})`, b2After.data.booking?.status === 'BOOKED', b2After.data.booking?.status);
  const replay = await call('POST', '/payments/webhook', event, null, { 'X-Razorpay-Signature': signWebhook(event) });
  check('a replayed webhook changes nothing', replay.status === 200 && replay.data.status === 'SUCCESS');
  const lateBrowser = await call('POST', `/payments/${init2.data.payment.id}/complete`, { gatewayPaymentId: 'pay_webhook0001', gatewaySignature: signCheckout(init2.data.checkout.orderId, 'pay_webhook0001') }, token);
  check('the browser arriving after the webhook cannot complete it twice (409)', lateBrowser.status === 409, lateBrowser.data);

  console.log('Failure and refund');
  const b3 = await booking();
  const init3 = await call('POST', '/payments/initiate', { bookingId: b3.id, method: 'NETBANKING' }, token);
  const declined = await call('POST', `/payments/${init3.data.payment.id}/complete`, { outcome: 'FAILURE' }, token);
  check('a failed Checkout marks the booking PAYMENT_FAILED', declined.data.booking?.status === 'PAYMENT_FAILED' && declined.data.payment.status === 'FAILED', declined.data);

  const cancel = await call('POST', `/bookings/${good.data.booking.pnr}/cancel`, { passengerNos: [2] }, token);
  check(`cancelling one passenger owes ₹${cancel.data.cancellation?.refundAmount}`, cancel.status === 200 && cancel.data.cancellation.refundAmount > 0, cancel.data);
  const admin = await login('admin', 'Admin@1234');
  const settle = await call('POST', `/admin/payments/${good.data.payment.id}/refund`, { note: 'test refund' }, admin);
  check(`staff settle it through Razorpay (refund ${settle.data.payment?.refundReference})`, settle.status === 200 && /^rfnd_/.test(settle.data.payment?.refundReference ?? ''), settle.data);
  check('Razorpay received the refund for the right payment and amount', stub.refunds.at(-1)?.payment_id === paymentId && stub.refunds.at(-1)?.amount === Math.round(cancel.data.cancellation.refundAmount * 100), stub.refunds);
} catch (err) {
  failures += 1;
  console.error(err);
  console.error(serverLog.slice(-2000));
} finally {
  server.kill('SIGTERM');
  await stub.close();
  fs.rmSync(dbFile, { force: true });
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
