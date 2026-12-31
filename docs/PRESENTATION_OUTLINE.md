# TRIPZOVA — Presentation Outline (14 slides)

**Audience:** college project evaluation / viva panel.
**Timing:** ~12–15 minutes talk + 5-minute live demo + questions.
**Golden rule:** present it as a verified demo build, not a live
business. Say “demo/test payments, live refused in code” before the
panel has to ask. Never quote a completion percentage.

**Design for slides:** Inter font, primary `#00796E`, ink `#102E31`,
dark panel `#0B3636`, mint `#90EBD5`, white/`#F6F8F8` background —
same tokens as the product. One idea per slide, big numbers, real
screenshots from `docs/phase-*` (listed per slide; all files exist
in this copy).

---

## Slide 1 — Title

- **On slide:** TRIPZOVA — Chauffeur-Driven Vehicle Marketplace ·
  MERN Stack · student / guide / college / year · “College project —
  demo build, no real money”.
- **Visual:** `docs/phase-3/home-desktop.jpg`.
- **Say (30 s):** “TRIPZOVA lets a customer book a car *with a
  driver* for a scheduled trip, from a verified local operator, at
  a binding itemised fare. Four workspaces: customer, partner,
  driver, admin.”

## Slide 2 — Problem

- **On slide:** Phone-based hiring → verbal fares, diary
  double-booking, no verification trail, cash disputes, no
  oversight. Instant ride-hailing ≠ scheduled chauffeur hire.
- **Say:** “Airport, outstation and rental hire is booked ahead,
  the operator and exact vehicle matter, and pricing is
  distance/package based — that is the gap.”

## Slide 3 — Solution & users

- **On slide:** 4 role cards (Customer / Partner / Driver / Admin)
  with 3 bullets each: quote→hold→book; fleet/drivers/fares under
  approval; PIN trip execution; verify/dispatch/settle/audit.
- **Visual:** `docs/phase-3/home-mobile.jpg` +
  `docs/phase-4/partner.jpg` + `docs/phase-5/dashboard.png`.
- **Say:** Name the promise types: exact vehicle / model / category.

## Slide 4 — Architecture (MERN)

- **On slide:** Diagram: React 19 SPA → Express 5 (`/api` legacy +
  `/api/v2` engine) → Mongoose 9 → MongoDB; side boxes: Google,
  MSG91, Maps, Razorpay *test*, scanner (fail-closed).
- **Say:** “Server is the authority for price and availability. V2
  is additive; legacy and V2 never write bookings at the same
  time.” Mention integer paise, UTC, versioned aggregates.

## Slide 5 — Booking core: quote → hold → trip

- **On slide:** Flow strip: Discover → Quote (immutable, expiry) →
  Hold → Booking → Accept → Assign → Arrive → PIN start → Drop →
  Cash ack → Complete; side paths: cancel preview, change,
  replacement.
- **Visual:** `docs/phase-5c/booking.png`, `docs/phase-3/trip.jpg`.
- **Say:** “Only a hold secures inventory. Client never submits a
  fare the server trusts.”

## Slide 6 — No double-booking (technical highlight)

- **On slide:** Interval occupancy `[pickup−approach, finish+
  turnaround)`, conflict formula, schedule-head transaction diagram,
  idempotency-key + expectedVersion badges.
- **Say:** “Two requests can both see an empty calendar and race.
  We serialise per vehicle/driver with schedule heads inside a
  Mongo transaction, and make retries replay instead of duplicate.
  This is the hardest part of the project.”

## Slide 7 — Partner & driver operations

- **On slide:** Fleet + rate proposals (admin-approved), branches/
  staff scopes, shifts/blocks/calendar; driver invite→approve,
  assignments, duty caps (8 h driving / 8 h duty / 12 h off).
- **Visual:** `docs/phase-4/fleet.jpg`, `docs/phase-4/driver.jpg`,
  `docs/phase-4/shifts.jpg`.
- **Say:** Dispatcher can dispatch but cannot settle funds —
  separation of duties.

## Slide 8 — Admin, policy & money

- **On slide:** Verify/exceptions/settlements/audit; policy table:
  commission 5% (max 7.5%), free cancel ≥6 h else ≤10% cap ₹100,
  weekly cash settlement, Surat invite-only rides-only pilot.
  “Configurable policy — not live.”
- **Visual:** `docs/phase-5/dashboard.png`,
  `docs/phase-5/settings.png`.
- **Say:** Cash report ≠ customer acknowledgement; ledger postings
  immutable, corrections are reversals.

## Slide 9 — Payments: Razorpay demo/test

- **On slide:** 20% advance / 80% balance; demo vs test vs disabled;
  big badge: **LIVE HARD-REFUSED IN CODE**
  (`LIVE_PAYMENTS_REFUSED`); signature + webhook verification.
- **Say:** “Real Razorpay flow, test keys, no real money. Adding
  live keys alone can never charge anyone — going live is a
  separate approved change with KYC/GST/licensing.”

## Slide 10 — Security & privacy

- **On slide:** bcrypt + cookie sessions, origin allowlist, role/
  branch/capability authorisation, staff TOTP MFA + audit, trip PIN
  digest, masked contact window, fail-closed uploads, secrets in
  server env only.
- **Say:** Default deny; another partner's data is 403/404;
  public cards never expose phone/plate.

## Slide 11 — Design system (Figma → code)

- **On slide:** Swatches `#00796E / #102E31 / #0B3636 / #90EBD5`,
  Inter specimen, 390/820/1440 frames.
- **Visual:** `docs/phase-3/home-tablet.jpg`,
  `docs/phase-5/tablet.png`, `docs/phase-3/offers.jpg`.
- **Say:** “Tokens verified layer-by-layer in Figma — no variables
  exist in the file — then Inter was self-hosted; no external font
  request. Per-frame parity is not claimed.”

## Slide 12 — Testing & honest status

- **On slide:** Big numbers: **138/138** server tests · Edge
  customer **7/7** · ops **1/1** · 176-requirement table (10 tested /
  131 partial / 5 missing / 10 unverified / 14 external / 6 policy).
- **Say:** “First browser run was 3/7 and found a real form-submit
  bug server tests missed. I don't quote percent-complete; the
  recount predates the green Edge run and payments, and no new
  recount has been done.”

## Slide 13 — Limitations & future scope

- **On slide:** Not live; document types, ClamAV/storage, staging,
  safety staffing, driver income missing; roadmap: approvals →
  staging → scanner → Razorpay live checklist → Surat pilot.
  Licensing note: college demo needs none; commercial launch does.
- **Say:** “The blockers are mostly approvals, not just code — and
  the system fails closed until they exist.”

## Slide 14 — Demo + Thank you / Questions

- **On slide:** Demo checklist (below), repo/docs pointers,
  “Thank you — questions welcome.”
- **Say:** Switch to live demo; keep backup screenshots open.

---

## Live demo script (≈5 minutes)

**Before the panel:** start MongoDB, server (`cd server && npm run
dev`), client (`cd client && npm run dev`); confirm
`GET /api/health`; log in test customer/partner/driver/admin
accounts in separate browser profiles; set payment mode `demo`
(no keys needed); disable notifications; keep
`docs/phase-3/home-desktop.jpg` open as fallback. Use synthetic
data only. If anything fails, narrate from screenshots — do not
debug live.

1. **Customer (90 s).** Home → enter journey (from/to, riders,
   bags, scheduled) → offers → pick exact/model/category → show
   itemised quote (paise breakdown, expiry) → hold → confirm
   booking → My trips → trip details.
2. **Partner (60 s).** Partner workspace → accept trip → assign
   driver → show fleet/calendar (no customer identity visible).
3. **Driver (60 s).** Assignments → accept → arrive. Back to
   customer: show PIN appears only now. Driver starts with PIN →
   drop → report cash. Customer acknowledges cash → partner/admin
   completes.
4. **Payment (45 s).** Customer trip details → pay 20% advance in
   demo modal (“Demo payment — no real money”) → Simulate success
   → attempt history updates. State: test mode uses real Razorpay
   Checkout with test keys; live is refused in code.
5. **Admin (45 s).** Dashboard/exceptions → settlement statement →
   audit log entry for the actions just taken. Close: “Every step
   was idempotent, version-checked and audit-logged; 138 server
   tests and Edge suites cover these paths.”

**If asked to show cancellation:** new booking → cancellation
preview (fee/refund) → confirm with echoed fee. **If asked about
tours/coupons:** show the honest unavailable notice — rides-only
scope, fail-closed by design.

## Backup / appendix slides (only if asked)

- A1. Database collections by group (report §6 table).
- A2. API groups table (report §7).
- A3. Coverage recount methodology (report §11.2).
- A4. Razorpay live checklist (`docs/RAZORPAY_DEMO.md`).
- A5. Screenshot gallery: `docs/phase-3/history.jpg`,
  `docs/phase-3/review.jpg`, `docs/phase-3/login.jpg`,
  `docs/phase-5/editor.png`, `docs/phase-5/answers.png`,
  `docs/phase-5c/vehicle.png`, `docs/phase-5c/comparison.png`,
  `docs/phase-5c/planner.png`, `docs/phase-5c/places.png`,
  `docs/phase-5c/records.png`, `docs/phase-5c/tour.png`.

*Fill in title-slide details, export to PDF as a fallback, and
rehearse the demo once on the exact laptop/projector resolution.*
