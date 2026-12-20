import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { mockGateway } from '../src/gateways/mockGateway.js';
import { checkoutSignatureValid, webhookSignatureValid } from '../src/gateways/razorpayGateway.js';

const sign = (secret, payload) => crypto.createHmac('sha256', secret).update(payload).digest('hex');

test('Razorpay checkout signature: HMAC-SHA256 of order_id|payment_id with the key secret', () => {
  const keySecret = 'test_secret';
  const signature = sign(keySecret, 'order_123|pay_456');
  assert.equal(checkoutSignatureValid({ orderId: 'order_123', paymentId: 'pay_456', signature, keySecret }), true);
  assert.equal(checkoutSignatureValid({ orderId: 'order_123', paymentId: 'pay_999', signature, keySecret }), false, 'another payment id');
  assert.equal(checkoutSignatureValid({ orderId: 'order_123', paymentId: 'pay_456', signature, keySecret: 'wrong' }), false, 'another secret');
  assert.equal(checkoutSignatureValid({ orderId: 'order_123', paymentId: 'pay_456', signature: '', keySecret }), false, 'missing signature');
});

test('Razorpay webhook signature is computed over the exact raw body', () => {
  const webhookSecret = 'whsec';
  const rawBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', order_id: 'order_1' } } } });
  const signature = sign(webhookSecret, rawBody);
  assert.equal(webhookSignatureValid({ rawBody, signature, webhookSecret }), true);
  assert.equal(webhookSignatureValid({ rawBody: `${rawBody} `, signature, webhookSecret }), false, 'one extra byte breaks it');
});

test('the mock gateway reports what the simulated bank screen chose', async () => {
  assert.equal((await mockGateway.verifyPayment({ input: { outcome: 'SUCCESS' } })).paid, true);
  assert.equal((await mockGateway.verifyPayment({ input: { outcome: 'FAILURE' } })).paid, false);
  assert.match((await mockGateway.createOrder({ paymentId: 'p1' })).orderId, /^mock_order_\d{12}$/);
});
