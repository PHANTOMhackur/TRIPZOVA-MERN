'use strict';
/* Tranche 8: Inter bundling, legacy quarantine, staging/index readiness.
 * Pure file/plan assertions: no DB, no network, no browser. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const plan = require('../scripts/staging-plan');

const root = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('Inter is bundled self-hosted and Manrope dependence is removed', () => {
  const pkg = JSON.parse(read('client/package.json'));
  assert.ok(pkg.dependencies['@fontsource-variable/inter'], 'inter dependency');
  assert.equal(pkg.dependencies['@fontsource-variable/manrope'], undefined);
  assert.match(read('client/src/main.jsx'), /@fontsource-variable\/inter/);
  const live = [
    'client/src/main.jsx',
    'client/src/customer/Customer.jsx',
    'client/src/customer/customer.css',
    'client/src/styles/tripzova-global.css',
  ].map(read).join('\n');
  assert.doesNotMatch(live, /Manrope Variable|fontsource-variable\/manrope/);
  assert.match(live, /'Inter Variable', ?Inter/);
  // No external font stylesheet in the live entry document.
  assert.doesNotMatch(read('client/index.html'), /fonts\.googleapis\.com\/css/);
});

test('legacy tree stays quarantined from live entry points', () => {
  const entries = [
    'client/src/main.jsx',
    'client/src/App.jsx',
    'client/src/Admin.jsx',
    'client/src/Operations.jsx',
    'client/src/customer/Customer.jsx',
  ].map(read).join('\n');
  assert.doesNotMatch(entries, /from ['"]\.\/pages\/|useLegacyPage|layouts\//);
});

test('staging plan is dry-run with a complete index checklist', () => {
  const built = plan.buildPlan({
    NODE_ENV: 'staging',
    TRIPZOVA_DEPLOYMENT: 'staging',
    MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_staging?replicaSet=tz_staging',
    CLIENT_URL: 'http://localhost:5173',
  });
  assert.equal(built.ok, true);
  assert.equal(built.dryRun, true);
  assert.equal(built.connectsToDatabase, false);
  assert.equal(built.connectsToNetwork, false);
  const collections = built.indexChecklist.map((entry) => entry.collection);
  assert.ok(collections.length >= 56, `collections=${collections.length}`);
  for (const expected of [
    'commissionAgreements', 'settlementStatements', 'declaredWork',
    'launchInvites', 'launchMetricEvents', 'launchFreezes',
    'cancellationReviews', 'refundReversals', 'bookingReturns', 'photoStages',
  ]) assert.ok(collections.includes(expected), expected);
  const declared = built.indexChecklist.find((e) => e.collection === 'declaredWork');
  assert.ok(JSON.stringify(declared.indexes).includes('idempotencyKey'));
});
