# TRIPZOVA Figma design tokens — Tranche 3 (read-only extraction attempt)

Date: 30 Dec 2026, ~14:33 IST. Figma: https://www.figma.com/design/ttegaKp8oZPMrpQpeynhDn
Scope: read-only Figma inspection only if the PC is idle; never
edit/comment/share. VM copy only — nothing written to the PC, no
deploy/push/production/secrets.

## Outcome: tokens UNVERIFIED — extraction not attempted, PC idle unconfirmed

Read `~/docs/devices/windows_app.md` and `FIGMA_TOKENS_TRANCHE2.md` first,
then ran read-only PC checks only (no input sent):

- Paired PC `41db3acb-29e9-2c42-8465-8413985eb7c4` (LAPTOP-4N0AH88A):
  online, and it is the request origin for this task.
- `frontmost_app`: `name: null`, `pid: null`, `window: null` — per the
  Windows app docs this means Muse itself, a blocked app, or nothing is
  in front; these are indistinguishable.
- `list_windows` (4 windows, none foreground):
  - Windows Explorer — "Downloads - File Explorer", 879×1001 at (639,0),
    `is_foreground: false`
  - Visual Studio Code — "TRANCHE2_REPORT.md - TRIPZOVA-MERN-ENHANCED",
    1920×1020 at (0,0), `is_foreground: false`
  - Figma app — "TRIPZOVA 2.0 • Ride & fleet experiences - Figma",
    minimised/off-screen (-31992,-32000), `is_foreground: false`
  - Google Chrome — "TRIPZOVA 2.0 • Ride & fleet experiences – Figma",
    minimised/off-screen, `is_foreground: false`

This is the same ambiguous state as Tranches 1 and 2, and the owner had
just dispatched this task from that PC, so owner-actively-using-Muse is
a live possibility that nothing in the read-only results rules out. Per
the task rule — only send input if the PC appears idle; if the user is
active or frontmost is unclear, send no input — **no `computer.control`
input was sent**: no activate/open_app/click/key/scroll/zoom, Figma was
not brought to front, and no Foundations variables/styles, component
patterns, or key frames were inspected in this tranche either.

## Consequence for the token layer

Because no token was verified against live Figma in this tranche,
`client/src/styles/tripzova-global.css` was **not** changed for Figma in
Tranche 3. It keeps the Tranche 2 `--tz-*` layer, which is documented in
that file as code-verified (shipped values named/organised), not
Figma-verified. The unverified handover hexes were again not adopted.

## Verified (unchanged from Tranches 1–2; nothing new seen in Figma)

Verified in code/docs only (Figma origin still unconfirmed):

- `#39b9ad` — exact in code (`--tripzova-cyan` / `--tz-cyan`, loader
  logo, legacy `--primary`).
- White (`#fff`/`#ffffff`) surfaces throughout.
- Shipped UI typeface is Manrope Variable (documented substitute); frame
  widths 390/820/1440 documented in `FEATURE_CHECKLIST.md`, with
  `00 / Foundations` existing by name.
- Figma file is open (minimised) in both the Figma app and signed-in
  Chrome on the PC, titled "TRIPZOVA 2.0 • Ride & fleet experiences" —
  confirmed from window titles only, content not read.

## Unverified — exactly what remains

All of the following still require a live read-only Figma inspection
(selection/inspect/zoom) and were **not** verified in Tranches 1, 2 or 3:

1. Handover colour hexes: dark teal `#0B3032`, teal `#00756C`, mint
   `#B9F5DA`, border `#D8E5E1` — no exact match in code (nearest:
   `--deep:#0a3635`/`--ink:#112e30`, `--accent:#00796f`,
   `--mint:#90ead6`/`--pale:#e6f5f1`, `--line:#dbe6e4`). Whether the
   handover values are Figma variables or visual approximations is
   unknown.
2. Typography: Inter (handover) vs Manrope (shipped substitute) — Figma
   text styles (family, sizes, weights, line-heights, letter-spacing)
   unread.
3. Foundations (`00 / Foundations`) variables/styles: colour tokens,
   type scale, spacing scale, radius tokens, effects/shadows — none
   read.
4. Component patterns in Figma (buttons, cards, inputs, nav, etc.) and
   their states/variants — not inspected.
5. Key frames at 390/820/1440: customer home/booking, partner, driver,
   admin — visual parity with code unverified.

## What unblocks this

Any one of:

1. Owner confirms the PC is idle / gives explicit go-ahead to bring
   Figma to front while they are using Muse (the null-frontmost state
   cannot distinguish idle from owner-in-Muse), then re-run: inspect
   `00 / Foundations` variables/styles first, then spot-check customer
   home/booking, partner, driver, admin frames at 390/820/1440,
   selection/inspect/zoom only.
2. Owner exports Figma variables (JSON/CSS) or screenshots of
   Foundations + variable/style panels.
3. A Figma personal access token / Dev Mode seat for API read of
   variables.

## Tranche 3 UI check (VM copy, `.jsx` only)

Rides-only launch scope, flags off:

- **Tours — was exposed, now hidden.** Customer nav/workspace links
  (`customer/ui.jsx`), account links (`customer/Records.jsx`) and the
  planner link (`customer/Journey.jsx`) linked to `/tours`, and
  `customer/Explore.jsx` rendered the full tour sales flow (category
  filter, itinerary, departure/passenger form, "Review private tour"
  quote) with no flag gate. Links removed; `/tours` and `/tours/:id`
  now render only an honest "Tours are not available for online
  booking — rides only" notice with a Book-a-ride link, and no tour
  data is fetched. `customer/Info.jsx` tours copy aligned.
- **Coupons — already hidden with flags off, verified.** The coupon
  form in `customer/Search.jsx` renders only when
  `prefs.data.promotions` is true; the server sets that from
  `products.enabled()`, which is true only under
  `NODE_ENV=test` + `TRIPZOVA_FIXTURE_PROMOTIONS=approved`, so it is off
  in production. A comment now records this at the render site. No
  behaviour change.
- **Rewards — no sales control, links removed.** `/rewards` already
  rendered only an "unavailable" notice (server reports
  `rewards:false`); the account-links entry was removed and the notice
  now states rides-only / no rewards or promotional credits explicitly.
- Legacy `client/src/pages/admin/*` tour pages are not routed by
  `App.jsx` (admin uses `Admin.jsx`, which has no tours section) and
  were left untouched as unlinked legacy candidates.
- Existing tour-booking displays (e.g. a tour title/inclusions on an
  already-created quote/trip) were left as-is: they are records of an
  existing booking, not sales controls.

Safety copy — now says unmonitored + 112 on every customer/driver
surface (previously "local emergency services" with no number, and
some surfaces omitted "not monitored"):

- `client/src/Help.jsx` (report form alert + saved status): already
  "not monitored emergency dispatch… may not be read immediately", now
  "call 112 (local emergency services) now".
- `client/src/customer/Records.jsx` (trip support): now unmonitored +
  112.
- `client/src/customer/Info.jsx` (contact form): now "not monitored
  for emergencies" + 112.
- `client/src/Operations.jsx` (driver footer): now "not monitored
  emergency dispatch… no live SOS dispatch" + 112.

Build: `TRIPZOVA_DEPLOY_TARGET=local npm --prefix client run build` —
see Tranche 3 report for the result of the run after these edits.
