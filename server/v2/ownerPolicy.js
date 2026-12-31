'use strict';
// TRIPZOVA owner policy (Tranche 3).
//
// Source: TRIPZOVA_OWNER_ANSWERS.pdf (30 Dec 2026), approved by the owner as
// CONFIGURABLE POLICY, not as live terms. Nothing in this module publishes a
// policy, enables payments, or changes production defaults: a booking policy
// only carries these rules when it explicitly embeds an `ownerPolicy` object
// (see pricing.js / policies.js), and every quote/booking snapshots the exact
// normalized copy it was sold under. Policies without `ownerPolicy` keep the
// pre-Tranche-3 behaviour and existing snapshots are never rewritten.
//
// Values below are the owner-approved defaults. normalizeOwnerPolicy() accepts
// partial overrides (configuration, not hard-coded call sites) but enforces
// the owner caps as validation bounds, so a config edit cannot silently raise
// commission above 7.5%, turn on surge/night charges, enable online payments,
// tours/coupons/rewards, monitored-SOS claims, or evidence auto-deletion.
// Relaxing any bound requires a new policy version and fresh owner approval.
const { fail } = require('./core');

const OWNER_POLICY_VERSION = 'owner-2026-12-30-v1';
const IST_OFFSET_MS = 5.5 * 3600000; // Asia/Kolkata, no DST.
const integer = n => Number.isSafeInteger(n) && n >= 0;
const object = x => x && typeof x === 'object' && !Array.isArray(x);
const check = (ok, code = 'INVALID_OWNER_POLICY', status = 422) => { if (!ok) fail(status, code); };
const clone = x => structuredClone(x);
function deepFreeze(x) {
  if (object(x) || Array.isArray(x)) { for (const v of Object.values(x)) deepFreeze(v); Object.freeze(x); }
  return x;
}
// Half-up paise arithmetic on BigInt so large fares never lose precision.
const bpsOf = (amountPaise, bps) => Number((BigInt(amountPaise) * BigInt(bps) + 5000n) / 10000n);
function amount(n, code = 'INVALID_AMOUNT') { check(integer(n), code); return n; }
function instant(x, code = 'INVALID_TIME') {
  const t = x instanceof Date ? +x : typeof x === 'string' || typeof x === 'number' ? +new Date(x) : NaN;
  check(Number.isFinite(t), code);
  return t;
}

const DEFAULT_OWNER_POLICY = deepFreeze({
  version: OWNER_POLICY_VERSION,
  stage: 'configurable_not_live',
  commission: {
    standardBps: 500, maxBps: 750,
    // Above-standard rate only under a separately approved partner agreement.
    agreementBps: null, agreementApproved: false, agreementRef: null,
    customerServiceFeePaise: 0, bookingFeePaise: 0, subscriptionRequired: false,
    base: 'service_fare_after_partner_discount_excl_gst_pass_through',
    onCancellationFeeBps: 0, onUnfulfilledBps: 0
  },
  fare: {
    surgeEnabled: false, minimumKmDefault: 0,
    nightChargePaise: 0, nightWindow: { start: '22:00', end: '06:00' },
    requireRateApproval: true, driverAllowanceIncluded: true,
    deadMileageChargeToPassenger: false,
    passThrough: ['tolls', 'parking', 'state_charges'],
    // GST rate/treatment is a CA decision: fields exist, rate stays null
    // (unconfigured) until CA sign-off; totals are tax-inclusive.
    gst: { rateBps: null, taxInclusive: true, breakdownRequired: true, caApprovalRequired: true }
  },
  cancellation: {
    freeBeforeSec: 21600, insideBps: 1000, capPaise: 10000, reviewRequired: true,
    exemptions: ['unconfirmed', 'valid_reason', 'safety', 'operator_failure', 'accepted_flight_delay'],
    noShow: {
      graceSec: 900, bps: 1000, capPaise: 10000,
      requiresDocumentedArrival: true, requiresContactAttempt: true, reviewRequired: true
    }
  },
  cash: {
    enabledForPilot: true, collector: 'assigned_driver_or_authorised_partner',
    reportEqualsAcknowledgement: false, cashWallet: false,
    settlement: {
      timezone: 'Asia/Kolkata', weekStart: 'monday', statementDay: 'monday', dueDay: 'wednesday',
      graceSec: 172800, restrictNewBookingsAfterGrace: true, honourExistingTrips: true,
      automaticBankDebit: false
    }
  },
  onlinePayments: {
    enabled: false, mode: 'sandbox_only', advanceBps: 2000, balanceBps: 8000,
    advanceAfter: 'operator_confirmation', fullOnlineLater: true,
    refundInitiateWorkingDays: 2, bankCreditWorkingDays: [5, 10]
  },
  duty: {
    maxDrivingSec: 28800, maxDutySec: 28800, rollingWindowSec: 86400,
    restSec: 1800, restAfterSec: 14400, offBetweenDutySec: 43200,
    countDeclaredWork: true, reliefDriverPreferred: true
  },
  safety: {
    monitored: false, emergencyNumber: '112', ackTargetSec: 300, coverageTarget: '24x7',
    dutyOfficerAssigned: false, backupAssigned: false,
    coverageVerified: false, escalationVerified: false, deliveryVerified: false, drillVerified: false
  },
  evidence: {
    scanner: 'clamav_adapter', failClosed: true, manualBypass: false,
    retentionMonths: 12, autoDelete: false, legalApprovalRequiredForDeletion: true
  },
  launch: {
    mode: 'invite_only', pilotCity: 'Surat', approvedServiceAreas: ['Surat'],
    rollback: { failureBps: 200, windowSec: 1800, minAttempts: 50 },
    freezeOn: ['duplicate_booking', 'data_exposure', 'data_corruption', 'payment_mismatch', 'unsafe_dispatch']
  },
  scope: {
    rides: true, tours: false, coupons: false, rewards: false, immediate: false,
    rideTypes: ['scheduled', 'local', 'airport', 'outstation', 'return', 'multi_stop', 'rental']
  }
});

function merge(base, override, path = '') {
  if (override === undefined) return clone(base);
  if (Array.isArray(base)) { check(Array.isArray(override)); return clone(override); }
  if (object(base)) {
    check(object(override));
    for (const k of Object.keys(override)) check(Object.hasOwn(base, k), 'INVALID_OWNER_POLICY');
    return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, merge(v, override[k], path + k + '.')]));
  }
  return override;
}

function validateOwnerPolicy(p) {
  check(object(p) && p.version === OWNER_POLICY_VERSION && p.stage === 'configurable_not_live');
  const c = p.commission;
  check(integer(c.standardBps) && integer(c.maxBps) && c.standardBps > 0 &&
    c.standardBps <= c.maxBps && c.maxBps <= 750);
  check(c.agreementBps === null || (integer(c.agreementBps) && c.agreementBps <= c.maxBps &&
    (c.agreementBps <= c.standardBps ||
      (c.agreementApproved === true && typeof c.agreementRef === 'string' && c.agreementRef.trim().length >= 3))));
  check(c.customerServiceFeePaise === 0 && c.bookingFeePaise === 0 && c.subscriptionRequired === false &&
    c.onCancellationFeeBps === 0 && c.onUnfulfilledBps === 0 &&
    c.base === 'service_fare_after_partner_discount_excl_gst_pass_through');
  const f = p.fare;
  check(f.surgeEnabled === false && f.minimumKmDefault === 0 && f.nightChargePaise === 0 &&
    f.requireRateApproval === true && f.driverAllowanceIncluded === true &&
    f.deadMileageChargeToPassenger === false);
  check(/^\d{2}:\d{2}$/.test(f.nightWindow.start) && /^\d{2}:\d{2}$/.test(f.nightWindow.end));
  check(Array.isArray(f.passThrough) && f.passThrough.every(x => ['tolls', 'parking', 'state_charges'].includes(x)) &&
    new Set(f.passThrough).size === f.passThrough.length);
  check((f.gst.rateBps === null || (integer(f.gst.rateBps) && f.gst.rateBps <= 10000)) &&
    f.gst.taxInclusive === true && f.gst.breakdownRequired === true && f.gst.caApprovalRequired === true);
  const x = p.cancellation;
  check(integer(x.freeBeforeSec) && x.freeBeforeSec >= 21600 &&
    integer(x.insideBps) && x.insideBps <= 1000 && integer(x.capPaise) && x.capPaise <= 10000 &&
    x.reviewRequired === true && Array.isArray(x.exemptions) &&
    x.exemptions.every(e => DEFAULT_OWNER_POLICY.cancellation.exemptions.includes(e)));
  check(integer(x.noShow.graceSec) && x.noShow.graceSec >= 900 &&
    integer(x.noShow.bps) && x.noShow.bps <= 1000 && integer(x.noShow.capPaise) && x.noShow.capPaise <= 10000 &&
    x.noShow.requiresDocumentedArrival === true && x.noShow.requiresContactAttempt === true &&
    x.noShow.reviewRequired === true);
  check(p.cash.enabledForPilot === true && p.cash.reportEqualsAcknowledgement === false &&
    p.cash.cashWallet === false && p.cash.settlement.timezone === 'Asia/Kolkata' &&
    p.cash.settlement.weekStart === 'monday' && p.cash.settlement.statementDay === 'monday' &&
    p.cash.settlement.dueDay === 'wednesday' && p.cash.settlement.graceSec === 172800 &&
    p.cash.settlement.restrictNewBookingsAfterGrace === true &&
    p.cash.settlement.honourExistingTrips === true && p.cash.settlement.automaticBankDebit === false);
  const pay = p.onlinePayments;
  check(pay.enabled === false && pay.mode === 'sandbox_only' &&
    pay.advanceBps === 2000 && pay.balanceBps === 8000 &&
    pay.advanceAfter === 'operator_confirmation' &&
    pay.refundInitiateWorkingDays === 2 &&
    JSON.stringify(pay.bankCreditWorkingDays) === '[5,10]');
  const d = p.duty;
  check(integer(d.maxDrivingSec) && d.maxDrivingSec > 0 && d.maxDrivingSec <= 28800 &&
    integer(d.maxDutySec) && d.maxDutySec > 0 && d.maxDutySec <= 28800 &&
    d.rollingWindowSec === 86400 && integer(d.restSec) && d.restSec >= 1800 &&
    integer(d.restAfterSec) && d.restAfterSec > 0 && d.restAfterSec <= 14400 &&
    integer(d.offBetweenDutySec) && d.offBetweenDutySec >= 43200 && d.countDeclaredWork === true);
  const s = p.safety;
  check(s.emergencyNumber === '112' && s.ackTargetSec === 300 && s.coverageTarget === '24x7' &&
    [s.monitored, s.dutyOfficerAssigned, s.backupAssigned, s.coverageVerified,
     s.escalationVerified, s.deliveryVerified, s.drillVerified].every(v => typeof v === 'boolean'));
  // A monitored-SOS claim is only representable once staffing, escalation,
  // real delivery and drills are all verified; otherwise it must stay false.
  check(s.monitored === false || (s.dutyOfficerAssigned && s.backupAssigned && s.coverageVerified &&
    s.escalationVerified && s.deliveryVerified && s.drillVerified));
  check(p.evidence.scanner === 'clamav_adapter' && p.evidence.failClosed === true &&
    p.evidence.manualBypass === false && p.evidence.retentionMonths === 12 &&
    p.evidence.autoDelete === false && p.evidence.legalApprovalRequiredForDeletion === true);
  check(p.launch.mode === 'invite_only' && p.launch.pilotCity === 'Surat' &&
    Array.isArray(p.launch.approvedServiceAreas) && p.launch.approvedServiceAreas.includes('Surat') &&
    p.launch.approvedServiceAreas.every(a => typeof a === 'string' && a.trim()) &&
    p.launch.rollback.failureBps === 200 && p.launch.rollback.windowSec === 1800 &&
    p.launch.rollback.minAttempts === 50 &&
    p.launch.freezeOn.every(e => DEFAULT_OWNER_POLICY.launch.freezeOn.includes(e)));
  check(p.scope.rides === true && p.scope.tours === false && p.scope.coupons === false &&
    p.scope.rewards === false && typeof p.scope.immediate === 'boolean' &&
    Array.isArray(p.scope.rideTypes) &&
    p.scope.rideTypes.every(t => DEFAULT_OWNER_POLICY.scope.rideTypes.includes(t)));
  return p;
}

// Partial config in, complete validated frozen policy out. `undefined` means
// "no owner policy attached" and stays undefined (legacy behaviour).
function normalizeOwnerPolicy(input) {
  if (input === undefined || input === null) return undefined;
  check(object(input));
  return deepFreeze(validateOwnerPolicy(merge(DEFAULT_OWNER_POLICY, input)));
}
const snapshotOwnerPolicy = input => {
  const p = normalizeOwnerPolicy(input);
  return p ? clone(p) : undefined;
};

// --- Commission -----------------------------------------------------------
function commissionRateBps(policy) {
  const p = normalizeOwnerPolicy(policy) || DEFAULT_OWNER_POLICY;
  const c = p.commission;
  return c.agreementBps !== null && c.agreementBps > c.standardBps && c.agreementApproved
    ? c.agreementBps : c.standardBps;
}
// Eligible base: amount payable for the service after partner-funded
// discounts (already netted in payablePaise), plus any platform-funded
// subsidy (TRIPZOVA's cost, partner still earns on the full fare), excluding
// GST and itemised pass-through tolls/parking/state charges.
function eligibleFarePaise({ payablePaise, platformSubsidyPaise = 0, passThroughPaise = 0, gstPaise = 0 } = {}) {
  amount(payablePaise); amount(platformSubsidyPaise); amount(passThroughPaise); amount(gstPaise);
  const eligible = payablePaise + platformSubsidyPaise - passThroughPaise - gstPaise;
  check(eligible >= 0, 'INVALID_COMMISSION_BASE');
  return eligible;
}
function commissionFor(policy, amounts) {
  const bps = commissionRateBps(policy);
  const eligible = eligibleFarePaise(amounts);
  const commissionPaise = bpsOf(eligible, bps);
  return { bps, eligibleFarePaise: eligible, commissionPaise, partnerPaise: eligible - commissionPaise };
}
// Proportional reversal for an eligible refunded service amount; never more
// than the commission originally taken, never on cancellation fees.
function commissionReversal({ commissionPaise, eligibleFarePaise: eligible, refundedEligiblePaise } = {}) {
  amount(commissionPaise); amount(eligible); amount(refundedEligiblePaise);
  if (!eligible || !refundedEligiblePaise) return 0;
  const refunded = Math.min(refundedEligiblePaise, eligible);
  return Math.min(commissionPaise,
    Number((BigInt(commissionPaise) * BigInt(refunded) * 2n + BigInt(eligible)) / (2n * BigInt(eligible))));
}

// --- Fare -----------------------------------------------------------------
// GST breakdown fields for a tax-inclusive total. Without a CA-approved rate
// the amounts are null and status says so; no rate is invented.
function fareBreakdown(policy, { totalPaise, lines = [] } = {}) {
  const p = normalizeOwnerPolicy(policy) || DEFAULT_OWNER_POLICY;
  amount(totalPaise);
  const passThroughPaise = lines
    .filter(l => p.fare.passThrough.includes(l.label))
    .reduce((n, l) => n + amount(l.amountPaise), 0);
  const rateBps = p.fare.gst.rateBps;
  let gst;
  if (rateBps === null) {
    gst = { status: 'ca_approval_required', rateBps: null, taxInclusive: true,
      taxablePaise: null, totalGstPaise: null, cgstPaise: null, sgstPaise: null, igstPaise: null };
  } else {
    const taxablePaise = Number((BigInt(totalPaise) * 10000n * 2n + BigInt(10000 + rateBps)) /
      (2n * BigInt(10000 + rateBps)));
    const totalGstPaise = totalPaise - taxablePaise;
    const cgstPaise = Math.floor(totalGstPaise / 2);
    gst = { status: 'configured', rateBps, taxInclusive: true, taxablePaise,
      totalGstPaise, cgstPaise, sgstPaise: totalGstPaise - cgstPaise, igstPaise: 0 };
  }
  return {
    surgePaise: 0, nightPaise: p.fare.nightChargePaise, minimumKmDefault: p.fare.minimumKmDefault,
    passThroughPaise, serviceFarePaise: totalPaise - passThroughPaise, totalPaise, gst
  };
}
// Extra km/hour may only be charged from an approved tariff; absent tariff
// blocks the charge instead of silently pricing it at zero.
function extraCharge({ kind, quantity, tariffPaise } = {}) {
  check(['km', 'hour', 'minute'].includes(kind) && integer(quantity), 'INVALID_EXTRA');
  if (!quantity) return 0;
  check(integer(tariffPaise) && tariffPaise > 0, 'TARIFF_ABSENT', 409);
  return kind === 'km' ? Math.ceil(quantity * tariffPaise / 1000) : quantity * tariffPaise;
}

// --- Cancellation / no-show ----------------------------------------------
function cancellationFee(policy, { farePaise, secondsBeforePickup, confirmed = true, exemption = null } = {}) {
  const p = normalizeOwnerPolicy(policy) || DEFAULT_OWNER_POLICY;
  amount(farePaise);
  check(Number.isFinite(secondsBeforePickup), 'INVALID_TIME');
  const rule = p.cancellation;
  if (!confirmed || (exemption && rule.exemptions.includes(exemption)))
    return { feePaise: 0, maxFeePaise: 0, free: true, reviewRequired: false,
      reason: !confirmed ? 'unconfirmed' : exemption };
  if (secondsBeforePickup >= rule.freeBeforeSec)
    return { feePaise: 0, maxFeePaise: 0, free: true, reviewRequired: false, reason: 'free_window' };
  const maxFeePaise = Math.min(rule.capPaise, bpsOf(farePaise, rule.insideBps), farePaise);
  // Inside the window the fee is "up to" the cap, subject to documented
  // review; the previewed/charged amount is the maximum, never stacked.
  return { feePaise: maxFeePaise, maxFeePaise, free: false, reviewRequired: rule.reviewRequired,
    reason: 'inside_free_window' };
}
function noShowFee(policy, { farePaise, documentedArrival = false, arrivedAt, now = Date.now(),
  contactAttempted = false, reviewed = false, validReason = false } = {}) {
  const p = normalizeOwnerPolicy(policy) || DEFAULT_OWNER_POLICY;
  amount(farePaise);
  const rule = p.cancellation.noShow;
  const missing = [];
  if (validReason) missing.push('valid_reason_waiver');
  if (rule.requiresDocumentedArrival && !documentedArrival) missing.push('documented_arrival');
  if (!arrivedAt || instant(now) - instant(arrivedAt) < rule.graceSec * 1000) missing.push('grace_period');
  if (rule.requiresContactAttempt && !contactAttempted) missing.push('contact_attempt');
  if (rule.reviewRequired && !reviewed) missing.push('review');
  if (missing.length)
    return { feePaise: 0, maxFeePaise: 0, chargeable: false, missing, automaticDebit: false };
  const maxFeePaise = Math.min(rule.capPaise, bpsOf(farePaise, rule.bps), farePaise);
  return { feePaise: maxFeePaise, maxFeePaise, chargeable: true, missing: [], automaticDebit: false };
}

// --- Cash ledger / weekly settlement --------------------------------------
// A driver report is never a collection: only customer acknowledgement moves
// cash to collected (engine.js enforces the same split in postings).
function cashState({ reportedCash = null, collectedPaise = 0, duePaise = null } = {}) {
  const reported = integer(reportedCash) && reportedCash > 0 ? reportedCash : null;
  const collected = integer(collectedPaise) ? collectedPaise : 0;
  if (reported && collected && collected !== reported) return 'disputed';
  if (reported && collected === reported)
    return duePaise !== null && collected < duePaise ? 'acknowledged_partial' : 'acknowledged';
  if (reported) return 'reported_unacknowledged';
  if (collected) return 'acknowledged_without_report';
  return 'unreported';
}
// IST Monday-Sunday week containing `at`. Statement the following Monday,
// commission due by end of Wednesday IST, then a 48-hour grace period.
function settlementWindow(at = Date.now()) {
  const t = instant(at);
  const ist = new Date(t + IST_OFFSET_MS);
  const mondayOffset = (ist.getUTCDay() + 6) % 7;
  const weekStart = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - mondayOffset) - IST_OFFSET_MS;
  const day = 86400000;
  return {
    timezone: 'Asia/Kolkata',
    weekStart: new Date(weekStart), weekEnd: new Date(weekStart + 7 * day),
    statementAt: new Date(weekStart + 7 * day),
    dueBy: new Date(weekStart + 10 * day), // end of Wednesday IST (exclusive)
    graceUntil: new Date(weekStart + 10 * day + DEFAULT_OWNER_POLICY.cash.settlement.graceSec * 1000)
  };
}
function evaluateSettlement(policy, { at = Date.now(), completedAt, amountDuePaise = 0,
  paidPaise = 0, disputeApproved = false } = {}) {
  const p = normalizeOwnerPolicy(policy) || DEFAULT_OWNER_POLICY;
  amount(amountDuePaise); amount(paidPaise);
  const window = settlementWindow(completedAt ?? at);
  const now = instant(at);
  const outstandingPaise = Math.max(0, amountDuePaise - paidPaise);
  let status;
  if (!outstandingPaise) status = 'settled';
  else if (disputeApproved) status = 'dispute_approved';
  else if (now < +window.statementAt) status = 'accruing';
  else if (now < +window.dueBy) status = 'due';
  else if (now < +window.graceUntil) status = 'grace';
  else status = 'restricted';
  return {
    status, outstandingPaise, window,
    restrictNewBookings: status === 'restricted' && p.cash.settlement.restrictNewBookingsAfterGrace,
    honourExistingTrips: p.cash.settlement.honourExistingTrips,
    automaticBankDebit: false
  };
}

// --- Online payments (calculation only; collection stays disabled) --------
function advanceSplit(policy, totalPaise) {
  const p = normalizeOwnerPolicy(policy) || DEFAULT_OWNER_POLICY;
  amount(totalPaise);
  const advancePaise = bpsOf(totalPaise, p.onlinePayments.advanceBps);
  return { enabled: false, collectable: false, advanceBps: p.onlinePayments.advanceBps,
    advancePaise, balanceBps: p.onlinePayments.balanceBps, balancePaise: totalPaise - advancePaise };
}
function addWorkingDays(at, days) {
  check(integer(days), 'INVALID_TIME');
  let t = instant(at) + IST_OFFSET_MS, remaining = days;
  while (remaining > 0) {
    t += 86400000;
    const dow = new Date(t).getUTCDay();
    if (dow !== 0 && dow !== 6) remaining--;
  }
  return new Date(t - IST_OFFSET_MS);
}
// Targets only: initiate within 2 working days of approval; bank credit is
// an estimate 5-10 working days after initiation, never a promised date.
function refundTargets(policy, { approvedAt, initiatedAt = null } = {}) {
  const p = normalizeOwnerPolicy(policy) || DEFAULT_OWNER_POLICY;
  const initiateBy = addWorkingDays(approvedAt, p.onlinePayments.refundInitiateWorkingDays);
  const from = initiatedAt ? new Date(instant(initiatedAt)) : initiateBy;
  const [lo, hi] = p.onlinePayments.bankCreditWorkingDays;
  return { initiateBy, bankCreditEstimate: [addWorkingDays(from, lo), addWorkingDays(from, hi)],
    bankCreditPromised: false };
}

// --- Driver duty ------------------------------------------------------------
// Periods: {start,end,drivingSec?,kind?}. Declared offline/other-platform
// work counts the same as platform work. Driving defaults to the full period
// (conservative) when no driving split is supplied. Rest breaks inside the
// candidate split continuous work; a gap >= restSec also resets it.
function evaluateDuty(policy, { periods = [], candidate, declaredWork = [], checkOffBetween = false } = {}) {
  const p = normalizeOwnerPolicy(policy) || DEFAULT_OWNER_POLICY;
  const d = p.duty;
  check(candidate && instant(candidate.end) > instant(candidate.start), 'INVALID_DUTY_PERIOD');
  const norm = x => {
    const start = instant(x.start), end = instant(x.end);
    check(end > start, 'INVALID_DUTY_PERIOD');
    const dutySec = (end - start) / 1000;
    const drivingSec = x.drivingSec === undefined ? dutySec : x.drivingSec;
    check(Number.isFinite(drivingSec) && drivingSec >= 0 && drivingSec <= dutySec, 'INVALID_DUTY_PERIOD');
    return { start, end, dutySec, drivingSec, kind: x.kind || 'work' };
  };
  const work = [...periods, ...declaredWork].map(norm);
  const cand = norm(candidate);
  const all = [...work, cand].sort((a, b) => a.start - b.start);
  const violations = [];
  // Rolling 24h caps, windows anchored at every period start and at
  // candidate end minus the window (the binding windows).
  const anchors = [...all.map(x => x.start), cand.end - d.rollingWindowSec * 1000];
  let maxDutySec = 0, maxDrivingSec = 0;
  for (const anchor of anchors) {
    const winEnd = anchor + d.rollingWindowSec * 1000;
    let dutySec = 0, drivingSec = 0;
    for (const x of all) {
      const overlap = Math.min(x.end, winEnd) - Math.max(x.start, anchor);
      if (overlap > 0) {
        dutySec += overlap / 1000;
        drivingSec += x.drivingSec * (overlap / (x.end - x.start));
      }
    }
    maxDutySec = Math.max(maxDutySec, dutySec);
    maxDrivingSec = Math.max(maxDrivingSec, drivingSec);
  }
  if (maxDutySec > d.maxDutySec) violations.push('DUTY_CAP_EXCEEDED');
  if (maxDrivingSec > d.maxDrivingSec) violations.push('DRIVING_CAP_EXCEEDED');
  // Continuous work: merge intervals separated by less than the rest break,
  // honouring declared rest breaks inside the candidate.
  const breaks = (candidate.restBreaks || []).map(b => ({ start: instant(b.start), end: instant(b.end) }))
    .filter(b => b.end - b.start >= d.restSec * 1000);
  const segments = [];
  for (const x of all) {
    let parts = [{ start: x.start, end: x.end }];
    for (const b of breaks)
      parts = parts.flatMap(part => b.start > part.start && b.end < part.end
        ? [{ start: part.start, end: b.start }, { start: b.end, end: part.end }] : [part]);
    segments.push(...parts);
  }
  segments.sort((a, b) => a.start - b.start);
  let stretchStart = null, stretchEnd = null, maxContinuousSec = 0;
  for (const seg of segments) {
    if (stretchEnd === null || seg.start - stretchEnd >= d.restSec * 1000) {
      stretchStart = seg.start; stretchEnd = seg.end;
    } else stretchEnd = Math.max(stretchEnd, seg.end);
    maxContinuousSec = Math.max(maxContinuousSec, (stretchEnd - stretchStart) / 1000);
  }
  if (maxContinuousSec > d.restAfterSec) violations.push('REST_REQUIRED');
  if (checkOffBetween) {
    const dutyPeriods = [...work.filter(x => x.kind === 'duty_period'), { ...cand, kind: 'duty_period' }]
      .sort((a, b) => a.start - b.start);
    for (let i = 1; i < dutyPeriods.length; i++)
      if (dutyPeriods[i].start - dutyPeriods[i - 1].end < d.offBetweenDutySec * 1000 &&
          dutyPeriods[i].start >= dutyPeriods[i - 1].end) violations.push('OFF_PERIOD_REQUIRED');
  }
  return { ok: !violations.length, violations: [...new Set(violations)],
    maxDutySec: Math.round(maxDutySec), maxDrivingSec: Math.round(maxDrivingSec),
    maxContinuousSec: Math.round(maxContinuousSec) };
}

// --- Safety -----------------------------------------------------------------
// Until staffing/escalation/delivery/drills are verified, incident reporting
// is unmonitored and 112 is the emergency route. Never claim SOS dispatch.
function safetyStatus(policy) {
  const p = normalizeOwnerPolicy(policy) || DEFAULT_OWNER_POLICY;
  const s = p.safety;
  const monitored = s.monitored && s.dutyOfficerAssigned && s.backupAssigned &&
    s.coverageVerified && s.escalationVerified && s.deliveryVerified && s.drillVerified;
  return {
    monitored, emergencyDispatch: false, emergencyNumber: s.emergencyNumber,
    ackTargetSec: s.ackTargetSec, ackGuaranteed: false, coverageTarget: s.coverageTarget,
    notice: monitored
      ? 'Safety reports go to the designated safety-duty officer. For immediate danger call 112.'
      : 'Safety reports are unmonitored and may not be read immediately. For immediate danger call 112.'
  };
}

// --- Evidence scanner / retention -------------------------------------------
// ClamAV adapter contract: an injected scanner is a function (bytes) =>
// Promise<'clean'|anything else> or an object with scan(bytes). Only the
// exact verdict 'clean' passes; infected/unknown verdicts quarantine; a
// missing adapter disables uploads and a scanner failure is 503 with nothing
// stored. There is no manual-only bypass.
function scannerFn(adapter) {
  if (typeof adapter === 'function') return adapter;
  if (adapter && typeof adapter.scan === 'function') return bytes => adapter.scan(bytes);
  return null;
}
async function scanEvidenceWith(adapter, bytes) {
  const scan = scannerFn(adapter);
  check(scan, 'UPLOAD_DISABLED', 503);
  let verdict;
  try { verdict = await scan(bytes); } catch { fail(503, 'SCANNER_UNAVAILABLE'); }
  return verdict === 'clean' ? 'clean' : 'quarantine';
}
// Retention: 12 months after expiry or offboarding, whichever is later.
// Deletion is never automatic and needs legal approval + no legal hold.
function retentionUntil(policy, { expiresAt = null, offboardedAt = null } = {}) {
  const p = normalizeOwnerPolicy(policy) || DEFAULT_OWNER_POLICY;
  const base = Math.max(expiresAt ? instant(expiresAt) : 0, offboardedAt ? instant(offboardedAt) : 0);
  check(base > 0, 'INVALID_TIME');
  const d = new Date(base);
  d.setUTCMonth(d.getUTCMonth() + p.evidence.retentionMonths);
  return d;
}
function deletionEligible(policy, { now = Date.now(), expiresAt, offboardedAt,
  legalApproval = false, legalHold = false } = {}) {
  const until = retentionUntil(policy, { expiresAt, offboardedAt });
  return { eligible: Boolean(legalApproval && !legalHold && instant(now) > +until),
    autoDelete: false, retentionUntil: until };
}

// --- Launch / rollback / scope ----------------------------------------------
function launchGate(policy, { city, partnerInvited = false, partnerApproved = false } = {}) {
  const p = normalizeOwnerPolicy(policy) || DEFAULT_OWNER_POLICY;
  const reasons = [];
  if (!p.launch.approvedServiceAreas.includes(city)) reasons.push('outside_approved_service_area');
  if (p.launch.mode === 'invite_only' && !partnerInvited) reasons.push('invite_only');
  if (!partnerApproved) reasons.push('partner_not_approved');
  return { allowed: !reasons.length, mode: p.launch.mode, pilotCity: p.launch.pilotCity, reasons };
}
const EXCLUDED_FAILURES = ['no_supply', 'validation', 'user_cancellation'];
const classifyLaunchFailure = kind => EXCLUDED_FAILURES.includes(kind) ? 'excluded' : 'unexpected';
// Rollback review: unexpected booking/hold failures above 2% over 30 minutes
// with at least 50 attempts. Severe events freeze immediately regardless.
function rollbackAssessment(policy, { attempts = 0, unexpectedFailures = 0,
  windowSec = DEFAULT_OWNER_POLICY.launch.rollback.windowSec, severeEvents = [] } = {}) {
  const p = normalizeOwnerPolicy(policy) || DEFAULT_OWNER_POLICY;
  amount(attempts); amount(unexpectedFailures);
  const severe = severeEvents.filter(e => p.launch.freezeOn.includes(e));
  const failureBps = attempts ? Math.floor(unexpectedFailures * 10000 / attempts) : 0;
  const rollbackReview = attempts >= p.launch.rollback.minAttempts &&
    windowSec <= p.launch.rollback.windowSec && failureBps > p.launch.rollback.failureBps;
  return { freeze: severe.length > 0, rollbackReview, failureBps, severeEvents: severe,
    automaticDestructiveRollback: false, preserveCommittedTripsAndLedger: true };
}
const featureEnabled = (policy, name) =>
  Boolean((normalizeOwnerPolicy(policy) || DEFAULT_OWNER_POLICY).scope[name]);

module.exports = {
  OWNER_POLICY_VERSION, DEFAULT_OWNER_POLICY, normalizeOwnerPolicy, snapshotOwnerPolicy,
  validateOwnerPolicy, commissionRateBps, eligibleFarePaise, commissionFor, commissionReversal,
  fareBreakdown, extraCharge, cancellationFee, noShowFee, cashState, settlementWindow,
  evaluateSettlement, advanceSplit, addWorkingDays, refundTargets, evaluateDuty, safetyStatus,
  scannerFn, scanEvidenceWith, retentionUntil, deletionEligible, launchGate,
  classifyLaunchFailure, rollbackAssessment, featureEnabled
};
