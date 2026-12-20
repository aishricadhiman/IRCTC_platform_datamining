import { z } from 'zod';
import { PAYMENT_METHODS } from '../../backend/src/shared/data/meta.js';
import { db } from '../../06-er-diagram-and-database/src/db.js';
import { notFound, unprocessable } from '../../backend/src/shared/lib/errors.js';
import { parse } from '../../backend/src/shared/lib/validate.js';
import { gatewayFor } from './gateways/index.js';
import {
  istDay,
  optionalDate,
  pageSchema,
  paginate,
  publicPaymentStatus,
  round2,
  sortItems,
  userRef,
} from '../../backend/src/staff-console/adminShared.js';

const STATUSES = ['INITIATED', 'PAID', 'FAILED', 'REFUNDED'];

const listSchema = pageSchema.extend({
  status: z.enum(STATUSES).optional(),
  method: z.enum(Object.keys(PAYMENT_METHODS)).optional(),
  from: optionalDate,
  to: optionalDate,
  q: z.string().trim().optional(),
});

const rangeSchema = z.object({ from: optionalDate, to: optionalDate });

const refundSchema = z.object({
  amount: z.coerce.number().min(0.01, 'Refund amount must be greater than zero').optional(),
  note: z.string().trim().max(200).optional(),
});

const bookingOf = (payment) => db.data.bookings.find((b) => b.id === payment.bookingId);

function paymentRow(payment) {
  const booking = bookingOf(payment);
  return {
    id: payment.id,
    bookingId: payment.bookingId,
    pnr: booking?.pnr ?? null,
    method: payment.method,
    methodLabel: PAYMENT_METHODS[payment.method],
    status: publicPaymentStatus(payment.status),
    amount: payment.amount,
    refundAmount: payment.refundAmount ?? 0,
    refundStatus: payment.refundStatus ?? null,
    gatewayRef: payment.reference,
    refundReference: payment.refundReference ?? null,
    createdAt: payment.createdAt,
    completedAt: payment.completedAt,
    user: userRef(payment.userId),
  };
}

const SORTS = {
  createdAt: (p) => p.createdAt,
  amount: (p) => p.amount,
  completedAt: (p) => p.completedAt,
};

function inRange(payment, from, to) {
  const day = istDay(payment.createdAt);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export function listPayments(query) {
  const q = parse(listSchema, query ?? {});
  const needle = q.q?.toLowerCase();
  const matched = db.data.payments.filter((p) => {
    if (q.status && publicPaymentStatus(p.status) !== q.status) return false;
    if (q.method && p.method !== q.method) return false;
    if (!inRange(p, q.from, q.to)) return false;
    if (!needle) return true;
    const user = db.data.users.find((u) => u.id === p.userId);
    return [p.reference, p.id, bookingOf(p)?.pnr, user?.username, user?.fullName, user?.mobile].some((v) =>
      String(v ?? '').toLowerCase().includes(needle),
    );
  });
  const page = paginate(sortItems(matched, q.sort, SORTS, 'createdAt:desc'), q);
  return { ...page, items: page.items.map(paymentRow) };
}

export function paymentsSummary(query) {
  const q = parse(rangeSchema, query ?? {});
  const scoped = db.data.payments.filter((p) => inRange(p, q.from, q.to));
  const collected = scoped.filter((p) => p.status === 'SUCCESS' || p.status === 'REFUNDED').reduce((s, p) => s + p.amount, 0);
  const refunded = scoped.reduce((s, p) => s + (p.refundStatus === 'SETTLED' ? p.refundAmount ?? 0 : 0), 0);
  const byMethod = Object.keys(PAYMENT_METHODS).map((method) => {
    const rows = scoped.filter((p) => p.method === method && (p.status === 'SUCCESS' || p.status === 'REFUNDED'));
    return { method, label: PAYMENT_METHODS[method], count: rows.length, amount: round2(rows.reduce((s, p) => s + p.amount, 0)) };
  });
  return {
    from: q.from ?? null,
    to: q.to ?? null,
    collected: round2(collected),
    refunded: round2(refunded),
    net: round2(collected - refunded),
    failedCount: scoped.filter((p) => p.status === 'FAILED').length,
    byMethod,
  };
}

export function refundsDue() {
  return db.data.payments.filter((p) => (p.refundAmount ?? 0) > 0 && p.refundStatus !== 'SETTLED');
}

// Settling a refund closes the loop opened when the ticket was cancelled:
// the money is sent back through the gateway the customer paid with.
export async function settleRefund(id, input) {
  const payment = db.data.payments.find((p) => p.id === id);
  if (!payment) throw notFound('Payment not found');
  const data = parse(refundSchema, input ?? {});
  const due = round2(payment.refundAmount ?? 0);

  if (due <= 0) throw unprocessable('NO_REFUND_DUE', 'This payment has no pending refund.');
  if (payment.refundStatus === 'SETTLED') throw unprocessable('REFUND_ALREADY_SETTLED', 'This refund has already been settled.');
  const amount = round2(data.amount ?? due);
  if (amount > due) {
    throw unprocessable('REFUND_EXCEEDS_DUE', `Only ₹${due} is pending on this payment.`, [
      { field: 'amount', message: `Maximum refundable amount is ₹${due}` },
    ]);
  }

  const refund = await gatewayFor(payment.gateway).refund({ payment, amount });
  payment.refundReference = refund.refundId;
  payment.refundAmount = amount;
  payment.refundStatus = 'SETTLED';
  payment.refundedAt = new Date().toISOString();
  payment.refundNote = data.note ?? null;
  payment.status = 'REFUNDED';
  db.save();
  return { payment: paymentRow(payment), amount, due };
}
