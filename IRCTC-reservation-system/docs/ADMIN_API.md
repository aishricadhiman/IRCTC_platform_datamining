# Junction Console — staff API contract

Additions to the existing API (`docs/API_CONTRACT.md`). Everything here is
namespaced under `/api/admin` and requires a staff session.

## Roles

`users[].role` is one of `passenger` (default) | `staff` | `admin`.
`GET /api/auth/me` and the login response include `role`, so the frontend can
route a staff login to the console.

- `staff` — read everything; cancel bookings, refund, prepare charts, manage
  announcements, block users.
- `admin` — everything `staff` can do, plus train/inventory edits and settings.

Seeded accounts (development only):

| Username | Password | Role |
| --- | --- | --- |
| `admin` | `Admin@1234` | admin |
| `counter1` | `Counter@1234` | staff |

Non-staff tokens get `403 FORBIDDEN` from every `/api/admin` route.
Every state-changing admin call is written to the audit log with the actor,
action, target and a diff.

## Conventions

- Dates are `YYYY-MM-DD` in IST. Timestamps are ISO 8601.
- Money is in paise-free rupees (numbers, 2 dp max), same as the passenger API.
- Lists take `page` (1-based, default 1), `pageSize` (default 20, max 100),
  `sort` (`field:asc|desc`) and return
  `{ items: [...], page, pageSize, total, totalPages }`.
- Errors reuse the existing envelope: `{ error: { code, message, details } }`.

## Endpoints

### Overview

`GET /api/admin/overview?date=YYYY-MM-DD` (defaults to today)

```jsonc
{
  "date": "2026-09-16",
  "kpis": {
    "bookings":        { "value": 128, "deltaPct": 12.4 },
    "revenue":         { "value": 214350, "deltaPct": -3.1 },
    "passengers":      { "value": 311, "deltaPct": 8.0 },
    "cancellations":   { "value": 9,  "deltaPct": 0.0 },
    "refundsDue":      { "value": 4820, "count": 3 },
    "failedPayments":  { "value": 6, "deltaPct": 50 },
    "occupancyPct":    { "value": 82.3, "deltaPct": 1.2 },
    "waitlistedPax":   { "value": 47, "deltaPct": -6.0 }
  },
  "bookingsByHour":  [{ "hour": 0, "bookings": 2, "revenue": 3400 }, ...24],
  "revenueByClass":  [{ "classCode": "3A", "bookings": 40, "revenue": 92000 }, ...],
  "statusSplit":     [{ "status": "CNF", "passengers": 240 }, { "status": "RAC", ... }],
  "topRoutes":       [{ "from": "NDLS", "to": "BCT", "fromName": "New Delhi",
                        "toName": "Mumbai Central", "bookings": 18, "revenue": 41200 }],
  "alerts":          [{ "id": "a1", "severity": "warning", "title": "Chart not prepared",
                        "detail": "12951 NDLS→BCT departs in 6h", "action": "/console/trains/12951" }],
  "recentBookings":  [ /* same shape as the booking list item, latest 8 */ ]
}
```

`deltaPct` compares with the same window on the previous day.

### Bookings

`GET /api/admin/bookings`
Query: `q` (PNR, booking id, passenger name, username, mobile), `status`
(`CONFIRMED|PENDING|CANCELLED|FAILED|EXPIRED`), `trainNumber`, `from`, `to`
(journey-date range), `bookedFrom`, `bookedTo`, `classCode`, `quota`, `page`,
`pageSize`, `sort`.

List item:

```jsonc
{
  "id": "bk_9f2", "pnr": "4519382764", "status": "CONFIRMED",
  "trainNumber": "12951", "trainName": "Mumbai Rajdhani",
  "from": "NDLS", "to": "BCT", "journeyDate": "2026-09-22",
  "classCode": "3A", "quota": "GN",
  "passengers": 3, "cnf": 2, "rac": 1, "wl": 0,
  "amount": 7455, "paymentStatus": "PAID", "paymentMethod": "UPI",
  "user": { "id": "u_12", "username": "demo", "fullName": "Demo Passenger", "mobile": "9876543210" },
  "bookedAt": "2026-09-16T10:12:04.000Z", "chartPrepared": false
}
```

Response adds `summary: { bookings, passengers, amount, cancelled }` for the
current filter (not just the page).

`GET /api/admin/bookings/:idOrPnr` → the full booking (passenger API shape) plus
`user`, `payments[]`, `refunds[]`, `timeline[]` (booked / paid / cancelled /
chart events) and `permissions: { canCancel, canRefund }`.

`POST /api/admin/bookings/:idOrPnr/cancel/quote` → `{ passengerNos: [1,2] }`
returns the same refund preview the passenger API returns.

`POST /api/admin/bookings/:idOrPnr/cancel` → `{ passengerNos, reason }`
(`reason` required, min 3 chars). Applies the existing cancellation service, so
RAC/WL promotion still happens. Returns the updated booking.

`POST /api/admin/bookings/:idOrPnr/resend` → `{ channel: "email" | "sms" }`,
simulated; returns `{ sent: true, channel, to }`.

### Trains, schedules, inventory

`GET /api/admin/trains?q&page&pageSize` — list item:

```jsonc
{ "number": "12951", "name": "Mumbai Rajdhani", "type": "RAJDHANI",
  "from": "NDLS", "to": "BCT", "departure": "16:25", "arrival": "08:15",
  "runsOn": ["MON","TUE",...], "classes": ["1A","2A","3A"],
  "status": "RUNNING", "distanceKm": 1384,
  "next7": { "bookings": 82, "passengers": 210, "occupancyPct": 76.4 } }
```

`GET /api/admin/trains/:number` → `{ train, schedule: [...halts], classes: [...],
  inventory: [{ date, classCode, quota, quotaLabel, total, booked, rac, racTotal, wl, wlLimit, available, releasedAtChart, receivedAtChart, charted }],
  upcomingDates: ["2026-09-16", ...] }`

`PATCH /api/admin/trains/:number` (admin) — editable: `name`, `type`, `status`
(`RUNNING|CANCELLED|DIVERTED`), `remarks`, `pantry`, `runsOn`, `classes`.

`PATCH /api/admin/trains/:number/inventory` (admin) —
`{ date, classCode, quota, total, racSeats, wlLimit }`. `quota` is a quota or a
general-quota bucket of that train (`GN`, `RL-KOTA`, `PQ`, `RS`, `TQ`, …; `422
INVALID_QUOTA` otherwise). Rejects a `total` lower than seats already booked
(`422 INVENTORY_BELOW_BOOKED`).

`POST /api/admin/trains/:number/chart` — `{ date }`. Prepares the chart: charts
every other quota, releases their unsold berths to the general quota, then
charts the general quota (RAC → CNF, WL → CNF, WL → RAC), drops whoever is still
waitlisted with a full refund and marks the date charted. Returns
`{ promoted: { racToCnf: 4, wlToCnf: 19, wlToRac: 2, quotaReleased: 47 }, droppedWl: 21, waitlistOutcomes: 3 }`.

### Users

`GET /api/admin/users?q&status&page` — item:
`{ id, username, fullName, email, mobile, role, status, bookings, lastBookingAt, createdAt }`

`GET /api/admin/users/:id` → profile, `masterPassengers`, last 10 bookings,
lifetime `stats: { bookings, spent, cancelled }`.

`PATCH /api/admin/users/:id` — `{ status: "ACTIVE" | "BLOCKED", note }`
(blocking makes that user's next API call fail with `403 ACCOUNT_BLOCKED`);
admin may also set `role`.

### Payments and refunds

`GET /api/admin/payments?status&method&from&to&q&page` — item:
`{ id, bookingId, pnr, method, status (INITIATED|PAID|FAILED|REFUNDED),
   amount, refundAmount, gatewayRef, createdAt, completedAt, user: {...} }`

`GET /api/admin/payments/summary?from&to` →
`{ collected, refunded, net, failedCount, byMethod: [{ method, count, amount }] }`

`POST /api/admin/payments/:id/refund` — `{ amount, note }`. Only for cancelled
bookings with a pending refund; marks it settled and logs it.

### Reports

`GET /api/admin/reports/revenue?from&to&interval=day|week` →
`{ series: [{ bucket: "2026-09-10", bookings, revenue, refunds, net }], totals: {...} }`

`GET /api/admin/reports/occupancy?from&to&groupBy=route|class|train` →
`{ rows: [{ key, label, capacity, booked, occupancyPct, waitlisted }] }`

`GET /api/admin/reports/export?type=bookings|payments|occupancy&from&to` →
`text/csv` download with a `Content-Disposition` filename.

### Announcements

Passenger-facing alert strip content.

- `GET /api/announcements` — **public**, active ones only:
  `[{ id, severity: "info|warning|critical", message, messageHi, link }]`
- `GET /api/admin/announcements` — all, with `active`, `startsAt`, `endsAt`,
  `createdBy`, `updatedAt`
- `POST /api/admin/announcements` — `{ message, messageHi?, severity, link?,
  startsAt?, endsAt?, active? }`
- `PATCH /api/admin/announcements/:id`, `DELETE /api/admin/announcements/:id`

### Audit log

`GET /api/admin/audit?actor&action&from&to&page` →
`{ items: [{ id, at, actor: { id, username, role }, action, target, summary, meta }] }`

Actions logged: `BOOKING_CANCELLED`, `REFUND_SETTLED`, `TRAIN_UPDATED`,
`INVENTORY_UPDATED`, `CHART_PREPARED`, `USER_STATUS_CHANGED`, `USER_ROLE_CHANGED`,
`ANNOUNCEMENT_CREATED|UPDATED|DELETED`, `TICKET_RESENT`.

### Live activity

`GET /api/admin/live/activity?since=<seq>&limit=20` (staff) →
`{ seq, items: [{ seq, at, kind, ... }] }`, newest first. The console calls it when
the public stream (`GET /api/live`, see API_CONTRACT.md) sends an `activity`
notice with a `seq` it has not seen.

| kind | detail |
|---|---|
| `booking.confirmed` | `pnr, trainNumber, trainName, from, to, journeyDate, classCode, quota, passengers, cnf, rac, wl, amount, user` |
| `booking.cancelled` | `pnr, passengerNos, refundAmount, by` (`passenger` or `staff`), and for staff `actor, reason` |
| `payment.failed` | `trainNumber, classCode, amount, method, reason, user` |
| `staff` | any other audited action: `action, summary, target, meta, actor` |

The list is kept in memory (the latest 200). After a restart it starts from the
latest stored bookings and audit entries.
