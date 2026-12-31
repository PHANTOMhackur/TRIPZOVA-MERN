# TRIPZOVA — Staging Provisioning Plan (Tranche 5, plan only)

Date: 30 December 2026. Scope: **plan only**. Nothing here provisions
staging, changes DNS/config, deploys, pushes, or touches production;
each execution step needs explicit owner approval. Companions:
`docs/STAGING_CUTOVER_REHEARSAL.md`, `docs/CUTOVER_ROLLBACK.md`,
`docs/DEPLOYMENT_ISOLATION.md`, `docs/OWNER_POLICY_TRANCHE4.md`.
Payments, evidence uploads, and photo uploads stay disabled throughout
(`payments:false`, 503s) unless separately owner-approved. **No secret
values appear in this document — names only.**

## 1. Shape and isolation invariants

- Surat invite-only pilot shape, rehearsed in staging with synthetic
  data only. No production data in staging; no staging credential may be
  able to reach production.
- Non-live environments refuse `tripzova.in` / `api.tripzova.in`, any
  `mongodb+srv://` URI, and production database names
  (`server/config/isolation.js`). Outbound providers stay disabled in
  staging (zero outbound calls); provider env vars must be **absent**,
  not merely unused.
- Frontend: default `client/vercel.json` (no `/api` rewrite, no
  production hostname) for every non-production deploy;
  `vercel.production.json` is swapped in only for the coordinated
  production frontend deploy and restored in the repo afterwards.
  Builds declare `TRIPZOVA_DEPLOY_TARGET=staging|production|local`;
  preview builds fail closed.
- Order is invariant: **database/indexes → API → frontend**; rollback in
  reverse. Never run legacy and V2 inventory writers simultaneously.

## 2. Hostnames (owner to provision; placeholders, not real hosts)

| Surface | Staging hostname | Notes |
|---|---|---|
| Frontend | `<staging-frontend-host>` (owner-chosen, must not be `tripzova.in`) | Default `vercel.json`; `TRIPZOVA_DEPLOY_TARGET=staging` build |
| API | `<staging-api-host>` (must not be `api.tripzova.in`) | Proxied/origin wiring verified for cookie attributes through the real staging proxy |
| Database | Isolated replica set, database `tripzova_staging` | Transaction-capable; indexes created/verified before API deploy (startup refuses missing indexes) |

Do not point any staging hostname, rewrite, or env var at a production
host "temporarily" — the isolation gate refuses it, and rehearsal
evidence gathered that way is invalid.

## 3. Environment identity

- `NODE_ENV=staging` and `TRIPZOVA_DEPLOYMENT=staging` (must match).
- `TRIPZOVA_DEPLOYMENT_IDENTITY` is the **production** boot identity:
  production refuses to boot without it. Decide its production value at
  cutover provisioning; never copy a production identity into staging.
- `TRIPZOVA_INVENTORY` starts `legacy` for the rehearsal boot-gate
  check, then `v2` with the approved `TRIPZOVA_POLICY_JSON` at the
  rehearsal cutover step.
- Boot logging uses `identitySummary()` labels only — never URIs,
  credentials, or the identity value.

## 4. Secrets handling (by name only)

Required staging env var **names** (authoritative list printed by
`node server/scripts/staging-plan.js`; values are provisioned by the
owner/host secret store and never committed, pasted into docs/chat, or
printed by tooling):

- Required: `NODE_ENV`, `TRIPZOVA_DEPLOYMENT`, `MONGO_URI`,
  `CLIENT_URL`, `JWT_SECRET`, `TRIPZOVA_INVENTORY`,
  `TRIPZOVA_POLICY_JSON`, `TRIPZOVA_DOCUMENT_POLICY_JSON`,
  `TRIPZOVA_DEPLOY_TARGET`.
- Production-identity only: `TRIPZOVA_DEPLOYMENT_IDENTITY`.
- Optional: `PORT`, `STAFF_MFA_KEY`, `TRIPZOVA_API_URL`, `API_URL`.
- **Must be absent in staging** (provider boundary):
  `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`,
  `GOOGLE_ROUTES_SERVER_KEY`, `MSG91_AUTHKEY`, `SMTP_HOST`,
  `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`,
  `CLOUDINARY_API_SECRET`, `TRIPZOVA_ALLOW_MAIL`, `TRIPZOVA_ALLOW_OTP`.
- Seed-confirm only: `TRIPZOVA_STAGING_SEED_CONFIRM` (see §5).

Rules: staging secrets are distinct from production secrets (no shared
`JWT_SECRET`, DB credentials, or MFA material); rotation on any
suspected exposure; staff accounts MFA-enrolled before cutover (all
scopes need elevation for reads too, or staff are locked out);
`TRIPZOVA_DOCUMENT_POLICY_JSON` carries the owner's exact mandatory
document types or approvals block with `DOCUMENT_POLICY_UNCONFIGURED`.

## 5. Synthetic seed

- Plan: `node server/scripts/staging-plan.js [--json]` (dry-run only;
  refuses production-looking environments with exit 2; prints env names,
  seed plan, schema-derived index checklist, cutover/rollback steps,
  freeze triggers, go/no-go).
- Seed: `node server/scripts/staging-seed.js [--json]` is dry-run by
  default and prints the synthetic documents it would insert
  (`.invalid` emails, `SYNTHETIC-001` registration, Surat invite-only,
  invited/pending/draft records only). Writing requires **all** of
  `--apply`, `TRIPZOVA_STAGING_SEED_CONFIRM=synthetic-only`, and the
  isolated staging shape (`isolation.verify()` + `tripzova_staging`
  database); any guard failure exits nonzero before connecting.
- Partners/drivers/vehicles are approved through the real clearance
  path during rehearsal — never back-doored by seed. Rates within
  owner-approved limits; policy revision published through the real
  publication flow.

## 6. Index provisioning

Create/verify **all** model indexes in a maintenance window before the
API deploy; production shape runs `autoIndex:false, autoCreate:false`
and startup throws `Missing required indexes` rather than creating any.
Authoritative list = schema definitions in `server/v2/models.js` +
`server/models/*.js`, printed by `staging-plan.js`; verify with
`model.diffIndexes()` per model (empty `toCreate`) and record output.
Includes the Tranche 4 collections: `commissionAgreements`,
`settlementStatements`, `declaredWork`, `launchInvites`,
`launchMetricEvents`, `launchFreezes`, `cancellationReviews`,
`refundReversals` (exact keys in `docs/STAGING_CUTOVER_REHEARSAL.md` §3).
Check duplicate-key landmines before creating unique indexes on
existing data; resolve manually, never by deleting bookings/ledger.

## 7. Rehearsal automation

1. `node server/scripts/staging-plan.js` — review plan; `--json` for
   tooling. Confirm it does not refuse (a refusal means the environment
   looks like production: stop and fix the environment, not the check).
2. `node server/scripts/staging-seed.js` — review dry-run documents;
   only then, with owner approval, the triple-guarded `--apply`.
3. Unit gate: `TMPDIR=$HOME/workspace/tmp node --test
   test/tranche5.test.js` from `server/` (standalone, no DB/network).
4. Browser gates on the owner PC with Microsoft Edge (cannot run in
   the VM; both skip/fail visibly without Edge — a skip is not a pass):
   `npm --prefix server run test:customer` and
   `node --test server/test/ops.browser.cjs` (admin owner-ops surfaces,
   partner settlements, driver declared work; 390/820/1440 overflow
   checks; screenshots to `docs/phase-5d/`). Prerequisites:
   `client/dist` built with `TRIPZOVA_DEPLOY_TARGET=local`, `TMPDIR` on
   a roomy disk, provider env vars stripped, disposable in-memory
   replica set only.
5. Rehearsal script, freeze triggers, and go/no-go:
   `docs/STAGING_CUTOVER_REHEARSAL.md` §4/§5/§7. Record timings, error
   counts, and every manual step; an undocumented fix = failed
   rehearsal.

## 8. Blockers before provisioning counts as rehearsal-ready

Owner-provisioned staging hostnames + secrets; production
`TRIPZOVA_DEPLOYMENT_IDENTITY` value decided; document-policy types
supplied; staff MFA enrolment; Edge suites green on the exact build
candidate; cookie/CSP verification through the real staging proxy;
licensing + CA/GST sign-off; rollback-trigger dashboard live; explicit
owner authorisation recorded for each execution step. Until then:
stay in plan/dry-run.
