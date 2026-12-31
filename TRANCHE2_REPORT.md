# TRIPZOVA — Tranche 2 Report (UI enhancement + remaining code-fixable gaps)

Date: 30 December 2026. Implemented in VM working copy
`~/workspace/projects/TRIPZOVA-LOCAL`; non-JS files written back to the
owner PC project, changed `.js` files packaged in
`TRIPZOVA-LOCAL-TRANCHE2-JS.zip` for owner extraction (PC safeguard blocks
script writes). **PC tree is mixed until that ZIP is extracted — do not
run/deploy from PC before extraction.** No deploy, GitHub push, production
DB/API, live providers, or secrets were touched. No commercial/document/
duty policy was invented; payments/photos/evidence remain fail-closed.
Specification PDF is unavailable from the owner (confirmed); owner-decision
sheet remains unanswered.

## Figma

Extraction again not attempted: PC idle could not be confirmed (frontmost
app indistinguishable; Figma app + Chrome minimised with the file open), so
no input was sent. See `FIGMA_TOKENS_TRANCHE2.md`.
Verified in code only: `#39b9ad`, white, Manrope Variable (shipped
substitute), documented 390/820/1440 frame widths.
Unverified: handover hexes `#0B3032`/`#00756C`/`#B9F5DA`/`#D8E5E1`,
Inter vs Manrope in Figma, all Foundations tokens/components, frame parity.
Unverified hexes were not adopted.

## UI changes

- Design-token layer (`client/src/styles/tripzova-global.css`): coherent
  `--tz-*` colours/type/spacing/radius/shadow/focus tokens on `:root`,
  documented as code-verified, not Figma-verified. Focus ring 3px accent
  (5.3:1, was 2.41:1 faint cyan), reduced-motion + forced-colors support.
- Customer: 820 tablet breakpoint, 1440 wide spacing, 390 safe-area/44px
  targets; skip link, labelled nav landmarks with `aria-current`, aria-live
  loading/error/empty/result states, modal focus-return + unique title id,
  autocomplete/input modes. Bug fixed: catalog error was shown as "No
  bookable inventory" — now alert+retry vs honest empty state.
- Partner/Driver/Admin: nav labels match Figma frames (Fleet, Dispatch,
  Trips, Shift, Earnings, Drivers; routes unchanged); loading/empty/
  error+Retry everywhere; truncation from API `more` flags; B5 photo
  staging shown as disabled fieldset with honest reason (was silently
  hidden); C2 return-conflict alert surfaced from drop result; B4 pending/
  rejected onboarding status + own reviews; admin table caption/scope/
  pagination; Help no-SLA copy. Bugs fixed: attachments "unavailable"
  flash before load, discarded returnConflict, needs-attention filtering
  out delegated bookings, pagination stranding, empty required select
  confirm, `length===100` truncation guess, profile busy/stale state.
- No fake stats/ratings/availability/tracking; legacy routes untouched.

## Audit gaps

- B4 closed (mechanism): scoped onboarding API (`server/v2/onboarding.js`)
  own-review/history for pending/rejected partner + driver applicants,
  approval-history stamps, driver resubmission parity. Approvals still
  blocked until owner supplies mandatory document types (B3).
- B5 mechanism closed, activation blocked: PhotoStage producer adapter +
  moderation queue (content scope+MFA) in `server/v2/photos.js`; nothing
  injects a provider, so staging is 503 `PHOTO_UPLOAD_DISABLED`,
  `photosEnabled:false`. Needs owner provider/moderation standard.
- C5 closed for offers/bounds: constant-query batched `/offers`
  eligibility (≤14 queries proven by test), batched saved items, bounded
  collections with `more` flags across evidence/catalog/saved/cases/etc.
  Remainder (branch dispatch, review replies, analytics, driver income)
  needs owner policy.
- C2 mechanism closed: `BookingReturn` state machine, return-ready/
  return-delay actions, single exception case, staff-only resolution,
  next trip blocked while unresolved. Buffer/duty/backup rules remain
  owner policy; nothing auto-releases on the clock.
- D5 still unverified (Figma). D1 payments disabled by design.

## Tests

- Before: 82/82 server, client build clean.
- After: **89/89 server tests** (7 new in `server/test/tranche2.test.js`),
  0 fail/skip; client build clean with `TRIPZOVA_DEPLOY_TARGET=local`
  (built in 4.85s); `node --check` on changed `.js` clean (server suite
  agent checked 76 server files). Browser/Edge suite skipped (no Edge in
  VM; PC idle unconfirmed).

## Write-back

32 source files changed: 18 `.jsx`/`.css` written directly to PC, 14 `.js`
in the ZIP (13 `server/v2/*.js` incl. new onboarding/photos + 1 test).
Plus this report, `FIGMA_TOKENS_TRANCHE2.md`, updated
`SOURCE_AUDIT_REMEDIATION.md`. PC conflict check: latest PC modification
07:53 UTC, before Tranche 2 start — no user edits overwritten.

## Owner decisions still needed

Mandatory document types; staging + deployment identity; photo provider/
moderation standard; evidence scanner/retention; support staffing/SLA;
buffer/duty/backup + return-delay cap; commercial policy before payments;
Figma idle window or export + Inter/Manrope decision; legacy alias
inventory. See owner-decision sheet.

## Cutover warning

New indexes must be created before deploying this API (startup refuses
missing indexes): `bookingReturns` unique booking + vehicle/state,
driver/state, partner/state, exceptionCase; `photoStages`
owner/vehicle/status, status/createdAt, partial-unique stageKey.
