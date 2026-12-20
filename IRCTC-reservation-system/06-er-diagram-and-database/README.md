# 06 · ER diagram, ER analysis and the database

This folder holds the data side of the system:

- the **entity-relationship model**, as a diagram and a written analysis;
- its implementation as a **PostgreSQL schema** (24 tables, normalised to 3NF);
- the **store the application runs on today**: a JSON document store, one file per service;
- an **exporter** that turns the live data into SQL.

The schema was loaded with the real data and every constraint held (see
"Verified" below).

![ER diagram](schema/er-diagram.png)

*(Source: [`schema/er-diagram.mmd`](schema/er-diagram.mmd); zoomable [`schema/er-diagram.svg`](schema/er-diagram.svg).)*

## 1. Entities

Grouped by the service that owns them (each owner is the only writer):

| Service | Entity | What one row is | Key |
|---|---|---|---|
| reservation (reference) | `stations` | a station | `code` (natural, e.g. NDLS) |
| | `train_types` | Rajdhani, Shatabdi, … with speed and fare factor | `code` |
| | `travel_classes` | 1A … 2S with coaches and berths per coach | `code` |
| | `quotas` | GN, LD, SS, HP, TQ, PT | `code` |
| | `waitlist_types` | GN, RL, PQ, RS, TQ, PT, LD, SS, HP and their WL code | `kind` |
| | `trains` | a train number | `number` (natural) |
| | `train_stops` | one stop of a train, in order | (`train_number`, `seq`) — weak |
| | `train_classes` | a class a train offers | (`train_number`, `class_code`) — associative |
| reservation | `train_runs` | one departure from the origin; carries the chart | (`train_number`, `run_date`) — weak |
| | `seat_pools` | the berths of one run, class and quota bucket | (`train_number`, `run_date`, `class_code`, `quota_bucket`) — weak |
| | `berth_allocations` | who holds one berth | (`train_number`, `run_date`, `class_code`, `berth_id`) |
| | `pool_queue_entries` | one place in a pool's RAC or waiting-list queue | (pool, `queue`, `position`) |
| | `bookings` | a ticket (PNR) | `id` (uuid); `pnr` is a candidate key once issued |
| | `booking_passengers` | a passenger on a ticket | (`booking_id`, `passenger_no`) — weak |
| | `booking_infants` | an infant on a ticket (no berth) | (`booking_id`, `infant_no`) — weak |
| | `cancellations` | one cancellation event on a ticket | `id` |
| | `cancellation_passengers` | which passengers one cancellation covered | (`cancellation_id`, `passenger_no`) — associative |
| user | `users` | an account: passenger, staff or admin | `id` (uuid); `username`, `email`, `mobile` are candidate keys |
| | `master_passengers` | a saved traveller | `id` |
| payment | `payments` | one payment attempt | `id`; `reference` is a candidate key |
| console | `announcements` | a service notice on the website | `id` |
| | `audit_log` | one staff action | `id` |
| forecast | `forecast_observations` | the real outcome of a ticket waitlisted at booking | `id` |
| | `forecast_models` | a trained model version | `version` |

## 2. Relationships

| Relationship | Cardinality | Participation | Implemented as |
|---|---|---|---|
| train type classifies train | 1 : N | every train has a type | `trains.type_code` FK |
| train stops at station | M : N, ordered | a train has ≥ 2 stops | weak entity `train_stops` |
| train offers class | M : N | a train offers ≥ 1 class | associative `train_classes` |
| train departs as run | 1 : N | a run belongs to one train | `train_runs` PK includes `train_number` |
| run is split into seat pools | 1 : N | a pool belongs to one run | `seat_pools` PK includes the run |
| quota is divided into waitlist types | 1 : N | GN has 4 (GN, RL, PQ, RS); others 1 | `waitlist_types.quota_code` |
| seat pool sells bookings | 1 : N | a booking comes from exactly one pool | composite FK `bookings (train, run, class, bucket)` |
| user makes bookings | 1 : N | a booking has one owner | `bookings.user_id` (cross-service) |
| booking carries passengers | 1 : 1..6 | total on the booking side | weak entity, `ON DELETE CASCADE` |
| booking carries infants | 1 : 0..2 | optional | weak entity |
| booking has cancellations | 1 : N | optional | `cancellations.booking_id` |
| cancellation covers passengers | M : N | ≥ 1 passenger | associative `cancellation_passengers` |
| passenger sits on a berth | 1 : 0..1 | only when CNF | `berth_allocations (booking_id, passenger_no)` |
| passenger waits in a queue | 1 : 0..1 | only when RAC or WL | `pool_queue_entries` |
| booking is paid by payments | 1 : N | several attempts; one current | `payments.booking_id`, `bookings.current_payment_id` |
| user acts in audit log | 1 : N | | `audit_log.actor_id` |
| run yields observations | 1 : N | at chart time | `forecast_observations (train_number, run_date)` |
| observations train models | M : N (conceptual) | | no FK: a model is trained on a snapshot |

The heart of the model is **run → seat pool → berth / queue place → passenger**.
That chain is what makes quota buckets, RAC and waiting lists representable:
a passenger holds either a berth or a numbered place in exactly one pool's
queue, and cancellation moves rows along the queue.

## 3. Normalisation

**1NF — no repeating groups.** The JSON documents nest arrays: a booking holds
its passengers, infants and cancellations, and a train holds its stops. Each
array becomes its own table with a key that includes the parent's key.
Composite values are split into columns: the address becomes `address_line1`,
`address_city` and so on, and the fare becomes `fare_base`, `fare_gst`, and the rest.

**2NF — no partial dependencies.** In every composite-key table, each
non-key column depends on the whole key. For example, `train_stops.arrival`
depends on (train, seq), not on the train alone. A station's name lives in
`stations`, not in `train_stops`, because it depends on `station_code`, only
part of that table's key.

**3NF — no transitive dependencies.** Train names are only in `trains`;
station names only in `stations`; class labels only in `travel_classes`;
`wl_code` only in `waitlist_types` (a pool stores `wl_kind`).

**Deliberate exceptions**, where copying data is the correct design:

| Column | Why it is copied, not joined |
|---|---|
| `bookings.fare_*`, `total_amount` | the price charged must not change when fare rules change later |
| `booking_passengers.booking_status` | the status at booking time is a historical fact, kept beside the current status |
| `audit_log.actor_username`, `actor_role` | an audit trail must show who acted then, even after a rename or a role change |
| `bookings.availability_at_booking` | what the customer was shown, for disputes |
| `bookings.current_payment_id` | the latest attempt, so a booking's payment state is found without scanning attempts |

## 4. Integrity rules in the schema

- **Domains:** statuses, roles, genders, payment methods and queue names are `CHECK … IN (…)`; mobile is `^[6-9][0-9]{9}$`; ages are 5–125 for passengers and 0–4 for infants; passenger numbers 1–6; at most 2 infants.
- **Business rules:**
  - a BOOKED or CANCELLED booking must have a PNR;
  - a CNF status must have a coach, and anything else must not;
  - a refund can't exceed the payment amount;
  - an announcement ends after it starts;
  - only one model is marked current (a partial unique index).
- **A berth is held once per run and class.** It is the primary key of `berth_allocations`, so two passengers can't hold the same berth even across quota buckets.
- **Every berth or queue place belongs to a real passenger or is marked simulated.** A `CHECK` enforces it.
- **Indexes** match the application's queries: a user's bookings, a run's bookings, pending payments, refunds due, the audit log by time and actor, and searching stops by station.

## 5. One database or one per service

In the monolith, all 24 tables would live in one database, and every foreign
key holds. In the microservices, each service owns its tables (the ownership
column above), ideally in its own database. Foreign keys that cross a service
boundary are marked `-- cross-service` in the schema: `bookings.user_id`,
`payments.booking_id`, `audit_log.actor_id` and a few more. They become plain
id columns, checked by the application. The copies each service keeps of
other services' data are the replicas described in
[05](../05-redis-and-service-sync/README.md).

## 6. The store the application runs on today

[`src/db.js`](src/db.js) is a small JSON document store:

- the whole file is loaded into memory at start;
- writes are batched (saved 50 ms after a change), and each save writes a temporary file and then renames it, so a crash never leaves half a file;
- a corrupt file is set aside and the database starts fresh;
- in the microservices each service persists only the collections it owns (`DB_PERSIST`), and receives the others through Redis.

| Where | File |
|---|---|
| monolith | `data/db.json` (created and seeded on first start) |
| microservices | `data/services/<service>.json` (created by `npm run micro:seed`) |

JSON collection → tables:

| Collection | Tables |
|---|---|
| `users`, `masterPassengers` | `users`, `master_passengers` |
| `bookings` | `bookings`, `booking_passengers`, `booking_infants`, `cancellations`, `cancellation_passengers` |
| `inventory` (pool key → `{ occupied, rac, wl }`), `inventoryOverrides` | `seat_pools`, `berth_allocations`, `pool_queue_entries` |
| `charts` | `train_runs.chart_prepared_at / _by` |
| timetable in code + `generatedTrains`, `trainOverrides` | `trains`, `train_stops`, `train_classes` |
| `payments` | `payments` |
| `announcements`, `auditLog` | `announcements`, `audit_log` |
| `forecastObservations` + model file | `forecast_observations`, `forecast_models` |

Why it is not Postgres at run time: the demo must run with no database server.
Every service reaches data only through `db`, and the relational design is
done, so moving to Postgres means rewriting those data calls, not the API.

## 7. Verified

The live data (824 bookings) was exported and loaded into PostgreSQL 18, with
every foreign key and check constraint enforced:

```
npm run test:db                  # all of the below, automated, in a throwaway database

createdb irctc
psql -d irctc -f schema/postgres-schema.sql
npm run db:export-sql            # → data/export.sql
psql -d irctc -f data/export.sql
psql -d irctc -f schema/queries.sql
```

`npm run test:db` ([`tests/schema.e2e.mjs`](tests/schema.e2e.mjs)) does this end to end:

1. seeds a fresh database and exports it;
2. creates the 24 tables;
3. loads every row with all constraints enforced;
4. compares row counts with the JSON (bookings, payments, passengers, users);
5. requires the four integrity checks to return 0 and the seat pools to cover every waiting-list kind;
6. drops the database.

| Table | Rows | | Table | Rows |
|---|---|---|---|---|
| stations | 139 | | bookings | 824 |
| trains | 116 | | booking_passengers | 1 704 |
| train_stops | 715 | | cancellations | 54 |
| train_runs | 656 | | payments | 825 |
| seat_pools | 6 536 (every bucket of every run touched) | | berth_allocations | 66 427 |
| users | 44 | | pool_queue_entries | 459 |

[`schema/queries.sql`](schema/queries.sql) then answers eight questions: the
quota split of the busiest run, who is waiting in which waiting list, real
outcomes by waiting-list type, revenue by class, refunds owed, the busiest
routes, the remote-location stations chosen, and **four integrity checks,
which all return 0**:

- no booking without a successful payment;
- no confirmed passenger without a berth;
- no berth held by a cancelled passenger;
- no refund larger than its payment.

(The second check at first found two confirmed passengers without a berth. It
was a demo-seed ticket whose seat numbers had been typed in rather than
allotted. The seed now reserves real berths for it.)

## Files

```
schema/
  postgres-schema.sql     the 24 tables, constraints and indexes
  er-diagram.mmd/.svg/.png
  queries.sql             analysis and integrity queries
src/
  db.js                   the JSON store (monolith and each service)
  exportToSql.js          JSON → INSERT statements for the schema
  seed/seedService.js     the deterministic demo data (43 accounts, 800+ bookings, payments, audit)
  resetDb.js              delete the monolith's file; the next start reseeds
data/                     db.json, services/*.json, export.sql (all generated, not committed)
```
