# TRIPZOVA — Tranche 6 Report (contract-gap closure)

Date: 30 December 2026. Implemented in VM copy
`~/workspace/projects/TRIPZOVA-LOCAL`; non-JS files written back to PC,
changed `.js` packaged in `TRIPZOVA-LOCAL-TRANCHE6-JS.zip` for owner
extraction (PC safeguard blocks script writes). **PC tree is mixed
until that ZIP is extracted — do not run/deploy from PC before
extraction.** No deploy, GitHub push, production DB/API, live
payments/refunds/payouts, OTP/email/SMS/WhatsApp, or secrets touched.
Owner policy remains configurable, not live; payments/tours/coupons/
rewards/scanner/photos stay fail-closed. Mandatory document types
still not supplied and not invented — approvals remain blocked.

## Contract gaps closed (server + UI)

- **Refund reversals readable**: `GET /control/refund-reversals`
  (finance, optional `?booking=&partner=`) and `/:id` detail; admin
  list with booking filter + detail view in the finance area.
- **Requester/reason/history**: `history:[{status,actor,reason,at}]`
  on commission agreements, cancellation reviews and launch invites,
  appended on create and every decision (legacy rows read `[]`);
  lists include reason/requestedBy/decidedBy/decisionReason/updatedAt;
  admin UI shows them compactly.
- **Settlement status derived server-side**: lists (admin + partner)
  derive status/outstanding/restriction at read time with no DB write
  on GET, so a stale stored status can no longer mislead; UI trusts
  server fields and client-side derivation was removed.
- **Partner endpoints + UI**: raise settlement dispute
  (`POST /partner/settlements/:id/dispute`, idempotent by key, replay
  safe, approved cannot re-raise, rejected may), payment-status
  (`GET /partner/settlements/:id/payment-status`), cancellation
  review status list/detail (own only). Partner UI wires all three
  with honest fail-closed copy (no auto debit, pending charges
  nothing).
- **Declared work edit/delete/idempotency**: optional idempotency key
  on create (replay vs `KEY_REUSED`), own-only `PATCH`/`DELETE`,
  audit-logged; driver UI sends a stable key per attempt and offers
  edit (prefilled) and delete (confirm).
- **Launch metrics GET is pure read**: it never creates a freeze and
  reports `assessmentOnly`/`freezeWouldTrigger`; freeze creation moved
  to audited `POST /control/launch-metrics/assess` (severe-event POST
  unchanged). Freeze history list/detail endpoints + admin UI.
  Latent bug fixed: parallel queries on one transaction session in
  `assessLaunch` (`ConflictingOperationInProgress`) are now sequential.

Full API contract: `docs/OWNER_POLICY_TRANCHE6.md`.
New indexes before any deployment: `declaredWork.idempotencyKey`
(unique sparse), `refundReversals.partner+_id`.

## Figma

UNVERIFIED again: PC idle could not be confirmed (user recently
active), so no input was sent; Figma was never
edited/commented/shared. Unblock: owner confirms PC idle / go-ahead
to foreground Figma, or exports variables/screenshots.

## Tests

- Before: 109/109 server, client build clean.
- After: **118/118 server tests** (9 new `tranche6.test.js` covering
  reversal list/detail + scope/MFA denial, history + legacy rows,
  derived settlement status without DB write, dispute
  raise/replay/staff sync, payment-status ownership, partner review
  ownership, declared-work idempotency/edit/delete, launch GET purity
  → assess freeze → history), 0 fail/skip; client build clean with
  `TRIPZOVA_DEPLOY_TARGET=local`; `node --check` clean on changed
  `.js`. Edge browser suite still needs a green run on owner PC.

## Write-back

Changed `.js` (3) in `TRIPZOVA-LOCAL-TRANCHE6-JS.zip`, paths
preserved: `server/v2/ownerOps.js`, `server/v2/models.js`,
`server/test/tranche6.test.js`. Extract into PC project root,
overwriting. Non-JS changed files written directly to PC after
conflict check: `client/src/OwnerOpsAdmin.jsx`,
`client/src/OwnerOpsPartner.jsx`, `client/src/owner-ops.css`,
`client/src/owner-ops-partner.css`, `docs/OWNER_POLICY_TRANCHE6.md`,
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
