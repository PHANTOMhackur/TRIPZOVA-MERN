// Preview demo API: several partners, each role seeing only its own records,
// and one trip / one new partner carried through every dashboard.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

// One browser: cookies are shared, signing in again switches the account.
async function browser() {
  const url = pathToFileURL(path.join(__dirname, '..', '..', 'client', 'api', 'v2.js'));
  const handler = (await import(url.href)).default, jar = {};
  const call = (method, p, body = {}) => new Promise(resolve => {
    const [pathname, qs] = p.split('?');
    const res = {headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }};
    res.json = res.send = body => {
      for (const c of res.headers['Set-Cookie'] || []) {
        const pair = c.split(';')[0], i = pair.indexOf('=');
        assert.ok(pair.length <= 4096, 'cookie fits the browser limit');
        if (/Max-Age=0$/.test(c)) delete jar[pair.slice(0, i)]; else jar[pair.slice(0, i)] = pair.slice(i + 1);
      }
      resolve({code: res.code, body});
    };
    handler({method, url: '/api/v2', body, headers: {cookie: Object.entries(jar).map(x => x.join('=')).join('; ')},
      query: {__tz_path: pathname.slice(1), ...Object.fromEntries(new URLSearchParams(qs || ''))}}, res);
  });
  const ok = async (...a) => { const r = await call(...a); assert.equal(r.code, 200, a[1] + ' ' + JSON.stringify(r.body).slice(0, 200)); return r.body; };
  const as = name => ok('POST', '/auth/login', {email: name + '@tripzova.test', password: 'TripzovaDemo@2026'});
  return {call, ok, as};
}
const day = n => new Date(Date.now() + n * 86400000).toISOString();

test('six partners each see only their own fleet, team, trips and money', async () => {
  const {ok, as, call} = await browser(), seen = new Set(), names = new Set();
  for (const name of ['partner', 'partner2', 'partner3', 'partner4', 'partner5', 'partner6']) {
    const {user} = await as(name), d = await ok('GET', '/operations');
    names.add(d.profile.businessName);
    assert.ok(d.fleet.length >= 4 && d.team.length >= 3 && d.branches.length === 1, name);
    for (const row of [...d.fleet, ...d.team, ...d.bookings]) {
      assert.ok(!seen.has(row._id), 'record shared between partners'); seen.add(row._id);
    }
    const {rows} = await ok('GET', '/partner/settlements');
    assert.ok(rows.length === 1 && rows[0].partner === user.id);
    assert.equal(d.totals.net_pending, d.totals.earnings - d.totals.cash);
  }
  assert.equal(names.size, 6);
  await as('partner2');
  assert.equal((await call('GET', '/bookings/65f000000000000000001283')).code, 404);
  for (const name of ['driver', 'driver2', 'driver6', 'customer2', 'customer3', 'admin2']) await as(name);
});

test('one trip: customer books, partner assigns, driver completes, customer pays and reviews', async () => {
  const {ok, as, call} = await browser();
  await as('customer');
  const journey = {from: 'surat', to: 'vadodara', trip: 'one_way', timing: 'scheduled', riders: 2, bags: 1, kind: 'category', key: 'suv', pickupAt: day(2)};
  const offer = (await ok('GET', '/offers?' + new URLSearchParams(journey))).items[0];
  const quote = await ok('POST', '/quotes', {...journey, vehicleId: offer.vehicleId});
  const hold = await ok('POST', '/holds', {quoteId: quote.id});
  const {id} = await ok('POST', '/bookings', {holdId: hold.id, instructions: 'Gate 2'});
  const trip = '/bookings/' + id;
  assert.equal((await ok('GET', trip)).pin, undefined, 'no PIN before a driver accepts');
  const share = await ok('POST', `/me/trips/${id}/share`, {minutes: 60});
  assert.equal((await ok('POST', '/shared-trip', {token: share.token})).state, 'confirmed');

  await as('partner');
  const d = await ok('GET', '/operations');
  const other = d.fleet.find(v => v._id !== offer.vehicleId);
  await ok('POST', trip + '/replacements', {vehicleId: other._id, reason: 'Service due'});
  await as('customer');
  let view = await ok('GET', trip);
  assert.ok(view.proposal.quote.journey.pickupAt && view.proposal.vehicleDetails.vehicleName);
  await ok('POST', trip + '/approve', {proposalId: view.proposal.id});
  assert.equal((await ok('GET', trip)).bookedVehicle.vehicleName, other.vehicleName);

  await as('partner');
  assert.ok(!JSON.stringify(await ok('GET', trip)).includes('Gate 2'), 'notes are for the driver');
  await ok('POST', trip + '/assign', {driverId: d.team[0].driver._id});
  await as('driver');
  assert.ok((await ok('GET', '/operations')).assignments.some(a => a.booking === id && a.state === 'offered'));
  assert.equal((await call('POST', trip + '/arrive')).code, 409, 'must accept first');
  await ok('POST', trip + '/driver-accept');
  await as('customer');
  view = await ok('GET', trip);
  assert.ok(view.pin && view.driver.firstName);
  await as('driver');
  const seen = await ok('GET', trip);
  assert.equal(seen.pin, undefined, 'driver never sees the PIN');
  assert.equal(seen.pickupDetails.instructions, 'Gate 2');
  await ok('POST', trip + '/arrive');
  assert.equal((await ok('POST', trip + '/start', {pin: '0000'})).denied, true);
  await ok('POST', trip + '/start', {pin: view.pin});
  await ok('POST', trip + '/drop', {evidence: 'Hotel gate'});
  await ok('POST', trip + '/cash', {amountPaise: view.duePaise});
  await as('customer');
  assert.equal((await ok('GET', trip)).collectedPaise, 0, 'cash counts only once the customer agrees');
  await ok('POST', trip + '/acknowledge-cash', {amountPaise: view.duePaise});
  await as('driver');
  await ok('POST', trip + '/complete');
  await as('customer');
  await ok('POST', `/me/trips/${id}/review`, {rating: 5, body: 'Good trip'});
  assert.equal((await ok('GET', '/me/trips/' + id)).review.status, 'pending');
  await as('partner');
  const after = await ok('GET', '/operations');
  assert.equal(after.totals.cash - d.totals.cash, view.duePaise);
  await as('admin');
  const made = (await ok('POST', '/control/settlements/generate', {partner: after.fleet[0].partner, reason: 'Week'})).statement;
  assert.equal(made.amountDuePaise, Math.round(view.duePaise * 0.05));
});

test('new partner: admin approves, partner adds a car and price, customers can find it', async () => {
  const {ok, as} = await browser();
  await as('newpartner');
  assert.equal((await ok('GET', '/operations')).onboarding, true);
  await as('admin');
  const waiting = (await ok('GET', '/control/approvals')).rows[0];
  assert.equal(waiting.kind + waiting.status, 'partnerpending');
  await ok('POST', `/control/approvals/${waiting._id}/decision`, {action: 'approved', reason: 'Checked'});
  const {user} = await as('newpartner');
  assert.equal(user.partnerStatus, 'approved');
  await ok('POST', '/partner/profile', {displayName: 'Modi Cabs', businessName: 'Modi Cabs', city: 'Surat', address: 'Katargam', phone: '919000001290'});
  const branch = await ok('POST', '/partner/branches', {branchCode: 'SURAT-07'});
  const car = await ok('POST', '/partner/fleet', {branchId: branch.id, vehicleNumber: 'GJ05TZ777', vehicleName: 'Tata Nexon', modelKey: 'tata-nexon',
    categoryKey: 'compact-suv', vehicleType: 'suv', fuelType: 'petrol', seatCapacity: 4, luggageCapacity: 2});
  await ok('POST', '/partner/rate-proposals', {vehicleId: car._id, perKmPaise: 2000, rentalBasePaise: 180000});
  const find = async () => (await ok('GET', '/offers?from=surat&to=vadodara&riders=2')).items.find(v => v.vehicleId === car._id);
  assert.equal(await find(), undefined, 'not bookable before approval');
  await as('admin');
  await ok('POST', `/partner/fleet/${car._id}/approve`, {documentsUntil: day(100), reason: 'Papers checked'});
  const price = (await ok('GET', '/control/approvals')).rows.find(r => r.vehicle === car._id);
  await ok('POST', `/control/approvals/${price._id}/decision`, {action: 'approved', reason: 'Fair price'});
  assert.equal((await find()).operator, 'Modi Cabs');
  await ok('POST', '/control/accounts/' + user.id, {action: 'blocked', reason: 'Test'});
  assert.equal(await find(), undefined, 'a blocked partner takes no bookings');
  assert.ok((await ok('GET', '/control/audit')).rows.length > 3);
});

test('customers see only their own trips; late cancellation has a capped fee and refund', async () => {
  const {ok, as, call} = await browser();
  await as('customer2');
  const theirs = (await ok('GET', '/bookings')).items.map(b => b.id);
  await as('customer');
  for (const b of (await ok('GET', '/bookings')).items) assert.ok(!theirs.includes(b.id));
  assert.equal((await call('GET', '/bookings/' + theirs[0])).code, 404);
  const quote = await ok('POST', '/quotes', {from: 'surat', to: 'mumbai', trip: 'one_way', riders: 1, bags: 0, pickupAt: day(0.1)});
  const {id} = await ok('POST', '/bookings', {holdId: (await ok('POST', '/holds', {quoteId: quote.id})).id});
  const {attempt} = await ok('POST', `/payments/bookings/${id}/order`, {kind: 'advance'});
  await ok('POST', '/payments/demo/complete', {orderId: attempt.orderId, outcome: 'success'});
  const preview = await ok('GET', `/bookings/${id}/cancellation-preview`);
  assert.equal(preview.feePaise, 10000);
  assert.equal(preview.refundPaise, attempt.amountPaise - 10000);
  await ok('POST', `/bookings/${id}/cancel`, {reason: 'Plans changed'});
  assert.ok((await ok('GET', '/payments/bookings/' + id)).attempts[0].refundApproved);
});

test('report form lists the reporter\'s own trips', async () => {
  const {ok, as} = await browser();
  await as('customer');
  const {rows} = await ok('GET', '/help/trips');
  assert.ok(rows.length && rows.every(r => r.id && r.number && Date.parse(r.pickupAt)));
});
