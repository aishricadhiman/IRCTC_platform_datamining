# 07 · Payment gateway

Takes the money for a held booking, and returns it when a ticket is cancelled.
Everything is behind a **gateway adapter**. The default is a simulated gateway
("IRCTC iPay") in which no money moves. A **Razorpay** adapter with
server-side signature verification is included for real test-mode payments.
It runs inside the monolith, or as the **payment-service**.

## The flow

```
1. booking created ──► held 15 min, status PENDING_PAYMENT            (reservation, 04)
2. POST /api/payments/initiate { bookingId, method }
      reservation re-prices the convenience fee for the method and links the payment
      gateway.createOrder(amount) → order id (+ checkout data for the browser)
      payment INITIATED; earlier INITIATED attempts → ABANDONED
3. the customer pays on the gateway's screen
4. POST /api/payments/:id/complete
      lock payment:<id>                              (no double completion)
      gateway.verifyPayment → paid?                  (mock: the simulated bank's answer;
                                                      Razorpay: the HMAC signature)
      reservation.recordResult → allot berths under lock pool:<…>
         CONFIRMED → payment SUCCESS, booking BOOKED with PNR
         no berth  → payment REFUNDED, booking FAILED (paid, nothing to sell)
         declined  → payment FAILED, booking PAYMENT_FAILED (retry within the hold)
         too late  → payment FAILED, 422 BOOKING_EXPIRED
5. cancellation / WL dropped at chart ──► event booking.refund-due ──► refund owed on the payment
6. staff settle it: POST /api/admin/payments/:id/refund → gateway.refund → REFUNDED
```

![Payment states](diagrams/payment-states.png)

## Gateway adapters ([`src/gateways/`](src/gateways/))

Every adapter implements the same four calls, so the payment code never knows
which gateway it is using:

| Call | Mock ("IRCTC iPay") | Razorpay |
|---|---|---|
| `createOrder({ paymentId, amount })` | `mock_order_…` | `POST /v1/orders` (amount in paise) |
| `verifyPayment({ payment, input })` | trusts the simulated bank screen's approve / decline | recomputes `HMAC_SHA256(order_id \| payment_id, key_secret)` and compares it, in constant time, with `razorpay_signature` |
| `refund({ payment, amount })` | `mock_rfnd_…` | `POST /v1/payments/:id/refund` |
| `verifyWebhook({ rawBody, signature })` | — | `HMAC_SHA256(raw body, webhook_secret)` against `X-Razorpay-Signature` |

`PAYMENT_GATEWAY=mock|razorpay` picks the adapter for new payments. A refund
always goes back through the adapter the payment was made with (`gatewayFor`),
so switching gateways does not break refunds of older payments.

### Why the mock must never take real money

With the mock, the **browser** reports the outcome: anyone could call
`/complete` with `outcome: SUCCESS` and get a ticket without paying. That is
fine for a demo and fatal in production. The Razorpay adapter closes it: only
a signature that only Razorpay and the server can compute counts as paid.

![Razorpay flow](diagrams/razorpay-sequence.png)

### The webhook

`POST /api/payments/webhook` is called by Razorpay, not the browser. It is
authenticated by its signature, not a login, and the signature covers the
exact bytes received, which is why the JSON parser keeps `req.rawBody`. On
`payment.captured` it finalises a payment still INITIATED, so a customer who
paid and closed the tab still gets the ticket. Both paths use the same lock
and the same `finalizePayment`, so a webhook and a browser completion arriving
together cannot both confirm.

## Money details

| Item | Rule | Code |
|---|---|---|
| ticket fare | per passenger, from the fare rules | [04 `fareService.js`](../04-reservation-quota-seat-allotment/src/fareService.js) |
| convenience fee | per ticket; UPI ₹11.80 non-AC / ₹23.60 AC, other methods ₹17.70 / ₹35.40 (GST included) | `convenienceFee` |
| travel insurance | ₹0.45 per passenger, optional | `ticketFare` |
| cancellation refund | slabs by time before departure; Tatkal CNF no refund | `cancellationTerms` |
| convenience fee and insurance | never refunded | |
| waitlisted passenger dropped at chart | full fare refunded | [04 chart preparation](../04-reservation-quota-seat-allotment/README.md) |

Refunds are recorded in two steps: **owed** (`refundStatus: PENDING`, set by
the `booking.refund-due` event) and **settled** by staff (`SETTLED`, with the
gateway's refund reference). The console's Payments page lists what is owed.

## Methods and checks (mock)

| Method | Check before "paid" |
|---|---|
| UPI | ID format `name@bank` (or scan the demo QR) |
| Card, Net banking, Wallet | a 6-digit OTP |

A wrong OTP or UPI ID keeps the payment INITIATED, so the customer can correct it.

## API

| Endpoint | Who | |
|---|---|---|
| `POST /api/payments/initiate` | passenger | `{ bookingId, method }` → `{ payment, checkout, booking }` |
| `POST /api/payments/:id/complete` | passenger | mock: `{ outcome, otp?, upiId? }`; Razorpay: `{ gatewayPaymentId, gatewaySignature }` |
| `POST /api/payments/webhook` | the gateway | signed; no login |
| `GET /api/admin/payments`, `/summary` | staff | list, filter, totals by method |
| `POST /api/admin/payments/:id/refund` | staff | settle an owed refund (all or part) |

## Configuration

| Variable | |
|---|---|
| `PAYMENT_GATEWAY` | `mock` (default) or `razorpay` |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | test-mode keys from the Razorpay dashboard |
| `RAZORPAY_WEBHOOK_SECRET` | the secret set on the webhook in the dashboard |
| `RAZORPAY_API_URL`, `RAZORPAY_CHECKOUT_URL` | only for testing against a stand-in (defaults: Razorpay's own) |

The website picks the payment screen from the server's answer to `initiate`:
`checkout.gateway === 'razorpay'` opens
[`RazorpayCheckout.jsx`](../01-frontend-and-ui/src/passenger/05-payment/RazorpayCheckout.jsx).
It loads the Checkout script from `checkout.scriptUrl`, opens it with the
order id, and sends Razorpay's `razorpay_payment_id` and `razorpay_signature`
back for verification. Otherwise it shows the simulated IRCTC iPay screens
(`MockGateway.jsx`). A payment is always verified, and refunded, by the gateway
it was **started** with, so switching `PAYMENT_GATEWAY` does not break payments
already in progress.

## Code and tests

```
src/
  paymentService.js         initiate, complete, webhook, finalise; refund-owed handler
  reservationClient.js      reaches the reservation module: function call (monolith) or HTTP /internal (services)
  adminPaymentService.js    staff: list, summary, settle refund through the gateway
  payments.routes.js        /api/payments (+ webhook)
  adminPayments.routes.js   /api/admin/payments
  gateways/                 index.js (selection), mockGateway.js, razorpayGateway.js
tests/
  gateway.test.mjs          unit: signature checks (right secret, wrong id, one extra byte), mock behaviour
  razorpayStub.mjs          a local stand-in for Razorpay: orders, refunds, a fake Checkout script, signing
  razorpay-flow.e2e.mjs     npm run test:razorpay — a real server with PAYMENT_GATEWAY=razorpay against the stand-in
```

`npm run test:razorpay` checks 17 things end to end:

- the order is created for the exact amount in paise, and checkout gets the script URL and key;
- a forged signature is rejected, and a bare `outcome: SUCCESS` no longer books a ticket;
- a valid signature books it;
- a signed `payment.captured` webhook books a ticket whose customer never came back, and a wrong webhook signature is rejected;
- a replayed webhook changes nothing, and the browser arriving after the webhook gets 409;
- a declined payment is handled;
- a cancellation's refund is settled through Razorpay, for the right payment and amount.

`UI_GATEWAY=razorpay npm run test:ui` pays for a booking in Chrome through the
Razorpay Checkout screen. The stand-in follows Razorpay's documented API and
signatures. Running against Razorpay's real test environment only needs test
keys in the three variables above.
