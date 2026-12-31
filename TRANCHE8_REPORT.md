# Tranche 8 — Inter bundling + readiness (30 Dec 2026)

Owner approved bundling Inter. No deploy/push/production/live providers/
secrets. Owner policy remains configurable, not live; payments, tours,
coupons, rewards, scanner and photos stay fail-closed. Mandatory document
types still not supplied — approvals remain blocked.

## Font bundling

- Added `@fontsource-variable/inter@^6.0.1` to `client/package.json`
  (+ lockfile); removed `@fontsource-variable/manrope`.
- `client/src/main.jsx` imports Inter globally for every surface;
  the Manrope import was removed from `customer/Customer.jsx`.
- Font stacks now `'Inter Variable', Inter, system-ui, sans-serif`
  (`tripzova-global.css`, `customer.css`); no Manrope references remain
  in live source.
- Build output verified: 8 self-hosted `inter-*-wght-normal.woff2`
  assets in `dist/assets`, `Inter Variable` @font-face in the main CSS,
  no Manrope assets and no external font stylesheet request. CSP still
  *permits* Google Fonts/jsDelivr for the quarantined legacy rollback
  path; tightening it is a cutover decision.
- Boot loader parity polish in `client/index.html`: verified ink
  `#102e31`, accent `#00796e`, paper `#f6f8f8`, logo radius 11,
  Inter Variable stack, theme-color `#f6f8f8`.

**Owner PC step (required once):** in
`D:\TRIPZOVA-MERN-ENHANCED-READY\TRIPZOVA-MERN-ENHANCED\client` run

```
npm install
```

This installs Inter and removes Manrope from `node_modules` per the
updated `package.json`/`package-lock.json`. Muse did not run shell on
the PC.

## Readiness work

- Legacy quarantine re-verified and asserted in tests: live entry points
  import nothing from `client/src/pages/**`, layouts, or
  `useLegacyPage`; 82 legacy files (~1.2 MB) remain excluded from the
  bundle. Archive only after owner alias-retirement approval + green
  Edge suite. Nothing deleted. See `docs/LEGACY_ALIAS_INVENTORY.md`
  (Tranche 8 section).
- Staging synthetic rehearsal (VM, dry-run only):
  `staging-plan.js --json` exit 0, `dryRun:true`,
  `connectsToDatabase:false`, `connectsToNetwork:false`;
  `staging-seed.js` dry-run exit 0 listing 8 synthetic `.invalid`
  documents, no connection made.
- Index checklist validated: 56 collections including all Tranche 4
  collections, `bookingReturns`, `photoStages`, and the
  `declaredWork.idempotencyKey` unique-sparse index. Indexes must still
  be created before any deployment.
- Edge browser suite: **skipped** — PC idle not confirmed (owner
  recently active). Skip is not a pass; suite remains ready in
  `server/test/ops.browser.cjs` for a green run on the owner PC.

## Tests

- Before: 118/118 server, client build clean.
- After: **121/121 server tests** (3 new in `server/test/tranche8.test.js`:
  Inter bundled/Manrope removed, legacy quarantine, staging/index
  readiness), 0 fail/skip. Client build clean with
  `TRIPZOVA_DEPLOY_TARGET=local`. `node --check` clean on changed `.js`.

## Write-back

Non-JS files written directly to the PC after modified-time conflict
check: `client/package.json`, `client/package-lock.json`,
`client/index.html`, `client/src/main.jsx`,
`client/src/customer/Customer.jsx`,
`client/src/styles/tripzova-global.css`,
`client/src/customer/customer.css`, `docs/LEGACY_ALIAS_INVENTORY.md`,
this report.

Changed `.js` packaged for owner extraction (PC safeguard blocks script
writes): `TRIPZOVA-LOCAL-TRANCHE8-JS.zip` containing
`server/test/tranche8.test.js`. Extract into the PC project root,
overwriting, then run `npm install` in `client` as above.

## Remaining blockers

Mandatory document types; CA/GST sign-off; Gujarat aggregator
licensing; staging hostnames/secrets + deployment identity; ClamAV/
private storage; safety staffing/dispatch verification; Razorpay
merchant approval; Edge suites green on PC; index creation before any
deployment.

## Proposed next tranche

Edge browser suites on PC, staging provisioning + synthetic rehearsal,
document-types configuration once owner/legal supplies the list, legacy
archive after alias decision, then provider phases (ClamAV, photos,
Razorpay sandbox) only as each is approved.
