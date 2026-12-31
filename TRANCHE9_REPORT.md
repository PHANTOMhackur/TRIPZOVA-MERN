# Tranche 9 — Coverage recount, code-fixable partials, owner/legal pack (30 Dec 2026)

No deploy/push/production/live providers/secrets. Owner policy remains
configurable, not live; payments/tours/coupons/rewards/scanner/photos
fail-closed. Mandatory document types still not supplied/activated —
approvals remain blocked. Edge browser suite skipped (PC idle not
confirmed); skip is not a pass.

## Requirement coverage recount (honest)

See `docs/REQUIREMENT_COVERAGE_TRANCHE9.md`.

| Status | Phase 5C | Tranche 9 recount |
|---|---:|---:|
| Implemented and tested | 11 | 10 |
| Partially implemented | 124 | 131 |
| Missing | 14 | 5 |
| Implemented but unverified | 8 | 10 |
| Blocked by external integration | 14 | 14 |
| Blocked by business policy | 5 | 6 |
| Total | 176 | 176 |

*Phase 5C policy count was 5; tours rows moved to policy under
rides-only scope. Zero rows promoted to "tested" by Tranches 1–8 under
an honest bar (live UI both actions + server tests + browser evidence
+ nothing fail-closed): the skipped Edge suite is the binding
constraint. Partial-or-better (151/176) must not be quoted as percent
complete. Tranche 9 fixes below strengthen partials; they do not
promote rows to tested without browser evidence.

Still missing (5): owner-driver role model, customer directory
(privacy), campaign creation x2 (behind flag), driver income
(compensation policy).

## Code-fixable partials implemented

- Notifications: readAt, unread/type filters, unreadCount,
  mark-read/read-all idempotent own-only; customer + operations UI.
- Server-side filters: bookings state, records state/search, saved
  kind, help cases status/kind, reviews inbox status + summary
  (partner published-only preserved).
- Help-case Idempotency-Key (replay, KEY_REUSED 409, race-safe unique
  partial index, safety outbox once); review report/create stable
  replay/conflict responses.
- Chatbot publish validation: dead-end leaves and duplicate sibling
  questions/roles rejected at publish; admin search/count/hints.
- Partner monthly analytics (IST, recorded paise only, not a payout
  statement) + driver activity counts (payroll:false, no wage rule
  invented); accessible tabs/tables.
- CSV exports: own records + partner statements, 10,000-row cap,
  audit-logged, UI download links.

New indexes before any deployment: `notifications
{recipient,readAt,_id}`; `helpCases {owner,idempotencyKey}` unique
partial.

## Owner/legal decision pack

`docs/OWNER_LEGAL_DECISION_PACK.md` (579 lines): PROPOSED document
types per partner/driver/vehicle kind (not activated, illustrative
config marked DO NOT APPLY), CA/GST questions, Gujarat licensing
checklist, staging choices, ClamAV/photo/Razorpay/safety options
(costs UNKNOWN unless sourced), D-01–D-18 sign-off table, go/no-go
checklist. Not legal/tax advice.

## Tests

- Before: 121/121 server, client build clean.
- After: **129/129 server tests**, 0 fail/skip (8 new in
  `server/test/tranche9.test.js`), parent re-run verified. Client
  build clean with `TRIPZOVA_DEPLOY_TARGET=local`. `node --check`
  clean on changed server JS. Tests need TMPDIR on main disk in VM.

## Write-back

Non-JS files written directly to PC after conflict check; changed
`.js` packaged in `TRIPZOVA-LOCAL-TRANCHE9-JS.zip` for owner
extraction into the PC project root (PC safeguard blocks script
writes). PC tree is mixed until extracted — do not run/deploy from
PC before then.

## Remaining blockers

Mandatory document types (owner/legal decision pack ready for
sign-off); CA/GST; Gujarat licensing; staging hostnames/secrets +
deployment identity; ClamAV/private storage; safety staffing;
Razorpay merchant approval; Edge suites green on PC; index creation
before deployment.
