// Catalogue of the domain events that keep services in step.
// Every event here has a publisher and at least one consumer.

export const EVENTS = {
  // reservation → payment
  // Money is owed back on a payment: a cancellation, or a waitlisted passenger
  // dropped at chart preparation. The payment service adds it to the payment's
  // pending refund, which staff settle in the console.
  // { bookingId, paymentId, amount, reason: 'CANCELLATION' | 'WL_DROPPED_AT_CHART' }
  REFUND_DUE: 'booking.refund-due',

  // reservation, user, payment, console → console
  // A staff action for the audit log (the log belongs to the console).
  // { id, at, actor: { id, username, role }, action, target, summary, meta }
  AUDIT_RECORDED: 'audit.recorded',

  // reservation → forecast
  // A chart was prepared. Carries the real outcome of every ticket that was
  // waitlisted when booked: labelled data for retraining the forecasting model.
  // { trainNumber, date, outcomes: [{ classCode, quota, wlType, positionAtBooking, daysAheadAtBooking, poolSize, confirmed }] }
  CHART_PREPARED: 'chart.prepared',

  // forecast → reservation
  // A newly trained model was stored in the model registry; reload it.
  // { version }
  MODEL_UPDATED: 'forecast.model-updated',

  // reservation → live (browsers, staff console)
  // Payment succeeded and berths were allotted: a new PNR exists.
  // { bookingId, pnr, trainNumber, trainName, from, to, runDate, journeyDate, classCode, quota,
  //   passengers, cnf, rac, wl, amount, user: { id, username, fullName } }
  BOOKING_CONFIRMED: 'booking.confirmed',

  // reservation → live
  // Passengers on a PNR were cancelled, by the passenger or by staff.
  // { bookingId, pnr, trainNumber, runDate, classCode, passengerNos, refundAmount, status, by: 'passenger' | 'staff' }
  BOOKING_CANCELLED: 'booking.cancelled',

  // reservation → live
  // A passenger's current status moved (RAC → CNF, WL → RAC, ...) because a berth
  // was freed or a chart was prepared.
  // { bookingId, pnr, trainNumber, runDate, classCode, passengerNo, status }
  BOOKING_STATUS_CHANGED: 'booking.status-changed',

  // reservation → live
  // The gateway declined a payment for a booking.
  // { bookingId, trainNumber, runDate, classCode, amount, method, reason, user: { id, username, fullName } }
  PAYMENT_FAILED: 'payment.failed',
};
