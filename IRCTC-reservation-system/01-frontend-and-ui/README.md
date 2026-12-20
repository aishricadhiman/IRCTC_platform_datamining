# 01 · Frontend and UI

The website: a React single-page app with two faces, the **passenger site**
(`/`) and the **staff console** (`/console`). It is the first step of the
workflow: everything a person does starts here and reaches the backend only
through `/api`.

![Passenger page flow](diagrams/page-flow.png)

## Technology

| Concern | Choice | Why |
|---|---|---|
| UI library | React 19 | Components and hooks; no class components |
| Build / dev server | Vite 8 | Instant reload; `/api` proxied to the backend so the browser never sees CORS |
| Routing | React Router 7 | Nested layouts (`/my-account/*`), route guards |
| Icons | lucide-react | Line icons, tree-shaken |
| Styling | Plain CSS with design tokens | No UI framework; every colour, size and radius is a variable in [`src/shared/styles/base.css`](src/shared/styles/base.css) |
| State | React context per concern | Auth, booking draft, reference data, language, toasts; no global store needed |
| Language | English + Hindi | [`src/shared/i18n/hi.js`](src/shared/i18n/hi.js), switched by `LanguageContext` |

## Look and feel

The passenger pages follow the layout and colours of the live IRCTC portal:
navy `#213d77` for structure, orange `#fb792b` for actions, Helvetica/Arial
text, the IRCTC header, search box and train list. The logos are original
stand-ins (an academic project must not use the official marks), and every page
carries the "not affiliated" notice. The staff console has its own dense,
data-first layout but takes the same colours through the `--brand`,
`--accent` and `--ink` aliases in `base.css`.

Status is always colour-coded the same way: green confirmed, amber RAC, red
waitlisted, grey cancelled (`availabilityTone` in
[`src/shared/utils/format.js`](src/shared/utils/format.js)). Like the real
portal, the train list shows the railway codes themselves (`AVAILABLE-0032`,
`RAC15`, `GNWL14`, `PQWL3`), coloured by status (`AvailabilityText` in
`shared/ui/Feedback.jsx`). Under a waitlisted date it adds the forecast:
"94% · High chance of confirmation" (`predictionText`). The PNR page's legend
explains each waiting list. (`availabilityParts` in `format.js`, which would turn
codes into words, is left over from the earlier design and is not used.)

> The older [`docs/DESIGN_BRIEF.md`](../docs/DESIGN_BRIEF.md) and the
> screenshots in `docs/screenshots/` describe the earlier "Junction" design,
> before the site was changed to follow IRCTC.

## Folder layout: one folder per step of the journey

```
src/
  main.jsx               providers (language → toasts → auth → reference data → booking draft), CSS order
  App.jsx                every route; the staff console is lazy-loaded
  passenger/
    01-search/           HomePage, SearchForm, StationInput
    02-train-results/    TrainListPage, TrainCard (availability + forecast %), FilterPanel, schedule
    03-sign-in/          LoginModal, RegisterPage, AuthContext, RequireAuth (route guard)
    04-booking/          PassengerDetailsPage, ReviewJourneyPage, BookingContext, fare/journey summary
    05-payment/          PaymentPage, MockGateway (simulated bank screens), RazorpayCheckout (real gateway)
    06-ticket/           ConfirmationPage, TicketView (boarding pass + reservation slip)
    07-manage-trips/     booking history, ticket, CancelTicketModal, PNR status, travellers, profile
  staff-console/         ConsoleApp, shell, 9 pages, drawers, hand-drawn SVG charts
  shared/
    api/                 client.js (transport) · services.js · adminServices.js (endpoints)
    context/ layout/ ui/ pages/ hooks/ i18n/ utils/ styles/
```

Each step folder has its own README with its route and files. A step may use
an earlier step's parts (the ticket view is reused in manage trips); anything
three or more steps need lives in `shared/`.

| Step | Route | Size |
|---|---|---|
| 01 Search | `/` | ~1 000 lines |
| 02 Train results | `/train-list`, `/train-schedule` | ~1 600 |
| 03 Sign in | login modal, `/register` | ~600 |
| 04 Booking | `/booking/passengers`, `/booking/review` | ~1 400 |
| 05 Payment | `/booking/payment/:bookingId` | ~500 |
| 06 Ticket | `/booking/confirmation/:bookingId` | ~500 |
| 07 Manage trips | `/my-account/*`, `/pnr-status` | ~1 650 |
| Staff console | `/console/*` | ~6 600 |

## How the UI talks to the backend

```
page / component
   └─ hooks/useApi.js            loading, error, retry state
        └─ api/services.js        one function per endpoint (trainsApi.search, bookingsApi.create, …)
             └─ api/client.js     fetch, JSON, Bearer token, error shape { code, message, details }
                  └─ /api  ──►  Vite proxy (dev) ──► monolith :5050  or  API gateway :5050
```

`services.js` and `adminServices.js` are the only files that know endpoints;
`client.js` is the only file that knows about HTTP. The UI therefore works
unchanged against the monolith or the microservices: the gateway answers the
same URLs with the same shapes (see
[03-monolith-and-microservices](../03-monolith-and-microservices/README.md)).

## What the UI shows from the other folders

| Feature on screen | Comes from |
|---|---|
| Availability per class, six-day outlook | reservation engine — [04](../04-reservation-quota-seat-allotment/README.md) |
| `GNWL / RLWL / PQWL / RSWL / TQWL` labels and the PNR legend | quota rules — [04](../04-reservation-quota-seat-allotment/README.md) |
| "72% · High chance of confirmation" under a waitlisted date | forecasting model — [02](../02-forecasting-model/README.md) |
| Payment method screens, success / failure | payment gateway — [07](../07-payment-gateway/README.md) |
| Staff dashboards, inventory grid per quota bucket, chart results | reservation + console services |

## Accessibility and responsiveness

- Search, results, booking and payment work at phone width; layouts collapse to fewer columns at 900 px and 600 px.
- Availability days are a `radiogroup`. Dialogs keep focus inside and close on Escape (`shared/ui/Modal.jsx` for passengers, `useFocusTrap` in the console).
- Form errors appear next to their field and name it; invalid fields are marked for screen readers.
- Colour is never the only signal: statuses also carry a word ("Waitlist", "RAC").

## Run and build

```bash
npm run install:all      # once: root and 01-frontend-and-ui dependencies
npm run dev              # monolith API :5050 + site :5173
npm run dev:micro        # microservices (needs Redis) + site :5173
npm run build            # production build → 01-frontend-and-ui/dist (served by :5050)
```

`.env.local` (copy [`.env.example`](.env.example)): `VITE_PROXY_TARGET` points
the dev proxy at another backend; `VITE_API_BASE_URL` sets the API address of
a deployed build.

Demo logins: `demo / Demo@1234` (passenger), `admin / Admin@1234`,
`counter1 / Counter@1234` (staff, at `/console`).

## Browser test

[`tests/ui.e2e.mjs`](tests/ui.e2e.mjs) (`npm run test:ui`, after `npm run build`)
drives Google Chrome through the site and fails on any failed check or
uncaught page error. It covers:

- the language alert and the search form, the train list, and the 6-day availability outlook;
- sign-in with captcha, saved travellers, review with captcha, payment, and the confirmation with its PNR;
- the public PNR enquiry and its GNWL/RLWL/PQWL/RSWL/TQWL legend, and the ticket in My bookings;
- a waitlisted date showing the model's chance (e.g. "GNWL2 · 94% · High chance of confirmation");
- the staff console: sign-in, overview, the inventory per quota bucket ("RL-KOTA · Remote location (KOTA)"), bookings, payments, reports and the audit log;
- three pages at 390 px phone width with no sideways scrolling.

| Run | Result |
|---|---|
| `npm run test:ui` (monolith, simulated gateway) | all checks pass |
| `UI_GATEWAY=razorpay npm run test:ui` (paying through Razorpay Checkout, local stand-in) | all checks pass |
| `APP_URL=… npm run test:ui` against the microservices gateway, and against it in Docker | all checks pass |

## Presentation

[`presentation/IRCTC-Frontend-and-UI.pptx`](presentation/IRCTC-Frontend-and-UI.pptx)
(15 slides, with speaker notes) and the same deck as
[`presentation/IRCTC-Frontend-and-UI.pdf`](presentation/IRCTC-Frontend-and-UI.pdf).
They cover the frontend only, with screenshots taken from the running site.
