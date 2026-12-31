# TRIPZOVA Tranche 1 — Baseline Verification (VM copy)

Date: 2026-12-30 (IST). Location: `~/workspace/projects/TRIPZOVA-LOCAL` (VM copy only).
Scope: baseline only — no code fixes, no deploy/push/production/secrets/live providers.
Toolchain: Node v24.22.1, npm 10.9.4.

## 1. Isolation / test bootstrap review

### `server/config/isolation.js`
- `live()`: true only when `NODE_ENV=production` AND `TRIPZOVA_DEPLOYMENT=production`
  AND (`VERCEL_ENV` unset or `production`) AND `RENDER_PULL_REQUEST != 'true'`.
- `verify()`: no-op if live; otherwise throws `Isolated environment required` unless ALL hold:
  - `NODE_ENV` ∈ {development, staging} and `TRIPZOVA_DEPLOYMENT` equals it;
  - `MONGO_URI` matches exactly `mongodb://127.0.0.1:<port>/tripzova_<mode>?replicaSet=tz_<mode>`;
  - every `CLIENT_URL` entry matches `http://(localhost|127.0.0.1):<port>`;
  - no non-empty env key matching `^(GOOGLE_|MSG91_|SMTP_|CLOUDINARY_|ROUTES_API)`.
- Note: `NODE_ENV=test` is NOT accepted by `verify()` — tests bypass it explicitly (below).

### `server/app.js` / `server/server.js` / `server/config/database.js` env handling
- `app.js`: `createApp()` calls `isolation.verify()` unless `NODE_ENV==='test'`.
  External message adapters (`email/sms/whatsapp`) are only installed from caller-supplied
  `adapters` when `NODE_ENV` is `production` or `test`; the dev entry point passes none,
  so `app.locals.providers = {}` outside production/test-with-adapters.
  `TRIPZOVA_INVENTORY` must be `v2`, `legacy`, or unset, else throws.
- `server.js`: throws in test/`NODE_TEST_CONTEXT`; calls `isolation.verify()` before
  `createApp()`, DB connect, index checks (`diffIndexes` — missing indexes abort startup;
  never creates production indexes implicitly), and listen.
- `database.js`: throws in test/`NODE_TEST_CONTEXT` (`Use disposable replica set harness`);
  otherwise `isolation.verify()` then `mongoose.connect(MONGO_URI)`.
  Public DNS resolvers (8.8.8.8/1.1.1.1) are set only outside test.
- No `dotenv` loading anywhere in server code (only comments in `scripts/migrateDatabase.js`
  and `createAdmin.js` stating they never load it). No `.env` file exists in the copy;
  only `server/.env.example`. Environment must be supplied by the process/host.

### Tests (`server/test/`)
`npm test` = `node --test test/*.test.js` → 4 files. Helpers `control.cjs`, `customer5c.cjs`,
`phase5b.cjs`, `phase5c.cjs` are invoked from `booking.test.js`; `customer.browser.cjs` is
only run by `test:customer` (see §5).

- `booking.test.js`: deletes `GOOGLE_/MSG91_/SMTP_/CLOUDINARY_` env; creates
  `MongoMemoryReplSet` on 127.0.0.1, asserts URI matches
  `mongodb://127.0.0.1:<port>/tripzova_fixture?replicaSet=...`, sets `NODE_ENV=test`,
  `CLIENT_URL=http://localhost:5173`, fixture `JWT_SECRET` via `secret()`, fixture policy
  JSON (no `googlePairs`, so no Google Routes call). App listens on `127.0.0.1:0`;
  all fetches are loopback. Cloudinary appears only as a fixture URL string in a DB record.
  Routes-adapter test injects a mock `send` function — no network.
- `foundation.test.js`: same pattern (deletes `TRIPZOVA_/MONGO_URI/GOOGLE_/MSG91_/SMTP_/CLOUDINARY_`,
  in-memory replica set, loopback listen/fetch). MSG91 tests mock `global.fetch`
  (non-loopback URLs return fixture JSON); recovery-mail test mocks
  `nodemailer.createTransport` with a stream transport (`SMTP_HOST=fixture.invalid`,
  never contacted); OAuth test mocks `passport.authenticate`. Fixture credentials only
  (`@example.invalid`).
- `isolation.test.js`: pure `verify()` unit checks with fixture env objects, plus spawns
  `node vite.config.js` in `client/` with `VERCEL_ENV=preview` expecting the
  "Preview blocked" throw. No DB, no network.
- `unit.test.js`: pure functions (`config`, `authorize`, payments fail-closed, offline
  migration planner) with `example.invalid` fixture env. No DB, no network.

Conclusion: the test suite cannot touch production or live providers as written —
in-memory/fixture DB on loopback, provider env stripped or mocked, no production
URLs/credentials present. The only external network during a test run is
`mongodb-memory-server-core` downloading the mongod binary (observed: MongoDB 8.3.16,
87.4 MB) on first run, plus npm registry during install.

### `client/vite.config.js` / `client/vercel.json`
- `vite.config.js`: throws at load if `VERCEL_ENV` is set and not `production`
  ("Preview blocked: production API rewrite"). `build.copyPublicDir=false`; a build
  plugin copies only `public/travel` into dist — `public/legacy/**` is excluded.
  Dev server port 5173, `/api` proxied to `http://localhost:5000`.
- `vercel.json`: rewrites `/api/:path*` → `https://api.tripzova.in/api/:path*`
  (production API — hence the preview block), everything else → `/index.html`.
  Not exercised by local build/tests.

## 2. Install (`npm ci`, lockfiles preserved)

- First attempt with `env -i` failed: stripping the VM proxy env vars caused
  `ERR_SSL_WRONG_VERSION_NUMBER` on registry fetches and npm's
  "Exit handler never called!" (exit 1). No provider/production env vars exist in
  this VM shell, so installs were re-run with the normal shell env.
- `npm ci --prefix server`: exit 0, "added 191 packages in 8s", no errors/warnings
  (funding notice only).
- `npm ci --prefix client`: exit 0, "added 96 packages in 13s", no errors/warnings
  (funding notice only).
- Lockfiles unchanged (sha256 identical before/after):
  - `server/package-lock.json` ce2f88e3a81a25344234cd676712d15cca3124551a80c92e360da2980a242205
  - `client/package-lock.json` 857dab22eba2e591ca0baddad985334cbc1570ac1296b795049c432319c4df21
  - `server/package.json` / `client/package.json` also unchanged.
- Only additions to the VM copy: `server/node_modules`, `client/node_modules`,
  `client/dist` (build), and this report. Not a git repository.

## 3. Server tests — `NODE_ENV=test npm --prefix server test`

Run 1 (default TMPDIR): exit 1 — **20 tests, 7 pass, 13 fail, 0 skipped**.
All 13 failures are the same infrastructure error, not code assertions:
`MongoServerError: available disk space of ~112 MB is less than required minimum
of 524288000` (code 14031, OutOfDiskSpace) during index creation. Cause: `/tmp`
is a 512 MB tmpfs in this VM and `mongodb-memory-server` puts its data files there;
the two parallel replica sets (booking + foundation) plus the 87.4 MB binary
download exhaust it. Failing: `V2 inventory and lifecycle` (booking) and all 12
foundation tests. Passing: booking pricing + Routes adapter, both isolation
tests, all 3 unit tests.

Run 2 (same command, `TMPDIR` pointed at the 149 GB workspace disk):
exit 0 — **41 tests, 41 pass, 0 fail, 0 cancelled, 0 skipped, 0 todo**,
duration ~38.3 s. (Count rises from 20 to 41 because booking/foundation subtests
now execute instead of collapsing on the disk error.) Longest: `V2 inventory and
lifecycle` ~36.5 s; foundation configuration test ~14.3 s (includes replica-set
startup/index init).

Baseline verdict: server suite is green when mongod has ≥500 MB free temp space.
Future runs in this VM must set `TMPDIR` off the tmpfs.

## 4. Client build — `npm --prefix client run build`

Exit 0, no warnings or errors. Vite 7.3.8, 2351 modules transformed, built in 4.30 s.
`client/dist`: 26 files, 1.1 MB total:
- `index.html` 3.59 kB (gzip 1.40 kB)
- `assets/index-*.js` 366.03 kB (gzip 120.53 kB) — largest chunk; route chunks
  0.34–18.35 kB (Admin, Explore, Trips, Search, Operations, Auth, Journey, Info, users)
- `assets/*.css` 0.94–15.80 kB; 6 Manrope woff2 subsets 5.87–23.59 kB
- `travel/0.jpg` … `travel/4.jpg` copied from `public/travel`
- **No `legacy/` assets in dist** (as designed by `copyPublicDir:false` +
  travel-only copy plugin).

## 5. Browser test (`test:customer`) — skipped

`server/test/customer.browser.cjs` is local-only by design (in-memory replica set,
loopback server serving `client/dist`, `page.route` aborts any non-loopback
request, provider env stripped), but it launches Playwright `chromium` with
`channel:'msedge'`. No Microsoft Edge/Chromium is installed in this Linux VM
(nothing in PATH, no `~/.cache/ms-playwright`), so it is not feasible here
without installing a browser. Skipped; not counted in §3.

## 6. Syntax check

`node --check` on every `.js`/`.cjs`/`.mjs` under `server/` and `client/`
(excluding `node_modules` and `dist`): **112 files, 0 failures**.
58 `.jsx` files under `client/src` cannot be `node --check`ed; they are covered
by the successful Vite build (§4), which transforms all of them.

## Summary

| Check | Result |
|---|---|
| Isolation review | Tests are loopback/in-memory/mocked; cannot reach production |
| `npm ci` server / client | exit 0 / exit 0; 191 / 96 packages; lockfiles unchanged |
| Server tests (default TMPDIR) | 7 pass / 13 fail — all OutOfDiskSpace on 512 MB tmpfs |
| Server tests (TMPDIR on disk) | **41 pass / 0 fail / 0 skipped**, exit 0 |
| Client build | exit 0, no warnings; dist 26 files / 1.1 MB; no legacy assets |
| Browser test | Skipped — needs msedge, absent on this Linux VM |
| Syntax (`node --check`) | 112 JS files, 0 errors; 58 JSX covered by build |
