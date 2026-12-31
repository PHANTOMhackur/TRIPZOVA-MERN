**31 December 2026 update:** [Remediation, nested Edge tests and screenshots](LATEST_REMEDIATION_PROGRESS.md) supersede earlier exact-point-only and overview-only limitations. No live activation.

# TRIPZOVA — Muse Project Context (revised)

Created: 30 December 2026; revised same day after local-workspace access
Inspection type: Read-only
Application code modified: NO

## Access now verified

- Owner local workspace `D:\TRIPZOVA-MERN-ENHANCED-READY\TRIPZOVA-MERN-ENHANCED`
  was inspected read-only via the paired Windows PC (files.list/read/search/
  upload) and VS Code. Nothing was written to the PC; no code was run,
  installed, built or tested; no `.env`/secret values were read.
- VS Code: branch `tripzova-v2-rebuild*`, 148 pending changes
  ("Uncommitted: 148 Files, +9055, -4058"), HEAD commit message
  "Use direct API domain for vehicle image upload" (= GitHub 7c58b1d).
  FULL_PROJECT_INVENTORY.md records tracked 103 / untracked 89 / modified 50
  at its snapshot (242 included rows); the tree changed after that snapshot.
- GitHub branch is therefore far behind local: 153 files, no Phase docs,
  no server/v2, no server/test. Do not treat GitHub as current source.
- Figma (https://www.figma.com/design/ttegaKp8oZPMrpQpeynhDn): on the owner's
  PC Chrome it opens signed-in with editor UI (Design/Prototype tabs,
  Layers, Assets, Variables, Styles, Export). One page "TRIPZOVA 2.0";
  Studio + City Studio frames at 390/820/1440. Nothing was edited/commented/
  shared. Token/component-level extraction still needs a dedicated read-only
  pass (owner was actively using the PC, so input stopped). FIGMA_ACCESS:
  PARTIAL→near-verified; visual parity NOT claimed.

## Project objective

Marketplace connecting customers needing chauffeur-driven vehicles with local
travelling businesses, fleet owners and independent operators. Roles:
customer, partner/traveller business, driver, administrator.
Live: https://tripzova.in, API https://api.tripzova.in,
repo https://github.com/PHANTOMhackur/TRIPZOVA-MERN.

## Local structure (visible files, excl. node_modules/dist/.git/.env)

Working total ≈252: root 28, client 125 (root 5, src 68, public 52),
server 75 (root 5, config 4, controllers 12, middleware 6, models 6,
routes 9, services 2, scripts 1, utils 1, v2 20, test 9), docs 24 screenshots.
New UI: client/src/customer/*, Admin.jsx, Operations.jsx (partner+driver,
own auth/role gate), Controls.jsx, Help.jsx; legacy pages/public|admin|partner
and client/public/legacy remain (retirement candidates, still possibly served).
Vite build copies only public/travel; vite.config.js throws on Vercel
non-production builds ("Preview blocked: production API rewrite").

## Technology

React 19, Vite 7, React Router 7, Axios, Lucide, Manrope (client);
Express 5, Mongoose 9, bcryptjs, jsonwebtoken, Passport Google, Helmet,
express-rate-limit, Cloudinary, Multer, Nodemailer, otpauth, pngjs (server).
No Razorpay dependency. V2 auth: opaque HttpOnly SameSite=Lax cookie sessions
(server/v2/session.js), staff TOTP (otpauth), deny-by-default staff scopes.

## Implemented (local, fixture-tested; not production)

- V2 booking engine (server/v2/engine.js, inventory.js, pricing.js):
  immutable quotes, holds, schedule-head interval fencing, assignments,
  pickup PIN (HMAC digest, epoch rotation, customer recover-pin), cash
  report/acknowledge, commission/refund-due postings (integer paise).
  Enabled only with TRIPZOVA_INVENTORY=v2 + policy JSON; legacy routes then
  409 USE_V2_INVENTORY; legacy /api/admin denied in all modes.
- Customer site (Phase 3/5C): planners, comparison, saved items, share links,
  reviews, tours (whole-vehicle, none live), promotions fixture-only.
- Partner/driver operations (Phase 4): fleet, blocks, rate proposals,
  shifts, offers, PIN start/drop, statements (calculated only).
- Admin/help (Phase 5/5B): staff scopes+MFA, versioned settings/policies
  (author≠approver), database-driven chatbot menu (draft/publish/restore),
  help/safety cases (emergencyDispatch:false), private PNG evidence
  (fail-closed without scanner), privacy/contact-change requests.
- Payments hard-disabled (server/v2/payments.js: ONLINE_PAYMENTS_DISABLED).
- Isolation guard server/config/isolation.js: non-live requires local
  replica-set Mongo, localhost client URLs, no provider env vars.

## Requirement coverage (REMAINING_REQUIREMENTS.md, recounted)

176 total: 11 implemented+tested, 124 partial, 14 missing, 8 implemented
unverified, 14 external-integration blocked, 5 business-policy blocked.
FEATURE_CHECKLIST.md is the older register (61 partial / 115 missing) — stale.

## Testing baseline (historical logs read; NOT run in this inspection)

phase5c-test.log 36/36 server, phase5c-browser.log 6/6 browser (30 Dec 2026);
phase5b 29/29 + 5/5. Phase 5 logs show a 17/18 failing run — final Phase 5
pass unlogged. Phases 2–4 results are doc claims without retained logs.

## Blockers / next

Independent audit: 20 findings (4 P0, 15 P1, 1 P2); against current text
5 confirmed, 12 partially, 2 resolved, 1 not verified; no
SOURCE_AUDIT_REMEDIATION.md exists. Top: A1 preview→prod API rewrite
(mitigated by Vite preview-build block, not removed), A2 V2 UI vs legacy
default backend, D1 payments disabled, D3 evidence scanner absent,
D4 safety not monitored dispatch. TRIPZOVA-Specification.pdf missing from
project (recursive search 0 PDFs; may be in TRIPZOVA-PLANNING.zip or
Downloads — owner to supply). No approved commercial policy/rates.
Current phase: pre-5D-0. Next: owner approval, then Phase 5D-0 remediation.

## Tranche 1 update (30 Dec 2026)

Owner approved implementation/error-fixing. Phase 5D-0 audit remediation tranche implemented in VM copy and written back to PC: A1/A2/A3/A4/B1/B2/B3/C1/C3/D2/D3/D4/B6 fixes with regression tests; server suite 82/82, client build clean (TRIPZOVA_DEPLOY_TARGET=local). See SOURCE_AUDIT_REMEDIATION.md. Specification PDF unavailable from owner. No deploy/push/production/secrets. Payments/scanner/safety dispatch remain fail-closed pending owner decisions.

## 2026-12-31 ? Local redesign checkpoint
Figma parity superseded by owner brief. See [progress](./UI_UX_REDESIGN_PROGRESS.md), [routing limits](./GOOGLE_MAPS_INTEGRATION_REPORT.md) and [responsive coverage](./RESPONSIVE_TEST_REPORT.md). Exact approved points only; arbitrary address verification, nested workflows and full accessibility checks remain open. No live activation.
