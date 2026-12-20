import { z } from 'zod';
import { db } from '../../../06-er-diagram-and-database/src/db.js';
import { parse } from '../../../backend/src/shared/lib/validate.js';
import { CLASS_ORDER, PAYMENT_METHODS, QUOTAS } from '../../../backend/src/shared/data/meta.js';
import {
  cancelBooking,
  cancellationQuote,
  findAnyBooking,
  formatBooking,
  isChartPrepared,
} from '../bookingService.js';
import {
  BOOKING_STATUS_VALUES,
  adminBookingStatus,
  bookingListItem,
  istDay,
  optionalDate,
  pageSchema,
  paginate,
  publicPaymentStatus,
  round2,
  sortItems,
  userRef,
} from '../../../backend/src/staff-console/adminShared.js';

const listSchema = pageSchema.extend({
  q: z.string().trim().optional(),
  status: z.enum(BOOKING_STATUS_VALUES).optional(),
  trainNumber: z.string().trim().optional(),
  from: optionalDate,
  to: optionalDate,
  bookedFrom: optionalDate,
  bookedTo: optionalDate,
  classCode: z.enum(CLASS_ORDER).optional(),
  quota: z.enum(Object.keys(QUOTAS)).optional(),
});

const cancelSchema = z.object({
  passengerNos: z.array(z.coerce.number().int().min(1)).min(1, 'Select at least one passenger to cancel'),
  reason: z.string().trim().min(3, 'Give a reason of at least 3 characters').max(200),
});

const resendSchema = z.object({
  channel: z.enum(['email', 'sms'], 'Choose email or sms'),
});

const SORTS = {
  bookedAt: (b) => b.bookedAt ?? b.createdAt,
  journeyDate: (b) => b.journey.departureDate,
  amount: (b) => b.fare.totalAmount,
  pnr: (b) => b.pnr ?? '',
  trainNumber: (b) => b.train.number,
};

// `q` searches the fields a counter clerk would have in front of them.
function matchesQuery(booking, needle) {
  if (!needle) return true;
  const user = db.data.users.find((u) => u.id === booking.userId);
  const haystack = [
    booking.pnr,
    booking.id,
    booking.transactionId,
    booking.train.number,
    booking.train.name,
    user?.username,
    user?.fullName,
    user?.mobile,
    booking.contact?.mobile,
    booking.contact?.email,
    ...booking.passengers.map((p) => p.name),
  ];
  return haystack.some((v) => String(v ?? '').toLowerCase().includes(needle));
}

export function listAdminBookings(query) {
  const q = parse(listSchema, query ?? {});
  const needle = q.q?.toLowerCase();

  const matched = db.data.bookings.filter((b) => {
    if (q.status && adminBookingStatus(b) !== q.status) return false;
    if (q.trainNumber && b.train.number !== q.trainNumber) return false;
    if (q.classCode && b.classCode !== q.classCode) return false;
    if (q.quota && b.quota !== q.quota) return false;
    if (q.from && b.journey.departureDate < q.from) return false;
    if (q.to && b.journey.departureDate > q.to) return false;
    const bookedOn = istDay(b.bookedAt ?? b.createdAt);
    if (q.bookedFrom && bookedOn < q.bookedFrom) return false;
    if (q.bookedTo && bookedOn > q.bookedTo) return false;
    return matchesQuery(b, needle);
  });

  const summary = matched.reduce(
    (acc, b) => ({
      bookings: acc.bookings + 1,
      passengers: acc.passengers + b.passengers.length,
      amount: round2(acc.amount + b.fare.totalAmount),
      cancelled: acc.cancelled + (['CANCELLED', 'PARTIALLY_CANCELLED'].includes(b.status) ? 1 : 0),
    }),
    { bookings: 0, passengers: 0, amount: 0, cancelled: 0 },
  );

  const page = paginate(sortItems(matched, q.sort, SORTS, 'bookedAt:desc'), q);
  return { ...page, items: page.items.map(bookingListItem), summary };
}

function timelineOf(booking) {
  const events = [{ at: booking.createdAt, event: 'BOOKED', detail: `Booking created for ${booking.passengers.length} passenger(s)` }];
  for (const payment of db.data.payments.filter((p) => p.bookingId === booking.id)) {
    events.push({
      at: payment.completedAt ?? payment.createdAt,
      event: `PAYMENT_${publicPaymentStatus(payment.status)}`,
      detail: `${PAYMENT_METHODS[payment.method]} · ₹${payment.amount} · ${payment.reference}`,
    });
  }
  for (const cancellation of booking.cancellations) {
    events.push({
      at: cancellation.cancelledAt,
      event: 'CANCELLED',
      detail: `Passenger(s) ${cancellation.passengerNos.join(', ')} cancelled · refund ₹${cancellation.refundAmount}`,
    });
  }
  if (isChartPrepared(booking)) {
    const chart = db.data.charts[`${booking.train.number}|${booking.journey.runDate}`];
    events.push({ at: chart?.preparedAt ?? null, event: 'CHART_PREPARED', detail: `Chart for ${booking.journey.runDate}` });
  }
  return events.sort((a, b) => String(a.at ?? '').localeCompare(String(b.at ?? '')));
}

function refundsOf(booking) {
  return booking.cancellations.map((c) => ({
    id: c.id,
    passengerNos: c.passengerNos,
    charges: c.charges,
    amount: c.refundAmount,
    at: c.cancelledAt,
    status: c.refundStatus,
    mode: c.refundMode,
  }));
}

export function getAdminBooking(idOrPnr) {
  const booking = findAnyBooking(idOrPnr);
  const view = formatBooking(booking);
  const payments = db.data.payments
    .filter((p) => p.bookingId === booking.id)
    .map(({ userId, ...p }) => ({ ...p, status: publicPaymentStatus(p.status), refundAmount: p.refundAmount ?? 0 }));
  const payment = payments.find((p) => p.id === booking.paymentId);

  return {
    ...view,
    user: userRef(booking.userId),
    payments,
    refunds: refundsOf(booking),
    timeline: timelineOf(booking),
    chartPrepared: isChartPrepared(booking),
    permissions: {
      canCancel: view.canCancel,
      canRefund: Boolean(payment && (payment.refundAmount ?? 0) > 0 && payment.status !== 'REFUNDED'),
    },
  };
}

export function quoteAdminCancellation(actor, idOrPnr, input) {
  return cancellationQuote(actor, idOrPnr, input ?? {}, { anyOwner: true });
}

export function cancelAdminBooking(actor, idOrPnr, input) {
  const data = parse(cancelSchema, input ?? {});
  const result = cancelBooking(actor, idOrPnr, { passengerNos: data.passengerNos }, { anyOwner: true });
  return { ...result, reason: data.reason };
}

// Resending an e-ticket is simulated: the demo has no mail or SMS gateway.
export function resendTicket(idOrPnr, input) {
  const { channel } = parse(resendSchema, input ?? {});
  const booking = findAnyBooking(idOrPnr);
  const to = channel === 'email' ? booking.contact.email : booking.contact.mobile;
  return { sent: true, channel, to, pnr: booking.pnr };
}
