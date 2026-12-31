# TRIPZOVA — Staging & Cutover Rehearsal Plan (Tranche 3)

Date: 30 December 2026. Scope: plan/rehearsal only, VM copy
`~/workspace/projects/TRIPZOVA-LOCAL`. **Nothing here authorizes a
production deploy, push, DNS/config change, or production DB access;
each execution step needs explicit owner approval.** Companions:
`docs/CUTOVER_ROLLBACK.md` (A2 runbook), `docs/DEPLOYMENT_ISOLATION.md`,
`SOURCE_AUDIT_REMEDIATION.md`, `TRANCHE2_REPORT.md`,
`docs/OWNER_POLICY_TRANCHE3.md`. Payments, evidence uploads, and photo
uploads stay disabled throughout (`payments:false`, 503s) unless their
separate owner-approved enablement steps are taken.

## 1. Pilot shape (owner policy §9: C then B)

- **Invite-only approved partners first, within a Surat city pilot.**
  Expand to other approved service areas only after acceptance. Rides
  only (§10): scheduled/local/airport/outstation/return/multi-stop/
  rental where the route + workflow is approved and tested; immediate
  rides only with verified dispatch and capacity. Tours, coupons,
  rewards: later, flags off, sales controls hidden.
- **Start in staging with synthetic data.** No public production switch
  until explicitly authorised. No production data in staging; no staging
  credentials that can reach production (A1/A3 isolation: non-live
  environments refuse `tripzova.in`/`api.tripzova.in`, any
  `mongodb+srv://`, and production database names; outbound providers
  disabled with zero outbound calls in dev/staging).
- Cash pilot only (§4): assigned driver/authorised partner collects at
  completion, distinct driver report vs customer acknowledgement, weekly
  IST Mon–Sun reconciliation. Online payments remain 503 (D1).

## 2. Staging prerequisites (blockers before rehearsal counts)

- [ ] Owner-provisioned staging frontend/API/DB hostnames + secrets;
      production value of `TRIPZOVA_DEPLOYMENT_IDENTITY` decided (server
      refuses to boot in production shape without it, A3).
- [ ] Default `client/vercel.json` (no `/api` rewrite, no production
      hostname) for every non-production deploy; `vercel.production.json`
      swapped in **only** for the coordinated production frontend deploy
      and restored in repo afterwards. Builds declare
      `TRIPZOVA_DEPLOY_TARGET=staging|production|local` (or genuine
      Vercel production); preview builds fail closed (A1).
- [ ] `TRIPZOVA_DOCUMENT_POLICY_JSON` configured with the owner's exact
      mandatory document types — otherwise every non-pricing
      approval/clearance blocks with `DOCUMENT_POLICY_UNCONFIGURED` (B3).
      Plan re-collection/exemptions for typeless pre-B3 evidence rows.
- [ ] Every staff account MFA-enrolled before cutover (all scopes need
      elevation for reads too, B2) or staff are locked out of read views.
- [ ] Synthetic seed: Surat branches/zones, invite-only partners/drivers/
      vehicles (approved via the real clearance path, not back-doored),
      customers, rates within approved limits, published policy revision.
      Seed data clearly synthetic (`.invalid` emails, test phones).
- [ ] Cookie attributes verified through the real staging proxy/origins
      (B6 residual); MSG91/Google embeds verified under header CSP (D2).

## 3. Index creation checklist (before API deploy — startup refuses missing indexes)

Production runs `autoIndex:false, autoCreate:false`; `server.js` diffs
indexes and throws `Missing required indexes` rather than creating any.
Create/verify **all** model indexes in a maintenance window first, then
deploy the API. Authoritative list = schema definitions in
`server/v2/models.js` + `server/models/*.js`; verify with
`model.diffIndexes()` per model (empty `toCreate`) and record output.
Tranche 2 additions that must not be missed:

- [ ] `bookingReturns`: unique `{booking:1}`; `{vehicle:1,state:1}`;
      `{driver:1,state:1}`; `{partner:1,state:1,_id:-1}`;
      `{exceptionCase:1}`.
- [ ] `photoStages`: unique `{url:1}`; TTL `{expiresAt:1}`
      (`expireAfterSeconds:0`); `{owner:1,vehicle:1,status:1,_id:-1}`;
      `{status:1,createdAt:1}`; partial-unique
      `{owner:1,vehicle:1,stageKey:1}` where `stageKey` is a string.
- [ ] Tranche 1 additions: `privateEvidence`
      `{review:1,docType:1,status:1}` (+ `{review:1,status:1}`,
      `{owner:1,createdAt:-1}`, `{status:1,expiresAt:1}`);
      `documentExemptions` `{review:1,docType:1,expiresAt:1}`.
- [ ] All remaining V2 collections: sessions, identityChallenges,
      branches, memberships, driverprofiles, quotes, scheduleHeads,
      commitments, holds, assignments, commands, auditLogs, outbox,
      shifts, vehicleGrants, bookingEvents, consumerReceipts, proposals,
      postings, notifications, operationsreviews, menuRevisions,
      helpCases, staffAccess, policyRevisions, privacyRequests,
      staffLocks, evidenceBlobs, accessDenials, savedItems, tripShares,
      privatePassengers, rideReviews, reviewReports, customerPrefs,
      rideCampaigns, redemptions, tourProducts (incl. all unique/TTL/
      partial indexes exactly as defined).
- [ ] Legacy/shared models: Booking (incl. partial-unique `quoteId`),
      ContactMessage, User, Vehicle (incl. partial-unique
      `canonicalRegistration`), VehicleReservation, PartnerProfile.
- [ ] **Tranche 3:** no new collections/indexes exist in the VM copy as
      of 30 Dec 2026 (docs-only tranche). If Tranche 3 code lands from
      another workstream, re-run `diffIndexes()` and append its indexes
      here before rehearsal — never assume this list is still complete.
- [ ] **Tranche 4 owner-ops collections** (exact definitions generated
      from `server/v2/models.js` schema indexes by
      `server/scripts/staging-plan.js`, Tranche 5 — re-run it rather than
      trusting this copy):
      `commissionAgreements` `{partner:1,status:1,effectiveFrom:-1}`,
      unique `{agreementRef:1}`;
      `settlementStatements` unique `{partner:1,weekStart:1}`,
      `{partner:1,status:1}`, `{status:1,graceUntil:1}`;
      `declaredWork` `{driver:1,start:1}`;
      `launchInvites` `{partner:1,branch:1,status:1}`, `{city:1,status:1}`;
      `launchMetricEvents` `{kind:1,at:-1}`,
      sparse-unique `{dedupeKey:1}`;
      `launchFreezes` `{active:1,createdAt:-1}`;
      `cancellationReviews` unique `{booking:1,kind:1}`,
      `{status:1,kind:1,_id:-1}`, `{partner:1,_id:-1}`;
      `refundReversals` unique `{adjustmentKey:1}`, `{booking:1,_id:-1}`.
- [ ] Check for duplicate-key landmines before creating unique indexes
      on existing data (canonicalRegistration, quoteId, stageKey, url);
      resolve duplicates manually, never by deleting bookings/ledger.

## 4. Rehearsal script (staging, synthetic data only)

Order is invariant: **database/indexes → API → frontend**; rollback in
reverse. **Never run legacy and V2 inventory writers simultaneously** —
the 409 fence enforces it, rehearsal proves it.

1. Boot API in legacy mode; confirm V2 client boot gate fail-closes
   (legacy-mode message, no booking UI). Confirm capabilities:
   `inventoryMode:'legacy'`, `payments:false`.
2. Create/verify indexes (§3); verify replica-set/transaction health
   (`/api/v2/ready`).
3. Switch API to `TRIPZOVA_INVENTORY=v2` + approved policy JSON. Verify
   capabilities `inventoryMode:'v2'`, expected `policyVersion`,
   `payments:false`; legacy write (`POST /api/bookings`) → 409;
   allowlisted auth/register/contact still work; `/api/admin/*` → 403.
4. Deploy staging frontend (default vercel config + staging API target).
   Smoke: sign-in (incl. refresh coalescing/multi-tab), quote → hold →
   booking on synthetic account, partner dispatch, driver PIN flow,
   return-ready/return-conflict (C2), help case, onboarding evidence
   gate (B3/B4), photo staging 503 + honest disabled UI (B5), payments
   503, legacy alias redirects (`docs/LEGACY_ALIAS_INVENTORY.md` §1).
5. Policy publication drill: publish revision, confirm un-held quotes/
   un-booked holds invalidate, confirmed bookings keep snapshot terms
   (C1, no grace period).
6. Failure drills: kill API mid-hold; duplicate command replay
   (idempotency); exhausted PIN + support rotation (C3, one per booking);
   unacknowledged urgent case escalation only if `supportSec` configured
   (D4 — no SLA claimed otherwise).
7. **Rollback drill:** frontend first (previous build/maintenance page),
   then API to legacy; verify capabilities legacy, legacy booking write
   path, auth/contact; confirm V2-created bookings remain intact and are
   reconciled manually before any re-cutover. No destructive rollback.
8. Record timings, error counts, and every manual step; a rehearsal that
   needed an undocumented fix is a failed rehearsal — fix the runbook.

## 5. Rollback / freeze triggers (owner policy §9)

- **Rollback review trigger:** unexpected booking/hold failures **above
  2% over 30 minutes with at least 50 attempts**. Expected no-supply,
  validation errors, and user cancellations do **not** count as failures.
  Define the counter (attempt = quote→hold/booking attempt reaching the
  API; failure = 5xx/unexpected 4xx) and dashboard it before pilot.
- **Immediate stop/freeze + incident review** on any of: duplicate
  booking, data exposure, production data corruption, payment mismatch,
  unsafe dispatch. (Payments disabled at pilot, but cash-ledger mismatch
  counts as payment mismatch for this purpose.)
- Freeze procedure: freeze affected writes, preserve committed trips and
  ledger, reconcile inventory, then perform the rehearsed coordinated
  rollback (§4.7). Never both writers during freeze or rollback. No
  automatic destructive rollback; a human owner-approved decision flips
  modes.
- Also freeze on: capabilities/version mismatch in production, index
  diff non-empty after deploy, staff MFA lockout affecting safety queue,
  scanner/evidence misbehaviour if ever enabled.

## 5a. Rehearsal automation (Tranche 5, dry-run only)

- **Planner:** `node server/scripts/staging-plan.js [--json]` prints the
  full plan (required env var **names** only, synthetic Surat invite-only
  seed plan, index checklist generated from Mongoose schema definitions
  without connecting, cutover/rollback steps, freeze triggers, go/no-go).
  It never connects to a DB or network and refuses with exit 2 when the
  environment looks like production (`tripzova.in`/`api.tripzova.in`,
  any `mongodb+srv://`, production database names, production mode
  flags — patterns reused from `server/config/isolation.js`).
- **Synthetic seed:** `node server/scripts/staging-seed.js [--json]` is
  dry-run by default and prints the synthetic documents it would insert
  (`.invalid` identities, invited/pending only — approval still goes
  through the real clearance path). Writing requires **all** of
  `--apply`, `TRIPZOVA_STAGING_SEED_CONFIRM=synthetic-only`, and the
  isolated staging isolation shape with the `tripzova_staging` database;
  any guard failure exits nonzero before connecting. The Tranche 5
  workstream never ran it with `--apply`.
- **Unit tests:** `TMPDIR=$HOME/workspace/tmp node --test
  server/test/tranche5.test.js` (from `server/`: `node --test
  test/tranche5.test.js`) — production refusal, names-only env list,
  Tranche 4 index checklist, synthetic-only seed plan/guard. No
  DB/network/Edge needed.
- **Provisioning plan:** `docs/STAGING_PROVISIONING.md` (hostnames,
  identity, secrets by name only, synthetic seed, rehearsal automation).
  Plan only — nothing here provisions staging or touches production.

## 6. Browser-suite readiness (PC Edge)

- `server/test/customer.browser.cjs` (`npm --prefix server run
  test:customer`) launches Playwright `chromium` with
  `channel:'msedge'` — it needs **Microsoft Edge on the owner PC** and
  cannot run in this VM (no Edge; Tranche 1/2 both skipped it). Its
  evidence fixtures already use `fixture-doc` document policy.
- Readiness checklist (PC, owner present/idle confirmed): extract
  Tranche 2 JS ZIP first (PC mixed until then); `client/dist` built with
  `TRIPZOVA_DEPLOY_TARGET=local`; `TMPDIR` on workspace disk (VM `/tmp`
  too small for mongod — same caution on PC temp); provider env vars
  stripped; disposable in-memory replica set only.
- **Ops suite (Tranche 5):** `server/test/ops.browser.cjs`
  (`node --test server/test/ops.browser.cjs` on the PC) covers the admin
  owner-ops surfaces (commission agreements, settlements, refund
  reversal, cancellation reviews, launch invites, launch metrics),
  partner settlements (`/partner/settlements`), and driver declared work
  (`/driver/declared`) with synthetic fixture data, 390/820/1440
  no-horizontal-overflow checks, and screenshots to `docs/phase-5d/`.
  Same harness pattern as `customer.browser.cjs` (disposable in-memory
  replica set, `.invalid` accounts, non-origin requests aborted). If the
  `msedge` launch fails it skips cleanly with a clear message (verified
  in the VM: 1 skipped, exit 0) — a skip is **not** a pass.
  `customer.browser.cjs` is unchanged and not weakened.
- Pass criteria before pilot: browser journey green on Edge, plus
  390/820/1440 frame checks, keyboard/screen-reader/200%-zoom pass
  (D5 still unverified — Figma parity not claimed), and alias-redirect
  spot checks in a real browser.
- Until the Edge suites have run green at least once on the exact build
  candidate, cutover readiness is **not** established, however green the
  server suite (89/89 at Tranche 2) is.

### Tranche 5 status (workstream C, 30 Dec 2026)

Delivered in the VM copy only: `server/scripts/staging-plan.js`
(dry-run planner), `server/scripts/staging-seed.js` (dry-run-default
synthetic seed with triple-guarded `--apply`, never applied),
`server/test/tranche5.test.js` (9/9 standalone), `server/test/ops.browser.cjs`
(Edge suite; skips cleanly without Edge, screenshots to `docs/phase-5d/`
when run on the PC), this section, and `docs/STAGING_PROVISIONING.md`.
No deploy, push, production access, or provider contact. Blockers
unchanged: owner-provisioned staging hostnames/secrets, document-policy
types, staff MFA enrolment, Edge run on the PC, licensing/CA-GST.

## 7. Go / no-go for Surat pilot (all must be yes)

Staging rehearsal (§4) passed end-to-end incl. rollback drill; indexes
verified (§3); document policy configured; staff MFA enrolled; safety
staffing/escalation actually staffed or UI honestly unmonitored with 112
guidance (never claim SOS dispatch); licensing + CA/GST sign-off obtained
(see `docs/OWNER_POLICY_TRANCHE3.md` blockers); rollback trigger
dashboard live; Edge browser suite green; explicit owner authorisation
for the production switch recorded. Any "no" = stay in staging.
