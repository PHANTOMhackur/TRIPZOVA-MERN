# TRIPZOVA — Tranche 4 Report (owner-policy operations wiring)

Date: 30 December 2026. Implemented in VM copy
`~/workspace/projects/TRIPZOVA-LOCAL`; non-JS files written back to PC,
changed `.js` packaged in `TRIPZOVA-LOCAL-TRANCHE4-JS.zip` for owner
extraction (PC safeguard blocks script writes). **PC tree is mixed
until that ZIP is extracted — do not run/deploy from PC before
extraction.** No deploy, GitHub push, production DB/API, live
payments/refunds/payouts, OTP/email/SMS/WhatsApp, or secrets touched.
Owner answers remain configurable policy, not live; feature flags stay
off / fail-closed. Mandatory document types still not supplied and not
invented — approvals remain blocked.

## Mechanisms wired (all with regression tests)

New `server/v2/ownerOps.js` + 8 models; staff writes are scoped-MFA
and audit-logged transactionally. Details:
`docs/OWNER_POLICY_TRANCHE4.md`.

- **Commission agreements:** finance draft, author≠approver approval,
  effective-window lookup, rate snapshotted into quote terms at quote
  time (7.5% only under approved agreement; default 5%).
- **Refund reversal:** proportional, capped at commission taken,
  idempotent, immutable posting, gateway disabled.
- **No-show / exemption reviews:** request + operations decision;
  approved no-show charges min(10%, ₹100) ledger-only, no auto debit;
  approved exemption makes cancellation fee ₹0 in preview and cancel.
- **Settlement statements:** weekly IST generation from postings,
  verified payment recording, dispute approval, past-grace restriction
  of new quotes (`SETTLEMENT_RESTRICTED`), existing trips honoured,
  partner self-read.
- **Declared work:** driver-declared offline/other-platform periods
  loaded into transactional duty checks.
- **Surat/invite gate:** invite + separate approval; owner-policy
  quotes require approved invite covering approved area + approved
  partner + no freeze.
- **Launch metrics:** quote attempts recorded; rolling-window
  assessment (rollback review >2% unexpected / 30 min / ≥50 attempts);
  severe events freeze new quotes; staff-only release; no destructive
  auto-rollback.

## Figma

UNVERIFIED again: PC idle could not be confirmed (frontmost app
indistinguishable, Figma/Chrome minimised, user recently active), so
no input was sent and Figma was never edited/commented/shared. No
tokens verified. Unblock: owner confirms PC idle / go-ahead to
foreground Figma, or exports variables/screenshots.

## Tests

- Before: 99/99 server, client build clean.
- After: **100/100 server tests** (new `server/test/tranche4.test.js`
  DB flow covering every mechanism above; Tranche 3 fixture updated to
  seed an approved Surat invite now that the gate is enforced),
  0 fail/skip; client build clean with
  `TRIPZOVA_DEPLOY_TARGET=local`; `node --check` clean on all
  `server/v2/*.js` and changed tests. Browser/Edge suite not run
  (no Edge in VM, PC idle unconfirmed).

## Write-back

Changed `.js` (7) in `TRIPZOVA-LOCAL-TRANCHE4-JS.zip`, paths
preserved: `server/v2/ownerOps.js` (new), `server/v2/models.js`,
`server/v2/engine.js`, `server/v2/inventory.js`,
`server/v2/router.js`, `server/test/tranche4.test.js` (new),
`server/test/tranche3.test.js`. Extract into the PC project root,
overwriting. Non-JS changed files (this report,
`docs/OWNER_POLICY_TRANCHE4.md`, updated
`SOURCE_AUDIT_REMEDIATION.md`) written directly to PC after conflict
check.

## Remaining blockers

Exact mandatory document types per partner/driver kind; CA/GST
invoicing sign-off; Gujarat aggregator licensing/fare review; staging
infrastructure + deployment identity; ClamAV/private-storage
deployment; safety staffing/dispatch verification; Razorpay
merchant/settlement approval; Figma idle window/export; browser suite
on PC Edge. Index creation for the 8 new collections is required
before any deployment (see docs/OWNER_POLICY_TRANCHE4.md).

## Proposed next tranche

After ZIP extraction: Figma Foundations pass on idle PC + true UI
parity at 390/820/1440 (incl. admin/partner/driver surfaces for the
new ops endpoints), browser suite on PC Edge, staging provisioning +
cutover rehearsal with index checklist, document-types configuration
once owner/legal supplies the list, then provider phases (ClamAV,
photos, Razorpay sandbox) only as each is approved.
