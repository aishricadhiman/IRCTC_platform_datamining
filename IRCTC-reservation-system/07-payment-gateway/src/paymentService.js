import crypto from 'node:crypto';
import { z } from 'zod';
import { PAYMENT_METHODS } from '../../backend/src/shared/data/meta.js';
import { db } from '../../06-er-diagram-and-database/src/db.js';
import { conflict, notFound, unprocessable } from '../../backend/src/shared/lib/errors.js';
import { randomDigits } from '../../backend/src/shared/lib/random.js';
import { parse } from '../../backend/src/shared/lib/validate.js';
import { subscribe } from '../../05-redis-and-service-sync/src/bus.js';
import { EVENTS } from '../../05-redis-and-service-sync/src/events.js';
import { withLock } from '../../05-redis-and-service-sync/src/lock.js';
import { gateway, gatewayFor } from './gateways/index.js';
import { reservation } from './reservationClient.js';

// Payments: the payment service owns every payment record. Booking changes
// (re-pricing, berth allotment) are requested from the reservation module
// through `reservation`, never written here.
//
// The gateway itself is pluggable (./gateways): the simulated "IRCTC iPay" by
// default, Razorpay when PAYMENT_GATEWAY=razorpay and keys are configured.

const round2 = (n) => Math.round(n * 100) / 100;

const initiateSchema = z.object({
  bookingId: z.string().min(1, 'bookingId is required'),
  method: z.enum(Object.keys(PAYMENT_METHODS), 'Select a payment method'),
});

const completeSchema = z.object({
  outcome: z.enum(['SUCCESS', 'FAILURE']).default('SUCCESS'),
  otp: z.string().trim().optional(),
  upiId: z.string().trim().optional(),
  // Only for a real gateway: what its checkout returned, verified server-side.
  gatewayPaymentId: z.string().trim().optional(),
  gatewaySignature: z.string().trim().optional(),
});

const OTP_METHODS = new Set(['CARD', 'NETBANKING', 'WALLET']);

function publicPayment(payment) {
  const { userId, ...rest } = payment;
  return { ...rest, methodLabel: PAYMENT_METHODS[payment.method] };
}

// The short form embedded in a booking (`booking.payment`).
export function paymentSummary(payment) {
  if (!payment) return null;
  return {
    id: payment.id,
    reference: payment.reference,
    method: payment.method,
    methodLabel: PAYMENT_METHODS[payment.method],
    amount: payment.amount,
    status: payment.status,
    message: payment.message,
    createdAt: payment.createdAt,
    completedAt: payment.completedAt,
  };
}

export async function initiatePayment(user, input) {
  const data = parse(initiateSchema, input);
  const paymentId = crypto.randomUUID();
  const { amount, booking } = await reservation.startPayment({ userId: user.id, bookingId: data.bookingId, method: data.method, paymentId });

  for (const old of db.data.payments) {
    if (old.bookingId === booking.id && old.status === 'INITIATED') old.status = 'ABANDONED';
  }

  const order = await gateway.createOrder({ paymentId, amount, method: data.method, bookingId: booking.id });
  const payment = {
    id: paymentId,
    reference: `IPAY${randomDigits(10)}`,
    bookingId: booking.id,
    userId: user.id,
    method: data.method,
    amount,
    status: 'INITIATED',
    message: null,
    gateway: gateway.name,
    gatewayOrderId: order.orderId,
    createdAt: new Date().toISOString(),
    completedAt: null,
  };
  db.data.payments.push(payment);
  db.save();
  return { payment: publicPayment(payment), checkout: order.checkout, booking: { ...booking, payment: paymentSummary(payment) } };
}

function validateMockDetails(payment, data) {
  if (data.outcome !== 'SUCCESS') return;
  if (OTP_METHODS.has(payment.method) && !/^\d{6}$/.test(data.otp ?? '')) {
    throw unprocessable('INVALID_OTP', 'Enter the 6 digit OTP sent to your registered mobile number.', [{ field: 'otp', message: 'Enter a valid 6 digit OTP' }]);
  }
  if (payment.method === 'UPI' && data.upiId && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(data.upiId)) {
    throw unprocessable('INVALID_UPI', 'Enter a valid UPI ID (for example name@okbank).', [{ field: 'upiId', message: 'Invalid UPI ID' }]);
  }
}

// One completion at a time per payment (a double click must not allot berths twice).
export async function completePayment(user, paymentId, input) {
  const data = parse(completeSchema, input ?? {});
  return withLock(`payment:${paymentId}`, async () => {
    const payment = db.data.payments.find((p) => p.id === paymentId && p.userId === user.id);
    if (!payment) throw notFound('Payment not found');
    if (payment.status !== 'INITIATED') throw conflict(`This payment is already ${payment.status.toLowerCase()}.`);

    // The gateway the payment was started with decides whether money moved. The
    // mock trusts the simulated bank screen; a real gateway verifies its signature.
    const adapter = gatewayFor(payment.gateway);
    if (adapter.name === 'mock') validateMockDetails(payment, data);
    const verdict = await adapter.verifyPayment({ payment, input: data });
    if (verdict.gatewayPaymentId) payment.gatewayPaymentId = verdict.gatewayPaymentId;
    return finalizePayment(payment, verdict.paid);
  });
}

// Gateway webhook (real gateways only): the payment was captured even if the
// customer never came back to the site. Same finalisation as above.
export async function handleGatewayWebhook({ rawBody, signature }) {
  const check = gateway.verifyWebhook({ rawBody, signature });
  if (!check.valid) throw unprocessable('INVALID_WEBHOOK', check.reason ?? 'Webhook signature could not be verified.');
  const entity = check.event?.payload?.payment?.entity;
  if (check.event?.event !== 'payment.captured' || !entity?.order_id) return { handled: false };

  const payment = db.data.payments.find((p) => p.gatewayOrderId === entity.order_id);
  if (!payment) return { handled: false };
  return withLock(`payment:${payment.id}`, async () => {
    if (payment.status !== 'INITIATED') return { handled: true, status: payment.status };
    payment.gatewayPaymentId = entity.id;
    const result = await finalizePayment(payment, true).catch((err) => ({ error: err.code }));
    return { handled: true, status: payment.status, ...(result.error ? { error: result.error } : {}) };
  });
}

async function finalizePayment(payment, paid) {
  const failureMessage = 'Transaction was declined by the bank or cancelled by the user.';
  const result = await reservation.recordResult({
    userId: payment.userId,
    bookingId: payment.bookingId,
    outcome: paid ? 'SUCCESS' : 'FAILURE',
    message: failureMessage,
  });

  payment.completedAt = new Date().toISOString();
  if (result.state === 'EXPIRED') {
    payment.status = 'FAILED';
    payment.message = 'Booking session expired before the payment was completed.';
    db.save();
    throw unprocessable('BOOKING_EXPIRED', 'Your booking session has expired. Any amount debited will be refunded.');
  }
  if (result.state === 'FAILED') {
    payment.status = 'FAILED';
    payment.message = failureMessage;
  } else if (result.state === 'REFUNDED') {
    payment.status = 'REFUNDED';
    payment.message = result.reason;
  } else {
    payment.status = 'SUCCESS';
    payment.message = 'Payment successful';
  }
  db.save();
  return { payment: publicPayment(payment), booking: { ...result.booking, payment: paymentSummary(payment) } };
}

// Money owed back after a cancellation or a waitlisted ticket dropped at chart
// preparation. Arrives as an event from the reservation module; staff settle it
// in the console (adminPaymentService.settleRefund).
export function applyRefundDue({ paymentId, amount }) {
  const payment = db.data.payments.find((p) => p.id === paymentId);
  if (!payment || !(amount > 0)) return;
  payment.refundAmount = round2((payment.refundAmount ?? 0) + amount);
  if (payment.refundStatus !== 'SETTLED') payment.refundStatus = 'PENDING';
  db.save();
}

export function registerPaymentSubscriptions() {
  subscribe(EVENTS.REFUND_DUE, applyRefundDue);
}

// Used by the demo seed to attach a payment to a pre-made booking.
export function recordPayment(booking, method = 'UPI', { status = 'SUCCESS', at = booking.createdAt, message } = {}) {
  const payment = {
    id: crypto.randomUUID(),
    reference: `IPAY${randomDigits(10)}`,
    bookingId: booking.id,
    userId: booking.userId,
    method,
    amount: booking.fare.totalAmount,
    status,
    message: message ?? (status === 'SUCCESS' ? 'Payment successful' : 'Transaction was declined by the bank or cancelled by the user.'),
    refundAmount: 0,
    refundStatus: null,
    gateway: 'mock',
    createdAt: at,
    completedAt: at,
  };
  db.data.payments.push(payment);
  booking.paymentId = payment.id;
  return payment;
}
