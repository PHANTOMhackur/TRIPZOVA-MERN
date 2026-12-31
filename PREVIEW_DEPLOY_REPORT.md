# TRIPZOVA Preview Deploy Report — 30 December 2026

Owner approved: "Deploy a preview link first". NOT live tripzova.in, no production DB/API writes, no live payments.

## Status: BLOCKED on one owner step — connect Vercel

- Vercel connector status checked: `not_connected` ("no vercel config found").
- Owner step: open https://agent.meta.ai/connectors/connect/vercel and sign in / approve. Never share tokens in chat.
- After connection, resolve team/project (list_teams/list_projects), confirm which Vercel project serves tripzova.in, and create a **preview** deployment only (never production target/domain).

## Verified ready

- Snapshot build (copy in /tmp, shared source untouched due to concurrent Tranche 12):
  `TRIPZOVA_DEPLOY_TARGET=staging npm run build` — clean, 2356 modules, dist 1.5 MB,
  title `TRIPZOVA`, no `api.tripzova.in` string anywhere in dist.
- Default `client/vercel.json` has only SPA rewrite, no `/api` production rewrite.
  `vercel.production.json` (production API rewrite) must NOT be used for preview.

## Two issues to fix at deploy time (after Tranche 12, in shared source)

1. `client/vite.config.js` currently throws on any non-production `VERCEL_ENV`
   ("Preview blocked: production API rewrite") — a Vercel preview build would fail.
   Fix: allow `VERCEL_ENV=preview` only when `TRIPZOVA_DEPLOY_TARGET=staging`
   and default vercel.json (no production rewrite) is in use; keep production fail-closed.
   Set env var `TRIPZOVA_DEPLOY_TARGET=staging` for Preview environment in Vercel project settings.
2. API strategy: frontend calls relative `/api/v2`. No staging/demo API host exists yet,
   so a frontend-only preview will load design/UI but API calls fail closed
   (capabilities/catalog unavailable states) — honestly a design preview, not functional booking.
   Functional preview needs a staging API + synthetic DB (see docs/STAGING_PROVISIONING.md),
   server env `TRIPZOVA_PAYMENT_MODE=demo`, and preview `/api` rewrite to the staging API only.
   Never point preview writes at production api.tripzova.in.

## After Vercel is connected

1. list_teams / list_projects / get_project — identify tripzova project, confirm production domain untouched.
2. Apply vite.config preview allowance + Preview env `TRIPZOVA_DEPLOY_TARGET=staging`.
3. create_deployment with preview target from client/ (default vercel.json).
4. Verify deployment URL: title TRIPZOVA, design loads, no production API calls in network/CSP, demo labelling.
5. Report preview URL to owner; production tripzova.in unchanged.
