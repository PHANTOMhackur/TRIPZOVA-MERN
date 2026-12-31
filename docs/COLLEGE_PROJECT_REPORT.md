# TRIPZOVA — College Project Report

**A chauffeur-driven vehicle marketplace (MERN stack)**

| Field | Value |
|---|---|
| Project | TRIPZOVA 2.0 — Ride & fleet experiences |
| Type | College project / demonstration build (not a live commercial service) |
| Student | _[Fill in: name, roll number]_ |
| Guide | _[Fill in: guide name]_ |
| Institution | _[Fill in: college / university, department, academic year]_ |
| Stack | MongoDB · Express 5 · React 19 · Node.js (MERN), Vite 7, Mongoose 9 |
| Status date | 30 December 2026 (Tranche 11) |

> **Honesty note (read first).** TRIPZOVA exists in two layers: a legacy
> MERN application (public/customer, partner and admin pages over
> `/api/*`) and a newer, stricter **V2** engine under `/api/v2` that is
> where the marketplace logic in this report lives. The V2 build is
> verified locally with automated tests and synthetic data. It is
> **not deployed as a public commercial service**, takes **no real
> money** (payments are demo/test only, live is hard-refused in code),
> and several launch features are deliberately switched off
> (fail-closed) until legal/provider approvals exist. Completion
> figures in §11 are quoted exactly as audited; they are not rounded
> up.

---

## 1. Abstract

TRIPZOVA is a web-based marketplace for **chauffeur-driven cars**: a
customer books a car *with a driver* for a scheduled trip (one-way,
round trip, or hourly rental), and fleet owners ("partners" —
agencies or eligible individual owners) supply the vehicles and
drivers. An admin/operations team verifies partners, vehicles and
drivers, approves fares, and handles exceptions, settlements and
support cases.

The system is built on the MERN stack. The React single-page client
serves four role-based workspaces — customer, partner, driver and
admin — over a JSON REST API. The Express server owns all business
rules: server-side fare quotes in integer paise, time-interval
inventory locking so a vehicle/driver cannot be double-booked,
idempotent commands so a retried request cannot create a duplicate
booking or charge, a booking state machine with a single-use trip
PIN, cash collection with separate driver-report and
customer-acknowledgement, weekly partner settlement statements, and
an audit log. Online payment is integrated with Razorpay in
**demo/test mode only** (20% advance after operator confirmation, 80%
balance after completion); live payments are refused in code.

The project was developed iteratively against a 176-requirement
feature checklist with an independent source audit, and is verified
by **138 automated server tests** plus Microsoft Edge browser suites
(**customer 7/7, operations 1/1**) run against a disposable database
with synthetic fixtures. An honest coverage recount (§11) shows most
requirements are partially implemented end-to-end, with the remaining
gaps dominated by external approvals (licensing, tax, payment
merchant activation, document policy) rather than missing code alone.

**Keywords:** MERN, marketplace, booking system, idempotency,
interval scheduling, Razorpay, role-based access control, MongoDB
transactions.

---

## 2. Problem statement

Hiring a car with a driver in India is still largely done by phone
through local travel agencies. That creates predictable problems:

1. **No trustworthy price up front.** Fares are quoted verbally,
   vary by caller, and extras (tolls, parking, extra kilometres,
   night charges) appear at the end of the trip.
2. **Double-booking and no-shows.** Availability is tracked in a
   diary or spreadsheet; the same car can be promised twice, and
   there is no enforceable record of who agreed to what.
3. **No verification trail.** Customers cannot tell whether the
   vehicle, driver and operator are documented and approved; owners
   cannot prove a trip happened as agreed.
4. **Cash disputes.** Money changes hands without a shared record,
   so commission, refunds and cancellation fees become arguments.
5. **No operational oversight.** There is no queue for at-risk
   trips, safety incidents, or settlement exceptions.

Existing ride-hailing apps solve instant city rides, but scheduled
chauffeur hire — airport transfers, outstation trips, multi-hour
rentals, exact-vehicle booking from a named local operator — is a
different product: the booking is made hours/days ahead, the
*operator and vehicle* matter, and the fare is distance/package
based, not surge based.

**Problem addressed:** design and implement a multi-role web
platform where (a) a customer gets a binding, itemised,
server-computed quote and a confirmed booking that cannot collide
with another booking; (b) partners manage fleet, drivers, shifts
and fares under admin approval; (c) drivers execute trips through a
guarded state machine; and (d) admins verify, dispatch, settle and
audit — with money handling that is safe to demonstrate (demo/test
payments) and safe to extend (live mode refused until separately
approved).

---

## 3. Objectives

1. Build a MERN application with four authenticated workspaces:
   customer, partner, driver, admin/operations.
2. Make the **server the authority** for price and availability:
   clients never submit a fare, commission, distance or duration
   that the server trusts.
3. Prevent double-booking with transactional, interval-based
   inventory locking for vehicles and drivers (not just calendar
   dates).
4. Make every mutating operation **idempotent and version-checked**
   so retries, double-clicks and stale screens cannot corrupt state.
5. Implement the full trip lifecycle: quote → hold → booking →
   partner accept/reject → driver assignment → arrival → PIN-verified
   start → drop → cash acknowledgement → completion, plus
   cancellation, change and replacement proposals.
6. Implement owner-approved commercial policy as **configuration,
   not hard-coded constants**: commission, cancellation, cash
   settlement, driver duty caps, launch scope.
7. Integrate Razorpay in demo/test mode with signature and webhook
   verification, while making live payments impossible by accident.
8. Apply defence-in-depth security: hashed passwords, cookie
   sessions, origin checks, role/scope authorisation, staff MFA,
   audit logging, fail-closed feature flags.
9. Verify with automated server tests and real-browser suites, and
   report requirement coverage honestly.
10. Match the supplied Figma design system (Inter typography,
    `#00796E` primary) responsively at mobile/tablet/desktop widths.

### Out of scope for the college/demo build

Real passengers, real fares, live payment capture/payouts, public
launch, taxi-aggregator licensing, GST invoicing, and 24×7 staffed
safety dispatch. These are documented as a launch checklist (§12),
not claimed as done.

---

## 4. Users and modules

### 4.1 Customer module

- Register/login (email + password, Google OAuth, phone OTP via
  MSG91 in the legacy layer), profile and preferences.
- Search/discover offers by journey: from/to canonical places,
  riders, bags, trip type (`one_way` / `round_trip` / `rental`),
  timing (scheduled/immediate), and selection promise — **exact**
  vehicle, named **model**, or **category** minimum.
- Receive an itemised quote (integer paise, breakdown, policy
  version, expiry), place a time-limited **hold**, then confirm a
  booking. Only a successful hold secures inventory; discovery is
  non-binding.
- My trips: view state, booked vehicle, driver contact and pickup
  PIN only when the server state/time window allows; request
  changes (including flight-delay changes) and approve/decline
  partner replacement proposals with visible price delta.
- Cancellation with a server-computed preview (fee/refund) that the
  customer must echo back on commit — no surprise fee.
- Cash acknowledgement (distinct from the driver's report), trip
  sharing via expiring grant, saved places/operators, reviews after
  completion, help/safety cases, notifications, support chatbot
  menu, records/CSV export.
- Demo/test online payment card on trip details: 20% advance,
  80% balance, refund initiation, attempt history, honest
  disabled/missing-key states (never a fake success).

### 4.2 Partner (traveller/operator) module

- Onboarding as agency or commercial individual; branch creation;
  staff memberships with scoped roles (owner / manager /
  dispatcher / driver). Dispatchers can accept/reject/assign but
  cannot manage owner vehicles or settle funds.
- Fleet management: register vehicle (branch, registration, model
  and category keys, seats, luggage, type, fuel), edit, archive,
  photo staging; specification/photo changes require re-approval.
  Admin approves vehicles with a documents-valid-until date.
- Fare **rate proposals** (depot, from, to, package/amount fields)
  — pending proposals never change live eligibility or fares;
  admin approval is required before publication.
- Operations: accept/reject requested trips, assign/reassign
  drivers, calendar of occupancy (without customer identity),
  offline/maintenance blocks, document submissions.
- Money: statements/ledger postings, weekly settlement statement,
  raise a settlement dispute, view payment status and cancellation
  reviews for own bookings only; monthly analytics from recorded
  paise (explicitly not a payout statement).

### 4.3 Driver module

- Invited by an authorised partner, joins a branch, approved by
  admin with document expiry and a verified-person reference
  (one global driver profile per verified person across employers).
- Shifts (duty/rest/leave) and declared offline/other-platform work
  counting toward duty caps; presence/availability.
- Assignments list; accept/decline an offer, mark arrival, start
  the trip only with the customer's single-use 6-character PIN,
  record drop evidence, report cash collected.
- Activity counts and own records. Driver *income/payroll* is not
  invented: no wage rule exists yet (see §11, missing items).

### 4.4 Admin / operations module

- Dashboard and exception queues: applications (partner/vehicle/
  driver) with reasoned approve/reject, user status, bookings,
  vehicles, audit log, health.
- Owner-operations: commission agreements (above-standard rate only
  with separate approver and effective window), settlement
  statements and dispute decisions, refund-reversal ledger,
  cancellation/no-show reviews (fee only after approved review),
  launch invites (Surat invite-only pilot), launch metrics with
  freeze/release (no automatic destructive rollback).
- Content/governance: support chatbot menu draft → validate →
  publish/rollback atomically, policy revisions, campaigns/tours
  administration behind flags, reports and audited CSV exports.
- Support and safety cases with restricted queues; staff access
  requires scoped MFA elevation and every staff write is
  audit-logged in the same transaction.

---

## 5. System architecture (MERN)

```text
┌──────────────────────────── Client ────────────────────────────┐
│ React 19 + React Router 7 + Vite 7 (SPA)                       │
│ Customer · Partner · Driver · Admin workspaces                 │
│ Inter Variable (self-hosted), Figma tokens, responsive         │
│ 390 / 820 / 1440 layouts                                       │
└──────────────────────────┬─────────────────────────────────────┘
                           │ HTTPS, JSON, cookie session,
                           │ Idempotency-Key on mutations
┌──────────────────────────▼─────────────────────────────────────┐
│ Server: Node.js + Express 5 (CommonJS)                         │
│  Legacy API  /api/*        (auth, vehicles, bookings, admin)   │
│  V2 engine   /api/v2/*     (quotes, holds, trips, ops, money)  │
│  Modules: engine, pricing, inventory, session, staff (MFA),    │
│  ownerPolicy, ownerOps, governance, help, evidence, photos,    │
│  payments (Razorpay demo/test), jobs/outbox, transactions      │
└──────────────────────────┬─────────────────────────────────────┘
                           │ Mongoose 9, replica-set transactions
┌──────────────────────────▼─────────────────────────────────────┐
│ MongoDB: legacy collections + ~50 additive V2 collections      │
│ Integer paise (INR), UTC timestamps, versioned aggregates,     │
│ unique/partial/TTL indexes, immutable quotes & postings        │
└────────────────────────────────────────────────────────────────┘
External (all optional / fail-closed): Google OAuth, MSG91 OTP,
Google Maps/Places, SMTP, Cloudinary, Razorpay (test only),
ClamAV-style scanner (not yet configured).
```

Design decisions worth defending in a viva:

- **Two API generations, one writer rule.** The legacy API is
  preserved for the migrated pages; the V2 engine is additive and
  only active with `TRIPZOVA_INVENTORY=v2`. Legacy and V2 must never
  write bookings simultaneously — cutover is a rehearsed, one-way
  switch with rollback that preserves committed trips/ledger.
- **Server-authoritative pricing.** Quote computation uses verified
  route legs and effective directional rates; unknown distance,
  ambiguous rates, expired terms or invalid currency are rejected.
  No booking write accepts a client fare/commission/distance.
- **Interval inventory, not date locks.** A booking occupies
  `[pickup − approach, finish + waiting/stops/turnaround/return)`
  in UTC for both vehicle and driver. Conflict test:
  `start < other.end AND end > other.start`, plus neighbour
  transit-feasibility checks. A persistent `scheduleHeads` row per
  physical resource is incremented in sorted order inside the
  transaction, which serialises even empty-range inserts — an
  interval index alone cannot do that.
- **Idempotency + optimistic versioning.** Every V2 POST requires a
  stable `Idempotency-Key`; same actor/operation/key/body replays
  the recorded result, changed body returns `409`. Mutable
  aggregates require `expectedVersion`; stale screens get `409`,
  not silent overwrite. `GET /api/v2/commands/:key` recovers the
  result after a timeout — never resubmit with a new key.
- **Immutable money records.** Quotes, ledger postings, menu and
  policy revisions cannot be updated or deleted (enforced in
  Mongoose hooks); corrections are new reversing entries. Amounts
  are validated integer paise; floats never represent money.
- **Fail-closed flags.** Payments (live), tours, coupons, rewards,
  evidence uploads, photo staging and SOS-dispatch claims stay off
  (`503`/hidden controls) until their provider/policy is configured
  and approved. The UI says so honestly instead of simulating
  success.
- **Outbox/jobs.** Side effects (notifications, expiry, escalation)
  are queued with leases, bounded retry and dead-letter handling;
  no external call happens inside a retryable transaction.

### Technology choices

| Layer | Choice | Why |
|---|---|---|
| UI | React 19, Router 7, Vite 7 | Component workspaces per role, fast dev/build |
| API | Express 5, CommonJS | Simple modular routers/services, matches legacy code |
| DB | MongoDB + Mongoose 9 | Document model fits bookings/quotes; replica-set transactions for inventory+money atomicity |
| Auth | bcryptjs, JWT (legacy), cookie sessions (V2), Google OAuth, MSG91 OTP, TOTP MFA for staff | Defence in depth; staff actions need step-up |
| Payments | Razorpay Checkout + API (test), local demo adapter | Real signature/webhook flow without real money |
| Tests | Node test runner, in-memory Mongo replica set, Playwright-core with Microsoft Edge | Real transactions and real browser, synthetic data only |

---

## 6. Database design

Legacy collections (preserved IDs and role strings):
`users`, `partnerprofiles`, `vehicles`, `bookings`,
`vehiclereservations` (date-level locks), `contactmessages`.

Additive V2 collections (defined in `server/v2/models.js`, strict
schemas, timestamps, declared indexes). Grouped by purpose:

| Group | Collections |
|---|---|
| Identity/session | `sessions`, `identityChallenges`, `staffAccess`, `staffLocks`, `accessDenials` |
| Organisation | `branches`, `memberships`, `driverprofiles`, `vehicleGrants` |
| Marketplace core | `quotes`, `holds`, `scheduleHeads`, `commitments`, `assignments`, `proposals`, `bookingEvents`, `bookingReturns`, `shifts` |
| Money | `postings` (immutable ledger), `paymentAttempts`, `settlementStatements`, `commissionAgreements`, `refundReversals`, `cancellationReviews` |
| Customer | `savedItems`, `tripShares`, `privatePassengers`, `rideReviews`, `reviewReports`, `customerPrefs`, `notifications`, `privacyRequests` |
| Operations/governance | `operationsreviews`, `privateEvidence`, `evidenceBlobs`, `documentExemptions`, `photoStages`, `policyRevisions`, `menuRevisions`, `helpCases` |
| Launch/policy ops | `launchInvites`, `launchMetricEvents`, `launchFreezes`, `declaredWork` |
| Products (flagged off) | `rideCampaigns`, `rideRedemptions`, `tourProducts` |
| Reliability | `commands` (idempotency), `outbox`, `consumerReceipts`, `auditLogs` |

Key invariants:

- Unique compound indexes enforce one hold per quote, one active
  assignment per booking leg (partial index), one review per
  booking, one payment order per idempotency key, one settlement
  statement per partner-week, etc.
- TTL indexes expire sessions, challenges, shares and photo stages;
  operational/financial history is never TTL-deleted.
- Private data (passenger details, evidence storage keys, PIN
  digests, MFA factors, idempotency digests) is `select: false` and
  projected per role — e.g. public vehicle cards never expose raw
  phone/registration, partner calendar never exposes customer
  identity, staff-internal decision fields are never shown to
  applicants.
- Index creation is an explicit pre-deployment checklist item
  (56 collections validated in Tranche 8); schema declarations are
  not assumed to exist in a live database.

---

## 7. API design

Base paths: legacy `/api/*`; V2 `/api/v2/*` (active only in V2
inventory mode). Conventions: JSON, ISO-8601 timestamps with offset,
INR integer paise, cursor pagination (`after`/`limit`, `nextCursor`),
error envelope `{code, fields?, requestId, retryAfter?}` with
`400/401/403/404/409/422/429/503` semantics, no raw provider errors.

| Group | Representative endpoints | Who |
|---|---|---|
| Auth/session | `POST auth/{register,login,phone-login,otp/verify,forgot-password,reset-password}`, Google OAuth + complete, `GET/PATCH me`, refresh/logout/switch-role | Guest/self |
| Discovery | `GET capabilities`, `GET catalog`, `GET offers`, `GET vehicles/:id`, operators, reviews, tours, policies | Public |
| Quote→book | `POST quotes`, `POST holds`, `POST bookings`, `GET bookings[/:id]`, receipts | Customer |
| Trip actions | `POST bookings/:id/{accept,reject,assign,driver-accept,driver-decline,arrive,start,drop,cash,acknowledge-cash,complete,cancel}`, `GET bookings/:id/cancellation-preview`, `changes`, `replacements`, `approve/decline` proposal | Owner/partner/driver by state |
| Partner ops | `GET operations`, `POST partner/{profile,branches,staff,fleet,rate-proposals,blocks}`, fleet edit/archive/photo/approve, driver suspend, calendar, statements | Branch-scoped partner |
| Driver | `POST drivers`, `drivers/:id/{join,approve}`, `POST shifts`, `GET driver/assignments`, declared-work CRUD | Driver/partner/admin |
| Payments | `GET payments/config`, `POST payments/bookings/:id/order`, `payments/verify`, `payments/demo/complete`, `payments/bookings/:id/refund`, `payments/webhook` | Customer; webhook signed |
| Owner ops/admin | `GET/POST control/{commission-agreements,settlements,cancellation-reviews,launch-invites,launch-metrics,refund-reversals}`, dispute decisions, exemptions | Staff + MFA scope |
| Support/content | `POST contact`, help/safety cases + messages/reopen/appeal, `GET support/menu`, admin menu draft/publish/disable/rollback | Public/participant/staff |
| Reliability | `GET commands/:key`, `GET notifications` (+ mark-read), health `live`/`ready` | Actor/recipient |

Authorisation is derived from the verified session plus current
membership — never from ownership fields in the request body.
Default is deny at action, object and field level; a scoped lookup
that fails returns `404` (concealed) or `403` as appropriate.

---

## 8. Security

- **Passwords/secrets:** bcrypt hashing (cost 12 for staff-created
  accounts), no hard-coded admin password (created from env via
  script), secrets only in server env, never in client bundle,
  git, screenshots or chat.
- **Sessions:** V2 cookie sessions (`httpOnly`, `sameSite=lax`,
  `secure` in production/HTTPS), access/refresh digests stored
  server-side, revocation and `authVersion` invalidation (e.g.
  driver approval revokes old sessions).
- **CSRF/origin:** allowlisted `Origin` required on V2 writes;
  production origins must be HTTPS.
- **Authorisation:** role + branch membership + capability scopes;
  drivers see only own offers/assignments; dispatchers cannot
  settle funds; platform role does not imply unrestricted evidence
  or money access. Denials are recorded (`accessDenials`).
- **Staff MFA:** TOTP enrolment/verification with recovery codes,
  scoped, time-boxed elevation (`staffUntil`); staff writes are
  audit-logged in the same transaction as the change.
- **Trip PIN:** single-use, stored as digest with attempt counting
  and rotation on reassignment; shown to the customer only after
  arrival inside the contact window; never cached or logged. Login/
  bank OTPs are never used as trip proof.
- **Input hardening:** strict allowlists (`strict: 'throw'`
  schemas), bounded strings, enum/ID validation, Helmet, CORS
  allowlist, rate limiting on auth endpoints, CSP (including the
  Razorpay Checkout origin only where needed).
- **Uploads/evidence:** fail-closed until a malware scanner
  (ClamAV-style) and private storage are configured; no
  manual-only bypass; evidence reads are scoped and logged.
- **Payments:** see §9 — signature verification, raw-body webhook
  verification, idempotent orders, already-paid protection, live
  mode refused.
- **Privacy:** masked contact only within an approved window,
  expiring/revocable trip-share grants, data-request workflow,
  minimal per-role projections, no sensitive lock-screen text.

Known hardening debt is tracked, not hidden: legacy pages are
quarantined out of the live bundle (82 files, ~1.2 MB, asserted by
test) pending an alias-retirement decision; CSP still permits some
legacy origins for the rollback path.

---

## 9. Owner policy and payments

### 9.1 Owner-approved configurable policy (not live)

Approved by the owner on 30 December 2026 as **configurable policy
for design and isolated fixtures** — values are defaults in
configuration, feature flags stay off, and nothing here is a
published customer term until legal/CA review:

| Area | Policy |
|---|---|
| Commission | 5% standard of eligible fare; max 7.5% only under separately approved partner agreement; no customer service/booking fee; earned on completed trips, reversed proportionally on refunds |
| Fares | Partner-set per-km/fixed/rental, **admin-approved before publication**; no surge; no night charge at launch; tolls/parking/state charges itemised at actuals |
| Cancellation | Free ≥6 h before pickup; inside 6 h up to 10% capped at ₹100 after documented review; no-show same cap after arrival + 15-min grace + contact attempts; no automatic debit |
| Cash pilot | Cash at completion; driver report ≠ customer acknowledgement; weekly IST settlement (Mon–Sun, statement Monday, due Wednesday, +48 h grace, then restrict new bookings, honour existing, no auto-debit) |
| Online (later) | 20% advance after operator confirmation, 80% at completion; refund initiation target 2 working days |
| Driver duty | ≤8 h driving and ≤8 h duty per rolling 24 h; ≥30 min rest after ≤4 continuous hours; ≥12 h off between duty periods; declared offline/other-platform work counts |
| Safety | Target named safety officer + backup, 5-min acknowledgement target — **no staff assumed to exist**; until verified, unmonitored reporting + India 112 guidance, no SOS-dispatch claim |
| Evidence | ClamAV-style scanning + manual review; uploads fail-closed until configured |
| Launch | Surat invite-only pilot, rides-only first (tours/coupons/rewards later), staging with synthetic data first |

### 9.2 Razorpay demo/test — live hard-refused

`TRIPZOVA_PAYMENT_MODE` ∈ {`demo` (default outside production),
`test`, `disabled` (default in production)}. A live flag or any
`rzp_live_` credential throws `LIVE_PAYMENTS_REFUSED` at
config/startup time in `server/v2/payments.js` — adding live keys
alone can never take real money, and no live
order/capture/refund/payout path exists.

- **Demo:** fully local simulation, `demo_order_`/`demo_pay_`/
  `demo_rfnd_` IDs, no network, no card details, UI modal labelled
  “Demo payment — no real money” with Simulate success/failure/
  cancel.
- **Test:** real Razorpay API + Checkout.js with `rzp_test_` keys
  from server env only; missing keys fail closed with
  `PAYMENT_TEST_KEYS_MISSING`. Success is verified server-side:
  checkout signature `HMAC_SHA256(order_id|payment_id, key_secret)`
  and webhook signature `HMAC_SHA256(raw_body, webhook_secret)` on
  `POST /api/v2/payments/webhook` (`payment.captured`). A browser
  redirect alone is never treated as collection.
- **Flow:** 20% advance once the operator has confirmed, 80%
  balance after completion; idempotent order creation (replay
  returns the same order, reuse for another booking/kind is `409`),
  already-paid protection, demo/test refund initiation, audit
  entries, booking `onlinePaidPaise`/`advancePaidPaise`/
  `paymentStatus` transitions. Disabled mode returns
  `ONLINE_PAYMENTS_DISABLED` and the UI shows no fake success.

Switching to live later is a separate approved code change with a
checklist (owner written approval, Razorpay KYC/settlement account,
CA/GST invoicing, staging review, small-value smoke + refund test,
licensing) — see `docs/RAZORPAY_DEMO.md`.

### 9.3 Licensing position (college project)

As a college/demo project with synthetic data and demo/test
payments, TRIPZOVA needs no taxi-aggregator licence, GST
registration for the demo, or Razorpay live activation. The moment
it carries real passengers for real fares, Gujarat aggregator
licensing, business/GST registration, payments KYC and consumer/
data-protection obligations apply. Full note:
`docs/COLLEGE_PROJECT_LICENSING.md` (general information, not legal
advice).

---

## 10. User interface and Figma design system

The Figma file (“TRIPZOVA 2.0 • Ride & fleet experiences”) was
inspected read-only and its tokens verified layer-by-layer
(`FIGMA_TOKENS_VERIFIED.md`). The file has **no variables and no
local styles** — every value is a literal — and exactly one
component (`Primary`). Verified tokens implemented in code:

| Token | Value |
|---|---|
| Primary teal | `#00796E` (white on it: 5.30:1, WCAG AA) |
| Ink (headings) | `#102E31` (14.41:1 on white) |
| Dark panel/footer | `#0B3636`, mint accent on dark `#90EBD5` |
| Muted text | `#52696B`; surfaces `#E0F6EF`, `#F1FAF7`, `#F6F8F8` |
| Borders | `#DCE8E6` / `#E3EBE9` / `#DCE6E5` |
| Typography | **Inter** everywhere (self-hosted Inter Variable, bundled in Tranche 8; no external font request) |
| Geometry | 390 px frames: 20 px gutter, 350×54 primary button radius 15; cards radius 22; inputs 51 px radius 11 |

Layouts are responsive across the Figma frame families
(390 / 820 / 1440) for Explore, Account, Traveller (partner),
Driver, Admin and System surfaces, including a City Studio flow
(Choose → Review → Finding → Pickup → No cars nearby). Earlier
handover palette values were corrected against the file (e.g.
primary is `#00796E`, not `#00756C`). Per-frame visual parity for
all 176 checklist rows remains unverified and is excluded from the
coverage counts — stated plainly rather than claimed.

---

## 11. Testing and honest completion status

### 11.1 Automated verification

| Suite | Result | Evidence |
|---|---|---|
| Server tests (`node --test test/*.test.js`) | **138/138 pass** (Tranche 12; grew 41 → 82 → 89 → 99 → 100 → 109 → 118 → 121 → 129 → 133 → 138 across tranches) | In-memory MongoDB replica set, real app, synthetic accounts; covers booking/inventory, idempotency, owner policy, settlements, staff MFA, evidence clearance, isolation, providers fail-closed, Razorpay live-refusal/signatures/demo flow |
| Edge browser — customer (`customer.browser.cjs`) | **7/7 pass** (Tranche 10, owner PC, Playwright `channel:'msedge'`) | Offline warning, support dialog keyboard dismissal, partner/driver workspaces, admin publication/private cases, saved journeys/comparisons/sharing/records, cross-tab sign-out, parent journey |
| Edge browser — operations (`ops.browser.cjs`) | **1/1 pass** | Admin owner-ops, partner settlements, driver declared work; 390/820/1440 overflow checks |
| Client build | Clean (`TRIPZOVA_DEPLOY_TARGET=local`) | Vite production build, Inter assets self-hosted |

The first Edge run was customer 3 pass / 4 fail; it found one real
UI bug (shared `Button` defaulting to `type="button"` so operations
confirm/photo forms never submitted) plus stale test locators. Both
were fixed and the suites re-run green — a good example of why
browser evidence, not just server tests, gates the coverage claim.
A skipped suite was always recorded as “skip is not a pass”.

### 11.2 Requirement coverage (176 IDs, Tranche 9 recount)

| Status | Count |
|---|---:|
| Implemented and tested | 10 |
| Partially implemented | 131 |
| Missing | 5 |
| Implemented but unverified | 10 |
| Blocked by external integration | 14 |
| Blocked by business policy approval | 6 |
| **Total** | **176** |

How to read this honestly:

- “Implemented and tested” required both checklist actions reachable
  in the live UI, server tests **and** browser evidence, and nothing
  fail-closed. At recount time the Edge suite had never run, so zero
  partner/driver/admin rows could be promoted however good their
  server tests were. Tranche 10 then ran Edge green and Tranche 11
  added demo/test payments, so some “unverified” rows *can* be
  promoted at the next recount — but **no recount has been done
  since**, so this report does not invent new numbers.
- “Partial-or-better” (151/176) must **not** be quoted as percent
  complete; most partials are a working mechanism missing a screen,
  an alternate action, or an approval.
- Still missing (5): owner-driver role model, customer directory
  (privacy), campaign creation ×2 (behind flag), driver income
  (compensation policy undecided).
- Tours rows are policy-blocked by the owner's rides-only launch
  scope: code exists, sales flow deliberately hidden.

### 11.3 Screenshots available in this repository copy

Actual files under `docs/phase-*` in this working copy (24 images).
Use these in the printed report/presentation; do not reference
screenshots that are not in the copy you submit.

| Folder | Files |
|---|---|
| `docs/phase-3/` (customer) | `home-desktop.jpg`, `home-mobile.jpg`, `home-tablet.jpg`, `login.jpg`, `trip.jpg`, `history.jpg`, `offers.jpg`, `review.jpg` |
| `docs/phase-4/` (partner/driver) | `partner.jpg`, `fleet.jpg`, `driver.jpg`, `shifts.jpg` |
| `docs/phase-5/` (admin) | `dashboard.png`, `editor.png`, `answers.png`, `settings.png`, `tablet.png` |
| `docs/phase-5c/` (customer extras) | `booking.png`, `vehicle.png`, `comparison.png`, `planner.png`, `places.png`, `records.png`, `tour.png` |

Note: Tranche 10 refreshed screenshots on the owner PC including a
`docs/phase-5d/` set; that folder is **not present in this copy**,
so it is not listed above. Re-check the folder listing before
submission and update this table if files are added.

---

## 12. Limitations and future scope

### Limitations (current build)

1. **Not a live service.** No public deployment of V2, no real
   customers/drivers, synthetic data only in tests.
2. **Payments demo/test only.** No live capture, payout, or
   marketplace split; refund execution beyond demo/test initiation
   is ledger/audit only.
3. **Onboarding blocked by design** until the mandatory document
   types list is supplied/configured — approvals fail closed
   (`DOCUMENT_POLICY_UNCONFIGURED`).
4. **Uploads/photos fail-closed** until ClamAV-style scanning +
   private storage are configured and tested.
5. **No staffed safety operation.** Incident reporting exists;
   24×7 SOS dispatch does not and is not claimed.
6. **Driver income, owner-driver dual role, customer directory,
   campaigns** are missing/policy-blocked (§11).
7. **External integrations unproven live:** Google/MSG91/Maps/
   SMTP/Cloudinary credentials and availability were not certified
   in this build; staging hostnames/secrets and index creation are
   pre-deployment tasks.
8. **Legacy surface quarantined**, not yet archived; per-frame
   Figma parity unverified.

### Future scope (in dependency order)

1. **Approvals first:** document-types sign-off, CA/GST invoicing
   design, Gujarat aggregator-licensing review, safety staffing.
2. **Staging:** provision staging host/secrets, create indexes,
   synthetic rehearsal, cutover/rollback drill (never legacy + V2
   writers together).
3. **Providers:** ClamAV + private evidence storage, photo
   pipeline, then Razorpay **live** activation per the checklist in
   `docs/RAZORPAY_DEMO.md` (KYC, settlement account, marketplace
   model, smoke/refund tests, gradual rollout).
4. **Product completion:** driver compensation/statement,
   owner-driver role switching, campaigns/coupons and rewards
   after funding/reconciliation approval, tours after rides pilot,
   immediate city dispatch only with verified supply/GPS.
5. **Scale/quality:** next honest coverage recount after Edge +
   payments, load testing of schedule-head contention, native app
   only after background-GPS verification under device lock.

---

## 13. Conclusion

TRIPZOVA demonstrates a complete marketplace *engineering* core —
server-authoritative quotes, transactional interval inventory,
idempotent/versioned commands, a guarded trip lifecycle, cash and
settlement ledgers, role-scoped operations with MFA and audit, and
a safely-demonstrated Razorpay integration — inside a responsive
React client matched to a verified Figma design system. Equally
important for a college project, the work is measured honestly:
138 server tests and green Edge browser suites prove the mechanisms
that exist, while the 176-requirement recount, fail-closed flags
and licensing note make clear exactly what stands between this demo
build and a lawful commercial launch.

---

## Appendix A — How to run (local demo)

Prerequisites: Node.js 20+ (22 recommended), npm, MongoDB local or
Atlas. Copy `server/.env.example` → `server/.env` and
`client/.env.example` → `client/.env` (never commit real secrets;
never put server secrets in the client env).

```bash
npm run install:all          # install client + server deps
cd server && npm run dev     # API on http://localhost:5000, GET /api/health
cd client && npm run dev     # UI on http://localhost:5173 (proxies /api)
cd server && npm test        # 138 server tests
```

Admin account: set `ADMIN_EMAIL`/`ADMIN_PASSWORD`/name in
`server/.env`, then `npm run create-admin` (no default password is
bundled). Razorpay demo needs no keys; test mode needs
`rzp_test_` keys — see `docs/RAZORPAY_DEMO.md`.

## Appendix B — Source documents

`README.md` · `SYSTEM_ARCHITECTURE.md` · `DATABASE_DESIGN.md` ·
`API_SPECIFICATION.md` · `FEATURE_CHECKLIST.md` (176 IDs) ·
`docs/REQUIREMENT_COVERAGE_TRANCHE9.md` · `TRANCHE10_REPORT.md`
(Edge suites) · `TRANCHE11_REPORT.md` + `docs/RAZORPAY_DEMO.md` ·
`docs/COLLEGE_PROJECT_LICENSING.md` · `docs/OWNER_POLICY_TRANCHE3.md`
(+ Tranche 4/6) · `FIGMA_TOKENS_VERIFIED.md` ·
`docs/OWNER_LEGAL_DECISION_PACK.md`.

*Fill in student/guide/institution details on the title table, add
your college's certificate/acknowledgement pages, and insert the
§11.3 screenshots with captions before submission.*
