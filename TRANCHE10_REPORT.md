# TRIPZOVA — Tranche 10 Report (Edge browser suites on owner PC, 30 Dec 2026)

Tranche 9 ZIP verified extracted on PC (all 5 file sizes match) before running.
Suites ran in VS Code terminal on the owner PC with Microsoft Edge
(Playwright `channel:'msedge'`), disposable in-memory replica set, synthetic
`.invalid` fixtures only. No production API/DB, live providers, deploy or push.

## Results (final run)

- Client build on PC with `TRIPZOVA_DEPLOY_TARGET=local`: clean.
- `server/test/customer.browser.cjs`: **7/7 pass** (offline warning, support
  dialog keyboard dismissal, partner/driver workspaces, admin publication and
  private cases, customer saved journeys/comparisons/sharing/records, no stored
  profile + cross-tab sign-out, parent journey).
- `server/test/ops.browser.cjs`: **1/1 pass** (admin owner-ops, partner
  settlements, driver declared work; 390/820/1440 overflow checks).
- VM server suite re-run: **129/129 pass**; VM client build clean.
- Screenshots refreshed on PC: `docs/phase-3/`, `docs/phase-4/`,
  `docs/phase-5d/` (14 ops screenshots incl. mobile/tablet/desktop).

## Failures found and fixed (first run was customer 3 pass / 4 fail)

1. **Real UI bug:** shared `Button` defaults to `type="button"`, so the
   operations Action confirm and photo-upload forms never submitted
   (`client/src/Operations.jsx`). Fixed with explicit `type="submit"` on both.
   This affected every partner/driver action dialog (add shift, register
   vehicle, invite driver, etc.).
2. Stale test locators after accessibility/Figma label changes: "Needs
   attention" heading role, "Move question up:" aria-label, "Compare <vehicle>"
   checkbox labels, partner tab "Fleet" (was Vehicles), driver tab "Shift"
   (was Shifts).
3. Tour checkout test updated to rides-only scope: published tour inventory
   must render the honest unavailable notice with no itinerary/sales controls.

Changed files written directly to PC (`.cjs`/`.jsx` allowed):
`client/src/Operations.jsx`, `server/test/customer.browser.cjs`,
`server/test/control.cjs`, `server/test/customer5c.cjs`, this report.
No `.js` changed, so no Tranche 10 ZIP needed. PC tree is consistent.
Run logs on PC root: `tranche10-*.log` (safe to delete).

## Coverage

Browser evidence now exists for customer, partner, driver and admin journeys
on the exact build candidate. Requirement rows previously "implemented but
unverified" solely for lack of browser evidence can be promoted at the next
honest recount; no numbers changed in this tranche.

## Remaining blockers

Mandatory document types (decision pack ready), CA/GST, Gujarat licensing,
staging hostnames/secrets + deployment identity, ClamAV/private storage,
safety staffing, Razorpay merchant approval, index creation before deployment.
