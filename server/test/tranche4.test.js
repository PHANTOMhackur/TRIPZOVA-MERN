const {test}=require('node:test');
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const {MongoMemoryReplSet}=require('mongodb-memory-server-core');
const M=require('../v2/models');
const owner=require('../v2/ownerPolicy');
const ops=require('../v2/ownerOps');
const {digest,secret}=require('../v2/core');
const User=require('../models/User');
const Vehicle=require('../models/Vehicle');
const Booking=require('../models/Booking');
const oid=()=>new mongoose.Types.ObjectId();
const iso=delta=>new Date(Date.now()+delta).toISOString();
const car=oid(),branch=oid();
const rates={approved:true,depot:'A',fixed:{'one_way:A>B':200000},minimumKm:5,perKm:1000,allowance:0,
  tolls:10000,parking:5000,additional:0,waitMinute:100,
  rental:{base:20000,minutes:60,meters:1000,extraKm:100,extraMinute:100}};
const policy={version:'owner-test4',matrixVersion:'fixture',validUntil:iso(864000000),confirmation:'request',
  cashEnabled:true,quoteSec:600,holdSec:300,responseSec:30,contactSec:600,dutySec:28800,restSec:1800,
  turnaroundSec:60,commissionBps:500,pinAttempts:3,
  cancellation:[{minSec:0,feePaise:500},{minSec:3600,feePaise:0}],
  ownerPolicy:{fare:{gst:{rateBps:500}}},
  rates:{[car]:rates},routes:{'A>B':{seconds:2,meters:2000},'B>A':{seconds:10,meters:4000}}};
const trip={from:'A',to:'B',riders:2,bags:1,kind:'category',key:'sedan',timing:'scheduled',trip:'one_way'};

test('tranche4 DB flow: agreements, reversal, settlement, reviews, duty, launch gates',{timeout:180000},async t=>{
  const replica=await MongoMemoryReplSet.create({replSet:{count:1,ip:'127.0.0.1'}});
  let server;
  t.after(async()=>{server?.close();await mongoose.disconnect();await replica.stop();});
  for(const k of Object.keys(process.env))if(/^(GOOGLE_|MSG91_|SMTP_|CLOUDINARY_)/.test(k))delete process.env[k];
  const uri=replica.getUri('tripzova_fixture');
  Object.assign(process.env,{NODE_ENV:'test',CLIENT_URL:'http://localhost:5173',MONGO_URI:uri,JWT_SECRET:secret(),
    TRIPZOVA_INVENTORY:'v2',TRIPZOVA_POLICY_JSON:JSON.stringify(policy),
    TRIPZOVA_DOCUMENT_POLICY_JSON:JSON.stringify({required:{commercial:['fixture-doc'],vehicle:['fixture-doc'],driver:['fixture-doc']}})});
  const app=require('../app')();
  await mongoose.connect(uri);
  await Promise.all(Object.values(mongoose.models).map(m=>m.init()));
  server=app.listen(0,'127.0.0.1');await require('node:events').once(server,'listening');
  const accounts={};
  const defs={owner:'partner',a:'customer',pilot:'driver',finA:'admin',finB:'admin'};
  for(const [alias,role] of Object.entries(defs)){
    accounts[alias]=await User.create({email:alias+'@example.invalid',password:'unused',firstName:'Test',
      lastName:alias,role,phoneVerified:true,phone:'91'+String(Object.keys(accounts).length+9400000000),
      partnerStatus:role==='partner'?'approved':'not_applicable'});
    const access=secret();
    await M.Session.create({access:digest(access),refresh:secret(),user:accounts[alias]._id,
      authVersion:accounts[alias].authVersion,accessUntil:iso(3600000),expiresAt:iso(3600000),
      staffUntil:role==='admin'?iso(3600000):undefined});
    accounts[alias].cookie='tz_access='+access;
  }
  for(const alias of ['finA','finB'])
    await M.StaffAccess.create({user:accounts[alias]._id,scopes:['finance','operations']});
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
      headers:{'x-forwarded-for':'127.0.3.'+(Object.keys(accounts).indexOf(who)+2),origin:process.env.CLIENT_URL,
        cookie:accounts[who].cookie,'content-type':'application/json',
        'idempotency-key':'t4-'+Math.random().toString(36).slice(2)+Date.now()},
      body:body?JSON.stringify(body):undefined});
    const data=await r.json();
    assert.equal(r.status,status,path+' '+(data.code||''));
    return data;
  }
  const api=(who,path,...args)=>call(who,'v2/'+path,...args);
  const cmd=(who,b,name,fields={},status)=>api(who,'bookings/'+b.id+'/'+name,{expectedVersion:b.version,...fields},status);
  const quote=()=>api('a','quotes',{...trip,vehicleId:car,pickupAt:iso(7200000)});

  // Launch gate: no approved Surat invite -> owner-policy quote refused.
  const denied=await api('a','quotes',{...trip,vehicleId:car,pickupAt:iso(7200000)},409);
  assert.match(denied.code,/LAUNCH_GATE/);
  const invite=await api('finA','control/launch-invites',
    {partner:accounts.owner._id,branch,city:'Surat',serviceAreas:['Surat'],reason:'pilot'},201);
  await api('finA','control/launch-invites/'+invite.id+'/decision',{action:'approved',reason:'self'},403);
  process.env.TRIPZOVA_SINGLE_ADMIN='true'; // only the exact word yes counts
  await api('finA','control/launch-invites/'+invite.id+'/decision',{action:'approved',reason:'self'},403);
  process.env.TRIPZOVA_SINGLE_ADMIN='yes';
  try{await api('finA','control/launch-invites/'+invite.id+'/decision',{action:'approved',reason:'only admin'});}
  finally{delete process.env.TRIPZOVA_SINGLE_ADMIN;}
  assert.equal((await api('a','catalog')).immediate,false);
  assert.equal((await quote()).totalPaise,215000);

  // Commission agreement: author cannot approve; approved 7.5% snapshots.
  const agreement=await api('finA','control/commission-agreements',
    {partner:accounts.owner._id,bps:750,agreementRef:'AGR-T4-1',reason:'partner agreement'},201);
  await api('finA','control/commission-agreements/'+agreement.id+'/decision',{action:'approved',reason:'self'},403);
  await api('finB','control/commission-agreements/'+agreement.id+'/decision',{action:'approved',reason:'verified'});
  const eff=await ops.effectiveCommission(null,accounts.owner._id,{});
  assert.equal(eff.bps,750);assert.equal(eff.agreementRef,'AGR-T4-1');

  // Full ride at agreement rate.
  await api('pilot','shifts',{branchId:branch,start:iso(-60000),end:iso(7*3600000)});
  const pickupAt=Date.now()+4000;
  const q=await api('a','quotes',{...trip,vehicleId:car,pickupAt:new Date(pickupAt).toISOString()});
  const quoteRow=await M.Quote.findById(q.id);
  assert.equal(quoteRow.terms.commissionBps,750);
  assert.equal(quoteRow.terms.ownerPolicy.commission.agreementRef,'AGR-T4-1');
  let ride=await api('a','bookings',{holdId:(await api('a','holds',{quoteId:q.id})).id});
  ride=await cmd('owner',ride,'accept');
  ride=await cmd('owner',ride,'assign',{driverId:driver._id});
  ride=await cmd('pilot',ride,'driver-accept');
  await new Promise(r=>setTimeout(r,Math.max(0,pickupAt-Date.now()+20)));
  ride=await cmd('pilot',ride,'arrive');
  const view=await api('a','bookings/'+ride.id);
  ride=await cmd('pilot',ride,'start',{pin:view.pin});
  await new Promise(r=>setTimeout(r,2100));
  ride=await cmd('pilot',ride,'drop',{evidence:'fixture drop'});
  ride=await cmd('pilot',ride,'cash',{amountPaise:215000});
  ride=await cmd('a',ride,'acknowledge-cash',{amountPaise:215000});
  ride=await cmd('owner',ride,'complete');
  const commission=(await M.Posting.findOne({booking:ride.id,kind:'commission'})).amountPaise;
  assert.equal(commission,14232); // 7.5% of eligible 189762

  // Refund reversal: proportional, capped, idempotent, gateway disabled.
  const expected=owner.commissionReversal({commissionPaise:commission,eligibleFarePaise:189762,refundedEligiblePaise:50000});
  const reversal=await api('finA','control/bookings/'+ride.id+'/refund-reversal',
    {refundedEligiblePaise:50000,reason:'partial refund approved',key:'t4-reversal-0001'});
  assert.equal(reversal.commissionReversalPaise,expected);
  assert.equal(reversal.gateway,'disabled');
  const replay=await api('finA','control/bookings/'+ride.id+'/refund-reversal',
    {refundedEligiblePaise:50000,reason:'partial refund approved',key:'t4-reversal-0001'});
  assert.equal(replay.replayed,true);
  assert.equal(await M.Posting.countDocuments({booking:ride.id,kind:'commission_reversal'}),1);

  // Settlement statement + payment + dispute + restriction enforcement.
  const generated=await api('finA','control/settlements/generate',
    {partner:accounts.owner._id,reason:'weekly statement'});
  assert.equal(generated.statement.amountDuePaise,commission-expected);
  assert.equal(generated.statement.automaticBankDebit,false);
  const paid=await api('finA','control/settlements/'+generated.statement._id+'/payment',
    {amountPaise:1000,reference:'UPI-FIXTURE-1',reason:'verified receipt',key:'t4-payment-00001'});
  assert.equal(paid.statement.paidPaise,1000);
  const partnerView=await api('owner','partner/settlements');
  assert.equal(partnerView.rows.length,1);
  // Past-grace outstanding statement restricts NEW quotes only.
  const oldWindow=owner.settlementWindow(Date.now()-30*86400000);
  await M.SettlementStatement.create({partner:accounts.owner._id,weekStart:oldWindow.weekStart,
    weekEnd:oldWindow.weekEnd,statementAt:oldWindow.statementAt,dueBy:oldWindow.dueBy,
    graceUntil:oldWindow.graceUntil,amountDuePaise:5000,paidPaise:0,status:'restricted'});
  const restricted=await api('a','quotes',{...trip,vehicleId:car,pickupAt:iso(7200000)},409);
  assert.equal(restricted.code,'SETTLEMENT_RESTRICTED');
  const oldRow=await M.SettlementStatement.findOne({partner:accounts.owner._id,weekStart:oldWindow.weekStart});
  await api('finA','control/settlements/'+oldRow._id+'/dispute',{approved:true,reason:'dispute verified'});
  assert.equal((await quote()).totalPaise,215000); // approved dispute lifts restriction

  // Cancellation exemption workflow: approved exemption -> fee-free cancel.
  let exempt=await api('a','bookings',{holdId:(await api('a','holds',{quoteId:(await quote()).id})).id});
  exempt=await cmd('owner',exempt,'accept');
  const review=await api('a','bookings/'+exempt.id+'/cancellation-review',
    {kind:'cancellation_exemption',exemption:'valid_reason',reason:'medical emergency'},201);
  await api('finA','control/cancellation-reviews/'+review.id+'/decision',{action:'approved',reason:'evidence checked'});
  const preview=await api('a','bookings/'+exempt.id+'/cancellation-preview');
  assert.equal(preview.feePaise,0);
  exempt=await cmd('a',exempt,'cancel',{reason:'medical emergency',feePaise:0});
  assert.equal(exempt.feePaise,0);

  // No-show action: conditions enforced, capped fee, no auto debit.
  let noShow=await api('a','bookings',{holdId:(await api('a','holds',{quoteId:(await quote()).id})).id});
  noShow=await cmd('owner',noShow,'accept');
  noShow=await cmd('owner',noShow,'assign',{driverId:driver._id});
  const nsReview=await api('owner','bookings/'+noShow.id+'/cancellation-review',
    {kind:'no_show',reason:'customer absent',documentedArrival:true,
     arrivedAt:iso(-20*60000),contactAttempted:true},201);
  const decided=await api('finA','control/cancellation-reviews/'+nsReview.id+'/decision',
    {action:'approved',reason:'arrival and contact verified'});
  assert.equal(decided.feePaise,10000); // min(10%, Rs100)
  assert.equal(decided.automaticDebit,false);
  assert.equal((await Booking.findById(noShow.id)).state,'cancelled');
  assert.equal(await M.Posting.countDocuments({booking:noShow.id,kind:'no_show_fee'}),1);

  // Declared offline work counts in duty checks at assignment.
  await api('pilot','driver/declared-work',
    {start:iso(-5*3600000),end:iso(3600000),kind:'other_platform',note:'declared fixture'},201);
  const declaredList=await api('pilot','driver/declared-work');
  assert.equal(declaredList.rows.length,1);
  let dutyBooking=await api('a','bookings',{holdId:(await api('a','holds',
    {quoteId:(await api('a','quotes',{...trip,vehicleId:car,pickupAt:iso(1800000)})).id})).id});
  dutyBooking=await cmd('owner',dutyBooking,'accept');
  const dutyDenied=await cmd('owner',dutyBooking,'assign',{driverId:driver._id},409);
  assert.ok(['REST_REQUIRED','DUTY_CAP_EXCEEDED','DRIVING_CAP_EXCEEDED'].includes(dutyDenied.code),dutyDenied.code);
  await cmd('a',dutyBooking,'cancel',{reason:'fixture cleanup',feePaise:10000});

  // Launch metrics: rollback trigger + severe freeze + staff release.
  const now=new Date();
  await M.LaunchMetricEvent.insertMany([
    ...Array.from({length:50},(_,i)=>({kind:'attempt',at:now,dedupeKey:'t4-attempt-'+i})),
    {kind:'unexpected_failure',failureKind:'hold_error',at:now,dedupeKey:'t4-fail-1'},
    {kind:'unexpected_failure',failureKind:'hold_error',at:now,dedupeKey:'t4-fail-2'}]);
  const metrics=await api('finA','control/launch-metrics');
  assert.ok(metrics.attempts>=50);
  assert.equal(metrics.rollbackReview,true); // >2% unexpected in window
  assert.equal(metrics.automaticDestructiveRollback,false);
  const severe=await api('finA','control/launch-metrics/severe',
    {failureKind:'duplicate_booking',reason:'fixture severe event',key:'t4-severe-00001'});
  assert.equal(severe.freeze,true);assert.equal(severe.frozen,true);
  const frozen=await api('a','quotes',{...trip,vehicleId:car,pickupAt:iso(7200000)},503);
  assert.equal(frozen.code,'LAUNCH_FROZEN');
  await api('finB','control/launch-freeze/release',{reason:'incident reviewed, safe to resume'});
  assert.equal((await quote()).totalPaise,215000);

  // Payments/tours/coupons/rewards remain fail-closed.
  const caps=await api('a','capabilities');
  assert.equal(caps.payments,true); assert.equal(caps.paymentMode,'demo'); // Tranche 11 demo
  assert.deepEqual(caps.scope,{rides:true,tours:false,coupons:false,rewards:false});
});
