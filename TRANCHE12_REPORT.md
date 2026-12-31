# TRIPZOVA Tranche 12 — College demo readiness

Owner context: college project, Razorpay demo now, real link later.
No deploy/push/production/live payments/secrets touched.

## One-command local demo

- `npm run demo:seed` (root or server) applies
  `server/scripts/demo-seed.js` to the local demo DB only
  (`mongodb://127.0.0.1:27017/tripzova_demo?replicaSet=tz_demo` default).
  `--dry-run` prints documents and connects to nothing. The guard refuses
  production flags, known live targets, `mongodb+srv`, non-local hosts,
  non-demo database names, provider env vars, and live payment config —
  before connecting, never echoing env values. It never loads `.env`.
- Seeds 69 idempotent documents: demo customer/partner/driver/admin
  (`@example.invalid`, password `TripzovaDemo@2026`, bcrypt-hashed;
  LOCAL DEMO ONLY), Surat branch, Demo Sedan/SUV with fares/routes/policy,
  demo-labelled approved reviews/evidence (`demo-document`), launch invite,
  commission agreement, staff scopes + single-use MFA recovery code
  (`demo-recovery-code-tranche12`, restored by re-seeding), driver shifts,
  and sample booking `DEMO-0001` (Surat Station → Vesu, assigned).
- Isolation gate now also permits the strict local demo shape
  (`tripzova_demo?replicaSet=tz_demo` in development only).
- README gained a "College demo" section: replica-set prerequisite,
  seed command, demo logins, server/client start, env vars printed by seed.

## College deliverables

- `docs/COLLEGE_PROJECT_REPORT.md` (677 lines): abstract, problem,
  objectives, modules, architecture, DB, APIs, security, owner policy,
  Razorpay demo/test with live hard-refused, Figma tokens, testing,
  screenshots list, limitations/future scope (Razorpay live, licensing, GST).
  Student/guide/college are fill-in placeholders.
- `docs/VIVA_QA.md` (300 lines, 36 Q&A).
- `docs/PRESENTATION_OUTLINE.md` (200 lines, 14 slides + ~5-min demo script).
- Honest coverage retained: 176 requirements, Tranche 9 recount quoted
  (10 tested / 131 partial / 5 missing / 10 unverified / 14 external /
  6 policy); no invented promotion.

## Verification

- Server tests: 133 → **138/138 pass** (5 new tranche12 tests: seed guards,
  isolation demo shape, dry-run redaction, document shapes, in-memory
  seed → login all roles → booking + demo payment smoke).
- Client build clean with `TRIPZOVA_DEPLOY_TARGET=local`; `node --check`
  clean on changed JS. Edge suites remain green from Tranche 10 (7/7 + 1/1).

## Write-back

Non-JS files written directly to PC (conflict-checked): README.md,
package.json, server/package.json, three college docs, this report.
Changed `.js` packaged in `TRIPZOVA-LOCAL-TRANCHE12-JS.zip`
(`server/scripts/demo-seed.js`, `server/config/isolation.js`,
`server/test/tranche12.test.js`) for owner extraction into the PC project
root, overwriting. PC tree is mixed until extracted.
