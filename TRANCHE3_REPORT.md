# TRIPZOVA — Tranche 3 Report (owner-approved configurable policy)

Date: 30 December 2026. Owner approved all answers in
`TRIPZOVA_OWNER_ANSWERS.pdf` as **configurable policy, not live activation**.
Implemented in VM copy `~/workspace/projects/TRIPZOVA-LOCAL`; non-JS files
written back to PC, changed `.js` packaged in
`TRIPZOVA-LOCAL-TRANCHE3-JS.zip` for owner extraction (PC safeguard blocks
script writes). **PC tree is mixed until that ZIP is extracted — do not
run/deploy from PC before extraction.** No deploy, GitHub push, production
DB/API, live payments/refunds/payouts, OTP/email/SMS/WhatsApp, or secrets
touched. Feature flags stay off / fail-closed.

## Policy implementation (version owner-2026-12-30-v1, stage configurable_not_live)

New `server/v2/ownerPolicy.js`: a booking policy only carries owner answers
when it explicitly embeds `ownerPolicy`; legacy policies keep exact legacy
behaviour and existing quote/booking snapshots are never rewritten.
Config overrides cannot exceed owner caps or enable surge/night charges,
online payments, tours/coupons/rewards, monitored-SOS claims, or evidence
auto-deletion.

1. Commission 5% standard, 7.5% max only approved agreement; base excludes
   GST and pass-through tolls/parking/state; proportional refund reversal;
   none on unfulfilled/cancellation fees. Completion posting in engine.
2. Partner fares admin-approved before publication (`RATE_NOT_APPROVED`),
   no surge, minimum-km default 0, night ₹0, extra km/minute blocks when
   tariff absent (`TARIFF_ABSENT`), GST/pass-through fare fields snapshotted
   (GST rate null + `ca_approval_required` until CA sign-off).
3. Cancellation free ≥6h, inside min(10%, ₹100) with review flag; no-show
   conditions (arrival + 15-min grace + contact + review) in pure policy.
4. Cash states: driver report ≠ customer acknowledgement, completion
   blocked unacknowledged; IST Mon–Sun settlement, statement Monday, due
   end of Wednesday IST, +48h grace, restrict-new/honour-existing.
5. Advance 20%/80% calculation + refund targets (initiate 2 working days,
   bank estimate 5–10, never promised); Razorpay sandbox-only metadata,
   real payments still disabled.
6. Driver duty: 8h driving / 8h duty rolling 24h, 30-min rest after ≤4h
   continuous, 12h consecutive off; transactional duty check in inventory;
   shift creation enforces 12h off.
7. Safety: unmonitored incident reporting + call 112 everywhere in UI/API
   capabilities; no SOS dispatch claim until staffing/escalation/delivery/
   drills verified. Target 24×7 / 5-min ack recorded as targets only.
8. Evidence: ClamAV adapter contract (only exact `clean` passes, failure
   503, nothing stored, no manual bypass), 12-month retention proposal,
   no auto-deletion. Mandatory document types still not supplied —
   approvals remain blocked (`DOCUMENT_POLICY_UNCONFIGURED`).
9. Launch: Surat invite-only gate + rollback trigger (>2% unexpected
   booking/hold failures / 30 min / ≥50 attempts; severe events freeze;
   no destructive auto-rollback) in policy + rehearsal docs.
10. Scope rides-only: tours sales flow/links hidden in UI, coupons/rewards
    off, server blocks coupons/tours under owner-policy scope.

## Figma

UNVERIFIED again: PC idle could not be confirmed (frontmost app
indistinguishable; Figma/Chrome minimised), so no input was sent and Figma
was never edited/commented/shared. See `FIGMA_TOKENS_TRANCHE3.md`.
Unblock: owner confirms PC idle / go-ahead to foreground Figma, or exports
variables/screenshots.

## Docs

`docs/OWNER_POLICY_TRANCHE3.md`, `docs/LEGACY_ALIAS_INVENTORY.md`
(46 legacy public files, dead page wrappers, alias tables, archive plan,
no deletion), `docs/STAGING_CUTOVER_REHEARSAL.md` (Surat pilot, synthetic
staging, index checklist incl. bookingReturns/photoStages, rollback/freeze
triggers, browser suite needs PC Edge, never legacy+V2 writers).

## Tests

- Before: 89/89 server, client build clean.
- After: **99/99 server tests** (10 new in `server/test/tranche3.test.js`;
  one stale safety-copy regex updated to the new 112 wording), 0 fail/skip;
  client build clean with `TRIPZOVA_DEPLOY_TARGET=local`; `node --check`
  clean on all changed `.js`.

## Write-back

Changed `.js` (13) in `TRIPZOVA-LOCAL-TRANCHE3-JS.zip`, paths preserved:
extract into the PC project root, overwriting. Non-JS changed files
(8 `.jsx`, this report, `FIGMA_TOKENS_TRANCHE3.md`, 3 docs) written
directly to PC after conflict check.

## Remaining blockers

Mandatory document types per partner/driver kind (exact list needed);
CA/GST invoicing sign-off; Gujarat aggregator licensing/fare review;
staging infrastructure + deployment identity; ClamAV/private storage
deployment; safety staffing/dispatch verification; Razorpay merchant/
settlement approval; Figma idle window/export. Not yet wired: per-partner
commission agreements, refund-reversal endpoint, no-show action, settlement
statements/restriction enforcement, declared offline work, Surat/invite
enforcement fields, launch metrics automation, cancellation exemption
review workflow.

## Proposed next tranche

After ZIP extraction: Figma Foundations pass on idle PC + true UI parity,
browser suite on PC Edge, staging provisioning + cutover rehearsal,
document-types configuration once owner/legal supplies list, then provider
phases (ClamAV, photos, Razorpay sandbox) only as each is approved.
