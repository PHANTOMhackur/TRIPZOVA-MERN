# Delivery and release gates

Planning only · 29 December 2026 · tripzova-v2-rebuild. No runtime tests or rollout performed. [Architecture](SYSTEM_ARCHITECTURE.md) · [screens](FEATURE_CHECKLIST.md) · [storage](DATABASE_DESIGN.md) · [API](API_SPECIFICATION.md).

## Sequence and decisions (PDF pp.27–32)

1. Product/design: interview riders, agencies, dispatchers and owner-drivers about actual pickup delay, phone bookings, fares and cancellations. Obtain signed-in design review or exported frames and prototype map; resolve City Studio variants, wireframes and action destinations. Attach frame-level evidence before UI sign-off.
2. Engineering: capture legacy contracts and alias tests. Establish isolated replica-set fixtures, controlled clock, fake adapters, request validation, centralized permissions, secure identity and audit. Replace client distance, date-lock races, arbitrary transitions and booking-derived revenue before pilot. Pass PDF p.6 regressions.
3. Scheduled pilot candidate: vertical slice one-way search → quote → calendar hold → approved collection condition → confirmation → assignment → PIN → drop → statement, support, SOS and refund. Implement branch onboarding, offline calendar and document expiry first. Replace legacy scripts per journey only after parity. No sales without staffed recovery and approved method.
4. Dispatch: flag city matching separately. Measure stale GPS, driver rejection, next-trip feasibility, arrival accuracy, reconnect, background location and no-match recovery. Do not assume precommitment or shared inventory policy.
5. Extend by flag: flight/rail delays, round trips, rental metering, multi-city enquiries, tours, reviews, chatbot, campaigns, non-cash rewards and reporting. Test support handoffs and rollback independently. Payment adapter sandbox is separate from enabling online sales.
6. Expansion: territory-by-territory approval, localized safety copy, capacity/load evidence, support coverage and positive unit economics. Nationwide ambition is not nationwide availability.

**Owner decisions outstanding:** pilot territory, city pricing authority, selection versus automatic dispatch, rejection/timeouts/radius, GPS and shared supply rules, disclosure window, cancellation/no-show/grace bands, cash collector/debt limits, deposit, commission base/taxes, payout delay, rewards stacking/expiry/reversals, support targets and retention. Fail closed for undefined financial or safety policy. No assumed self-drive, unmanaged private cars, bikes, shared seats or cash wallet. Examples in the PDF are fixtures, not defaults.

Before opening a territory obtain written transport classification, permits, insurance, driver checks, fare restrictions, consumer grievance deadlines, tax/invoicing, merchant split/refund agreement, privacy/age/consent and incident reporting review. Assign owners for location, documents, receipts, cases, logs and backups: purpose, access, retention, rights requests, processor deletion and legal hold. Revalidate current obligations with counsel; this plan is not legal clearance.

## Security exit conditions

- Identity: verified Google subject/email bound to browser state and single-use expiring server continuation, allowlisted redirect, explicit authenticated linking on collision. No identity from submitted profile. Reviewed password cost; atomic hashed recovery and purpose-specific OTP/PIN, shared attempt limits per identity/IP/device, generic errors. MFA and step-up for staff. Short access lifetime, issuer/audience/signature checks, rotating revocable refresh in Secure HttpOnly SameSite cookie, origin and CSRF checks, no bearer in URLs or local storage. Revoke on logout, reset, block or membership removal.
- Authorization: negative tests by role, branch, record, field, export and subscription. Recheck grants after reassignment. Restricted safety reads audited. Beneficiary change requires independent approval and prior-channel notice. Detect hoarding, duplicate supply, impossible trip times, promotion abuse and unusual exports; review rather than auto-punish.
- Inputs: reject extra keys, operators, invalid dates, ranges and IDs. React text rendering, safe URL schemes, frontend CSP and restricted provider origins, exact CORS, TLS, trusted proxy configuration, shared rate limits, body and pagination bounds. Scan uploads, verify bytes and dimensions, strip metadata, quarantine private files, expire signed access. Never log secrets, codes, private evidence or precise routes.
- Record ASVS control owner, evidence, residual risk and retest. CI: pinned supported runtime, lockfile installs in isolated checkout, configured lint/type checks, unit, contract, replica-set race tests, browser journeys, production client build, dependency and secret scans, independent review. No production providers or customer records.

## Migration runbook — future authorized work only

1. Verify branch, deployment triggers, rollback artifacts and compatibility. Preserve existing environment files. Isolate staging credentials, callbacks, storage, logs and networking; positively verify cluster and database identity before any process starts. Legacy API startup can write reservations. Never run existing migration or admin seeding on production.
2. Owner-controlled encrypted backup and isolated restore rehearsal. Dry-run counts, IDs, indexes, duplicate phones/Google nulls/plates, role ambiguities, broken references, overlapping active jobs, missing times, fare units and unsupported payment claims. Quarantine exceptions; do not merge accounts or infer cash from completed trips.
3. Expand optional fields and collections. Checkpoint deterministic batches by migration ID and last _id, conditional writes, compare before/after counts and rerun for zero changes. Preserve original references, terms and booking numbers. Map legacy pending to manual review, confirmed to protected commitments, terminal history unchanged. Keep conservative day blocks where timing uncertain. Convert verified rupee amounts once; reconcile opening balances independently. Resolve duplicates before unique indexes.
4. Shadow-read new availability against every active booking and offline block. Stop startup cleanup before coexistence. Freeze affected writes, drain workers, reconcile delta and switch all writers including old endpoints to one authority. Do not allow independent legacy day-lock sales alongside interval sales. Keep old locks for legacy records; if old unique key prevents same-day reuse, gate that feature until independent V2 writes and rollback compatibility are proven. Defer index retirement beyond rollback window.
5. Private preview client + staging API: check SPA deep links, /api rewrite, cookies, OAuth callback, MSG91, Maps, SMTP and Cloudinary with test identities. Verify readiness for DB transactions, indexes and workers separately from liveness. Record deployer, commit, migration, tests, flags and approval. Future approved canary only; retain existing domains and database, no DNS changes assumed.
6. On overlap, duplicate posting, privacy breach or critical safety failure stop affected sales immediately. Preserve active trips, emergency contacts, help and provider inbox. Drain/lease workers, revert compatible binaries or disable new writes if old code cannot represent inventory. Reconcile holds, callbacks, journals and delivery keys before reopening. Never overwrite newer payments with an old snapshot. Incident lead prioritizes safety, assigns recorder and communications, preserves timestamps, checks reporting deadlines immediately and schedules corrective retest.

## Sign-off register — not executed

PDF pp.30–31, seeded fixtures only. For each capture build, environment, actor, request/response, persisted delta, audit/outbox count, UI outcome, reviewer, defect and retest. Require customer, partner, driver, safety, finance and security sign-off.

- [ ] T01 Two customers reserve the same exact car concurrently. One confirmed hold, one conflict, no duplicate capture.
- [ ] T02 A phone booking overlaps online checkout. One schedule wins. The second operator sees the actual conflict.
- [ ] T03 A new job ends too far from the next pickup. Search excludes that car and driver even when times do not overlap.
- [ ] T04 One physical car appears in model, exact and category pools. Capacity is consumed once across all three promises.
- [ ] T05 A new destination increases distance while the original car is still booked. Requote and obtain approval. Failed change retains the original.
- [ ] T06 Client sends zero distance, a different currency or a stale quote. Server rejects or refreshes. No incorrect reservation or charge.
- [ ] T07 Suratgarh, Surat and Gujarati place names. Distinct canonical cities, preserved display text and correct route price.
- [ ] T08 Exactly six and 24 hours before pickup, including an edited trip. One documented fee band matches the accepted policy.
- [ ] T09 Duplicate callback, callback before redirect and delayed capture after expiry. One financial effect. No inventory resurrection. Reconcile or refund.
- [ ] T10 Two staff members issue overlapping partial refunds. Reserved and completed refunds never exceed eligible value.
- [ ] T11 A future confirmed trip is marked complete without pickup. Rejected. No lock released and no payout eligibility.
- [ ] T12 Wrong PIN, expired PIN and valid PIN reused after replacement. Only the current valid assignment may start once.
- [ ] T13 Cash received plus an online advance. Commission, operator cash, net transfer and rider balance agree with the worked example.
- [ ] T14 A completed trip still has no payment evidence. Outstanding balance remains visible and collected revenue excludes it.
- [ ] T15 Another business requests a trip, evidence file or export outside its branch. No data returned or changed. Access denial is recorded without private content.
- [ ] T16 A disabled employee retains a session and live subscription. Subsequent reads, writes and live updates stop within the approved revocation target.
- [ ] T17 A support user attempts to approve their own refund. Permission denied. Finance receives a separate review request.
- [ ] T18 A document expires after booking but before pickup. Assignment blocked and passenger recovery process starts.
- [ ] T19 Driver does not arrive or the passenger feels unsafe before start. Private complaint allowed and no automatic message goes to the alleged offender.
- [ ] T20 A file exceeds limits or does not match its declared format. Reject or quarantine. No public attachment link is produced.
- [ ] T21 An OTP is reused or a reset is requested for an unknown account. No reuse, controlled attempts and no unnecessary account disclosure.
- [ ] T22 Location permission is denied or an update arrives out of order. Manual pickup available. Old events cannot replace newer position.
- [ ] T23 A promotion reaches its final allowed redemption concurrently. One award. Reversed trip does not leave a duplicate reward.
- [ ] T24 SMS and email are unavailable after booking. Confirmed record remains visible. Delivery retries cannot create another trip.
- [ ] T25 Database is restored in staging while callbacks are queued. Compare counts, replay safely, resolve mismatches and measure recovery time.
- [ ] T26 Keyboard-only, screen reader, zoom, Gujarati text and low bandwidth. Complete core journeys and access help without relying on colour, GPS or motion.
- [ ] T27 Cross-midnight travel, driver shift ending and an offline return. Every affected date and both resources are checked. No unintended release at midnight.
- [ ] T28 A partner requests a bank change before payout. Reverification, independent review and a notification to the prior trusted contact.

### Additional release tests

- [ ] Fake-clock boundaries: minimum 100 km × ₹16 + ₹150 − ₹100 = ₹1,650 for 78 verified km; ₹2,100 + ₹180 + 10 × ₹16 = ₹2,440 rental. ₹1,500 advance − ₹300 approved fee = ₹1,200 refund before prior refunds. ₹16,000 completed with ₹8,000 unpaid reports ₹8,000 collected.
- [ ] Force abort between schedule and booking, restart during expiry, race accept/cancel/edit, repeat command after lost response. No orphan, lost original or second effect. Test replacement refusal, weak GPS, breakdown continuation and expired contact link.
- [ ] Google forged, stale, replayed or mismatched continuation fails; no URL credentials. Menu cycles, duplicate IDs, disabled ancestors, concurrent publish and stale cache fail safely. Keyboard back/home and human fallback work.
- [ ] Disabled online methods absent and direct order fails without provider call. Sandbox rejects invalid signatures and mismatched amount/order; reordered events, uncertain transfer, post-payout dispute and worker replay reconcile once.
- [ ] Exercise every [screen row](FEATURE_CHECKLIST.md) and alias, denied state and provider outage. Routing outage stops unverifiable offers; database outage stops writes; preserve emergency access. Verify backup responder handoff.

## Monitoring and reports

Segment by region/service/branch and time zone, exclude fixtures, dedupe by booking or request. Track confirmations/eligible searches, matches/valid requests, on-time pickups/promised pickups, operator cancellations/confirmed trips, disputes/completions, refund age, repeat riders and safety incidents separately. Finance shows gross fulfilled, collected, outstanding, refunded, held, commission, receivables and paid out from journal evidence. Contribution = retained commission + permitted fees − variable costs and expected losses; break-even = fixed costs / positive average contribution. Restrict exports and audit downloads.

PDF p.29 pilot proposals only: 99.9% monthly booking availability, search p95 ≤2 s at agreed load, stale GPS after 30 s, RPO 15 min and RTO 2 h. Measure external probes, provider failures, queue age, missed assignments and restore drills. Test proposed urgent acknowledgement in one minute, dispatch within five minutes and routine response within one business day before publishing any promise.
