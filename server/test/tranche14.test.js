// Tranche 14 part A: demo API roles (admin/partner/driver) in the preview
// demo API (client/api/_demo-handler.js (via client/api/v2.js)). Shapes asserted here are the ones
// Admin.jsx, Operations.jsx, Controls.jsx, Help.jsx and OwnerOps*.jsx read.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

async function loadHandler() {
  const url = pathToFileURL(path.join(__dirname, '..', '..', 'client', 'api', '_demo-handler.js'));
  return (await import(url.href)).default;
}
function call(handler, method, p, body = {}, cookie = '', query = {}) {
  const [pathname, qs] = p.split('?');
  const q = {...Object.fromEntries(new URLSearchParams(qs || '')), ...query};
  return new Promise(resolve => {
    const req = {method, url: '/api/v2' + p,
      query: {path: pathname.split('/').filter(Boolean), ...q}, body, headers: {cookie}};
    const res = {headers: {}, setHeader(k, v) { this.headers[k] = v; },
      status(c) { this.code = c; return this; },
      json(b) { resolve({code: this.code, body: b, headers: this.headers}); },
      send(b) { resolve({code: this.code, body: b, headers: this.headers}); }};
    handler(req, res);
  });
}
const cookieOf = r => (r.headers['Set-Cookie'] || []).map(c => c.split(';')[0]).join('; ');
const merge = (...rs) => rs.map(cookieOf).filter(Boolean).join('; ');
async function login(handler, role) {
  const r = await call(handler, 'POST', '/auth/login',
    {email: `demo-${role}@example.invalid`, password: 'TripzovaDemo@2026'});
  assert.equal(r.code, 200, role + ' login');
  assert.equal(r.body.user.role, role);
  return {r, auth: cookieOf(r)};
}

test('demo admin/partner/driver logins and role guards', async () => {
  delete process.env.VERCEL_ENV;
  const handler = await loadHandler();
  for (const role of ['customer', 'partner', 'driver', 'admin']) {
    const {r, auth} = await login(handler, role);
    const me = await call(handler, 'GET', '/me', {}, auth);
    assert.equal(me.body.user.role, role);
    if (role === 'partner') assert.equal(me.body.user.partnerStatus, 'approved');
    if (role === 'admin') assert.match(cookieOf(r), /tz_demo_staff=/);
  }
  const bad = await call(handler, 'POST', '/auth/login',
    {email: 'demo-admin@example.invalid', password: 'wrong'});
  assert.equal(bad.code, 401);
  const {auth: partner} = await login(handler, 'partner');
  assert.equal((await call(handler, 'GET', '/control/me', {}, partner)).code, 403);
  assert.equal((await call(handler, 'GET', '/control/overview')).code, 401);
  assert.equal((await call(handler, 'GET', '/operations')).code, 401);
});

test('admin: scopes, MFA verify/enroll, every control area renders', async () => {
  const handler = await loadHandler();
  const {auth} = await login(handler, 'admin');
  let r = await call(handler, 'GET', '/control/me', {}, auth);
  assert.deepEqual(r.body.scopes,
    ['access', 'operations', 'content', 'finance', 'support', 'safety', 'settings']);
  assert.ok(Date.parse(r.body.staffUntil) > Date.now());
  // MFA: demo code 123456 elevates; wrong code refused with the hint.
  r = await call(handler, 'POST', '/control/verify', {code: '000000'}, auth);
  assert.equal(r.code, 403); assert.match(r.body.message, /123456/);
  r = await call(handler, 'POST', '/control/verify', {code: '123456'}, auth);
  assert.equal(r.code, 200); assert.ok(Date.parse(r.body.staffUntil) > Date.now());
  r = await call(handler, 'POST', '/control/enroll', {}, auth);
  assert.match(r.body.seed, /DEMO/);
  r = await call(handler, 'POST', '/control/enroll', {confirm: true, code: '123456'}, auth);
  assert.ok(Array.isArray(r.body.codes) && r.body.codes.length >= 1);
  // Overview metrics: Admin.jsx Metrics expects 9 groups of {_id,total}.
  r = await call(handler, 'GET', '/control/overview?page=1', {}, auth);
  assert.equal(r.body.metrics.length, 9);
  for (const group of r.body.metrics) for (const row of group) assert.ok('_id' in row && 'total' in row);
  // Every table area returns rows (Table/Ticket/Decision read row fields).
  const areas = ['accounts', 'approvals', 'drivers', 'fleet', 'schedule', 'bookings',
    'events', 'assignments', 'ledger', 'support', 'safety', 'jobs', 'audit', 'denials',
    'privacy', 'staff', 'branches', 'members', 'notices', 'documents', 'duplicates',
    'health', 'reconcile'];
  for (const name of areas) {
    r = await call(handler, 'GET', `/control/${name}?page=1`, {}, auth);
    assert.equal(r.code, 200, name);
    assert.ok(Array.isArray(r.body.rows), name + ' rows');
  }
  r = await call(handler, 'GET', '/control/staff?page=1', {}, auth);
  assert.ok(Array.isArray(r.body.rows[0].scopes));
  r = await call(handler, 'GET', '/control/members?page=1', {}, auth);
  assert.ok(r.body.rows.every(m => Array.isArray(m.roles)));
  r = await call(handler, 'GET', '/control/support?page=1', {}, auth);
  assert.ok(r.body.rows[0].events.length >= 1);
  // Settings + chatbot menu shapes.
  r = await call(handler, 'GET', '/control/settings?page=1', {}, auth);
  assert.equal(r.body.policy.commissionBps, 500);
  assert.ok(r.body.published && Array.isArray(r.body.history) && r.body.revision >= 1);
  let state = merge(r);
  r = await call(handler, 'POST', '/control/settings',
    {stage: 'draft', revision: r.body.revision, reason: 'demo', policy: r.body.policy},
    auth + '; ' + state);
  assert.equal(r.code, 200); state = merge(r);
  r = await call(handler, 'GET', '/control/settings', {}, auth + '; ' + state);
  assert.equal(r.body.stage, 'draft');
  r = await call(handler, 'GET', '/control/menu?page=1', {}, auth);
  assert.ok(r.body.menu.nodes.length >= 1 && Array.isArray(r.body.history));
  assert.ok(r.body.menu.nodes.every(n => Array.isArray(n.roles) && 'parent' in n));
  // Ledger CSV download.
  r = await call(handler, 'GET', '/control/ledger?csv=1', {}, auth);
  assert.match(String(r.body), /amountPaise/);
  assert.match(r.headers['Content-Type'], /text\/csv/);
});

test('admin owner-ops: lists, create/decision, settlements, launch', async () => {
  const handler = await loadHandler();
  const {auth} = await login(handler, 'admin');
  const partnerId = '65f000000000000000001202';
  for (const name of ['commission-agreements', 'settlements', 'refund-reversals',
    'cancellation-reviews', 'launch-invites', 'launch-freezes']) {
    const r = await call(handler, 'GET', `/control/${name}?page=1`, {}, auth);
    assert.equal(r.code, 200, name);
    assert.ok(Array.isArray(r.body.rows), name);
  }
  let r = await call(handler, 'GET', '/control/settlements?page=1', {}, auth);
  const settlement = r.body.rows[0];
  for (const k of ['weekStart', 'weekEnd', 'dueBy', 'graceUntil', 'amountDuePaise',
    'paidPaise', 'outstandingPaise', 'status', 'disputeStatus']) assert.ok(k in settlement, k);
  r = await call(handler, 'POST', `/control/settlements/${settlement._id}/payment`,
    {amountPaise: settlement.outstandingPaise, reference: 'DEMO', reason: 'demo', key: 'k1'}, auth);
  assert.equal(r.body.statement.status, 'paid');
  assert.equal(r.body.statement.outstandingPaise, 0);
  let state = merge(r);
  r = await call(handler, 'GET', '/control/settlements?page=1', {}, auth + '; ' + state);
  assert.equal(r.body.rows[0].status, 'paid', 'payment persists via cookie');
  r = await call(handler, 'POST', '/control/commission-agreements',
    {partner: partnerId, bps: 600, agreementRef: 'DEMO-AGR-2', reason: 'demo'},
    auth + '; ' + state);
  assert.equal(r.body.status, 'draft'); assert.ok(r.body.id);
  state = merge(r);
  r = await call(handler, 'POST', `/control/commission-agreements/${r.body.id}/decision`,
    {action: 'approved', reason: 'demo'}, auth + '; ' + state);
  assert.equal(r.body.status, 'approved'); state = merge(r);
  r = await call(handler, 'POST', '/control/launch-invites',
    {partner: partnerId, city: 'Surat', serviceAreas: ['Surat'], reason: 'demo'},
    auth + '; ' + state);
  assert.equal(r.body.status, 'invited'); state = merge(r);
  r = await call(handler, 'GET', '/control/cancellation-reviews?page=1&status=pending',
    {}, auth + '; ' + state);
  assert.equal(r.body.rows.length, 1);
  r = await call(handler, 'POST',
    `/control/cancellation-reviews/${r.body.rows[0]._id}/decision`,
    {action: 'approved', reason: 'demo'}, auth + '; ' + state);
  assert.equal(r.body.status, 'approved');
  assert.ok(r.body.feePaise > 0 && r.body.feePaise <= 10000);
  state = merge(r);
  r = await call(handler, 'POST', '/control/bookings/65f000000000000000001283/refund-reversal',
    {refundedEligiblePaise: 20000, reason: 'demo', key: 'k2'}, auth + '; ' + state);
  assert.equal(r.body.commissionReversalPaise, 1000); state = merge(r);
  r = await call(handler, 'GET', `/control/refund-reversals/${r.body.id}`, {}, auth + '; ' + state);
  assert.equal(r.body.reversal.refundedEligiblePaise, 20000);
  r = await call(handler, 'GET', '/control/launch-metrics', {}, auth + '; ' + state);
  assert.equal(r.body.frozen, false); assert.equal(r.body.assessmentOnly, true);
  r = await call(handler, 'POST', '/control/launch-metrics/severe',
    {failureKind: 'unsafe_dispatch', reason: 'demo', key: 'k3'}, auth + '; ' + state);
  assert.equal(r.body.frozen, true); state = merge(r);
  r = await call(handler, 'GET', '/control/launch-metrics', {}, auth + '; ' + state);
  assert.equal(r.body.frozen, true);
  r = await call(handler, 'POST', '/control/launch-freeze/release',
    {reason: 'demo resolved'}, auth + '; ' + state);
  assert.ok(r.body.freezeId); state = merge(r);
  r = await call(handler, 'GET', '/control/launch-freezes', {}, auth + '; ' + state);
  assert.equal(r.body.rows[0].active, false);
});

test('partner operations shape, fleet register, settlements, analytics', async () => {
  const handler = await loadHandler();
  const {auth} = await login(handler, 'partner');
  let r = await call(handler, 'GET', '/operations', {}, auth);
  assert.equal(r.code, 200);
  assert.equal(r.body.onboarding, false);
  for (const k of ['profile', 'branches', 'staffList', 'reviews', 'team', 'fleet',
    'calendar', 'ledger', 'summary', 'totals', 'rates', 'bookings', 'more']) {
    assert.ok(k in r.body, k);
  }
  assert.ok(r.body.branches[0].roles.includes('owner'));
  assert.ok(r.body.fleet.length >= 2 && r.body.team[0].driver._id);
  assert.equal(r.body.photosEnabled, false);
  assert.ok(r.body.bookings[0].bookingNumber);
  // Register a vehicle; it persists through the state cookie.
  r = await call(handler, 'POST', '/partner/fleet',
    {branchId: r.body.branches[0].id, vehicleNumber: 'GJ05DEMO7', vehicleName: 'Demo Hatch',
     modelKey: 'demo-hatch', categoryKey: 'hatchback', vehicleType: 'hatchback',
     fuelType: 'petrol', seatCapacity: 4, luggageCapacity: 1}, auth);
  assert.equal(r.code, 200); assert.equal(r.body.adminApproval, 'pending');
  let state = merge(r);
  r = await call(handler, 'GET', '/operations', {}, auth + '; ' + state);
  assert.ok(r.body.fleet.some(v => v.vehicleNumber === 'GJ05DEMO7'));
  r = await call(handler, 'GET', '/partner/analytics?months=6', {}, auth);
  assert.equal(r.body.months.length, 6); assert.ok(r.body.basis && r.body.timezone);
  r = await call(handler, 'GET', '/operations/history?type=bookings&page=1', {}, auth);
  assert.ok(Array.isArray(r.body.rows));
  r = await call(handler, 'GET', '/partner/settlements?page=1', {}, auth);
  const s = r.body.rows[0];
  r = await call(handler, 'GET', `/partner/settlements/${s._id}/payment-status`, {}, auth);
  assert.equal(r.body.statement._id, s._id);
  r = await call(handler, 'POST', `/partner/settlements/${s._id}/dispute`,
    {reason: 'demo dispute', key: 'k'}, auth);
  assert.equal(r.body.statement.disputeStatus, 'requested'); state = merge(r);
  r = await call(handler, 'GET', '/partner/cancellation-reviews', {}, auth + '; ' + state);
  assert.ok(Array.isArray(r.body.rows) && r.body.rows[0].kind);
  r = await call(handler, 'GET', '/partner/statements?csv=1', {}, auth);
  assert.match(String(r.body), /amountPaise/);
  r = await call(handler, 'GET', '/notifications?limit=50', {}, auth);
  assert.ok(r.body.unreadCount >= 1 && r.body.items[0].message);
});

test('driver operations, declared work CRUD, trip controls', async () => {
  const handler = await loadHandler();
  const {auth} = await login(handler, 'driver');
  let r = await call(handler, 'GET', '/operations', {}, auth);
  assert.equal(r.body.driver.status, 'approved');
  assert.ok(Array.isArray(r.body.assignments) && Array.isArray(r.body.shifts));
  assert.ok(Number.isFinite(r.body.duty) && Number.isFinite(r.body.rest));
  assert.ok(r.body.branches.length >= 1);
  const bookingId = r.body.assignments[0].booking;
  r = await call(handler, 'GET', '/driver/activity?months=6', {}, auth);
  assert.equal(r.body.months.length, 6); assert.ok(r.body.totals);
  r = await call(handler, 'GET', '/driver/declared-work?page=1', {}, auth);
  assert.equal(r.body.rows.length, 1);
  const start = new Date(Date.now() - 86400000).toISOString();
  const end = new Date(Date.now() - 82800000).toISOString();
  r = await call(handler, 'POST', '/driver/declared-work',
    {start, end, kind: 'offline', note: 'demo', key: 'k'}, auth);
  assert.ok(r.body._id);
  let state = merge(r);
  const declaredId = r.body._id;
  r = await call(handler, 'PATCH', `/driver/declared-work/${declaredId}`,
    {start, end, kind: 'declared', note: 'edited'}, auth + '; ' + state);
  assert.equal(r.body.kind, 'declared'); state = merge(r);
  r = await call(handler, 'DELETE', `/driver/declared-work/${declaredId}`, {},
    auth + '; ' + state);
  assert.equal(r.body.ok, true); state = merge(r);
  r = await call(handler, 'GET', '/driver/declared-work?page=1', {}, auth + '; ' + state);
  assert.ok(!r.body.rows.some(x => x._id === declaredId));
  // Trip detail + controls: assigned view, PIN gate, full sequence.
  r = await call(handler, 'GET', `/bookings/${bookingId}`, {}, auth);
  assert.equal(r.body.state, 'assigned');
  assert.ok(r.body.quote.journey.from && r.body.events.length >= 1);
  let cookie = auth;
  for (const [key, body, expected] of [
    ['arrive', {}, 'arrived'],
    ['start', {pin: '1234'}, 'in_progress'],
    ['drop', {evidence: 'demo'}, 'dropped'],
    ['cash', {amountPaise: 19800}, 'dropped'],
    ['complete', {}, 'completed'],
  ]) {
    r = await call(handler, 'POST', `/bookings/${bookingId}/${key}`,
      {expectedVersion: 1, ...body}, cookie);
    assert.equal(r.body.state, expected, key);
    cookie = auth + '; ' + merge(r);
  }
  r = await call(handler, 'POST', `/bookings/${bookingId}/start`, {pin: '9999'}, auth);
  assert.equal(r.body.denied, true);
});

test('help menu/cases and production guard', async () => {
  const handler = await loadHandler();
  let r = await call(handler, 'GET', '/help/public');
  assert.ok(Array.isArray(r.body.nodes) && r.body.greeting);
  const {auth} = await login(handler, 'customer');
  r = await call(handler, 'GET', '/help/menu', {}, auth);
  assert.ok(r.body.nodes.every(n => n.question && n.answer));
  r = await call(handler, 'POST', '/help/cases',
    {category: 'Complaint', kind: 'support', message: 'demo case'}, auth);
  assert.equal(r.body.status, 'open');
  const state = merge(r);
  r = await call(handler, 'GET', '/help/cases?page=1', {}, auth + '; ' + state);
  assert.ok(r.body.rows.some(c => c.events[0].message === 'demo case'));
  r = await call(handler, 'GET', '/evidence/review/65f000000000000000001250', {}, auth);
  assert.deepEqual(r.body.rows, []); assert.equal(r.body.enabled, false);
  process.env.VERCEL_ENV = 'production';
  try {
    for (const [m, p] of [['GET', '/control/me'], ['GET', '/operations'],
      ['POST', '/auth/login'], ['GET', '/partner/settlements']]) {
      r = await call(handler, m, p, {email: 'demo-admin@example.invalid',
        password: 'TripzovaDemo@2026'}, auth);
      assert.equal(r.code, 503, p);
      assert.equal(r.body.code, 'DEMO_API_DISABLED');
    }
  } finally { delete process.env.VERCEL_ENV; }
});
