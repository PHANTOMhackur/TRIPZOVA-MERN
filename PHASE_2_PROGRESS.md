# Phase 2 ? Booking engine

29 December 2026 ? tripzova-v2-rebuild ? local working tree only. Builds on [Phase 1](DEVELOPMENT_PROGRESS.md). No production connection, migration, deployment, push, frontend edits, credential inspection or environment/hosting changes. **Not enabled on the existing installation.**

## Operational boundary

TRIPZOVA_INVENTORY defaults to legacy. Explicit v2 requires TRIPZOVA_POLICY_JSON and the provisioned replica set. The V2 engine is not mounted for use in legacy mode. In V2 mode old booking, admin booking, public vehicle, partner vehicle and admin vehicle routes return 409 USE_V2_INVENTORY, including reads, so they cannot reserve, release or overwrite V2 supply. Pending/confirmed legacy trips quarantine that vehicle, conservatively across all dates. Never run old binaries, a legacy instance or another writer against the same inventory during V2 operation. There is no distributed mixed-version cutover coordinator.

## Files relative to repository root

Created:
- [pricing](server/v2/pricing.js): pricing, policy checks, timestamps and canonical directed legs.
- [routes](server/v2/routes.js): optional Google Routes graph hydration and refresh.
- [inventory](server/v2/inventory.js): resource fencing, eligibility, assignment and release helpers.
- [engine](server/v2/engine.js): HTTP commands, lifecycle, permissions, read projections and ledger.
- [jobs](server/v2/jobs.js): expiration and transactional in-app delivery.
- [booking tests](server/test/booking.test.js) and this progress report.

Modified from the Phase 1 workspace (which already contained uncommitted files):
- [app](server/app.js), [server startup](server/server.js), [V2 router](server/v2/router.js): mode isolation, routes, providers, workers.
- [Booking](server/models/Booking.js), [V2 schemas](server/v2/models.js), [transactions](server/v2/transactions.js): additive storage, native driver retry wrapper and recipients.
- [foundation tests](server/test/foundation.test.js): clear inherited inventory flags before tests. [API specification](API_SPECIFICATION.md): actual V2 paths and contract overrides.

## Implemented HTTP surface

See the **Phase 2 implemented contract** at the end of [API specification](API_SPECIFICATION.md) for fields and permissions. All paths below relative to /api/v2.

|Method|Path|
|---|---|
|GET|/offers, /bookings, /bookings/:id, /bookings/:id/cancellation-preview|
|POST|/quotes, /holds, /bookings|
|POST|/bookings/:id/{accept,reject,assign,driver-accept,driver-decline,arrive,start,drop,complete}|
|POST|/bookings/:id/{cancel,changes,replacements,approve,decline,cash,acknowledge-cash}|
|POST|/drivers, /drivers/:id/{join,approve}, /shifts, /partner/blocks, /partner/blocks/:id/release|
|GET|/driver/assignments, /partner/calendar, /partner/statements, /notifications|

## Configuration and business decisions

No commercial values have been approved or installed. [Test fixtures](server/test/booking.test.js) illustrate shape only. Keep JSON server-side, version every change, and use the same policy across instances. Supply:

- version, matrixVersion, validUntil (absolute ISO), quoteSec, holdSec, responseSec, contactSec, dutySec, restSec, turnaroundSec, pinAttempts, commissionBps, confirmation (request or instant), explicit cashEnabled=true. Pickup collection additionally requires allowPickupCash=true. Approve these plus supported territories, cash responsibilities and response coverage before activation. No configured cash basis means no V2 sales mode.
- cancellation: ascending array of {minSec,feePaise} beginning at zero. Greatest inclusive minimum not exceeding seconds to pickup wins. Fee capped by fare. Unconfirmed requests and operator/admin failures charge zero. Customer must echo current reviewed fee; version and server clock rechecked. No additional debit.
- routes keyed by canonical FROM>TO with verified positive integer meters and seconds for every needed direction, including repositioning. No city substring, assumed reverse price, straight-line fallback or customer distance. Optional googlePairs array of approved directed keys plus placeIds mapping and routeLifetimeSec replaces that graph with Google response data, with periodic refresh outside transactions. An absent, invalid or stale route cannot be sold. Graph changes may require a new quote.
- Existing browser Maps configuration is not a backend secret. For live Google use a separate GOOGLE_ROUTES_SERVER_KEY restricted to Routes API and server egress IPs, with quota, provider terms and retention review. Not needed for approved static matrices. See [Google security guidance](https://developers.google.com/maps/api-security-best-practices) and [Compute Routes](https://developers.google.com/maps/documentation/routes/compute_route_directions). No live key or request tested.
- rates keyed by physical vehicle ID: depot, fixed map keyed by trip:FROM>TO, minimumKm, perKm, allowance, tolls, parking, additional, waitMinute. Monetary inputs are integer INR paise. Fixed rates cover the named itinerary once; otherwise ceil(max(total verified meters, minimumKm ? 1000) ? perKm / 1000). Rental {base,minutes,meters,extraKm,extraMinute} adds positive planned excess time and distance. All extras added once; set included items to zero. No invented taxes. Current rounding, minimum per journey and surcharge rules require explicit business review.

## Storage and lifecycle

- Booking adds activeQuote, holdId, assignmentId, dispatch/pickup and execution evidence, due, reported and collected cash fields, requested/rejected states and (state,dispatchDue) index. Original quote and policy snapshots retained; activeQuote advances on accepted changes. Ignore legacy rupee amount for V2; use duePaise and postings. Existing IDs preserved.
- Quotes store actual resource, journey, terms, meters, duration, occupied interval, source booking and versioned evidence. Mongoose guards reject subsequent saves/updates. Limit raw database writes separately. Unique hold per quote, commitment hold/state index, block owner and branch. Proposals unique by quote, postings unique by booking/sequence/kind plus partner cursor, notifications unique by recipient/event plus recipient cursor; outbox carries recipients. Preflight unique indexes before provisioning.
- Quote ? held ? requested or preauthorized confirmed ? assigned (offered then driver acceptance) ? arrived ? in_progress ? dropped ? completed. Request may expire or be rejected. Declined/expired driver offers return to confirmed. Reassignment invalidates prior assignment. Pre-start cancellation releases capacity. Worker system actor is the zero ObjectId. Booking events record actor/time/version; command receipts, audit, outbox and writes commit together. PIN derived from secret and assignment; only current driver can submit, attempts limited and counted even on denial. Contact requires accepted assignment, active driver and disclosure window.
- Each promise locks a concrete car. Schedule heads serialize writes before overlap checks on [start,end) UTC. Include depot approach, outbound, waiting, rental/return, return to depot and turnaround. This conservative depot strategy may exclude feasible direct transfers; provision consistent depots for shared drivers. Offline intervals must include buffers. Shifts for a global driver cannot overlap or violate configured rest; assignments require covering duty and valid documents. Both driver and vehicle must be free at trip start. Completed trips retain booked return buffer. Missing heads fail closed.
- Pickup changes including flight delays and same-branch vehicle substitutions produce new immutable quotes. Until customer approval the old booking stands; only one current proposal version. Approval rechecks eligibility and swaps locks transactionally; conflict rolls back. Exact substitutions require consent, model/category stay within promise. Operator price increases are credited, decreases reduce due. Reassign driver after swap.
- Driver cash report is not collection. Rider acknowledgement posts cash once. Completion records commission rounded half up on fulfilled gross fare, earnings and signed net pending after retained cash. Negative is receivable, not a transfer; uncollected remains pending. Cancellation records adjustment and applicable refund_due. These postings are operational records, not settled funds or a full double-entry ledger. No Razorpay calls, online collection, refund execution or transfers.
- Worker checks durable due rows at startup and every five seconds after each pass. Expiry guards also apply inline. Notification upserts and delivered state are one transaction; abort leaves retryable work. Backoff with dead state after ten failures. Only in-app delivery; no external messages.

## Verification

Final npm test --prefix server: **18 passed, 0 failed, 0 skipped**, including all 15 Phase 1 tests. Three Phase 2 tests include one multi-step HTTP and database scenario. Two disposable single-member loopback replica sets, synthetic users, server graph fixtures, mocked Google Routes, no external messaging or payments. Git diff whitespace check passed. No frontend build, production migration, live provider, browser, load or multi-node failover run in this phase.

Coverage: UTC offset and midnight, directed return and rental rates, minimums, immediate timing, unavailable routes, promise/capacity failures, price/distance/commission injection, immutable quotes, competing customers and drivers, legacy conflicts, expired quotes/holds/requests/offers, role and ownership denial, invitation/approval, shifts, blocked intervals, duplicate commands, cancellation fee review, rejection, failed and accepted replacement, flight delay, PIN denial and successful pickup, cash and commission deduplication, refund obligation, forced transient abort/retry, interrupted outbox retry and duplicate prevention. A Mongoose strict embedded-document reset initially masked reservation conflicts; now the Phase 1 transaction wrapper uses native withSession/withTransaction with fresh documents per retry. Worker interruption was injected, not an OS crash test.

## Remaining work and deployment blockers

1. Obtain approved settings and verify isolated restore, authoritative data, active legacy trips, existing indexes and branch memberships. Provision approved physical vehicles, normalized registrations, baggage capacity, category/model keys, document expiry, rates and unique vehicle schedule heads. Driver approval provisions its own head. No bulk cutover script executed. Freeze writers for switch and reconcile before any rollback.
2. Immediate means earliest planned pickup with approach, hold and response allowance, not live GPS proximity matching. Holds reserve the car; driver locked at assignment, not guaranteed at checkout. Instant mode requires externally preauthorized capacity. No automatic backup dispatch, flight tracking feed, no-show adjudication, actual meter/excess amendments, feature-by-feature accessibility matching or multi-stop tours. No direct inter-depot optimizer. Validate real duty rules and route freshness.
3. Driver registration uses invite, join and admin approval of a dedicated verified user; no independent licensing service or multi-role switch. No masked phone relay, staff MFA, shared rate limiter, outbox dead-letter console, external delivery or production accounting close. Restrict privileged access, protect PIN and contact data, and verify offline job completeness and incident coverage. Production release remains blocked.
4. Frontend must replace legacy writes before activating V2. Use cookie sessions, Origin, stable idempotency keys and expectedVersion; retain key across timeout and reconcile by command lookup. Render authoritative fare/expiry, request versus confirmation, no-supply/409 refresh, proposal price difference, fee review and refund obligations. Poll detail and notifications, expose PIN only to rider, show driver offer deadline and cash acknowledgement separately. Never treat a preview, report or pending balance as payment success.
