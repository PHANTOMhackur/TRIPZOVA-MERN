# TRIPZOVA — Tranche 5 Report (owner-ops UI + staging rehearsal automation)

Date: 30 December 2026. Implemented in VM copy
`~/workspace/projects/TRIPZOVA-LOCAL`; non-JS files written back to PC,
changed `.js` packaged in `TRIPZOVA-LOCAL-TRANCHE5-JS.zip` for owner
extraction (PC safeguard blocks script writes). **PC tree is mixed
until that ZIP is extracted — do not run/deploy from PC before
extraction.** No deploy, GitHub push, production DB/API, live
payments/refunds/payouts, OTP/email/SMS/WhatsApp, or secrets touched.
Owner policy remains configurable, not live; payments/tours/coupons/
rewards/scanner/photos stay fail-closed. Mandatory document types
still not supplied and not invented — approvals remain blocked.

## UI surfaces (real API states only, no fake data)

- **Admin** (`client/src/OwnerOpsAdmin.jsx`, scope-gated nav in
  `Admin.jsx`): commission agreements (finance; draft/approve/reject/
  revoke, author-cannot-approve), settlements (finance; generate,
  verified-payment recording with idempotency key, dispute decision,
  restriction explanation, no-auto-debit), refund reversal (finance;
  ledger-only, gateway disabled), cancellation reviews (operations;
  evidence fields, approve/reject, min(10%, ₹100) cap copy), launch
  invites (operations; Surat default, inviter-cannot-approve), launch
  metrics (operations; attempts/failures/freeze status, severe-event
  report, freeze release with confirm). Loading/empty/error+retry,
  labelled inputs, aria-live, 44px targets, 390/820/1440 CSS with
  `--tz-*` tokens. Scoped-MFA verification remains required; server
  error codes surfaced honestly.
- **Partner** (`client/src/OwnerOpsPartner.jsx`): Settlements tab —
  own statements, outstanding, restriction warning derived exactly as
  the server gate, existing trips honoured, no auto debit.
- **Driver**: Declared work tab — list + declare offline/other-platform
  periods counting toward duty caps, client validation mirroring
  server (≤24h, driving ≤ period).
- **Partner booking detail**: no-show report action (assigned/arrived)
  with evidence fields; staff review decides, pending charges nothing,
  approved fee capped, no automatic debit; replay handled.

Known contract gaps (documented, not papered over): no GET for refund
reversals; review/agreement lists omit requester/reason fields;
settlement list status can be stale until a write refreshes it (UI
derives restriction from dates/amounts); no partner dispute-raising,
payment, or review-status endpoints; declared work has no edit/delete
or idempotency; launch-metrics GET can create a freeze (assessLaunch
side effect); no freeze history endpoint.

## Staging / cutover rehearsal automation (dry-run only)

- `server/scripts/staging-plan.js`: dry-run planner, never connects;
  refuses production-looking env (exit 2, no values echoed); env var
  names only; synthetic Surat seed plan; index checklist generated
  from schema definitions (56 collections, incl. all 8 Tranche 4
  collections); cutover/rollback/freeze/go-no-go steps. `--json`.
- `server/scripts/staging-seed.js`: dry-run by default; writes only
  with `--apply` + confirm env + isolation checks + staging DB name.
  Never applied.
- `docs/STAGING_PROVISIONING.md` (new) and
  `docs/STAGING_CUTOVER_REHEARSAL.md` updated (Tranche 4 indexes,
  automation usage, ops browser suite, Tranche 5 status).
- `server/test/ops.browser.cjs`: Edge (msedge) suite for admin
  owner-ops, partner settlements, driver declared work; 390/820/1440
  overflow checks; screenshots to `docs/phase-5d/`. Skips cleanly
  without Edge — **skip is not a pass**; needs green run on owner PC.

## Figma

UNVERIFIED again: PC idle could not be confirmed (VS Code/Figma/Chrome
windows present, none foreground, user recently active), so no input
was sent and Figma was never edited/commented/shared. Unblock: owner
confirms PC idle / go-ahead to foreground Figma, or exports
variables/screenshots.

## Tests

- Before: 100/100 server, client build clean.
- After: **109/109 server tests** (9 new `tranche5.test.js` staging
  planner/seed guard tests), 0 fail/skip; client build clean with
  `TRIPZOVA_DEPLOY_TARGET=local`; `node --check` clean on new scripts/
  tests; planner `--json` and seed dry-run exit 0; ops browser suite
  skipped in VM (no Edge).

## Write-back

Changed `.js` (3) in `TRIPZOVA-LOCAL-TRANCHE5-JS.zip`, paths preserved:
`server/scripts/staging-plan.js`, `server/scripts/staging-seed.js`,
`server/test/tranche5.test.js`. Extract into PC project root,
overwriting. Non-JS changed files written directly to PC after
conflict check: `client/src/OwnerOpsAdmin.jsx`,
`client/src/owner-ops.css`, `client/src/Admin.jsx`,
`client/src/OwnerOpsPartner.jsx`, `client/src/owner-ops-partner.css`,
`client/src/Operations.jsx`, `server/test/ops.browser.cjs`,
`docs/STAGING_PROVISIONING.md`, `docs/STAGING_CUTOVER_REHEARSAL.md`,
this report.

## Remaining blockers

Exact mandatory document types; CA/GST sign-off; Gujarat licensing;
owner-provisioned staging hostnames/secrets + deployment identity;
ClamAV/private storage; safety staffing; Razorpay merchant approval;
Figma idle window/export; Edge browser suites green on PC; index
creation before any deployment.

## Proposed next tranche

After ZIP extraction: Figma Foundations pass + UI parity, Edge suites
on PC, staging provisioning + rehearsal with synthetic seed,
document-types configuration once supplied, provider phases
(ClamAV, photos, Razorpay sandbox) only as each is approved.
