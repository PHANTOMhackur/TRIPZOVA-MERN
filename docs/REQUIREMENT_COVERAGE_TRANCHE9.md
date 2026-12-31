# TRIPZOVA — Requirement coverage recount (Tranche 9)

Date: 30 December 2026. Scope: read-only recount in the VM working copy
(`~/workspace/projects/TRIPZOVA-LOCAL`). No code was edited and no test
suite was re-run for this recount; test evidence is taken from the
tranche reports cited below. Nothing here deploys, publishes policy, or
enables a provider.

Sources read: `FEATURE_CHECKLIST.md` (176 IDs, primary + alternate
action per ID), `REMAINING_REQUIREMENTS.md` (Phase 5C register, the
"before" count), `SOURCE_AUDIT_REMEDIATION.md` (Tranche 1, incl.
Tranche 2/4 updates), `TRANCHE2_REPORT.md` … `TRANCHE8_REPORT.md`,
`docs/OWNER_POLICY_TRANCHE3.md`, `docs/OWNER_POLICY_TRANCHE4.md`,
`docs/OWNER_POLICY_TRANCHE6.md`, plus spot-checks of live (non-legacy)
code in `server/v2/*.js`, `client/src/{Admin,Operations,OwnerOpsAdmin,
OwnerOpsPartner}.jsx`, `client/src/customer/*.jsx`, and
`server/test/*` to verify whether a claimed mechanism actually exists
and is wired to a UI. Legacy trees (`client/src/pages/**`,
`client/public/legacy/**`) were treated as not implemented, consistent
with the Tranche 8 quarantine assertion.

## Headline result

| Status | Before (Phase 5C) | After (Tranche 9 recount) | Δ |
|---|---:|---:|---:|
| Implemented and tested | 11 | **10** | −1 |
| Partially implemented | 124 | **131** | +7 |
| Missing | 14 | **5** | −9 |
| Implemented but unverified | 8 | **10** | +2 |
| Blocked by external integration | 14 | **14** | 0 |
| Blocked by business policy approval | 5 | **6** | +1 |
| **Total** | **176** | **176** | 0 |

Read this correctly: Tranches 1–8 did a large amount of real work
(server suite 41 → 82 → 89 → 99 → 100 → 109 → 118 → 118 → 121 tests,
all passing at each tranche; client build clean throughout), but
almost all of it **strengthened mechanisms inside rows that were
already partial** — audit remediation, owner-policy wiring, contract
closure, design tokens — rather than completing whole checklist rows
end-to-end. Under the promotion bar below, **zero rows were promoted
to "implemented and tested"**, one row was demoted by the owner's
rides-only launch scope, nine "missing" rows turned out to be partial
(register lag, already flagged in Tranche 1 audit item E8), and two
policy-blocked settlement rows became implemented-but-unverified.
The partial count rising is therefore mostly a correction of the old
register, not a regression — except tours (rows 16–18), which were
deliberately switched off.

## Methodology

The six Phase 5C categories were kept unchanged so before/after is
comparable. A row was moved only on positive evidence in the sources
above; otherwise its Phase 5C classification stands.

**Promotion to "implemented and tested"** requires all of:

1. The primary *and* alternate action from `FEATURE_CHECKLIST.md` are
   reachable in the live UI (not a legacy page, not a disabled
   fieldset, not an API with no screen).
2. Automated evidence exercises the workflow: server tests for the API
   contract **and** a browser run for the UI path. This matches the
   original register, where every "tested" customer row cites browser
   exercise, and "implemented but unverified" is defined as "both
   actions have not been independently verified in the browser".
3. No part of the row's primary action is fail-closed behind an
   unapproved provider, unconfigured policy, or launch-scope flag.

Consequence: because the Edge browser suite was **skipped in every
tranche that mentions it** (T2, T4, T5, T6, T8 — no Edge in the VM, PC
idle unconfirmed; "skip is not a pass"), and T7 was CSS-only, no
partner/driver/admin row built or touched in T1–T8 can honestly be
promoted, however good its server tests are. Server-tested + UI-built
rows land in "implemented but unverified" at best, and only when no
known functional gap remains; otherwise they stay partial.

**Other rules applied:**

- *Missing → partial* when a real API and/or UI for the workflow
  exists and is tested at some level, even if a screen, alternate
  action, or execution step is absent. "No complete workflow" is not
  the same as "nothing exists".
- *Policy/external categories* are used only when that blocker is the
  primary reason the row cannot be completed **as a customer/operator
  facing feature**. Rows that are partial for code reasons *and* also
  touch a provider/policy stay partial, with the blocker flagged in
  the text — this preserves the original register's convention
  (e.g. GPS-less active-trip rows were partial, not external).
  Building a screen behind a fail-closed flag counts as code-fixable
  even when enabling it needs approval (tours admin, campaign draft).
- *Demotion* when owner-approved scope switched a working feature
  off: a hidden sales flow is not "implemented and tested" for launch
  coverage, whatever the underlying code does.
- Configurable owner policy (T3–T6) is **not live**: values are
  owner-approved defaults in code/fixtures, flags off. A row whose
  mechanism is wired and server-tested under that policy can leave
  "policy-blocked", but cannot be called live or launch-ready.
- Visual/Figma parity is excluded from these counts, as in the
  original register. T7 verified Figma tokens (Inter, `#00796E`
  palette, geometry) and T8 bundled Inter; per-frame parity at
  390/820/1440 for 176 IDs remains unverified.

## Count by group

Groups are the checklist areas: Explore 1–52, Account 53–89,
Traveller (partner) 90–124, Driver 125–137, Admin 138–171,
System 172–176. Cell format: before → after.

| Group | n | Tested | Partial | Missing | Unverified | External | Policy |
|---|---:|---|---|---|---|---|---|
| Explore | 52 | 7 → **6** | 38 → **36** | 0 → 0 | 0 → 0 | 5 → 5 | 2 → **5** |
| Account | 37 | 4 → 4 | 21 → 21 | 0 → 0 | 3 → 3 | 8 → 8 | 1 → 1 |
| Traveller | 35 | 0 → 0 | 27 → **30** | 6 → **3** | 1 → **2** | 0 → 0 | 1 → **0** |
| Driver | 13 | 0 → 0 | 10 → 10 | 1 → 1 | 1 → 1 | 1 → 1 | 0 → 0 |
| Admin | 34 | 0 → 0 | 24 → **30** | 7 → **1** | 2 → **3** | 0 → 0 | 1 → **0** |
| System | 5 | 0 → 0 | 4 → 4 | 0 → 0 | 1 → 1 | 0 → 0 | 0 → 0 |
| **Total** | **176** | **11 → 10** | **124 → 131** | **14 → 5** | **8 → 10** | **14 → 14** | **5 → 6** |

Structural observations the totals hide:

- **No Traveller, Driver, Admin, or System row has ever reached
  "tested"** — all 10 tested rows are Explore (1, 5, 11, 19, 23, 29)
  and Account (53, 65, 70, 81). This is a verification gap at least as
  much as a build gap: those surfaces have extensive server tests.
- Rows **38–52 are the same five city-ride states duplicated for
  Economy / Dzire / Innova** (15 partials). Fixing the shared flow
  once moves 15 rows; the count overstates distinct work remaining.
- Conversely, single shared workspace views cover many Traveller/Admin
  IDs, so one screen can close several rows — and one missing detail
  view can hold several rows partial.

## Every row that moved (14 rows)

### Demoted by owner launch scope: tours off (rides-only, T3)

| ID | Row | Before | After | Evidence |
|---:|---|---|---|---|
| 16 | Explore/tours | Tested | **Policy** | T3 scope: tour sales flow/links hidden; `Explore.jsx` renders an honest "Tours are not available" notice for `/tours`; server blocks tour quotes under owner-policy scope (`TOURS_DISABLED`). Code exists, feature deliberately off until a later launch phase. |
| 17 | Explore/tour | Partial | **Policy** | Same: itinerary→checkout cannot be exercised as a sales flow while scope is rides-only. |
| 18 | Explore/tourdone | Partial | **Policy** | Same: no tour reservation can be created under current scope. |

### Policy-blocked → implemented but unverified: settlements (T3–T6)

Owner policy approved cash-pilot weekly settlement (Mon–Sun IST,
statement Monday, due Wednesday, +48h grace, restrict-new/
honour-existing, no auto-debit) as configurable policy. T4 wired
statements, verified-payment recording, disputes, restriction of new
quotes; T5 built partner + admin UI; T6 closed contract gaps
(derived status on read, partner dispute raise/replay, payment-status,
history). Server-tested in `tranche4.test.js`/`tranche6.test.js`.
Not promoted to tested: UI never browser-verified; policy not live;
CA/GST and payout execution still outstanding.

| ID | Row | Before | After |
|---:|---|---|---|
| 114 | Traveller/payout — Settlement details · Raise dispute | Policy | **Unverified** |
| 156 | Admin/settlement — Payout details · View ledger / Audit log | Policy | **Unverified** |

### Missing → partial: register lag (mechanism existed, screen/gap remains)

These were already doubted in Tranche 1 (audit E8: "several 'missing'
rows now have APIs — review replies, moderation, tour management").
Spot-checks confirm the APIs and, where noted, tests; none has a
complete live UI workflow, so none goes above partial.

| ID | Row | Evidence for partial | Remaining gap |
|---:|---|---|---|
| 116 | Traveller/feedback | `GET /reviews/inbox` (partner/admin) in `customer.js`; partner reply/moderation flow tested in `phase5c.cjs`; T2 partner surface shows own (onboarding) reviews | No partner UI for business (ride) reviews |
| 117 | Traveller/reply | `POST /reviews/:id/reply` + moderated `pendingReply` approval, tested in `phase5c.cjs` (owner-only, publish after approval) | No partner reply UI; cancel path unexercised |
| 119 | Traveller/analytics | Partner overview metrics (fleet, requests, completed/cancelled, gross, earnings, outstanding) in `Operations.jsx` from `/operations` aggregates | All-time counts only; no monthly performance view/API |
| 150 | Admin/dispatchcase — Find backup driver | T1/T2: return-overrun raises operations exception case; `BookingReturn` state machine, staff-only resolution (`/control/cases/:id/return-conflict/resolve`), next trip blocked while unresolved; tested `tranche2.test.js` | No backup-driver search/assignment workflow; buffer/backup rules are owner policy |
| 152 | Admin/finance — Settlement hold | T4/T6: past-grace outstanding restricts new quotes (`SETTLEMENT_RESTRICTED`), derived status, dispute lifecycle, history in admin UI | No manual hold/release action; audit-history view is per-object history, not a dedicated screen |
| 154 | Admin/refunds — Refund approval | Refund-due postings, cancellation/no-show/exemption review approval (T4), proportional commission reversal with read-back (T4/T6), all server-tested | No refund-approval queue and no gateway execution (payments disabled by design) |
| 161 | Admin/moderation | `POST /reviews/:id/moderate` (publish/hide/approveReply, versioned, audited), reports via `/reviews/:id/report`, inbox access tested (`staff-access.test.js`, `phase5c.cjs`) | No admin moderation UI (metrics count only); evidence-inspect path absent |
| 162 | Admin/atours — Manage tours | `GET/POST /tour-management` (draft/publish/archive, partner/admin, audited), tested `phase5c.cjs` | No admin UI; tours sales policy-deferred (build behind flag) |
| 163 | Admin/edittour — Tour details | Same API: tour fields, dates, eligibility check on publish | No admin edit UI; same scope caveat |

### Still missing (5)

| ID | Row | Why still missing | Blocker type |
|---:|---|---|---|
| 92 | Traveller/owner — Owner driver setup | Partner onboarding (T2 scoped surface) and driver-applicant parity exist separately; no combined owner-driver workflow, and the role model keeps partner/driver distinct | Product/role decision, then code |
| 115 | Traveller/customers — Customer directory | No directory API/UI; partner booking views deliberately expose minimal customer data | Privacy/product decision on fields, then code |
| 118 | Traveller/offers — Create an offer | `RideCampaign` model + redemption engine exist and are fixture-tested; no creation API/UI; coupons deferred by owner scope | Code (draft CRUD behind flag); enablement needs discount-funding policy |
| 134 | Driver/income — Driver earnings | Driver `/operations` payload has no ledger/totals (partner-only); completed-trip view is a minimal projection (T1 C4); no driver statement API/UI | Driver compensation policy, then code |
| 168 | Admin/campaign — Create campaign | As 118: redemption only, no draft/save API or admin UI | Code (behind flag); enablement policy as 118 |

### Unchanged categories, for the record

- **External (14, unchanged):** 3 (pin/address provider), 9, 31, 32,
  33 (online payment lifecycle), 54–60 (OTP/email/Google delivery),
  77 (gateway receipt/tax invoice), 126 (GPS/real-device). T3 added
  20% advance calculation and Razorpay sandbox-only metadata; T1
  provider gate proves zero outbound calls when disabled. No provider
  was enabled in T1–T8, so no row leaves this category.
- **Policy (remaining):** 30 (coupons — now explicitly deferred),
  37 (legal terms/consent copy), 68 (rewards — explicitly deferred,
  no stored-value money), plus tours 16–18 above.
- **Unverified (original 8, unchanged):** 74, 83, 89, 121, 128, 170,
  171, 173. Server evidence grew (e.g. review API, health/audit,
  staff MFA on all reads in T1) but the defining gap — both actions
  verified in a browser — is untouched because the Edge suite never
  ran green.

## What Tranches 1–8 actually closed inside partial rows

No row was promoted, but the following partials are materially
stronger than at Phase 5C. "Mechanism closed" means code + server
tests in the VM copy; activation may still be blocked as noted.

- **T1 (audit remediation, 41→82 tests):** deployment isolation and
  fail-closed boot (supports all rows; cutover not performed);
  provider gate with zero outbound calls when disabled (54–60, 35);
  staff MFA on all reads/writes (138–171, esp. 166); evidence
  `docType` clearance, fail-closed without document policy
  (93, 95, 141–145 — activation blocked: mandatory document types
  still not supplied); support-triggered PIN rotation (78, 79, 84,
  130); completed-trip minimal driver projection (133, 135);
  bounded/paginated operations collections (90, 96, 106, 111, 138–149);
  security headers/CSP (172–176); case history pagination and
  escalation-only-with-configured-target (84–89, 157–160; no SLA
  claimed, safety staffing still owner/external).
- **T2 (UI + mechanisms, 82→89):** design-token layer, 820/1440
  breakpoints, focus ring, aria-live states, honest empty-vs-error
  (all customer rows; System 172–176 stronger but still partial);
  scoped onboarding own-review/history for pending/rejected partner
  and driver applicants (91, 93, 94, 95, 125); photo staging +
  moderation queue built fail-closed, `photosEnabled:false`
  (107, 109, 143, 144 — provider/moderation standard still owner);
  constant-query batched `/offers` (19, 20, 23, 24); `BookingReturn`
  return-conflict state machine (100, 102, 105, 129, 132, 135, 148,
  149, 150).
- **T3 (owner policy configurable, 89→99):** commission 5%/7.5% cap
  with completion posting (113, 151, 155); admin-approved partner
  fares, no surge, tariff-absent blocks extra charging (13–15, 108,
  167); cancellation free ≥6h then min(10%, ₹100) (28, 34, 36, 75);
  cash report ≠ acknowledgement, completion blocked unacknowledged
  (28, 34, 42/47/52, 82); 20% advance/refund-target calculation
  (9, 31–33, 76 — calculation only, gateway off); driver duty caps
  8h/8h, rest, 12h off, transactional checks (38–52, 101, 125, 127,
  128); unmonitored safety reporting + 112 copy (40–42 etc., 78–80,
  84, 136); ClamAV adapter contract, fail-closed (93, 141–145 —
  scanner not deployed); Surat invite-only + rollback triggers in
  policy/docs; rides-only scope (16–18, 30, 68 switched off).
- **T4 (owner-ops wiring, 99→100):** per-partner commission
  agreements, author≠approver, quote-time snapshot (108, 113, 155,
  167); refund commission reversal (76, 151, 153, 154); no-show and
  cancellation-exemption reviews (71, 73, 75, 79, 86, 103, 105);
  weekly settlement statements + restriction (113, 114, 152, 155,
  156); declared offline/other-platform work in duty checks (125,
  127, 128); Surat invite gate enforcement and launch-metrics freeze
  (new capability; nearest rows 138, 164, 165).
- **T5 (owner-ops UI + staging rehearsal, 100→109):** admin UI for
  agreements/settlements/reversal/cancellation reviews/invites/
  metrics, partner settlements tab, driver declared-work tab,
  partner no-show report action (rows above now have screens —
  browser-unverified); staging planner/seed dry-run automation and
  index checklist (release readiness, not a checklist row).
- **T6 (contract closure, 109→118):** refund-reversal read-back,
  requester/reason/history on agreements/reviews/invites, derived
  settlement status, partner dispute/payment-status/review
  endpoints + UI, declared-work idempotency/edit/delete, pure-read
  launch metrics + freeze history (same rows; removes the T5
  documented contract gaps).
- **T7 (Figma verification, CSS-only, 118):** verified Inter,
  palette, geometry from the signed-in Figma file; tokens updated
  across customer/partner/driver/admin. Improves visual fidelity of
  every row; promotes none (parity per frame still unverified).
- **T8 (Inter bundling + readiness, 118→121):** self-hosted Inter,
  Manrope removed; legacy quarantine asserted in tests; staging
  dry-run and 56-collection index checklist re-validated. No
  functional row change.

## Remaining code-fixable partials (no policy/provider/legal needed)

Everything below can be built and tested in the VM copy now, behind
existing fail-closed flags where relevant, without inventing fares,
document types, compensation, legal copy, or provider credentials.
Grouped by kind of work; IDs are checklist rows. This is the
actionable backlog inside the 131 partials + 10 unverified + 2
code-fixable missing (118, 168).

### A. Verification only — implementation exists, prove it in a browser

Highest leverage: one green Edge run (suite already written:
`server/test/ops.browser.cjs`, plus customer browser suite) with
390/820/1440 overflow checks, extended to cover both actions of:
74 (vehicle updated), 83 (review form), 89 (support thread),
114 (settlement details/dispute), 121 (business profile),
128 (driver offer accept/decline), 156 (admin payout details),
170 (health), 171 (audit), 173 (404). Any that pass both actions
promote to tested; failures become ordinary bug fixes. Also
browser-exercise the T5/T6 owner-ops surfaces generally (113, 151,
153, 155, 164, 165) and System recovery paths (172, 174, 175, 176:
retry, switch-account, cancel-search, edit-pickup).

### B. UI wiring for APIs that already exist and are tested

- 116 + 117: partner business-reviews list and reply composer on
  `/reviews/inbox` + `/reviews/:id/reply` (moderated publish already
  enforced server-side).
- 161: admin review-moderation queue on `/reviews/inbox` +
  `/reviews/:id/moderate`, incl. report reasons; link from 159/160.
- 162 + 163: admin tour list/edit on `/tour-management`, shipped
  behind the rides-only flag (no sales enablement).
- 118 + 168: campaign/offer draft CRUD (API + partner/admin UI)
  behind the coupons-off flag; redemption engine already tested.
  Enabling still needs discount-funding approval — building does not.
- 62: wire the existing provider-gated contact-change API into
  profile settings (channels list is already honest when no provider
  is configured).
- 66: deep-link each notification to its trip/case where a target
  exists. 35: inquiry→thread return path. 85/87/88/89: reply and
  back-to-trip navigation, escalation route completeness.
- 112: dedicated invite-driver screen over the existing invite/join
  commands. 124: dedicated operator-support screen over help cases.

### C. Read models / aggregation (no new policy values)

- 119: monthly partner performance (bookings, completion/cancel
  rate, earnings, commission by IST month) from existing postings
  and bookings; alternate action already links to earnings (113).
- 164: platform reports beyond overview metrics (by period/area/
  state) from existing collections; 138/139/140/146/147: richer
  admin detail views and cross-links (account→cases, booking→case/
  dispatch) over existing `/control/:view` data.
- 151/153/155: finance reporting polish — period filters, CSV export
  parity for settlements/reversals (ledger CSV exists), timezone-
  correct period boundaries. (Large-export load testing is QA, not
  policy.)
- 76: refund tracker over refund-due postings + reversal + review
  status, honestly labelled as obligation tracking, not gateway
  tracking. 82: cash receipt view from acknowledged-cash history.
- 26/27: operator profile completeness (business metadata, archived
  state) and public review navigation from existing discover API.
- 90/96/98/99/100/102: calendar/dispatch completeness — conflict
  explanation, available-slot confirmation state, assignment detail,
  reassign path — over existing commitments/blocks. (Buffer *values*
  remain owner policy; displaying/enforcing configured values is code.)

### D. Customer-flow completion and test coverage

- 2, 7, 8, 10: service/route combination matrix tests, distinct
  outstation flow states, round-trip date-edit browser test,
  return-trip confirmation state from the shared trip record.
- 12: asynchronous quote inbox (request → message thread) — pure
  code; quote engine exists.
- 13, 14, 15: rental package selection/edit/reconfirm/confirmation
  tests using configured tariffs (tariff-absent already blocks).
- 20, 21, 22, 24, 25: combined-filter + pagination + reset tests,
  compare-column selection, change-pickup-after-empty, operator
  navigation, fresh-offer return from vehicle page.
- 34, 36: booking-confirmed vs payment-confirmed copy/state
  separation in UI tests; cancellation-terms navigation from quote
  snapshot (terms *copy* approval is legal — navigation is code).
- 38–52: one shared city-ride fixture journey per state (choose →
  finding → no-match → arriving → PIN → active → complete → review)
  run for the three model keys; this is test + state-UI work and
  moves up to 15 rows. Live GPS/ETA remains external and must stay
  honestly absent.
- 61, 63, 67, 69, 72: dashboard return paths, consent-history view,
  favourite suspension/restore browser coverage, upcoming/past trip
  navigation, proposal-timeout recovery.
- 71, 73: ordinary change-proposal repricing completeness and
  replacement decline path (tour/discount repricing stays excluded
  while those scopes are off). 4: location-denial/manual-fallback
  device-matrix tests (provider pin confirmation stays external).

### E. Operations/dispatch workflow completion (mechanisms exist)

- 150: backup-driver candidate search + assignment over existing
  eligibility/duty checks, from the exception case (T2). Escalation
  to operator already has a case path. (Backup *rules* — when to
  auto-assign — remain owner policy; manual staff assignment is code.)
- 152: manual settlement hold/release with reason + audit, alongside
  the automatic past-grace restriction.
- 154: refund-approval queue (approve/reject obligation, ledger-only,
  gateway still disabled) linking 76/151/153.
- 103, 104, 105: pickup-change approve/offer-another-time,
  substitute-vehicle cannot-provide path, operator-cancellation
  replacement search — alternate actions over existing proposals.
- 106, 107, 109, 110, 111: fleet/vehicle/driver register detail
  completeness (photo *upload* stays provider-blocked; the disabled
  state is already honest). 120, 122, 123: business settings,
  team-access, operator-alerts alternate actions.
- 125, 127, 129, 131, 132, 135, 136, 137: driver shift/off-duty/
  approach (text directions, no live map), passenger-not-found,
  in-progress, next-trip, incident/dispatch-notified state
  completeness and tests; declared-work already feeds duty (T4–T6).
- 157–160, 165, 166, 167, 169: support/safety inbox detail,
  evidence/resolution linking, platform settings, staff-permission
  and pricing-policy alternate actions, notification-template CRUD
  (delivery stays provider-blocked; template management is code).

### Explicitly not code-fixable without a decision/provider

92 (owner-driver role model), 115 (customer-directory privacy
fields), 134 (driver compensation rules), 30/68 enablement
(coupon/reward funding), 37 (legal copy), 16–18 enablement
(rides-only scope reversal), 3/126 and live tracking in
41/46/51/78/80 (maps/GPS provider + real devices), 9/31–33/77
(Razorpay merchant, CA/GST invoicing), 54–60 (OTP/email/Google
providers), 84/158 monitored emergency response (safety staffing),
93/95/141–145 approval activation (mandatory document types +
ClamAV/private storage deployment), 107/109 photo activation
(provider + moderation standard). Mechanisms for most of these are
already built fail-closed; what is missing is the decision, contract,
or deployment — not primarily code.

## Caveats

1. **VM copy only.** Counts describe `~/workspace/projects/
   TRIPZOVA-LOCAL` at Tranche 8. The owner PC tree depends on ZIP
   extraction (T6 ZIP confirmed extracted during T7; T8 ZIP +
   `npm install` in `client` were still owner steps in
   `TRANCHE8_REPORT.md`). Nothing is deployed; owner policy is
   configurable, not live; payments/tours/coupons/rewards/scanner/
   photos remain fail-closed.
2. **No re-test in this recount.** Server results (121/121 at T8,
   client build clean) are taken from tranche reports. Browser
   evidence is the binding constraint: the Edge suite has never run
   green in T1–T8, so the tested count is a floor set by
   verification, not necessarily by build quality.
3. **Original register granularity.** Rows 90–176 in
   `REMAINING_REQUIREMENTS.md` carry generic evidence text; this
   recount spot-checked code/APIs/UI for rows that moved and for
   tranche-claimed mechanisms, but did not re-audit all 176 rows
   line-by-line against code. Unmoved rows inherit Phase 5C
   judgement, which may itself lag code in either direction.
4. **Specification PDF unavailable** (owner-confirmed, T1). Rows are
   the checklist's 176 IDs and actions; if the spec surfaces, row
   definitions — especially 92, 115, 119, 134 — should be rechecked.
5. **Counts are functional, not launch readiness.** They exclude
   Figma per-frame parity, WCAG certification, staging/cutover,
   index creation (56 collections), licensing, CA/GST sign-off,
   safety staffing, and provider contracts, all of which remain
   release gates in the tranche reports.
6. **Duplication and sharing distort the denominator** (15 city-ride
   rows for one flow; shared workspaces covering many IDs). Use the
   group table and the code-fixable list, not the single percentage,
   for planning. For reference only: tested 10/176 (5.7%),
   tested+unverified 20/176 (11.4%), partial-or-better 151/176
   (85.8%) — the last figure must not be quoted as "86% complete";
   most partials still lack alternate actions, browser verification,
   or an activation decision.
