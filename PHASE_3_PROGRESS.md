# Phase 3 - customer website

Local implementation on tripzova-v2-rebuild. Not released. No production inventory, database, provider messages, migrations, payments or hosting changes.

## Design evidence

[TRIPZOVA Figma](https://www.figma.com/design/ttegaKp8oZPMrpQpeynhDn): inspected visible layers and canvas via browser, including Studio home at 1440, 820 and 390, desktop results, checkout, login and trips. Service, location, flight, places, account creation/recovery, OTP and management frames were only partially visible. The design connector hit its usage limit; interactive prototype required sign-in. Full component variants, precise tokens, original image exports, remaining layouts and end-to-end prototype links were not verified. This is a visual interpretation, not a pixel match. Local Manrope, Lucide icons, recreated mark and generated travel illustrations are substitutes. Legal, support, exceptional states and unverified responsive variants are provisional.

## Implementation and file inventory

- client/src/App.jsx, client/src/customer/Customer.jsx: lazy customer routes, header, compact navigation, footer, offline alert, customer guard, HTML redirects, support dialog with nested data/back/reset and empty state. Partner and admin routes retained.
- client/src/customer/ui.jsx and customer.css: scoped tokens, responsive grid, cards, forms, skeleton, alert, native modal, workspace, summary, payment selection/status and itemised fares. client/public/travel/0.jpg through 4.jpg: compressed local imagery. client/package.json and package-lock.json: font, icon library and Playwright Core.
- client/src/customer/Search.jsx: home, scheduled, outstation, airport and rental planners, canonical selectors, local dates converted to ISO, one-way/return/rental, passengers/bags, category/model/exact selection, paged offer comparison, review, countdown, hold and booking. Airport is a planner shortcut, not a flight-data integration. Popular destinations are editorial links, not inventory. Missing V2 inventory fails closed.
- client/src/customer/Auth.jsx, client/src/context/AuthContext.jsx, client/src/main.jsx, client/src/customer/api.js: email and mobile login, registration, Google handoff, OTP widget, recovery/reset, cookie session bootstrap, shared refresh and sign-out. No credential in URLs. Session storage retains journey, checkout and actor/payload-specific command keys for retries. In-flight commands coalesce; ambiguous results use command lookup, including reopening held checkout. Booking mutations use expectedVersion; conflicts require review.
- client/src/customer/Trips.jsx: paged trip history with per-page state filters, notifications, profile and password recovery, polling, timeline, confirmation/rejection, conditional driver contact and PIN, rescheduling/flight delay, proposal review/decline, cancellation preview, cash acknowledgement and refund obligations. No simulated settlement.
- client/src/customer/Info.jsx: about, how it works, partners, FAQ/help, contact/complaints enquiry, provisional terms/privacy/cancellation, tours unavailable, service unavailable and not found. Contact uses existing POST /api/contact; Google initiation uses /api/auth/google. No legacy customer inventory calls.
- server/v2/router.js, engine.js, pricing.js and API_SPECIFICATION.md: capabilities, catalog, offer metadata, quote terms, vehicle and refund/proposal projections. Uses existing V2 offers, quotes, holds, bookings, commands, auth, me and notifications. No schema migration.
- server/package.json and server/test/customer.browser.cjs: isolated Edge harness. docs/phase-3/ contains the eight screenshots below. This report covers Phase 3 only; earlier uncommitted changes remain.

## Verification

Run npm run build in client, then npm test and npm run test:customer in server. Requires installed dependencies, Edge and MongoDB test binary. Browser uses built assets, loopback Express, a fresh MongoMemoryReplSet and synthetic accounts, routes, prices and vehicles. External browser traffic blocked. No deployment entrypoint.

- Production Vite build passed. Backend regression suite: 18 passed, 0 failed.
- Edge: 3 passed (journey plus offline/reconnect and keyboard dialog component subtests). Login/logout, protected redirect, excessive luggage, quote expiry via browser clock, second customer's conflicting hold, cash selection, disabled online payment, lost POST response after commit, single booking verified in DB, change approval, fee review, cancellation and history. Also mobile route smoke checks for registration, recovery, reset, information/legal/help pages and ride modes. No uncaught page errors on final run.
- Document-width assertions passed at home 390x844, 820x1180 and 1440x960, plus the sampled pages below. Full-page captures include fixed controls at their viewport position. Not a full device, accessibility or browser matrix.

[Mobile home](docs/phase-3/home-mobile.jpg) | [Tablet home](docs/phase-3/home-tablet.jpg) | [Desktop home](docs/phase-3/home-desktop.jpg)

[Desktop login](docs/phase-3/login.jpg) | [Desktop offers](docs/phase-3/offers.jpg) | [Mobile review](docs/phase-3/review.jpg) | [Tablet trip](docs/phase-3/trip.jpg) | [Mobile history](docs/phase-3/history.jpg)

## Release blockers and gaps

- Obtain design/asset approval, approved legal notices, service areas, pricing and cancellation policy. Keep V2 production inventory disabled pending controlled cutover, index and scheduling verification. Catalog capped at 500; add search/pagination before larger fleets.
- Profile editing/deletion, tracked complaints, SOS, managed chatbot publication, flight feeds, live tracking and refund settlement are unavailable. Support stores enquiries only. No online payment, refund or payout execution.
- Browser tests did not send OTP, OAuth, recovery or contact messages, or exercise driver release, partner rejection, replacement and cash acknowledgement end-to-end. Validate provider credentials and allowed origins in staging, secure cookies, CSRF, CSP, cross-tab refresh and shared-device storage clearing. Legacy panel compatibility still uses a non-secret cookie marker and user metadata in local storage. Session-storage recovery is tab-scoped; check history before repeating an uncertain submission from another device.
- Review screen-reader behavior, real phones, Safari/Firefox and panel regressions before release. Responsive checks do not establish full WCAG compliance.
