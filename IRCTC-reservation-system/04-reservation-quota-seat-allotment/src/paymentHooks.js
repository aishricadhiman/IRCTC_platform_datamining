import { db } from '../../06-er-diagram-and-database/src/db.js';
import { conflict, unprocessable } from '../../backend/src/shared/lib/errors.js';
import { publish } from '../../05-redis-and-service-sync/src/bus.js';
import { EVENTS } from '../../05-redis-and-service-sync/src/events.js';
import { withLock } from '../../05-redis-and-service-sync/src/lock.js';
import { confirmBooking, findOwnedBooking, formatBooking, poolOf } from './bookingService.js';
import { convenienceFee } from './fareService.js';
import { poolKey } from './inventoryService.js';

// The reservation side of a payment. The payment service owns payments; the
// reservation service owns bookings and seats. These two calls are how the
// payment service asks for booking changes — directly in the monolith, over
// HTTP (/internal/...) between microservices. See 07-payment-gateway/src/reservationClient.js.

const round2 = (n) => Math.round(n * 100) / 100;

// A payment attempt is starting: fix the payment mode, re-price the convenience fee
// (it depends on the mode) and link the booking to the payment.
export function startBookingPayment({ userId, bookingId, method, paymentId }) {
  const booking = findOwnedBooking({ id: userId }, bookingId);
  if (booking.status === 'EXPIRED') {
    throw unprocessable('BOOKING_EXPIRED', 'Your booking session has expired. Please search and book again.');
  }
  if (!['PENDING_PAYMENT', 'PAYMENT_FAILED'].includes(booking.status)) {
    throw conflict('Payment has already been completed for this booking.');
  }
  booking.paymentMethod = method;
  booking.fare.convenienceFee = convenienceFee(booking.classCode, method);
  booking.fare.totalAmount = round2(booking.fare.ticketFare + booking.fare.convenienceFee + booking.fare.travelInsurance);
  booking.status = 'PENDING_PAYMENT';
  booking.failureReason = null;
  booking.paymentId = paymentId;
  db.save();
  return { amount: booking.fare.totalAmount, booking: formatBooking(booking) };
}

// The gateway answered. Success allots berths under a lock on the seat pool, so
// two payments for the same train, date and class can never take the same berth.
// Returns state: CONFIRMED | FAILED | REFUNDED (paid but no berth) | EXPIRED.
export async function recordPaymentResult({ userId, bookingId, outcome, message }) {
  const booking = findOwnedBooking({ id: userId }, bookingId);
  if (booking.status !== 'PENDING_PAYMENT') return { state: 'EXPIRED', booking: formatBooking(booking) };

  if (outcome === 'FAILURE') {
    booking.status = 'PAYMENT_FAILED';
    booking.failureReason = message;
    db.save();
    const user = db.data.users.find((u) => u.id === booking.userId);
    publish(EVENTS.PAYMENT_FAILED, {
      bookingId: booking.id,
      trainNumber: booking.train.number,
      runDate: booking.journey.runDate,
      classCode: booking.classCode,
      amount: booking.fare.totalAmount,
      method: booking.paymentMethod,
      reason: message ?? null,
      user: { id: booking.userId, username: user?.username ?? null, fullName: user?.fullName ?? null },
    });
    return { state: 'FAILED', booking: formatBooking(booking) };
  }

  return withLock(`pool:${poolKey(poolOf(booking))}`, () => {
    const result = confirmBooking(booking);
    if (!result.ok) {
      booking.status = 'FAILED';
      booking.failureReason = result.reason;
      db.save();
      return { state: 'REFUNDED', reason: result.reason, booking: formatBooking(booking) };
    }
    return { state: 'CONFIRMED', booking: formatBooking(booking) };
  });
}
