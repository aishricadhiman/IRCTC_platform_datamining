import crypto from 'node:crypto';
import { HttpError } from '../../../backend/src/shared/lib/errors.js';

// Razorpay adapter (https://razorpay.com/docs/api/). Selected with
// PAYMENT_GATEWAY=razorpay plus RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET
// (and RAZORPAY_WEBHOOK_SECRET for webhooks). Use test-mode keys.
//
// The flow that makes it safe, unlike the mock:
//   1. createOrder   — server creates an order for the exact amount (in paise).
//   2. checkout      — the browser opens Razorpay Checkout with the order id;
//                      the customer pays on Razorpay's page, not ours.
//   3. verifyPayment — Checkout returns razorpay_payment_id + razorpay_signature;
//                      the server recomputes HMAC_SHA256(order_id|payment_id, key_secret)
//                      and only a matching signature counts as paid.
//   4. webhook       — Razorpay also calls POST /api/payments/webhook, signed with
//                      the webhook secret, so a payment is recorded even if the
//                      customer closes the tab before step 3.

// Overridable so the tests can run the whole flow against a local stand-in (tests/razorpayStub.mjs).
const API = () => process.env.RAZORPAY_API_URL || 'https://api.razorpay.com/v1';
const CHECKOUT_SCRIPT = () => process.env.RAZORPAY_CHECKOUT_URL || 'https://checkout.razorpay.com/v1/checkout.js';

const keys = () => ({
  keyId: process.env.RAZORPAY_KEY_ID,
  keySecret: process.env.RAZORPAY_KEY_SECRET,
  webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET,
});

async function call(method, path, body) {
  const { keyId, keySecret } = keys();
  const res = await fetch(`${API()}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, 'GATEWAY_ERROR', data.error?.description ?? 'The payment gateway rejected the request.');
  return data;
}

const hmac = (secret, payload) => crypto.createHmac('sha256', secret).update(payload).digest('hex');

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Exported for tests: the exact check Razorpay documents for Checkout.
export function checkoutSignatureValid({ orderId, paymentId, signature, keySecret = keys().keySecret }) {
  return Boolean(orderId && paymentId && signature && keySecret) && safeEqual(hmac(keySecret, `${orderId}|${paymentId}`), signature);
}

export function webhookSignatureValid({ rawBody, signature, webhookSecret = keys().webhookSecret }) {
  return Boolean(rawBody && signature && webhookSecret) && safeEqual(hmac(webhookSecret, rawBody), signature);
}

export const razorpayGateway = {
  name: 'razorpay',

  async createOrder({ paymentId, amount }) {
    const order = await call('POST', '/orders', { amount: Math.round(amount * 100), currency: 'INR', receipt: paymentId, notes: { paymentId } });
    return {
      orderId: order.id,
      checkout: { gateway: 'razorpay', scriptUrl: CHECKOUT_SCRIPT(), keyId: keys().keyId, orderId: order.id, amount: order.amount, currency: order.currency },
    };
  },

  async verifyPayment({ payment, input }) {
    if (input.outcome === 'FAILURE') return { paid: false };
    const valid = checkoutSignatureValid({ orderId: payment.gatewayOrderId, paymentId: input.gatewayPaymentId, signature: input.gatewaySignature });
    if (!valid) throw new HttpError(422, 'INVALID_SIGNATURE', 'The payment could not be verified with the gateway.');
    return { paid: true, gatewayPaymentId: input.gatewayPaymentId };
  },

  async refund({ payment, amount }) {
    const refund = await call('POST', `/payments/${payment.gatewayPaymentId}/refund`, { amount: Math.round(amount * 100) });
    return { refundId: refund.id, amount: refund.amount / 100, paymentId: payment.id };
  },

  verifyWebhook({ rawBody, signature }) {
    if (!webhookSignatureValid({ rawBody, signature })) return { valid: false, reason: 'Signature mismatch' };
    return { valid: true, event: JSON.parse(rawBody) };
  },
};
