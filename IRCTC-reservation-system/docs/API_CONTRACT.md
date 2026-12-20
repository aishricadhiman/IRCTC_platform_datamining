# IRCTC Clone — API Contract

This is the interface between the frontend and the backend. The frontend in `01-frontend-and-ui/` calls exactly these endpoints (all calls live in `01-frontend-and-ui/src/shared/api/services.js`). The reference backend implements all of them — as one process (`03-monolith-and-microservices/monolith`) or as services behind a gateway (`03-monolith-and-microservices/microservices`) — so the whole site works end to end.

**Backend team:** if your API follows this contract, the frontend works with it unchanged. If your routes or field names differ, you only need to change `01-frontend-and-ui/src/shared/api/services.js`, not the pages.

- [Conventions](#conventions)
- [Reference values](#reference-values)
- [Auth](#auth)
- [Stations & trains](#stations--trains)
- [Bookings](#bookings)
- [Payments](#payments)
- [PNR status](#pnr-status)
- [User profile & master list](#user-profile--master-list)
- [Booking flow sequence](#booking-flow-sequence)
- [Which page calls what](#which-page-calls-what)

---

## Conventions

| Topic | Rule |
| --- | --- |
| Base URL | `/api` (the frontend setting is `VITE_API_BASE_URL`) |
| Format | JSON request and response bodies, `Content-Type: application/json` |
| Auth | `Authorization: Bearer <token>` (JWT returned by login/register). Endpoints marked 🔒 require it. |
| Dates | `"YYYY-MM-DD"` strings, always Indian Standard Time |
| Times | `"HH:MM"` 24-hour strings, IST |
| Money | Rupees as numbers (`2846`, `23.6`) |
| Station codes | Upper case, e.g. `NDLS`, `MMCT` |
| Timestamps | ISO 8601 UTC strings (`createdAt`, `bookedAt`, ...) |

### Errors

Every error uses the same shape and a meaningful HTTP status:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Passenger name must be at least 3 characters",
    "details": [
      { "field": "passengers.0.name", "message": "Passenger name must be at least 3 characters" },
      { "field": "passengers.0.gender", "message": "Select gender" }
    ]
  }
}
```

- `message` is shown to the user as is.
- `details[].field` is a dot path into the request body. The frontend uses it to highlight the matching input (`passengers.0.name` marks the first passenger's name field).
- `401` with a token means the session expired: the frontend logs the user out and reopens the login dialog.

| Status | Typical codes |
| --- | --- |
| 400 | `BAD_REQUEST`, `INVALID_JSON` |
| 401 | `UNAUTHORIZED`, `SESSION_EXPIRED` |
| 404 | `NOT_FOUND` |
| 409 | `CONFLICT` (duplicate username/email, payment already done) |
| 422 | `VALIDATION_ERROR`, `INVALID_CAPTCHA`, `CAPTCHA_EXPIRED`, `PAST_DATE`, `ARP_EXCEEDED`, `TATKAL_NOT_OPEN`, `NOT_RUNNING`, `CLASS_NOT_AVAILABLE`, `NO_AVAILABILITY`, `BOOKING_EXPIRED`, `INVALID_OTP`, `CANCELLATION_NOT_ALLOWED`, `INVALID_PNR` |
| 500 | `INTERNAL_ERROR` |

---

## Reference values

`GET /api/meta` returns these values. The frontend has the same defaults built in and switches to the server's values when this endpoint exists.

| Name | Values |
| --- | --- |
| `classCode` | `1A` AC First Class, `EC` Exec. Chair Car, `2A` AC 2 Tier, `3A` AC 3 Tier, `3E` AC 3 Economy, `CC` AC Chair Car, `SL` Sleeper, `2S` Second Sitting |
| `quota` | `GN` General, `LD` Ladies, `SS` Lower Berth/Sr. Citizen, `HP` Person with Disability, `TQ` Tatkal, `PT` Premium Tatkal |
| `berthPreference` | `LB` Lower, `MB` Middle, `UB` Upper, `SL` Side Lower, `SU` Side Upper, `WS` Window Side (chair cars) |
| `foodChoice` | `VEG`, `NON_VEG`, `JAIN`, `VEG_DIABETIC`, `NON_VEG_DIABETIC`, `NO_FOOD` (required only for trains with catering) |
| `gender` | `M`, `F`, `T` |
| `paymentMethod` | `UPI`, `CARD`, `NETBANKING`, `WALLET` |
| `trainType` | `RAJDHANI`, `SHATABDI`, `VANDE_BHARAT`, `TEJAS`, `DURONTO`, `HUMSAFAR`, `GARIB_RATH`, `JAN_SHATABDI`, `SUPERFAST`, `MAIL_EXPRESS` |

### Availability object

Returned for every train/class/date:

```json
{ "type": "AVAILABLE", "label": "AVAILABLE-0192", "count": 192, "bookable": true, "quotaBucket": "GN" }
{ "type": "RAC", "label": "RAC21", "position": 21, "bookable": true, "quotaBucket": "GN" }
{ "type": "WL", "label": "GNWL38", "wlType": "GNWL", "position": 38, "bookable": true, "quotaBucket": "GN",
  "prediction": { "probability": 0.41, "percent": 41, "level": "MEDIUM", "label": "Probable", "model": "wl-20260930-214246" } }
{ "type": "WL", "label": "RLWL3", "wlType": "RLWL", "position": 3, "bookable": true, "quotaBucket": "RL-KOTA", "prediction": { ... } }
{ "type": "REGRET", "label": "REGRET/WL", "bookable": false, "quotaBucket": "PQ" }
{ "type": "TATKAL_NOT_OPEN", "label": "TATKAL OPENS ON 2026-09-20", "bookable": false }
{ "type": "TRAIN_CANCELLED", "label": "TRAIN CANCELLED", "bookable": false }
```

`TRAIN_CANCELLED` appears on every date while staff have set the train's status to CANCELLED in the console; `POST /api/bookings` refuses it with the same code. Search results carry the train's `trainStatus` (`RUNNING`, `CANCELLED` or `DIVERTED`) and `trainRemarks`.

The frontend colours by `type` (green / amber / red / grey) and enables **Book Now** only when `bookable` is true.

`quotaBucket` is the pool the journey books from. For the general quota it depends on the boarding and alighting stations: `GN`, `RL-<station>` (remote location), `PQ` (pooled) or `RS` (road-side), which give the waiting lists GNWL, RLWL, PQWL and RSWL (rules in `04-reservation-quota-seat-allotment/README.md`). `prediction` is the forecasting model's chance of a confirmed berth by chart time (`02-forecasting-model/README.md`). Bookings carry the same `quotaBucket`, `quotaBucketLabel` and `wlType`.

### Forecast

`POST /api/forecast/waitlist` — `{ wlType, position, poolSize, racTotal, daysAhead, classCode, weekend }` → `{ input, prediction, factors }`. `GET /api/forecast/model` — the model card. Staff: `GET /api/forecast/observations`; admin: `POST /api/forecast/retrain`.

### Passenger status object

```json
{ "status": "CNF", "coach": "B4", "berth": 68, "berthType": "LB", "label": "CNF/B4/68/LOWER" }
{ "status": "RAC", "position": 5, "label": "RAC/5" }
{ "status": "WL", "position": 12, "label": "GNWL/12" }     (or RLWL/…, PQWL/…, RSWL/…, TQWL/… by the booking's pool)
{ "status": "CAN", "label": "CAN" }
```

---

## Auth

### `GET /api/auth/captcha`

Returns a new captcha image. Each captcha is valid for 5 minutes and can be checked only once.

```json
{ "captchaId": "58e80810-bfa3-...", "image": "data:image/svg+xml;base64,PHN2Zy...", "expiresInSeconds": 300 }
```

> The reference backend adds `"answer"` only when started with `CAPTCHA_DEBUG=1` (used by automated tests and the demo recorder). Never enable it in production.

### `GET /api/auth/check-username?username=ravi_k`

```json
{ "username": "ravi_k", "available": true }
```

### `POST /api/auth/register`

```json
{
  "username": "ravi_k",
  "password": "Travel@2026",
  "fullName": "Ravi Kumar",
  "email": "ravi@example.com",
  "mobile": "9876501234",
  "gender": "M",
  "dob": "2001-05-20",
  "occupation": "Student",
  "nationality": "India",
  "address": { "line1": "4-12, College Road", "city": "Hyderabad", "state": "Telangana", "pincode": "500001" },
  "captchaId": "…",
  "captchaText": "DU6CM"
}
```

Rules: username 3–35 characters (letters, digits, `_`); password 8–15 characters with at least one uppercase letter, one lowercase letter and one digit; user must be 18 or older; mobile has 10 digits starting 6–9; PIN code has 6 digits.

**201** → `{ "token": "<jwt>", "user": User }` (the user is logged in straight away)
**409** when the username, email or mobile is already registered.

### `POST /api/auth/login`

```json
{ "username": "demo", "password": "Demo@1234", "captchaId": "…", "captchaText": "DU6CM" }
```

**200** →

```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": "2a84389a-...",
    "username": "demo",
    "fullName": "Priya Sharma",
    "email": "demo@irctc-clone.dev",
    "mobile": "9876543210",
    "gender": "F",
    "dob": "1996-04-12",
    "occupation": "Private Sector",
    "nationality": "India",
    "address": { "line1": "21, Janpath Road", "city": "New Delhi", "state": "Delhi", "pincode": "110001" },
    "createdAt": "2026-09-13T08:18:45.158Z",
    "lastLoginAt": "2026-09-13T08:19:54.552Z"
  }
}
```

**401** `Invalid username or password.` · **422** `INVALID_CAPTCHA` / `CAPTCHA_EXPIRED`

### `GET /api/auth/me` 🔒

`{ "user": User }`. The frontend calls this on page load to restore the session from the saved token.

### `POST /api/auth/logout`

**204**. Tokens are stateless, so the client simply discards its token.

### `POST /api/auth/forgot-password`

`{ "username": "demo", "email": "demo@irctc-clone.dev" }` → `{ "message": "If the details match our records, a password reset link has been sent..." }`

---

## Stations & trains

### `GET /api/stations?q=secun&limit=10`

Matches station code first, then the start of the name or city, then any part of the name.

```json
{ "stations": [ { "code": "SC", "name": "SECUNDERABAD JN", "city": "Hyderabad", "state": "Telangana" } ] }
```

### `GET /api/trains/search`

| Query | Required | Example |
| --- | --- | --- |
| `from`, `to` | yes | `NDLS`, `BSB` |
| `date` | yes | `2026-09-28` (today up to +60 days) |
| `classCode` | no | `ALL` (default) or a class code |
| `quota` | no | `GN` (default) |
| `flexible` | no | `true` also shows trains that run within ±3 days |

```json
{
  "from": "NDLS", "to": "BSB", "date": "2026-09-28", "classCode": "ALL", "quota": "GN", "count": 2,
  "trains": [
    {
      "trainNumber": "22436",
      "trainName": "NDLS BSB VANDE BHARAT",
      "trainType": "VANDE_BHARAT",
      "trainTypeLabel": "Vande Bharat",
      "classes": ["EC", "CC"],
      "pantry": true,
      "from": { "code": "NDLS", "name": "NEW DELHI", "city": "New Delhi" },
      "to": { "code": "BSB", "name": "VARANASI JN", "city": "Varanasi" },
      "source": { "code": "NDLS", "name": "NEW DELHI", "city": "New Delhi" },
      "destination": { "code": "BSB", "name": "VARANASI JN", "city": "Varanasi" },
      "departureDate": "2026-09-28", "departureTime": "06:00",
      "arrivalDate": "2026-09-28", "arrivalTime": "14:00",
      "duration": 480,
      "distance": 821,
      "halts": 2,
      "runDate": "2026-09-28",
      "runsOn": [true, false, true, true, false, true, true],
      "runsOnDate": true,
      "alternateDate": false,
      "classAvailability": [
        { "classCode": "EC", "classLabel": "Exec. Chair Car (EC)", "availability": { "type": "AVAILABLE", "label": "AVAILABLE-0044", "count": 44, "bookable": true }, "fare": 3025 },
        { "classCode": "CC", "classLabel": "AC Chair car (CC)", "availability": { "type": "WL", "label": "GNWL12", "position": 12, "bookable": true }, "fare": 1680 }
      ]
    }
  ]
}
```

- `duration` is in minutes and `distance` in km.
- `runsOn` has 7 booleans indexed by weekday, **0 = Sunday**, counted for the boarding station.
- `fare` is the all-inclusive fare for one adult.

### `GET /api/trains/:trainNumber/availability`

Query: `from`, `to`, `date`, `classCode`, `quota`, `days` (default 6). Returns the next `days` dates on which the train runs, starting at `date`.

```json
{
  "trainNumber": "12951", "trainName": "MUMBAI RAJDHANI",
  "classCode": "3A", "classLabel": "AC 3 Tier (3A)", "quota": "GN", "quotaLabel": "GENERAL",
  "from": { "code": "MMCT", "name": "MUMBAI CENTRAL", "city": "Mumbai" },
  "to": { "code": "NDLS", "name": "NEW DELHI", "city": "New Delhi" },
  "distance": 1449, "duration": 932,
  "fare": { "baseFare": 2275, "reservationCharge": 40, "superfastCharge": 45, "tatkalCharge": 0, "cateringCharge": 350, "gst": 136, "total": 2846 },
  "days": [
    { "date": "2026-09-28", "departureTime": "17:00", "arrivalDate": "2026-09-29", "availability": { "type": "RAC", "label": "RAC21", "position": 21, "bookable": true } },
    { "date": "2026-09-29", "departureTime": "17:00", "arrivalDate": "2026-09-30", "availability": { "type": "AVAILABLE", "label": "AVAILABLE-0182", "count": 182, "bookable": true } }
  ]
}
```

### `GET /api/trains/:trainNumber/schedule`

```json
{
  "trainNumber": "22436", "trainName": "NDLS BSB VANDE BHARAT", "trainType": "VANDE_BHARAT", "trainTypeLabel": "Vande Bharat",
  "classes": ["EC", "CC"], "pantry": true, "runsOn": [true, false, true, true, false, true, true],
  "source": { "code": "NDLS", "name": "NEW DELHI", "city": "New Delhi" },
  "destination": { "code": "BSB", "name": "VARANASI JN", "city": "Varanasi" },
  "stops": [
    { "seq": 1, "code": "NDLS", "name": "NEW DELHI", "city": "New Delhi", "arrival": null, "departure": "06:00", "haltMinutes": null, "day": 1, "distance": 0 },
    { "seq": 2, "code": "CNB", "name": "KANPUR CENTRAL", "city": "Kanpur", "arrival": "10:08", "departure": "10:10", "haltMinutes": 2, "day": 1, "distance": 464 },
    { "seq": 4, "code": "BSB", "name": "VARANASI JN", "city": "Varanasi", "arrival": "14:00", "departure": null, "haltMinutes": null, "day": 1, "distance": 821 }
  ]
}
```

### `GET /api/trains/:trainNumber/running-status?date=YYYY-MM-DD`

Where a run is now ("Track your train"). `date` is the day the train leaves its origin; without it the run on the move, else the next one, is used. Positions are **simulated** from the timetable with a seeded delay per train and date (`04-reservation-quota-seat-allotment/src/runningStatusService.js`), not NTES data. Times are epoch milliseconds.

```json
{
  "trainNumber": "12434", "trainName": "CHENNAI RAJDHANI", "trainTypeLabel": "Rajdhani", "trainStatus": "RUNNING", "remarks": null,
  "source": { "code": "NZM", "name": "HAZRAT NIZAMUDDIN" }, "destination": { "code": "MAS", "name": "MGR CHENNAI CTL" },
  "totalDistance": 2236, "runDate": "2026-09-30", "runs": [{ "runDate": "2026-09-25" }, { "runDate": "2026-09-30" }, { "runDate": "2026-10-02" }],
  "serverTime": 1790845539000, "simulated": true,
  "position": { "state": "RUNNING", "index": 13, "fraction": 0.62, "delay": 5, "distance": 1686, "speedKmph": 70 },
  "stops": [
    { "seq": 1, "code": "NZM", "name": "HAZRAT NIZAMUDDIN", "distance": 0, "day": 1, "platform": 1, "haltMinutes": null,
      "scheduledArrival": null, "scheduledDeparture": 1790762700000, "expectedArrival": null, "expectedDeparture": 1790763000000,
      "arrivalDelay": null, "departureDelay": 5 }
  ]
}
```

`position.state` is `NOT_STARTED`, `RUNNING` (between `stops[index]` and `stops[index + 1]`, `fraction` of the way), `AT_STATION`, `ARRIVED` or `CANCELLED`. The website recomputes the position every second from the expected times.

### `GET /api/trains/running-now?limit=8`

Trains between their first departure and last arrival right now: `{ serverTime, trains: [{ trainNumber, trainName, trainTypeLabel, runDate, source, destination, state, delayMinutes, at, next, progressPct }] }`.

### `GET /api/trains?q=rajdhani&limit=10`

Train number/name autocomplete (used on the Train Schedule page).

```json
{ "trains": [ { "trainNumber": "12301", "trainName": "HOWRAH RAJDHANI", "trainTypeLabel": "Rajdhani", "source": { "code": "HWH", "name": "HOWRAH JN", "city": "Kolkata" }, "destination": { "code": "NDLS", "name": "NEW DELHI", "city": "New Delhi" } } ] }
```

---

## Bookings

### Booking request body

`POST /bookings/quote` and `POST /bookings` take the same body (the second one also needs the captcha):

```json
{
  "trainNumber": "12951",
  "from": "MMCT",
  "to": "NDLS",
  "date": "2026-09-28",
  "classCode": "3A",
  "quota": "GN",
  "boardingStation": "MMCT",
  "passengers": [
    { "name": "Asha Verma", "age": 34, "gender": "F", "nationality": "India", "berthPreference": "LB", "foodChoice": "VEG" }
  ],
  "infants": [ { "name": "Baby Verma", "age": 1, "gender": "F" } ],
  "contact": { "mobile": "9876543210", "email": "asha@example.com" },
  "preferences": { "autoUpgrade": true, "confirmBerthsOnly": false, "lowerBerthOnly": false },
  "travelInsurance": true,
  "paymentMethod": "UPI",
  "captchaId": "…",
  "captchaText": "…"
}
```

Validation rules enforced by the reference backend:

- 1–6 passengers (Tatkal/Premium Tatkal: max 4, Senior Citizen/Disability quota: max 2), up to 2 infants.
- Passenger name 3–16 letters; age 5–125 (children under 5 are infants, travelling free without a berth).
- `foodChoice` is required on trains with catering (Rajdhani, Shatabdi, Vande Bharat, Tejas, Duronto).
- Ladies quota: female passengers only. Senior Citizen quota: men 60+, women 45+.
- Date from today up to 60 days ahead; Tatkal opens one day before the journey and is not available in 1A.
- `boardingStation` must be on the route between `from` (inclusive) and `to` (exclusive).

### `POST /api/bookings/quote` 🔒

Validates the request and prices it. Nothing is saved.

```json
{
  "train": { "number": "12951", "name": "MUMBAI RAJDHANI", "type": "RAJDHANI", "typeLabel": "Rajdhani" },
  "journey": {
    "from": { "code": "MMCT", "name": "MUMBAI CENTRAL" }, "to": { "code": "NDLS", "name": "NEW DELHI" },
    "boarding": { "code": "MMCT", "name": "MUMBAI CENTRAL", "date": "2026-09-28", "time": "17:00" },
    "departureDate": "2026-09-28", "departureTime": "17:00", "arrivalDate": "2026-09-29", "arrivalTime": "08:32",
    "duration": 932, "distance": 1449, "runDate": "2026-09-28"
  },
  "classCode": "3A", "classLabel": "AC 3 Tier (3A)", "quota": "GN", "quotaLabel": "GENERAL",
  "availability": { "type": "AVAILABLE", "label": "AVAILABLE-0192", "count": 192, "bookable": true },
  "fare": {
    "perPassenger": [ { "baseFare": 2275, "reservationCharge": 40, "superfastCharge": 45, "tatkalCharge": 0, "cateringCharge": 350, "gst": 136, "total": 2846 } ],
    "baseFare": 2275, "reservationCharge": 40, "superfastCharge": 45, "tatkalCharge": 0, "cateringCharge": 350, "gst": 136,
    "ticketFare": 2846,
    "convenienceFee": 23.6,
    "travelInsurance": 0.45,
    "totalAmount": 2870.05,
    "currency": "INR"
  }
}
```

### `POST /api/bookings` 🔒

Validates the captcha and creates a booking with status `PENDING_PAYMENT`, held for 15 minutes. Berths are allotted only after payment succeeds.

**201** → `{ "booking": Booking }`

### Booking object

```json
{
  "id": "cf6c7827-0d37-48c3-b590-37617c37c50f",
  "pnr": "1318225792",
  "transactionId": "157629892652",
  "status": "BOOKED",
  "statusLabel": "Booked",
  "failureReason": null,
  "createdAt": "2026-09-13T08:19:54.595Z",
  "expiresAt": "2026-09-13T08:34:54.595Z",
  "bookedAt": "2026-09-13T08:19:54.599Z",
  "train": { "number": "12951", "name": "MUMBAI RAJDHANI", "type": "RAJDHANI", "typeLabel": "Rajdhani" },
  "journey": { "…": "same shape as in the quote" },
  "classCode": "3A", "classLabel": "AC 3 Tier (3A)", "quota": "GN", "quotaLabel": "GENERAL",
  "passengers": [
    {
      "no": 1, "name": "ASHA VERMA", "age": 34, "gender": "F", "genderLabel": "Female", "nationality": "India",
      "berthPreference": "LB", "berthPreferenceLabel": "LOWER", "foodChoice": "VEG", "foodChoiceLabel": "Veg",
      "fare": 2846, "fareBreakup": { "baseFare": 2275, "…": "…", "total": 2846 },
      "bookingStatus": { "status": "CNF", "coach": "B1", "berth": 33, "berthType": "LB", "label": "CNF/B1/33/LOWER" },
      "currentStatus": { "status": "CNF", "coach": "B1", "berth": 33, "berthType": "LB", "label": "CNF/B1/33/LOWER" },
      "cancelled": false, "refund": 0
    }
  ],
  "infants": [],
  "contact": { "mobile": "9876543210", "email": "asha@example.com" },
  "preferences": { "autoUpgrade": true, "confirmBerthsOnly": false, "lowerBerthOnly": false },
  "travelInsurance": true,
  "paymentMethod": "UPI", "paymentMethodLabel": "BHIM / UPI",
  "fare": { "ticketFare": 2846, "convenienceFee": 23.6, "travelInsurance": 0.45, "totalAmount": 2870.05, "…": "…" },
  "cancellations": [],
  "refundTotal": 0,
  "availabilityAtBooking": "AVAILABLE-0192",
  "chartStatus": "CHART NOT PREPARED",
  "journeyState": "UPCOMING",
  "canCancel": true,
  "payment": { "id": "80e7175f-...", "reference": "IPAY7983718702", "method": "UPI", "methodLabel": "BHIM / UPI", "amount": 2870.05, "status": "SUCCESS", "message": "Payment successful", "createdAt": "…", "completedAt": "…" }
}
```

| `status` | Meaning |
| --- | --- |
| `PENDING_PAYMENT` | Created, waiting for payment (until `expiresAt`) |
| `PAYMENT_FAILED` | Last payment attempt failed; can retry until `expiresAt` |
| `BOOKED` | Paid, PNR generated, berths/RAC/WL allotted |
| `PARTIALLY_CANCELLED` | Some passengers cancelled |
| `CANCELLED` | All passengers cancelled |
| `FAILED` | Paid, but berths could not be allotted (for example "confirm berths only"); amount refunded |
| `EXPIRED` | Not paid in time |

- `journeyState`: `UPCOMING` or `COMPLETED`.
- `chartStatus` changes to `CHART PREPARED` 8 hours before departure.

### `GET /api/bookings` 🔒

`{ "bookings": [Booking, ...] }`, newest first. The frontend groups them into Upcoming / Completed / Cancelled / Pending-Failed tabs.

### `GET /api/bookings/:idOrPnr` 🔒

`{ "booking": Booking }`. Accepts either the booking `id` or the 10-digit PNR, and returns only the logged-in user's own bookings.

### `POST /api/bookings/:idOrPnr/cancel/quote` 🔒

Body `{ "passengerNos": [1, 2] }`. Shows the refund before the user confirms.

```json
{
  "pnr": "1318225792",
  "passengers": [
    { "no": 1, "name": "ASHA VERMA", "currentStatus": "CNF/B1/33/LOWER", "fare": 2846, "charge": 189, "refund": 2657, "rule": "Flat cancellation charge of ₹189 (more than 48 hours before departure)" }
  ],
  "totalFare": 2846, "totalCharges": 189, "totalRefund": 2657,
  "hoursToDeparture": 363.2,
  "note": "Convenience fee and travel insurance premium are non-refundable."
}
```

Refund rules:

| Ticket | When | Deduction |
| --- | --- | --- |
| Confirmed | More than 48 hours before departure | Flat per passenger: 1A/EC ₹240, 2A ₹200, 3A/CC/3E ₹180, SL ₹120, 2S ₹60 (+5% GST on AC) |
| Confirmed | 48–12 hours before | 25% of fare (at least the flat charge) |
| Confirmed | 12–4 hours before | 50% of fare (at least the flat charge) |
| Confirmed | Less than 4 hours before | Not allowed (TDR) |
| Confirmed Tatkal | Any time | No refund |
| RAC / Waitlisted | Up to 30 minutes before | ₹60 clerkage (+GST on AC) |

### `POST /api/bookings/:idOrPnr/cancel` 🔒

Same body. Cancels the passengers, refunds them, and **promotes RAC/waitlisted passengers** on the same train (RAC → CNF, WL → RAC).

```json
{
  "cancellation": { "id": "CAN123456789", "passengerNos": [1], "charges": 189, "refundAmount": 2657, "cancelledAt": "…", "refundStatus": "REFUND PROCESSED", "refundMode": "Original payment source (BHIM / UPI)" },
  "booking": { "…": "updated Booking" }
}
```

---

## Payments

The reference backend simulates a payment gateway (IRCTC iPay). A real integration would redirect to the bank and confirm the payment through a server-to-server callback; the frontend screens stay the same.

### `POST /api/payments/initiate` 🔒

```json
{ "bookingId": "cf6c7827-...", "method": "CARD" }
```

The convenience fee is recalculated for the chosen method (UPI: ₹11.80 non-AC / ₹23.60 AC; other methods: ₹17.70 / ₹35.40).

**201** →

```json
{
  "payment": { "id": "80e7175f-...", "reference": "IPAY7983718702", "bookingId": "cf6c7827-...", "method": "CARD", "methodLabel": "Credit / Debit Card", "amount": 2881.85, "status": "INITIATED", "message": null, "createdAt": "…", "completedAt": null },
  "booking": { "…": "Booking with updated fare" }
}
```

### `POST /api/payments/:paymentId/complete` 🔒

```json
{ "outcome": "SUCCESS", "otp": "123456" }
{ "outcome": "SUCCESS", "upiId": "asha@okaxis" }
{ "outcome": "FAILURE" }
```

- `CARD`, `NETBANKING` and `WALLET` need a 6-digit `otp` (the demo accepts any 6 digits).
- On success the backend allots berths and generates the PNR.

**200** → `{ "payment": Payment, "booking": Booking }`

| `payment.status` | `booking.status` | What the frontend does |
| --- | --- | --- |
| `SUCCESS` | `BOOKED` | Opens the confirmation / e-ticket page |
| `FAILED` | `PAYMENT_FAILED` | Shows "Retry Payment" |
| `REFUNDED` | `FAILED` | Shows `booking.failureReason` |

---

## PNR status

### `GET /api/pnr/:pnr` (public, no login)

`journey.runDate` (the day the train leaves its origin) links the PNR to `running-status`.

Passenger names are not included.

```json
{
  "pnr": "1318225792",
  "ticketStatus": "Booked",
  "train": { "number": "12951", "name": "MUMBAI RAJDHANI", "type": "RAJDHANI", "typeLabel": "Rajdhani" },
  "journey": {
    "from": { "code": "MMCT", "name": "MUMBAI CENTRAL" }, "to": { "code": "NDLS", "name": "NEW DELHI" },
    "boarding": { "code": "MMCT", "name": "MUMBAI CENTRAL", "date": "2026-09-28", "time": "17:00" },
    "departureDate": "2026-09-28", "departureTime": "17:00", "arrivalDate": "2026-09-29", "arrivalTime": "08:32",
    "distance": 1449, "duration": 932
  },
  "classCode": "3A", "classLabel": "AC 3 Tier (3A)", "quota": "GN", "quotaLabel": "GENERAL",
  "chartStatus": "CHART NOT PREPARED",
  "bookingFare": 2846,
  "passengers": [ { "no": 1, "bookingStatus": "RAC/21", "currentStatus": "CNF/B2/41/SIDE LOWER" } ],
  "infants": 0
}
```

**422** `INVALID_PNR` for anything other than 10 digits · **404** when not found.

---

## Live updates

### `GET /api/live?pnr=1234567890` (public, Server-Sent Events)

A stream that stays open. Each message is one `data:` line of JSON with a `type`:

| type | fields | sent when |
|---|---|---|
| `hello` | `serverTime`, `seq` | on every (re)connect |
| `seats` | `trainNumber`, `runDate`, `classCode?` | a booking, cancellation, chart or quota edit changed seats on that run |
| `announcements` | — | staff published, edited, hid or deleted a notice |
| `train` | `trainNumber`, `status?` | staff changed the train (status, name, days, classes) |
| `pnr` | `pnr` | only to a stream opened with that `?pnr=` (up to 10, comma separated): cancellation, promotion, chart |
| `activity` | `seq`, `kind` | anything for the console's live feed (detail: `GET /api/admin/live/activity`, staff) |

Notices say what changed, never who or how much; pages fetch the data they show again when a notice concerns them. Browsers reconnect by themselves (`retry: 3000`); a keep-alive comment is sent every 20 s.

## User profile & master list

| Method & path | Body | Response |
| --- | --- | --- |
| `GET /api/users/me` 🔒 | — | `{ "user": User }` |
| `PATCH /api/users/me` 🔒 | Any of `fullName, email, mobile, gender, dob, occupation, nationality, address` | `{ "user": User }` |
| `POST /api/users/me/password` 🔒 | `{ "currentPassword", "newPassword" }` | `{ "message": "Password changed successfully." }` |
| `GET /api/users/me/master-passengers` 🔒 | — | `{ "passengers": [MasterPassenger] }` |
| `POST /api/users/me/master-passengers` 🔒 | `{ "name", "age", "gender", "berthPreference?", "foodChoice?" }` | **201** `{ "passenger": MasterPassenger }` |
| `PUT /api/users/me/master-passengers/:id` 🔒 | same as POST | `{ "passenger": MasterPassenger }` |
| `DELETE /api/users/me/master-passengers/:id` 🔒 | — | **204** |

`MasterPassenger`:
`{ "id": "10248d25-...", "name": "PRIYA SHARMA", "age": 29, "gender": "F", "berthPreference": "LB", "foodChoice": "VEG", "nationality": "India", "createdAt": "…" }`

---

## Booking flow sequence

```mermaid
sequenceDiagram
  participant U as User
  participant F as Frontend (React)
  participant B as Backend API
  U->>F: Search NDLS → MMCT, date
  F->>B: GET /trains/search
  U->>F: Pick class, date → Book Now
  F->>B: GET /trains/:no/availability
  F->>B: POST /auth/login (if needed, with captcha)
  U->>F: Passenger details → Continue
  F->>B: POST /bookings/quote
  U->>F: Review journey + captcha → Continue
  F->>B: POST /bookings  (status PENDING_PAYMENT)
  U->>F: Choose payment method → Pay
  F->>B: POST /payments/initiate
  U->>F: Approve on gateway (UPI / OTP)
  F->>B: POST /payments/:id/complete
  B-->>F: booking BOOKED + PNR + berths
  F->>U: Confirmation page with e-ticket (ERS)
```

---

## Which page calls what

| Page (route) | Endpoints |
| --- | --- |
| Home `/` | `GET /stations` (autocomplete), `GET /meta` |
| Train list `/train-list` | `GET /trains/search`, `GET /trains/:no/availability`, `GET /trains/:no/schedule` |
| Login dialog | `GET /auth/captcha`, `POST /auth/login`, `POST /auth/forgot-password` |
| Register `/register` | `GET /auth/check-username`, `GET /auth/captcha`, `POST /auth/register` |
| Passenger details `/booking/passengers` | `GET /users/me/master-passengers`, `GET /trains/:no/schedule`, `POST /bookings/quote` |
| Review journey `/booking/review` | `GET /auth/captcha`, `POST /bookings` |
| Payment `/booking/payment/:id` | `GET /bookings/:id`, `POST /payments/initiate`, `POST /payments/:id/complete` |
| Confirmation `/booking/confirmation/:id` | `GET /bookings/:id` |
| My bookings `/my-account/bookings` | `GET /bookings`, `POST /bookings/:pnr/cancel/quote`, `POST /bookings/:pnr/cancel` |
| Ticket `/my-account/bookings/:pnr` | `GET /bookings/:pnr` (+ cancel endpoints) |
| Master list `/my-account/master-list` | master passenger CRUD |
| Profile / change password | `PATCH /users/me`, `POST /users/me/password` |
| PNR enquiry `/pnr-status` | `GET /pnr/:pnr` |
| Train schedule `/train-schedule` | `GET /trains?q=`, `GET /trains/:no/schedule` |
