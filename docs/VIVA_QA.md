# TRIPZOVA — Viva Q&A

Concise answers for oral examination. Every answer is defensible from
the code/docs; where something is *not* done, say so — examiners
reward honesty about scope. Numbers to memorise: **176**
requirements, **138** server tests, Edge **7/7 + 1/1**, commission
**5% / max 7.5%**, cancellation **free ≥6 h, else ≤10% capped ₹100**,
payment split **20% / 80%**, primary colour **`#00796E`**, font
**Inter**.

---

### Project overview

**Q1. What is TRIPZOVA in one sentence?**
A MERN-stack marketplace for chauffeur-driven cars: customers book a
car with driver for scheduled trips, partners supply fleet/drivers,
drivers execute trips, and admins verify, dispatch, settle and audit.

**Q2. How is it different from Ola/Uber?**
Those optimise instant city rides with surge pricing. TRIPZOVA is
scheduled hire — airport/outstation/rental, exact/model/category
vehicle promise from a named operator, admin-approved fares, no
surge. Different inventory and pricing problem.

**Q3. Who are the four user roles?**
Customer, partner (agency/individual fleet owner with branch staff:
owner/manager/dispatcher), driver, and admin/operations staff with
scoped MFA. Authorisation is role + branch membership + capability,
checked server-side on every request.

**Q4. Is it live? Are real payments happening?**
No. It is a college/demo build verified locally with synthetic
data. Payments are Razorpay demo/test only; live mode is
hard-refused in code. No real passengers, fares or payouts.

**Q5. What is the current completion status?**
Against a 176-requirement checklist (Tranche 9 recount): 10
implemented-and-tested, 131 partial, 5 missing, 10 implemented but
unverified, 14 blocked by external integration, 6 by policy. Since
then Edge browser suites passed (7/7, 1/1) and demo/test payments
were added, but no recount has been done, so I don't quote a new
percentage. “Partial-or-better” is not percent complete.

### Architecture & stack

**Q6. Why MERN? Why MongoDB over SQL?**
One language (JavaScript) across client/server, React component
workspaces per role, Express modular API. Bookings/quotes are
document-shaped with snapshots; MongoDB replica-set transactions
give atomicity for inventory + booking + ledger. Relationships are
enforced in services with ObjectId references and unique indexes,
not joins/populate.

**Q7. Explain your architecture layers.**
React 19 SPA (Vite) → JSON REST with cookie session and
Idempotency-Key → Express 5: legacy `/api` plus V2 engine
`/api/v2` (engine, pricing, inventory, session, staff/MFA,
ownerPolicy, ownerOps, payments, jobs/outbox) → Mongoose 9 →
MongoDB (~50 additive V2 collections + 6 legacy). External services
(Google, MSG91, Maps, SMTP, Razorpay test) are optional/fail-closed.

**Q8. Why are there two APIs (legacy and V2)?**
The project was migrated from static pages to React/Express
preserving behaviour, then audited. V2 is a stricter additive engine
(server-authoritative price, interval locking, idempotency) enabled
by `TRIPZOVA_INVENTORY=v2`. Rule: legacy and V2 never write bookings
simultaneously; cutover is rehearsed with rollback preserving
committed trips/ledger.

**Q9. How does the client talk to the server in development?**
Vite dev server on 5173 proxies `/api` to Express on 5000; in
production Express can serve the built client, and the deployed
legacy site rewrites to the API host. V2 writes require an
allowlisted Origin.

### Booking core (most likely deep-dive)

**Q10. Walk through a booking end to end.**
Discovery (`GET offers`, non-binding) → `POST quotes` (server
computes itemised paise total, expiry, policy version) →
`POST holds` (reserves vehicle+driver intervals until expiry) →
`POST bookings` from live hold → partner accept/reject → assign
driver → driver accept → arrive → start with customer PIN → drop
with evidence → cash report + customer acknowledgement → complete.
Change/replacement/cancel are separate proposal flows with consent.

**Q11. How do you prevent double-booking?**
Interval commitments, not date locks: occupancy is
`[pickup − approach, finish + turnaround/return)` in UTC for both
vehicle and driver; conflict if `start < other.end && end >
other.start`, plus neighbour transit-feasibility. Inside a Mongo
transaction, per-resource `scheduleHeads` rows are incremented in
sorted order before reading occupancy, serialising concurrent
writers — an interval index alone can't stop two empty-range
inserts racing.

**Q12. What is a hold, and why not book directly?**
A hold is a short-lived reservation of the quoted resources so the
customer can confirm without the car vanishing mid-checkout, while
expired holds never qualify even before cleanup runs. One hold per
quote (unique index); after expiry a fresh quote is required —
price/terms are never silently revived.

**Q13. How is the fare calculated? Can the client tamper with it?**
Server-side from verified route legs and effective directional,
admin-approved rates; breakdown, inclusions, rate/policy versions
are snapshotted into an immutable quote. No booking write accepts
fare, commission, distance or duration from the client. Unknown
distance/ambiguous rate/expired terms → rejected. Money is integer
paise, never float.

**Q14. What do exact / model / category mean?**
The selection promise: exact = that pictured vehicle ID; model =
named model/features; category = class minimum (seats/bags/AC).
Allocation must honour the promise; a downgrade/replacement needs
explicit customer consent, an operator upgrade has no surcharge.

**Q15. What is idempotency and where do you use it?**
Retrying the same request must not duplicate its effect. Every V2
POST needs an `Idempotency-Key`; same actor/operation/key/body
replays the recorded result, same key with different body → `409`.
Used for bookings, payments, help cases, disputes, declared work.
After a timeout the client queries `GET commands/:key` instead of
resubmitting with a new key.

**Q16. What is `expectedVersion` for?**
Optimistic concurrency: mutations state the aggregate version they
saw; if someone else changed it, the server returns `409` instead
of overwriting. Combined with idempotency it handles both retries
and stale screens.

**Q17. How does the trip PIN work?**
At start, the driver enters the customer's single-use 6-character
PIN, proving the right passenger/vehicle met. Stored only as a
digest with attempt counting, rotated on reassignment, shown to the
customer only after arrival inside the contact window, never logged.
Login/bank OTPs are never used as trip proof.

**Q18. How do cancellation and no-show work?**
Preview first: server computes fee/refund from policy + server
clock; customer echoes the reviewed fee on commit. Policy: free
≥6 h before pickup; inside 6 h up to 10% capped ₹100, only after
documented review. No-show needs documented arrival, 15-min grace,
contact attempts and review. No automatic card debit; operator
failure = no rider penalty, replacement or full eligible refund.

### Money & policy

**Q19. What is your commission model?**
5% standard of the partner's eligible fare (completed trips, after
partner-funded discounts, excluding GST and pass-through
tolls/parking), max 7.5% only under a separately approved agreement
with a different approver. No customer booking fee. Reversed
proportionally on refunds. Example: ₹2,000 fare → ₹100 commission,
₹1,900 partner.

**Q20. How does cash settlement work?**
Driver reports cash, customer separately acknowledges — completion
is blocked while unacknowledged, and a report alone never marks
money collected. Weekly IST cycle: Mon–Sun trips, statement Monday,
commission due Wednesday, +48 h grace, then restrict *new* bookings
while honouring existing ones; disputes pause restriction; no
automatic bank debit. Ledger postings are immutable; corrections
are reversals.

**Q21. Explain the Razorpay integration.**
Three modes: `demo` (local simulation, `demo_` IDs, labelled “no
real money”), `test` (real Razorpay Checkout/API with `rzp_test_`
keys), `disabled` (default in production). Split: 20% advance after
operator confirmation, 80% balance after completion. Orders are
idempotent with already-paid protection; success is verified
server-side via checkout signature `HMAC_SHA256(order_id|payment_id)`
and raw-body webhook signature — a redirect alone is not collection.

**Q22. What stops live payments by accident?**
Code, not configuration: a live flag or any `rzp_live_` credential
throws `LIVE_PAYMENTS_REFUSED` at startup in `payments.js`. There is
no live order/capture/refund/payout path. Going live needs a
separate approved change + KYC, GST/CA sign-off, licensing and
staging smoke tests.

**Q23. What if payment succeeds but the booking was cancelled?**
Never revive a cancelled booking. Late capture goes to supervised
recovery/refund; refunds reserve against eligible collected amount
(succeeded + reserved + request ≤ eligible) so concurrent refunds
can't overpay. Unknown provider state stays reserved, not assumed
failed.

### Security & privacy

**Q24. How is authentication done?**
Legacy: bcrypt passwords + JWT, Google OAuth, MSG91 phone OTP. V2:
server-side cookie sessions (`httpOnly`, `sameSite=lax`, secure in
production) with stored digests, revocation and `authVersion`
invalidation. Staff additionally need TOTP MFA elevation with
scoped permissions; staff writes are audit-logged in the same
transaction.

**Q25. How do you stop a partner seeing another partner's data?**
Actor and branch are derived from the verified session + current
membership, never request fields. Queries are scope-filtered;
another partner's row → `403`, missing/concealed → `404`, denials
recorded. Field-level projection: public cards hide phone/plate,
partner calendar hides customer identity, PIN/evidence/MFA fields
are `select: false`.

**Q26. What other security measures?**
Origin allowlist on writes (CSRF defence), Helmet/CSP, CORS
allowlist, auth rate limiting, strict schema allowlists
(`strict:'throw'`), bounded inputs, no hard-coded admin password,
secrets only in server env, uploads fail-closed until malware
scanning (ClamAV-style) + private storage exist, masked contact
only in an approved window, expiring trip-share grants.

### Design, testing, process

**Q27. How was the UI designed?**
From a Figma file inspected read-only; tokens verified
layer-by-layer (no variables/styles exist in the file, one
`Primary` component). Implemented: Inter (self-hosted variable
font), primary `#00796E`, ink `#102E31`, dark panel `#0B3636`, mint
`#90EBD5`, responsive 390/820/1440. Earlier handover colours were
corrected against the file; per-frame parity for all rows is
unverified and I say so.

**Q28. How did you test?**
138 automated server tests (Node test runner, in-memory Mongo
replica set so transactions are real, synthetic `.invalid`
fixtures) + Playwright Microsoft Edge browser suites on the owner
PC: customer 7/7, operations 1/1, including 390/820/1440 overflow
checks. Client build clean. Skipped suites were recorded as “skip
is not a pass” until they actually ran.

**Q29. Tell me about a bug testing found.**
First Edge run: customer 3/7. Root cause of the real failure: the
shared React `Button` defaults to `type="button"`, so operations
confirm/photo forms never submitted — affecting every partner/
driver action dialog. Fixed with explicit `type="submit"`, updated
stale locators, re-ran to 7/7 + 1/1. Server tests alone would never
have caught it.

**Q30. What does “fail-closed” mean in your project?**
If a provider/policy isn't configured and approved, the feature
refuses (`503`/hidden) instead of pretending: live payments, tours,
coupons, rewards, evidence uploads, photo staging, document
approvals without a document policy, SOS-dispatch claims without
staffing. The UI states this honestly; there is no fake success.

### Limitations & future work

**Q31. What is not done?**
5 missing requirements: owner-driver dual role, customer directory
(privacy), campaign creation ×2, driver income (no compensation
policy yet). Plus: mandatory document types unconfigured, no
ClamAV/private storage, no staging deployment, no staffed safety
desk, legacy code quarantined but not archived.

**Q32. Does a college project need a taxi licence / GST?**
No — demo with synthetic data and test payments needs no aggregator
licence, GST registration or Razorpay live activation. Carrying
real passengers for real fares in Gujarat would need aggregator
licensing, business/GST registration, payments KYC and
consumer/data-protection compliance. That's documented, not legal
advice.

**Q33. How would you take it to production?**
In order: document-policy + CA/GST + licensing sign-off → staging
provisioning, index creation, synthetic rehearsal, cutover/rollback
drill → ClamAV/private storage → Razorpay live checklist (KYC,
settlement account, smoke + refund test) → Surat invite-only,
rides-only pilot with launch metrics/freeze → expand. Never legacy
+ V2 writers together; no destructive auto-rollback.

**Q34. How would it scale?**
Stateless API behind the cookie-session store, cursor pagination,
batch joins/public projections, outbox workers with leases/backoff
for notifications/expiry, polling baseline with optional authorised
live rooms. Known contention point: schedule-head serialisation per
vehicle/driver — correct first, then measure; sharding is by
resource, so hot spots are naturally per-car.

**Q35. What was the hardest technical problem?**
Making booking creation atomic and retry-safe across quote, hold,
vehicle+driver intervals, coupon/ledger and events — including the
empty-range race where two requests both see “free”. Solved with
transactions + sorted schedule-head increments + idempotency
commands + version checks, all proven by tests rather than assumed.

**Q36. If you had one more month, what first?**
Re-run the honest coverage recount after Edge + payments, configure
document types so onboarding unblocks, driver compensation/
statement, and a staging rehearsal. Not new features — closing the
verification and approval gaps that gate everything else.

---

*Tip: if asked for a number you don't know, say where it is recorded
(report §11 / tranche reports) instead of guessing. Never claim live
payments, live customers, SOS dispatch, or 100% completion.*
