# Deployment isolation (Tranche 1: A1 / A3 / D2 / A4 / B1)

Status: implemented in the working copy only. **Nothing here is deployed.**
Do not deploy, push, or touch production without explicit owner approval
and a coordinated cutover (audit item A2).

## A1 — Frontend config split + fail-closed build

- `client/vercel.json` (default, committed): SPA rewrite + security
  headers only. It contains **no `/api` rewrite** and no production
  hostname, so a preview/manual/other-host deploy of this config cannot
  reach the production API. `/api/*` falls through to the SPA, which
  fails visibly instead of silently calling production.
- `client/vercel.production.json`: the production `/api/:path*` →
  `https://api.tripzova.in/api/:path*` rewrite, the same SPA rewrite, and
  identical security headers. Vercel only reads `vercel.json`, so at
  coordinated cutover this file's contents must be swapped into
  `vercel.json` for the production deployment (and the default restored
  afterwards in the repo). Until that cutover, the live deployment keeps
  its existing config — do not change it as part of this tranche.
- `client/vite.config.js` fails closed at build time. A build requires an
  explicit deployment target:
  - `VERCEL_ENV=production` (Vercel production build), or
  - `TRIPZOVA_DEPLOY_TARGET=production|staging|local`.
  Non-production Vercel (`VERCEL_ENV=preview` etc.) still throws
  "Preview blocked", even with a local target set. A target that
  contradicts `VERCEL_ENV=production` also throws. The dev server is
  unaffected (it proxies `/api` to `http://localhost:5000`).
  - Local verification build: `TRIPZOVA_DEPLOY_TARGET=local npm --prefix client run build`

## A3 — Server environment identity

- `server/config/isolation.js#live()` now additionally requires a
  non-empty `TRIPZOVA_DEPLOYMENT_IDENTITY`. **Cutover requirement:**
  production must set this variable (a deployment label provisioned by
  the owner/host) or the server will refuse to boot. This is deliberate:
  production-shaped flags without an identity are treated as a
  mislabelled environment, not as live.
- `verify()` refuses known live targets in any non-live environment:
  `tripzova.in` / `api.tripzova.in` in `MONGO_URI`, `CLIENT_URL`,
  `TRIPZOVA_API_URL`, `API_URL`, or `SMTP_HOST`; any `mongodb+srv://`
  URI; and production database names (bare `tripzova`,
  `tripzova_prod`/`_production`/`_live`). Supported local shapes are
  unchanged: development/staging, localhost replica set
  `tripzova_<mode>`, localhost client origins, no provider env vars.
- `identitySummary()` exports mode/deployment labels only (never URIs,
  credentials, or the identity value) for boot logging.

## D2 — Security headers + legacy quarantine (pending step)

- Both Vercel configs send: CSP (the `client/index.html` meta policy
  promoted to a header, plus `frame-ancestors 'none'`), `nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
  `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`
  (geolocation is used by the journey page), and HSTS
  (`max-age=63072000; includeSubDomains`, no preload). The meta CSP stays
  as defence-in-depth for non-Vercel serving; parity is test-asserted.
  Verify MSG91/Google embeds under the header CSP on staging before
  production cutover.
- Legacy tree (`client/public/legacy/**`, dead `client/src/pages/**`,
  `useLegacyPage`) was **not moved or deleted in this tranche**
  (write-back safety). It already cannot reach `dist`
  (`copyPublicDir:false`, only `public/travel` copied; test-asserted).
  Quarantine step for a later tranche, after confirming the
  alias/redirect inventory with the owner: move (don't delete) the
  legacy tree to `archive/legacy/` outside `client/`, record which old
  URLs must keep working, and keep it in git history for rollback (A2).

## A4 — Provider boundary

- `server/services/providers.js` is the single gate for outbound
  providers: contact mail, password-reset mail, MSG91 OTP, photo upload.
  Disabled providers return `{status:'disabled', provider, reason}` and
  the send callback is never invoked (spy-tested: dev/staging ⇒ zero
  outbound). Rules preserve prior behaviour: contact mail needs
  live + `TRIPZOVA_ALLOW_MAIL=yes` (no test exemption); reset mail allows
  test or live + allow; OTP needs test/live + `MSG91_AUTHKEY`
  (`TRIPZOVA_ALLOW_OTP`, if set, must be `yes` — a kill switch, not a new
  requirement, so live OTP is not silently broken); upload needs an
  approved photo provider injected by the app plus test/live (still never
  injected by `server.js`, so uploads remain 503). No provider was
  enabled or activated by this tranche.
- `emailService.js` re-checks the gate itself, so it is no longer safe
  only via its callers.
- Contact form: honeypot field `website` (filled ⇒ pretend success,
  store/mail nothing) and a `delivery` state
  (`sent`/`failed`/`disabled`) in the 201 response plus a content-free
  `contact.delivery` log line. Persisting the delivery state on the
  `ContactMessage` document still needs a schema field — the model was
  outside this tranche's file scope.

## B1 — Dead contact read handler

- The unrouted full-message read handler was deleted from
  `contactController.js`; the scoped, MFA-gated, redacted route remains
  the only contact read path. Note: `server/routes/contactRoutes.js`
  still destructures the deleted name (harmless `undefined`, never
  called) — remove that import in whichever tranche owns routes.
