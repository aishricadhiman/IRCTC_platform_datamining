# Workflow

The project is arranged as a workflow: seven numbered folders, in the order a
request meets them, each holding its document, its code and its data files.

![Workflow](docs/diagrams/workflow.png)

| # | Folder | Step in the workflow | Main files |
|---|---|---|---|
| 01 | [`01-frontend-and-ui`](01-frontend-and-ui/README.md) | The passenger or staff member uses the website; every action becomes an `/api` call | `src/passenger/01…07`, `src/staff-console`, `src/shared/api` |
| 02 | [`02-forecasting-model`](02-forecasting-model/README.md) | A waitlisted option gets its chance of confirmation; chart outcomes train the model | `src/predictor.js`, `src/trainer.js`, `model/*.json` |
| 03 | [`03-monolith-and-microservices`](03-monolith-and-microservices/README.md) | The request reaches the backend: one process, or the gateway and the service that owns it | `monolith/server.js`, `microservices/services.js`, `microservices/gateway` |
| 04 | [`04-reservation-quota-seat-allotment`](04-reservation-quota-seat-allotment/README.md) | Journey → quota bucket → seat pool → CNF / RAC / GNWL / RLWL / PQWL / RSWL; allotment, cancellation, chart | `src/quotaRules.js`, `src/inventoryService.js`, `src/bookingService.js` |
| 05 | [`05-redis-and-service-sync`](05-redis-and-service-sync/README.md) | Services stay in step: events, replicas, locks, captcha, access list, cache, rate limit | `src/bus.js`, `src/replication.js`, `src/lock.js`, `docker-compose.yml` |
| 06 | [`06-er-diagram-and-database`](06-er-diagram-and-database/README.md) | Everything is stored: ER model, PostgreSQL schema, the running JSON store, the seed | `schema/postgres-schema.sql`, `schema/er-diagram.png`, `src/db.js` |
| 07 | [`07-payment-gateway`](07-payment-gateway/README.md) | The held booking is paid (mock or Razorpay) and refunds go back the same way | `src/paymentService.js`, `src/gateways/` |
| — | [`backend`](backend/README.md) | Shared core: config, errors, auth, reference data; accounts; staff console | `src/config.js`, `src/account`, `src/staff-console` |

## One booking, through every folder (an example)

| | What happens | Folder |
|---|---|---|
| 1 | The passenger searches Kota → Delhi, 3A, general quota | 01 `passenger/01-search` |
| 2 | `GET /api/trains/search` reaches the monolith, or the gateway → reservation-service | 03 |
| 3 | The journey starts at 12951's remote location, so it books from pool `RL-KOTA`. The pool is full, so the answer is `RLWL3` | 04 `quotaRules.js`, `inventoryService.js` |
| 4 | The forecasting model adds "58% · Probable" to `RLWL3` | 02 `predictor.js` |
| 5 | The list shows it; the passenger signs in (captcha from the shared store) and enters travellers | 01 `02-train-results`, `03-sign-in`, `04-booking`; 05 `kv.js` |
| 6 | `POST /api/bookings` validates, prices and holds the booking for 15 min | 04 `bookingService.js` |
| 7 | `POST /api/payments/initiate`, then `…/complete`: the gateway verifies the payment | 07 `paymentService.js`, `gateways/` |
| 8 | Payment asks reservation to allot, under a lock per payment and per seat pool | 07 `reservationClient.js` → 04 `paymentHooks.js`; 05 `lock.js` |
| 9 | Booking and payment are saved; copies reach the other services | 06 `db.js`; 05 `replication.js` |
| 10 | The e-ticket shows `RLWL/3` and the PNR | 01 `06-ticket` |
| 11 | Someone ahead cancels: RAC → CNF, waitlist moves up; `booking.refund-due` owes them money | 04; 05 `bus.js` → 07 |
| 12 | Staff prepare the chart: quota release, then RAC and WL are settled; `chart.prepared` records the real outcome for the model | 04 `admin/adminTrainService.js` → 02 `observations.js` |
| 13 | Staff settle the refund through the gateway; every step is in the audit log | 07 `adminPaymentService.js`; `backend/src/staff-console` |

## The passenger journey in the UI

`01-frontend-and-ui/src/passenger/` has one folder per screen of the journey:

| Step | Screen | Route | Backend |
|---|---|---|---|
| 1 Search | from/to, date, class, quota | `/` | `GET /api/stations`, `/api/meta` (cached at the gateway) |
| 2 Train results | trains, availability and forecast per class, schedule | `/train-list`, `/train-schedule` | `GET /api/trains/search`, `/:number/availability` |
| 3 Sign in | login dialog, registration, captcha | `/register` | `/api/auth/*` |
| 4 Booking | travellers, preferences, fare, review + captcha | `/booking/passengers`, `/booking/review` | `POST /api/bookings/quote`, `POST /api/bookings` |
| 5 Payment | method, simulated bank screens | `/booking/payment/:bookingId` | `POST /api/payments/initiate`, `/:id/complete` |
| 6 Ticket | confirmation, e-ticket | `/booking/confirmation/:bookingId` | `GET /api/bookings/:id` |
| 7 Manage trips | history, cancel with refund preview, PNR, travellers, profile | `/my-account/*`, `/pnr-status` | `/api/bookings`, `/api/pnr/:pnr`, `/api/users/me/*` |

The staff console (`/console`) covers the overview, bookings (search, cancel,
resend), trains (inventory per quota bucket, chart preparation), users (block,
roles), payments (refund settlement), reports with CSV, announcements, and the
audit log.

## Where to make a change

| Change | Where |
|---|---|
| a new search field, a new column in the train list | 01 `passenger/01-search`, `02-train-results` |
| a new quota, a different berth split, another waiting-list type | 04 `quotaRules.js` (the simulator in 02 uses the same rules) |
| allotment order, promotion, chart rules | 04 `inventoryService.js`, `admin/adminTrainService.js` |
| a fare component, refund slabs | 04 `fareService.js` |
| a new model feature | 02 `features.js`, then `npm run forecast:train` |
| a new service, or moving a route to another service | 03 `microservices/services.js` + that service's `server.js` |
| a new event between services | 05 `events.js`, publish in the owner, subscribe in the consumer |
| a new table or column | 06 `schema/postgres-schema.sql`, `er-diagram.mmd`, `src/exportToSql.js` |
| a new payment method or gateway | 07 `gateways/` (implement the four calls) |

After editing a `.mmd` diagram: `npm run diagrams`.
