# 04 · Reservation, quotas and seat allotment

The core of the system. This folder turns *"3A from Kota to Delhi on 18
October"* into a seat pool, an availability (`AVAILABLE-0042`, `RAC7`,
`RLWL3`), and, after payment, a real coach and berth. It also keeps the
queues moving when people cancel and settles them at chart preparation. It
runs inside the monolith, or as the **reservation-service**.

## 1. Quotas

A train's berths in each class are not sold from one pool. They are split
between quotas first:

| Quota | Who | Max per ticket | Share of a class | RAC | Waiting list |
|---|---|---|---|---|---|
| **GN** General | everyone | 6 | the rest (≈ 42–53%) | yes (sleeper classes) | GNWL (and RLWL / PQWL / RSWL, below) |
| **TQ** Tatkal | opens 1 day before the train runs; not in 1A | 4 | 20% AC, 25% non-AC | yes | TQWL |
| **PT** Premium Tatkal | as Tatkal, dynamic price (×1.6 charge) | 4 | 6% | no | none: REGRET when full |
| **LD** Ladies | women only | 6 | 5% (max 6) | no | WL |
| **SS** Senior citizen / lower berth | men 60+, women 45+ | 2 | 4% (min 2), lower berths first | no | WL |
| **HP** Divyangjan | passengers with disability | 2 | 1% (min 2), lower berths first | no | WL |

## 2. The general quota is split by journey: GNWL, RLWL, PQWL, RSWL

Where you board and alight decides which part of the general quota you book
from, and so which waiting list you join
([`src/quotaRules.js`](src/quotaRules.js)):

![Which pool a journey books from](diagrams/quota-buckets.png)

| Bucket | Waiting list | Journey | Share | Waiting-list length |
|---|---|---|---|---|
| **GN** | **GNWL** — General | from the train's origin to its terminus or to a remote location | the rest of GN | 25% of the pool (min 10) |
| **RL-&lt;station&gt;** | **RLWL** — Remote location | from a major intermediate station that has its own share | 6% each (max 2 stations) | 40% (min 5) |
| **PQ** | **PQWL** — Pooled quota | origin to a roadside station, or intermediate to intermediate; one pool shared by the small stations | 7% | 60% (min 5) |
| **RS** | **RSWL** — Road-side | from a roadside station to the terminus | 2% | 80% (min 3) |

**Remote locations** are chosen per train: the intermediate stops with the
longest halts (the junctions where many passengers board). A train with 8 or
more intermediate stops gets two, one with 3 or more gets one, and a shorter
train gets none.

Example, **12951 Mumbai Rajdhani**, MMCT → BVI → ST → BRC → RTM → KOTA → NDLS.
Kota has the longest halt (10 min), so it is the remote location:

| Journey | Pool | Waiting list |
|---|---|---|
| Mumbai → Delhi | GN | GNWL |
| Mumbai → Kota | GN (to a remote location) | GNWL |
| Kota → Delhi | RL-KOTA | RLWL |
| Vadodara → Delhi | RS | RSWL |
| Mumbai → Surat | PQ | PQWL |
| Surat → Ratlam | PQ | PQWL |

All six are checked in the API test (`backend/tests/smoke-test.mjs`,
"Quota buckets").

**Chances fall in the order GNWL > RLWL > PQWL > RSWL.** The general pool is
the largest, so it sees the most cancellations, and it also receives other
quotas' unsold berths at chart time. The carve-outs are small and have long
lists relative to their size. The forecasting model's simulation gives 59%,
33%, 24% and 18% confirmation for these four lists, and about 1% for Tatkal
([02](../02-forecasting-model/README.md)).

### How one class is shared out

Sleeper (SL), 10 coaches × 72 = **720 berths**, on a train with two remote locations:

| GN | TQ | RL-1 | RL-2 | PQ | PT | SS | RS | HP | LD |
|---|---|---|---|---|---|---|---|---|---|
| 306 | 180 | 43 | 43 | 50 | 43 | 28 | 14 | 7 | 6 |
| RAC 24, WL 77 | RAC 14, WL 27 | WL 17 | WL 17 | WL 30 | no WL | WL 5 | WL 11 | WL 5 | WL 5 |

AC 3 Tier (3A) on 12910, 6 × 72 = 432 berths: GN 231 (RAC 18, WL 58), TQ 86,
PQ 30, PT 25, RL-KOTA 25, SS 17, RS 8, LD 6, HP 4. This split comes from a
query over the real data in [06](../06-er-diagram-and-database/schema/queries.sql).

Each (train, run date, class, bucket) is a **seat pool** with its own berths,
RAC queue and waiting list: key `train|date|class|bucket`, for example
`12951|2026-10-18|3A|RL-KOTA`.

## 3. Availability

`getAvailability(pool)` answers, in this order:

1. free berths → `AVAILABLE-0042`
2. else RAC seats left → `RAC7`: board and share a side berth
3. else waiting list not full → `GNWL14` / `RLWL3` / `PQWL5` / `RSWL2` / `TQWL8`, **plus the forecast** (*"72% · High chance of confirmation"*)
4. else → `REGRET/WL`: booking closed

Berths already sold to other travellers come from a seeded demand model, which
depends on the class, the days ahead, the weekday and the quota. So every
search shows believable, stable numbers. Once a real booking touches a pool,
its state is stored and changes only through bookings and cancellations.

## 4. Seat allotment

Allotment happens **after payment succeeds** (`confirmBooking`, called under a
lock on the pool, [05](../05-redis-and-service-sync/README.md)).
`allocateGroup` gives each passenger the first of:

1. a free berth of the preferred type in the coach the group is already in
2. a free berth of the preferred type anywhere
3. any free berth in the group's coach
4. any free berth → **CNF / coach / berth / type**
5. else an RAC seat → **RAC n**
6. else a waiting-list place → **GNWL n** (or that bucket's list)

- Seniors (60+, or women 45+) without a preference get a lower berth in sleeper classes.
- *Book only if confirmed berths are allotted* and *…at least one lower berth* are honoured: if they can't be met, nothing is held and the payment is refunded.

## 5. Cancellation and promotion

`releasePassenger` frees the berth or queue place, then moves the queues:

```
free berth → first RAC passenger becomes CNF (gets the berth)
           → first waitlisted passenger moves up to RAC
everyone behind moves up one place
```

The refund follows the slabs in [`fareService.js`](src/fareService.js):

| Ticket | When cancelled | Deduction |
|---|---|---|
| Confirmed | more than 48 h before departure | flat charge by class, plus GST on AC |
| Confirmed | 48–12 h before | 25% of the fare, at least the flat charge |
| Confirmed | 12–4 h before | 50% of the fare, at least the flat charge |
| Confirmed | less than 4 h before | not allowed (file a TDR) |
| Confirmed Tatkal | any time | no refund |
| RAC / waitlisted | up to 30 min before departure | ₹60 clerkage, plus GST on AC |

The money owed is announced to the payment module as the event `booking.refund-due`.

## 6. Chart preparation and quota release

![Chart preparation](diagrams/chart-preparation.png)

For each class of a departure ([`src/admin/adminTrainService.js`](src/admin/adminTrainService.js)):

1. Every quota except general is charted on its own berths. Each free berth goes to RAC first, then to the waiting list.
2. **Quota release:** berths those quotas did not sell move to the general quota.
3. The general quota is charted with them: RAC → CNF, WL → CNF, WL → RAC.
4. Anyone still waitlisted is dropped with a full refund.
5. `chart.prepared` publishes what happened to every ticket that was waitlisted when booked, which becomes training data for the forecasting model.

In the staff test run, one departure released 47 unsold quota berths to the
general quota, which confirmed 19 waitlisted passengers before the remaining
21 were dropped.

## 7. Booking lifecycle and rules

![Booking lifecycle](diagrams/booking-lifecycle.png)

| Rule | Where |
|---|---|
| booking opens 60 days ahead; the train must not have left | `bookingWindow` |
| Tatkal opens the day before; not in 1A | `bookingWindow` |
| at most 6 passengers (or the quota's limit), at most 2 infants | `bookingSchema`, `validatePassengers` |
| ladies quota = women only; senior quota = men 60+, women 45+ | `validatePassengers` |
| captcha on review; booking held 15 minutes for payment, then EXPIRED | `createBooking`, `refreshExpiry` |
| fare = distance slabs (telescoped after 500 km) + reservation + superfast + Tatkal + catering + 5% GST on AC | `fareService.passengerFare` |

## Code

```
src/
  quotaRules.js          quotas → buckets, remote locations, berth shares, RAC/WL limits, WL codes
  inventoryService.js    seat pools: availability, allotment, release and promotion, chart, quota release
  bookingService.js      validate, price, hold, confirm, cancel, PNR status
  fareService.js         fares, convenience fee, cancellation slabs
  trainService.js        timetable, generated trains, journeys, search
  paymentHooks.js        the reservation side of a payment (re-price, allot under a pool lock)
  admin/                 staff: booking search and cancel, train and inventory edits, chart preparation
  routes/                /api/meta /stations /trains /bookings /pnr, /internal (service-to-service)
tests/quotaRules.test.mjs
```

## Try it

```bash
# Which pool and waiting list a journey gets
curl -s "localhost:5050/api/trains/12951/availability?from=KOTA&to=NDLS&date=2026-10-20&classCode=3A&quota=GN" \
  | jq '.days[0].availability'
# e.g. { "type": "WL", "label": "RLWL3", "wlType": "RLWL", "quotaBucket": "RL-KOTA", "prediction": { ... } }
#   (or AVAILABLE-00nn — the bucket is always RL-KOTA for this journey)

npm run test:unit      # quota rules
npm run test:api       # end to end, including the six journeys above
```
