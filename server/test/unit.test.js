const { test } = require('node:test');
const assert = require('node:assert/strict');
const { config, secret } = require('../v2/core');
const { authorize } = require('../v2/session');
const payments = require('../v2/payments');

test('HTTPS required for production, flags cannot turn on payments',()=>{
  const env={NODE_ENV:'production',CLIENT_URL:'https://app.example.invalid',
    MONGO_URI:'mongodb://example.invalid/not_used',JWT_SECRET:secret(),ONLINE_PAYMENTS:'true'};
  assert.equal(config(env).secure,true);
  assert.equal(config(env).onlinePayments,false);
  assert.throws(()=>config({...env,CLIENT_URL:'http://app.example.invalid'}));
  assert.throws(()=>config({...env,GOOGLE_CALLBACK_URL:'https://api.example.invalid/auth?token=x'}));
  // Tranche 11: production defaults to disabled; live is hard-refused.
  assert.equal(payments.configFromEnv(env).mode,'disabled');
  assert.throws(()=>payments.requireMode(payments.configFromEnv(env)),/ONLINE_PAYMENTS_DISABLED/);
  assert.throws(()=>payments.configFromEnv({...env,TRIPZOVA_PAYMENT_MODE:'live'}),/LIVE_PAYMENTS_REFUSED/);
});

test('resource ownership never overrides role, suspension or partner approval',()=>{
  const user={role:'partner',_id:'owner',accountStatus:'active',partnerStatus:'approved'};
  authorize(user,['partner'],'owner');
  for (const patch of [{accountStatus:'blocked'},{partnerStatus:'pending'},{role:'customer'}])
    assert.throws(()=>authorize({...user,...patch},['partner'],'owner'),/FORBIDDEN/);
  assert.throws(()=>authorize(user,['partner'],'other'),/FORBIDDEN/);
});

test('offline migration planner reports without mutation or identity output',()=>{
  const source={users:[{googleId:'private-subject'},{googleId:'private-subject'}],
    bookings:[{bookingStatus:'confirmed'}],vehicles:[{vehicleNumber:'ABC'},{vehicleNumber:'A-BC'}]};
  const copy=structuredClone(source);
  const plan=require('../scripts/migrateDatabase')(source);
  assert.deepEqual(source,copy);
  assert.equal(plan.dryRun,true);
  assert.equal(plan.duplicateSubjects,1);
  assert.equal(plan.registrationConflicts,1);
  assert.equal(plan.activeForManualScheduleReview,1);
  assert.ok(!JSON.stringify(plan).includes('private-subject'));
});
