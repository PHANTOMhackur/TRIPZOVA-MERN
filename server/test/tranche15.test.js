// Tranche 15: preview admin login "This service or record is unavailable."
// Root cause: Vercel standalone functions did not route multi-segment
// paths to client/api/v2/[...path].js (single segment worked, so
// capabilities/catalog verified 200 while POST /api/v2/auth/login and
// GET /api/v2/control/me returned Vercel's own 404, mapped by the UI to
// that message). Fix: client/api/v2.js + vercel.json rewrite
// /api/v2/:path* -> /api/v2?__tz_path=:path*. These tests simulate the
// exact request shape Vercel delivers after that rewrite (path in
// __tz_path query, original query merged, JSON body possibly a string)
// for every role login + first authenticated page load.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

async function loadEntry() {
  const url = pathToFileURL(path.join(__dirname, '..', '..', 'client', 'api', 'v2.js'));
  return (await import(url.href)).default;
}
// Simulate Vercel: browser asks /api/v2/<p>?<qs>; rewrite delivers the
// function at /api/v2?__tz_path=<p>&<qs> with req.query merged.
function call(handler, method, p, body = {}, cookie = '', {stringBody = false} = {}) {
  const [pathname, qs] = p.split('?');
  const routed = pathname.replace(/^\//, '');
  const query = {__tz_path: routed, ...Object.fromEntries(new URLSearchParams(qs || ''))};
  return new Promise(resolve => {
    const req = {method,
      url: '/api/v2?__tz_path=' + encodeURIComponent(routed) + (qs ? '&' + qs : ''),
      query, headers: {cookie, 'content-type': 'application/json'},
      body: stringBody ? JSON.stringify(body) : body};
    const res = {headers: {}, setHeader(k, v) { this.headers[k] = v; },
      status(c) { this.code = c; return this; },
      json(b) { resolve({code: this.code, body: b, headers: this.headers}); },
      send(b) { resolve({code: this.code, body: b, headers: this.headers}); }};
    handler(req, res);
  });
}
const cookieOf = r => (r.headers['Set-Cookie'] || []).map(c => c.split(';')[0]).join('; ');
async function login(handler, role, opts) {
  const r = await call(handler, 'POST', '/auth/login',
    {email: `demo-${role}@example.invalid`, password: 'TripzovaDemo@2026'}, '', opts);
  assert.equal(r.code, 200, role + ' login via rewrite: ' + JSON.stringify(r.body));
  assert.equal(r.body.user.role, role);
  assert.match(cookieOf(r), /tz_demo_user=/);
  return cookieOf(r);
}

test('vercel.json routes multi-segment demo API paths internally, never production', () => {
  const clientDir = path.join(__dirname, '..', '..', 'client');
  const def = JSON.parse(fs.readFileSync(path.join(clientDir, 'vercel.json'), 'utf8'));
  assert.deepEqual(def.rewrites[0],
    {source: '/api/v2/:path*', destination: '/api/v2?__tz_path=:path*'});
  assert.doesNotMatch(JSON.stringify(def), /tripzova\.in/);
  assert.equal(fs.existsSync(path.join(clientDir, 'api', 'v2.js')), true);
  assert.equal(fs.existsSync(path.join(clientDir, 'api', 'v2', '[...path].js')), false);
});

test('every role login + first authenticated page via Vercel rewrite shape', async () => {
  delete process.env.VERCEL_ENV;
  const handler = await loadEntry();
  // Public boot paths (single segment, already worked) still work routed.
  for (const p of ['/capabilities', '/catalog', '/help/public']) {
    assert.equal((await call(handler, 'GET', p)).code, 200, p);
  }
  const firstPage = {
    customer: ['/bookings', r => Array.isArray(r.body.items)],
    partner: ['/operations', r => r.body.onboarding === false && Array.isArray(r.body.fleet)],
    driver: ['/operations', r => r.body.driver.status === 'approved'],
    admin: ['/control/me', r => r.body.scopes.includes('finance')],
  };
  for (const role of ['customer', 'partner', 'driver', 'admin']) {
    const auth = await login(handler, role);
    const me = await call(handler, 'GET', '/me', {}, auth);
    assert.equal(me.code, 200, role + ' /me');
    assert.equal(me.body.user.role, role);
    const [p, check] = firstPage[role];
    const r = await call(handler, 'GET', p, {}, auth);
    assert.equal(r.code, 200, role + ' first page ' + p + ': ' + JSON.stringify(r.body));
    assert.ok(check(r), role + ' first page shape');
  }
});

test('admin: overview, verify 123456, owner-ops via rewrite; string JSON body', async () => {
  const handler = await loadEntry();
  // Body delivered as a raw JSON string must still log in.
  const auth = await login(handler, 'admin', {stringBody: true});
  assert.match(auth, /tz_demo_staff=/, 'admin auto-elevated');
  let r = await call(handler, 'GET', '/control/overview?page=1&', {}, auth);
  assert.equal(r.code, 200, 'overview');
  assert.equal(r.body.metrics.length, 9);
  r = await call(handler, 'POST', '/control/verify', {code: '123456'}, auth);
  assert.equal(r.code, 200, 'verify');
  assert.ok(Date.parse(r.body.staffUntil) > Date.now());
  const staff = cookieOf(r);
  for (const p of ['/control/commission-agreements?page=1', '/control/settlements?page=1',
    '/control/launch-metrics', '/control/accounts?page=1', '/control/menu?page=1']) {
    r = await call(handler, 'GET', p, {}, auth + '; ' + staff);
    assert.equal(r.code, 200, p + ': ' + JSON.stringify(r.body));
  }
  // Wrong password is a credential error, never the 404 unavailable message.
  r = await call(handler, 'POST', '/auth/login',
    {email: 'demo-admin@example.invalid', password: 'wrong'});
  assert.equal(r.code, 401);
  // Production guard intact through the new entry point.
  process.env.VERCEL_ENV = 'production';
  try {
    r = await call(handler, 'POST', '/auth/login',
      {email: 'demo-admin@example.invalid', password: 'TripzovaDemo@2026'});
    assert.equal(r.code, 503);
    assert.equal(r.body.code, 'DEMO_API_DISABLED');
  } finally { delete process.env.VERCEL_ENV; }
});
