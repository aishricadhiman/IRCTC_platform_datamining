# IRCTC train reservation system

A railway reservation system for Indian Railways, built end to end:

- a **React website** for passengers and staff;
- a **reservation engine** with real quota rules (GNWL, RLWL, PQWL, RSWL, TQWL), RAC, seat allotment and chart preparation;
- a **forecasting model** for the chance that a waitlisted ticket is confirmed;
- a **payment gateway**;
- a **database design** with its ER diagram;
- a backend that runs as a **monolith** or as **microservices kept in sync through Redis**.

> Academic project. Not affiliated with Indian Railways or IRCTC. Train data is
> sample data and payments are simulated by default — no money moves.

## The project as a workflow

The folders are numbered in the order a request meets them. Each one holds its
own document (`README.md`), code, diagrams and data files. How they connect is
in **[WORKFLOW.md](WORKFLOW.md)**.

| # | Folder | What it covers |
|---|---|---|
| 01 | [**Frontend and UI**](01-frontend-and-ui/README.md) | React 19 + Vite site in the style of irctc.co.in; one folder per step of the passenger journey; staff console |
| 02 | [**Forecasting model**](02-forecasting-model/README.md) | Logistic regression predicting waitlist confirmation: AUC 0.92 vs 0.75 for the old rule; retrains on real chart outcomes |
| 03 | [**Monolith and microservice architecture**](03-monolith-and-microservices/README.md) | The same code as one process, or a gateway plus five services; decomposition, consistency, trade-offs |
| 04 | [**Reservation, quota and seat allotment**](04-reservation-quota-seat-allotment/README.md) | Quotas, the journey-based split into GN / RL / PQ / RS pools, RAC and waiting lists, allotment, promotion, chart and quota release |
| 05 | [**Redis and microservice integration**](05-redis-and-service-sync/README.md) | How services synchronise: event streams, replicas, locks, shared captcha, access list, cache, rate limit, Docker |
| 06 | [**ER diagram and database**](06-er-diagram-and-database/README.md) | ER model and analysis, 24-table PostgreSQL schema (3NF), the running JSON store, export and analysis queries |
| 07 | [**Payment gateway**](07-payment-gateway/README.md) | Payment flow and states, mock and Razorpay adapters, signature verification, webhooks, refunds |
| | [**backend**](backend/README.md) | Shared core: configuration, auth, errors, reference data, accounts, staff console, API tests |

![Workflow](docs/diagrams/workflow.png)

## Project status: all 7 steps complete

Every step of the workflow is built, documented and tested. Read them in order.

| # | Step | What was built | Proof |
|---|---|---|---|
| 01 | **Frontend and UI** | React 19 + Vite site in the style of irctc.co.in: search, train list, sign-in with captcha, booking, payment, e-ticket, PNR status, plus a staff console (`/console`) | `npm run test:ui` (booking, payment, PNR, phone width) |
| 02 | **Forecasting model** | Logistic regression giving the chance a waitlisted ticket is confirmed (AUC 0.92 vs 0.75 for the old rule); retrains on real chart outcomes | `npm run test:all` | unit, database, API and admin tests in one go (starts its own server) |
| `npm run test:unit` |
| 03 | **Monolith and microservices** | One codebase that runs as a single process, or as a gateway plus five services | `npm run dev` / `npm run dev:micro` |
| 04 | **Reservation, quota and seat allotment** | GN / RL / PQ / RS pools, RAC and waiting lists (GNWL, RLWL, PQWL, RSWL, TQWL), berth allotment, promotion on cancellation, chart preparation | `npm run test:unit`, `npm run test:api` |
| 05 | **Redis and service sync** | Event streams, replicas, locks, shared captcha, cache and rate limit; services keep working through a Redis outage | `npm run test:resilience` |
| 06 | **ER diagram and database** | ER model and analysis, 24-table PostgreSQL schema in 3NF, the running JSON store, SQL export | `npm run test:db` |
| 07 | **Payment gateway** | Mock gateway and Razorpay adapter, signature checks, webhooks, refunds | `npm run test:razorpay` |

Beyond the seven steps, the shared [backend](backend/README.md) provides
configuration, auth, errors, accounts and the staff console, tested by
`npm run test:api` and `npm run test:admin`.

### Run it in three steps

```bash
npm run install:all     # 1. install
npm run dev             # 2. start API :5050 and website :5173
npm run test:all        # 3. (optional) run the unit, database, API and admin tests
```

Settings are optional; see [.env.example](.env.example).

## Quick start

Requires Node.js 20+. Redis is needed only for the microservices.

```bash
npm run install:all     # root and website dependencies
npm run dev             # monolith API :5050 + website :5173
```

Open **http://localhost:5173**. On first start the database seeds itself with
43 accounts, 800+ bookings, payments, refunds, announcements and an audit trail.

| Who | Username | Password | Where |
|---|---|---|---|
| Passenger | `demo` | `Demo@1234` | `/` |
| Administrator | `admin` | `Admin@1234` | `/console` |
| Counter staff | `counter1` | `Counter@1234` | `/console` |

### The microservices instead

```bash
brew services start redis         # or: docker run -d -p 6379:6379 redis:7
npm run dev:micro                 # gateway :5050 + 5 services + website :5173
# or everything in Docker:
docker compose -f 05-redis-and-service-sync/docker-compose.yml up --build
```

## Commands

| Command | |
|---|---|
| `npm run dev` / `npm start` | monolith, with the website dev server / serving the built website on :5050 |
| `npm run dev:micro` / `npm run micro:start` | microservices, with / without the website dev server |
| `npm run micro:seed` | rebuild each service's data from the demo seed |
| `npm run build` | build the website into `01-frontend-and-ui/dist` |
| `npm run test:unit` | quota rules, forecasting model, sync drivers, payment signatures |
| `npm run test:api` / `npm run test:admin` | end-to-end API tests (server started with `CAPTCHA_DEBUG=1`) |
| `npm run test:ui` | the website in Chrome: booking, payment, PNR, forecast, staff console, phone width (`npm run build` first) |
| `npm run test:razorpay` | the real-gateway path against a local Razorpay stand-in |
| `npm run test:db` | the PostgreSQL schema loaded with fresh data; integrity checks |
| `npm run test:resilience` | a service down, an event delivered twice, Redis down and back |
| `npm run forecast:train` | retrain the waitlist model and write its evaluation |
| `npm run db:export-sql` | export the JSON database as INSERTs for the PostgreSQL schema |
| `npm run db:reset` | delete the monolith's data file; the next start reseeds |
| `npm run diagrams` | re-render every `.mmd` diagram to SVG and PNG |
| `npm run demo:record` | record the demo video and screenshots into `docs/` |

## Tested

Every suite was run on the final code: **428 checks, 0 failures**.

| Suite | Where it ran | Checks |
|---|---|---|
| Unit tests | memory drivers + a real Redis | 23 / 23 |
| Passenger API | monolith · microservices (gateway) · Docker | 47 / 47 each |
| Staff API | monolith · microservices (gateway) · Docker | 98 / 98 each |
| Browser (Chrome) | monolith · microservices gateway · Docker | 22 / 22 each |
| Browser, paying through Razorpay Checkout | monolith + Razorpay stand-in | 23 / 23 |
| Razorpay server flow | monolith + Razorpay stand-in | 17 / 17 |
| PostgreSQL schema with the data | PostgreSQL 18 | 13 / 13 |
| Resilience | microservices + their own Redis | 18 / 18 |
| Docker | image built (193 MB), `docker compose up`; restart keeps data; monolith image | passed |
| Website build | | passes |

The counts above are from the last full run; the Docker row was run once, before that run.

Not covered:

- **Real Razorpay keys:** the payment path is tested against a stand-in that follows Razorpay's documented API and signatures.
- **Several instances of one service:** each service runs as one instance, because its data is a JSON file.

## Other documents

- [docs/API_CONTRACT.md](docs/API_CONTRACT.md): the passenger API
- [docs/ADMIN_API.md](docs/ADMIN_API.md): the staff API
- [docs/DESIGN_BRIEF.md](docs/DESIGN_BRIEF.md): the design reasoning of the earlier "Junction" look (the site now follows IRCTC's layout)
- `docs/screenshots/`, `docs/demo/`: recorded with `npm run demo:record` (from the earlier design)
