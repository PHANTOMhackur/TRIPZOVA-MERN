# TRIPZOVA Tranche 15 — Preview admin login fix

## Symptom
Admin login on the preview showed "This service or record is unavailable."
(that UI message is the client's mapping of HTTP 404).

## Root cause (verified against the live preview)
Vercel standalone functions did not route multi-segment paths to
`client/api/v2/[...path].js` — only a single segment matched.
Authenticated fetch of the Tranche 14 preview confirmed:
- `GET /api/v2/capabilities`, `/api/v2/catalog`, `/api/v2/me`,
  `/api/v2/operations` → function responses (200/401)
- `GET /api/v2/control/me`, `/api/v2/control/overview`,
  `/api/v2/help/public`, `/api/v2/auth/login` → Vercel's own
  `404 NOT_FOUND` page (function never ran)

So every role login (`POST /api/v2/auth/login`) and the admin first
fetch (`GET /api/v2/control/me`) 404'd. Earlier verification only
checked single-segment paths, which masked it.

## Fix
- Handler moved to `client/api/_demo-handler.js` (helper, not a route);
  new entry `client/api/v2.js` re-exports it.
- Default `client/vercel.json` rewrites `/api/v2/:path*` →
  `/api/v2?__tz_path=:path*` (internal only; still no production API
  rewrite — `vercel.production.json` unchanged).
- Handler parses `__tz_path` first, then legacy `req.query.path`, then
  pathname; accepts JSON-string bodies; malformed cookies no longer throw.
- Production guard unchanged: demo API returns 503 in production.

## Admin steps (preview, Vercel sign-in first — protection stays ON)
1. Open the preview URL, sign into Vercel if asked.
2. Sign in with `demo-admin@example.invalid` / `TripzovaDemo@2026`.
3. Admin opens auto-elevated; "Verify for changes" code: `123456`.
Partner/driver/customer: same password with their demo emails.

## Tests
- New `server/test/tranche15.test.js`: rewrite config, every role
  login + first authenticated page simulated in the exact Vercel
  rewrite request shape, admin overview/verify/owner-ops, string body,
  production guard.
- Full suite and preview build: see final counts below.

## PC write-back
Non-JS written directly: `client/vercel.json`, this report.
Extract `TRIPZOVA-LOCAL-TRANCHE15-JS.zip` into the PC project root,
then **delete the old `client\api\v2` folder** on the PC (extraction
cannot delete `client\api\v2\[...path].js`; leaving it would resurrect
the broken catch-all locally).

## Result
- New preview: https://tripzova-2026-bqbr6pgsb-tripzova.vercel.app
  (deployment dpl_EsqpHEYP47Fzjv6cmMnMzeMkB2Ga, target null/preview, READY;
  production tripzova.in/DNS untouched, protection still ON).
- Verified on the new preview via authenticated fetch: home 200,
  /api/v2/capabilities 200, /api/v2/catalog 200, /api/v2/help/public 200,
  /api/v2/control/me 401 and /api/v2/control/overview?page=1 401
  (function reached, auth required — previously Vercel 404).
  POST login verified by tranche15 tests in the exact rewrite shape
  (fetch tool is GET-only).
- Tests: 149/149 server (146 + 3 new), preview build clean,
  no api.tripzova.in in dist.
