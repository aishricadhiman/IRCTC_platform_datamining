import { config } from '../../backend/src/config.js';
import { HttpError } from '../../backend/src/shared/lib/errors.js';

// How the payment module reaches the reservation module.
//
//   monolith       — plain function calls into 04-reservation-quota-seat-allotment
//   microservices  — HTTP to the reservation service's /internal API
//                    (RESERVATION_URL is set by the service launcher)
//
// Either way the caller gets the same result or the same HttpError, so the
// payment code does not know which architecture it is running in.

const baseUrl = () => process.env.RESERVATION_URL;

async function post(path, body) {
  const res = await fetch(`${baseUrl()}/internal${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Internal-Token': config.internalToken },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = data.error ?? {};
    throw new HttpError(res.status, error.code ?? 'UPSTREAM_ERROR', error.message ?? 'The reservation service did not respond.', error.details);
  }
  return data;
}

const local = () => import('../../04-reservation-quota-seat-allotment/src/paymentHooks.js');

export const reservation = {
  async startPayment({ userId, bookingId, method, paymentId }) {
    if (!baseUrl()) return (await local()).startBookingPayment({ userId, bookingId, method, paymentId });
    return post(`/bookings/${encodeURIComponent(bookingId)}/payment-start`, { userId, method, paymentId });
  },

  async recordResult({ userId, bookingId, outcome, message }) {
    if (!baseUrl()) return (await local()).recordPaymentResult({ userId, bookingId, outcome, message });
    return post(`/bookings/${encodeURIComponent(bookingId)}/payment-result`, { userId, outcome, message });
  },
};
