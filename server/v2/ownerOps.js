'use strict';
// TRIPZOVA Tranche 4 — owner-policy operations wiring.
//
// Implements the mechanisms Tranche 3 left as pure policy: per-partner
// commission agreements, refund commission reversal, no-show action,
// weekly settlement statements + restriction, declared offline work,
// Surat/invite launch gates, launch-metrics freeze automation, and the
// cancellation-exemption review workflow.
//
// Safety: everything is configurable/fail-closed. No live gateway, no
// automatic debit, no destructive rollback, payments/tours/coupons/
// rewards/scanner/photos stay disabled, and mandatory document types are
// still unconfigured (approvals remain blocked elsewhere). Staff writes
// require scoped MFA elevation (staff.access) and are audit-logged in the
// same transaction as the change.
const router = require('express').Router();
const mongoose = require('mongoose');
const M = require('./models');
const Booking = require('../models/Booking');
const User = require('../models/User');
const owner = require('./ownerPolicy');
const { check, id, integer, date } = require('./pricing');
const { authenticate, allow } = require('./session');
const { access } = require('./staff');
const { transaction } = require('./transactions');

const plain = x => typeof x === 'string' && x.trim() && x.length <= 300;
const reason = x => typeof x === 'string' && x.trim() && x.length <= 180;
const keyOk = x => typeof x === 'string' && /^[\w-]{12,80}$/.test(x);

async function audited(req, action, target, work) {
  return transaction(async session => {
    const result = await work(session);
    await M.AuditLog.create([{ actor: req.user._id, action, target: String(target), requestId: req.id }], { session });
    return result;
  });
}
const staffRoute = (method, path, scope, handler) => router[method](path, authenticate, allow('admin'), async (req, res) => {
  await access(req, scope, method !== 'get');
  if (method === 'get')
    await M.AuditLog.create({ actor: req.user._id, action: 'read.ownerops', target: path, requestId: req.id });
  await handler(req, res);
});
function page(req) {
  const n = Number(req.query.page || 1);
  check(integer(n) && n > 0 && n <= 100000);
  return (n - 1) * 20;
}
async function listRows(req, res, model, filter, fields, sort = { _id: -1 }, map = r => r) {
  const rows = await model.find(filter).select(fields).sort(sort).skip(page(req)).limit(21).lean();
  res.json({ rows: rows.slice(0, 20).map(map), more: rows.length > 20 });
}
// Tranche 6 status history: appended on create and on every decision.
// Pre-Tranche-6 rows have no stored history and read back as [].
const historyEntry = (status, actor, why) => ({ status, actor, reason: why, at: new Date() });
function appendHistory(row, status, actor, why) {
  if (!Array.isArray(row.history)) row.history = [];
  row.history.push(historyEntry(status, actor, why));
}
const withHistory = r => ({ ...r, history: Array.isArray(r.history) ? r.history : [] });

// --- Commission agreements --------------------------------------------------
// Effective rate for a partner at an instant: approved agreement in its
// effective window (approver != author enforced at approval), else the
// policy standard rate. Never above the owner cap.
async function effectiveCommission(session, partner, policy, at = new Date()) {
  const p = owner.normalizeOwnerPolicy(policy) || owner.DEFAULT_OWNER_POLICY;
  const row = await M.CommissionAgreement.findOne({
    partner, status: 'approved', effectiveFrom: { $lte: at },
    $or: [{ expiresAt: null }, { expiresAt: { $exists: false } }, { expiresAt: { $gt: at } }]
  }).sort({ effectiveFrom: -1 }).session(session);
  if (row && row.bps > p.commission.standardBps && row.bps <= p.commission.maxBps &&
      row.approver && String(row.approver) !== String(row.author))
    return { bps: row.bps, agreementRef: row.agreementRef, agreementId: row._id };
  return { bps: p.commission.standardBps, agreementRef: null, agreementId: null };
}
// Embed the effective agreement into a quote's owner-policy snapshot so the
// rate sold is the rate charged at completion, whatever changes later.
async function snapshotCommission(session, partner, data, at = new Date()) {
  if (!data?.terms?.ownerPolicy) return data;
  const eff = await effectiveCommission(session, partner, data.terms.ownerPolicy, at);
  if (eff.agreementRef) {
    data.terms.ownerPolicy = owner.snapshotOwnerPolicy({
      ...data.terms.ownerPolicy,
      commission: { ...data.terms.ownerPolicy.commission,
        agreementBps: eff.bps, agreementApproved: true, agreementRef: eff.agreementRef }
    });
    data.terms.commissionBps = eff.bps;
    data.terms.commissionAgreementRef = eff.agreementRef;
  }
  return data;
}

staffRoute('post', '/control/commission-agreements', 'finance', async (req, res) => {
  const { partner, bps, agreementRef, effectiveFrom, expiresAt, reason: why } = req.body;
  check(id(partner) && integer(bps) && bps > 0 && bps <= 750 && plain(agreementRef) &&
    agreementRef.trim().length >= 3 && reason(why));
  const from = effectiveFrom ? date(effectiveFrom) : new Date();
  const until = expiresAt ? date(expiresAt) : undefined;
  check(!until || until > from);
  const row = await audited(req, 'commission.agreement.draft:' + why, partner, async session => {
    check(await User.exists({ _id: partner, role: 'partner', accountStatus: 'active' }).session(session),
      'PARTNER_REQUIRED', 409);
    const [created] = await M.CommissionAgreement.create([{
      partner, bps, agreementRef: agreementRef.trim(), status: 'draft',
      author: req.user._id, reason: why, effectiveFrom: from, expiresAt: until,
      history: [historyEntry('draft', req.user._id, why)]
    }], { session });
    return created;
  });
  res.status(201).json({ id: row.id, status: row.status, bps: row.bps });
});
staffRoute('post', '/control/commission-agreements/:id/decision', 'finance', async (req, res) => {
  const { action, reason: why } = req.body;
  check(id(req.params.id) && ['approved', 'rejected', 'revoked'].includes(action) && reason(why));
  const row = await audited(req, 'commission.agreement.' + action + ':' + why, req.params.id, async session => {
    const agreement = await M.CommissionAgreement.findById(req.params.id).session(session);
    check(agreement, 'NOT_FOUND', 404);
    if (action === 'approved') {
      check(agreement.status === 'draft', 'STALE_AGREEMENT', 409);
      // Author may never approve their own agreement (above-standard rate
      // needs a separately approved agreement, owner policy §1).
      check(String(agreement.author) !== String(req.user._id), 'AUTHOR_CANNOT_APPROVE', 403);
      agreement.status = 'approved'; agreement.approver = req.user._id;
    } else if (action === 'rejected') {
      check(agreement.status === 'draft', 'STALE_AGREEMENT', 409);
      agreement.status = 'rejected';
    } else {
      check(agreement.status === 'approved', 'STALE_AGREEMENT', 409);
      agreement.status = 'revoked';
    }
    agreement.reason = why; agreement.version++;
    appendHistory(agreement, action, req.user._id, why);
    await agreement.save({ session });
    return agreement;
  });
  res.json({ id: row.id, status: row.status, bps: row.bps });
});
staffRoute('get', '/control/commission-agreements', 'finance', (req, res) =>
  listRows(req, res, M.CommissionAgreement, req.query.partner && id(req.query.partner) ? { partner: req.query.partner } : {},
    'partner bps agreementRef status author approver effectiveFrom expiresAt reason createdAt updatedAt history',
    { _id: -1 }, withHistory));

// --- Refund commission reversal ---------------------------------------------
// Proportional reversal of commission already taken, capped at that
// commission, recorded as an immutable posting + reversal record. No live
// gateway: this is ledger/audit only until payments are approved.
staffRoute('post', '/control/bookings/:id/refund-reversal', 'finance', async (req, res) => {
  const { refundedEligiblePaise, reason: why, key } = req.body;
  check(id(req.params.id) && integer(refundedEligiblePaise) && refundedEligiblePaise > 0 && reason(why) && keyOk(key));
  const result = await audited(req, 'refund.commission-reversal:' + why, req.params.id, async session => {
    const existing = await M.RefundReversal.findOne({ adjustmentKey: key }).session(session);
    if (existing) {
      check(String(existing.booking) === req.params.id &&
        existing.refundedEligiblePaise === refundedEligiblePaise, 'KEY_REUSED', 409);
      return { id: existing.id, commissionReversalPaise: existing.commissionReversalPaise, replayed: true };
    }
    const b = await Booking.findOne({ _id: req.params.id, state: 'completed', activeQuote: { $exists: true } }).session(session);
    check(b, 'COMPLETED_REQUIRED', 409);
    check(b.policySnapshot?.ownerPolicy, 'OWNER_POLICY_REQUIRED', 409);
    const postings = await M.Posting.find({ booking: b._id }).session(session);
    const sum = kind => postings.filter(e => e.kind === kind).reduce((n, e) => n + e.amountPaise, 0);
    const commissionTaken = sum('commission') + sum('commission_reversal');
    check(commissionTaken > 0, 'NO_COMMISSION_TO_REVERSE', 409);
    const subsidy = sum('platform_subsidy');
    const passThrough = Math.min(b.duePaise + subsidy, b.policySnapshot.fare?.passThroughPaise || 0);
    const gst = Math.min(b.duePaise + subsidy - passThrough, b.policySnapshot.fare?.gst?.totalGstPaise || 0);
    const eligible = owner.eligibleFarePaise({ payablePaise: b.duePaise, platformSubsidyPaise: subsidy,
      passThroughPaise: passThrough, gstPaise: gst });
    const priorRefunded = postings.filter(e => e.kind === 'commission_reversal').length;
    const reversal = Math.min(commissionTaken,
      owner.commissionReversal({ commissionPaise: sum('commission'), eligibleFarePaise: eligible, refundedEligiblePaise }));
    check(reversal > 0, 'NOTHING_TO_REVERSE', 409);
    const [row] = await M.RefundReversal.create([{ booking: b._id, partner: b.partner,
      refundedEligiblePaise, commissionReversalPaise: reversal, adjustmentKey: key,
      reason: why, actor: req.user._id }], { session });
    await M.Posting.create([{ booking: b._id, partner: b.partner, sequence: -1000 - priorRefunded,
      kind: 'commission_reversal', amountPaise: -reversal, reason: why, adjustmentKey: key }], { session });
    return { id: row.id, commissionReversalPaise: reversal, eligibleFarePaise: eligible, gateway: 'disabled' };
  });
  res.json(result);
});

// Tranche 6: finance read-back of recorded reversals (ledger only; the
// gateway stays disabled). Optional ?booking= / ?partner= filters must be
// valid ids when present.
const REVERSAL_FIELDS =
  'booking partner refundedEligiblePaise commissionReversalPaise status reason actor createdAt updatedAt';
staffRoute('get', '/control/refund-reversals', 'finance', (req, res) => {
  const { booking, partner } = req.query;
  check((booking === undefined || id(booking)) && (partner === undefined || id(partner)));
  const filter = {};
  if (booking !== undefined) filter.booking = booking;
  if (partner !== undefined) filter.partner = partner;
  return listRows(req, res, M.RefundReversal, filter, REVERSAL_FIELDS);
});
staffRoute('get', '/control/refund-reversals/:id', 'finance', async (req, res) => {
  check(id(req.params.id));
  const row = await M.RefundReversal.findById(req.params.id).select(REVERSAL_FIELDS).lean();
  check(row, 'NOT_FOUND', 404);
  res.json({ ...row, row });
});

// --- Cancellation-exemption / no-show review workflow ------------------------
// Customer/partner may request an exemption; partner/driver side may report
// a no-show with evidence fields. Staff (operations, MFA) decide. Fee only
// on approved no-show / rejected exemption paths per owner caps; a pending
// review never charges and never auto-debits.
router.post('/bookings/:id/cancellation-review', authenticate,
  allow('customer', 'traveller', 'partner'), async (req, res) => {
    const { kind, exemption, reason: why, documentedArrival, arrivedAt, contactAttempted, validReason } = req.body;
    check(id(req.params.id) && ['cancellation_exemption', 'no_show'].includes(kind) && reason(why));
    const result = await transaction(async session => {
      const b = await Booking.findOne({ _id: req.params.id, activeQuote: { $exists: true } }).session(session);
      check(b, 'NOT_FOUND', 404);
      const isCustomer = ['customer', 'traveller'].includes(req.user.role);
      check(isCustomer ? String(b.customer) === String(req.user._id)
        : String(b.partner) === String(req.user._id), 'FORBIDDEN', 403);
      check(b.policySnapshot?.ownerPolicy, 'OWNER_POLICY_REQUIRED', 409);
      if (kind === 'cancellation_exemption') {
        check(isCustomer, 'FORBIDDEN', 403);
        check(owner.DEFAULT_OWNER_POLICY.cancellation.exemptions.includes(exemption), 'INVALID_EXEMPTION');
      } else {
        check(!isCustomer, 'FORBIDDEN', 403);
        check(['assigned', 'arrived'].includes(b.state), 'ILLEGAL_STATE', 409);
      }
      const existing = await M.CancellationReview.findOne({ booking: b._id, kind }).session(session);
      if (existing) return { id: existing.id, status: existing.status, replayed: true };
      const [row] = await M.CancellationReview.create([{ booking: b._id, customer: b.customer,
        partner: b.partner, kind, exemption: kind === 'cancellation_exemption' ? exemption : undefined,
        documentedArrival: documentedArrival === true,
        arrivedAt: arrivedAt ? date(arrivedAt) : (b.arrivedAt || undefined),
        contactAttempted: contactAttempted === true, validReason: validReason === true,
        requestedBy: req.user._id, decisionReason: why,
        history: [historyEntry('pending', req.user._id, why)] }], { session });
      await M.AuditLog.create([{ actor: req.user._id, action: 'cancellation-review.request:' + kind,
        target: String(b._id), requestId: req.id }], { session });
      return { id: row.id, status: row.status };
    });
    res.status(201).json(result);
  });
staffRoute('post', '/control/cancellation-reviews/:id/decision', 'operations', async (req, res) => {
  const { action, reason: why } = req.body;
  check(id(req.params.id) && ['approved', 'rejected'].includes(action) && reason(why));
  const result = await audited(req, 'cancellation-review.' + action + ':' + why, req.params.id, async session => {
    const review = await M.CancellationReview.findOne({ _id: req.params.id, status: 'pending' }).session(session);
    check(review, 'STALE_REVIEW', 409);
    check(String(review.requestedBy) !== String(req.user._id), 'SELF_DECISION', 403);
    const b = await Booking.findById(review.booking).session(session);
    check(b?.policySnapshot?.ownerPolicy, 'OWNER_POLICY_REQUIRED', 409);
    let feePaise = 0;
    if (review.kind === 'no_show' && action === 'approved') {
      const verdict = owner.noShowFee(b.policySnapshot.ownerPolicy, {
        farePaise: b.duePaise, documentedArrival: review.documentedArrival,
        arrivedAt: review.arrivedAt, contactAttempted: review.contactAttempted,
        reviewed: true, validReason: review.validReason });
      check(verdict.chargeable, 'NO_SHOW_CONDITIONS_UNMET', 409);
      feePaise = verdict.feePaise;
      // Ledger only: adjustment to the capped fee, refund due for any
      // collected excess. No automatic card debit (owner policy §3).
      const postings = await M.Posting.find({ booking: b._id, kind: 'no_show_fee' }).session(session);
      check(!postings.length, 'ALREADY_CHARGED', 409);
      await M.Posting.create([{ booking: b._id, partner: b.partner, sequence: -2000,
        kind: 'no_show_fee', amountPaise: feePaise, reason: why }], { session });
      const paidPaise = (b.collectedPaise || 0) + (b.onlinePaidPaise || 0);
      if (paidPaise > feePaise)
        await M.Posting.create([{ booking: b._id, partner: b.partner, sequence: -2001,
          kind: 'refund_due', amountPaise: paidPaise - feePaise, reason: why }], { session });
      await require('./inventory').release(session, b);
      b.state = 'cancelled'; b.bookingStatus = 'cancelled';
      b.cancelledReason = 'no_show_review_approved'; b.duePaise = feePaise; b.version++;
      await b.save({ session });
    }
    // Approved exemption => fee 0 (cancellation proceeds fee-free via the
    // normal cancel path reading this review); rejected exemption => the
    // standard inside-window cap applies there. No fee is posted here.
    review.status = action; review.feePaise = feePaise;
    review.decidedBy = req.user._id; review.decisionReason = why; review.version++;
    appendHistory(review, action, req.user._id, why);
    await review.save({ session });
    return { id: review.id, status: review.status, kind: review.kind, feePaise, automaticDebit: false };
  });
  res.json(result);
});
staffRoute('get', '/control/cancellation-reviews', 'operations', (req, res) =>
  listRows(req, res, M.CancellationReview,
    req.query.status && ['pending', 'approved', 'rejected'].includes(req.query.status) ? { status: req.query.status } : {},
    'booking customer partner kind exemption status feePaise documentedArrival arrivedAt contactAttempted validReason requestedBy decidedBy decisionReason createdAt updatedAt history',
    { _id: -1 }, withHistory));
// Tranche 6: partner reads own reviews only (exemption + no-show), so the
// partner UI can show request/decision state without staff access.
const PARTNER_REVIEW_FIELDS =
  'booking customer partner kind exemption status feePaise decisionReason requestedBy decidedBy createdAt updatedAt history';
router.get('/partner/cancellation-reviews', authenticate, allow('partner'), (req, res) => {
  const { status } = req.query;
  check(status === undefined || ['pending', 'approved', 'rejected'].includes(status));
  const filter = { partner: req.user._id };
  if (status !== undefined) filter.status = status;
  return listRows(req, res, M.CancellationReview, filter, PARTNER_REVIEW_FIELDS, { _id: -1 }, withHistory);
});
router.get('/partner/cancellation-reviews/:id', authenticate, allow('partner'), async (req, res) => {
  check(id(req.params.id));
  const row = await M.CancellationReview.findById(req.params.id).select(PARTNER_REVIEW_FIELDS).lean();
  check(row, 'NOT_FOUND', 404);
  check(String(row.partner) === String(req.user._id), 'FORBIDDEN', 403);
  const view = withHistory(row);
  res.json({ ...view, row: view });
});
// Approved exemption lookup used by engine cancellation fee calculation.
async function approvedExemption(session, bookingId) {
  const row = await M.CancellationReview.findOne(
    { booking: bookingId, kind: 'cancellation_exemption', status: 'approved' }).session(session);
  return row?.exemption || null;
}

// --- Weekly settlement statements + restriction ------------------------------
// Statement amounts derive from immutable postings of bookings completed in
// the IST week. Commission due = commission taken (net of reversals) on
// cash-collected trips; amount due is what the partner owes TRIPZOVA.
async function generateStatement(session, partner, at = new Date()) {
  const window = owner.settlementWindow(at);
  const bookings = await Booking.find({ partner, state: 'completed',
    completedAt: { $gte: window.weekStart, $lt: window.weekEnd } })
    .select('_id collectedPaise').session(session);
  const ids = bookings.map(b => b._id);
  const postings = ids.length ? await M.Posting.find({ booking: { $in: ids } }).session(session) : [];
  const sum = kind => postings.filter(e => e.kind === kind).reduce((n, e) => n + e.amountPaise, 0);
  const commissionPaise = sum('commission') + sum('commission_reversal');
  const adjustmentsPaise = sum('settlement_adjustment');
  const amountDuePaise = Math.max(0, commissionPaise + adjustmentsPaise);
  const existing = await M.SettlementStatement.findOne({ partner, weekStart: window.weekStart }).session(session);
  const fields = { partner, weekStart: window.weekStart, weekEnd: window.weekEnd,
    statementAt: window.statementAt, dueBy: window.dueBy, graceUntil: window.graceUntil,
    bookingCount: bookings.length, commissionPaise,
    cashCollectedPaise: bookings.reduce((n, b) => n + (b.collectedPaise || 0), 0),
    earningsPaise: sum('earnings'), adjustmentsPaise, amountDuePaise };
  let row;
  if (existing) { Object.assign(existing, fields); existing.version++; row = await existing.save({ session }); }
  else [row] = await M.SettlementStatement.create([fields], { session });
  return refreshStatementStatus(session, row);
}
// Tranche 6: derived settlement view. Status/outstanding/restriction are
// computed from owner.evaluateSettlement at read time, so a stored status
// that went stale (time passed, no write since) never misleads a reader.
// Pure: deriving never writes. Writes (generate/payment/dispute) may still
// refresh the stored status via refreshStatementStatus below.
function deriveStatement(row, at = new Date()) {
  const o = typeof row?.toObject === 'function' ? row.toObject() : { ...row };
  const disputeApproved = o.disputeApproved === true || o.disputeStatus === 'approved';
  const verdict = owner.evaluateSettlement({}, { at, completedAt: o.weekStart,
    amountDuePaise: o.amountDuePaise || 0, paidPaise: o.paidPaise || 0, disputeApproved });
  return { ...o, status: verdict.status, outstandingPaise: verdict.outstandingPaise,
    restrictNewBookings: verdict.restrictNewBookings,
    honourExistingTrips: true, automaticBankDebit: false,
    disputeApproved,
    disputeStatus: o.disputeStatus || (disputeApproved ? 'approved' : 'none') };
}
const SETTLEMENT_FIELDS = 'partner weekStart weekEnd statementAt dueBy graceUntil bookingCount ' +
  'commissionPaise cashCollectedPaise earningsPaise adjustmentsPaise amountDuePaise paidPaise ' +
  'disputeApproved disputeStatus disputeReason disputeRequestedBy disputeRequestedAt ' +
  'disputeDecidedBy disputeDecidedAt status createdAt updatedAt';
async function refreshStatementStatus(session, row, at = new Date()) {
  const derived = deriveStatement(row, at);
  if (row.status !== derived.status) {
    row.status = derived.status; row.version++;
    await row.save({ session });
    return deriveStatement(row, at);
  }
  return derived;
}
// Restriction gate for NEW quotes/bookings: any statement past grace with
// outstanding commission and no approved dispute restricts the partner.
// Existing trips are never touched by this gate.
async function assertPartnerNotRestricted(session, partner, at = new Date()) {
  const rows = await M.SettlementStatement.find({ partner, graceUntil: { $lte: at },
    disputeApproved: { $ne: true } }).session(session);
  for (const row of rows) {
    if (row.amountDuePaise > row.paidPaise)
      check(false, 'SETTLEMENT_RESTRICTED', 409);
  }
}
staffRoute('post', '/control/settlements/generate', 'finance', async (req, res) => {
  const { partner, at, reason: why } = req.body;
  check(id(partner) && reason(why));
  const when = at ? date(at) : new Date();
  const statement = await audited(req, 'settlement.generate:' + why, partner,
    session => generateStatement(session, partner, when));
  res.json({ statement });
});
staffRoute('post', '/control/settlements/:id/payment', 'finance', async (req, res) => {
  const { amountPaise, reference, reason: why, key } = req.body;
  check(id(req.params.id) && integer(amountPaise) && amountPaise > 0 && plain(reference) && reason(why) && keyOk(key));
  const statement = await audited(req, 'settlement.payment:' + reference + ':' + why, req.params.id, async session => {
    const row = await M.SettlementStatement.findById(req.params.id).session(session);
    check(row, 'NOT_FOUND', 404);
    const dupe = await M.Posting.findOne({ adjustmentKey: key }).session(session);
    if (!dupe) {
      // Verified offline payment record only; no bank debit is initiated.
      const anyBooking = await Booking.findOne({ partner: row.partner, state: 'completed',
        completedAt: { $gte: row.weekStart, $lt: row.weekEnd } }).select('_id').session(session);
      check(anyBooking, 'NO_BOOKINGS_IN_STATEMENT', 409);
      await M.Posting.create([{ booking: anyBooking._id, partner: row.partner, sequence: -3000 - row.version,
        kind: 'settlement_payment', amountPaise: -amountPaise, reason: reference, adjustmentKey: key }], { session });
      row.paidPaise += amountPaise; row.version++;
      await row.save({ session });
    }
    return refreshStatementStatus(session, row);
  });
  res.json({ statement, automaticBankDebit: false });
});
staffRoute('post', '/control/settlements/:id/dispute', 'finance', async (req, res) => {
  const { approved, reason: why } = req.body;
  check(id(req.params.id) && typeof approved === 'boolean' && reason(why));
  const statement = await audited(req, 'settlement.dispute.' + approved + ':' + why, req.params.id, async session => {
    const row = await M.SettlementStatement.findById(req.params.id).session(session);
    check(row, 'NOT_FOUND', 404);
    // Keep the explicit dispute lifecycle in sync with the boolean the
    // restriction gate reads (Tranche 6).
    row.disputeApproved = approved;
    row.disputeStatus = approved ? 'approved' : 'rejected';
    row.disputeDecidedBy = req.user._id; row.disputeDecidedAt = new Date();
    row.version++;
    await row.save({ session });
    return refreshStatementStatus(session, row);
  });
  res.json({ statement });
});
// Settlement lists derive status at read time and never write on GET, so a
// stale stored status is corrected in the response only.
staffRoute('get', '/control/settlements', 'finance', (req, res) =>
  listRows(req, res, M.SettlementStatement,
    req.query.partner && id(req.query.partner) ? { partner: req.query.partner } : {},
    SETTLEMENT_FIELDS, { _id: -1 }, r => deriveStatement(r)));
router.get('/partner/settlements', authenticate, allow('partner'), (req, res) =>
  listRows(req, res, M.SettlementStatement, { partner: req.user._id },
    SETTLEMENT_FIELDS, { weekStart: -1 }, r => deriveStatement(r)));
// Tranche 6: partner raises a dispute on own statement. Idempotent by key:
// replaying the same key on the same statement returns the current derived
// statement with replayed:true and writes nothing. An already-approved
// dispute cannot be re-raised (409). Raising never debits or pays anything;
// it only records the request for staff decision.
router.post('/partner/settlements/:id/dispute', authenticate, allow('partner'), async (req, res) => {
  const { reason: why, key } = req.body;
  check(id(req.params.id) && reason(why) && keyOk(key));
  const result = await transaction(async session => {
    const row = await M.SettlementStatement.findById(req.params.id).session(session);
    check(row, 'NOT_FOUND', 404);
    check(String(row.partner) === String(req.user._id), 'FORBIDDEN', 403);
    if (row.disputeKey === key) {
      check(row.disputeReason === why, 'KEY_REUSED', 409);
      return { statement: deriveStatement(row), replayed: true };
    }
    check(!(row.disputeApproved === true || row.disputeStatus === 'approved'),
      'DISPUTE_ALREADY_APPROVED', 409);
    row.disputeStatus = 'requested'; row.disputeApproved = false;
    row.disputeReason = why; row.disputeRequestedBy = req.user._id;
    row.disputeRequestedAt = new Date(); row.disputeKey = key;
    row.disputeDecidedBy = undefined; row.disputeDecidedAt = undefined;
    row.version++;
    await row.save({ session });
    await M.AuditLog.create([{ actor: req.user._id,
      action: 'settlement.dispute.request:' + why,
      target: String(row._id), requestId: req.id }], { session });
    return { statement: deriveStatement(row) };
  });
  res.json(result);
});
// Tranche 6: partner payment status for own statement — derived status,
// outstanding and restriction, existing trips honoured, no automatic debit.
router.get('/partner/settlements/:id/payment-status', authenticate, allow('partner'), async (req, res) => {
  check(id(req.params.id));
  const row = await M.SettlementStatement.findById(req.params.id).select(SETTLEMENT_FIELDS).lean();
  check(row, 'NOT_FOUND', 404);
  check(String(row.partner) === String(req.user._id), 'FORBIDDEN', 403);
  res.json({ statement: deriveStatement(row) });
});

// --- Declared offline / other-platform work ----------------------------------
// Tranche 6: optional idempotency key on create (same key + same payload
// replays, different payload is 409 KEY_REUSED), own-only edit/delete with
// the same validation and audit logging. Declared work still only feeds
// duty-cap evaluation; editing/deleting never rewrites past assignments.
const DECLARED_KINDS = ['offline', 'other_platform', 'declared'];
function checkDeclared(from, to, drivingSec, kind, note) {
  check(to > from && to - from <= 86400000 && DECLARED_KINDS.includes(kind));
  check(drivingSec === undefined || drivingSec === null ||
    (integer(drivingSec) && drivingSec <= (to - from) / 1000));
  check(note === undefined || note === null || plain(note));
}
const declaredView = row => ({ id: row.id || String(row._id), start: row.start, end: row.end,
  kind: row.kind, drivingSec: row.drivingSec, note: row.note,
  version: row.version, createdAt: row.createdAt, updatedAt: row.updatedAt });
router.post('/driver/declared-work', authenticate, allow('driver'), async (req, res) => {
  const { start, end, drivingSec, kind, note, key } = req.body;
  const from = date(start), to = date(end);
  checkDeclared(from, to, drivingSec, kind, note);
  check(key === undefined || keyOk(key));
  const result = await transaction(async session => {
    const profile = await M.DriverProfile.findOne({ user: req.user._id }).session(session);
    check(profile, 'DRIVER_PROFILE_REQUIRED', 409);
    if (key !== undefined) {
      const existing = await M.DeclaredWork.findOne({ idempotencyKey: key }).session(session);
      if (existing) {
        check(String(existing.user) === String(req.user._id) &&
          +existing.start === +from && +existing.end === +to &&
          (existing.drivingSec ?? undefined) === (drivingSec ?? undefined) &&
          existing.kind === kind &&
          (existing.note ?? undefined) === (note ?? undefined), 'KEY_REUSED', 409);
        return { ...declaredView(existing), replayed: true };
      }
    }
    const [row] = await M.DeclaredWork.create([{ driver: profile._id, user: req.user._id,
      start: from, end: to, drivingSec, kind, declaredBy: req.user._id, note,
      idempotencyKey: key }], { session });
    await M.AuditLog.create([{ actor: req.user._id, action: 'driver.declared-work:' + kind,
      target: String(profile._id), requestId: req.id }], { session });
    return declaredView(row);
  });
  res.status(201).json(result);
});
router.get('/driver/declared-work', authenticate, allow('driver'), async (req, res) => {
  const profile = await M.DriverProfile.findOne({ user: req.user._id }).select('_id');
  if (!profile) return res.json({ rows: [], more: false });
  return listRows(req, res, M.DeclaredWork, { driver: profile._id },
    'start end drivingSec kind note version idempotencyKey createdAt updatedAt', { start: -1 });
});
async function ownDeclaredWork(session, req) {
  const row = await M.DeclaredWork.findById(req.params.id).session(session);
  check(row, 'NOT_FOUND', 404);
  check(String(row.user) === String(req.user._id), 'FORBIDDEN', 403);
  return row;
}
router.patch('/driver/declared-work/:id', authenticate, allow('driver'), async (req, res) => {
  check(id(req.params.id));
  const fields = ['start', 'end', 'drivingSec', 'kind', 'note'];
  check(fields.some(f => Object.prototype.hasOwnProperty.call(req.body, f)));
  const result = await transaction(async session => {
    const row = await ownDeclaredWork(session, req);
    const from = req.body.start !== undefined ? date(req.body.start) : row.start;
    const to = req.body.end !== undefined ? date(req.body.end) : row.end;
    const drivingSec = req.body.drivingSec !== undefined ? req.body.drivingSec : row.drivingSec;
    const kind = req.body.kind !== undefined ? req.body.kind : row.kind;
    const note = req.body.note !== undefined ? req.body.note : row.note;
    checkDeclared(from, to, drivingSec, kind, note);
    row.start = from; row.end = to;
    row.drivingSec = drivingSec === null ? undefined : drivingSec;
    row.kind = kind;
    row.note = note === null ? undefined : note;
    row.version++;
    await row.save({ session });
    await M.AuditLog.create([{ actor: req.user._id, action: 'driver.declared-work.update:' + kind,
      target: String(row._id), requestId: req.id }], { session });
    return declaredView(row);
  });
  res.json(result);
});
router.delete('/driver/declared-work/:id', authenticate, allow('driver'), async (req, res) => {
  check(id(req.params.id));
  const result = await transaction(async session => {
    const row = await ownDeclaredWork(session, req);
    const deletedId = row.id;
    await row.deleteOne({ session });
    await M.AuditLog.create([{ actor: req.user._id, action: 'driver.declared-work.delete:' + row.kind,
      target: String(deletedId), requestId: req.id }], { session });
    return { deleted: true, id: deletedId };
  });
  res.json(result);
});
async function declaredWorkFor(session, driverId, from, to) {
  const rows = await M.DeclaredWork.find({ driver: driverId, start: { $lt: to }, end: { $gt: from } })
    .select('start end drivingSec kind').limit(200).session(session);
  return rows.map(r => ({ start: r.start, end: r.end, drivingSec: r.drivingSec, kind: r.kind }));
}

// --- Surat / invite-only launch gate -----------------------------------------
staffRoute('post', '/control/launch-invites', 'operations', async (req, res) => {
  const { partner, branch, city, serviceAreas, reason: why } = req.body;
  check(id(partner) && (branch === undefined || id(branch)) && plain(city) && reason(why) &&
    (serviceAreas === undefined || (Array.isArray(serviceAreas) && serviceAreas.length <= 20 &&
      serviceAreas.every(a => plain(a)))));
  const row = await audited(req, 'launch.invite:' + city + ':' + why, partner, async session => {
    check(await User.exists({ _id: partner, role: 'partner', accountStatus: 'active' }).session(session),
      'PARTNER_REQUIRED', 409);
    const [created] = await M.LaunchInvite.create([{ partner, branch, city: city.trim(),
      serviceAreas: serviceAreas || [city.trim()], status: 'invited',
      invitedBy: req.user._id, reason: why,
      history: [historyEntry('invited', req.user._id, why)] }], { session });
    return created;
  });
  res.status(201).json({ id: row.id, status: row.status, city: row.city });
});
staffRoute('post', '/control/launch-invites/:id/decision', 'operations', async (req, res) => {
  const { action, reason: why } = req.body;
  check(id(req.params.id) && ['approved', 'revoked'].includes(action) && reason(why));
  const row = await audited(req, 'launch.invite.' + action + ':' + why, req.params.id, async session => {
    const invite = await M.LaunchInvite.findById(req.params.id).session(session);
    check(invite, 'NOT_FOUND', 404);
    if (action === 'approved') {
      check(invite.status === 'invited', 'STALE_INVITE', 409);
      check(require('./staff').soleAdmin() || String(invite.invitedBy) !== String(req.user._id), 'INVITER_CANNOT_APPROVE', 403);
      invite.status = 'approved'; invite.approvedBy = req.user._id;
    } else {
      check(invite.status !== 'revoked', 'STALE_INVITE', 409);
      invite.status = 'revoked';
    }
    invite.reason = why; invite.version++;
    appendHistory(invite, action, req.user._id, why);
    await invite.save({ session });
    return invite;
  });
  res.json({ id: row.id, status: row.status });
});
staffRoute('get', '/control/launch-invites', 'operations', (req, res) =>
  listRows(req, res, M.LaunchInvite,
    req.query.partner && id(req.query.partner) ? { partner: req.query.partner } : {},
    'partner branch city serviceAreas status invitedBy approvedBy reason createdAt updatedAt history',
    { _id: -1 }, withHistory));
// Gate for new quotes under an owner policy: approved invite covering the
// pilot city for this partner (and branch when the invite is branch-scoped),
// partner approved, and no active launch freeze.
async function assertLaunchAllowed(session, { partner, branch, policy }) {
  const p = owner.normalizeOwnerPolicy(policy);
  if (!p) return;
  check(!await M.LaunchFreeze.exists({ active: true }).session(session), 'LAUNCH_FROZEN', 503);
  const invites = await M.LaunchInvite.find({ partner, status: 'approved' }).session(session);
  const covering = invites.find(i => (!i.branch || String(i.branch) === String(branch)) &&
    (i.serviceAreas?.length ? i.serviceAreas : [i.city]).some(a => p.launch.approvedServiceAreas.includes(a)));
  const partnerApproved = await User.exists(
    { _id: partner, role: 'partner', partnerStatus: 'approved', accountStatus: 'active' }).session(session);
  const gate = owner.launchGate(p, { city: covering ? p.launch.pilotCity : null,
    partnerInvited: Boolean(covering), partnerApproved: Boolean(partnerApproved) });
  check(gate.allowed, 'LAUNCH_GATE:' + gate.reasons.join(','), 409);
}

// --- Launch metrics automation ------------------------------------------------
// Attempts/failures are recorded by engine paths (and staff severe-event
// reports). Assessment over the rolling window creates a freeze on severe
// events and flags rollback review above the owner trigger. Release is a
// staff decision; nothing auto-rollbacks destructively.
async function recordLaunchEvent(session, { kind, failureKind, dedupeKey, target, at = new Date() }) {
  if (dedupeKey && await M.LaunchMetricEvent.exists({ dedupeKey }).session(session)) return null;
  const [row] = await M.LaunchMetricEvent.create(
    [{ kind, failureKind, dedupeKey, target, at }], { session });
  return row;
}
// Tranche 6: assessment is split into a pure read and an explicit action.
// opts.createFreeze (default true, preserving the Tranche 4 export
// behaviour for the severe-event path) controls whether a freeze row is
// created when the verdict demands one; opts.assessmentOnly marks the
// read-only shape. freezeWouldTrigger means the verdict demands a freeze
// and none is active yet, i.e. an assessing write would create one.
async function assessLaunch(session, policy, at = new Date(), opts = {}) {
  const createFreeze = opts.createFreeze !== false;
  const p = owner.normalizeOwnerPolicy(policy) || owner.DEFAULT_OWNER_POLICY;
  const from = new Date(+at - p.launch.rollback.windowSec * 1000);
  // Sequential, not Promise.all: parallel operations on one transaction
  // session conflict (ConflictingOperationInProgress) on a replica set.
  const attempts = await M.LaunchMetricEvent
    .countDocuments({ kind: 'attempt', at: { $gte: from, $lte: at } }).session(session);
  const unexpected = await M.LaunchMetricEvent
    .countDocuments({ kind: 'unexpected_failure', at: { $gte: from, $lte: at } }).session(session);
  const severeRows = await M.LaunchMetricEvent.find({ kind: 'severe', at: { $gte: from, $lte: at } })
    .select('failureKind').limit(50).session(session);
  const verdict = owner.rollbackAssessment(p, { attempts, unexpectedFailures: unexpected,
    windowSec: p.launch.rollback.windowSec, severeEvents: severeRows.map(r => r.failureKind) });
  let freeze = await M.LaunchFreeze.findOne({ active: true }).sort({ createdAt: -1 }).session(session);
  const freezeWouldTrigger = Boolean(verdict.freeze && !freeze);
  if (freezeWouldTrigger && createFreeze) {
    [freeze] = await M.LaunchFreeze.create([{ active: true,
      reason: 'Severe launch event: ' + verdict.severeEvents.join(','),
      severeEvent: verdict.severeEvents[0] }], { session });
  }
  return { ...verdict, attempts, unexpectedFailures: unexpected,
    windowSec: p.launch.rollback.windowSec, freezeId: freeze?.id || null,
    frozen: Boolean(freeze), freezeWouldTrigger,
    assessmentOnly: opts.assessmentOnly === true };
}
staffRoute('post', '/control/launch-metrics/severe', 'operations', async (req, res) => {
  const { failureKind, reason: why, key } = req.body;
  check(owner.DEFAULT_OWNER_POLICY.launch.freezeOn.includes(failureKind) && reason(why) && keyOk(key));
  const result = await audited(req, 'launch.severe:' + failureKind + ':' + why, failureKind, async session => {
    await recordLaunchEvent(session, { kind: 'severe', failureKind, dedupeKey: key, target: why });
    return assessLaunch(session, {});
  });
  res.json(result);
});
// Pure read (Tranche 6): never creates a freeze. Reports the verdict, the
// window counts, any existing active freeze, and whether an assessment
// would trigger a new freeze.
staffRoute('get', '/control/launch-metrics', 'operations', async (req, res) => {
  res.json(await assessLaunch(null, {}, new Date(),
    { createFreeze: false, assessmentOnly: true }));
});
// Explicit audited assessment: same shape with assessmentOnly:false, and
// creates the freeze when the verdict demands one.
staffRoute('post', '/control/launch-metrics/assess', 'operations', async (req, res) => {
  const { reason: why } = req.body;
  check(reason(why));
  const result = await audited(req, 'launch.metrics.assess:' + why, 'launch',
    session => assessLaunch(session, {}, new Date(),
      { createFreeze: true, assessmentOnly: false }));
  res.json(result);
});
// Freeze history (active + released), operations scope.
const FREEZE_FIELDS =
  'active reason severeEvent releasedBy releasedAt releaseReason createdAt updatedAt';
staffRoute('get', '/control/launch-freezes', 'operations', (req, res) =>
  listRows(req, res, M.LaunchFreeze, {}, FREEZE_FIELDS));
staffRoute('get', '/control/launch-freezes/:id', 'operations', async (req, res) => {
  check(id(req.params.id));
  const row = await M.LaunchFreeze.findById(req.params.id).select(FREEZE_FIELDS).lean();
  check(row, 'NOT_FOUND', 404);
  res.json({ ...row, row });
});
staffRoute('post', '/control/launch-freeze/release', 'operations', async (req, res) => {
  const { reason: why } = req.body;
  check(reason(why));
  const result = await audited(req, 'launch.freeze.release:' + why, 'launch', async session => {
    const freeze = await M.LaunchFreeze.findOne({ active: true }).sort({ createdAt: -1 }).session(session);
    check(freeze, 'NO_ACTIVE_FREEZE', 409);
    freeze.active = false; freeze.releasedBy = req.user._id;
    freeze.releasedAt = new Date(); freeze.releaseReason = why; freeze.version++;
    await freeze.save({ session });
    return { released: true, freezeId: freeze.id, automaticDestructiveRollback: false };
  });
  res.json(result);
});

module.exports = { router, effectiveCommission, snapshotCommission, approvedExemption,
  generateStatement, refreshStatementStatus, deriveStatement, assertPartnerNotRestricted,
  declaredWorkFor, assertLaunchAllowed, recordLaunchEvent, assessLaunch };
