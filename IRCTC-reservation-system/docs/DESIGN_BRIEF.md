# Junction — design brief

The first version of this project copied the IRCTC portal pixel for pixel. The
feedback was fair: copying a layout is not design work, and the portal's layout
is not good for either of the two people who actually use this system — the
passenger in a hurry and the reservation staff behind the counter.

This version is an **original product design** for the same railway reservation
domain, with two surfaces:

| Surface | Who | Where |
| --- | --- | --- |
| **Junction** | passengers | `/` |
| **Junction Console** | reservation / operations staff | `/console` |

## The two users

**Passenger.** Opens the site with one job: get a seat on a train on a date.
Everything else (schedules, PNR, refunds) is a follow-up to a booking they
already made. So: one search, results that answer "can I get a berth and what
does it cost", and a checkout that never makes them re-enter what the system
already knows.

**Staff.** Sits with the system all day, on a wide screen, doing repetitive
work: find a booking, cancel and refund it, check why a payment failed, adjust
a quota, prepare a chart, see whether today is on track. So: dense tables,
keyboard-first search, filters that persist, every row one click from the
detail, and destructive actions that show their consequence before they run.

## Design decisions

1. **Nothing is decorative.** No hero photograph, no marketing tiles, no
   flights/hotels/holidays cross-sell. Screen space goes to the search, the
   results and the traveller's own trips.
2. **One brand hue.** Petrol teal for actions and wayfinding. Green, amber and
   red are reserved for booking status (CNF / RAC / WL) so a colour always
   means the same thing. Marigold appears only as an accent.
3. **Data is set in mono.** Times, PNRs, fares, coach and berth numbers use IBM
   Plex Mono with tabular figures: they align in columns and never read as prose.
4. **Progressive disclosure.** The search form shows four fields; quotas,
   concessions and flexible dates live behind "More options". The train row
   shows what is available; the fare break-up and six-day outlook expand in place.
5. **The journey is always visible.** From results to ticket, a compact journey
   bar (from → to, date, class, passengers) stays pinned, so the user never
   loses the thread mid-checkout.
6. **State before decoration.** Every list has a real empty state, a loading
   skeleton and an error state with a retry.
7. **Status is legible at a glance.** Availability is a chip with a colour, a
   word and a number — never a colour alone (accessibility), never a raw
   backend code like `AVAILABLE-0023`.

## Visual language

Tokens live in `frontend/src/shared/styles/base.css`. Use the variables, not raw values.

- **Type** — Plus Jakarta Sans (UI), IBM Plex Mono (data), Noto Sans Devanagari
  (Hindi). Sizes: 28 / 20 / 17 / 15 / 13 / 11 px. Uppercase 11px with
  `letter-spacing: .08em` is the only label style (`.eyebrow`).
- **Colour** — brand `--brand-700` for primary actions, `--brand-800` for the
  console chrome, paper `--paper` page background, white surfaces, hairline
  `--line` borders.
- **Shape** — radii 8 / 12 / 18, pill for chips. Shadows: `--shadow-sm` for
  resting cards, `--shadow` for raised, `--shadow-lg` for modals only.
- **Spacing** — 4px grid: 4, 8, 12, 16, 20, 24, 32, 48.
- **Motion** — 160ms ease for hovers, 200ms for panels. Respect
  `prefers-reduced-motion` (already handled globally).

## Console shell

- Fixed 248px sidebar, `--brand-900` background, grouped nav with icons, the
  signed-in staff member and their role at the bottom.
- Top bar: page title, global search (`/` focuses it), date-range control,
  environment badge.
- Content: 1440px max width, 24px gutters, cards only where grouping helps —
  tables sit directly on the page.
- Tables: 12px row padding, sticky header, zebra off, hover highlight, row click
  opens a right-hand drawer (not a new page) so the list keeps its scroll.

## Accessibility

Contrast ≥ 4.5:1 for text, ≥ 3:1 for UI borders. Every control reachable by
keyboard, visible focus ring, `aria-live` for async results, status conveyed by
text as well as colour, 44px minimum touch target on phones.
