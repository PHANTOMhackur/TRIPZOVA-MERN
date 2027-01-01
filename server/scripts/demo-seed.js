'use strict';
/*
 * TRIPZOVA one-command LOCAL demo seed (Tranche 12).
 *
 *   npm run demo:seed            # apply to the local demo DB (default)
 *   npm run demo:seed -- --dry-run   # print documents, connect to nothing
 *
 * Target: MONGO_URI if set, else
 *   mongodb://127.0.0.1:27017/tripzova_demo?replicaSet=tz_demo
 * The guard refuses (exit 2, before connecting, never echoing env values):
 * production mode flags / known live targets (staging-plan
 * productionRefusal + config/isolation.knownLiveTarget), mongodb+srv URIs,
 * non-local hosts, database names other than tripzova_demo /
 * tripzova_development / tripzova_fixture / tripzova_test, provider env
 * vars (the isolation boot shape forbids them locally), and live payment
 * configuration. This script deliberately does NOT load any .env file, so a
 * production URI sitting in .env can never be picked up implicitly.
 *
 * Demo logins (LOCAL DEMO ONLY — never use anywhere else):
 *   customer  demo-customer@example.invalid
 *   partner   demo-partner@example.invalid
 *   driver    demo-driver@example.invalid
 *   admin     demo-admin@example.invalid
 *   password (all four): TripzovaDemo@2026   (stored bcrypt-hashed)
 *   admin MFA recovery code (single-use, restored by re-seeding):
 *     demo-recovery-code-tranche12
 * Admin scopes are seeded on StaffAccess; elevation is via
 * POST /api/v2/control/verify with the recovery code (no STAFF_MFA_KEY
 * needed for recovery codes; TOTP enrolment still needs it). Re-running the
 * seed restores the demo password/status/scopes and a fresh recovery code.
 *
 * Seeded state is labelled demo everywhere it matters: partner/driver/
 * vehicle "approved" states, OperationsReview + Evidence rows
 * (docType "demo-document"), the approved LaunchInvite and
 * CommissionAgreement, and the published demo PolicyRevision (Surat fares/
 * routes) are DEMO shortcuts so booking + demo-payment + partner/driver/
 * admin flows work locally. They are not real clearance and must never be
 * copied to staging/production. Document clearance only passes when the
 * server runs with the printed TRIPZOVA_DOCUMENT_POLICY_JSON.
 *
 * Idempotent: deterministic _ids + upserts. The sample booking chain and
 * the policy revision are insert-only so re-seeding never rewrites a
 * booking the demo user has already acted on.
 */
const { createHash } = require('node:crypto');
const { productionRefusal } = require('./staging-plan');
const isolation = require('../config/isolation');

const DEMO_PASSWORD = 'TripzovaDemo@2026';
const DEMO_RECOVERY_CODE = 'demo-recovery-code-tranche12';
const { VEHICLE_CATEGORIES } = require('../config/ownerDraft');
const DEMO_DOC_TYPE = 'demo-document';
const DEFAULT_MONGO_URI = 'mongodb://127.0.0.1:27017/tripzova_demo?replicaSet=tz_demo';
const ALLOWED_DBS = ['tripzova_demo', 'tripzova_development', 'tripzova_fixture', 'tripzova_test'];
const LOCAL_HOSTS = ['127.0.0.1', 'localhost', '::1', '[::1]'];
const STAFF_SCOPES = ['access', 'operations', 'content', 'finance', 'support', 'safety', 'settings'];

// Deterministic demo ObjectId-shaped hex ids (stable, idempotent upserts).
const oid = n => String(n).padStart(24, '0');
const IDS = {
  customer: oid(1201), partner: oid(1202), driver: oid(1203), admin: oid(1204),
  partnerProfile: oid(1211), branch: oid(1212), driverProfile: oid(1213),
  sedan: oid(1221), suv: oid(1222),
  membershipPartner: oid(1231), membershipDriver: oid(1232),
  scheduleSedan: oid(1241), scheduleSuv: oid(1242), scheduleDriver: oid(1243),
  reviewCommercial: oid(1251), reviewSedan: oid(1252), reviewSuv: oid(1253), reviewDriver: oid(1254),
  evidenceCommercial: oid(1261), evidenceSedan: oid(1262), evidenceSuv: oid(1263), evidenceDriver: oid(1264),
  launchInvite: oid(1271), commissionAgreement: oid(1272), staffAccess: oid(1273),
  policyRevision: oid(1274),
  quote: oid(1281), hold: oid(1282), booking: oid(1283), assignment: oid(1284),
  commitmentVehicle: oid(1285), commitmentDriver: oid(1286), passenger: oid(1287),
  postingFare: oid(1288),
  event1: oid(1291), event2: oid(1292), event3: oid(1293),
  notificationPartner: oid(1294), notificationDriver: oid(1295),
  shiftBase: 1400, // + day offset (0..29)
};
const ACCOUNTS = [
  { role: 'customer', email: 'demo-customer@example.invalid', firstName: 'Demo', lastName: 'Customer', phone: '919000001201' },
  { role: 'partner', email: 'demo-partner@example.invalid', firstName: 'Demo', lastName: 'Partner', phone: '919000001202' },
  { role: 'driver', email: 'demo-driver@example.invalid', firstName: 'Demo', lastName: 'Driver', phone: '919000001203' },
  { role: 'admin', email: 'demo-admin@example.invalid', firstName: 'Demo', lastName: 'Admin', phone: '919000001204' },
];
const DOCUMENT_POLICY = { required: { commercial: [DEMO_DOC_TYPE], vehicle: [DEMO_DOC_TYPE], driver: [DEMO_DOC_TYPE] } };
const digest = value => createHash('sha256').update(value).digest('hex');

// ------------------------------------------------------------ demo policy --
// Surat places + directed route matrix (both directions listed explicitly;
// pricing never infers a reverse route). Distances are demo approximations.
const PLACES = {
  'surat-depot': 'Demo Depot (Surat)',
  'surat-station': 'Surat Railway Station',
  'surat-airport': 'Surat Airport',
  adajan: 'Adajan',
  vesu: 'Vesu',
  athwa: 'Athwa',
  vadodara: 'Vadodara',
};
// [meters, seconds] per unordered pair; emitted in both directions.
const LEGS = {
  'surat-depot|surat-station': [6000, 1200], 'surat-depot|surat-airport': [14000, 2100],
  'surat-depot|adajan': [7000, 1500], 'surat-depot|vesu': [9000, 1800],
  'surat-depot|athwa': [5000, 1100], 'surat-station|surat-airport': [16000, 2400],
  'surat-station|adajan': [8000, 1700], 'surat-station|vesu': [11000, 2000],
  'surat-station|athwa': [4500, 1000], 'surat-airport|adajan': [18000, 2700],
  'surat-airport|vesu': [13000, 2100], 'surat-airport|athwa': [15000, 2300],
  'adajan|vesu': [12000, 2200], 'adajan|athwa': [6000, 1300], 'vesu|athwa': [7000, 1400],
  'surat-depot|vadodara': [155000, 9900], 'surat-station|vadodara': [153000, 9800],
  'surat-airport|vadodara': [166000, 10800], 'adajan|vadodara': [156000, 10200],
  'vesu|vadodara': [162000, 10600], 'athwa|vadodara': [157000, 10300],
};
function demoRoutes() {
  const routes = {};
  for (const [pair, [meters, seconds]] of Object.entries(LEGS)) {
    const [a, b] = pair.split('|');
    routes[a + '>' + b] = { meters, seconds };
    routes[b + '>' + a] = { meters, seconds };
  }
  return routes;
}
function demoRate(perKm, rentalBase) {
  return {
    depot: 'surat-depot', approved: true, minimumKm: 0, perKm,
    allowance: 0, tolls: 0, parking: 0, additional: 0, waitMinute: 200,
    fixed: { 'one_way:surat-station>surat-airport': 49900, 'one_way:surat-airport>surat-station': 49900 },
    rental: { base: rentalBase, minutes: 240, meters: 40000, extraKm: perKm, extraMinute: 300 },
  };
}
// Fares live in the booking policy: seeded as a published PolicyRevision and
// printed as TRIPZOVA_POLICY_JSON (the env fallback app.js requires at boot).
// Owner policy defaults apply (5% commission, free cancel >= 6h, Surat
// invite-only, rides only, scheduled only).
function demoPolicy() {
  return {
    version: 'demo-2026-v1', matrixVersion: 'demo-surat-v1',
    validUntil: '2030-01-01T00:00:00.000Z', confirmation: 'request',
    cashEnabled: true, allowPickupCash: false,
    quoteSec: 900, holdSec: 600, responseSec: 3600, contactSec: 3600,
    dutySec: 28800, restSec: 1800, turnaroundSec: 1800,
    commissionBps: 500, pinAttempts: 3,
    cancellation: [{ minSec: 0, feePaise: 10000 }, { minSec: 21600, feePaise: 0 }],
    bookingTypes: ['one_way', 'round_trip', 'rental'],
    placeLabels: { ...PLACES },
    routes: demoRoutes(),
    rates: { [IDS.sedan]: demoRate(1800, 150000), [IDS.suv]: demoRate(2400, 220000) },
    vehicleCategories: structuredClone(VEHICLE_CATEGORIES),
    ownerPolicy: {},
  };
}

// ------------------------------------------------------------- guard ------
function parseLocalMongoUri(uri) {
  if (typeof uri !== 'string' || !uri) return { ok: false, reason: 'MONGO_URI is missing' };
  if (/^mongodb\+srv:\/\//i.test(uri)) return { ok: false, reason: 'mongodb+srv URIs are never a local demo target' };
  const match = /^mongodb:\/\/(?:[^/@]+@)?([^/?]+)\/([^/?#]+)(?:\?[^#]*)?$/.exec(uri.trim());
  if (!match) return { ok: false, reason: 'MONGO_URI must be mongodb://<local-host>[:port]/<demo-db>' };
  const hosts = match[1].split(',').map(h => h.trim().toLowerCase());
  const db = decodeURIComponent(match[2]);
  for (const hostPort of hosts) {
    const host = hostPort.startsWith('[') ? hostPort.slice(0, hostPort.indexOf(']') + 1) : hostPort.split(':')[0];
    if (!LOCAL_HOSTS.includes(host)) return { ok: false, reason: 'MONGO_URI host is not local (127.0.0.1/localhost only)' };
  }
  if (!ALLOWED_DBS.includes(db)) {
    return { ok: false, reason: 'MONGO_URI database must be one of ' + ALLOWED_DBS.join(', ') };
  }
  return { ok: true, db, hosts };
}

// Pure guard evaluation; reasons non-empty = refuse before connecting.
// Reasons never contain env values.
function demoGuard(env = {}) {
  const reasons = [];
  for (const r of productionRefusal(env)) reasons.push('production-looking environment: ' + r);
  if (isolation.knownLiveTarget(env)) reasons.push('known live target in environment (isolation)');
  for (const key of ['NODE_ENV', 'TRIPZOVA_DEPLOYMENT']) {
    if (env[key] && !['development', 'test'].includes(env[key])) {
      reasons.push(key + ' must be development (or unset) for the demo seed');
    }
  }
  if (env.VERCEL_ENV) reasons.push('VERCEL_ENV is set; demo seed is local-only');
  const providerKeys = Object.keys(env).filter(k => env[k] &&
    /^(GOOGLE_|MSG91_|SMTP_|BREVO_|VAPID_|CLOUDINARY_|ROUTES_API)/.test(k));
  if (providerKeys.length) {
    reasons.push('provider env vars present (' + providerKeys.join(', ') +
      '); unset them — the local isolation shape forbids outbound providers');
  }
  if (env.TRIPZOVA_PAYMENT_MODE === 'live' || env.TRIPZOVA_PAYMENTS_LIVE === 'true' ||
      /^rzp_live_/.test(env.RAZORPAY_KEY_ID || '')) {
    reasons.push('live payment configuration present; demo seed refuses');
  }
  if (env.CLIENT_URL && !env.CLIENT_URL.split(',').every(x => /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(x.trim()))) {
    reasons.push('CLIENT_URL is not a localhost origin');
  }
  const parsed = parseLocalMongoUri(env.MONGO_URI || DEFAULT_MONGO_URI);
  if (!parsed.ok) reasons.push(parsed.reason);
  return { ok: reasons.length === 0, reasons, uri: env.MONGO_URI || DEFAULT_MONGO_URI, db: parsed.db || null };
}

// ---------------------------------------------------------- documents -----
const DAY = 86400000;
// Sample pickup: two days out, 10:00 IST (04:30 UTC), inside the seeded
// 09:00-17:00 IST driver shift.
function samplePickupAt(now) {
  const d = new Date(now.getTime() + 2 * DAY);
  d.setUTCHours(4, 30, 0, 0);
  return d;
}
function demoDocuments(now = new Date(), passwordHash = null) {
  const { price } = require('../v2/pricing');
  const policy = demoPolicy();
  const until = new Date(now.getTime() + 365 * DAY);
  const demo = { demo: true, demoSeed: 'tranche12-demo' };
  const docs = [];
  const add = (collection, document, mode = 'set', insertOnlyFields = []) =>
    docs.push({ collection, document, mode, insertOnlyFields });

  for (const account of ACCOUNTS) {
    add('users', {
      _id: IDS[account.role], ...demo, email: account.email,
      firstName: account.firstName, lastName: account.lastName, role: account.role,
      phone: account.phone, phoneVerified: true, city: 'Surat',
      address: 'Demo address, Surat', authProvider: 'local',
      password: passwordHash || '<bcrypt hash of the demo password>',
      partnerStatus: account.role === 'partner' ? 'approved' : 'not_applicable',
      accountStatus: 'active', authVersion: 0,
    }, 'set', ['authVersion']);
  }
  add('partnerprofiles', {
    _id: IDS.partnerProfile, ...demo, user: IDS.partner,
    businessName: 'Demo Surat Travels', displayName: 'Demo Surat Travels',
    phone: ACCOUNTS[1].phone, email: ACCOUNTS[1].email, city: 'Surat',
    address: 'Demo address, Surat', about: 'DEMO partner profile (local seed only).',
    experienceYears: 1, languages: ['English', 'Hindi', 'Gujarati'],
    partnerType: 'business', profileStatus: 'complete', profilePicture: '',
  });
  add('branches', {
    _id: IDS.branch, ...demo, profile: IDS.partnerProfile, branchCode: 'demo-surat',
    zones: ['Surat'], timezone: 'Asia/Kolkata', status: 'active', version: 0,
  });
  add('memberships', { _id: IDS.membershipPartner, ...demo, user: IDS.partner, branch: IDS.branch, roles: ['owner'], status: 'active', version: 0 });
  add('memberships', { _id: IDS.membershipDriver, ...demo, user: IDS.driver, branch: IDS.branch, roles: ['driver'], status: 'active', version: 0 });
  add('driverprofiles', {
    _id: IDS.driverProfile, ...demo, user: IDS.driver, verifiedPersonRef: 'demo-driver-1',
    documentsUntil: until, status: 'approved', version: 0,
    statusReason: 'DEMO seed approved state — not real clearance', statusChangedAt: now,
  });
  const vehicles = [
    { _id: IDS.sedan, vehicleName: 'Demo Sedan', brand: 'Demo', model: 'Sedan', vehicleNumber: 'DEMO-SEDAN-1', vehicleType: 'sedan', categoryKey: 'sedan', modelKey: 'demo-sedan', seatCapacity: 4, luggageCapacity: 2, fuelType: 'petrol', pricePerKm: 18 },
    { _id: IDS.suv, vehicleName: 'Demo SUV', brand: 'Demo', model: 'SUV', vehicleNumber: 'DEMO-SUV-1', vehicleType: 'suv', categoryKey: 'suv', modelKey: 'demo-suv', seatCapacity: 6, luggageCapacity: 3, fuelType: 'diesel', pricePerKm: 24 },
  ];
  for (const v of vehicles) {
    add('vehicles', {
      ...demo, ...v, partner: IDS.partner, branch: IDS.branch,
      canonicalRegistration: v.vehicleNumber, vehiclePhotos: [], airConditioning: 'ac',
      fixedRoutes: [{ fromCity: 'Surat', toCity: 'Vadodara', price: 3500 }],
      minimumKm: 0, driverIncluded: true, driverAllowance: 0, extraCharges: 0,
      description: 'DEMO vehicle (local seed only).', features: ['ac'],
      vehicleStatus: 'active', availabilityStatus: 'available', availabilityNote: '',
      adminApproval: 'approved', documentsUntil: until, version: 0,
    });
  }
  add('scheduleHeads', { _id: IDS.scheduleSedan, resourceType: 'vehicle', resourceId: IDS.sedan, version: 0 }, 'insert');
  add('scheduleHeads', { _id: IDS.scheduleSuv, resourceType: 'vehicle', resourceId: IDS.suv, version: 0 }, 'insert');
  add('scheduleHeads', { _id: IDS.scheduleDriver, resourceType: 'driver', resourceId: IDS.driverProfile, version: 0 }, 'insert');

  // DEMO clearance shortcut: approved reviews + clean/approved demo evidence.
  // Only satisfies clearance under the printed demo document policy.
  const reviews = [
    { _id: IDS.reviewCommercial, evidence: IDS.evidenceCommercial, applicant: IDS.partner, kind: 'commercial' },
    { _id: IDS.reviewSedan, evidence: IDS.evidenceSedan, applicant: IDS.partner, kind: 'vehicle', vehicle: IDS.sedan },
    { _id: IDS.reviewSuv, evidence: IDS.evidenceSuv, applicant: IDS.partner, kind: 'vehicle', vehicle: IDS.suv },
    { _id: IDS.reviewDriver, evidence: IDS.evidenceDriver, applicant: IDS.driver, kind: 'driver' },
  ];
  for (const r of reviews) {
    add('operationsreviews', {
      _id: r._id, ...demo, applicant: r.applicant, kind: r.kind,
      ...(r.vehicle ? { vehicle: r.vehicle } : {}),
      details: { demo: true, note: 'DEMO approved review — not real document clearance' },
      documentsUntil: until, status: 'approved',
      decisionReason: 'DEMO seed approved state', decidedAt: now, decidedBy: IDS.admin,
    });
    add('privateEvidence', {
      _id: r.evidence, ...demo, owner: r.applicant, review: r._id, docType: DEMO_DOC_TYPE,
      decision: 'approved', status: 'clean', expiresAt: until, media: 'demo', size: 0,
    });
  }
  add('launchInvites', {
    _id: IDS.launchInvite, ...demo, partner: IDS.partner, branch: IDS.branch, city: 'Surat',
    serviceAreas: ['Surat'], status: 'approved', invitedBy: IDS.admin, approvedBy: IDS.admin,
    reason: 'DEMO seed invite (local only)', version: 0,
    history: [{ status: 'approved', actor: IDS.admin, reason: 'DEMO seed', at: now }],
  });
  add('commissionAgreements', {
    _id: IDS.commissionAgreement, ...demo, partner: IDS.partner, bps: 500,
    agreementRef: 'demo-agreement-1', status: 'approved', author: IDS.admin, approver: IDS.admin,
    reason: 'DEMO seed agreement at the standard 5% rate', effectiveFrom: new Date(now.getTime() - DAY),
    expiresAt: until, version: 0,
    history: [{ status: 'approved', actor: IDS.admin, reason: 'DEMO seed', at: now }],
  });
  add('staffAccess', {
    _id: IDS.staffAccess, ...demo, user: IDS.admin, scopes: [...STAFF_SCOPES],
    codeDigests: [digest(DEMO_RECOVERY_CODE)], version: 0,
  }, 'set', ['version']);

  // Driver duty shifts: 09:00-17:00 IST (03:30-11:30 UTC) for the next 30 days.
  for (let i = 0; i < 30; i++) {
    const start = new Date(now.getTime() + i * DAY);
    start.setUTCHours(3, 30, 0, 0);
    add('shifts', {
      _id: oid(IDS.shiftBase + i), ...demo, driver: IDS.driverProfile, branch: IDS.branch,
      start, end: new Date(start.getTime() + 8 * 3600000), kind: 'duty', version: 0,
    });
  }

  add('policyRevisions', {
    _id: IDS.policyRevision, revision: 1, stage: 'published',
    author: IDS.admin, actor: IDS.admin, policy,
    reason: 'DEMO seed published policy (local only)',
  }, 'insert');

  // Sample assigned booking so partner/driver/admin/customer flows and the
  // demo advance payment work immediately. Insert-only chain.
  const pickupAt = samplePickupAt(now);
  const priced = price(policy,
    { _id: IDS.sedan, branch: IDS.branch, partner: IDS.partner, seatCapacity: 4, luggageCapacity: 2, categoryKey: 'sedan', modelKey: 'demo-sedan' },
    { from: 'surat-station', to: 'vesu', riders: 2, bags: 1, kind: 'category', key: 'sedan', timing: 'scheduled', trip: 'one_way', pickupAt: pickupAt.toISOString() },
    now.getTime());
  add('quotes', {
    _id: IDS.quote, ...priced, currency: 'INR', customer: IDS.customer, requestKey: 'demo-seed-quote-1',
  }, 'insert');
  add('holds', {
    _id: IDS.hold, ...demo, owner: IDS.customer, quote: IDS.quote, requestKey: 'demo-seed-hold-1',
    resources: [{ resourceType: 'vehicle', resourceId: IDS.sedan }],
    expiresAt: pickupAt, status: 'confirmed', version: 0,
  }, 'insert');
  add('bookings', {
    _id: IDS.booking, ...demo, bookingNumber: 'DEMO-0001', customer: IDS.customer,
    partner: IDS.partner, branch: IDS.branch, vehicle: IDS.sedan,
    serviceType: 'ride', serviceName: 'one_way', tripType: 'one_way',
    pickup: 'surat-station', drop: 'vesu', travelDate: pickupAt, pickupAt,
    returnDate: null, pickupTime: '10:00', guests: 2,
    distanceKm: priced.meters / 1000, amount: priced.totalPaise / 100,
    pricingType: 'per_km', paymentMethod: 'cash', paymentStatus: 'unpaid',
    bookingStatus: 'confirmed', state: 'assigned', version: 2,
    quoteId: IDS.quote, activeQuote: IDS.quote, holdId: IDS.hold, assignmentId: IDS.assignment,
    dispatchDue: pickupAt, duePaise: priced.totalPaise, collectedPaise: 0,
    onlinePaidPaise: 0, advancePaidPaise: 0,
    quoteSnapshot: { id: IDS.quote, demo: true, totalPaise: priced.totalPaise, breakdown: priced.breakdown, journey: priced.journey, policyVersion: policy.version },
    policySnapshot: priced.terms,
    notes: 'DEMO seed booking (local only)',
  }, 'insert');
  add('assignments', {
    _id: IDS.assignment, ...demo, booking: IDS.booking, leg: 0, driver: IDS.driverProfile,
    vehicle: IDS.sedan, generation: 2, active: true, state: 'offered', attempts: 0,
    deadline: pickupAt, version: 0,
  }, 'insert');
  add('commitments', {
    _id: IDS.commitmentVehicle, resourceType: 'vehicle', resourceId: IDS.sedan,
    start: priced.start, end: priced.end, kind: 'trip', state: 'active',
    booking: IDS.booking, hold: IDS.hold,
  }, 'insert');
  add('commitments', {
    _id: IDS.commitmentDriver, resourceType: 'driver', resourceId: IDS.driverProfile,
    start: priced.start, end: priced.end, kind: 'trip', state: 'active',
    booking: IDS.booking, hold: IDS.hold,
  }, 'insert');
  add('privatePassengers', {
    _id: IDS.passenger, ...demo, booking: IDS.booking, owner: IDS.customer,
    name: 'Demo Customer', phone: ACCOUNTS[0].phone, other: false, consentAt: now,
  }, 'insert');
  add('postings', {
    _id: IDS.postingFare, booking: IDS.booking, partner: IDS.partner, sequence: 0,
    kind: 'fare', amountPaise: priced.totalPaise, currency: 'INR',
  }, 'insert');
  const events = [
    [IDS.event1, 0, 'requested', IDS.customer], [IDS.event2, 1, 'accept', IDS.partner],
    [IDS.event3, 2, 'assign', IDS.partner],
  ];
  for (const [_id, sequence, type, actor] of events) {
    add('bookingEvents', { _id, booking: IDS.booking, actor, sequence, type, requestId: 'demo-seed', version: sequence, evidence: ['DEMO seed'] }, 'insert');
  }
  add('notifications', { _id: IDS.notificationPartner, recipient: IDS.partner, message: 'DEMO booking DEMO-0001 assigned', event: 'demo-seed-booking-partner', target: IDS.booking, type: 'booking' }, 'insert');
  add('notifications', { _id: IDS.notificationDriver, recipient: IDS.driver, message: 'DEMO trip offer DEMO-0001', event: 'demo-seed-booking-driver', target: IDS.booking, type: 'booking' }, 'insert');
  return docs;
}

// ------------------------------------------------------------ apply -------
const ID_KEYS = new Set(['_id', 'user', 'profile', 'branch', 'partner', 'vehicle', 'driver',
  'customer', 'owner', 'review', 'applicant', 'invitedBy', 'approvedBy', 'author', 'approver',
  'resourceId', 'quote', 'hold', 'booking', 'assignmentId', 'activeQuote', 'quoteId', 'holdId',
  'decidedBy', 'actor', 'recipient']);
function toMongo(value, key, ObjectId) {
  if (Array.isArray(value)) return value.map(v => toMongo(v, key, ObjectId));
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toMongo(v, k, ObjectId)]));
  }
  if (typeof value === 'string' && ID_KEYS.has(key) && /^[0-9a-f]{24}$/.test(value)) {
    return new ObjectId(value);
  }
  return value;
}

async function applySeed(connection, docs, now = new Date()) {
  const { Types } = require('mongoose');
  const warnings = [];
  // Refuse to hijack pre-existing rows that own the demo natural keys.
  for (const account of ACCOUNTS) {
    const clash = await connection.collection('users').findOne(
      { email: account.email, _id: { $ne: new Types.ObjectId(IDS[account.role]) } });
    if (clash) throw Error('A non-demo user already owns ' + account.email +
      '; use a fresh demo database');
  }
  const published = await connection.collection('policyRevisions')
    .findOne({ stage: 'published' }, { sort: { revision: -1 } });
  const skipPolicy = published && published.policy && published.policy.version !== demoPolicy().version;
  if (skipPolicy) {
    warnings.push('A non-demo published policy already exists; demo policy revision NOT inserted ' +
      '(demo fares may be unavailable until that policy is replaced in this local DB).');
  }
  let upserted = 0, matched = 0, skipped = 0;
  for (const { collection, document, mode, insertOnlyFields } of docs) {
    if (collection === 'policyRevisions' && skipPolicy) { skipped++; continue; }
    const doc = toMongo(document, null, Types.ObjectId);
    const { _id, ...rest } = doc;
    let update;
    if (mode === 'insert') {
      update = { $setOnInsert: { _id, ...rest, createdAt: now, updatedAt: now } };
    } else {
      const set = { ...rest, updatedAt: now };
      const setOnInsert = { _id, createdAt: now };
      for (const field of insertOnlyFields || []) {
        if (field in set) { setOnInsert[field] = set[field]; delete set[field]; }
      }
      update = { $set: set, $setOnInsert: setOnInsert };
    }
    const result = await connection.collection(collection).updateOne({ _id }, update, { upsert: true });
    if (result.upsertedCount) upserted++; else if (result.matchedCount) matched++;
  }
  return { upserted, matched, skipped, warnings };
}

function serverEnvLines(uri) {
  return [
    'NODE_ENV=development',
    'TRIPZOVA_DEPLOYMENT=development',
    'MONGO_URI=' + uri,
    'CLIENT_URL=http://localhost:5173',
    'JWT_SECRET=<choose a local-only secret, at least 20 characters>',
    'TRIPZOVA_INVENTORY=v2',
    "TRIPZOVA_POLICY_JSON='" + JSON.stringify(demoPolicy()) + "'",
    "TRIPZOVA_DOCUMENT_POLICY_JSON='" + JSON.stringify(DOCUMENT_POLICY) + "'",
    'TRIPZOVA_PAYMENT_MODE=demo',
  ];
}
function printLogins(uri = demoGuard(process.env).uri) {
  console.log('Demo logins (LOCAL DEMO ONLY):');
  for (const a of ACCOUNTS) console.log('  ' + a.role.padEnd(8) + ' ' + a.email);
  console.log('  password (all): ' + DEMO_PASSWORD);
  console.log('  admin MFA recovery code (single-use; re-seed restores): ' + DEMO_RECOVERY_CODE);
  console.log('Sample booking: DEMO-0001 (Surat Station -> Vesu, assigned to the demo driver).');
  console.log('Server env for the demo (local replica set required for booking transactions):');
  for (const line of serverEnvLines(uri)) console.log('  ' + line);
}

async function main(argv = process.argv.slice(2), env = process.env) {
  const known = ['--dry-run', '--apply', '--json', '--help', '-h'];
  const unknown = argv.filter(a => !known.includes(a));
  if (unknown.length) {
    console.error('Unknown flag(s): ' + unknown.join(', ') + '. Supported: --dry-run, --json, --help');
    return 2;
  }
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('Usage: npm run demo:seed              # apply to LOCAL demo DB only');
    console.log('       npm run demo:seed -- --dry-run # print documents, no connection');
    console.log('Target: MONGO_URI if set, else ' + DEFAULT_MONGO_URI);
    printLogins(demoGuard(env).uri);
    return 0;
  }
  const guard = demoGuard(env);
  if (argv.includes('--dry-run')) {
    const docs = demoDocuments().map(({ collection, document, mode }) => ({
      collection, mode,
      document: { ...document, ...(document.password ? { password: '<bcrypt hash, redacted>' } : {}) },
    }));
    if (argv.includes('--json')) {
      console.log(JSON.stringify({ dryRun: true, guardOk: guard.ok, guardReasons: guard.reasons,
        db: guard.db, wouldUpsert: docs, accounts: ACCOUNTS.map(a => ({ role: a.role, email: a.email })),
        demoPassword: DEMO_PASSWORD, demoRecoveryCode: DEMO_RECOVERY_CODE,
        documentPolicy: DOCUMENT_POLICY, policy: demoPolicy() }, null, 2));
    } else {
      console.log('DRY-RUN: would upsert ' + docs.length + ' demo documents into local db "' +
        (guard.db || '(refused target)') + '" (no connection made):');
      for (const d of docs) console.log('  ' + d.collection + ' [' + d.mode + ']: ' + JSON.stringify(d.document));
      if (!guard.ok) console.log('Guard would REFUSE apply: ' + guard.reasons.join('; '));
      printLogins(guard.uri);
    }
    return 0;
  }
  if (!guard.ok) {
    console.error('REFUSED: demo seed blocked: ' + guard.reasons.join('; '));
    return 2;
  }
  const bcrypt = require('bcryptjs');
  const mongoose = require('mongoose');
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
  await mongoose.connect(guard.uri, { serverSelectionTimeoutMS: 5000 });
  try {
    const result = await applySeed(mongoose.connection, demoDocuments(new Date(), passwordHash));
    console.log('Demo seed applied to local db "' + guard.db + '": ' +
      result.upserted + ' inserted, ' + result.matched + ' already present/refreshed' +
      (result.skipped ? ', ' + result.skipped + ' skipped' : '') + '.');
    for (const w of result.warnings) console.log('WARNING: ' + w);
    printLogins(guard.uri);
  } finally {
    await mongoose.disconnect();
  }
  return 0;
}

if (require.main === module) {
  main().then(code => process.exit(code), err => {
    console.error('demo seed failed: ' + (err && err.message));
    process.exit(1);
  });
}

module.exports = {
  DEMO_PASSWORD, DEMO_RECOVERY_CODE, DEMO_DOC_TYPE, DEFAULT_MONGO_URI, ALLOWED_DBS,
  IDS, ACCOUNTS, DOCUMENT_POLICY, STAFF_SCOPES,
  demoPolicy, demoDocuments, demoGuard, parseLocalMongoUri, applySeed, main,
};
