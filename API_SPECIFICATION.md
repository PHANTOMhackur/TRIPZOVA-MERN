# HTTP contracts · TRIPZOVA

## Existing surface (relative to /api)

[Route modules](server/routes) and [mounts](server/server.js) corroborate [audit §6](PROJECT_AUDIT.md). GET health is liveness. POST users/register; auth POST login, phone-login, otp/verify (two registrations), google/create, forgot-password, reset-password; GET auth/me, auth/google and auth/google/callback. Public GET vehicles/search, vehicles/:id and its /availability. POST contact public, GET contact admin.

Authenticated bookings: POST collection, GET my, partner or :id, PUT :id and /accept, /reject, /cancel, /complete suffixes. Partners: GET dashboard, GET/PUT profile, POST uploads/vehicle-image, GET/POST vehicles, GET/PUT/DELETE vehicles/:id, PATCH its availability. Admin GET dashboard and dashboard/recent-partners; GET partners, users, bookings, vehicles and individual IDs; PUT partner/vehicle approve or reject, user/vehicle/booking status. These routes are not proof of authorization or runtime success.

## Proposed /api/v2 (PDF pp.24–25)

Paths below omit prefix. Braces list alternatives, :id is scoped. Derive actor and branch from verified session plus current membership, never request ownership fields. Default deny at action, object, field and subscription level. Customers own their bookings; passenger grant is read-only limited journey, no account or refunds. Active approved partner branch only except onboarding/remediation. Drivers see only their offers/current assignments. Staff require MFA and named capability; platform role does not imply unrestricted evidence or money access.

JSON, ISO dates with offset and service zone, INR integer paise. Strict allowlists, bounded strings, valid IDs and enums. Lists return {items,nextCursor}, bounded limit, allowed sort plus ID tie-break. Mutations require Idempotency-Key for business effects and expectedVersion for mutable aggregates. Same principal/operation/key/body returns recorded result after authorization; changed body 409. Provider callbacks use authenticated event identity. GET commands/:key scoped to requester returns pending/result/reference after timeout. Never repeat uncertain charge with new key.

200 read/update, 201 created, 202 queued or investigating. Error {code,fields?,requestId,retryAfter?,reference?}: 400 malformed, 422 invalid terms, 401 sign in, 403 denied, 404 absent or concealed, 409 stale/conflict with safe refresh or alternatives, 429/503 backoff. No raw provider errors. Events {eventId,type,entityId,version,sequence,actor,at,correlationId,payload}; project minimal data per role, dedupe and resync gaps.

|Method and path|Permission · input → result|
|---|---|
|POST auth/{register,login,phone-login,otp/verify,forgot-password,reset-password}; GET auth/google and auth/google/callback; POST auth/google/complete|Guest · purpose-bound credentials or single-use continuation → challenge/session or generic recovery acknowledgement|
|GET/PATCH me; POST auth/{refresh,logout,switch-role}; POST me/data-requests|Self · verified changes/preferences, active membership, export/correction/closure → scoped session or request status|
|GET/POST me/saved; DELETE me/saved/:id; GET me/rewards|Self · place/operator → saved list or non-cash points history|
|GET places, offers, vehicles/:id, operators/:id, reviews, tours, departures, policies|Public · journey filters → eligible paged public cards, terms and availability timestamp, no raw phone/plate|
|POST enquiries; POST quotes; POST holds|Customer · itinerary → pending reference; journey + promise → quote; quoteId → holdId, expiresAt or conflict|
|POST matches; GET matches/:id; POST matches/:id/cancel|Customer · quote and pickup → searching, winner or exhausted; no false confirmation|
|POST bookings; GET bookings and bookings/:id; GET bookings/:id/receipts|Customer create with live hold and approved method → reference, state, paymentState, version; read by owner, scoped operator or desk; receipts owner/finance|
|POST bookings/:id/changes; POST changes/:id/{agree,counter,decline,accept}|Owner proposes; dispatch responds; owner accepts final quote → pending or committed itinerary|
|POST bookings/:id/replacements; POST replacements/:id/{accept,decline}|Dispatch/operations proposes unit, reason, ETA and price diff; customer decides → new assignment or recovery|
|POST bookings/:id/cancellations/preview and bookings/:id/cancellations|Owner, responsible operator or authorized desk · reason → expiring fee/refund preview; previewId + consent → cancellation, refund reference|
|POST bookings/:id/{share,revoke-share}; GET shared/:grant; POST bookings/:id/contact|Owner controls limited grant; participant receives masked channel only within disclosure window; redact grants from logs|
|POST applications; GET applications/:id; POST applications/:id/{resubmit,appeal}; POST files; GET files/:id|Applicant or assigned verifier; purpose-specific upload → quarantine; authorized clean file → short-lived access|
|GET partner/{dashboard,profile,vehicles,drivers,calendar,customers,statements}; PATCH partner/profile|Branch-scoped reads by capability; owner edits profile; exclude unrelated riders and dispatcher financial access|
|POST partner/{vehicles,rates,memberships,drivers,campaigns}; PATCH partner/vehicles/:id; POST partner/vehicles/:id/archive|Authorized manager · evidence, effective dates, invitation or fleet edits → review/version; retain historical references|
|POST partner/blocks/preview; POST partner/blocks; POST partner/blocks/:id/release; POST partner/assignments|Dispatcher · resources, reason, interval or booking/driver → feasibility then guarded commit; preview grants no lock|
|POST shifts; PATCH presence; GET driver/{offers,assignments,statements}|Driver self · shift, status, timestamped position/accuracy → eligibility, next job, own earnings|
|POST assignments/:id/{accept,decline,arrive,start,no-show,progress,drop,incident}|Current offered/assigned driver · eventId, version, evidence, PIN at start → guarded state or review; no direct fare edit|
|POST bookings/:id/complete; POST bookings/:id/adjustments; POST adjustments/:id/accept|Trip service or supervised evidence review completes; driver submits readings/change; rider approves delta|
|POST payments/orders; POST payments/verify; GET payments/:id|Owner · booking, quote, attempt proof → hosted reference or verified/pending state; disabled by default|
|POST payments/events; POST collections/cash|Signed provider only → durable inbox; assigned collector under policy → amount, acknowledgement, reconciliation pending|
|POST refunds; POST refunds/:id/{approve,reject}; GET refunds/:id|Finance proposes collection, amount, reason; independent reviewer decides; owner sees sanitized progress|
|POST beneficiaries; POST beneficiaries/:id/approve; POST payouts/:id/{hold,release}; GET reconciliation; POST reconciliation/:id/resolve|Owner requests beneficiary change; independent finance checks and records evidence, transfer or correction|
|POST contact; POST cases or safety; GET cases/:id; POST cases/:id/{messages,reopen,appeal}|Public inquiry; authenticated participant submits context/safe channel → restricted reference; reporter sees safe subset|
|POST admin/cases/:id/{assign,acknowledge,escalate,resolve}; GET admin/exceptions; POST admin/exceptions/:id/recover|Scoped support, safety-only for confidential incidents; dispatch handles operational exception, reason and deadline|
|POST bookings/:id/reviews; PATCH reviews/:id; POST reviews/:id/{reply,moderate}|Completed owner once, author edits, relevant operator reply, moderator decision|
|GET notifications; PATCH notifications/:id; GET support/menu|Recipient list/read; public locale → enabled published tree only, revision/ETag, human fallback|
|POST admin/menus; PUT admin/menus/:id; GET admin/menus/:id/preview; POST admin/menus/:id/{publish,disable,rollback}|Content editor drafts/reorders nodes; publisher validates expected revision, audits and activates snapshot or previous revision|
|GET admin/{dashboard,users,applications,bookings,audit,health}; POST admin/applications/:id/decision; POST admin/users/:id/status|Scoped staff · review evidence, reasoned corrections/approval/suspension, revoke sessions; no generic booking status write|
|POST admin/{roles,settings,rules,tours,campaigns,templates}; POST admin/config/:id/publish; GET admin/reports; POST admin/exports|Platform, content or marketing by capability; versioned draft/approval; analysts aggregate only; separate export grant, expiry and audit|

### Example (symbolic, not a live fare)

POST quotes: {"from":"surat-rander","to":"bom-t2","riders":4,"bags":2,"pickupAt":"2027-01-15T06:30:00+05:30","zone":"Asia/Kolkata","trip":"one_way","selection":{"kind":"exact","vehicleId":"veh_2140"}}  
201 excerpt: {"quoteId":"q_2051","currency":"INR","totalPaise":750000,"policyVersion":"P1","expiresAt":"2027-01-12T10:05:00Z"}. Include itemization, promise, exclusions and allowed methods. POST holds with quoteId; POST bookings with holdId and method. Read booking after 202, never infer success from redirect.

## Razorpay-compatible boundary (proposal; PDF pp.16–17)

Default online=false server and UI. Missing configuration, merchant approval or disabled region → reject new orders before external I/O, hide checkout, never simulate success. Cash/pay-later only by explicit policy, otherwise no sale. Keep authenticated reconciliation/refunds for outstanding transactions when sales paused.

Adapter: createOrder, verifyCheckout, verifyWebhook, fetchPayment, refund, fetchRefund, transfer, fetchSettlement. Persist local attempt before call. Use stored order ID for verification; verify webhook signature on original bytes before parsing, dedupe provider event, persist before ACK. Match merchant/environment, order, payment, currency, amount and capture. Redirect or authorization alone is not collection. Query provider on disagreement, missing response or reordered events. One capture posting per payment. Late capture → reacquire on accepted terms only or supervised recovery/refund; never revive cancelled booking.

Refund requested → reviewed → submitted → processing → succeeded/failed; reserve amount transactionally, subtract prior/in-flight refunds and approved fee from eligible gross, cap at remaining collection. Unknown stays reserved. Track provider reference and notify without promising bank credit. Cash remedies need separate evidence. Payout only after eligible fulfillment, verified beneficiary, approved protection window, no applicable dispute hold and reconciled funds. Record transfer and bank outcome; after payout use approved reversal/reserve/receivable.

Commission = rounded eligible base × approved rate; apply separately versioned tax, discounts and adjustments. Net payable = entitlement less retained operator cash and prior net transfers; negative becomes receivable. Example only: ₹7,500 fare, ₹1,500 captured, ₹6,000 verified cash, ₹750 commission → ₹750 transfer; full cash → ₹750 receivable. Daily compare provider, bank, refunds and operator statements to balanced journals; queue aged discrepancies. Never derive revenue from completed count.


## Phase 2 implemented contract ? supersedes proposed booking paths above

Only active with TRIPZOVA_INVENTORY=v2. Base /api/v2. Cookie authentication and allowlisted Origin on writes. Every POST requires a stable Idempotency-Key (8?128 letters, digits, underscore, colon or hyphen), JSON object and IDs as 24 hex strings. Retry identical requests with the original key. Changed payload under the same actor/path/key ? 409. Booking actions use the **booking** ID and expectedVersion, including driver actions, not the proposed assignment suffixes. Success 200 {id,version,...}; state-changing booking results include state. 401 session; 403 permission/PIN; 404 scoped lookup; 409 stale, conflict or expired; 422 invalid; 503 unavailable terms/routing. Lists use after and limit (1?99, default 20), descending ID and nextCursor. No booking write accepts fare, commission, route meters or duration.

### Discovery and booking

- GET /offers public, journey fields as query. POST /quotes customer, same fields in JSON plus vehicleId. Flat journey: from, to (approved canonical keys), riders, bags, kind (category/model/exact), key (minimum class, model key or exact ID respectively), trip (one_way/round_trip/rental), timing (scheduled/immediate), pickupAt required for scheduled and omitted for immediate, returnAt for round_trip, minutes for rental, optional waitMinutes. Use ISO timestamps with Z or offset. Discovery is nonbinding and may return an empty page with a cursor. Quote returns id, journey, meters, seconds, expiresAt, policyVersion, currency, totalPaise and breakdown. Use a concrete offer for all promise kinds.
- POST /holds {quoteId} ? id, expiresAt. One hold per quote. POST /bookings {holdId} ? id, bookingNumber, state, version. A new quote is required after expiry. No payment initiation. GET /bookings owner, partner's own inventory or admin. GET /bookings/:id participants including current driver; most recent 50 events, amounts, proposal if current. PIN only on customer detail after arrival and inside contact window. Never cache or log it.
- All following actions are POST /bookings/:id/<action> with expectedVersion plus indicated fields. Partner must own booking and have active branch staff rights. accept or reject {reason on rejection} for requested trips. assign {driverId} to offer/reassign; driver-accept or driver-decline {reason on decline}; arrive; start {pin as six-character string}; drop {evidence}; cash {amountPaise} driver report; acknowledge-cash {amountPaise} customer confirmation; complete partner/admin. No client-entered payment success flag.
- GET /bookings/:id/cancellation-preview ? version, feePaise, refundPaise. POST action cancel {reason,feePaise} customer must echo reviewed fee; partner/admin reason only. Pre-start only. Proposal actions: changes {pickupAt, optional from/to/returnAt, reason} customer (including flight delay); replacements {vehicleId,reason} partner. Read quote and deltaPaise, then customer approve or decline {proposalId}. Approval commits capacity and price together; driver assignment resets. A competing booking update invalidates a stale proposal.

### Workforce and records

- POST /drivers {branchId,userId} authorized partner invites a verified existing account ? profile id. POST /drivers/:id/join {branchId} invitee; POST /drivers/:id/approve {branchId,expectedVersion,documentsUntil,verifiedPersonRef} admin. Approval changes primary role to driver and revokes old sessions; use dedicated driver accounts until multi-role switching ships. POST /shifts {branchId,start,end} driver. GET /driver/assignments driver, then use booking ID for detail/actions.
- POST /partner/blocks {branchId,vehicleId and/or driverId,kind,start,end,reason}; kind offline, maintenance or blocked. Include repositioning in supplied operational block interval. POST /partner/blocks/:id/release {reason} uses returned group ID. GET /partner/calendar?vehicleId=? returns occupancy, not customer identity. GET /partner/statements partner postings. GET /notifications recipient only. See [Phase 2 progress](PHASE_2_PROGRESS.md) for policy, provisioning and restrictions.

## Phase 3 customer read contract

- Public GET /api/v2/capabilities returns google and inventory flags. GET /api/v2/catalog exists only with the booking policy enabled. places contains route keys and optional policy placeLabels; vehicles projects _id, vehicleName, categoryKey and modelKey for up to 500 approved, active, available configured cars. This is selection metadata, not a reservation. No legacy fallback.
- GET /api/v2/offers adds operator (nullable public business/display name), ac and features. POST /api/v2/quotes includes cashEnabled, confirmation and cancellation from the server terms. Only a successful hold secures inventory.
- Authorized GET /api/v2/bookings/:id adds bookedVehicle, refundObligations (refund_due postings, not payment receipts), and proposal.kind and proposal.vehicleDetails when applicable. Driver contact and pickup PIN remain subject to server state and time restrictions.
- GET /api/v2/commands/:key is actor-scoped. Match operation against the path relative to /api/v2. A missing result is not evidence of failure: retry the same payload and key, never a new submission on timeout.

## Phase 4 operations (V2 inventory mode)

All paths below relative to /api/v2. GET /operations returns role-scoped snapshots. POST commands use the existing cookie, origin, Idempotency-Key and GET /commands/:key recovery contract. No raw customer contact is included.
- Partner: POST /partner/profile (displayName, businessName, phone, city, address, expectedVersion matching __v); /partner/branches (branchCode); /partner/staff (approved partner userId and owned branchId); /partner/staff/:id/join or /revoke (membership ID). Dispatchers can view branch trips and accept/reject/assign, not manage owner vehicles or settle funds.
- POST /partner/fleet (branchId, vehicleNumber, vehicleName, modelKey, categoryKey, seatCapacity, luggageCapacity, vehicleType, fuelType). /partner/fleet/:id/edit replaces specifications excluding branch/registration. /archive deactivates. /photo takes photo URL from existing multipart POST /api/partners/uploads/vehicle-image. /approve is admin-only with documentsUntil. All four require expectedVersion. Photo/edit require reapproval.
- /partner/rate-proposals takes vehicleId, depot, from, to and the integer amount/package fields in engine.js. /operations/documents takes reference and expiresAt. Pending reviews never change eligibility or fares.
- /partner/drivers/:id/suspend takes branchId and membership expectedVersion. Reassign active work first. Existing booking detail adds branch, delegated, dispatchDue, assignmentState and deadline. Partner changes require customer decision; active assigned drivers can complete dropped trips subject to existing cash and evidence checks.
