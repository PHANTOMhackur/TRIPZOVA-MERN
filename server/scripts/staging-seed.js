'use strict';
/*
 * TRIPZOVA synthetic staging seed — DRY-RUN BY DEFAULT (Tranche 5).
 *
 * Default: prints the synthetic documents it WOULD insert and exits 0.
 * It does not connect to anything in dry-run mode (mongoose is not even
 * required until an apply is fully authorised by the guards below).
 *
 * Writing requires ALL of:
 *   1. the explicit --apply flag, AND
 *   2. TRIPZOVA_STAGING_SEED_CONFIRM=synthetic-only, AND
 *   3. non-production isolation checks passing (staging-plan
 *      productionRefusal() empty AND config/isolation.verify() passing,
 *      which pins the isolated localhost staging shape), AND
 *   4. MONGO_URI naming the tripzova_staging database.
 * Any guard failure exits nonzero before any connection is attempted.
 *
 * Seeded records are invited/pending only: partner/driver/vehicle approval
 * and launch-invite approval must still happen through the real clearance
 * path during rehearsal. All identities are synthetic (.invalid emails,
 * SYNTHETIC registrations). No production data, ever.
 */
const { productionRefusal } = require('./staging-plan');

const CONFIRM_VALUE = 'synthetic-only';
// Deterministic synthetic ObjectId-shaped hex ids (stable, idempotent upserts).
const oid = n => String(n).padStart(24, '0');

function syntheticDocuments() {
  const partner = oid(101), driver = oid(201), customer = oid(301), staff = oid(401);
  const branch = oid(501), vehicle = oid(601);
  const base = { synthetic: true, syntheticSeed: 'tranche5-staging' };
  return [
    { collection: 'users', document: { ...base, _id: partner, email: 'synthetic-partner-1@example.invalid', firstName: 'Synthetic', lastName: 'Partner One', role: 'partner', partnerStatus: 'pending', phone: '919000000101', phoneVerified: false } },
    { collection: 'users', document: { ...base, _id: driver, email: 'synthetic-driver-1@example.invalid', firstName: 'Synthetic', lastName: 'Driver One', role: 'driver', partnerStatus: 'not_applicable', phone: '919000000201', phoneVerified: false } },
    { collection: 'users', document: { ...base, _id: customer, email: 'synthetic-customer-1@example.invalid', firstName: 'Synthetic', lastName: 'Customer One', role: 'customer', partnerStatus: 'not_applicable', phone: '919000000301', phoneVerified: false } },
    { collection: 'users', document: { ...base, _id: staff, email: 'synthetic-staff-1@example.invalid', firstName: 'Synthetic', lastName: 'Staff One', role: 'admin', partnerStatus: 'not_applicable', phone: '919000000401', phoneVerified: false } },
    { collection: 'branches', document: { ...base, _id: branch, branchCode: 'synthetic-surat-1', zones: ['Surat'], timezone: 'Asia/Kolkata', status: 'pending', version: 0 } },
    { collection: 'vehicles', document: { ...base, _id: vehicle, partner, branch, vehicleName: 'Synthetic Sedan', vehicleNumber: 'SYNTHETIC-001', canonicalRegistration: 'SYNTHETIC-001', vehicleType: 'sedan', categoryKey: 'sedan', seatCapacity: 4, vehicleStatus: 'inactive', adminApproval: 'pending' } },
    { collection: 'launchInvites', document: { ...base, _id: oid(701), partner, branch, city: 'Surat', serviceAreas: ['Surat'], status: 'invited', invitedBy: staff, reason: 'synthetic rehearsal invite', version: 0 } },
    { collection: 'commissionAgreements', document: { ...base, _id: oid(801), partner, bps: 500, agreementRef: 'synthetic-agreement-1', status: 'draft', author: staff, reason: 'synthetic rehearsal draft', effectiveFrom: '2027-01-01T00:00:00.000Z', version: 0 } },
  ];
}

// Pure guard evaluation. Returns { apply, reasons } — reasons non-empty
// means an --apply attempt must be refused before connecting.
function seedGuard(argv = [], env = {}) {
  const apply = argv.includes('--apply');
  const reasons = [];
  if (!apply) return { apply: false, reasons };
  if (env.TRIPZOVA_STAGING_SEED_CONFIRM !== CONFIRM_VALUE) {
    reasons.push('TRIPZOVA_STAGING_SEED_CONFIRM must be set to synthetic-only');
  }
  for (const r of productionRefusal(env)) reasons.push('production-looking environment: ' + r);
  if (!/\/tripzova_staging(?:[/?#]|$)/.test(env.MONGO_URI || '')) {
    reasons.push('MONGO_URI must name the tripzova_staging database');
  }
  try {
    require('../config/isolation').verify(env);
  } catch {
    reasons.push('isolation.verify() failed (isolated staging shape required)');
  }
  return { apply: true, reasons };
}

async function main(argv = process.argv.slice(2), env = process.env) {
  const unknown = argv.filter(a => !['--apply', '--json', '--help', '-h'].includes(a));
  if (unknown.length) {
    console.error('Unknown flag(s): ' + unknown.join(', ') + '. Supported: --apply, --json, --help');
    return 2;
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('Usage: node scripts/staging-seed.js [--json]           # dry-run (default, no connection)');
    console.log('       TRIPZOVA_STAGING_SEED_CONFIRM=synthetic-only node scripts/staging-seed.js --apply');
    return 0;
  }
  const docs = syntheticDocuments();
  const guard = seedGuard(argv, env);
  if (!guard.apply) {
    // Dry-run: print only. No mongoose require, no connection, no network.
    if (argv.includes('--json')) {
      console.log(JSON.stringify({ dryRun: true, wouldInsert: docs }, null, 2));
    } else {
      console.log('DRY-RUN: would insert ' + docs.length + ' synthetic documents (no connection made):');
      for (const { collection, document } of docs) {
        console.log('  ' + collection + ': ' + JSON.stringify(document));
      }
      console.log('To write (staging only): --apply plus TRIPZOVA_STAGING_SEED_CONFIRM=synthetic-only plus isolated staging env.');
    }
    return 0;
  }
  if (guard.reasons.length) {
    console.error('REFUSED: staging seed --apply blocked: ' + guard.reasons.join('; '));
    return 2;
  }
  // Fully guarded apply path (never exercised by the Tranche 5 workstream).
  // Idempotent upserts keyed by the deterministic synthetic _id.
  const mongoose = require('mongoose');
  await mongoose.connect(env.MONGO_URI);
  try {
    for (const { collection, document } of docs) {
      const { _id, ...rest } = document;
      await mongoose.connection.collection(collection).updateOne(
        { _id: new mongoose.Types.ObjectId(_id) },
        { $setOnInsert: { _id: new mongoose.Types.ObjectId(_id), ...rest } },
        { upsert: true }
      );
    }
    console.log('Inserted/verified ' + docs.length + ' synthetic staging documents.');
  } finally {
    await mongoose.disconnect();
  }
  return 0;
}

if (require.main === module) {
  main().then(code => process.exit(code), err => {
    console.error('staging seed failed: ' + (err && err.message));
    process.exit(1);
  });
}

module.exports = { syntheticDocuments, seedGuard, main, CONFIRM_VALUE };
