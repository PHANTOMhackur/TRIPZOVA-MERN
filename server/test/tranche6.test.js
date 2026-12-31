'use strict';
/* Tranche 6 server contract tests: refund-reversal reads, status history,
 * derived settlement status, partner dispute/payment-status/review reads,
 * declared-work idempotency + edit/delete, pure-read launch metrics with
 * explicit assess, and freeze history. Follows the tranche4 harness:
 * in-memory replica set, real app, synthetic accounts only. No live
 * providers; payments/tours/coupons/rewards stay fail-closed. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const M = require('../v2/models');
const owner = require('../v2/ownerPolicy');
const { digest, secret } = require('../v2/core');
const User = require('../models/User');
const Booking = require('../models/Booking');
const oid = () => new mongoose.Types.ObjectId();
const iso = delta => new Date(Date.now() + delta).toISOString();
const car = oid();
const rates = { approved: true, depot: 'A', fixed: { 'one_way:A>B': 200000 }, minimumKm: 5, perKm: 1000, allowance: 0,
  tolls: 10000, parking: 5000, additional: 0, waitMinute: 100,
  rental: { base: 20000, minutes: 60, meters: 1000, extraKm: 100, extraMinute: 100 } };
const policy = { version: 'owner-test6', matrixVersion: 'fixture', validUntil: iso(864000000), confirmation: 'request',
  cashEnabled: true, quoteSec: 600, holdSec: 300, responseSec: 30, contactSec: 600, dutySec: 28800, restSec: 1800,
  turnaroundSec: 60, commissionBps: 500, pinAttempts: 3,
  cancellation: [{ minSec: 0, feePaise: 500 }, { minSec: 3600, feePaise: 0 }],
  ownerPolicy: { fare: { gst: { rateBps: 500 } } },
  rates: { [car]: rates }, routes: { 'A>B': { seconds: 2, meters: 2000 }, 'B>A': { seconds: 10, meters: 4000 } } };

test('tranche6 DB flow: reversals, history, settlements, partner reads, declared work, launch', { timeout: 180000 }, async t => {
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
  const defs = { owner: 'partner', other: 'partner', a: 'customer', pilot: 'driver', pilot2: 'driver',
    finA: 'admin', finB: 'admin', opsOnly: 'admin', noMfa: 'admin' };
  for (const [alias, role] of Object.entries(defs)) {
    accounts[alias] = await User.create({ email: alias + '@example.invalid', password: 'unused', firstName: 'Test',
      lastName: alias, role, phoneVerified: true, phone: '91' + String(Object.keys(accounts).length + 9400000000),
      partnerStatus: role === 'partner' ? 'approved' : 'not_applicable' });
    const access = secret();
    await M.Session.create({ access: digest(access), refresh: secret(), user: accounts[alias]._id,
      authVersion: accounts[alias].authVersion, accessUntil: iso(3600000), expiresAt: iso(3600000),
      // noMfa deliberately has no scoped-MFA elevation.
      staffUntil: role === 'admin' && alias !== 'noMfa' ? iso(3600000) : undefined });
    accounts[alias].cookie = 'tz_access=' + access;
  }
  await M.StaffAccess.create({ user: accounts.finA._id, scopes: ['finance', 'operations'] });
  await M.StaffAccess.create({ user: accounts.finB._id, scopes: ['finance', 'operations'] });
  await M.StaffAccess.create({ user: accounts.opsOnly._id, scopes: ['operations'] });
  await M.StaffAccess.create({ user: accounts.noMfa._id, scopes: ['finance'] });
  await M.DriverProfile.create({ user: accounts.pilot._id, status: 'approved', documentsUntil: iso(864000000), verifiedPersonRef: 'fixture6-a' });
  await M.DriverProfile.create({ user: accounts.pilot2._id, status: 'approved', documentsUntil: iso(864000000), verifiedPersonRef: 'fixture6-b' });

  async function call(who, path, { method, body } = {}, status = 200) {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/api/v2/' + path, {
      method: method || (body ? 'POST' : 'GET'),
      headers: { 'x-forwarded-for': '127.0.3.' + (Object.keys(accounts).indexOf(who) + 2),
        origin: process.env.CLIENT_URL, cookie: accounts[who].cookie,
        ...(body ? { 'content-type': 'application/json' } : {}),
        'idempotency-key': 't6-' + Math.random().toString(36).slice(2) + Date.now() },
      body: body ? JSON.stringify(body) : undefined });
    const data = await r.json();
    assert.equal(r.status, status, path + ' ' + (data.code || ''));
    return data;
  }
  const api = (who, path, body, status) => call(who, path, { body }, status);

  // Fixtures: two bookings, reversal rows, stale settlement statements.
  const booking1 = await Booking.create({ bookingNumber: 'T6-B1', customer: accounts.a._id,
    partner: accounts.owner._id, serviceType: 'ride', serviceName: 'fixture', travelDate: new Date(),
    state: 'assigned', activeQuote: oid(), duePaise: 200000, policySnapshot: { ownerPolicy: { version: 'fixture' } } });
  const booking2 = await Booking.create({ bookingNumber: 'T6-B2', customer: accounts.a._id,
    partner: accounts.other._id, serviceType: 'ride', serviceName: 'fixture', travelDate: new Date(),
    state: 'assigned', activeQuote: oid(), duePaise: 100000, policySnapshot: { ownerPolicy: { version: 'fixture' } } });
  const reversal1 = await M.RefundReversal.create({ booking: booking1._id, partner: accounts.owner._id,
    refundedEligiblePaise: 50000, commissionReversalPaise: 3750, adjustmentKey: 't6-reversal-0001',
    reason: 'partial refund approved', actor: accounts.finA._id });
  await M.RefundReversal.create({ booking: booking2._id, partner: accounts.other._id,
    refundedEligiblePaise: 20000, commissionReversalPaise: 1000, adjustmentKey: 't6-reversal-0002',
    reason: 'partial refund approved', actor: accounts.finA._id });
  async function staleStatement(daysAgo, amountDuePaise, paidPaise, status) {
    const w = owner.settlementWindow(Date.now() - daysAgo * 86400000);
    return M.SettlementStatement.create({ partner: accounts.owner._id, weekStart: w.weekStart,
      weekEnd: w.weekEnd, statementAt: w.statementAt, dueBy: w.dueBy, graceUntil: w.graceUntil,
      amountDuePaise, paidPaise, status });
  }
  const stale = await staleStatement(30, 5000, 1000, 'accruing'); // past grace, outstanding
  const disputeStmt = await staleStatement(14, 7000, 0, 'due');
  const rejectStmt = await staleStatement(21, 3000, 0, 'due');

  await t.test('refund-reversal list/detail, filters, scope and MFA denial', async () => {
    const list = await api('finA', 'control/refund-reversals');
    assert.equal(list.rows.length, 2);
    const row = list.rows.find(r => r._id === String(reversal1._id));
    assert.equal(row.booking, String(booking1._id));
    assert.equal(row.partner, String(accounts.owner._id));
    assert.equal(row.refundedEligiblePaise, 50000);
    assert.equal(row.commissionReversalPaise, 3750);
    assert.equal(row.status, 'recorded');
    assert.equal(row.reason, 'partial refund approved');
    assert.equal(row.actor, String(accounts.finA._id));
    assert.ok(row.createdAt && row.updatedAt);
    const byBooking = await api('finA', 'control/refund-reversals?booking=' + booking1._id);
    assert.equal(byBooking.rows.length, 1);
    assert.equal(byBooking.rows[0]._id, String(reversal1._id));
    const byPartner = await api('finA', 'control/refund-reversals?partner=' + accounts.other._id);
    assert.equal(byPartner.rows.length, 1);
    assert.equal(byPartner.rows[0].partner, String(accounts.other._id));
    await api('finA', 'control/refund-reversals?booking=not-an-id', undefined, 422);
    await api('finA', 'control/refund-reversals?partner=not-an-id', undefined, 422);
    const detail = await api('finA', 'control/refund-reversals/' + reversal1._id);
    assert.equal(detail._id, String(reversal1._id));
    assert.equal(detail.commissionReversalPaise, 3750);
    const missing = await api('finA', 'control/refund-reversals/' + oid(), undefined, 404);
    assert.equal(missing.code, 'NOT_FOUND');
    // Operations scope does not include finance; finance without MFA
    // elevation is refused; non-staff is refused.
    assert.equal((await api('opsOnly', 'control/refund-reversals', undefined, 403)).code, 'FORBIDDEN');
    assert.equal((await api('noMfa', 'control/refund-reversals', undefined, 403)).code, 'STAFF_FACTOR_REQUIRED');
    await api('a', 'control/refund-reversals', undefined, 403);
    await api('owner', 'control/refund-reversals/' + reversal1._id, undefined, 403);
  });

  await t.test('status history on agreement, review and invite; legacy rows default []', async () => {
    const agreement = await api('finA', 'control/commission-agreements',
      { partner: accounts.owner._id, bps: 650, agreementRef: 'AGR-T6-1', reason: 'partner agreement' }, 201);
    await api('finB', 'control/commission-agreements/' + agreement.id + '/decision',
      { action: 'approved', reason: 'verified' });
    // Pre-Tranche-6 row: no stored history field at all.
    await M.CommissionAgreement.collection.insertOne({ partner: accounts.other._id, bps: 600,
      agreementRef: 'AGR-T6-LEGACY', status: 'approved', author: accounts.finA._id,
      approver: accounts.finB._id, reason: 'legacy', effectiveFrom: new Date(), version: 1,
      createdAt: new Date(), updatedAt: new Date() });
    const agreements = await api('finA', 'control/commission-agreements');
    const mine = agreements.rows.find(r => r._id === agreement.id);
    assert.equal(mine.reason, 'verified');
    assert.ok(mine.updatedAt);
    assert.deepEqual(mine.history.map(h => h.status), ['draft', 'approved']);
    assert.equal(mine.history[0].actor, String(accounts.finA._id));
    assert.equal(mine.history[0].reason, 'partner agreement');
    assert.equal(mine.history[1].actor, String(accounts.finB._id));
    assert.ok(mine.history.every(h => h.at));
    const legacy = agreements.rows.find(r => r.agreementRef === 'AGR-T6-LEGACY');
    assert.deepEqual(legacy.history, []);

    const review = await api('a', 'bookings/' + booking1._id + '/cancellation-review',
      { kind: 'cancellation_exemption', exemption: 'valid_reason', reason: 'medical emergency' }, 201);
    await api('finA', 'control/cancellation-reviews/' + review.id + '/decision',
      { action: 'approved', reason: 'evidence checked' });
    const reviews = await api('finA', 'control/cancellation-reviews');
    const decided = reviews.rows.find(r => r._id === review.id);
    assert.equal(decided.requestedBy, String(accounts.a._id));
    assert.equal(decided.decidedBy, String(accounts.finA._id));
    assert.equal(decided.decisionReason, 'evidence checked');
    assert.ok(decided.updatedAt);
    assert.deepEqual(decided.history.map(h => h.status), ['pending', 'approved']);
    assert.equal(decided.history[0].reason, 'medical emergency');

    const invite = await api('finA', 'control/launch-invites',
      { partner: accounts.owner._id, city: 'Surat', serviceAreas: ['Surat'], reason: 'pilot' }, 201);
    await api('finB', 'control/launch-invites/' + invite.id + '/decision',
      { action: 'approved', reason: 'pilot approved' });
    const invites = await api('finA', 'control/launch-invites');
    const inv = invites.rows.find(r => r._id === invite.id);
    assert.equal(inv.reason, 'pilot approved');
    assert.ok(inv.updatedAt);
    assert.deepEqual(inv.history.map(h => h.status), ['invited', 'approved']);
    assert.equal(inv.history[0].actor, String(accounts.finA._id));
  });

  await t.test('settlement derived status corrects stale rows on both lists without DB write', async () => {
    const before = await M.SettlementStatement.findById(stale._id).lean();
    assert.equal(before.status, 'accruing');
    const control = await api('finA', 'control/settlements?partner=' + accounts.owner._id);
    const row = control.rows.find(r => r._id === String(stale._id));
    assert.equal(row.status, 'restricted');
    assert.equal(row.outstandingPaise, 4000);
    assert.equal(row.restrictNewBookings, true);
    assert.equal(row.honourExistingTrips, true);
    assert.equal(row.automaticBankDebit, false);
    assert.equal(row.disputeStatus, 'none');
    const partnerView = await api('owner', 'partner/settlements');
    const prow = partnerView.rows.find(r => r._id === String(stale._id));
    assert.equal(prow.status, 'restricted');
    assert.equal(prow.outstandingPaise, 4000);
    assert.equal(prow.restrictNewBookings, true);
    assert.equal(prow.disputeStatus, 'none');
    const after = await M.SettlementStatement.findById(stale._id).lean();
    assert.equal(after.status, 'accruing', 'GET must not write stored status');
    assert.equal(after.version, before.version);
    assert.equal(+after.updatedAt, +before.updatedAt);
  });

  await t.test('partner dispute raise + replay + staff decision sync (approved and rejected)', async () => {
    await api('other', 'partner/settlements/' + disputeStmt._id + '/dispute',
      { reason: 'not mine', key: 't6-dispute-other1' }, 403);
    await api('owner', 'partner/settlements/' + oid() + '/dispute',
      { reason: 'missing', key: 't6-dispute-miss01' }, 404);
    await api('owner', 'partner/settlements/' + disputeStmt._id + '/dispute',
      { reason: 'bad key', key: 'short' }, 422);
    const raised = await api('owner', 'partner/settlements/' + disputeStmt._id + '/dispute',
      { reason: 'cash already settled', key: 't6-dispute-00001' });
    assert.equal(raised.statement.disputeStatus, 'requested');
    assert.equal(raised.statement.disputeApproved, false);
    assert.equal(raised.statement.disputeReason, 'cash already settled');
    assert.equal(raised.statement.disputeRequestedBy, String(accounts.owner._id));
    assert.ok(raised.statement.disputeRequestedAt);
    assert.ok(await M.AuditLog.exists({ actor: accounts.owner._id,
      action: 'settlement.dispute.request:cash already settled', target: String(disputeStmt._id) }));
    const replay = await api('owner', 'partner/settlements/' + disputeStmt._id + '/dispute',
      { reason: 'cash already settled', key: 't6-dispute-00001' });
    assert.equal(replay.replayed, true);
    assert.equal(replay.statement.disputeStatus, 'requested');
    const reused = await api('owner', 'partner/settlements/' + disputeStmt._id + '/dispute',
      { reason: 'different reason', key: 't6-dispute-00001' }, 409);
    assert.equal(reused.code, 'KEY_REUSED');
    const decided = await api('finA', 'control/settlements/' + disputeStmt._id + '/dispute',
      { approved: true, reason: 'dispute verified' });
    assert.equal(decided.statement.disputeStatus, 'approved');
    assert.equal(decided.statement.disputeApproved, true);
    assert.equal(decided.statement.disputeDecidedBy, String(accounts.finA._id));
    assert.ok(decided.statement.disputeDecidedAt);
    assert.equal(decided.statement.status, 'dispute_approved');
    assert.equal(decided.statement.restrictNewBookings, false);
    const stored = await M.SettlementStatement.findById(disputeStmt._id).lean();
    assert.equal(stored.disputeStatus, 'approved');
    assert.equal(stored.disputeApproved, true);
    // Replay of the original key still replays; a fresh raise is refused.
    const replayAfter = await api('owner', 'partner/settlements/' + disputeStmt._id + '/dispute',
      { reason: 'cash already settled', key: 't6-dispute-00001' });
    assert.equal(replayAfter.replayed, true);
    assert.equal(replayAfter.statement.disputeStatus, 'approved');
    const again = await api('owner', 'partner/settlements/' + disputeStmt._id + '/dispute',
      { reason: 'raise again', key: 't6-dispute-00002' }, 409);
    assert.equal(again.code, 'DISPUTE_ALREADY_APPROVED');

    await api('owner', 'partner/settlements/' + rejectStmt._id + '/dispute',
      { reason: 'please check', key: 't6-dispute-00003' });
    const rejected = await api('finA', 'control/settlements/' + rejectStmt._id + '/dispute',
      { approved: false, reason: 'amount verified correct' });
    assert.equal(rejected.statement.disputeStatus, 'rejected');
    assert.equal(rejected.statement.disputeApproved, false);
    assert.equal(rejected.statement.disputeDecidedBy, String(accounts.finA._id));
    assert.equal(rejected.statement.status, 'restricted');
  });

  await t.test('partner payment-status own/other/missing', async () => {
    const own = await api('owner', 'partner/settlements/' + stale._id + '/payment-status');
    const s = own.statement;
    assert.equal(s.amountDuePaise, 5000);
    assert.equal(s.paidPaise, 1000);
    assert.equal(s.outstandingPaise, 4000);
    assert.equal(s.status, 'restricted');
    assert.ok(s.dueBy && s.graceUntil);
    assert.equal(s.restrictNewBookings, true);
    assert.equal(s.honourExistingTrips, true);
    assert.equal(s.automaticBankDebit, false);
    assert.equal(s.disputeStatus, 'none');
    await api('other', 'partner/settlements/' + stale._id + '/payment-status', undefined, 403);
    const missing = await api('owner', 'partner/settlements/' + oid() + '/payment-status', undefined, 404);
    assert.equal(missing.code, 'NOT_FOUND');
    await api('a', 'partner/settlements/' + stale._id + '/payment-status', undefined, 403);
  });

  await t.test('partner cancellation-review list/detail own/other', async () => {
    const otherReview = await M.CancellationReview.create({ booking: booking2._id,
      customer: accounts.a._id, partner: accounts.other._id, kind: 'no_show',
      requestedBy: accounts.other._id, decisionReason: 'customer absent' });
    const mine = await api('owner', 'partner/cancellation-reviews');
    assert.ok(mine.rows.length >= 1);
    assert.ok(mine.rows.every(r => r.partner === String(accounts.owner._id)));
    const decided = mine.rows.find(r => r.booking === String(booking1._id));
    assert.equal(decided.status, 'approved');
    assert.equal(decided.kind, 'cancellation_exemption');
    assert.equal(decided.exemption, 'valid_reason');
    assert.equal(decided.feePaise, 0);
    assert.equal(decided.decisionReason, 'evidence checked');
    assert.equal(decided.requestedBy, String(accounts.a._id));
    assert.equal(decided.decidedBy, String(accounts.finA._id));
    assert.ok(decided.createdAt && decided.updatedAt);
    assert.deepEqual(decided.history.map(h => h.status), ['pending', 'approved']);
    const filtered = await api('owner', 'partner/cancellation-reviews?status=approved');
    assert.ok(filtered.rows.every(r => r.status === 'approved'));
    assert.ok(filtered.rows.some(r => r._id === decided._id));
    await api('owner', 'partner/cancellation-reviews?status=bogus', undefined, 422);
    const detail = await api('owner', 'partner/cancellation-reviews/' + decided._id);
    assert.equal(detail._id, decided._id);
    assert.equal(detail.status, 'approved');
    await api('owner', 'partner/cancellation-reviews/' + otherReview._id, undefined, 403);
    const missing = await api('owner', 'partner/cancellation-reviews/' + oid(), undefined, 404);
    assert.equal(missing.code, 'NOT_FOUND');
    const theirs = await api('other', 'partner/cancellation-reviews');
    assert.deepEqual(theirs.rows.map(r => r._id), [String(otherReview._id)]);
    assert.deepEqual(theirs.rows[0].history, []);
  });

  await t.test('declared work idempotency, edit, delete, ownership', async () => {
    const payload = { start: iso(-2 * 3600000), end: iso(-3600000), drivingSec: 1800,
      kind: 'other_platform', note: 'declared fixture', key: 't6-declared-0001' };
    const created = await api('pilot', 'driver/declared-work', payload, 201);
    assert.ok(created.id);
    assert.equal(created.version, 0);
    const replay = await api('pilot', 'driver/declared-work', payload, 201);
    assert.equal(replay.replayed, true);
    assert.equal(replay.id, created.id);
    assert.equal(await M.DeclaredWork.countDocuments({ idempotencyKey: 't6-declared-0001' }), 1);
    const reused = await api('pilot', 'driver/declared-work',
      { ...payload, note: 'different payload' }, 409);
    assert.equal(reused.code, 'KEY_REUSED');
    await api('pilot', 'driver/declared-work', { ...payload, key: 'short' }, 422);
    // No key still works (pre-Tranche-6 clients).
    const noKey = await api('pilot', 'driver/declared-work',
      { start: iso(-5 * 3600000), end: iso(-4 * 3600000), kind: 'offline' }, 201);
    assert.ok(noKey.id);
    const list = await api('pilot', 'driver/declared-work');
    const listed = list.rows.find(r => r._id === created.id);
    assert.equal(listed.version, 0);
    assert.ok(listed.updatedAt);
    // Edit own: partial patch, version increments, audit logged.
    const edited = await call('pilot', 'driver/declared-work/' + created.id,
      { method: 'PATCH', body: { note: 'corrected note', drivingSec: 2400 } });
    assert.equal(edited.note, 'corrected note');
    assert.equal(edited.drivingSec, 2400);
    assert.equal(edited.version, 1);
    assert.ok(await M.AuditLog.exists({ actor: accounts.pilot._id,
      action: 'driver.declared-work.update:other_platform', target: created.id }));
    // Same validation on edit: driving longer than the period, bad kind,
    // end before start, empty patch.
    await call('pilot', 'driver/declared-work/' + created.id,
      { method: 'PATCH', body: { drivingSec: 99999 } }, 422);
    await call('pilot', 'driver/declared-work/' + created.id,
      { method: 'PATCH', body: { kind: 'bogus' } }, 422);
    await call('pilot', 'driver/declared-work/' + created.id,
      { method: 'PATCH', body: { end: iso(-3 * 3600000) } }, 422);
    await call('pilot', 'driver/declared-work/' + created.id,
      { method: 'PATCH', body: {} }, 422);
    // Ownership: another driver can neither edit nor delete.
    await call('pilot2', 'driver/declared-work/' + created.id,
      { method: 'PATCH', body: { note: 'not mine' } }, 403);
    await call('pilot2', 'driver/declared-work/' + created.id, { method: 'DELETE' }, 403);
    await call('pilot', 'driver/declared-work/' + oid(),
      { method: 'PATCH', body: { note: 'missing' } }, 404);
    const deleted = await call('pilot', 'driver/declared-work/' + created.id, { method: 'DELETE' });
    assert.deepEqual(deleted, { deleted: true, id: created.id });
    assert.ok(await M.AuditLog.exists({ actor: accounts.pilot._id,
      action: 'driver.declared-work.delete:other_platform', target: created.id }));
    const after = await api('pilot', 'driver/declared-work');
    assert.ok(!after.rows.some(r => r._id === created.id));
    await call('pilot', 'driver/declared-work/' + created.id, { method: 'DELETE' }, 404);
  });

  await t.test('launch GET is pure read; assess creates freeze; freeze history; severe still freezes', async () => {
    await M.LaunchMetricEvent.create({ kind: 'severe', failureKind: 'duplicate_booking',
      dedupeKey: 't6-severe-00001', at: new Date() });
    const read = await api('finA', 'control/launch-metrics');
    assert.equal(read.assessmentOnly, true);
    assert.equal(read.frozen, false);
    assert.equal(read.freezeId, null);
    assert.equal(read.freezeWouldTrigger, true);
    assert.equal(read.freeze, true);
    assert.equal(typeof read.attempts, 'number');
    assert.equal(typeof read.unexpectedFailures, 'number');
    assert.equal(read.windowSec, 1800);
    assert.equal(await M.LaunchFreeze.countDocuments({}), 0, 'GET must not create a freeze');
    const assessed = await api('finA', 'control/launch-metrics/assess', { reason: 'incident review' });
    assert.equal(assessed.assessmentOnly, false);
    assert.equal(assessed.frozen, true);
    assert.equal(assessed.freezeWouldTrigger, true);
    assert.ok(assessed.freezeId);
    assert.equal(await M.LaunchFreeze.countDocuments({ active: true }), 1);
    assert.ok(await M.AuditLog.exists({ actor: accounts.finA._id,
      action: 'launch.metrics.assess:incident review' }));
    const readAfter = await api('finA', 'control/launch-metrics');
    assert.equal(readAfter.frozen, true);
    assert.equal(readAfter.freezeId, assessed.freezeId);
    assert.equal(readAfter.freezeWouldTrigger, false);
    const freezes = await api('finA', 'control/launch-freezes');
    assert.equal(freezes.rows.length, 1);
    assert.equal(freezes.rows[0].active, true);
    assert.equal(freezes.rows[0].severeEvent, 'duplicate_booking');
    assert.match(freezes.rows[0].reason, /duplicate_booking/);
    assert.ok(freezes.rows[0].createdAt && freezes.rows[0].updatedAt);
    const detail = await api('finA', 'control/launch-freezes/' + assessed.freezeId);
    assert.equal(detail._id, assessed.freezeId);
    assert.equal(detail.active, true);
    const missing = await api('finA', 'control/launch-freezes/' + oid(), undefined, 404);
    assert.equal(missing.code, 'NOT_FOUND');
    await api('noMfa', 'control/launch-freezes', undefined, 403);
    // Release, then severe-event POST still creates a fresh freeze.
    await api('finB', 'control/launch-freeze/release', { reason: 'incident reviewed, safe to resume' });
    const history = await api('finA', 'control/launch-freezes');
    assert.equal(history.rows[0].active, false);
    assert.equal(history.rows[0].releasedBy, String(accounts.finB._id));
    assert.ok(history.rows[0].releasedAt);
    assert.equal(history.rows[0].releaseReason, 'incident reviewed, safe to resume');
    const severe = await api('finA', 'control/launch-metrics/severe',
      { failureKind: 'data_exposure', reason: 'fixture severe event', key: 't6-severe-00002' });
    assert.equal(severe.frozen, true);
    assert.equal(severe.assessmentOnly, false);
    assert.equal(await M.LaunchFreeze.countDocuments({}), 2);
  });

  // Payments/tours/coupons/rewards remain fail-closed.
  const caps = await api('a', 'capabilities');
  assert.equal(caps.payments,true); assert.equal(caps.paymentMode,'demo'); // Tranche 11 demo
  assert.deepEqual(caps.scope, { rides: true, tours: false, coupons: false, rewards: false });
});
