'use strict';
/*
 * TRIPZOVA staging / cutover rehearsal planner — DRY-RUN ONLY (Tranche 5).
 *
 * This script NEVER connects to a database or the network, never reads a
 * secret value into its output, and never provisions anything. It prints a
 * plan: required env var NAMES, a synthetic seed plan, the index checklist
 * derived from Mongoose schema definitions (models are registered in-memory
 * only; requiring them does not connect — verified: models.js and
 * server/models/*.js only require('mongoose') and define schemas), cutover /
 * rollback rehearsal steps, freeze triggers, and a go/no-go checklist.
 *
 * It refuses (exit 2) when the environment looks like production, reusing
 * the patterns in server/config/isolation.js (knownLiveTarget/live) plus
 * production mode flags. Refusal messages never echo env values.
 *
 * Usage:
 *   node scripts/staging-plan.js          # human-readable plan
 *   node scripts/staging-plan.js --json   # machine-readable plan
 */
const isolation = require('../config/isolation');

// ---------------------------------------------------------------- refusal --
// Returns an array of generic refusal reasons (no env values). Empty = the
// environment does not look like production and planning may proceed.
function productionRefusal(env = {}) {
  const reasons = [];
  if (env.NODE_ENV === 'production' || env.TRIPZOVA_DEPLOYMENT === 'production') {
    reasons.push('production mode flag set (NODE_ENV/TRIPZOVA_DEPLOYMENT)');
  }
  if (env.VERCEL_ENV === 'production') {
    reasons.push('VERCEL_ENV=production');
  }
  // Reuse isolation.js patterns: tripzova.in / api.tripzova.in hostnames in
  // target-shaped vars, any mongodb+srv:// URI, production database names.
  if (isolation.knownLiveTarget(env)) {
    reasons.push('known live target (production hostname, mongodb+srv URI, or production database name)');
  }
  if (isolation.live(env)) {
    reasons.push('environment satisfies the live() production identity check');
  }
  return reasons;
}

// ------------------------------------------------------------ env var names --
// NAMES ONLY. Values are never read into the plan. `mustBeAbsent` vars are
// outbound-provider credentials that isolation.verify() rejects in
// development/staging; staging runs with providers disabled (zero outbound).
function requiredEnvNames() {
  return {
    required: [
      'NODE_ENV', // staging
      'TRIPZOVA_DEPLOYMENT', // staging (must match NODE_ENV)
      'MONGO_URI', // localhost replica set, db tripzova_staging (isolation shape)
      'CLIENT_URL', // localhost origin(s) for the isolated shape
      'JWT_SECRET',
      'TRIPZOVA_INVENTORY', // legacy first, then v2 at rehearsal cutover step
      'TRIPZOVA_POLICY_JSON', // approved policy (required for v2 mode)
      'TRIPZOVA_DOCUMENT_POLICY_JSON', // owner mandatory document types (B3)
      'TRIPZOVA_DEPLOY_TARGET', // staging (client build; preview fails closed)
    ],
    requiredForProductionIdentityOnly: [
      'TRIPZOVA_DEPLOYMENT_IDENTITY', // production boot identity; NOT a staging secret to copy
    ],
    optional: [
      'PORT',
      'STAFF_MFA_KEY',
      'TRIPZOVA_API_URL',
      'API_URL',
    ],
    mustBeAbsentInStaging: [
      'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_CALLBACK_URL',
      'GOOGLE_ROUTES_SERVER_KEY', 'MSG91_AUTHKEY',
      'SMTP_HOST', 'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET', 'BREVO_API_KEY', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'GOOGLE_PLACES_SERVER_KEY',
      'TRIPZOVA_ALLOW_MAIL', 'TRIPZOVA_ALLOW_SMS', 'TRIPZOVA_ALLOW_OTP',
    ],
    seedConfirmOnly: ['TRIPZOVA_STAGING_SEED_CONFIRM'],
  };
}

// ------------------------------------------------------------- seed plan --
// Synthetic-only Surat invite-only pilot seed. Every identity is clearly
// synthetic (.invalid emails, reserved-style test phones, "Synthetic"
// names). Approval/clearance must happen through the real clearance path in
// rehearsal — the seed plan creates invited/pending records, never
// back-doored approvals.
function syntheticSeedPlan() {
  return {
    syntheticOnly: true,
    city: 'Surat',
    inviteOnly: true,
    payments: 'disabled (cash pilot only; online payments stay 503)',
    notes: [
      'No production data in staging; no real names, emails, phones, plates, or documents.',
      'Partners/drivers/vehicles are approved via the real clearance path during rehearsal, not pre-approved by seed.',
      'Document policy must be configured (TRIPZOVA_DOCUMENT_POLICY_JSON) or approvals block with DOCUMENT_POLICY_UNCONFIGURED.',
      'Rates stay within owner-approved limits; policy revision published through the real publication flow.',
    ],
    records: [
      { collection: 'users', count: 2, role: 'partner', emailPattern: 'synthetic-partner-<n>@example.invalid', status: 'pending (invite-only)' },
      { collection: 'users', count: 3, role: 'driver', emailPattern: 'synthetic-driver-<n>@example.invalid', status: 'pending clearance' },
      { collection: 'users', count: 2, role: 'customer', emailPattern: 'synthetic-customer-<n>@example.invalid', status: 'active synthetic' },
      { collection: 'users', count: 2, role: 'staff (operations + finance, MFA-enrolled)', emailPattern: 'synthetic-staff-<n>@example.invalid', status: 'MFA enrolment required before cutover' },
      { collection: 'branches', count: 2, detail: 'Surat branches/zones, timezone Asia/Kolkata', status: 'active after partner approval' },
      { collection: 'vehicles', count: 3, detail: 'synthetic registrations (e.g. SYNTHETIC-001), sedan category', status: 'pending approval' },
      { collection: 'launchInvites', count: 2, detail: 'Surat invite-only, approved service areas only', status: 'invited (second-staffer approval in rehearsal)' },
      { collection: 'commissionAgreements', count: 1, detail: 'draft only; bps <= 750; author != approver', status: 'draft' },
      { collection: 'declaredWork', count: 1, detail: 'synthetic offline-work period for duty-cap rehearsal', status: 'declared' },
    ],
  };
}

// ---------------------------------------------------------- index checklist --
// Generated from Mongoose schema index definitions WITHOUT connecting.
// `models` may be injected (tests); by default the V2 + legacy model modules
// are required, which only registers schemas in memory (no connection).
function loadModels() {
  const v2 = require('../v2/models');
  const legacy = {};
  for (const name of ['Booking', 'ContactMessage', 'PartnerProfile', 'User', 'Vehicle', 'VehicleReservation']) {
    legacy[name] = require('../models/' + name);
  }
  return { ...v2, ...legacy };
}

function indexChecklist(models) {
  const all = models || loadModels();
  return Object.entries(all)
    .map(([model, Model]) => ({
      model,
      collection: Model.collection && Model.collection.name,
      indexes: Model.schema.indexes().map(([keys, options]) => ({
        keys,
        options: options || {},
      })),
    }))
    .sort((a, b) => String(a.collection).localeCompare(String(b.collection)));
}

// ------------------------------------------------------- rehearsal steps --
function cutoverSteps() {
  return [
    'Precondition: staging provisioned per docs/STAGING_PROVISIONING.md; synthetic seed only; providers disabled; payments:false.',
    '1. Database/indexes first: create/verify every index in the checklist in a maintenance window; verify replica-set/transaction health (/api/v2/ready). Startup refuses missing indexes — never create production indexes implicitly from the app.',
    '2. Boot API in legacy mode; confirm the V2 client boot gate fail-closes (legacy-mode message, no booking UI) and capabilities report inventoryMode:legacy, payments:false.',
    '3. Switch API to TRIPZOVA_INVENTORY=v2 with the approved policy JSON; verify capabilities inventoryMode:v2, expected policyVersion, payments:false; legacy write (POST /api/bookings) returns 409; allowlisted auth/register/contact still work; /api/admin/* returns 403.',
    '4. Frontend last: deploy staging frontend (default client/vercel.json, no /api rewrite to production; TRIPZOVA_DEPLOY_TARGET=staging). Smoke sign-in, quote -> hold -> booking on a synthetic account, partner dispatch, driver PIN flow, return-ready/return-conflict, help case, evidence gate, photo staging 503, payments 503, legacy alias redirects.',
    '5. Owner-ops drill (Tranche 4): commission agreement draft + second-staffer approval, launch invite approval, settlement generation/payment/dispute, declared-work duty caps, cancellation-exemption/no-show review, refund commission reversal (ledger only).',
    '6. Policy publication drill: publish a revision; un-held quotes/un-booked holds invalidate (no grace period); confirmed bookings keep snapshot terms.',
    '7. Failure drills: kill API mid-hold; duplicate command replay (idempotency); exhausted PIN + support rotation (one per booking); launch-metrics severe-event freeze + explicit staff release.',
    '8. Rollback drill (see rollbackSteps), then record timings, error counts, and every manual step. A rehearsal needing an undocumented fix is a failed rehearsal — fix the runbook.',
    'Invariant throughout: never run legacy and V2 inventory writers simultaneously; the 409 fence enforces it and the rehearsal proves it.',
  ];
}

function rollbackSteps() {
  return [
    '1. Frontend first: restore the previous frontend (or maintenance page) so no client drives V2 writes.',
    '2. API second: switch back to legacy mode (TRIPZOVA_INVENTORY unset/legacy) only after the V2 frontend is gone.',
    '3. Never run the V2 frontend against a legacy API (boot gate blocks it) and never enable legacy writes while V2 bookings are being taken (409 fence blocks it).',
    '4. V2-created bookings remain intact; rollback deletes/rewrites nothing. Reconcile manually before any re-cutover.',
    '5. Re-verify capabilities inventoryMode:legacy, legacy booking write path, and auth/contact before declaring rollback complete.',
    'No automatic destructive rollback: a human, owner-approved decision flips modes.',
  ];
}

function freezeTriggers() {
  return [
    'Rollback review: unexpected booking/hold failures above 2% over 30 minutes with at least 50 attempts (expected no-supply, validation errors, and user cancellations do not count).',
    'Immediate stop/freeze + incident review on any of: duplicate booking, data exposure, production data corruption, payment mismatch (cash-ledger mismatch counts while payments are disabled), unsafe dispatch.',
    'Also freeze on: capabilities/version mismatch, non-empty index diff after deploy, staff MFA lockout affecting the safety queue, scanner/evidence misbehaviour if ever enabled.',
    'Freeze procedure: freeze affected writes, preserve committed trips and ledger, reconcile inventory, then perform the rehearsed coordinated rollback. Never both writers during freeze or rollback.',
  ];
}

function goNoGoChecklist() {
  return [
    'Staging rehearsal passed end-to-end including the rollback drill',
    'All indexes in the checklist created/verified (diffIndexes empty toCreate, output recorded)',
    'TRIPZOVA_DOCUMENT_POLICY_JSON configured with owner mandatory document types',
    'Every staff account MFA-enrolled (all scopes need elevation, reads included)',
    'Synthetic seed only (.invalid identities); no production data or production-reaching credentials in staging',
    'Safety staffing/escalation actually staffed, or UI honestly unmonitored with 112 guidance (never claim SOS dispatch)',
    'Licensing + CA/GST sign-off obtained',
    'Rollback-trigger counter/dashboard live (>2% / 30 min / >=50 attempts)',
    'Edge browser suites green on the exact build candidate (customer.browser.cjs + ops.browser.cjs, 390/820/1440)',
    'Payments, evidence uploads, and photo uploads still disabled unless separately owner-approved',
    'Explicit owner authorisation for the production switch recorded',
    'Any "no" = stay in staging',
  ];
}

// ------------------------------------------------------------------- plan --
function buildPlan(env = {}) {
  const refusal = productionRefusal(env);
  if (refusal.length) {
    return { ok: false, dryRun: true, refusal };
  }
  return {
    ok: true,
    dryRun: true,
    connectsToDatabase: false,
    connectsToNetwork: false,
    pilot: 'Surat invite-only, rides only, cash pilot; payments disabled',
    envVarNames: requiredEnvNames(),
    seedPlan: syntheticSeedPlan(),
    indexChecklist: indexChecklist(),
    cutoverSteps: cutoverSteps(),
    rollbackSteps: rollbackSteps(),
    freezeTriggers: freezeTriggers(),
    goNoGoChecklist: goNoGoChecklist(),
  };
}

function formatPlan(plan) {
  if (!plan.ok) {
    return 'REFUSED: environment looks like production — ' + plan.refusal.join('; ') +
      '. This planner is dry-run only and will not plan against production.';
  }
  const lines = [];
  lines.push('TRIPZOVA staging/cutover rehearsal plan (DRY-RUN ONLY — no DB, no network, no provisioning)');
  lines.push('Pilot: ' + plan.pilot);
  lines.push('');
  lines.push('Required env var NAMES (values never printed):');
  for (const [group, names] of Object.entries(plan.envVarNames)) {
    lines.push('  ' + group + ': ' + names.join(', '));
  }
  lines.push('');
  lines.push('Synthetic seed plan (' + plan.seedPlan.city + ', invite-only, syntheticOnly=' + plan.seedPlan.syntheticOnly + '):');
  for (const r of plan.seedPlan.records) {
    lines.push('  - ' + r.collection + ' x' + r.count + (r.role ? ' (' + r.role + ')' : '') +
      (r.emailPattern ? ' ' + r.emailPattern : '') + (r.detail ? ' — ' + r.detail : '') + ' [' + r.status + ']');
  }
  for (const n of plan.seedPlan.notes) lines.push('  note: ' + n);
  lines.push('');
  lines.push('Index checklist (create/verify before API deploy; startup refuses missing indexes):');
  for (const entry of plan.indexChecklist) {
    lines.push('  ' + entry.collection + ' (' + entry.model + '):');
    if (!entry.indexes.length) lines.push('    - (no explicit indexes beyond _id)');
    for (const idx of entry.indexes) {
      const opts = Object.keys(idx.options).length ? ' ' + JSON.stringify(idx.options) : '';
      lines.push('    - ' + JSON.stringify(idx.keys) + opts);
    }
  }
  const section = (title, items) => {
    lines.push('', title + ':');
    for (const item of items) lines.push('  - ' + item);
  };
  section('Cutover rehearsal steps', plan.cutoverSteps);
  section('Rollback rehearsal steps', plan.rollbackSteps);
  section('Freeze triggers', plan.freezeTriggers);
  section('Go/no-go checklist (all must be yes)', plan.goNoGoChecklist);
  return lines.join('\n');
}

function main(argv = process.argv.slice(2), env = process.env) {
  const known = new Set(['--json', '--help', '-h']);
  const unknown = argv.filter(a => !known.has(a));
  if (unknown.length) {
    console.error('Unknown flag(s): ' + unknown.join(', ') + '. Supported: --json, --help');
    return 2;
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('Usage: node scripts/staging-plan.js [--json]  # dry-run only; never connects');
    return 0;
  }
  const plan = buildPlan(env);
  if (!plan.ok) {
    console.error(formatPlan(plan));
    return 2;
  }
  console.log(argv.includes('--json') ? JSON.stringify(plan, null, 2) : formatPlan(plan));
  return 0;
}

if (require.main === module) process.exit(main());

module.exports = { loadModels,
  productionRefusal,
  requiredEnvNames,
  syntheticSeedPlan,
  indexChecklist,
  cutoverSteps,
  rollbackSteps,
  freezeTriggers,
  goNoGoChecklist,
  buildPlan,
  formatPlan,
  main,
};
