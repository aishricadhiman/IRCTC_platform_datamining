# 03 · Monolith and microservice architecture

The same backend code runs in two architectures:

- **Monolith**: every module in one Node.js process, one port, one data file.
- **Microservices**: an API gateway and five services, each its own process with its own data file, kept in step through Redis.

The website cannot tell them apart: both answer `http://localhost:5050/api` with
the same URLs and the same JSON. Both pass the same end-to-end tests (passenger
and staff), run through the same URLs.

| Monolith | Microservices |
|---|---|
| ![Monolith](diagrams/monolith.png) | ![Microservices](diagrams/microservices.png) |

## How one codebase becomes both

The modules never reach into each other's data. They talk through three seams,
and each seam has an in-process driver (monolith) and a distributed one
(microservices):

| Seam | Monolith | Microservices | Code |
|---|---|---|---|
| **Events**: "a refund is owed", "a staff action happened", "a chart was prepared", "a new model exists" | handlers run synchronously inside `publish()`, like a function call | Redis Stream with a consumer group per service, acknowledged after the handler succeeds | [`05…/src/bus.js`](../05-redis-and-service-sync/src/bus.js) |
| **Requests**: payment asks reservation to re-price a booking and allot berths | direct function call | HTTP `POST /internal/bookings/:id/payment-start` and `…/payment-result` with a shared service token | [`07…/src/reservationClient.js`](../07-payment-gateway/src/reservationClient.js) |
| **Shared state**: locks, captcha answers, account status, cache, rate limits, model registry | in-process `Map`s and promise chains | Redis keys | [`05…/src/`](../05-redis-and-service-sync/README.md) |

`SYNC_DRIVER=memory|redis` picks the driver. Each service's `env.js` sets it
and the rest of the service's environment before any module loads.

## The decomposition

Defined in one table, [`microservices/services.js`](microservices/services.js):

| Service | Port | Owns (only it writes) | Reads copies of | Public routes |
|---|---|---|---|---|
| **gateway** | 5050 | — | — | everything under `/api`; serves the website |
| **user-service** | 5101 | users, masterPassengers | bookings, payments, charts | `/api/auth`, `/api/users`, `/api/admin/users` |
| **reservation-service** | 5102 | bookings, inventory, inventoryOverrides, trainOverrides, charts, generatedTrains, generatedPairs | users, payments | `/api/meta`, `/api/stations`, `/api/trains`, `/api/bookings`, `/api/pnr`, `/api/admin/bookings`, `/api/admin/trains` + `/internal/*` |
| **payment-service** | 5103 | payments | users, bookings, charts | `/api/payments`, `/api/admin/payments` |
| **forecast-service** | 5104 | forecastObservations | users | `/api/forecast` |
| **console-service** | 5105 | announcements, auditLog | users, bookings, payments, inventory, overrides, charts, trains | `/api/announcements`, `/api/admin/overview`, `/reports`, `/announcements`, `/audit` |

The split follows the business capabilities and where their data changes:

- **Reservation** is one service. Search, availability, seat allotment and bookings all change the same seat pools, and splitting them would need a distributed transaction for every booking.
- **Payment** is separate. It deals with an outside party (the gateway), has its own failure modes, and would face compliance rules in production.
- **Forecasting** is separate. It is CPU-heavy when retraining and has its own release cycle.
- **Console** is a read model. Its reports read everyone's data, but it writes only its own.

### Who talks to whom

| From → to | How | When |
|---|---|---|
| payment → reservation | HTTP `/internal` (synchronous: the answer decides the payment status) | payment started, payment finished |
| reservation → payment | event `booking.refund-due` | cancellation, waitlisted passenger dropped at chart |
| any → console | event `audit.recorded` | every staff action |
| reservation → forecast | event `chart.prepared` | chart prepared (real outcomes) |
| forecast → reservation | event `forecast.model-updated` | model retrained |
| user → everyone | Redis hash `user-access` | account created, blocked, role changed |
| owner → readers | replication (`data:<collection>` + `data-changed`) | every save |

## Consistency: what is immediate and what is eventual

| Kind of data | Guarantee | How |
|---|---|---|
| A service's own data | immediate | only one writer; Node runs one request's code at a time |
| Berth allotment | never double-booked | Redis lock per seat pool around allotment (`lock:pool:<train\|date\|class\|bucket>`) |
| Completing one payment | never twice | Redis lock per payment (a double click cannot allot twice) |
| Blocking an account, changing a role | immediate everywhere | written to the `user-access` hash **before** the admin gets "done"; every service checks it on every request |
| Copies of other services' data | eventual, typically a few ms | replication after each save |
| Events (refund due, audit entry) | at least once, handled once | stream + consumer group + "processed" key per event |

The one place the tests had to allow for this is the refund check after a staff
cancellation. The refund is written by the payment service, and the reservation
service's copy of payments shows it a few milliseconds later. The test re-reads
for up to 3 s (`eventually()` in `backend/tests/admin-smoke-test.mjs`); in the
monolith the first read already passes.

## Monolith vs microservices

| | Monolith | Microservices (this project) |
|---|---|---|
| Processes to run | 1 | 6 + Redis |
| Start-up | `npm run dev` | `npm run dev:micro` (Redis needed) |
| A call between modules | function call (µs) | HTTP or Redis (≈1 ms) |
| Data | one file, always consistent | one file per service; copies are eventually consistent |
| Scaling | the whole app together | per service: e.g. more reservation capacity at 10:00 when Tatkal opens |
| A failing module | takes the process down | its routes fail (gateway answers 502); the rest keeps working |
| Deploying a change | redeploy everything | redeploy one service |
| Debugging | one log, one stack trace | request id (`X-Request-Id`) across services; `X-Served-By` shows who answered |
| Operational cost | low | Redis, health checks, more moving parts |
| Right for | a team of a few people, early product | many teams, uneven load, independent releases |

**Recommendation for this project:** run the monolith day to day. Its module
boundaries are already the service boundaries, so moving to microservices is a
deployment decision, not a rewrite. That is the "modular monolith first"
approach. The path taken here is the *strangler fig*: the gateway fronts
everything, and services are carved out one at a time behind unchanged URLs.

## What it would take for production

- **Database per service.** Each service gets its own real database: the relational design and the table ownership are in [06](../06-er-diagram-and-database/README.md). A service could then run as several instances; today each service is one instance because its data is a JSON file.
- **Reliable events.** The outbox pattern (write the event in the same transaction as the data) instead of publishing after save.
- **Operations.** TLS between services, secrets from a vault (`JWT_SECRET`, `INTERNAL_TOKEN`), tracing (OpenTelemetry) and per-service metrics.

## Run

```bash
# Monolith
npm run dev                      # API :5050 (node --watch) + website :5173
npm start                        # build the website, serve site + API on :5050

# Microservices (Redis on REDIS_URL, default redis://127.0.0.1:6379)
brew services start redis        # or: docker run -d -p 6379:6379 redis:7
npm run dev:micro                # seed if needed, 5 services + gateway :5050, website :5173
npm run micro:start              # the same without the website dev server
npm run micro:seed               # rebuild the services' data from the demo seed

# Microservices in Docker (Redis included)
docker compose -f 05-redis-and-service-sync/docker-compose.yml up --build
```

Tests run against either architecture:

```bash
CAPTCHA_DEBUG=1 npm run dev:api     # or: CAPTCHA_DEBUG=1 npm run micro:start
npm run test:api && npm run test:admin
```

## Files

```
monolith/
  server.js          one process: all routes, seeds on first start, serves the website
  routes.js          the full route table and every event subscription
microservices/
  services.js        the decomposition: ports, owned and replicated data, routes
  createService.js   what every service does on start (routes, replication, event consumer, health)
  <name>/env.js      sets that service's environment before anything else loads
  <name>/server.js   that service's routes and event handlers
  gateway/server.js  routing, rate limit, cache, aggregated health, website
  seed.js            builds each service's data file once and prepares the event stream
  start-all.js       launches seed, services and gateway; waits until healthy
```
