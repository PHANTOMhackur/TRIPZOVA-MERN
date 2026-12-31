const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const mongoose=require('mongoose');
const {MongoMemoryReplSet}=require('mongodb-memory-server-core');
const M=require('../v2/models');
const owner=require('../v2/ownerPolicy');
const {price}=require('../v2/pricing');
const {digest,secret}=require('../v2/core');
const User=require('../models/User');
const Vehicle=require('../models/Vehicle');
const oid=()=>new mongoose.Types.ObjectId();
const iso=delta=>new Date(Date.now()+delta).toISOString();
const car=oid(),branch=oid();
// Owner-policy booking policy fixture: 5% commission, 8h duty cap, approved
// rate, GST rate configured in the fixture only (CA sign-off still required
// before any real use; the default owner policy leaves the rate null).
const rates={approved:true,depot:'A',fixed:{'one_way:A>B':200000},minimumKm:5,perKm:1000,allowance:0,
  tolls:10000,parking:5000,additional:0,waitMinute:100,
  rental:{base:20000,minutes:60,meters:1000,extraKm:100,extraMinute:100}};
const policy={version:'owner-test1',matrixVersion:'fixture',validUntil:iso(864000000),confirmation:'request',
  cashEnabled:true,quoteSec:600,holdSec:300,responseSec:30,contactSec:600,dutySec:28800,restSec:1800,
  turnaroundSec:60,commissionBps:500,pinAttempts:3,
  cancellation:[{minSec:0,feePaise:500},{minSec:3600,feePaise:0}],
  ownerPolicy:{fare:{gst:{rateBps:500}}},
  rates:{[car]:rates},routes:{'A>B':{seconds:2,meters:2000},'B>A':{seconds:10,meters:4000}}};
const trip={from:'A',to:'B',riders:2,bags:1,kind:'category',key:'sedan',timing:'scheduled',trip:'one_way'};

test('tranche3 owner policy defaults, caps and validation bounds',()=>{
  const p=owner.normalizeOwnerPolicy({});
  assert.equal(p.version,owner.OWNER_POLICY_VERSION);
  assert.equal(p.stage,'configurable_not_live');
  assert.equal(p.commission.standardBps,500);
  assert.equal(p.commission.maxBps,750);
  assert.equal(p.fare.surgeEnabled,false);
  assert.equal(p.fare.minimumKmDefault,0);
  assert.equal(p.fare.nightChargePaise,0);
  assert.equal(p.fare.gst.rateBps,null);
  assert.equal(p.onlinePayments.enabled,false);
  assert.deepEqual([p.scope.rides,p.scope.tours,p.scope.coupons,p.scope.rewards],[true,false,false,false]);
  assert.equal(owner.normalizeOwnerPolicy(undefined),undefined);
  // Config cannot silently exceed owner caps or switch on gated features.
  for(const bad of [
    {commission:{standardBps:800}},{commission:{maxBps:900}},
    {commission:{agreementBps:750}}, // above standard without approved agreement
    {fare:{surgeEnabled:true}},{fare:{nightChargePaise:100}},{fare:{minimumKmDefault:5}},
    {cancellation:{capPaise:20000}},{cancellation:{freeBeforeSec:3600}},
    {onlinePayments:{enabled:true}},{scope:{tours:true}},{scope:{coupons:true}},{scope:{rewards:true}},
    {safety:{monitored:true}},{evidence:{autoDelete:true}},{evidence:{manualBypass:true}},
    {duty:{maxDutySec:43200}},{launch:{mode:'public'}},{unknownKey:1}
  ])assert.throws(()=>owner.normalizeOwnerPolicy(bad),/INVALID_OWNER_POLICY/,JSON.stringify(bad));
  const agreed=owner.normalizeOwnerPolicy({commission:{agreementBps:750,agreementApproved:true,agreementRef:'AGR-1'}});
  assert.equal(owner.commissionRateBps(agreed),750);
  assert.equal(owner.commissionRateBps({}),500);
});

test('tranche3 commission base, agreement rate and proportional reversal',()=>{
  // Owner example: Rs2,000 eligible fare -> Rs100 / Rs1,900 at 5%.
  assert.deepEqual(owner.commissionFor({},{payablePaise:200000}),
    {bps:500,eligibleFarePaise:200000,commissionPaise:10000,partnerPaise:190000});
  assert.equal(owner.commissionFor(
    {commission:{agreementBps:750,agreementApproved:true,agreementRef:'AGR-1'}},
    {payablePaise:200000}).commissionPaise,15000);
  // GST and pass-through tolls/parking are excluded; platform subsidy counts.
  assert.equal(owner.eligibleFarePaise({payablePaise:215000,passThroughPaise:15000,gstPaise:10238}),189762);
  assert.equal(owner.eligibleFarePaise({payablePaise:180000,platformSubsidyPaise:20000}),200000);
  assert.throws(()=>owner.eligibleFarePaise({payablePaise:100,passThroughPaise:200}),/INVALID_COMMISSION_BASE/);
  assert.equal(owner.commissionReversal({commissionPaise:10000,eligibleFarePaise:200000,refundedEligiblePaise:50000}),2500);
  assert.equal(owner.commissionReversal({commissionPaise:10000,eligibleFarePaise:200000,refundedEligiblePaise:999999}),10000);
  assert.equal(owner.commissionReversal({commissionPaise:10000,eligibleFarePaise:0,refundedEligiblePaise:50000}),0);
});

test('tranche3 fare breakdown, GST fields and extra tariff blocking',()=>{
  const unconfigured=owner.fareBreakdown({},{totalPaise:215000,
    lines:[{label:'fixed',amountPaise:200000},{label:'tolls',amountPaise:10000},{label:'parking',amountPaise:5000}]});
  assert.equal(unconfigured.passThroughPaise,15000);
  assert.equal(unconfigured.nightPaise,0);
  assert.equal(unconfigured.surgePaise,0);
  assert.equal(unconfigured.gst.status,'ca_approval_required');
  assert.equal(unconfigured.gst.totalGstPaise,null);
  const configured=owner.fareBreakdown({fare:{gst:{rateBps:500}}},{totalPaise:215000,lines:[]});
  assert.equal(configured.gst.taxablePaise,204762);
  assert.equal(configured.gst.totalGstPaise,10238);
  assert.equal(configured.gst.cgstPaise+configured.gst.sgstPaise,10238);
  assert.equal(owner.extraCharge({kind:'km',quantity:1500,tariffPaise:100}),150);
  assert.equal(owner.extraCharge({kind:'hour',quantity:2,tariffPaise:5000}),10000);
  assert.equal(owner.extraCharge({kind:'km',quantity:0,tariffPaise:0}),0);
  assert.throws(()=>owner.extraCharge({kind:'km',quantity:1000,tariffPaise:0}),/TARIFF_ABSENT/);
  assert.throws(()=>owner.extraCharge({kind:'minute',quantity:30,tariffPaise:undefined}),/TARIFF_ABSENT/);
});

test('tranche3 cancellation and no-show rules',()=>{
  assert.equal(owner.cancellationFee({},{farePaise:200000,secondsBeforePickup:21600}).feePaise,0);
  const inside=owner.cancellationFee({},{farePaise:200000,secondsBeforePickup:21599});
  assert.equal(inside.feePaise,10000); // 10% capped at Rs100
  assert.equal(inside.reviewRequired,true);
  assert.equal(owner.cancellationFee({},{farePaise:50000,secondsBeforePickup:60}).feePaise,5000);
  assert.equal(owner.cancellationFee({},{farePaise:200000,secondsBeforePickup:60,confirmed:false}).feePaise,0);
  for(const exemption of ['valid_reason','safety','operator_failure','accepted_flight_delay'])
    assert.equal(owner.cancellationFee({},{farePaise:200000,secondsBeforePickup:60,exemption}).feePaise,0);
  const arrivedAt='2026-12-30T10:00:00+05:30';
  const ready={farePaise:200000,documentedArrival:true,arrivedAt,contactAttempted:true,reviewed:true};
  assert.equal(owner.noShowFee({},{...ready,now:'2026-12-30T10:14:00+05:30'}).chargeable,false);
  const charged=owner.noShowFee({},{...ready,now:'2026-12-30T10:15:00+05:30'});
  assert.equal(charged.feePaise,10000);
  assert.equal(charged.automaticDebit,false);
  assert.deepEqual(owner.noShowFee({},{farePaise:200000,now:arrivedAt}).missing,
    ['documented_arrival','grace_period','contact_attempt','review']);
  assert.equal(owner.noShowFee({},{...ready,now:'2026-12-30T11:00:00+05:30',validReason:true}).feePaise,0);
});

test('tranche3 cash states, IST weekly settlement, advance and refund targets',()=>{
  assert.equal(owner.cashState({}),'unreported');
  assert.equal(owner.cashState({reportedCash:1000,duePaise:1000}),'reported_unacknowledged');
  assert.equal(owner.cashState({reportedCash:1000,collectedPaise:1000,duePaise:1000}),'acknowledged');
  assert.equal(owner.cashState({reportedCash:1000,collectedPaise:500,duePaise:1000}),'disputed');
  // Wednesday 30 Dec 2026 IST belongs to Mon 28 Dec - Sun 3 Jan IST week.
  const w=owner.settlementWindow('2026-12-30T10:00:00+05:30');
  assert.equal(w.weekStart.toISOString(),'2026-12-27T18:30:00.000Z'); // Mon 00:00 IST
  assert.equal(w.statementAt.toISOString(),'2027-01-03T18:30:00.000Z'); // next Mon IST
  assert.equal(w.dueBy.toISOString(),'2027-01-06T18:30:00.000Z'); // end of Wed IST
  assert.equal(w.graceUntil.toISOString(),'2027-01-08T18:30:00.000Z'); // +48h
  const base={completedAt:'2026-12-30T10:00:00+05:30',amountDuePaise:10000};
  assert.equal(owner.evaluateSettlement({},{...base,at:'2027-01-04T10:00:00+05:30'}).status,'due');
  assert.equal(owner.evaluateSettlement({},{...base,at:'2027-01-07T10:00:00+05:30'}).status,'grace');
  const restricted=owner.evaluateSettlement({},{...base,at:'2027-01-09T10:00:00+05:30'});
  assert.equal(restricted.status,'restricted');
  assert.equal(restricted.restrictNewBookings,true);
  assert.equal(restricted.honourExistingTrips,true);
  assert.equal(owner.evaluateSettlement({},{...base,at:'2027-01-09T10:00:00+05:30',paidPaise:10000}).status,'settled');
  assert.equal(owner.evaluateSettlement({},{...base,at:'2027-01-09T10:00:00+05:30',disputeApproved:true}).status,'dispute_approved');
  assert.deepEqual(owner.advanceSplit({},215001),
    {enabled:false,collectable:false,advanceBps:2000,advancePaise:43000,balanceBps:8000,balancePaise:172001});
  // Friday approval -> initiate by Tuesday (2 working days), credit estimate
  // 5-10 working days after initiation, never promised.
  const refund=owner.refundTargets({},{approvedAt:'2027-01-01T10:00:00+05:30'}); // Friday IST
  assert.equal(refund.initiateBy.toISOString(),'2027-01-05T04:30:00.000Z'); // Tue 10:00 IST
  assert.equal(refund.bankCreditEstimate[0].toISOString(),'2027-01-12T04:30:00.000Z');
  assert.equal(refund.bankCreditEstimate[1].toISOString(),'2027-01-19T04:30:00.000Z');
  assert.equal(refund.bankCreditPromised,false);
  const payments=require('../v2/payments');
  // Tranche 11: demo/test only; live hard-refused, disabled fails closed.
  assert.equal(payments.policy.advanceBps,2000);
  assert.throws(()=>payments.configFromEnv({RAZORPAY_KEY_ID:'rzp_live_x'}),/LIVE_PAYMENTS_REFUSED/);
  assert.throws(()=>payments.requireMode(payments.configFromEnv({TRIPZOVA_PAYMENT_MODE:'disabled'})),/ONLINE_PAYMENTS_DISABLED/);
});

test('tranche3 driver duty caps, rest, declared work and off period',()=>{
  const day='2026-12-30T';
  const ok=owner.evaluateDuty({},{candidate:{start:day+'08:00:00+05:30',end:day+'11:00:00+05:30'}});
  assert.equal(ok.ok,true);
  const continuous=owner.evaluateDuty({},{candidate:{start:day+'08:00:00+05:30',end:day+'13:00:00+05:30'}});
  assert.deepEqual(continuous.violations,['REST_REQUIRED']);
  const withRest=owner.evaluateDuty({},{candidate:{start:day+'08:00:00+05:30',end:day+'13:30:00+05:30',
    restBreaks:[{start:day+'11:00:00+05:30',end:day+'11:30:00+05:30'}]}});
  assert.equal(withRest.ok,true);
  // Declared other-platform work counts toward the rolling caps.
  const declared=owner.evaluateDuty({},{declaredWork:[{start:day+'00:00:00+05:30',end:day+'05:00:00+05:30'}],
    candidate:{start:day+'06:00:00+05:30',end:day+'10:00:00+05:30'}});
  assert.ok(declared.violations.includes('DUTY_CAP_EXCEEDED'));
  assert.ok(declared.violations.includes('DRIVING_CAP_EXCEEDED'));
  const off=owner.evaluateDuty({},{checkOffBetween:true,
    periods:[{kind:'duty_period',start:day+'00:00:00+05:30',end:day+'04:00:00+05:30'}],
    candidate:{start:day+'12:00:00+05:30',end:day+'14:00:00+05:30'}});
  assert.ok(off.violations.includes('OFF_PERIOD_REQUIRED'));
});

test('tranche3 safety, evidence scanner/retention, launch and rollback',async()=>{
  const safety=owner.safetyStatus({});
  assert.equal(safety.monitored,false);
  assert.equal(safety.emergencyDispatch,false);
  assert.equal(safety.emergencyNumber,'112');
  assert.match(safety.notice,/unmonitored/);
  assert.equal(await owner.scanEvidenceWith(async()=>'clean',Buffer.from('x')),'clean');
  assert.equal(await owner.scanEvidenceWith({scan:async()=>'infected'},Buffer.from('x')),'quarantine');
  assert.equal(await owner.scanEvidenceWith(async()=>'unknown',Buffer.from('x')),'quarantine');
  await assert.rejects(owner.scanEvidenceWith(null,Buffer.from('x')),/UPLOAD_DISABLED/);
  await assert.rejects(owner.scanEvidenceWith(async()=>{throw Error('down')},Buffer.from('x')),/SCANNER_UNAVAILABLE/);
  const until=owner.retentionUntil({},{expiresAt:'2027-01-15T00:00:00Z',offboardedAt:'2027-03-15T00:00:00Z'});
  assert.equal(until.toISOString(),'2028-03-15T00:00:00.000Z');
  assert.equal(owner.deletionEligible({},{now:'2028-03-16T00:00:00Z',offboardedAt:'2027-03-15T00:00:00Z'}).eligible,false);
  assert.equal(owner.deletionEligible({},{now:'2028-03-16T00:00:00Z',offboardedAt:'2027-03-15T00:00:00Z',
    legalApproval:true}).eligible,true);
  assert.equal(owner.deletionEligible({},{now:'2028-03-16T00:00:00Z',offboardedAt:'2027-03-15T00:00:00Z',
    legalApproval:true,legalHold:true}).eligible,false);
  assert.deepEqual(owner.launchGate({},{city:'Surat',partnerInvited:true,partnerApproved:true}).allowed,true);
  assert.deepEqual(owner.launchGate({},{city:'Ahmedabad',partnerInvited:true,partnerApproved:true}).reasons,
    ['outside_approved_service_area']);
  assert.ok(owner.launchGate({},{city:'Surat'}).reasons.includes('invite_only'));
  assert.equal(owner.classifyLaunchFailure('no_supply'),'excluded');
  assert.equal(owner.classifyLaunchFailure('user_cancellation'),'excluded');
  assert.equal(owner.rollbackAssessment({},{attempts:49,unexpectedFailures:49}).rollbackReview,false);
  assert.equal(owner.rollbackAssessment({},{attempts:100,unexpectedFailures:2}).rollbackReview,false); // not above 2%
  assert.equal(owner.rollbackAssessment({},{attempts:100,unexpectedFailures:3}).rollbackReview,true);
  const freeze=owner.rollbackAssessment({},{attempts:1,unexpectedFailures:0,severeEvents:['duplicate_booking']});
  assert.equal(freeze.freeze,true);
  assert.equal(freeze.automaticDestructiveRollback,false);
  assert.equal(owner.featureEnabled({},'tours'),false);
  assert.equal(owner.featureEnabled({},'rides'),true);
});

test('tranche3 pricing integration and quote snapshot immutability',()=>{
  const v={_id:car,categoryKey:'sedan',seatCapacity:4,luggageCapacity:2};
  const mutable=structuredClone(policy);
  const q=price(mutable,v,{...trip,pickupAt:iso(7200000)});
  assert.equal(q.totalPaise,215000);
  assert.equal(q.terms.ownerPolicy.version,owner.OWNER_POLICY_VERSION);
  assert.equal(q.terms.fare.passThroughPaise,15000);
  assert.equal(q.terms.fare.gst.totalGstPaise,10238);
  assert.equal(q.terms.fare.nightPaise,0);
  assert.ok(q.breakdown.some(l=>l.label==='night'&&l.amountPaise===0));
  assert.equal(q.terms.cancellationRule.freeBeforeSec,21600);
  // Mutating the source policy after pricing cannot rewrite the quote terms.
  mutable.ownerPolicy.fare.gst.rateBps=2800;
  mutable.cancellation[0].feePaise=999999;
  mutable.commissionBps=750;
  assert.equal(q.terms.ownerPolicy.fare.gst.rateBps,500);
  assert.equal(q.terms.cancellation[0].feePaise,500);
  assert.equal(q.terms.commissionBps,500);
  // Unapproved partner fare, surge/night rate rows and absent rental tariff block.
  const withRate=rate=>({...structuredClone(policy),rates:{[car]:{...rates,...rate}}});
  assert.throws(()=>price(withRate({approved:false}),v,{...trip,pickupAt:iso(7200000)}),/RATE_NOT_APPROVED/);
  assert.throws(()=>price(withRate({surgeBps:100}),v,{...trip,pickupAt:iso(7200000)}),/SURGE_DISABLED/);
  assert.throws(()=>price(withRate({nightPaise:100}),v,{...trip,pickupAt:iso(7200000)}),/NIGHT_CHARGE_DISABLED/);
  assert.throws(()=>price(withRate({rental:{...rates.rental,extraKm:0}}),v,
    {...trip,trip:'rental',minutes:60,pickupAt:iso(7200000)}),/TARIFF_ABSENT/);
  // No universal minimum km: unapproved minimumKm is ignored (2000m at
  // Rs10/km = 2000 paise distance), approved minimum applies.
  const noFixed=withRate({fixed:undefined});
  assert.equal(price(noFixed,v,{...trip,pickupAt:iso(7200000)})
    .breakdown.find(l=>l.label==='distance').amountPaise,2000);
  const approvedMin=withRate({fixed:undefined,minimumKmApproved:true});
  assert.equal(price(approvedMin,v,{...trip,pickupAt:iso(7200000)})
    .breakdown.find(l=>l.label==='distance').amountPaise,5000);
  // Immediate rides stay off until dispatch/capacity are verified.
  assert.throws(()=>price(structuredClone(policy),v,{...trip,timing:'immediate'}),/SERVICE_DISABLED/);
  // Legacy policy without ownerPolicy is unchanged (no owner terms snapshot).
  const legacy=price({...structuredClone(policy),ownerPolicy:undefined,commissionBps:1000,dutySec:43200,
    rates:{[car]:{...rates,approved:undefined}}},v,{...trip,pickupAt:iso(7200000)});
  assert.equal(legacy.terms.ownerPolicy,undefined);
  assert.equal(legacy.totalPaise,215000);
});

test('tranche3 policy revision validation stores normalized owner policy',()=>{
  const {validate}=require('../v2/policies');
  const draft=structuredClone(policy);
  draft.rates={[String(car)]:rates};
  const saved=validate(draft);
  assert.equal(saved.ownerPolicy.version,owner.OWNER_POLICY_VERSION);
  assert.equal(saved.ownerPolicy.commission.standardBps,500);
  assert.equal(saved.ownerPolicy.fare.gst.rateBps,500);
  const unapproved=structuredClone(policy);
  unapproved.rates={[String(car)]:{...rates,approved:false}};
  assert.throws(()=>validate(unapproved),/RATE_NOT_APPROVED/);
  const overCap=structuredClone(policy);
  overCap.rates={[String(car)]:rates};
  overCap.ownerPolicy={commission:{standardBps:900}};
  assert.throws(()=>validate(overCap),/INVALID_OWNER_POLICY/);
});

test('tranche3 DB flow: cancellation cap, cash ack split, eligible commission',{timeout:120000},async t=>{
  const replica=await MongoMemoryReplSet.create({replSet:{count:1,ip:'127.0.0.1'}});
  let server;
  t.after(async()=>{server?.close();await mongoose.disconnect();await replica.stop();});
  for(const k of Object.keys(process.env))if(/^(GOOGLE_|MSG91_|SMTP_|CLOUDINARY_)/.test(k))delete process.env[k];
  const uri=replica.getUri('tripzova_fixture');
  assert.match(uri,/^mongodb:\/\/127\.0\.0\.1:\d+\/tripzova_fixture\?replicaSet=\w+$/);
  Object.assign(process.env,{NODE_ENV:'test',CLIENT_URL:'http://localhost:5173',MONGO_URI:uri,JWT_SECRET:secret(),
    TRIPZOVA_INVENTORY:'v2',TRIPZOVA_POLICY_JSON:JSON.stringify(policy),
    TRIPZOVA_DOCUMENT_POLICY_JSON:JSON.stringify({required:{commercial:['fixture-doc'],vehicle:['fixture-doc'],driver:['fixture-doc']}})});
  const app=require('../app')();
  await mongoose.connect(uri);
  await Promise.all(Object.values(mongoose.models).map(m=>m.init()));
  server=app.listen(0,'127.0.0.1');await require('node:events').once(server,'listening');
  const accounts={};
  for(const [alias,role] of Object.entries({owner:'partner',a:'customer',pilot:'driver'})){
    accounts[alias]=await User.create({email:alias+'@example.invalid',password:'unused',firstName:'Test',
      lastName:alias,role,phoneVerified:true,phone:'91'+String(Object.keys(accounts).length+9300000000),
      partnerStatus:role==='partner'?'approved':'not_applicable'});
    const access=secret();
    await M.Session.create({access:digest(access),refresh:secret(),user:accounts[alias]._id,
      authVersion:accounts[alias].authVersion,accessUntil:iso(3600000),expiresAt:iso(3600000)});
    accounts[alias].cookie='tz_access='+access;
  }
  await M.Branch.create({_id:branch,profile:oid(),branchCode:'surat-test',timezone:'Asia/Kolkata',status:'active'});
  await M.Membership.create({branch,user:accounts.owner._id,roles:['owner'],status:'active'});
  await M.Membership.create({branch,user:accounts.pilot._id,roles:['driver'],status:'active'});
  async function cleared(applicant,kind,vehicle){
    const expiresAt=iso(1000000000);
    const review=await M.OperationsReview.create({applicant,kind,vehicle,status:'approved',
      details:{fixture:true},documentsUntil:expiresAt});
    await M.Evidence.create({owner:applicant,review:review._id,status:'clean',decision:'approved',
      expiresAt,docType:'fixture-doc'});
  }
  await cleared(accounts.owner._id,'commercial');
  // Tranche 4: Surat invite-only gate is enforced on owner-policy quotes.
  await M.LaunchInvite.create({partner:accounts.owner._id,branch,city:'Surat',serviceAreas:['Surat'],
    status:'approved',invitedBy:oid(),approvedBy:oid(),reason:'fixture'});
  await Vehicle.create({_id:car,branch,partner:accounts.owner._id,vehicleName:'Test',vehicleNumber:String(car),
    canonicalRegistration:String(car),vehicleType:'sedan',fuelType:'petrol',seatCapacity:4,luggageCapacity:2,
    categoryKey:'sedan',documentsUntil:iso(864000000),vehicleStatus:'active',adminApproval:'approved'});
  await cleared(accounts.owner._id,'vehicle',car);
  await M.ScheduleHead.create({resourceType:'vehicle',resourceId:car});
  const driver=await M.DriverProfile.create({user:accounts.pilot._id,status:'approved',
    documentsUntil:iso(864000000),verifiedPersonRef:'fixture'});
  await cleared(accounts.pilot._id,'driver');
  await M.ScheduleHead.create({resourceType:'driver',resourceId:driver._id});
  async function call(who,path,body,status=200){
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{method:body?'POST':'GET',
      headers:{'x-forwarded-for':'127.0.2.'+(Object.keys(accounts).indexOf(who)+2),origin:process.env.CLIENT_URL,
        cookie:accounts[who].cookie,'content-type':'application/json','idempotency-key':randomUUID()},
      body:body?JSON.stringify(body):undefined});
    const data=await r.json();
    assert.equal(r.status,status,path+' '+(data.code||''));
    return data;
  }
  const api=(who,path,...args)=>call(who,'v2/'+path,...args);
  const cmd=(who,b,name,fields={},status)=>api(who,'bookings/'+b.id+'/'+name,{expectedVersion:b.version,...fields},status);

  const caps=await api('a','capabilities');
  assert.equal(caps.payments,true); // Tranche 11 demo mode default outside production
  assert.equal(caps.paymentMode,'demo');
  assert.equal(caps.ownerPolicyVersion,owner.OWNER_POLICY_VERSION);
  assert.deepEqual(caps.scope,{rides:true,tours:false,coupons:false,rewards:false});
  assert.equal(caps.safety.monitored,false);
  assert.equal(caps.safety.emergencyNumber,'112');
  // Coupons stay off under owner policy.
  await api('a','quotes',{...trip,vehicleId:car,pickupAt:iso(7200000),coupon:'FIXTURE10'},503);

  // Cancellation inside 6h: 10% of Rs2,150 capped at Rs100, review required.
  let booking=await api('a','bookings',{holdId:(await api('a','holds',
    {quoteId:(await api('a','quotes',{...trip,vehicleId:car,pickupAt:iso(7200000)})).id})).id});
  booking=await cmd('owner',booking,'accept');
  const preview=await api('a','bookings/'+booking.id+'/cancellation-preview');
  assert.equal(preview.feePaise,10000);
  assert.equal(preview.reviewRequired,true);
  assert.equal(preview.free,false);
  booking=await cmd('a',booking,'cancel',{reason:'plans changed',feePaise:10000});
  assert.equal(booking.feePaise,10000);
  assert.equal(await M.Posting.countDocuments({booking:booking.id,kind:'commission'}),0);

  // Full ride: cash report is not acknowledgement; commission on eligible fare.
  await api('pilot','shifts',{branchId:branch,start:iso(-60000),end:iso(7*3600000)});
  await api('pilot','shifts',{branchId:branch,start:iso(8*3600000),end:iso(9*3600000)},409); // <12h off
  const pickupAt=Date.now()+4000;
  const quote=await api('a','quotes',{...trip,vehicleId:car,pickupAt:new Date(pickupAt).toISOString()});
  assert.equal(quote.totalPaise,215000);
  assert.equal(quote.fare.passThroughPaise,15000);
  assert.equal(quote.ownerPolicyVersion,owner.OWNER_POLICY_VERSION);
  let ride=await api('a','bookings',{holdId:(await api('a','holds',{quoteId:quote.id})).id});
  ride=await cmd('owner',ride,'accept');
  ride=await cmd('owner',ride,'assign',{driverId:driver._id});
  ride=await cmd('pilot',ride,'driver-accept');
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,pickupAt-Date.now()+20)));
  ride=await cmd('pilot',ride,'arrive');
  const view=await api('a','bookings/'+ride.id);
  ride=await cmd('pilot',ride,'start',{pin:view.pin});
  await new Promise(resolve=>setTimeout(resolve,2100));
  ride=await cmd('pilot',ride,'drop',{evidence:'fixture drop'});
  ride=await cmd('pilot',ride,'cash',{amountPaise:215000});
  const reported=await api('a','bookings/'+ride.id);
  assert.equal(reported.cashState,'reported_unacknowledged');
  assert.equal(reported.collectedPaise||0,0);
  await cmd('owner',ride,'complete',{},409); // unacknowledged cash cannot complete
  ride=await cmd('a',ride,'acknowledge-cash',{amountPaise:215000});
  assert.equal((await api('a','bookings/'+ride.id)).cashState,'acknowledged');
  ride=await cmd('owner',ride,'complete');
  assert.equal(ride.state,'completed');
  const postings=Object.fromEntries((await M.Posting.find({booking:ride.id}).lean())
    .map(p=>[p.kind,p.amountPaise]));
  // Eligible = 215000 - 15000 pass-through - 10238 GST = 189762; 5% = 9488.
  assert.equal(postings.commission,9488);
  assert.equal(postings.earnings,215000-9488);
  assert.equal(postings.net_pending,-9488);
  assert.equal(postings.cash,215000);
});
