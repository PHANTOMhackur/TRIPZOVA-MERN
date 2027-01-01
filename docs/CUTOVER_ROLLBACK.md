# TRIPZOVA — V2 cutover and rollback runbook (A2)

Status: rehearsal/runbook only. Nothing in this document authorizes a
production deploy, push, or configuration change; each step needs explicit
owner approval at execution time. Payments stay disabled (`payments:false`)
throughout; there is no specification PDF, so behaviour below is taken from
the code and the Tranche 1 audit plan.

## Invariants

- **Never both writers.** The API runs in exactly one inventory mode:
  `legacy` (default) or `v2` (`TRIPZOVA_INVENTORY=v2` plus a valid
  `TRIPZOVA_POLICY_JSON`). In V2 mode every legacy mutating route returns
  `409 USE_V2_INVENTORY` except the explicit allowlist: shared auth
  (`/api/auth/*`, `/api/users/register`) and public contact intake
  (`POST /api/contact`). Legacy reads remain available.
- **Version negotiation.** `GET /api/v2/capabilities` returns
  `{google, inventory, apiVersion:2, inventoryMode:'v2'|'legacy',
  policyVersion, payments:false}`. The web client fail-closes with distinct
  messages for unreachable service, API version mismatch, and legacy mode;
  it never renders booking UI against a legacy or mismatched API.
- **Policy publication.** Before the first published policy revision, sales
  run under the env fallback policy (treated as version 0) and are fenced
  against first publication on the same lock. Publishing invalidates
  un-held quotes and un-booked holds (no grace period); confirmed bookings
  keep their snapshot terms. A grace period is an owner policy decision,
  not implemented.

## Cutover order (coordinated switch)

1. **Database first:** create/verify all required indexes (startup refuses
   to run with missing indexes; never create production indexes implicitly
   from the app). Verify replica-set/transaction health (`/api/v2/ready`).
2. **API second:** deploy the API with `TRIPZOVA_INVENTORY=v2` and the
   approved policy JSON. Verify `/api/v2/capabilities` reports
   `inventoryMode:'v2'`, the expected `policyVersion`, `payments:false`.
   Verify a legacy write (e.g. `POST /api/bookings`) returns 409 and the
   allowlisted auth/contact writes still work.
3. **Frontend last:** deploy the V2 client only after step 2 verifies. The
   boot gate will refuse to render if the API is still legacy, so a
   frontend-first deploy is a visible outage, not a silent mixed mode.
4. **Smoke:** capabilities shape, sign-in, quote → hold → booking on a test
   account, partner operations view, help case creation, legacy-write 409
   spot checks, payments endpoints still 503.

## Rollback order

1. **Frontend first:** restore the previous frontend (or a maintenance page)
   so no client is driving V2 writes.
2. **API second:** only then switch the API back to legacy mode
   (`TRIPZOVA_INVENTORY` unset/`legacy`). Legacy writers resume only after
   the V2 frontend is gone.
3. **Never** run the V2 frontend against a legacy API (boot gate blocks it)
   and never enable legacy writes while V2 bookings are being taken (the
   409 fence blocks it). Bookings created in V2 remain in the database;
   rollback does not delete or rewrite them — reconcile manually before any
   re-cutover.
4. Re-verify capabilities (`inventoryMode:'legacy'`), legacy booking write
   path, and auth/contact before declaring rollback complete.

## Rehearsal

Rehearse on fixture/disposable databases only (the existing test harness):
legacy-mode boot of the new UI fails closed; V2-mode legacy writes all 409
(table-driven test in `server/test/booking.test.js`); capabilities shape in
both modes (`foundation.test.js` / `ops-safety.test.js`); after switching a
fixture API to V2, no booking can be created through the legacy path, and
vice versa after switching back.

## Related Tranche 1 behaviour

- **Support PIN rotation (C3):** staff with support scope + MFA can trigger
  one rotation per booking from a linked, unresolved help case owned by the
  customer, only after PIN attempts are exhausted and the 5-minute cooldown
  has passed. The PIN is never shown to staff; the customer reads it from
  their own session. The one-per-booking cap is a conservative mechanism —
  **owner to set the real cap and identity-proofing procedure** before
  production use.
- **Help/safety cases (D4):** reports are not monitored emergency dispatch;
  UI copy says so and directs immediate danger to local emergency services.
  Escalation of unacknowledged high/urgent cases happens only when a
  response target (`supportSec`) is configured in the published policy;
  with no configured target, no SLA is claimed. Staffing/on-call ownership
  is an owner decision.
- **Sessions (B6):** refresh tokens are single-use with no grace window;
  tabs coalesce refresh via Web Locks, and a losing tab clears all actor
  state for a clean re-login.
- **Return conflicts (C2):** a late drop that overlaps the next commitment
  raises an operations exception case instead of silently overlapping.
  Buffer/duty/backup-dispatch rules beyond existing policy fields are owner
  decisions.

## Owner launch steps (Render, MongoDB, Vercel)

Rehearsed locally by `server/test/cutover.test.js`, and on 1 January 2027 on a
local copy of the live backup, before the live launch that day. On that
copy no index was blocked, old records stayed unchanged, and existing customer,
partner and admin passwords still worked. Old bookings and cars are not shown
by V2: cars must be registered and approved again. All five open old bookings
had past travel dates; check again on launch day. Names below are settings; enter values in the host's own
dashboard and never commit them.

1. **Back up** the production database and confirm the backup can be restored.
   The Atlas free plan makes no backups. Copy `MONGO_URI` from Render, then in
   `server/` run
   `Get-Clipboard | node scripts/backup-database.js --out=D:/TRIPZOVA-BACKUPS`.
   It only reads the database, tests a restore locally and must end with
   `RESTORE TEST PASSED`. Car photos (Cloudinary) are not included. The file
   holds private customer data: keep it outside the project.
   Plan a quiet window: new unique indexes also apply to the old backend.
2. **Render settings** to add before deploying the V2 code:
   `NODE_ENV=production`, `TRIPZOVA_DEPLOYMENT=production`,
   `TRIPZOVA_DEPLOYMENT_IDENTITY` (any label), `TRIPZOVA_INVENTORY=v2`,
   `TRIPZOVA_POLICY_JSON` and `TRIPZOVA_DOCUMENT_POLICY_JSON` (owner
   approved), `STAFF_MFA_KEY` (64 hex characters; keep it safe, because
   changing it breaks existing staff authenticators). `CLIENT_URL` must list
   https origins only, with no trailing slash. Check the existing
   `MONGO_URI`, `JWT_SECRET` and provider settings are still present.
3. **Indexes**, from inside the production service, in `server/`:
   `node scripts/check-indexes.js` reports only. If it says BLOCKED, resolve
   the duplicates by hand. Then run it with
   `--create --confirm=<database name>` until it prints `READY`.
4. **Deploy the API**, then check `https://api.tripzova.in/api/v2/capabilities`
   shows `inventoryMode: "v2"` and `payments: false`.
5. **First admin:** the old admin account has no V2 permissions. In the Render
   Shell, in `server/`, with that account's ID from the `users` collection:
   `NODE_ENV= STAFF_OFFLINE_URI="$MONGO_URI" node createAdmin.js <ID> access,operations,content,finance,support,safety,settings /tmp/admin-code.txt`
   Read the code with `cat /tmp/admin-code.txt`, then `rm` the file. Sign in,
   enter the code under Verify for changes, press Enroll or rotate
   authenticator, and keep the recovery codes safe. Other staff enrol after.
6. **Website last:** replace `client/vercel.json` with the contents of
   `client/vercel.production.json` in the release commit, deploy to Vercel
   production, and run the smoke checks above.

## Launching on Render's free plan

The free plan has no Shell, so steps 3 and 5 run inside the build instead. A
failed build leaves the old server running. `docs/launch/policy.proposed.json`
holds the booking rules.

**Launched 1 January 2027** with the owner's approval of those rules, no
bookable cars and the legal checks still open. Render and Vercel both follow
`main`; the previous live version is commit `b61ae01`, with Build Command
`npm install`. To go back, redeploy that commit on both, website first.
Release by merging the work into `release/v2` (which keeps the production
`client/vercel.json`) and pushing it to `main`.

1. Add the settings of step 2 in Render. Keep them unapplied until the switch.
2. For the first V2 deploy only, set the Build Command to:
   `npm ci && node scripts/check-indexes.js --create --confirm=test && NODE_ENV= STAFF_OFFLINE_URI="$MONGO_URI" node createAdmin.js <ADMIN ID> access,operations,content,finance,support,safety,settings /tmp/admin-code.txt && cat /tmp/admin-code.txt`
   The one-time admin code then appears in the build log. Use it at once; it
   stops working after one use.
3. Straight afterwards set the Build Command back to
   `npm ci && node scripts/check-indexes.js`. Left in place, every deploy would
   reset the admin's authenticator.

On 1 January 2027 the owner chose admin sign-in by password only, for 30 days,
after being told the risk: `TRIPZOVA_ADMIN_LOGIN=password` in Render. Delete that
setting and redeploy to require the staff code again.

While asleep, Render answers website requests with a 429 page, so the client
sends the visitor to `https://api.tripzova.in/api/wake`, which starts the server
and returns (`client/src/wake.js`). Checks by script also see 429 until someone
opens the site in a browser.

The free server sleeps when idle: the first visit is slow, and booking expiry,
emails and alerts wait until it wakes. Practised on 1 January 2027 on a copy of
the live data, including going back: the old server started, accepted a login
and saved cars on the same database after the switch.
