'use strict';
/* Tranche 5 workstream C: staging planner / seed pure-function tests.
 * Standalone: no DB, no network, no Edge. Models are registered in-memory
 * only (schema index definitions); nothing connects. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const plan = require('../scripts/staging-plan');
const seed = require('../scripts/staging-seed');

const TRANCHE4_COLLECTIONS = [
  'commissionAgreements', 'settlementStatements', 'declaredWork',
  'launchInvites', 'launchMetricEvents', 'launchFreezes',
  'cancellationReviews', 'refundReversals',
];

test('production refusal: hostnames, mongodb+srv, production db names, prod flags', () => {
  const cases = [
    { NODE_ENV: 'production' },
    { TRIPZOVA_DEPLOYMENT: 'production' },
    { VERCEL_ENV: 'production' },
    { CLIENT_URL: 'https://tripzova.in' },
    { TRIPZOVA_API_URL: 'https://api.tripzova.in/api' },
    { MONGO_URI: 'mongodb+srv://cluster.example.invalid/tripzova_staging' },
    { MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova?replicaSet=tz_staging' },
    { MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_prod?replicaSet=tz_staging' },
    { MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_production?replicaSet=tz_staging' },
    { MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_live?replicaSet=tz_staging' },
    { // full live() identity shape
      NODE_ENV: 'production', TRIPZOVA_DEPLOYMENT: 'production',
      TRIPZOVA_DEPLOYMENT_IDENTITY: 'some-identity',
    },
  ];
  for (const env of cases) {
    assert.ok(plan.productionRefusal(env).length > 0, JSON.stringify(Object.keys(env)));
    assert.equal(plan.buildPlan(env).ok, false);
  }
  // Refusal reasons never echo env values.
  const secretish = 'https://tripzova.in/DO-NOT-ECHO';
  assert.ok(!plan.productionRefusal({ CLIENT_URL: secretish }).join(' ').includes('DO-NOT-ECHO'));
});

test('non-production staging shape is not refused', () => {
  const env = {
    NODE_ENV: 'staging', TRIPZOVA_DEPLOYMENT: 'staging',
    MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_staging?replicaSet=tz_staging',
    CLIENT_URL: 'http://localhost:5173',
  };
  assert.deepEqual(plan.productionRefusal(env), []);
  const built = plan.buildPlan(env);
  assert.equal(built.ok, true);
  assert.equal(built.dryRun, true);
  assert.equal(built.connectsToDatabase, false);
  assert.equal(built.connectsToNetwork, false);
});

test('env name list contains names only, never values', () => {
  const names = plan.requiredEnvNames();
  const all = Object.values(names).flat();
  for (const name of all) assert.match(name, /^[A-Z][A-Z0-9_]*$/, name);
  for (const expected of ['NODE_ENV', 'MONGO_URI', 'CLIENT_URL', 'JWT_SECRET',
    'TRIPZOVA_POLICY_JSON', 'TRIPZOVA_DOCUMENT_POLICY_JSON', 'TRIPZOVA_DEPLOY_TARGET']) {
    assert.ok(names.required.includes(expected), expected);
  }
  assert.ok(names.mustBeAbsentInStaging.includes('MSG91_AUTHKEY'));
  // A plan built from an env carrying values must not leak any of them.
  const built = plan.buildPlan({
    NODE_ENV: 'staging', TRIPZOVA_DEPLOYMENT: 'staging',
    JWT_SECRET: 'super-secret-value-123', MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_staging?replicaSet=tz_staging',
  });
  const text = JSON.stringify(built) + plan.formatPlan(built);
  assert.ok(!text.includes('super-secret-value-123'));
  assert.ok(!text.includes('127.0.0.1:27017'));
});

test('index checklist is generated from schema definitions and includes Tranche 4 collections', () => {
  const checklist = plan.indexChecklist();
  const byCollection = new Map(checklist.map(e => [e.collection, e]));
  for (const collection of TRANCHE4_COLLECTIONS) {
    assert.ok(byCollection.has(collection), collection);
    assert.ok(byCollection.get(collection).indexes.length > 0, collection + ' has indexes');
  }
  // Spot-check exact Tranche 4 definitions (unique/sparse preserved).
  const has = (collection, keys, optionCheck) => byCollection.get(collection).indexes
    .some(i => JSON.stringify(i.keys) === JSON.stringify(keys) && (!optionCheck || optionCheck(i.options)));
  assert.ok(has('commissionAgreements', { agreementRef: 1 }, o => o.unique === true));
  assert.ok(has('settlementStatements', { partner: 1, weekStart: 1 }, o => o.unique === true));
  assert.ok(has('declaredWork', { driver: 1, start: 1 }));
  assert.ok(has('launchInvites', { partner: 1, branch: 1, status: 1 }));
  assert.ok(has('launchMetricEvents', { dedupeKey: 1 }, o => o.unique === true && o.sparse === true));
  assert.ok(has('launchFreezes', { active: 1, createdAt: -1 }));
  assert.ok(has('cancellationReviews', { booking: 1, kind: 1 }, o => o.unique === true));
  assert.ok(has('refundReversals', { adjustmentKey: 1 }, o => o.unique === true));
  // Legacy/shared collections are included too.
  for (const collection of ['users', 'vehicles', 'bookings']) {
    assert.ok(byCollection.has(collection), collection);
  }
  // Injected-model path stays pure/offline.
  const fake = { Fake: { collection: { name: 'fakes' }, schema: { indexes: () => [[{ a: 1 }, { unique: true }]] } } };
  assert.deepEqual(plan.indexChecklist(fake),
    [{ model: 'Fake', collection: 'fakes', indexes: [{ keys: { a: 1 }, options: { unique: true } }] }]);
});

test('seed plan is synthetic-only, Surat invite-only, .invalid identities', () => {
  const seedPlan = plan.syntheticSeedPlan();
  assert.equal(seedPlan.syntheticOnly, true);
  assert.equal(seedPlan.city, 'Surat');
  assert.equal(seedPlan.inviteOnly, true);
  const text = JSON.stringify(seedPlan);
  assert.ok(!/tripzova\.in/.test(text));
  for (const record of seedPlan.records) {
    if (record.emailPattern) assert.match(record.emailPattern, /@example\.invalid$/);
  }
  const roles = seedPlan.records.map(r => r.role || r.collection).join(' ');
  for (const expected of ['partner', 'driver', 'customer', 'branches', 'vehicles', 'launchInvites']) {
    assert.ok(roles.includes(expected), expected);
  }
});

test('cutover/rollback/freeze/go-no-go content covers the invariants', () => {
  assert.match(plan.cutoverSteps().join('\n'), /never run legacy and V2 inventory writers simultaneously/i);
  assert.match(plan.cutoverSteps().join('\n'), /payments:false/);
  assert.match(plan.rollbackSteps().join('\n'), /Frontend first/);
  assert.match(plan.rollbackSteps().join('\n'), /No automatic destructive rollback/);
  assert.match(plan.freezeTriggers().join('\n'), /above 2% over 30 minutes with at least 50 attempts/);
  assert.match(plan.freezeTriggers().join('\n'), /duplicate booking, data exposure/);
  assert.match(plan.goNoGoChecklist().join('\n'), /Any "no" = stay in staging/);
});

test('staging-seed documents are synthetic and pending/invited only', () => {
  const docs = seed.syntheticDocuments();
  assert.ok(docs.length > 0);
  for (const { document } of docs) {
    assert.equal(document.synthetic, true);
    if (document.email) assert.match(document.email, /@example\.invalid$/);
  }
  const text = JSON.stringify(docs);
  assert.ok(!/tripzova\.in/.test(text));
  assert.match(text, /SYNTHETIC-001/);
  const invite = docs.find(d => d.collection === 'launchInvites');
  assert.equal(invite.document.status, 'invited');
  assert.equal(invite.document.city, 'Surat');
  const agreement = docs.find(d => d.collection === 'commissionAgreements');
  assert.equal(agreement.document.status, 'draft');
  assert.ok(agreement.document.bps <= 750);
});

test('staging-seed guard: dry-run default, apply needs confirm + isolated staging', () => {
  assert.deepEqual(seed.seedGuard([], {}), { apply: false, reasons: [] });
  assert.deepEqual(seed.seedGuard(['--json'], {}), { apply: false, reasons: [] });

  const noConfirm = seed.seedGuard(['--apply'], {});
  assert.equal(noConfirm.apply, true);
  assert.ok(noConfirm.reasons.some(r => r.includes('TRIPZOVA_STAGING_SEED_CONFIRM')));

  const prod = seed.seedGuard(['--apply'], {
    TRIPZOVA_STAGING_SEED_CONFIRM: 'synthetic-only',
    NODE_ENV: 'production',
    MONGO_URI: 'mongodb+srv://cluster.example.invalid/tripzova_staging',
  });
  assert.ok(prod.reasons.length > 0);

  const wrongDb = seed.seedGuard(['--apply'], {
    TRIPZOVA_STAGING_SEED_CONFIRM: 'synthetic-only',
    NODE_ENV: 'staging', TRIPZOVA_DEPLOYMENT: 'staging',
    MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_development?replicaSet=tz_staging',
    CLIENT_URL: 'http://localhost:5173',
  });
  assert.ok(wrongDb.reasons.some(r => r.includes('tripzova_staging')));

  const ok = seed.seedGuard(['--apply'], {
    TRIPZOVA_STAGING_SEED_CONFIRM: 'synthetic-only',
    NODE_ENV: 'staging', TRIPZOVA_DEPLOYMENT: 'staging',
    MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_staging?replicaSet=tz_staging',
    CLIENT_URL: 'http://localhost:5173',
  });
  assert.deepEqual(ok, { apply: true, reasons: [] });
});

test('planner CLI main: --json ok, production refused with nonzero', () => {
  const logs = [], errors = [];
  const origLog = console.log, origError = console.error;
  console.log = (...a) => logs.push(a.join(' '));
  console.error = (...a) => errors.push(a.join(' '));
  try {
    assert.equal(plan.main(['--json'], { NODE_ENV: 'staging' }), 0);
    assert.equal(JSON.parse(logs.join('\n')).ok, true);
    assert.equal(plan.main([], { NODE_ENV: 'production' }), 2);
    assert.match(errors.join('\n'), /REFUSED/);
    assert.equal(plan.main(['--bogus'], {}), 2);
  } finally {
    console.log = origLog; console.error = origError;
  }
});
