# Phase 5C — customer workflows

Branch: tripzova-v2-rebuild. Local fixture evidence only. **Not release approval.**

## Delivered and tested

- The planner saves service areas as home, work, custom, recent and favourite routes. It supports intermediate stops and keyboard reordering, return planning and existing hourly packages. Location permission is optional; selection stays manual without configured coordinates. Route preview lists directed legs, not a live map.
- Search supports category, model, price, capacity, baggage, feature and operator constraints, comparison and vehicle/operator profiles. Only eligible inventory can reach a hold; saved items are not reservations. No synthetic public ratings. Detail pages show available photos and published feedback.
- Checkout records consent for another passenger. Private data is separate from booking summaries. Accepted drivers get relevant instructions rather than private notes. A scoped hold lookup recovers a submitted booking without persisting passenger form data in browser storage.
- Booking status, record history, downloadable summaries, trip-specific complaints, no-show and breakdown reports, support history, in-app preferences and revocable sharing extend the existing account. Share tokens are random, stored as digests, passed via URL fragment and redeemed by POST. Only status, pickup time and expiry are returned. Revocation blocks subsequent reads; an already open page polls every 15 seconds. Downloads distinguish acknowledged cash from payment receipts and tax invoices.
- Completed trip owners can submit one review per booking. Public aggregates use published reviews only. Reporting, partner replies and administrative moderation are separate actions. Editing requires an approved policy window. API lifecycle tested; browser submission remains unverified.
- Private tours use scheduled, whole-vehicle reservations. Management supports scoped drafts and publication. No live tours installed. Rewards are unavailable, not a balance.

## Source and API inventory

New backend: [customer.js](server/v2/customer.js), [products.js](server/v2/products.js). Updated [router](server/v2/router.js), [models](server/v2/models.js), [pricing](server/v2/pricing.js), [policies](server/v2/policies.js), [engine](server/v2/engine.js), [jobs](server/v2/jobs.js) and [governance](server/v2/governance.js).

New customer components: [Explore](client/src/customer/Explore.jsx), [Journey](client/src/customer/Journey.jsx), [Records](client/src/customer/Records.jsx), [styles](client/src/customer/explore.css). Updated [Customer](client/src/customer/Customer.jsx), [Auth](client/src/customer/Auth.jsx), [Search](client/src/customer/Search.jsx), [Trips](client/src/customer/Trips.jsx), [ui](client/src/customer/ui.jsx) and [Operations](client/src/Operations.jsx).

Routes below are relative to /api/v2. Existing authorization still applies; public discovery does not authorize booking.

| Method | Paths |
|---|---|
| GET | /discover/:kind/:id, /tours, /tours/:id |
| GET and POST | /me/saved, /me/preferences, /tour-management |
| POST | /me/saved/:id/remove, /me/trips/:id/share, /shared-trip |
| GET | /me/holds/:id/booking, /me/records, /me/trips/:id, /me/trips/:id/record |
| GET | /reviews/inbox |
| POST | /me/trips/:id/review, /reviews/:id/report, /reviews/:id/reply, /reviews/:id/moderate |

## Data and financial boundaries

New models and index keys: SavedItem (unique owner/kind/key, recency), TripShare (unique booking and digest, expiry TTL), Passenger (unique booking), RideReview (unique booking, partner/vehicle publication queries), ReviewReport (review/reporter uniqueness), CustomerPrefs (unique owner), RideCampaign (unique code), Redemption (unique booking, campaign/customer usage), TourProduct (publication/category and partner queries). No production index rollout or migration performed.

Quotes retain authoritative leg distance and duration, fare components and policy snapshot. Stops use matrix legs and kilometre/minimum rules, not a client distance or an unrelated direct fixed rate. Occupancy spans the journey and required buffers; tour duration uses the same resource locks. Existing quote, hold, booking and cancellation commands remain authoritative. Repricing changes on tours and discounted bookings are restricted rather than silently dropping terms.

Promotions require both test mode and explicit fixture enablement. Fixed and percentage discounts, limits, eligible scope, expiry, funding and caps come from fixture campaigns. Booking redemption is transactional; cancellation/expiry paths reverse usage and accounting incorporates funding. No production campaigns, stacking rules, credit issuance or real payments. Owner approval and finance review are required before commercial use.

## Verification

- npm --prefix server test: **36 passed, 0 failed**. [Existing runner](server/test/booking.test.js) includes [Phase 5C cases](server/test/phase5c.cjs): ownership and favourites, directed occupancy conflicts, passenger isolation and recovery, records and link expiry/revocation, review eligibility and moderation, coupon contention and manipulation, tour conflicts and preference persistence.
- npm --prefix client run build: **passed**.
- npm --prefix server run test:customer: **6 passed, 0 failed** including parent test. [Browser runner](server/test/customer.browser.cjs) and [new journey](server/test/customer5c.cjs) use isolated test data. Checks include reload, keyboard reorder, comparison, other-passenger booking, link revocation, status/back, records, denied or missing resource recovery, notification preference and tour checkout. Horizontal overflow checked at capture sizes, not a full accessibility audit.
- Screenshots: [Saved places](docs/phase-5c/places.png), [planner](docs/phase-5c/planner.png), [comparison](docs/phase-5c/comparison.png), [vehicle](docs/phase-5c/vehicle.png), [booking](docs/phase-5c/booking.png), [records](docs/phase-5c/records.png), [tour](docs/phase-5c/tour.png). All are fixtures.

## Coverage and Phase 5D

[Register](REMAINING_REQUIREMENTS.md): 176 entries — 11 implemented and tested, 124 partial, 14 missing, 8 implemented but unverified, 14 external integration blocks, 5 business policy blocks. Customer 1–89 reviewed against [original actions](FEATURE_CHECKLIST.md); rows 90–176 carried forward. Review is not an exhaustive run of each alternate action. Figma parity remains blocked outside the functional count.

Next: verify partner/admin review and tour management UIs, operator suspension and feature provenance, moderated content abuse handling, package edits and cancellation outcomes. Exercise contact reverification, support return paths, late responses, private cases, offline recovery, screen readers and all form factors. Obtain approved routing/address coverage, legal text, review windows, tour and promotion terms, credit design and financial reconciliation sign-off. No live GPS, provider messages, production uploads, gateway operations, emergency dispatch or tax documents were enabled.
