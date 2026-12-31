# MongoDB design · additive V2

[Architecture](SYSTEM_ARCHITECTURE.md) · PDF pp.13,16–20,23. Existing schema declarations, not installed index evidence: [models](server/models). User (email unique, sparse phone and Google identity), PartnerProfile (unique user), Vehicle (partner, number, status and availability), Booking (unique bookingNumber; customer, partner, vehicle, bookingStatus and travelDate indexes), VehicleReservation (unique vehicle/dateKey plus references), ContactMessage (createdAt descending, status). Partner and customer reference User, not profile. Preserve IDs, numbers, legacy payment fields and original role strings. Do not assume database traveller equals business role solely from PDF vocabulary.

## Proposed dictionary

Each row denotes one or more collections. ObjectId references unless public keys; timestamps UTC Date, IANA zone on journey, amounts validated integer paise + INR, version integer on mutable records. U = unique compound, Q = ordered query index, P = partial condition. Scope reads by membership even with global indexes. Enforce relationships in services, not via populate. Validate enums and required fields at request, Mongoose and database boundaries.

|Collection|Fields / cardinality|Indexes|
|---|---|---|
|users + sessions|normalized identifiers, verification, authVersion; many sessions per user with token digest, family, expiry, revokedAt|U googleId P string after removing unset nulls safely; U session digest; Q user,revokedAt; TTL expiry|
|identityChallenges|user/browser binding, purpose, provider subject, proof digest, attempts, expiresAt, consumedAt|U digest; TTL expiresAt|
|partnerprofiles + branches|owner user, kind, approval, coverage; branches per profile with zones, timezone, operating hours|U profile,branchCode; Q zone,status|
|memberships + driverprofiles|user, branch, scoped roles, status; one global driver per verified person across employers|U user,branch; U driver user; U verifiedPersonRef P present|
|applications + documents|subject type/id, revision, reviewer, reason, private object ref, verification, expiry, appeal|U subjectType,subjectId,revision on applications; Q status,expiresAt on documents|
|vehicles + vehicleGrants|canonical registration, physical ID, model, class, seats, bags, features, branch, status; control proofs per supplier|U canonicalRegistration after conflict review; Q branch,status,class,seats; U vehicle,branch|
|places + zones + positions|provider IDs, original labels, aliases, GeoJSON, service flags; driver point, accuracy, sequence, observedAt|U provider,placeKey; 2dsphere geometry/point; U driver on current position; Q observedAt|
|rates + policies + tours + departures|scope, directional place IDs, service, version, effective interval, components, terms; itinerary and dated capacity|U scope,key,version; Q scope,service,effectiveFrom; U tour,startAt,departureCode|
|quotes + enquiries|customer, journey fingerprint, ordered legs, route evidence, promise, rate/policy versions, breakdown, expiry; separate pending custom requests|U customer,requestKey per collection; Q customer,createdAt descending|
|bookings + tripLegs|customer, partner, branch, vehicle, passenger consent, quote and terms snapshots, state, dispatchDue, version; leg endpoints, planned/actual times, readings|U quoteId P present for original sale; Q customer,createdAt descending,_id; Q branch,state,pickupAt; U booking,sequence on legs|
|scheduleHeads + commitments|resource type/id, revision; many intervals with start,end, endpoints, kind, state, booking/hold or block reason|U resourceType,resourceId on heads; Q resourceType,resourceId,state,start,end; Q booking,state|
|holds + shifts|owner, quote, resources, expiry, status; driver, branch, duty/rest windows|U owner,requestKey; Q status,expiresAt; Q driver,start|
|assignments + offers|booking, leg, driver, vehicle, deadline, state, evidence, PIN digest/attempts, assignment generation|U booking,leg P active assignment; U booking,driver,generation on offers; Q driver,state,deadline|
|changes + replacements + cancellations|booking, baseVersion, proposal, old/new quote and terms, consent, expiry, reason, adjustment|U booking,requestKey per type; Q booking,state|
|bookingEvents + grants|actor, correlation, type, version, evidence pointers; share/contact scope, expiry, revocation|U booking,sequence; U grant digest; Q booking,revokedAt|
|paymentAttempts + collections|booking, quote, channel, provider order, expected amount, status; captures or cash attestations with evidence, payer and confirmed amount|U provider,orderId P present; U provider,paymentId P present on collections; Q booking,status|
|webhookEvents + refunds|provider event ID, restricted payload, verifiedAt, processing state; collection, requested/reserved amount, reason, reviewer, providerRef|U provider,eventId; U provider,providerRef P present; Q collection,status|
|journals + payouts + beneficiaries|immutable balanced lines with account, side, amount, branch, booking, reversalOf; transfer, destination token version, hold reasons, independent approvals|U operationId; U transferId P present; Q branch,status,dueAt on payouts; U partner,version on beneficiaries|
|cases + caseEvents + attachments|reporter, booking optional, queue, classification, safe channel, assignee, priority, due, state; timeline, restricted evidence and scan result|Q queue,state,due; U case,sequence; U objectKey|
|reviews + campaigns + redemptions + rewardEntries|completed booking, rating, edit history, moderated reply; funding, limits, expiry; benefit, reversal reference|U booking on reviews and coupon redemption; Q campaign,user; U sourceEvent,kind on rewards|
|menuVersions + menuHeads|locale, revision, nodes[id,parentId,order,question,answer,enabled], author; active revision, enabled, version|U locale,revision; U locale on head|
|preferences + savedItems + notifications|contact choices, consent history, address/operator; recipient, event, channel, delivery status, readAt, expiry|U user on preferences; U user,kind,key; U recipient,event,channel; Q recipient,createdAt descending|
|commands + outbox + consumerReceipts|actor, operation, key, payload hash, result; event, destination, attempts, leaseUntil, nextRun; processed event|U actor,operation,key; U event,destination; Q status,nextRun; U consumer,event|
|auditLogs + migrationRuns + reconciliationItems|actor, action, target, redacted diff, reason, request; checkpoint, counts; external mismatch, owner, age|Q target,createdAt; U migration,batch; U provider,externalRef,kind|

## Concurrency and invariants

Use replica-set transactions, snapshot reads and majority writes. Proposed simplification of p.13: one persistent head per physical resource across **all** dates, including each global driver and departure. Precreate under unique key. Every writer increments all affected heads in sorted type/ID order before reading occupancy; missing head fails closed. This serializes even empty-range inserts and adjacent-day travel checks; an interval index alone cannot. Include old and new heads for edits. Recheck eligibility versions under write guards shared with suspension/rate updates, adjacent trips, shift, permissions, hold clock and booking version. Commit commitments, coupon counters, booking, event and command result together. Bound retries on transient conflicts; resolve uncertain commit by original key. No external effects in retry.

Expired holds never qualify even before cleanup. Expiry worker conditionally transitions only still-held records under same heads. Do not TTL operational history. On change, retain original while reserving candidate; union overlapping claims for this same booking only, never exempt unrelated bookings. Recheck and swap in one transaction. Reconcile missing/orphan claims under a single lease, quarantine differences rather than clearing locks.

Serialize refunds on collection counters; reserve only if succeeded + reserved + request ≤ eligible collected. Transfer reserved to succeeded once, release only on definitive failure. Serialize redemptions on account and campaign counters. Validate balanced journal lines per currency before insert; immutable corrections via reversal. Block overlapping effective rate versions under shared scope revision. Menu publish checks unique IDs, valid parents, no cycles, sibling ordering, bounded size/depth, reachable enabled answers or children; immutable published snapshot plus compare-and-swap pointer.

Separate private file storage from public photos. Restrict evidence, beneficiary and location access; audit reads. Set retention by purpose and legal hold before enabling TTL; never delete required financial evidence. Validate partial indexes and query plans against restored fixtures before rollout.
