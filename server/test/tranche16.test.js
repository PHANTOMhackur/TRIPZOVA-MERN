// Tranche 16: arbitrary India pickup/drop locations in the demo API
// (catalog/offers/quote/hold/booking + /locations/suggest), distance-based
// demo fares, and real-server acceptance of location label/lat/lng.
// Demo payments only; production guard and seeded DEMO-0001 unchanged.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {price} = require('../v2/pricing');

async function loadEntry() {
  const url = pathToFileURL(path.join(__dirname, '..', '..', 'client', 'api', 'v2.js'));
  return (await import(url.href)).default;
}
function call(handler, method, p, body = {}, cookie = '') {
  const [pathname, qs] = p.split('?');
  const routed = pathname.replace(/^\//, '');
  const query = {__tz_path: routed, ...Object.fromEntries(new URLSearchParams(qs || ''))};
  return new Promise(resolve => {
    const req = {method,
      url: '/api/v2?__tz_path=' + encodeURIComponent(routed) + (qs ? '&' + qs : ''),
      query, headers: {cookie, 'content-type': 'application/json'}, body};
    const res = {headers: {}, setHeader(k, v) { this.headers[k] = v; },
      status(c) { this.code = c; return this; },
      json(b) { resolve({code: this.code, body: b, headers: this.headers}); },
      send(b) { resolve({code: this.code, body: b, headers: this.headers}); }};
    handler(req, res);
  });
}
const cookieOf = r => (r.headers['Set-Cookie'] || []).map(c => c.split(';')[0]).join('; ');
const qs = obj => '?' + new URLSearchParams(obj).toString();
async function login(handler, role) {
  const r = await call(handler, 'POST', '/auth/login',
    {email: `demo-${role}@example.invalid`, password: 'TripzovaDemo@2026'});
  assert.equal(r.code, 200, role + ' login');
  assert.equal(r.body.user.role, role);
  return cookieOf(r);
}

test('suggest: bundled India places, prefix before substring, coords+state', async () => {
  delete process.env.VERCEL_ENV;
  const handler = await loadEntry();
  let r = await call(handler, 'GET', '/locations/suggest' + qs({q: 'ind'}));
  assert.equal(r.code, 200);
  assert.equal(r.body.demo, true);
  assert.equal(r.body.items[0].key, 'indore');
  assert.equal(r.body.items[0].state, 'Madhya Pradesh');
  assert.ok(Math.abs(r.body.items[0].lat - 22.7196) < 0.01);
  r = await call(handler, 'GET', '/locations/suggest' + qs({q: 'kochi airport'}));
  assert.equal(r.body.items[0].key, 'kochi-airport');
  assert.equal(r.body.items[0].type, 'airport');
  assert.equal(r.body.items[0].state, 'Kerala');
  r = await call(handler, 'GET', '/locations/suggest' + qs({q: 'station'}));
  assert.ok(r.body.items.length > 1 && r.body.items.every(i => i.lat && i.lng && i.state));
  r = await call(handler, 'GET', '/locations/suggest' + qs({q: 'zzzz-not-a-place'}));
  assert.deepEqual(r.body.items, []);
  r = await call(handler, 'GET', '/locations/suggest');
  assert.ok(r.body.items.length > 0, 'empty q returns popular cities');
});

test('catalog: India-wide places with coordinates, demo vehicles kept', async () => {
  const handler = await loadEntry();
  const r = await call(handler, 'GET', '/catalog');
  assert.equal(r.code, 200);
  assert.ok(r.body.places.length >= 100, 'places: ' + r.body.places.length);
  const states = new Set(r.body.places.map(p => p.state));
  assert.ok(states.size >= 20, 'states covered: ' + states.size);
  for (const key of ['surat-station', 'indore', 'kochi-airport', 'delhi-airport', 'leh']) {
    const p = r.body.places.find(x => x.key === key);
    assert.ok(p && p.lat && p.lng && p.state, key);
  }
  assert.equal(r.body.vehicles.length, 15);
  assert.equal(new Set(r.body.vehicles.map(v => v._id)).size, 15);
  // Every sample car has a photo file with a published credit.
  const cars = path.join(__dirname, '..', '..', 'client', 'public', 'cars');
  const credits = require('node:fs').readFileSync(path.join(cars, 'credits.html'), 'utf8');
  for (const v of r.body.vehicles) {
    assert.ok(require('node:fs').existsSync(path.join(cars, v.modelKey + '.jpg')), v.modelKey);
    assert.ok(credits.includes(v.modelKey + '.jpg'), v.modelKey);
  }
  assert.equal(r.body.demo, true);
});

test('offers: distance fare for known cities, farther costs more', async () => {
  const handler = await loadEntry();
  const base = {trip: 'one_way', timing: 'scheduled', riders: 2, bags: 1,
    kind: 'category', key: 'sedan', pickupAt: new Date(Date.now() + 86400000).toISOString()};
  const near = await call(handler, 'GET', '/offers' + qs({...base, from: 'indore', to: 'ujjain'}));
  assert.equal(near.code, 200);
  assert.equal(near.body.items.length, 4);
  const item = near.body.items[0];
  assert.equal(item.demo, true);
  assert.match(item.fareLabel, /estimate/);
  assert.equal(item.fareBasis, 'haversine_estimate');
  assert.ok(item.meters > 50000 && item.meters < 90000, 'Indore-Ujjain meters ' + item.meters);
  assert.ok(item.totalPaise > 14900);
  assert.equal(item.fromLocation.label, 'Indore');
  assert.equal(item.toLocation.state, 'Madhya Pradesh');
  const far = await call(handler, 'GET', '/offers' + qs({...base, from: 'indore', to: 'mumbai'}));
  assert.ok(far.body.items[0].meters > item.meters * 4);
  assert.ok(far.body.items[0].totalPaise > item.totalPaise);
  // Seeded Surat leg keeps its exact pre-Tranche-16 fare (11 km x Rs18).
  const seeded = await call(handler, 'GET', '/offers' + qs({...base, from: 'surat-station', to: 'vesu'}));
  assert.equal(seeded.body.items[0].meters, 11000);
  assert.equal(seeded.body.items[0].totalPaise, 19800);
});

test('offers: free-text small town + caller coordinates, deterministic', async () => {
  const handler = await loadEntry();
  const base = {trip: 'one_way', timing: 'scheduled', riders: 1, bags: 0,
    kind: 'category', key: 'sedan', pickupAt: new Date(Date.now() + 86400000).toISOString()};
  const free = {...base, fromLabel: 'Rampur Kalan, near Highway Dhaba',
    toLabel: 'Chhota Bazaar, District Road'};
  const a = await call(handler, 'GET', '/offers' + qs(free));
  const b = await call(handler, 'GET', '/offers' + qs(free));
  assert.equal(a.body.items.length, 4);
  assert.equal(a.body.items[0].fareBasis, 'free_text_estimate');
  assert.ok(a.body.items[0].meters >= 8000 && a.body.items[0].meters <= 60000);
  assert.equal(a.body.items[0].totalPaise, b.body.items[0].totalPaise, 'deterministic fare');
  assert.equal(a.body.journey.fromLabel, 'Rampur Kalan, near Highway Dhaba');
  // Caller-supplied coordinates (e.g. from a geocoder) drive the fare.
  const coords = await call(handler, 'GET', '/offers' + qs({...base,
    fromLabel: 'Kochi Airport', fromLat: 10.152, fromLng: 76.4019, fromState: 'Kerala',
    toLabel: 'Munnar', toLat: 10.0889, toLng: 77.0595, toState: 'Kerala'}));
  assert.equal(coords.body.items[0].fareBasis, 'haversine_estimate');
  assert.ok(coords.body.items[0].meters > 80000 && coords.body.items[0].meters < 120000,
    'Kochi airport-Munnar meters ' + coords.body.items[0].meters);
  // No kind/key at all still returns demo vehicles for any India pair.
  const any = await call(handler, 'GET', '/offers' + qs({from: 'jaipur', to: 'agra', riders: 2}));
  assert.equal(any.body.items.length, 15);
  const anyKey = await call(handler, 'GET', '/offers' + qs({from: 'jaipur', to: 'agra', riders: 2, kind: 'category', key: 'any'}));
  assert.equal(anyKey.body.items.length, 15);
});

test('quote -> hold -> booking for Kochi airport, DEMO-0001 intact', async () => {
  const handler = await loadEntry();
  const auth = await login(handler, 'customer');
  const journey = {from: 'kochi-airport', to: 'munnar', trip: 'one_way',
    timing: 'scheduled', riders: 2, bags: 2, kind: 'category', key: 'suv',
    pickupAt: new Date(Date.now() + 2 * 86400000).toISOString()};
  const offers = await call(handler, 'GET', '/offers' + qs(journey));
  const vehicleId = offers.body.items[0].vehicleId;
  let r = await call(handler, 'POST', '/quotes', {...journey, vehicleId}, auth);
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.equal(r.body.journey.fromLabel, 'Kochi Airport (COK)');
  assert.equal(r.body.journey.toLabel, 'Munnar');
  assert.equal(r.body.totalPaise, offers.body.items[0].totalPaise);
  const state1 = cookieOf(r);
  r = await call(handler, 'POST', '/holds', {quoteId: r.body.id}, auth + '; ' + state1);
  assert.equal(r.code, 200);
  const holdId = r.body.id, state2 = cookieOf(r);
  r = await call(handler, 'POST', '/bookings', {holdId}, auth + '; ' + state2);
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.match(r.body.bookingNumber, /^TZ-\d{4}$/);
  assert.equal(r.body.pickupLabel, 'Kochi Airport (COK)');
  assert.equal(r.body.dropLabel, 'Munnar');
  assert.equal(r.body.duePaise, offers.body.items[0].totalPaise);
  const state3 = cookieOf(r);
  r = await call(handler, 'GET', '/bookings', {}, auth + '; ' + state3);
  assert.ok(r.body.items.some(b => b.bookingNumber === 'TZ-0001'), 'seeded booking kept');
  assert.ok(r.body.items.some(b => b.pickupLabel === 'Kochi Airport (COK)'));
  // Free-text journey also completes end to end.
  const freeJourney = {fromLabel: 'Rampur Kalan', toLabel: 'Indore', trip: 'one_way',
    timing: 'scheduled', riders: 1, bags: 0, kind: 'category', key: 'sedan',
    pickupAt: new Date(Date.now() + 86400000).toISOString(), vehicleId};
  r = await call(handler, 'POST', '/quotes', freeJourney, auth);
  assert.equal(r.code, 200);
  assert.equal(r.body.journey.fromLabel, 'Rampur Kalan');
  assert.ok(r.body.totalPaise >= 14900);
});

test('role logins + admin verify regression, production guard intact', async () => {
  const handler = await loadEntry();
  for (const role of ['customer', 'partner', 'driver', 'admin']) {
    const auth = await login(handler, role);
    const me = await call(handler, 'GET', '/me', {}, auth);
    assert.equal(me.code, 200, role + ' /me');
    assert.equal(me.body.user.role, role);
    if (role === 'admin') {
      const v = await call(handler, 'POST', '/control/verify', {code: '123456'}, auth);
      assert.equal(v.code, 200, 'admin verify 123456');
    }
  }
  process.env.VERCEL_ENV = 'production';
  try {
    const r = await call(handler, 'GET', '/locations/suggest?q=indore');
    assert.equal(r.code, 503);
    assert.equal(r.body.code, 'DEMO_API_DISABLED');
  } finally { delete process.env.VERCEL_ENV; }
});

test('real server pricing accepts location label/lat/lng, rejects bad coords', () => {
  const car = '65f000000000000000001221';
  const rates = {depot: 'A', minimumKm: 0, perKm: 1000, allowance: 0, tolls: 0,
    parking: 0, additional: 0, waitMinute: 0,
    rental: {base: 20000, minutes: 60, meters: 1000, extraKm: 100, extraMinute: 100}};
  const policy = {version: 't16', matrixVersion: 'fixture',
    validUntil: new Date(Date.now() + 864000000).toISOString(), confirmation: 'instant',
    cashEnabled: true, quoteSec: 900, holdSec: 600, responseSec: 300, contactSec: 1800,
    dutySec: 43200, restSec: 1800, turnaroundSec: 60, commissionBps: 500, pinAttempts: 3,
    cancellation: [{minSec: 0, feePaise: 0}], rates: {[car]: rates},
    routes: {'A>B': {seconds: 1800, meters: 20000}, 'B>A': {seconds: 1800, meters: 20000}}};
  const v = {_id: car, categoryKey: 'sedan', seatCapacity: 4, luggageCapacity: 2};
  const trip = {from: 'A', to: 'B', riders: 2, bags: 1, kind: 'category', key: 'sedan',
    timing: 'scheduled', trip: 'one_way',
    pickupAt: new Date(Date.now() + 7200000).toISOString()};
  const plain = price(policy, v, trip);
  const located = price(policy, v, {...trip,
    fromLabel: 'Indore Airport', fromState: 'Madhya Pradesh', fromLat: 22.7218, fromLng: 75.8011,
    toLabel: 'Ujjain', toState: 'Madhya Pradesh', toLat: 23.1765, toLng: 75.7885});
  assert.equal(located.totalPaise, plain.totalPaise, 'metadata never changes approved fare');
  assert.equal(located.journey.fromLabel, 'Indore Airport');
  assert.equal(located.journey.toLat, 23.1765);
  assert.throws(() => price(policy, v, {...trip, fromLat: 51.5, fromLng: -0.12}),
    /INVALID_INPUT/, 'non-India coordinates rejected');
  assert.throws(() => price(policy, v, {...trip, fromLat: 22.7}),
    /INVALID_INPUT/, 'lat without lng rejected');
  assert.throws(() => price(policy, v, {...trip, fromLabel: 'x'.repeat(201)}),
    /INVALID_INPUT/, 'oversized label rejected');
});

test('demo state cookie survives a full checkout inside the browser 4096-byte limit', async () => {
  const handler = await loadEntry();
  let cookie = cookieOf(await call(handler, 'POST', '/auth/login', {email: 'demo-customer@example.invalid', password: 'TripzovaDemo@2026'}));
  const jar = r => {
    for (const c of r.headers['Set-Cookie'] || []) {
      const pair = c.split(';')[0], name = pair.split('=')[0];
      assert.ok(pair.length <= 4096, name + ' cookie is ' + pair.length + ' bytes');
      cookie = [...cookie.split('; ').filter(x => x && !x.startsWith(name + '=')), pair].join('; ');
    }
    return r;
  };
  for (let i = 0; i < 4; i++) {
    const q = jar(await call(handler, 'POST', '/quotes', {vehicleId: '', from: 'surat', to: 'mumbai', fromLabel: 'Surat, Gujarat, India', toLabel: 'Mumbai, Maharashtra, India', trip: 'one_way', timing: 'immediate', riders: 1, bags: 0, kind: 'category', key: 'sedan'}, cookie));
    const h = jar(await call(handler, 'POST', '/holds', {quoteId: q.body.id}, cookie));
    const b = jar(await call(handler, 'POST', '/bookings', {holdId: h.body.id}, cookie));
    assert.equal(b.code, 200, JSON.stringify(b.body));
  }
});
