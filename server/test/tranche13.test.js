// Tranche 13: preview demo API (client/api/_demo-handler.js (via client/api/v2.js)).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

async function loadHandler() {
  const url = pathToFileURL(path.join(__dirname, '..', '..', 'client', 'api', '_demo-handler.js'));
  return (await import(url.href)).default;
}
function call(handler, method, p, body = {}, cookie = '', query = {}) {
  return new Promise(resolve => {
    const req = {method, query: {path: p.split('/').filter(Boolean), ...query}, body, headers: {cookie}};
    const res = {headers: {}, setHeader(k, v) { this.headers[k] = v; },
      status(c) { this.code = c; return this; },
      json(b) { resolve({code: this.code, body: b, headers: this.headers}); }};
    handler(req, res);
  });
}
const cookieOf = r => (r.headers['Set-Cookie'] || []).map(c => c.split(';')[0]).join('; ');

test('preview demo API: capabilities, catalog, login, booking, demo payment', async () => {
  delete process.env.VERCEL_ENV;
  const handler = await loadHandler();
  let r = await call(handler, 'GET', '/capabilities');
  assert.equal(r.code, 200); assert.equal(r.body.inventoryMode, 'v2');
  assert.equal(r.body.paymentMode, 'demo'); assert.equal(r.body.demo, true);
  r = await call(handler, 'GET', '/catalog');
  assert.ok(r.body.places.length >= 6); assert.equal(r.body.vehicles.length, 15);
  r = await call(handler, 'POST', '/auth/login',
    {email: 'demo-customer@example.invalid', password: 'TripzovaDemo@2026'});
  assert.equal(r.code, 200); assert.equal(r.body.user.role, 'customer');
  const auth = cookieOf(r);
  r = await call(handler, 'POST', '/quotes',
    {from: 'surat-station', to: 'vesu', trip: 'one_way', riders: 2, bags: 1,
     kind: 'category', key: 'sedan', vehicleId: '65f000000000000000001221'}, auth);
  assert.equal(r.code, 200); assert.ok(r.body.totalPaise > 0);
  let state = cookieOf(r);
  r = await call(handler, 'POST', '/holds', {quoteId: r.body.id}, auth + '; ' + state);
  assert.equal(r.code, 200); state = cookieOf(r);
  r = await call(handler, 'POST', '/bookings', {holdId: r.body.id}, auth + '; ' + state);
  assert.equal(r.code, 200); assert.equal(r.body.state, 'confirmed'); state = cookieOf(r);
  const bookingId = r.body.id;
  r = await call(handler, 'POST', '/payments/bookings/' + bookingId + '/order',
    {kind: 'advance'}, auth + '; ' + state);
  assert.match(r.body.attempt.orderId, /^demo_order_/); state = cookieOf(r);
  r = await call(handler, 'POST', '/payments/demo/complete',
    {orderId: r.body.attempt.orderId, outcome: 'success'}, auth + '; ' + state);
  assert.equal(r.body.attempt.status, 'paid'); state = cookieOf(r);
  r = await call(handler, 'GET', '/bookings/' + bookingId, {}, auth + '; ' + state);
  assert.equal(r.body.paymentStatus, 'advance_paid'); assert.ok(r.body.advancePaidPaise > 0);
});

test('preview demo API refuses production and bad demo login', async () => {
  const handler = await loadHandler();
  let r = await call(handler, 'POST', '/auth/login',
    {email: 'demo-customer@example.invalid', password: 'wrong'});
  assert.equal(r.code, 401);
  process.env.VERCEL_ENV = 'production';
  try {
    r = await call(handler, 'GET', '/capabilities');
    assert.equal(r.code, 503); assert.equal(r.body.code, 'DEMO_API_DISABLED');
  } finally { delete process.env.VERCEL_ENV; }
});
