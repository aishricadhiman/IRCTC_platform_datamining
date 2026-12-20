# 05 · Redis and microservice integration: how the services stay in sync

In the microservices, five services each keep their own data and share
**nothing but Redis**. This folder is the layer that lets them cooperate as if
they were one application. Every piece has a **memory driver** too, so the
monolith uses exactly the same code with no Redis at all
(`SYNC_DRIVER=memory|redis`).

![What Redis holds](diagrams/redis-roles.png)

## The seven jobs Redis does

| Job | Redis feature | Keys | Used by | Code |
|---|---|---|---|---|
| **1. Domain events** between services | Stream + one consumer group per service | `irctc:events` | all services | [`src/bus.js`](src/bus.js) |
| **2. Read replicas** of other services' data | Hash per collection + Pub/Sub signal | `irctc:data:<collection>`, channel `irctc:data-changed` | all services | [`src/replication.js`](src/replication.js) |
| **3. Locks**: one allotment per seat pool, one completion per payment | `SET NX PX` + Lua compare-and-delete | `irctc:lock:pool:…`, `irctc:lock:payment:…` | reservation, payment | [`src/lock.js`](src/lock.js) |
| **4. Short-lived shared values**: captcha answers | `SET PX` + `GETDEL` | `irctc:tmp:captcha:<id>` | user issues, reservation checks | [`src/kv.js`](src/kv.js) |
| **5. Account status and role**, never stale | Hash | `irctc:user-access` | user writes, all read | [`src/accessControl.js`](src/accessControl.js) |
| **6. Response cache** for reference data | `GET` / `SET EX 300` | `irctc:cache:gateway:<url>` | gateway | [`src/cache.js`](src/cache.js) |
| **7. Rate limiting** for login and registration | `INCR` + `EXPIRE`, per minute | `irctc:rate:auth:<ip>:<window>` | gateway | [`src/rateLimit.js`](src/rateLimit.js) |
| *(plus)* **model registry** | string | `irctc:forecast:model` | forecast writes, reservation reads | [`02…/src/registry.js`](../02-forecasting-model/src/registry.js) |

Every key starts with `irctc:` (`REDIS_PREFIX`), so the project can share a
Redis server and be wiped with one pattern.

## 1. Events: Redis Streams

```
publish(type, payload)   →  XADD irctc:events * type <type> event <json>      (trimmed to ~20 000)
each service             →  XREADGROUP GROUP <service> <service>-1 BLOCK 5000 STREAMS irctc:events >
after the handler worked →  XACK irctc:events <service> <id>
```

- **Every service sees every event, once per group.** Each service reads through its own consumer group, and handles the types it subscribed to.
- **Nothing is lost while a service is down.** Its group keeps its place, so it catches up when it starts. The launcher creates all groups before any service starts, so no event is missed during start-up.
- **At least once, handled once.** An event is acknowledged only after its handler succeeds. On restart the service first re-reads its unacknowledged events (`XREADGROUP … 0`). A key `irctc:processed:<group>:<eventId>` (`SET NX EX 86400`) makes a redelivered event harmless.

| Event | Publisher → consumer | Carries |
|---|---|---|
| `booking.refund-due` | reservation → payment | booking, payment, amount, reason (cancellation / WL dropped at chart) |
| `audit.recorded` | reservation, user, payment, forecast → console | who did what to which record |
| `chart.prepared` | reservation → forecast | the real outcome of every ticket waitlisted at booking |
| `forecast.model-updated` | forecast → reservation, forecast | new model version (reload from the registry) |
| `booking.confirmed` | reservation → live | the new PNR: train, run date, class, passengers, amount, traveller |
| `booking.cancelled` | reservation → live | PNR, passengers cancelled, refund, by the passenger or by staff |
| `booking.status-changed` | reservation → live | one passenger's new current status (an RAC/WL promotion) |
| `payment.failed` | reservation → live | booking, amount, payment method, gateway reason |

The catalogue is in [`src/events.js`](src/events.js). In the monolith,
`publish()` calls the handlers directly and synchronously, so the behaviour is
the same as a function call.

### Live updates in the browser

[`src/live.js`](src/live.js) turns the same events into notices for open pages,
over Server-Sent Events:

- `GET /api/live` keeps a connection open and pushes small notices: seats changed
  on a train, the alerts strip changed, a train's status changed, one PNR changed
  (`?pnr=` to watch it), or that something happened. Notices say *what* changed,
  never who or how much, so the stream needs no login.
- `GET /api/admin/live/activity?since=<seq>` (staff) returns the detail behind
  the notices (PNRs, amounts, actors) for the console's Live activity strip.

Pages fetch again quietly when a notice concerns them, and after a reconnect.
In the microservices the console service serves both endpoints and receives the
events through its consumer group; the gateway closes the upstream stream when
the browser goes away.

## 2. Replication: database per service, with read copies

Each collection has **one owner**, the only service that writes it (see the
table in [03](../03-monolith-and-microservices/README.md)). Services that need
to *read* it hold a replica:

```
owner, after every save   diff each owned collection against what it last published
                          MULTI · HSET irctc:data:<c> <id> <json> … · HDEL … · EXEC
                          PUBLISH irctc:data-changed { collection, upserts, deletes }
owner, on start           DEL + HSET the whole collection, SET irctc:data-ready:<c>,
                          PUBLISH { collection, reset: true }
replica, on start         SUBSCRIBE first, then HGETALL each collection it copies
replica, on a message     apply the changed documents in place (reload on reset)
```

- **The hash is the durable copy, the channel is only a signal.** A replica that misses a message is stale until the next change of that document. When it restarts, it reloads everything.
- **Messages that arrive during a reload are kept and re-applied.** Documents are sent whole, so re-applying one is harmless.
- **A service reports healthy only once every copy has loaded.** `/health` returns 503 until each collection it copies has been published by its owner; the gateway's `/api/health` waits for all of them.

The train timetable is built in memory from `generatedTrains` and
`trainOverrides`. When their copies change, the service rebuilds it
(`syncTrainRegistry`).

## 3. Locks

```
SET irctc:lock:<name> <random token> NX PX 10000        # acquire (retry with back-off up to 5 s, then 409 RESOURCE_BUSY)
EVAL "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end"
                                                          # release only our own lock
```

| Lock | Around | Prevents |
|---|---|---|
| `payment:<paymentId>` | completing a payment | a double click, or a retry, allotting berths twice |
| `pool:<train\|date\|class\|bucket>` | berth allotment after payment | two payments for the same pool taking the same berth when the service runs as several instances |

The token plus the compare-and-delete script means a slow request whose lock
expired can never release a lock that another request has since taken.

## 4. Captcha across services

The user service issues a captcha (`SET irctc:tmp:captcha:<id> <answer> PX 300000`).
The login it protects runs there too, but the one on booking review is checked
by the reservation service. `GETDEL` reads and deletes in one step, so each
captcha works for exactly one attempt, whichever service checks it.

## 5. Account status: the one thing that must never be stale

Blocking an account must stop it at the next request to *any* service, and a
replica a few milliseconds behind is not good enough for that. So:

- the user service writes `{ username, status, role }` for a user to `HSET irctc:user-access <id> …` **before** it answers the staff member, on start, on registration and on every block or role change;
- every service's `requireAuth` reads `HGET irctc:user-access <id>` on each request, and a BLOCKED user gets 403 at once;
- a user who registered a moment ago is recognised by every service straight away, even before the replica of `users` arrives.

This is tested: *"the blocked account's next API call fails with 403 ACCOUNT_BLOCKED"*.
The call goes to the reservation service right after the user service blocked the account.

## 6–7. Gateway cache and rate limit

- `GET /api/meta` and `/api/stations*` are cached for 5 minutes; the response header says `X-Cache: MISS` or `HIT`.
- `POST /api/auth/login` and `/register` are limited to `LOGIN_RATE_LIMIT` (default 30) per IP per minute, counted in Redis so the limit holds across gateway instances. Over the limit the answer is `429` with `Retry-After`. If Redis is unreachable the limiter lets requests through rather than blocking all logins.

## Two flows end to end

**Paying for a booking**: a synchronous call, with two locks:

![Payment sequence](diagrams/payment-sequence.png)

**A staff cancellation**: the answer comes back at once, and the rest follows through events and replication:

![Cancellation events](diagrams/cancellation-events.png)

## When things fail

| Failure | What happens |
|---|---|
| A service is down | Its routes answer 502 at the gateway; the others keep working. Its events wait in the stream and are processed when it returns. |
| A service crashes mid-event | The event stays unacknowledged, is redelivered on restart, and the processed key stops a double effect. |
| A replica misses a message | It is stale until that document next changes, and fully reloaded on restart. |
| Two requests race for the last berth | The pool lock orders them; the second sees the pool as it is after the first. |
| Redis is down | Requests that need Redis (signed-in requests read the access list; captcha, locks) answer **503 SERVICE_UNAVAILABLE at once** (`disableOfflineQueue`); requests that don't, such as train search, keep working; the rate limiter and cache let requests through. The clients reconnect by themselves (every ≤ 2 s); after Redis returns, requests, replication and events resume with no restart, and a consumer group lost with a non-persistent Redis is recreated. A service that *starts* while Redis is down fails within 3 s. |

## What was measured on a running system

From a live run with a private Redis (see the tests below):

```
GET /api/meta   → X-Cache: MISS, X-Served-By: reservation-service
GET /api/meta   → X-Cache: HIT,  X-Served-By: gateway-cache
POST /internal/… through the gateway        → 404 (never exposed)
irctc:data:* hashes                          → 13 collections; bookings 824 documents
irctc:user-access                            → 44 accounts
XINFO GROUPS irctc:events                    → 5 groups, pending=0, lag=0 each
32 logins in a minute                        → 422 … then 429 once the limit was reached
POST /api/forecast/retrain                   → reservation-service log:
   "[forecast] now serving model wl-… (announced wl-…)"   — reloaded without a restart
```

Both end-to-end suites (passenger and staff) pass through the gateway exactly
as they do against the monolith.

## Run

```bash
brew services start redis            # or: docker run -d -p 6379:6379 redis:7
npm run dev:micro                    # everything, website on :5173

# All of it in Docker, Redis included
docker compose -f 05-redis-and-service-sync/docker-compose.yml up --build

# Watch it work
redis-cli XINFO GROUPS irctc:events
redis-cli --scan --pattern 'irctc:data:*'
redis-cli HGETALL irctc:user-access
redis-cli MONITOR                    # every command, live
```

| Variable | Default | |
|---|---|---|
| `REDIS_URL` | `redis://127.0.0.1:6379` | setting it also switches the Redis drivers on |
| `SYNC_DRIVER` | `redis` in services, `memory` in the monolith | |
| `REDIS_PREFIX` | `irctc:` | |
| `LOGIN_RATE_LIMIT` | `30` per minute per IP | |

## Tests

| Command | What it proves |
|---|---|
| `npm run test:unit` | each driver's behaviour: captcha taken once, values expire, locks serialise, cache-aside, synchronous memory bus. With `REDIS_URL=… REDIS_PREFIX=irctc-test:` the same checks run against Redis ([`tests/sync.test.mjs`](tests/sync.test.mjs)) |
| `npm run test:resilience` | the failure table above, on a running system with its own Redis ([`tests/resilience.e2e.mjs`](tests/resilience.e2e.mjs)) |

`npm run test:resilience` checks 18 things:

1. **The payment service is stopped.** Search still works and payment routes answer 502. A staff cancellation still works, and its `booking.refund-due` event waits in the stream (lag 2). When the service restarts, the refund is recorded.
2. **The same event is delivered again.** The refund owed does not change.
3. **Redis is shut down.** Search still answers (7 ms). Signed-in requests and captcha get 503 in 2–3 ms. When Redis comes back, signed-in requests work again, a new cancellation's event is processed, and every consumer group ends with 0 pending.

### Docker

The image was built (193 MB) and the whole stack was started with
`docker compose up` (Redis, the seed job, five services and the gateway). Run
against it:

- the passenger API test, the staff API test and the browser test all passed;
- the gateway cache answered `X-Cache: HIT`;
- restarting services kept their data, which lives on the volume;
- the monolith image (the default command) passed the passenger API test and served the website.

```bash
GATEWAY_HOST_PORT=5050 docker compose -f 05-redis-and-service-sync/docker-compose.yml up --build
CAPTCHA_DEBUG=1 GATEWAY_HOST_PORT=5095 docker compose -f … up -d   # for the automated tests
docker run -p 5050:5050 -v irctc-data:/data irctc-junction             # the monolith
```
