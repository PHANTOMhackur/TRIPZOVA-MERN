# TRIPZOVA 2.0 ? Phase 1 development progress

29 December 2026 ? tripzova-v2-rebuild ? base 7c58b1d ? local working tree only

## Scope and safety

Read the audit, architecture, screen register, database design, API specification and implementation plan. Existing planning files and archive were already untracked; not part of this implementation. No credentials displayed, environment or deployment files edited, production connection, live service startup, migration against a database, push or deployment. The test process creates and stops its own single-node MongoDB replica set on 127.0.0.1 with a dedicated fixture database. No local MongoDB daemon or Atlas access is needed. The first run can download a MongoDB binary.

## Delivered

- Separate Express factory and startup; /api/v2/live, /api/v2/ready, /api/v2/auth, /api/v2/me, scoped branch and command reads. Readiness checks index initialization and writable replica-set or mongos topology. Startup no longer runs reservation reconciliation. Production disables automatic collection/index creation and requires provisioned indexes. Legacy health remains liveness only.
- UUID request correlation, allowlisted structured HTTP logs, safe error responses, body limits, strict auth fields, nested operator and markup rejection, origin checks on writes, API security headers, role/approval checks and branch/resource authorization. Removed raw controller diagnostics. Rate limits are per process; use shared enforcement before horizontal scaling.
- Opaque HttpOnly SameSite=Lax access and refresh cookies, Secure for HTTPS/production, stored as digests. Access lifetime 15 minutes; refresh rotates atomically within a seven-day absolute expiry. Logout revokes sessions; reset and admin status changes invalidate previous credentials by account version. Legacy JWTs no longer authenticate. Browser storage retains a non-credential marker and display profile for existing page guards, not bearer secrets. Reauthentication required at cutover.
- Google subject and verified email from Passport only. Single-use state, browser nonce and callback proof via POST, no session or profile in redirects. Existing email without matching subject is refused; manual account linking not implemented. Google signup uses a short-lived HttpOnly continuation. MSG91 verifies submitted phone server-side; unique spent-proof digest retained 24 hours. Password reset uses a separately emailed code, hashed and consumed atomically within 15 minutes. No debug reset URL or code returned. Legacy forms adjusted for these contracts.
- Additive fields and indexes on User, Vehicle and Booking. New session, identity challenge, branch, membership, driver, shift, vehicle grant, quote, hold, schedule head, commitment, assignment, event, audit, command, receipt and outbox models. No renaming, backfill or ID changes. Transaction helper fences resource writes in deterministic order, checks half-open occupancy/expiry and rejects missing heads. Version checks, actor-scoped idempotency, audit and outbox writes share a transaction.
- Migration command replaced with an offline JSON dry-run planner. From repository root: npm run migrate --prefix server -- fixture.json (path relative to server). Input object: users, vehicles and bookings arrays. Returns counts only, no apply mode. Use synthetic or approved sanitized fixtures. Never feed secrets to this command.
- Payment interface hard-disabled independent of credentials; payment, refund and payout paths return 503. No Razorpay SDK calls, settlement or simulated success.

## Verification actually performed

|Check from repository root|Observed result|
|---|---|
|npm test --prefix server|Final run: 15 passed, 0 failed, 0 skipped (12 integration/combined, 3 unit). Node 24.17.0, disposable MongoDB 8.3.16.|
|npm run build --prefix client|Exit 0, 143 modules; Vite warning: main JS 605.67 kB minified, above 500 kB.|
|npm audit --prefix server|Initially 10 (3 critical, 3 high, 4 moderate); compatible fixes plus targeted Nodemailer 11.4.1 upgrade. Final registry recheck: 0 reported.|
|npm audit --prefix client|Initially 7 (1 critical, 4 high, 2 moderate); lockfile fixes. Final registry recheck: 0 reported. Transient registry DNS failures were retried, not counted as passes.|
|Syntax and whitespace|44 changed server/legacy JS files parsed in a syntax pass; final git diff --check exit 0.|

Tests cover origin denial, malformed and extra fields, Google callback/continuation and replay, phone proof mismatch/replay, local and partner signup, role/branch isolation, refresh and revocation, concurrent password reset, clean email URL, readiness/index declarations, disabled payment operations, migration counts, competing/adjacent/expired reservations, rollback, missing resource heads, deduplication and stale versions. The callback-proof change initially exposed an outdated Google test fixture; corrected the fixture and tested callback form submission explicitly. Google and MSG91 were mocked, email rendered via Nodemailer stream transport; no real messages sent.

## Not production-ready

1. Review actual installed indexes, null subjects, duplicates, active bookings and registration conflicts on an isolated restored copy. Provision reviewed indexes including the named partial Google index, create schedule heads and rehearse rollback before deployment. The offline planner does not perform these operations. Do not run application startup against the existing production database for tests.
2. Transaction utilities are foundations, not a cutover. Legacy booking creation still uses client distance and calendar-day locks. Do not mix these with V2 inventory. Authoritative routing, pricing, persistent hold lifecycle, neighbour feasibility, assignment transitions, financial ledger and outbox delivery workers remain later work.
3. Verify Google browser redirects across actual same-site proxy/callback hosts, CLIENT_URL allowlist, secure cookies, OTP proof validity window, SMTP delivery after the major upgrade and logout under network failure in staging. Browser writes require an approved Origin. No live provider, browser end-to-end, multi-node failover or load testing performed.
4. Legacy DOM rendering outside the auth changes still requires sink-by-sink review and client-host CSP. Staff MFA, distributed throttling, full permission matrix, deployment verification and the full pilot acceptance register remain outstanding. Zero audit findings is not a security certification.

## File inventory

### Created

- [server/app.js](server/app.js)
- [server/test/foundation.test.js](server/test/foundation.test.js)
- [server/test/unit.test.js](server/test/unit.test.js)
- [server/v2/core.js](server/v2/core.js)
- [server/v2/models.js](server/v2/models.js)
- [server/v2/payments.js](server/v2/payments.js)
- [server/v2/router.js](server/v2/router.js)
- [server/v2/session.js](server/v2/session.js)
- [server/v2/transactions.js](server/v2/transactions.js)
- [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md)

### Modified

- [client/package-lock.json](client/package-lock.json)
- [client/public/legacy/admin/js/admin.js](client/public/legacy/admin/js/admin.js)
- [client/public/legacy/customer-dashboard.js](client/public/legacy/customer-dashboard.js)
- [client/public/legacy/forgot-password.js](client/public/legacy/forgot-password.js)
- [client/public/legacy/google-account-type.js](client/public/legacy/google-account-type.js)
- [client/public/legacy/login.js](client/public/legacy/login.js)
- [client/public/legacy/partner/js/partner.js](client/public/legacy/partner/js/partner.js)
- [client/public/legacy/register.js](client/public/legacy/register.js)
- [client/public/legacy/reset-password.js](client/public/legacy/reset-password.js)
- [client/public/legacy/user/js/main.js](client/public/legacy/user/js/main.js)
- [client/src/context/AuthContext.jsx](client/src/context/AuthContext.jsx)
- [client/src/main.jsx](client/src/main.jsx)
- [client/src/pages/public/GoogleAccountTypePage.jsx](client/src/pages/public/GoogleAccountTypePage.jsx)
- [client/src/pages/public/GoogleSuccessPage.jsx](client/src/pages/public/GoogleSuccessPage.jsx)
- [client/src/pages/public/LoginPage.jsx](client/src/pages/public/LoginPage.jsx)
- [client/src/pages/public/RegisterPage.jsx](client/src/pages/public/RegisterPage.jsx)
- [client/src/pages/public/ResetPasswordPage.jsx](client/src/pages/public/ResetPasswordPage.jsx)
- [client/src/services/api.js](client/src/services/api.js)
- [server/config/database.js](server/config/database.js)
- [server/config/passport.js](server/config/passport.js)
- [server/controllers/adminController.js](server/controllers/adminController.js)
- [server/controllers/authController.js](server/controllers/authController.js)
- [server/controllers/bookingController.js](server/controllers/bookingController.js)
- [server/controllers/contactController.js](server/controllers/contactController.js)
- [server/controllers/otpController.js](server/controllers/otpController.js)
- [server/controllers/partnerController.js](server/controllers/partnerController.js)
- [server/controllers/partnerDashboardController.js](server/controllers/partnerDashboardController.js)
- [server/controllers/passwordController.js](server/controllers/passwordController.js)
- [server/controllers/uploadController.js](server/controllers/uploadController.js)
- [server/controllers/userController.js](server/controllers/userController.js)
- [server/controllers/vehicleSearchController.js](server/controllers/vehicleSearchController.js)
- [server/middleware/adminMiddleware.js](server/middleware/adminMiddleware.js)
- [server/middleware/authMiddleware.js](server/middleware/authMiddleware.js)
- [server/models/Booking.js](server/models/Booking.js)
- [server/models/User.js](server/models/User.js)
- [server/models/Vehicle.js](server/models/Vehicle.js)
- [server/package-lock.json](server/package-lock.json)
- [server/package.json](server/package.json)
- [server/routes/authRoutes.js](server/routes/authRoutes.js)
- [server/routes/bookingRoutes.js](server/routes/bookingRoutes.js)
- [server/routes/partnerRoutes.js](server/routes/partnerRoutes.js)
- [server/routes/userRoutes.js](server/routes/userRoutes.js)
- [server/scripts/migrateDatabase.js](server/scripts/migrateDatabase.js)
- [server/server.js](server/server.js)
- [server/services/availabilityService.js](server/services/availabilityService.js)
- [server/services/emailService.js](server/services/emailService.js)
