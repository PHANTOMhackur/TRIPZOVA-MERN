'use strict';
/* Tranche 12: one-command local demo seed. Guards refuse production /
 * non-local targets before connecting; dry-run connects to nothing; the
 * in-memory smoke seeds via the real main() apply path, then logs in as
 * customer/partner/driver/admin and runs booking + demo payment flows.
 * All identities are .invalid demo accounts; no network beyond loopback. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const seed = require('../scripts/demo-seed');
const isolation = require('../config/isolation');

test('guard: local demo targets accepted, everything else refused', () => {
  assert.equal(seed.demoGuard({}).ok, true); // defaults to tripzova_demo on 127.0.0.1
  assert.equal(seed.demoGuard({}).db, 'tripzova_demo');
  for (const env of [
    { MONGO_URI: 'mongodb://localhost:27017/tripzova_demo' },
    { MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_development?replicaSet=tz_development', NODE_ENV: 'development' },
    { MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_fixture?replicaSet=tz_fixture', NODE_ENV: 'test' },
  ]) assert.equal(seed.demoGuard(env).ok, true, JSON.stringify(env));

  const refused = [
    { NODE_ENV: 'production' },
    { TRIPZOVA_DEPLOYMENT: 'production' },
    { VERCEL_ENV: 'production' },
    { NODE_ENV: 'staging', MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_demo?replicaSet=tz_demo' },
    { MONGO_URI: 'mongodb+srv://cluster.example.invalid/tripzova_demo' },
    { MONGO_URI: 'mongodb://db.example.invalid:27017/tripzova_demo' },
    { MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova' },
    { MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_prod' },
    { MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_staging?replicaSet=tz_staging' },
    { MONGO_URI: 'mongodb://127.0.0.1:27017/otherdb' },
    { CLIENT_URL: 'https://tripzova.in' },
    { CLIENT_URL: 'https://example.invalid' },
    { GOOGLE_CLIENT_ID: 'x' },
    { SMTP_HOST: 'smtp.example.invalid' },
    { TRIPZOVA_PAYMENT_MODE: 'live' },
    { RAZORPAY_KEY_ID: 'rzp_live_fixture' },
    { MONGO_URI: 'not-a-uri' },
  ];
  for (const env of refused) {
    const guard = seed.demoGuard(env);
    assert.equal(guard.ok, false, JSON.stringify(env));
    assert.ok(guard.reasons.length, JSON.stringify(env));
    // Refusal reasons never echo env values.
    for (const value of Object.values(env)) {
      if (value.length > 12) assert.ok(!guard.reasons.join(' ').includes(value), value);
    }
  }
});

test('isolation: development may boot the strict local demo shape only', () => {
  const base = { NODE_ENV: 'development', TRIPZOVA_DEPLOYMENT: 'development', CLIENT_URL: 'http://localhost:5173' };
  isolation.verify({ ...base, MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_demo?replicaSet=tz_demo' });
  isolation.verify({ ...base, MONGO_URI: 'mongodb://127.0.0.1:27017/tripzova_development?replicaSet=tz_development' });
  for (const uri of [
    'mongodb://127.0.0.1:27017/tripzova_demo',
    'mongodb://127.0.0.1:27017/tripzova_demo?replicaSet=tz_development',
    'mongodb://example.invalid:27017/tripzova_demo?replicaSet=tz_demo',
    'mongodb+srv://cluster.example.invalid/tripzova_demo',
  ]) assert.throws(() => isolation.verify({ ...base, MONGO_URI: uri }), uri);
  assert.equal(isolation.knownLiveTarget({ MONGO_URI: seed.DEFAULT_MONGO_URI }), false);
});

test('dry-run: prints documents, connects to nothing, redacts the hash', async () => {
  assert.equal(mongoose.connection.readyState, 0);
  const lines = [];
  const original = console.log;
  console.log = (...args) => lines.push(args.join(' '));
  try {
    assert.equal(await seed.main(['--dry-run', '--json'], {}), 0);
  } finally { console.log = original; }
  assert.equal(mongoose.connection.readyState, 0);
  const out = JSON.parse(lines.join('\n'));
  assert.equal(out.dryRun, true);
  assert.equal(out.db, 'tripzova_demo');
  assert.ok(out.wouldUpsert.length >= 60);
  assert.ok(!lines.join('\n').includes('$2'), 'no bcrypt hash in dry-run output');
  assert.equal(await seed.main(['--nope'], {}), 2);
  assert.equal(await seed.main([], { NODE_ENV: 'production' }), 2);
  assert.equal(mongoose.connection.readyState, 0);
});

test('document shapes: working demo accounts, Surat fleet, fares, sample booking', async () => {
  const hash = await bcrypt.hash(seed.DEMO_PASSWORD, 4);
  const docs = seed.demoDocuments(new Date(), hash);
  const byCollection = name => docs.filter(d => d.collection === name).map(d => d.document);
  const users = byCollection('users');
  assert.deepEqual(users.map(u => u.role).sort(), ['admin', 'customer', 'driver', 'partner']);
  for (const u of users) {
    assert.match(u.email, /@example\.invalid$/);
    assert.equal(u.accountStatus, 'active');
    assert.equal(u.authProvider, 'local');
    assert.ok(await bcrypt.compare(seed.DEMO_PASSWORD, u.password));
  }
  assert.equal(users.find(u => u.role === 'partner').partnerStatus, 'approved');
  const [branch] = byCollection('branches');
  assert.equal(branch.status, 'active');
  assert.deepEqual(branch.zones, ['Surat']);
  const vehicles = byCollection('vehicles');
  assert.equal(vehicles.length, 2);
  for (const v of vehicles) {
    assert.equal(v.vehicleStatus, 'active');
    assert.equal(v.adminApproval, 'approved');
    assert.equal(v.availabilityStatus, 'available');
    assert.ok(v.documentsUntil > new Date());
    assert.equal(v.branch, branch._id);
  }
  // Demo-labelled clearance: approved reviews + demo-document evidence.
  const reviews = byCollection('operationsreviews');
  assert.deepEqual(reviews.map(r => r.kind).sort(), ['commercial', 'driver', 'vehicle', 'vehicle']);
  assert.ok(reviews.every(r => r.status === 'approved' && r.details.demo === true));
  const evidence = byCollection('privateEvidence');
  assert.ok(evidence.every(e => e.docType === seed.DEMO_DOC_TYPE && e.status === 'clean' && e.decision === 'approved'));
  assert.equal(byCollection('launchInvites')[0].status, 'approved');
  assert.equal(byCollection('commissionAgreements')[0].bps, 500);
  const [staff] = byCollection('staffAccess');
  assert.deepEqual([...staff.scopes].sort(), [...seed.STAFF_SCOPES].sort());
  assert.equal(staff.codeDigests.length, 1);
  assert.ok(!JSON.stringify(staff).includes(seed.DEMO_RECOVERY_CODE), 'recovery code stored only as digest');
  assert.equal(byCollection('shifts').length, 30);
  // Fares: published demo policy validates and prices both vehicles.
  const policy = seed.demoPolicy();
  require('../v2/policies').validate(structuredClone(policy));
  assert.deepEqual(Object.keys(policy.rates).sort(), vehicles.map(v => v._id).sort());
  assert.ok(policy.routes['surat-station>vesu'] && policy.routes['vesu>surat-station']);
  assert.equal(policy.commissionBps, 500);
  const [revision] = byCollection('policyRevisions');
  assert.equal(revision.stage, 'published');
  assert.equal(revision.policy.version, policy.version);
  const [booking] = byCollection('bookings');
  assert.equal(booking.bookingNumber, 'DEMO-0001');
  assert.equal(booking.state, 'assigned');
  assert.ok(booking.duePaise > 0 && booking.pickupAt > new Date());
  assert.equal(byCollection('assignments')[0].state, 'offered');
  assert.equal(byCollection('commitments').length, 2);
});

test('tranche12 DB smoke: seed, logins, booking, demo payment, admin elevation', { timeout: 180000 }, async t => {
  const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
  const replica = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1' } });
  let server;
  t.after(async () => { server?.close(); await mongoose.disconnect(); await replica.stop(); });
  const uri = replica.getUri('tripzova_fixture');
  // One-command apply path (guard + connect + upserts + disconnect).
  assert.equal(await seed.main([], { MONGO_URI: uri, NODE_ENV: 'test' }), 0);

  for (const k of Object.keys(process.env)) {
    if (/^(GOOGLE_|MSG91_|SMTP_|CLOUDINARY_|RAZORPAY_|TRIPZOVA_)/.test(k)) delete process.env[k];
  }
  const { secret } = require('../v2/core');
  Object.assign(process.env, {
    NODE_ENV: 'test', CLIENT_URL: 'http://localhost:5173', MONGO_URI: uri, JWT_SECRET: secret(),
    TRIPZOVA_INVENTORY: 'v2', TRIPZOVA_POLICY_JSON: JSON.stringify(seed.demoPolicy()),
    TRIPZOVA_DOCUMENT_POLICY_JSON: JSON.stringify(seed.DOCUMENT_POLICY),
    TRIPZOVA_PAYMENT_MODE: 'demo',
  });
  const app = require('../app')();
  await mongoose.connect(uri);
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));
  server = app.listen(0, '127.0.0.1');
  await require('node:events').once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  let seq = 0;
  async function call(cookie, path, body, status = 200) {
    const r = await fetch(base + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        origin: process.env.CLIENT_URL, 'x-forwarded-for': '127.0.12.' + (++seq % 200 + 2),
        ...(cookie ? { cookie } : {}),
        ...(body ? { 'content-type': 'application/json', 'idempotency-key': 't12-' + seq + '-' + path.replace(/[^\w-]/g, '-') } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json().catch(() => ({}));
    assert.equal(r.status, status, path + ' ' + (data.code || ''));
    return { data, cookies: r.headers.getSetCookie ? r.headers.getSetCookie() : [] };
  }
  async function login(role) {
    const account = seed.ACCOUNTS.find(a => a.role === role);
    const { data, cookies } = await call(null, 'auth/login',
      { email: account.email, password: seed.DEMO_PASSWORD });
    assert.equal(data.user.role, role);
    const access = cookies.find(c => c.startsWith('tz_access='));
    assert.ok(access, role + ' session cookie');
    return access.split(';')[0];
  }
  const customer = await login('customer');
  const partner = await login('partner');
  const driver = await login('driver');
  const admin = await login('admin');

  // Seeded sample booking is visible to its customer; partner sees the fleet.
  const sample = (await call(customer, 'v2/bookings/' + seed.IDS.booking)).data;
  assert.equal(sample.state, 'assigned');
  const ops = (await call(partner, 'v2/operations')).data;
  assert.equal(ops.fleet.length, 2);
  assert.ok(ops.bookings.some(b => b.bookingNumber === 'DEMO-0001'));

  // Fresh booking: offers -> quote -> hold -> book -> accept -> assign.
  const pickup = new Date(Date.now() + 3 * 86400000);
  pickup.setUTCHours(4, 30, 0, 0); // 10:00 IST, inside the seeded shift
  const journey = {
    from: 'surat-station', to: 'vesu', riders: 2, bags: 1, kind: 'category', key: 'sedan',
    timing: 'scheduled', trip: 'one_way', pickupAt: pickup.toISOString(),
  };
  const offers = (await call(customer, 'v2/offers?' + new URLSearchParams(
    Object.fromEntries(Object.entries(journey).map(([k, v]) => [k, String(v)]))))).data;
  assert.ok(offers.items.some(i => String(i.vehicleId) === seed.IDS.sedan), 'demo sedan offered');
  const quote = (await call(customer, 'v2/quotes', { ...journey, vehicleId: seed.IDS.sedan })).data;
  assert.ok(quote.totalPaise > 0);
  const hold = (await call(customer, 'v2/holds', { quoteId: quote.id })).data;
  let booking = (await call(customer, 'v2/bookings', { holdId: hold.id })).data;
  assert.equal(booking.state, 'requested');
  booking = (await call(partner, 'v2/bookings/' + booking.id + '/accept',
    { expectedVersion: booking.version })).data;
  assert.equal(booking.state, 'confirmed');
  booking = (await call(partner, 'v2/bookings/' + booking.id + '/assign',
    { expectedVersion: booking.version, driverId: seed.IDS.driverProfile })).data;
  assert.equal(booking.state, 'assigned');
  booking = (await call(driver, 'v2/bookings/' + booking.id + '/driver-accept',
    { expectedVersion: booking.version })).data;
  const assignments = (await call(driver, 'v2/driver/assignments')).data;
  assert.ok(JSON.stringify(assignments).includes(booking.id));

  // Demo advance payment (20%, no real money).
  const order = (await call(customer, 'v2/payments/bookings/' + booking.id + '/order',
    { kind: 'advance' }, 201)).data;
  assert.match(order.attempt.orderId, /^demo_order_/);
  const paid = (await call(customer, 'v2/payments/demo/complete',
    { orderId: order.attempt.orderId, outcome: 'success' })).data;
  assert.equal(paid.attempt.status, 'paid');
  const payments = (await call(customer, 'v2/payments/bookings/' + booking.id)).data;
  assert.equal(payments.paymentStatus, 'partially_paid');
  assert.ok(payments.onlinePaidPaise > 0);

  // Admin: seeded scopes + single-use recovery-code elevation.
  const me = (await call(admin, 'v2/control/me')).data;
  assert.deepEqual([...me.scopes].sort(), [...seed.STAFF_SCOPES].sort());
  const verified = (await call(admin, 'v2/control/verify', { code: seed.DEMO_RECOVERY_CODE })).data;
  assert.ok(verified.staffUntil);
  const settings = (await call(admin, 'v2/control/settings')).data;
  assert.equal(settings.published.version, 'demo-2026-v1');

  // Idempotent re-seed: nothing new inserted, counts stable, recovery
  // code restored (it was consumed above).
  const user = await mongoose.connection.collection('users')
    .findOne({ _id: new mongoose.Types.ObjectId(seed.IDS.customer) });
  const again = await seed.applySeed(mongoose.connection,
    seed.demoDocuments(new Date(), user.password));
  assert.equal(again.upserted, 0);
  const counts = {};
  for (const name of ['users', 'vehicles', 'bookings', 'policyRevisions', 'shifts']) {
    counts[name] = await mongoose.connection.collection(name).countDocuments(
      name === 'bookings' ? { bookingNumber: 'DEMO-0001' } : {});
  }
  assert.deepEqual(counts, { users: 4, vehicles: 2, bookings: 1, policyRevisions: 1, shifts: 30 });
  const staff = await mongoose.connection.collection('staffAccess')
    .findOne({ _id: new mongoose.Types.ObjectId(seed.IDS.staffAccess) });
  assert.equal(staff.codeDigests.length, 1);
});
