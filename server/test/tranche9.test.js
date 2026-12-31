'use strict';
/* Tranche 9 server contract tests: notification read state, server-side
 * filters (bookings/records/saved/help cases/reviews), help-case and
 * review-report idempotency, chatbot publish validation, partner analytics,
 * driver activity, and capped CSV exports. Follows the tranche6 harness:
 * in-memory replica set, real app, synthetic accounts only. No live
 * providers; payments/tours/coupons/rewards/scanner/photos stay fail-closed
 * and mandatory document types are not invented. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const M = require('../v2/models');
const { digest, secret } = require('../v2/core');
const User = require('../models/User');
const Booking = require('../models/Booking');
const oid = () => new mongoose.Types.ObjectId();
const iso = delta => new Date(Date.now() + delta).toISOString();
const car = oid();
const rates = { approved: true, depot: 'A', fixed: { 'one_way:A>B': 200000 }, minimumKm: 5, perKm: 1000, allowance: 0,
  tolls: 10000, parking: 5000, additional: 0, waitMinute: 100,
  rental: { base: 20000, minutes: 60, meters: 1000, extraKm: 100, extraMinute: 100 } };
const policy = { version: 'owner-test9', matrixVersion: 'fixture', validUntil: iso(864000000), confirmation: 'request',
  cashEnabled: true, quoteSec: 600, holdSec: 300, responseSec: 30, contactSec: 600, dutySec: 28800, restSec: 1800,
  turnaroundSec: 60, commissionBps: 500, pinAttempts: 3,
  cancellation: [{ minSec: 0, feePaise: 500 }, { minSec: 3600, feePaise: 0 }],
  ownerPolicy: { fare: { gst: { rateBps: 500 } } },
  rates: { [car]: rates }, routes: { 'A>B': { seconds: 2, meters: 2000 }, 'B>A': { seconds: 10, meters: 4000 } } };

test('tranche9 DB flow: notifications, filters, idempotency, chatbot, analytics, exports', { timeout: 180000 }, async t => {
  const replica = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1' } });
  let server;
  t.after(async () => { server?.close(); await mongoose.disconnect(); await replica.stop(); });
  for (const k of Object.keys(process.env)) if (/^(GOOGLE_|MSG91_|SMTP_|CLOUDINARY_)/.test(k)) delete process.env[k];
  const uri = replica.getUri('tripzova_fixture');
  Object.assign(process.env, { NODE_ENV: 'test', CLIENT_URL: 'http://localhost:5173', MONGO_URI: uri, JWT_SECRET: secret(),
    TRIPZOVA_INVENTORY: 'v2', TRIPZOVA_POLICY_JSON: JSON.stringify(policy),
    TRIPZOVA_DOCUMENT_POLICY_JSON: JSON.stringify({ required: { commercial: ['fixture-doc'], vehicle: ['fixture-doc'], driver: ['fixture-doc'] } }) });
  const app = require('../app')();
  await mongoose.connect(uri);
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));
  server = app.listen(0, '127.0.0.1'); await require('node:events').once(server, 'listening');

  const accounts = {};
  const defs = { owner: 'partner', other: 'partner', a: 'customer', b: 'customer', pilot: 'driver', content: 'admin' };
  for (const [alias, role] of Object.entries(defs)) {
    accounts[alias] = await User.create({ email: alias + '@example.invalid', password: 'unused', firstName: 'Test',
      lastName: alias, role, phoneVerified: true, phone: '91' + String(Object.keys(accounts).length + 9500000000),
      partnerStatus: role === 'partner' ? 'approved' : 'not_applicable' });
    const access = secret();
    await M.Session.create({ access: digest(access), refresh: secret(), user: accounts[alias]._id,
      authVersion: accounts[alias].authVersion, accessUntil: iso(3600000), expiresAt: iso(3600000),
      staffUntil: role === 'admin' ? iso(3600000) : undefined });
    accounts[alias].cookie = 'tz_access=' + access;
  }
  await M.StaffAccess.create({ user: accounts.content._id, scopes: ['content', 'operations'] });
  const driverProfile = await M.DriverProfile.create({ user: accounts.pilot._id, status: 'approved',
    documentsUntil: iso(864000000), verifiedPersonRef: 'fixture9-a' });
  const profile = await mongoose.model('PartnerProfile').create({ user: accounts.owner._id, businessName: 'Fixture Travels', displayName: 'Fixture Travels' });
  const branch = await M.Branch.create({ profile: profile._id, branchCode: 'SURAT-1', timezone: 'Asia/Kolkata', status: 'active' });
  await M.Membership.create({ user: accounts.owner._id, branch: branch._id, roles: ['owner'], status: 'active' });

  async function raw(who, path, { method, body, headers = {} } = {}) {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/api/v2/' + path, {
      method: method || (body ? 'POST' : 'GET'),
      headers: { 'x-forwarded-for': '127.0.9.' + (Object.keys(accounts).indexOf(who) + 2),
        origin: process.env.CLIENT_URL, cookie: accounts[who].cookie,
        ...(body ? { 'content-type': 'application/json' } : {}),
        'idempotency-key': 't9-' + Math.random().toString(36).slice(2) + Date.now(), ...headers },
      body: body ? JSON.stringify(body) : undefined });
    return r;
  }
  async function call(who, path, opts = {}, status = 200) {
    const r = await raw(who, path, opts);
    const data = await r.json();
    assert.equal(r.status, status, path + ' ' + (data.code || ''));
    return data;
  }
  const api = (who, path, body, status) => call(who, path, { body }, status);

  const mkBooking = (n, extra) => Booking.create({ bookingNumber: n, customer: accounts.a._id,
    partner: accounts.owner._id, branch: branch._id, vehicle: car, serviceType: 'ride', serviceName: 'fixture',
    travelDate: new Date(), pickupAt: new Date(), activeQuote: oid(), duePaise: 200000, collectedPaise: 150000,
    policySnapshot: { ownerPolicy: { version: 'fixture' } }, ...extra });
  const done = await mkBooking('T9-DONE1', { state: 'completed' });
  await mkBooking('T9-CANC1', { state: 'cancelled', collectedPaise: 0 });
  await mkBooking('T9-OPEN1', { state: 'confirmed', collectedPaise: 0 });
  await mkBooking('T9-OTHER', { state: 'completed', partner: accounts.other._id, branch: oid() });
  await M.Posting.create({ booking: done._id, partner: accounts.owner._id, sequence: 1, kind: 'earnings', amountPaise: 190000 });
  await M.Assignment.create({ booking: done._id, leg: 0, driver: driverProfile._id, vehicle: car,
    generation: 1, active: false, state: 'completed' });
  await M.Assignment.create({ booking: oid(), leg: 0, driver: driverProfile._id, vehicle: car,
    generation: 1, active: true, state: 'offered', deadline: new Date(Date.now() + 60000) });

  await t.test('notifications: unread filter/count, idempotent mark-read and read-all, ownership', async () => {
    const n1 = await M.Notification.create({ recipient: accounts.a._id, event: 'e1', type: '/bookings/confirmed', target: String(done._id), message: 'Confirmed' });
    await M.Notification.create({ recipient: accounts.a._id, event: 'e2', type: '/bookings/cancelled', message: 'Cancelled' });
    await M.Notification.create({ recipient: accounts.a._id, event: 'e3', type: 'notice', message: 'Old', readAt: new Date() });
    await M.Notification.create({ recipient: accounts.b._id, event: 'e4', type: 'notice', message: 'Not yours' });

    const all = await api('a', 'notifications?limit=50');
    assert.equal(all.items.length, 3);
    assert.equal(all.unreadCount, 2);
    const unread = await api('a', 'notifications?unread=1');
    assert.equal(unread.items.length, 2);
    assert.ok(unread.items.every(i => !i.readAt));
    const typed = await api('a', 'notifications?type=' + encodeURIComponent('/bookings/confirmed'));
    assert.equal(typed.items.length, 1);
    await api('a', 'notifications?unread=yes', undefined, 422);
    await api('a', 'notifications?bogus=1', undefined, 422);

    const marked = await api('a', 'notifications/' + n1._id + '/read', {});
    assert.equal(marked.read, true);
    assert.equal(marked.unreadCount, 1);
    const replay = await api('a', 'notifications/' + n1._id + '/read', {});
    assert.equal(replay.readAt, marked.readAt, 'replay must not move readAt');
    assert.equal(replay.unreadCount, 1);
    await api('b', 'notifications/' + n1._id + '/read', {}, 404);
    const allRead = await api('a', 'notifications/read-all', {});
    assert.equal(allRead.marked, 1);
    assert.equal(allRead.unreadCount, 0);
    const again = await api('a', 'notifications/read-all', {});
    assert.equal(again.marked, 0);
    assert.equal((await api('b', 'notifications')).unreadCount, 1, 'other recipient untouched');
  });

  await t.test('server-side filters: bookings state, records state/search, saved kind, help-case status/kind', async () => {
    const completed = await api('a', 'bookings?state=completed');
    assert.ok(completed.items.length >= 2 && completed.items.every(i => i.state === 'completed'));
    const grouped = await api('a', 'bookings?state=cancelled,rejected,expired');
    assert.deepEqual(grouped.items.map(i => i.bookingNumber), ['T9-CANC1']);
    await api('a', 'bookings?state=bogus', undefined, 422);
    await api('a', 'bookings?state=', undefined, 422);

    const searched = await api('a', 'me/records?search=T9-DO');
    assert.deepEqual(searched.rows.map(r => r.bookingNumber), ['T9-DONE1']);
    const byState = await api('a', 'me/records?state=cancelled');
    assert.deepEqual(byState.rows.map(r => r.bookingNumber), ['T9-CANC1']);
    await api('a', 'me/records?search=' + encodeURIComponent('T9.*'), undefined, 422);
    await api('a', 'me/records?state=bogus', undefined, 422);
    assert.equal((await api('b', 'me/records?search=T9')).rows.length, 0, 'records stay owner-scoped');

    await M.SavedItem.create({ owner: accounts.a._id, kind: 'home', key: 'home', label: 'home', places: ['A'] });
    await M.SavedItem.create({ owner: accounts.a._id, kind: 'recent', key: 'a', label: 'A', places: ['A'] });
    assert.equal((await api('a', 'me/saved?kind=home')).rows.length, 1);
    assert.equal((await api('a', 'me/saved')).rows.length, 2);
    await api('a', 'me/saved?kind=bogus', undefined, 422);
  });

  await t.test('help-case creation idempotency and list filters', async () => {
    const body = { kind: 'support', category: 'Complaint', message: 'Fixture complaint' };
    const first = await call('a', 'help/cases', { body, headers: { 'idempotency-key': 't9-case-key-1' } }, 201);
    const replay = await call('a', 'help/cases', { body, headers: { 'idempotency-key': 't9-case-key-1' } });
    assert.equal(replay._id, first._id);
    assert.equal(replay.replayed, true);
    assert.equal(await M.HelpCase.countDocuments({ owner: accounts.a._id }), 1);
    const reused = await call('a', 'help/cases',
      { body: { ...body, message: 'Different' }, headers: { 'idempotency-key': 't9-case-key-1' } }, 409);
    assert.equal(reused.code, 'KEY_REUSED');
    await call('a', 'help/cases', { body, headers: { 'idempotency-key': 'bad key!' } }, 422);
    // No key still works and creates a distinct case.
    await api('a', 'help/cases', { kind: 'support', category: 'General', message: 'Second' }, 201);

    assert.equal((await api('a', 'help/cases?status=open')).rows.length, 2);
    assert.equal((await api('a', 'help/cases?status=resolved')).rows.length, 0);
    assert.equal((await api('a', 'help/cases?kind=safety')).rows.length, 0);
    await api('a', 'help/cases?status=bogus', undefined, 422);
    await api('a', 'help/cases?bogus=1', undefined, 422);
    const listed = await api('a', 'help/cases');
    assert.ok(!JSON.stringify(listed).includes('t9-case-key-1'), 'idempotency key never projected');
  });

  await t.test('reviews: inbox status filter + summary, report replay, duplicate review code', async () => {
    const published = await M.RideReview.create({ booking: done._id, customer: accounts.a._id,
      partner: accounts.owner._id, vehicle: car, rating: 5, body: 'Great', status: 'published' });
    await M.RideReview.create({ booking: oid(), customer: accounts.b._id,
      partner: accounts.owner._id, vehicle: car, rating: 3, body: 'Pending', status: 'pending' });

    const partnerInbox = await api('owner', 'reviews/inbox');
    assert.equal(partnerInbox.rows.length, 1);
    assert.equal(partnerInbox.summary.published.count, 1);
    assert.equal(partnerInbox.summary.published.average, 5);
    await api('owner', 'reviews/inbox?status=pending', undefined, 403);
    const adminPending = await api('content', 'reviews/inbox?status=pending');
    assert.equal(adminPending.rows.length, 1);
    assert.equal(adminPending.summary.byStatus.pending, 1);
    assert.equal(adminPending.summary.byStatus.published, 1);
    await api('content', 'reviews/inbox?status=bogus', undefined, 422);

    const report = await api('b', 'reviews/' + published._id + '/report', { reason: 'Fixture report' });
    assert.deepEqual(report, { reported: true, alreadyReported: false });
    const reportReplay = await api('b', 'reviews/' + published._id + '/report', { reason: 'Again' });
    assert.deepEqual(reportReplay, { reported: true, alreadyReported: true });
    assert.equal(await M.ReviewReport.countDocuments({ review: published._id }), 1);

    const duplicate = await api('a', 'me/trips/' + done._id + '/review', { rating: 4, body: 'Second review' }, 409);
    assert.equal(duplicate.code, 'REVIEW_EXISTS');
  });

  await t.test('chatbot publish validation: dead end and duplicate siblings blocked, draft allowed', async () => {
    const node = (id, question, answer, extra = {}) =>
      ({ id, parent: '', question, answer, roles: ['customer'], enabled: true, archived: false, ...extra });
    const menu = nodes => ({ greeting: 'Hello', fallback: 'Sorry', escalate: true, nodes });

    const deadEnd = menu([node('a', 'Fares?', '')]);
    const draft = await api('content', 'control/menu', { revision: 0, publish: false, menu: deadEnd });
    assert.equal(draft.revision, 1, 'unfinished draft saves');
    const blocked = await api('content', 'control/menu', { revision: 1, publish: true, menu: deadEnd }, 422);
    assert.equal(blocked.code, 'MENU_DEAD_END');

    const duplicate = menu([node('a', 'Fares?', 'From 100'), node('b', ' fares? ', 'From 200')]);
    const dupBlocked = await api('content', 'control/menu', { revision: 1, publish: true, menu: duplicate }, 422);
    assert.equal(dupBlocked.code, 'MENU_DUPLICATE_QUESTION');

    // A parent with no answer is fine when it has visible follow-ups.
    const tree = menu([node('a', 'Fares?', ''), node('b', 'Airport?', 'From 500', { parent: 'a' })]);
    const publishedMenu = await api('content', 'control/menu', { revision: 1, publish: true, menu: tree });
    assert.equal(publishedMenu.revision, 2);
    const live = await api('a', 'help/menu');
    assert.equal(live.nodes.length, 2);
  });

  await t.test('partner analytics and driver activity aggregates stay scoped and honest', async () => {
    const analytics = await api('owner', 'partner/analytics?months=3');
    assert.equal(analytics.timezone, 'Asia/Kolkata');
    assert.equal(analytics.months.length, 3);
    const current = analytics.months.at(-1);
    assert.equal(current.bookings, 3, 'other partner booking excluded');
    assert.equal(current.completed, 1);
    assert.equal(current.cancelled, 1);
    assert.equal(current.grossCompletedPaise, 200000);
    assert.equal(current.collectedPaise, 150000);
    assert.equal(current.outstandingPaise, 50000 + 200000, 'completed remainder + open booking; cancelled excluded');
    assert.equal(analytics.rating.count, 1);
    await api('owner', 'partner/analytics?months=13', undefined, 422);
    await api('a', 'partner/analytics', undefined, 403);

    const activity = await api('pilot', 'driver/activity?months=2');
    assert.equal(activity.payroll, false);
    assert.match(activity.note, /not calculated/);
    assert.equal(activity.totals.assignments, 2);
    assert.equal(activity.totals.completed, 1);
    await api('a', 'driver/activity', undefined, 403);
  });

  await t.test('CSV exports: own records and partner statements, capped and audited', async () => {
    const records = await raw('a', 'me/records?csv=1&state=completed');
    assert.equal(records.status, 200);
    assert.match(records.headers.get('content-type'), /text\/csv/);
    const recordsText = await records.text();
    assert.ok(recordsText.startsWith('bookingNumber,state,duePaise,collectedPaise,createdAt'));
    assert.ok(recordsText.includes('T9-DONE1'));
    assert.ok(!recordsText.includes('T9-CANC1'));
    await api('a', 'me/records?csv=2', undefined, 422);

    const statements = await raw('owner', 'partner/statements?csv=1');
    assert.equal(statements.status, 200);
    const statementsText = await statements.text();
    assert.ok(statementsText.startsWith('id,booking,kind,amountPaise,createdAt'));
    assert.ok(statementsText.includes('earnings,190000'));
    await api('owner', 'partner/statements?csv=1&limit=5', undefined, 422);
    await api('a', 'partner/statements?csv=1', undefined, 403);

    assert.ok(await M.AuditLog.exists({ actor: accounts.a._id, action: 'export.records' }));
    assert.ok(await M.AuditLog.exists({ actor: accounts.owner._id, action: 'export.partner-statements' }));
  });
});
