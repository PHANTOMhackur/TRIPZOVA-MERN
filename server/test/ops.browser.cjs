'use strict';
/*
 * TRIPZOVA owner-ops browser suite (Tranche 5, workstream C).
 *
 * Playwright-core + Microsoft Edge (channel 'msedge'), same pattern as
 * customer.browser.cjs: disposable in-memory replica set, synthetic
 * .invalid fixture accounts, client/dist served locally, all non-origin
 * requests aborted. Covers admin owner-ops surfaces (commission
 * agreements, settlements, refund reversal, cancellation reviews, launch
 * invites, launch metrics), partner settlements, and driver declared work,
 * with 390/820/1440 no-horizontal-overflow checks and screenshots under
 * docs/phase-5d/.
 *
 * It cannot run in the VM (no Edge): if the msedge launch fails the test
 * skips cleanly with a clear message. Run on the owner PC with Edge:
 *   npm --prefix server run test:customer   (existing suite, unchanged)
 *   node --test server/test/ops.browser.cjs (this suite; needs client/dist
 *   built with TRIPZOVA_DEPLOY_TARGET=local and TMPDIR on a roomy disk)
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const M = require('../v2/models');
const { digest, secret } = require('../v2/core');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const oid = () => new mongoose.Types.ObjectId();
const iso = delta => new Date(Date.now() + delta).toISOString();
const car = oid(), branch = oid();
const rates = { approved: true, depot: 'Surat', fixed: { 'one_way:Surat>Mumbai': 200000 }, minimumKm: 5, perKm: 1000, allowance: 0,
  tolls: 10000, parking: 5000, additional: 0, waitMinute: 100,
  rental: { base: 20000, minutes: 60, meters: 1000, extraKm: 100, extraMinute: 100 } };
const policy = { version: 'ops-browser-fixture', matrixVersion: 'fixture', validUntil: iso(864000000), confirmation: 'request',
  cashEnabled: true, quoteSec: 600, holdSec: 300, responseSec: 30, contactSec: 600, dutySec: 28800, restSec: 1800,
  turnaroundSec: 60, commissionBps: 500, pinAttempts: 3,
  cancellation: [{ minSec: 0, feePaise: 500 }, { minSec: 3600, feePaise: 0 }],
  ownerPolicy: { fare: { gst: { rateBps: 500 } } },
  rates: { [car]: rates }, routes: { 'Surat>Mumbai': { seconds: 2, meters: 2000 }, 'Mumbai>Surat': { seconds: 10, meters: 4000 } } };

test('owner-ops browser surfaces (admin, partner settlements, driver declared work)', async t => {
  // Launch Edge first: without msedge there is nothing to rehearse, and the
  // suite must skip cleanly (VM) instead of failing on fixture setup.
  let browser;
  try {
    const { chromium } = require('node:module')
      .createRequire(require.resolve('../../client/package.json'))('playwright-core');
    browser = await chromium.launch({ channel: 'msedge' });
  } catch (err) {
    t.skip('Microsoft Edge (playwright channel msedge) unavailable on this machine — ' +
      'run ops.browser.cjs on the owner PC with Edge installed. Launch error: ' +
      String(err && err.message).split('\n')[0]);
    return;
  }
  t.after(() => browser.close());

  const replica = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1' } });
  let server;
  t.after(async () => { server?.close(); await mongoose.disconnect(); await replica.stop(); });
  for (const k of Object.keys(process.env)) if (/^(GOOGLE_|MSG91_|SMTP_|CLOUDINARY_)/.test(k)) delete process.env[k];
  const uri = replica.getUri('tripzova_fixture');
  assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:\d+\/tripzova_fixture\?replicaSet=\w+$/);
  Object.assign(process.env, { NODE_ENV: 'test', TRIPZOVA_PAYMENT_MODE:'disabled', CLIENT_URL: 'http://localhost:5173', MONGO_URI: uri, JWT_SECRET: secret(),
    TRIPZOVA_INVENTORY: 'v2', TRIPZOVA_POLICY_JSON: JSON.stringify(policy),
    TRIPZOVA_DOCUMENT_POLICY_JSON: JSON.stringify({ required: { commercial: ['fixture-doc'], vehicle: ['fixture-doc'], driver: ['fixture-doc'] } }) });
  const app = require('express')();
  await mongoose.connect(uri);
  server = app.listen(0, '127.0.0.1');
  await require('node:events').once(server, 'listening');
  process.env.CLIENT_URL = 'http://127.0.0.1:' + server.address().port;
  const backend = require('../app')();
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));
  const dist = path.resolve(__dirname, '../../client/dist');
  assert.ok(fs.existsSync(path.join(dist, 'index.html')),
    'client/dist missing — build with TRIPZOVA_DEPLOY_TARGET=local first');
  app.use((req, res, next) => req.path.startsWith('/api/') ? backend(req, res, next) : next());
  app.use(require('express').static(dist));
  app.use((req, res) => res.sendFile(dist + '/index.html'));
  const origin = process.env.CLIENT_URL;

  // Synthetic fixture accounts (.invalid only).
  const accounts = {};
  const defs = { owner: 'partner', pilot: 'driver', customer: 'customer', finA: 'admin', finB: 'admin' };
  for (const [alias, role] of Object.entries(defs)) {
    accounts[alias] = await User.create({
      email: 'synthetic-' + alias + '@example.invalid',
      password: await require('bcryptjs').hash('TravelTest29!', 10),
      firstName: 'Synthetic', lastName: alias, role, phoneVerified: true,
      phone: '91' + String(Object.keys(accounts).length + 9500000000),
      partnerStatus: role === 'partner' ? 'approved' : 'not_applicable',
    });
    const access = secret();
    await M.Session.create({ access: digest(access), refresh: secret(), user: accounts[alias]._id,
      authVersion: accounts[alias].authVersion, accessUntil: iso(3600000), expiresAt: iso(3600000),
      staffUntil: role === 'admin' ? iso(3600000) : undefined });
    accounts[alias].cookie = 'tz_access=' + access;
  }
  for (const alias of ['finA', 'finB']) {
    await M.StaffAccess.create({ user: accounts[alias]._id,
      scopes: ['operations', 'finance', 'content', 'support', 'access', 'settings'] });
  }
  await require('../models/PartnerProfile').create({ user: accounts.owner._id, displayName: 'Synthetic Surat Travel' });
  await M.Branch.create({ _id: branch, profile: oid(), branchCode: 'synthetic-surat', timezone: 'Asia/Kolkata', status: 'active' });
  await M.Membership.create({ branch, user: accounts.owner._id, roles: ['owner'], status: 'active' });
  await M.Membership.create({ branch, user: accounts.pilot._id, roles: ['driver'], status: 'active' });
  async function cleared(applicant, kind, vehicle) {
    const expiresAt = iso(1000000000);
    const review = await M.OperationsReview.create({ applicant, kind, vehicle, status: 'approved',
      details: { fixture: true }, documentsUntil: expiresAt });
    await M.Evidence.create({ owner: applicant, review: review._id, status: 'clean', decision: 'approved',
      expiresAt, docType: 'fixture-doc' });
  }
  await cleared(accounts.owner._id, 'commercial');
  await Vehicle.create({ _id: car, branch, partner: accounts.owner._id, vehicleName: 'Synthetic Sedan',
    vehicleNumber: 'SYNTHETIC-001', canonicalRegistration: 'SYNTHETIC-001', vehicleType: 'sedan',
    fuelType: 'petrol', seatCapacity: 4, luggageCapacity: 2, categoryKey: 'sedan',
    documentsUntil: iso(864000000), vehicleStatus: 'active', adminApproval: 'approved' });
  await cleared(accounts.owner._id, 'vehicle', car);
  await M.ScheduleHead.create({ resourceType: 'vehicle', resourceId: car });
  const driver = await M.DriverProfile.create({ user: accounts.pilot._id, status: 'approved',
    documentsUntil: iso(864000000), verifiedPersonRef: 'synthetic-fixture' });
  await cleared(accounts.pilot._id, 'driver');
  await M.ScheduleHead.create({ resourceType: 'driver', resourceId: driver._id });

  // Tranche 4 owner-ops fixture rows (synthetic only).
  await M.LaunchInvite.create({ partner: accounts.owner._id, branch, city: 'Surat',
    serviceAreas: ['Surat'], status: 'approved', invitedBy: accounts.finA._id,
    approvedBy: accounts.finB._id, reason: 'synthetic pilot invite' });
  await M.CommissionAgreement.create({ partner: accounts.owner._id, bps: 750,
    agreementRef: 'SYNTHETIC-AGR-1', status: 'approved', author: accounts.finA._id,
    approver: accounts.finB._id, reason: 'synthetic agreement', effectiveFrom: new Date() });
  const weekStart = new Date(); weekStart.setUTCDate(weekStart.getUTCDate() - 7);
  const weekEnd = new Date(weekStart.getTime() + 7 * 86400000);
  await M.SettlementStatement.create({ partner: accounts.owner._id, weekStart, weekEnd,
    statementAt: weekEnd, dueBy: new Date(weekEnd.getTime() + 2 * 86400000),
    graceUntil: new Date(weekEnd.getTime() + 4 * 86400000), bookingCount: 1,
    commissionPaise: 14232, cashCollectedPaise: 215000, earningsPaise: 200768,
    amountDuePaise: 14232, paidPaise: 0, status: 'due' });
  await M.DeclaredWork.create({ driver: driver._id, user: accounts.pilot._id,
    start: new Date(Date.now() - 5 * 3600000), end: new Date(Date.now() - 3600000),
    drivingSec: 4 * 3600, kind: 'other_platform', declaredBy: accounts.pilot._id,
    note: 'synthetic declared work' });

  // API-level assertions behind the surfaces (payments stay disabled).
  const call = async (who, apiPath) => {
    const r = await fetch(origin + '/api/v2/' + apiPath,
      { headers: { origin, cookie: accounts[who].cookie } });
    assert.equal(r.status, 200, apiPath);
    return r.json();
  };
  const partnerSettlements = await call('owner', 'partner/settlements');
  assert.equal(partnerSettlements.rows.length, 1);
  const declared = await call('pilot', 'driver/declared-work');
  assert.equal(declared.rows.length, 1);
  const metrics = await call('finA', 'control/launch-metrics');
  assert.equal(metrics.automaticDestructiveRollback, false);
  const caps = await call('customer', 'capabilities');
  assert.equal(caps.payments, false);

  const page = await (await browser.newContext({ timezoneId: 'Asia/Kolkata' })).newPage();
  page.setDefaultTimeout(8000);
  await page.route('**/*', r => r.request().url().startsWith(origin + '/') ? r.continue() : r.abort());
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const shotDir = path.join(__dirname, '../../screenshots');
  fs.mkdirSync(shotDir, { recursive: true });
  const shot = async (name, width, height) => {
    for(const w of [390,820,1440]){
      await page.setViewportSize({width:w,height:960})
      await page.evaluate(()=>document.fonts.ready)
      const stressed=await page.evaluate(()=>{
        const container=document.querySelector('dialog[open],main,#customer-content')
        if(!container)return false
        const sample=container.querySelector('.metrics h2,.ride-option b,.box h2,h1,h2')
        if(!sample)return true
        const node=document.createElement('span')
        node.textContent=' BookingRef'+('X'.repeat(120))+' INR 99,99,99,99,999.99 '+('Station Road, Surat, Gujarat, India '.repeat(4))
        sample.append(node)
        const fits=document.documentElement.scrollWidth<=innerWidth
        node.remove()
        return fits
      })
      assert.ok(stressed,name+' stress overflow '+w)
      await page.waitForTimeout(220)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow '+w)
    }
    await page.setViewportSize({ width, height });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(i => { i.loading = 'eager'; return i.decode().catch(() => {}); }));
    });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      name + ' horizontal overflow at ' + width + 'px');
    await page.screenshot({ path: path.join(shotDir, name + '.jpg'), quality: 81, fullPage: true });
  };
  const enter = async (alias, urlPath) => {
    await page.context().clearCookies();
    await page.context().addCookies([{ name: 'tz_access',
      value: accounts[alias].cookie.split('=')[1], url: origin, httpOnly: true }]);
    await page.goto(origin + urlPath);
    await page.locator('main').first().waitFor();
  };

  try {
    // Admin owner-ops surfaces.
    const adminAreas = [
      ['commission-agreements', /Commission deals/],
      ['settlements', /Settlements/],
      ['refund-reversal', /Refund commission/],
      ['cancellation-reviews', /Cancellation reviews/],
      ['launch-invites', /Partner invites/],
      ['launch-metrics', /Launch numbers/],
    ];
    for (const [area, title] of adminAreas) {
      await enter('finA', '/admin/' + area);
      await page.getByText(title).first().waitFor();
      await shot('admin-' + area, 1440, 960);
    }
    await enter('finA', '/admin/commission-agreements');
    await page.getByText(/SYNTHETIC-AGR-1/).first().waitFor();
    await shot('admin-commission-agreements-mobile', 390, 844);
    await enter('finA', '/admin/settlements');
    await shot('admin-settlements-tablet', 820, 1180);

    // Partner settlements.
    await enter('owner', '/partner/settlements');
    await page.getByText(/Weekly settlement statements/).waitFor();
    await shot('partner-settlements', 1440, 960);
    await shot('partner-settlements-mobile', 390, 844);
    await shot('partner-settlements-tablet', 820, 1180);

    // Driver declared work.
    await enter('pilot', '/driver/declared');
    await page.getByText(/Declare offline or other-platform work/).waitFor();
    await shot('driver-declared-work', 390, 844);
    await shot('driver-declared-work-tablet', 820, 1180);
    await shot('driver-declared-work-desktop', 1440, 960);

    // Papers checked in person: admin records the originals, then approves.
    const papers = await M.OperationsReview.create({ applicant: accounts.customer._id, kind: 'driver', status: 'pending',
      details: { reference: 'in-person' }, documentsUntil: iso(864000000) });
    await enter('finA', '/admin/fleet');
    const cars = await page.evaluate(() => fetch('/api/v2/control/fleet').then(r => r.json()));
    assert.match(cars.names[cars.rows[0].partner], /\w/);
    assert.ok(cars.rows[0]._id in cars.steps);
    await enter('customer', '/');
    assert.equal(await page.evaluate(() => fetch('/api/v2/control/partners').then(r => r.status)), 403);
    await enter('finA', '/admin/approvals');
    await page.getByText('Check original papers').click();
    await page.getByLabel('Fixture-doc').check();
    await page.getByLabel(/None of them expires before/).check();
    await page.getByLabel('Note, such as where you saw them').fill('office');
    await shot('admin-papers-checked', 1440, 960);
    await shot('admin-papers-checked-mobile', 390, 844);
    await page.getByRole('button', { name: 'I saw these papers, approve' }).click();
    await page.getByText('Nothing here. Choose “Show all” to see the rest.').waitFor();
    assert.equal((await M.OperationsReview.findById(papers._id)).status, 'approved');
    const [paper] = await M.DocumentExemption.find({ review: papers._id });
    assert.equal(paper.reason, 'Original seen in person: office');
    assert.equal(+paper.expiresAt, +papers.documentsUntil);

    // A car from the old site is brought over from the partner's own page.
    const oldCar = await Vehicle.create({ partner: accounts.owner._id, vehicleName: 'Old Site Car', vehicleNumber: 'GJ 05 ZZ 1',
      vehicleType: 'suv', fuelType: 'diesel', seatCapacity: 7 });
    await enter('owner', '/partner/vehicles');
    await page.getByText('Cars from the old site').waitFor();
    await shot('partner-old-cars', 1440, 960);
    await page.getByRole('button', { name: 'Bring over' }).click();
    const form = page.locator('dialog[open]');
    await form.getByLabel(/category/i).first().fill('suv');
    await form.getByLabel(/model/i).first().fill('old-site-car');
    await form.getByLabel(/luggage/i).first().fill('3');
    await shot('partner-old-car-form', 1440, 960);
    await form.locator('button[type=submit]').click();
    await page.getByText('Cars from the old site').waitFor({ state: 'detached' });
    assert.equal((await Vehicle.findById(oldCar._id)).vehicleNumber, 'GJ05ZZ1');
    await Vehicle.deleteOne({ _id: oldCar._id });

    // Owner rules here allow scheduled rides only, so the planner must not offer "Now".
    await enter('customer', '/');
    const timing = page.locator('select').filter({ has: page.locator('option[value=scheduled]') }).first();
    await timing.locator('option[value=immediate]').waitFor({ state: 'detached' });
    assert.equal(await timing.inputValue(), 'scheduled');

    // Private document: a phone photo, checked by a pretend scanner.
    const picture = { name: 'phone.jpg', mimeType: 'image/jpeg', buffer: await require('sharp')({ create:
      { width: 640, height: 480, channels: 3, background: '#16a394' } }).jpeg().toBuffer() };
    await M.OperationsReview.create({ applicant: accounts.owner._id, kind: 'vehicle', vehicle: car, status: 'pending',
      details: { reference: 'browser' }, documentsUntil: iso(864000000) });
    backend.locals.scanEvidence = async () => 'clean'; backend.locals.retentionSec = 86400;
    await enter('owner', '/partner/profile');
    await page.getByText('Uploaded papers').first().click();
    await page.getByLabel(/Photo or PDF, up to 10 MB/).setInputFiles(picture);
    await page.getByRole('button', { name: 'Attach', exact: true }).click();
    await page.getByRole('link', { name: 'Download', exact: true }).waitFor();
    await shot('partner-document', 390, 844);

    // Car photo: partner sends, staff approve, partner adds it to the car.
    await page.route('https://res.cloudinary.com/**', r => r.fulfill({ contentType: 'image/jpeg', body: picture.buffer }));
    backend.locals.photoStageProvider = { needsFile: true,
      prepare: f => require('../services/images').clean(f.buffer, f.mimetype),
      stage: async ({ requestKey }) => ({ url: 'https://res.cloudinary.com/fixture/image/upload/' + requestKey + '.jpg', expiresAt: iso(3600000) }) };
    await enter('owner', '/partner/vehicles');
    await page.getByLabel(/Vehicle photo, up to 10 MB/).setInputFiles(picture);
    await page.getByRole('button', { name: 'Upload for review' }).click();
    await page.getByText('Waiting for review').waitFor();
    await shot('partner-car-photo', 390, 844);
    await enter('finA', '/admin/photos');
    await page.getByLabel(/Reason/).fill('Clear photo');
    await shot('admin-car-photos', 1440, 960);
    await page.getByRole('button', { name: 'Approve photo' }).click();
    await page.getByText('No photos are waiting.').waitFor();
    await enter('owner', '/partner/vehicles');
    await page.getByRole('button', { name: 'Add to this car' }).click();
    await page.getByAltText(/Approved photo of Synthetic Sedan/).waitFor();
    assert.equal((await Vehicle.findById(car)).vehiclePhotos.length, 1);

    // Two people at once: a message or report reaches the open admin page, and
    // the answer reaches the open customer page, without anybody reloading.
    await enter('finA', '/admin/enquiries');
    await page.getByText('Nothing here yet.').waitFor();
    await page.evaluate(() => { window.samePage = true; });
    const sent = await fetch(origin + '/api/contact', { method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Guest Visitor', email: 'guest@example.invalid', subject: 'Airport ride', message: 'Do you go to the airport at night?' }) });
    assert.equal(sent.status, 201);
    await page.getByText('Do you go to the airport at night?').waitFor({ timeout: 9000 });
    await page.locator('.live-note').getByText('New contact message').waitFor();
    await page.getByRole('button', { name: 'Mark as done' }).click();
    await page.getByRole('button', { name: 'Open again' }).waitFor();
    await page.locator('.dash-nav').getByRole('link', { name: 'Support', exact: true }).click();
    await page.getByRole('heading', { name: 'Support', exact: true }).waitFor();
    const other = await browser.newContext({ timezoneId: 'Asia/Kolkata' });
    await other.addCookies([{ name: 'tz_access', value: accounts.customer.cookie.split('=')[1], url: origin, httpOnly: true }]);
    const rider = await other.newPage();
    await rider.goto(origin + '/contact');
    await rider.getByRole('combobox', { name: 'Category', exact: true }).selectOption('No-show');
    assert.equal(await rider.getByRole('combobox', { name: 'Which trip?' }).getAttribute('required'), '');
    await rider.getByRole('combobox', { name: 'Category', exact: true }).selectOption('Payment');
    await rider.getByLabel('Details').fill('I paid the toll twice');
    await rider.getByRole('button', { name: 'Submit report' }).click();
    await rider.getByRole('link', { name: 'Open support history' }).click();
    await page.getByText('I paid the toll twice').waitFor({ timeout: 9000 });
    const card = page.locator('.box').filter({ hasText: 'I paid the toll twice' });
    await card.getByLabel('Your answer').fill('We will return one toll');
    await rider.getByRole('textbox', { name: 'Message' }).fill('Half typed');
    await card.getByRole('button', { name: 'Send answer' }).click();
    await rider.getByText('We will return one toll').waitFor({ timeout: 9000 });
    await rider.getByText('Seen by support').first().waitFor();
    assert.equal(await rider.getByRole('textbox', { name: 'Message' }).inputValue(), 'Half typed');
    // Staff close the chat; the customer still reads it, finds it again from
    // the chat button, and can open it by writing.
    await card.getByRole('button', { name: 'Close chat' }).click();
    await card.getByText('The customer can still read it.').waitFor();
    await rider.getByText('This chat is closed.').waitFor({ timeout: 9000 });
    await rider.getByText('We will return one toll').waitFor();
    await rider.getByRole('button', { name: 'Open support' }).click();
    const chat = rider.getByRole('dialog');
    await chat.getByRole('button', { name: /Your last chat/ }).click();
    await chat.getByText('We will return one toll').waitFor();
    await rider.setViewportSize({ width: 390, height: 844 });
    await rider.screenshot({ path: require('node:path').join(__dirname, '../../screenshots/customer-last-chat.png') });
    await chat.getByRole('textbox', { name: 'Message' }).fill('One more question');
    await chat.getByRole('button', { name: 'Reply and reopen' }).click();
    await card.getByText('One more question').waitFor({ timeout: 9000 });
    await card.getByRole('button', { name: 'Close chat' }).click();
    await card.getByRole('button', { name: 'Open again' }).click();
    await card.getByText('Chat opened again by support.').waitFor();
    // A long chat: the earlier messages can be read too, in order, once each.
    const long = await M.HelpCase.findOne({ owner: accounts.customer._id, 'events.message': 'I paid the toll twice' });
    for (let i = 1; i <= 25; i++) long.events.push({ actor: accounts.customer._id, at: new Date(), message: 'Line ' + i, status: 'open' });
    await long.save();
    await chat.getByText('Line 25', { exact: true }).waitFor({ timeout: 9000 });
    const texts = () => chat.locator('.talk p').allTextContents();
    const everything = long.events.map(e => e.message);
    assert.deepEqual(await texts(), everything.slice(-20));
    await chat.getByRole('button', { name: 'Show earlier messages' }).click();
    await chat.getByText('I paid the toll twice').waitFor();
    assert.deepEqual(await texts(), everything);
    await chat.getByRole('textbox', { name: 'Message' }).fill('Last line');
    await chat.getByRole('button', { name: 'Reply', exact: true }).click();
    await chat.locator('.talk').getByText('Last line').waitFor();
    assert.deepEqual(await texts(), [...everything, 'Last line']);
    assert.equal(await rider.evaluate(() => fetch('/api/v2/control/enquiries').then(r => r.status)), 403);
    assert.deepEqual(await rider.evaluate(() => fetch('/api/v2/pulse').then(r => r.json()).then(d => Object.keys(d.areas).sort())), ['bookings', 'cases', 'notices']);
    assert.equal(await page.evaluate(() => window.samePage), true);
    await shot('admin-support-live', 1440, 960);
    await other.close();

    assert.deepEqual(errors, []);
  } catch (e) {
    console.log((await page.locator('body').innerText().catch(() => '')).slice(-800));
    throw e;
  }
});
