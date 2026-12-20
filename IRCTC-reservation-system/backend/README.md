# backend · the shared core

The parts of the server that every topic folder builds on, plus the two
business areas that have no topic folder of their own: **accounts** and the
**staff console**. The rest of the backend lives with its topic:

| Backend part | Folder |
|---|---|
| reservation engine: search, quotas, seat allotment, bookings, charts | [`04-reservation-quota-seat-allotment/src`](../04-reservation-quota-seat-allotment/README.md) |
| payments and the gateway adapters | [`07-payment-gateway/src`](../07-payment-gateway/README.md) |
| waitlist forecasting | [`02-forecasting-model/src`](../02-forecasting-model/README.md) |
| events, replication, locks, cache (Redis) | [`05-redis-and-service-sync/src`](../05-redis-and-service-sync/README.md) |
| data store, seed, SQL schema | [`06-er-diagram-and-database`](../06-er-diagram-and-database/README.md) |
| how it all starts: monolith / microservices | [`03-monolith-and-microservices`](../03-monolith-and-microservices/README.md) |

```
backend/
  src/
    config.js              every setting, from environment variables (below)
    shared/
      lib/                 errors (HttpError), validate (zod → 422 with field details), dates (IST), random (seeded)
      middleware/          auth.js (requireAuth, requireStaff, requireAdmin, requireInternal), errors.js (JSON errors, request log)
      http/baseApp.js      the Express setup shared by the monolith, every service and the gateway
      data/                stations (139), curated timetable (58 trains), classes, quotas, fare rules, demo names
    account/               user-service: register, login, captcha, JWT, profile, saved passengers;
                           staff user management (block, roles)
    staff-console/         console-service: dashboard, revenue/occupancy reports + CSV, announcements, audit log
  tests/
    smoke-test.mjs         passenger API end to end (search → book → pay → cancel → waitlist promotion,
                           quota buckets, forecast)
    admin-smoke-test.mjs   every /api/admin endpoint, roles, CSV, audit, chart preparation, blocking
```

## Accounts (`src/account`)

- **Passwords:** hashed with bcrypt (cost 10). The rule is 8–15 characters with an upper-case letter, a lower-case letter and a digit.
- **Sessions:** a JWT (`sub`, `username`) signed with `JWT_SECRET`, valid for `TOKEN_TTL` (2 h). `requireAuth` verifies it on every protected route.
- **Roles:** `passenger`, `staff` and `admin`. `requireStaff` and `requireAdmin` guard `/api/admin`.
- **Blocking:** in the microservices, a block reaches every service before staff get an answer, through the shared access list in Redis ([05](../05-redis-and-service-sync/README.md)).
- **Captcha:** an SVG text captcha, single-use and valid for 5 minutes. It is stored in the shared temporary store, so the reservation service can check a captcha the user service issued.

## Configuration (`src/config.js`)

| Variable | Default | |
|---|---|---|
| `PORT` | `5050` | monolith port (services use their own, see 03) |
| `JWT_SECRET` | `junction-dev-secret-change-me` | **change for any real use** |
| `TOKEN_TTL` | `2h` | |
| `DB_FILE` | `06-er-diagram-and-database/data/db.json` | the monolith's data file |
| `CORS_ORIGIN` | `*` | comma-separated allowed origins |
| `CAPTCHA_DEBUG` | off | return captcha answers, for the tests only |
| `BOOKING_HOLD_MINUTES` | `15` | |
| `SEED_DEMO_DATA` | on | seed an empty database |
| `SERVICE_NAME` | `monolith` | set by each service's `env.js` |
| `INTERNAL_TOKEN` | `junction-internal-dev-token` | shared secret on `/internal` calls; change for real use |

## Tests

```bash
CAPTCHA_DEBUG=1 npm run dev:api          # or CAPTCHA_DEBUG=1 npm run micro:start
npm run test:api                          # passenger journey
npm run test:admin                        # staff console
npm run test:unit                         # quota rules, forecasting, sync drivers, payment signatures
API_URL=http://host:port/api npm run test:api   # against any other server
```

These run on their own (each starts what it needs):

```bash
npm run build && npm run test:ui          # the website in Chrome            (01-frontend-and-ui/tests)
npm run test:razorpay                     # real-gateway path, Razorpay stand-in (07-payment-gateway/tests)
npm run test:db                           # PostgreSQL schema with the data   (06-er-diagram-and-database/tests)
npm run test:resilience                   # services and Redis failing        (05-redis-and-service-sync/tests)
```

The two end-to-end suites pass in full against both the monolith and the
microservices (through the gateway).
