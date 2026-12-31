# TRIPZOVA remediation - 31 December 2026

Branch: tripzova-v2-rebuild. Local only. The named independent review TRIPZOVA_LATEST_REVIEW_2026-12-31.md was not found in the project, user profile or D: search. IDs below follow the owner's summary, not a claim that the independent report was read or that its exact acceptance criteria are closed.

## Findings and implementation evidence

| ID | Change | Verification and outstanding scope |
|---|---|---|
| MAP-01 | [HTTP validation](server/v2/engine.js) separates Google identifiers from Mongo IDs, including ordered stop IDs with nullable catalog entries. | HTTP test rejects misaligned IDs. Vehicle, quote, hold and booking IDs remain Mongo IDs. |
| MAP-02 | [Address resolution](server/v2/serviceRoutes.js) verifies Google Place Details, country and coordinates server-side; uses canonical addresses rather than supplied labels. Catalog-only metadata is checked and stripped. [Client selection](client/src/customer/places.js) uses provider identity, not proximity or free-text matching. | Synthetic foreign and forged-label cases tested. Live browser-key, reverse geocoding, map attribution, CSP and quota checks remain. |
| MAP-03 | [Published coverage](server/v2/policies.js) adds optional vehicle-specific coverage circles; approved depot, rate and directed road legs required. [Pricing](server/v2/pricing.js) keeps the original fare formulas and uses readable leg labels. Provider calls precede retryable writes. | [HTTP fixture](server/test/booking.test.js) exercises Google IDs through offers, quote, conflicting holds, booking and cancellation. No real zones activated. Existing scheduling and eligibility checks retained; no guarantee of a named driver at search time. Dynamic replacement and change proposals need dedicated end-to-end tests. |
| MAP-04 | [Results](client/src/customer/Search.jsx) and [error handling](client/src/customer/api.js) distinguish unsupported coverage, provider failure and unavailable inventory. | Unsupported point, non-India result and provider outage exercised. Coverage and sort are per result page. Mixed successful and failed providers can produce partial results. |
| UI-01 | [Brand tokens](client/src/styles/brand.css), [dashboard](client/src/dashboard/dashboard.css), [customer styles](client/src/customer/customer.css), [operations](client/src/Operations.jsx) and [support](client/src/Help.jsx) fix hidden drawer links, checkbox overflow, desktop duplicate bottom navigation and mobile support overlap. | Edge exercised four roles. Legacy scoped colors still exist; not a complete design or accessibility audit. |
| UI-02 | [Search](client/src/customer/Search.jsx), [comparison](client/src/customer/Journey.jsx), [location fields](client/src/customer/LocationInput.jsx), [trip details](client/src/customer/Trips.jsx) and [payment UI](client/src/customer/PaymentDemo.jsx) use returned photos, sorting, canonical addresses, progress and pending states. | Saved place, comparison, checkout, history, support, account and operational workflows exercised. No guarantee for every screen, data shape or real device. |
| PAY-01 | [Attempts and indexes](server/v2/models.js), [mode guard](server/v2/payments.js) and [routes](server/v2/paymentRoutes.js): reserve the payment slot before external writes, verify capture against amount, currency, order and status, and commit booking, attempt and audit in one transaction. Signature alone never marks paid. | [HTTP tests](server/test/tranche11.test.js) cover duplicate orders, concurrent demo completion, duplicate signed capture, wrong currency, amount and capture flags. Production configuration forces disabled. Verify indexes and historical duplicates before any rollout; no migration performed. |
| PAY-02 | Finance permission and elevated session required to approve a full-attempt cancellation refund. Transactional reservation, idempotency, refund status checks and finance reconciliation using test-provider reads. | Approval denial, approval, refund and replay tested in demo. No real charges. Partial refunds, finance UI, provider reconciliation drills and ambiguous-response operational procedures remain. |

## Actual local verification
- Vite optimized build with TRIPZOVA_DEPLOY_TARGET=local: passed. Not deployed.
- From server: node --test --test-concurrency=3 test/*.test.js test/customer.browser.cjs test/ops.browser.cjs: **168 passed, 0 failed, 0 skipped**, including subtests. [Run log](verification.log). All original test files retained; the former payment test expected duplicate open orders and an unconditional refund. It now asserts rejection and tests failed retry and authorized refund instead.
- From client: node --test places.test.mjs: **1 passed**. node responsive.mjs: **40/40** overview widths passed, plus drawer, collapse and long-text probes. [Layout log](verify-layout.log).
- [Customer browser harness](server/test/customer.browser.cjs), [saved journeys](server/test/customer5c.cjs), [admin and cases](server/test/control.cjs), [owner operations](server/test/ops.browser.cjs): Edge, disposable MongoDB replica sets and loopback-only browser requests. Nested screenshot checkpoints probe 390/820/1440 CSS px, injecting long text into a representative heading or metric where available. Page scroll width is not proof of every cell's readability. The separate ten-width overview pass uses the demo handler, not MongoDB.
- Earlier runs found and reproduced settings overflow, an inaccessible drawer and support button interception. The final combined run passed after fixes. No production DB, live messaging, provider billing, real payments, environment-file changes, push or deployment.

## Remaining work
[176-entry register](REMAINING_REQUIREMENTS.md) - 11 tested, 129 partial, 10 external, 13 missing, 8 unverified and 5 policy-blocked. These classifications are functional coverage, not test counts. [Maps configuration](GOOGLE_MAPS_INTEGRATION_REPORT.md). Reconcile the original independent findings once the missing review is supplied. Check device zoom, keyboard and screen reader behavior, nested states beyond the captured fixtures, full table datasets, multi-instance quotas, index rollout and payment recovery before release.

## Screenshots (49)
- [account.jpg](screenshots/account.jpg)
- [admin-cancellation-reviews.jpg](screenshots/admin-cancellation-reviews.jpg)
- [admin-commission-agreements-mobile.jpg](screenshots/admin-commission-agreements-mobile.jpg)
- [admin-commission-agreements.jpg](screenshots/admin-commission-agreements.jpg)
- [admin-launch-invites.jpg](screenshots/admin-launch-invites.jpg)
- [admin-launch-metrics.jpg](screenshots/admin-launch-metrics.jpg)
- [admin-refund-reversal.jpg](screenshots/admin-refund-reversal.jpg)
- [admin-settlements-tablet.jpg](screenshots/admin-settlements-tablet.jpg)
- [admin-settlements.jpg](screenshots/admin-settlements.jpg)
- [admin1440.png](screenshots/admin1440.png)
- [admin390.png](screenshots/admin390.png)
- [answers.png](screenshots/answers.png)
- [booking.png](screenshots/booking.png)
- [comparison.png](screenshots/comparison.png)
- [customer1440.png](screenshots/customer1440.png)
- [customer390.png](screenshots/customer390.png)
- [dashboard.png](screenshots/dashboard.png)
- [driver-declared-work-desktop.jpg](screenshots/driver-declared-work-desktop.jpg)
- [driver-declared-work-tablet.jpg](screenshots/driver-declared-work-tablet.jpg)
- [driver-declared-work.jpg](screenshots/driver-declared-work.jpg)
- [driver.jpg](screenshots/driver.jpg)
- [driver1440.png](screenshots/driver1440.png)
- [driver390.png](screenshots/driver390.png)
- [editor.png](screenshots/editor.png)
- [fleet.jpg](screenshots/fleet.jpg)
- [history.jpg](screenshots/history.jpg)
- [home-desktop.jpg](screenshots/home-desktop.jpg)
- [home-mobile.jpg](screenshots/home-mobile.jpg)
- [home-tablet.jpg](screenshots/home-tablet.jpg)
- [login.jpg](screenshots/login.jpg)
- [offers.jpg](screenshots/offers.jpg)
- [partner-settlements-mobile.jpg](screenshots/partner-settlements-mobile.jpg)
- [partner-settlements-tablet.jpg](screenshots/partner-settlements-tablet.jpg)
- [partner-settlements.jpg](screenshots/partner-settlements.jpg)
- [partner.jpg](screenshots/partner.jpg)
- [partner1440.png](screenshots/partner1440.png)
- [partner390.png](screenshots/partner390.png)
- [places.png](screenshots/places.png)
- [planner.png](screenshots/planner.png)
- [records.png](screenshots/records.png)
- [review.jpg](screenshots/review.jpg)
- [settings.png](screenshots/settings.png)
- [shifts.jpg](screenshots/shifts.jpg)
- [support-dialog.jpg](screenshots/support-dialog.jpg)
- [support-ticket.png](screenshots/support-ticket.png)
- [tablet.png](screenshots/tablet.png)
- [tour.png](screenshots/tour.png)
- [trip.jpg](screenshots/trip.jpg)
- [vehicle.png](screenshots/vehicle.png)
