'use strict';
/* Tranche 11: Razorpay demo/test payments. Live refused in code, demo is a
 * local simulation, test signatures verified with synthetic secrets only.
 * No network, no real keys, no live payments/refunds/payouts. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const payments = require('../v2/payments');
const M = require('../v2/models');
const { digest, secret } = require('../v2/core');
const User = require('../models/User');
const Booking = require('../models/Booking');
const oid = () => new mongoose.Types.ObjectId();
const iso = d => new Date(Date.now() + d).toISOString();

test('config: live flag and rzp_live_ keys are hard-refused', () => {
  assert.throws(() => payments.configFromEnv({ TRIPZOVA_PAYMENT_MODE: 'live' }), /LIVE_PAYMENTS_REFUSED/);
  assert.throws(() => payments.configFromEnv({ TRIPZOVA_PAYMENTS_LIVE: 'true' }), /LIVE_PAYMENTS_REFUSED/);
  assert.throws(() => payments.configFromEnv({ TRIPZOVA_PAYMENT_MODE: 'test', RAZORPAY_KEY_ID: 'rzp_live_abc', RAZORPAY_KEY_SECRET: 'x'.repeat(16) }), /LIVE_PAYMENTS_REFUSED/);
  assert.equal(payments.configFromEnv({ NODE_ENV: 'development' }).mode, 'demo');
  assert.equal(payments.configFromEnv({ NODE_ENV: 'production' }).mode, 'disabled');
  assert.equal(payments.configFromEnv({NODE_ENV:'production',TRIPZOVA_PAYMENT_MODE:'demo'}).mode,'disabled')
  const noKeys = payments.configFromEnv({ TRIPZOVA_PAYMENT_MODE: 'test' });
  assert.equal(noKeys.configured, false);
  assert.throws(() => payments.requireMode(noKeys), /PAYMENT_TEST_KEYS_MISSING/);
  assert.throws(() => payments.requireMode(payments.configFromEnv({ TRIPZOVA_PAYMENT_MODE: 'disabled' })), /ONLINE_PAYMENTS_DISABLED/);
  const testCfg = payments.configFromEnv({ TRIPZOVA_PAYMENT_MODE: 'test', RAZORPAY_KEY_ID: 'rzp_test_fixture', RAZORPAY_KEY_SECRET: 'fixture-secret-123' });
  assert.equal(testCfg.configured, true);
  assert.deepEqual(payments.split(200000), { advanceBps: 2000, advancePaise: 40000, balancePaise: 160000 });
});
test('signatures: checkout and webhook HMAC verification', () => {
  const s = 'fixture-secret-123';
  const sig = payments.hmacHex(s, 'order_1|pay_1');
  assert.equal(payments.verifyCheckoutSignature({ orderId: 'order_1', paymentId: 'pay_1', signature: sig }, s), true);
  assert.equal(payments.verifyCheckoutSignature({ orderId: 'order_1', paymentId: 'pay_2', signature: sig }, s), false);
  const body = Buffer.from(JSON.stringify({ event: 'payment.captured' }));
  assert.equal(payments.verifyWebhookSignature(body, payments.hmacHex('whsec', body), 'whsec'), true);
  assert.equal(payments.verifyWebhookSignature(body, payments.hmacHex('other', body), 'whsec'), false);
  assert.equal(payments.verifyWebhookSignature(body, sig, null), false);
});
test('demo adapter: local order and refund, no network', async () => {
  const cfg = payments.configFromEnv({ TRIPZOVA_PAYMENT_MODE: 'demo' });
  const order = await payments.createOrder(cfg, { amountPaise: 40000, receipt: 'tz_T11_advance' });
  assert.match(order.id, /^demo_order_/); assert.equal(order.demo, true);
  const r = await payments.refund(cfg, { paymentId: 'demo_pay_x', amountPaise: 40000 });
  assert.match(r.id, /^demo_rfnd_/);
});

test('tranche11 DB flow: demo advance, idempotency, failure, balance, refund', { timeout: 180000 }, async t => {
  const replica = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: '127.0.0.1' } });
  let server;
  t.after(async () => { server?.close(); await mongoose.disconnect(); await replica.stop(); });
  const uri = replica.getUri('tripzova_fixture');
  const policy = { version: 'owner-test11', matrixVersion: 'fixture', validUntil: iso(864000000),
    confirmation: 'request', cashEnabled: true, quoteSec: 600, holdSec: 300, responseSec: 30,
    contactSec: 600, dutySec: 28800, restSec: 1800, turnaroundSec: 60, commissionBps: 500, pinAttempts: 3,
    cancellation: [{ minSec: 0, feePaise: 0 }], rates: {}, routes: {} };
  Object.assign(process.env, { NODE_ENV: 'test', CLIENT_URL: 'http://localhost:5173', MONGO_URI: uri,
    JWT_SECRET: secret(), TRIPZOVA_INVENTORY: 'v2', TRIPZOVA_POLICY_JSON: JSON.stringify(policy),
    TRIPZOVA_PAYMENT_MODE: 'demo' });
  delete process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_SECRET;
  const app = require('../app')();
  await mongoose.connect(uri);
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));
  server = app.listen(0, '127.0.0.1'); await require('node:events').once(server, 'listening');
  const customer = await User.create({ email: 'pay@example.invalid', password: 'unused',
    firstName: 'Pay', lastName: 'Test', role: 'customer', phoneVerified: true, phone: '919500000011' });
  const access = secret();
  await M.Session.create({ access: digest(access), refresh: secret(), user: customer._id,
    authVersion: customer.authVersion, accessUntil: iso(3600000), expiresAt: iso(3600000) });
  const cookie = 'tz_access=' + access;
  const booking = await Booking.create({ bookingNumber: 'T11-1', customer: customer._id, partner: oid(),
    branch: oid(), vehicle: oid(), serviceType: 'ride', serviceName: 'fixture', travelDate: new Date(),
    pickupAt: new Date(), activeQuote: oid(), duePaise: 200000, collectedPaise: 0, state: 'confirmed' });
  async function call(path, body, status = 200, headers = {}) {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/api/v2/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { origin: process.env.CLIENT_URL, cookie, 'x-forwarded-for': '127.0.11.2',
        ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined });
    const data = await r.json();
    assert.equal(r.status, status, path + ' ' + (data.code || ''));
    return data;
  }
  const cfg = await call('payments/config');
  assert.equal(cfg.mode, 'demo'); assert.match(cfg.label, /no real money/);
  const order = await call('payments/bookings/' + booking._id + '/order', { kind: 'advance' }, 201,
    { 'idempotency-key': 't11-advance-1' });
  assert.match(order.attempt.orderId, /^demo_order_/);
  assert.equal(order.attempt.amountPaise, 40000);
  const replay = await call('payments/bookings/' + booking._id + '/order', { kind: 'advance' }, 200,
    { 'idempotency-key': 't11-advance-1' });
  assert.equal(replay.attempt.orderId, order.attempt.orderId);
  await call('payments/bookings/' + booking._id + '/order', { kind: 'balance' }, 409,
    { 'idempotency-key': 't11-advance-1' });
  await call('payments/bookings/' + booking._id + '/order', { kind: 'balance' }, 409,
    { 'idempotency-key': 't11-balance-early' });
  await call('payments/bookings/'+booking._id+'/order',{kind:'advance'},409,{'idempotency-key':'second-in-flight'})
  const failed = order;
  const failedResult=await call('payments/demo/complete',{orderId:failed.attempt.orderId,outcome:'failure'})
  assert.equal(failedResult.attempt.status,'failed')
  const retry = await call('payments/bookings/' + booking._id + '/order', { kind: 'advance' }, 201,
    { 'idempotency-key': 't11-advance-2' });
  const [paid,duplicate]=await Promise.all([1,2].map(()=>call('payments/demo/complete',{orderId:retry.attempt.orderId,outcome:'success'})))
  assert.equal(paid.attempt.status,'paid')
  assert.equal(duplicate.attempt.paymentId,paid.attempt.paymentId)
  let b = await Booking.findById(booking._id);
  assert.equal(b.onlinePaidPaise, 40000); assert.equal(b.advancePaidPaise, 40000);
  assert.equal(b.paymentStatus, 'partially_paid');
  const again = await call('payments/bookings/' + booking._id + '/order', { kind: 'advance' }, 200,
    { 'idempotency-key': 't11-advance-3' });
  assert.equal(again.alreadyPaid, true);
  await Booking.updateOne({ _id: booking._id }, { state: 'completed' });
  const bal = await call('payments/bookings/' + booking._id + '/order', { kind: 'balance' }, 201,
    { 'idempotency-key': 't11-balance-1' });
  assert.equal(bal.attempt.amountPaise, 160000);
  await call('payments/demo/complete', { orderId: bal.attempt.orderId, outcome: 'success' });
  b = await Booking.findById(booking._id);
  assert.equal(b.onlinePaidPaise, 200000); assert.equal(b.paymentStatus, 'paid');
  const headers={'idempotency-key':'fixture-refund'}
  await call('payments/bookings/'+booking._id+'/refund',{},409,headers)
  await Booking.updateOne({_id:booking._id},{state:'cancelled',duePaise:0})
  const admin=await User.create({email:'approval@example.invalid',password:'unused',firstName:'Finance',lastName:'Test',role:'admin',phoneVerified:true,phone:'919500000012'})
  const token=secret()
  await M.Session.create({access:digest(token),refresh:secret(),user:admin._id,authVersion:admin.authVersion,accessUntil:iso(3600000),expiresAt:iso(3600000),staffUntil:iso(60000)})
  await M.StaffAccess.create({user:admin._id,scopes:['finance']})
  const approve='payments/attempts/'+bal.attempt.id+'/approve-refund'
  await call(approve,{amountPaise:160000,reason:'fixture'},403)
  await call(approve,{amountPaise:160000,reason:'fixture'},200,{cookie:'tz_access='+token})
  const refund = await call('payments/bookings/' + booking._id + '/refund', {},200,headers);
  assert.match(refund.attempt.refundId, /^demo_rfnd_/);
  const refundReplay = await call('payments/bookings/' + booking._id + '/refund', {},200,headers);
  assert.equal(refundReplay.attempt.refundId, refund.attempt.refundId);
  await t.test('signed capture rejects amount, currency and status mismatch and credits once',async()=>{
    Object.assign(process.env,{TRIPZOVA_PAYMENT_MODE:'test',RAZORPAY_KEY_ID:'rzp_test_fixture',RAZORPAY_KEY_SECRET:secret(),RAZORPAY_WEBHOOK_SECRET:secret()})
    const b=await Booking.create({bookingNumber:'T11-2',customer:customer._id,partner:oid(),branch:oid(),vehicle:oid(),serviceType:'ride',serviceName:'fixture',travelDate:new Date(),pickupAt:new Date(),activeQuote:oid(),duePaise:10000,state:'confirmed'})
    await M.PaymentAttempt.create({booking:b._id,customer:customer._id,kind:'advance',mode:'test',orderId:'order_fixture',amountPaise:2000,idempotencyKey:'capture-test'})
    const deliver=(changes,status=200)=>{
      const entity={order_id:'order_fixture',id:'pay_fixture',amount:2000,currency:'INR',captured:true,status:'captured',...changes}
      const body={event:'payment.captured',payload:{payment:{entity}}}
      return call('payments/webhook',body,status,{'x-razorpay-signature':payments.hmacHex(process.env.RAZORPAY_WEBHOOK_SECRET,JSON.stringify(body))})
    }
    for(const bad of [{amount:10},{currency:'USD'},{status:'authorized'},{captured:false}])await deliver(bad,422)
    assert.equal((await Booking.findById(b._id)).onlinePaidPaise,0)
    await Promise.all([deliver({}),deliver({})])
    assert.equal((await Booking.findById(b._id)).onlinePaidPaise,2000)
  })
  await t.test('capture after cancellation is recorded once with a refund obligation',async()=>{
    const b=await Booking.create({bookingNumber:'T11-3',customer:customer._id,partner:oid(),branch:oid(),vehicle:oid(),serviceType:'ride',serviceName:'fixture',travelDate:new Date(),pickupAt:new Date(),activeQuote:oid(),duePaise:500,state:'cancelled'})
    await M.PaymentAttempt.create({booking:b._id,customer:customer._id,kind:'advance',mode:'test',orderId:'order_late',amountPaise:2000,idempotencyKey:'late-capture'})
    const body={event:'payment.captured',payload:{payment:{entity:{order_id:'order_late',id:'pay_late',amount:2000,currency:'INR',captured:true,status:'captured'}}}}
    const headers={'x-razorpay-signature':payments.hmacHex(process.env.RAZORPAY_WEBHOOK_SECRET,JSON.stringify(body))}
    await call('payments/webhook',body,200,headers);await call('payments/webhook',body,200,headers)
    assert.equal((await Booking.findById(b._id)).onlinePaidPaise,2000)
    const due=await M.Posting.find({booking:b._id,kind:'refund_due'})
    assert.deepEqual(due.map(p=>p.amountPaise),[1500])
  })
  assert.ok(await M.AuditLog.countDocuments({ action: /^payment\.demo\./ }) >= 4);
});
