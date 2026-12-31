const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const mongoose=require('mongoose');
const {MongoMemoryReplSet}=require('mongodb-memory-server-core');
const M=require('../v2/models');
const {digest,secret}=require('../v2/core');
const User=require('../models/User');
const Vehicle=require('../models/Vehicle');
const Booking=require('../models/Booking');
const jobs=require('../v2/jobs');
const oid=()=>new mongoose.Types.ObjectId();
const iso=delta=>new Date(Date.now()+delta).toISOString();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const rates={depot:'A',fixed:{'one_way:A>B':10000},minimumKm:5,perKm:1000,allowance:100,
  tolls:0,parking:0,additional:0,waitMinute:100,rental:{base:20000,minutes:60,meters:1000,extraKm:100,extraMinute:100}};
// 12 eligible offer vehicles plus ineligible variants, all category sedan.
const eligibleCars=Array.from({length:12},()=>oid());
const variant={noHead:oid(),conflict:oid(),legacy:oid(),noClearance:oid(),pendingPartner:oid(),docsExpired:oid(),branchOff:oid()};
const photoCar=oid(),branch=oid(),branchOff=oid();
const allCars=[...eligibleCars,...Object.values(variant),photoCar];
const policy={version:'test1',matrixVersion:'fixture',validUntil:iso(864000000),confirmation:'request',cashEnabled:true,
  quoteSec:600,holdSec:300,responseSec:30,contactSec:600,dutySec:43200,restSec:1800,turnaroundSec:60,
  commissionBps:1000,pinAttempts:3,cancellation:[{minSec:0,feePaise:500},{minSec:3600,feePaise:0}],
  rates:Object.fromEntries(allCars.map(v=>[v,rates])),routes:{'A>B':{seconds:2,meters:2000},'B>A':{seconds:10,meters:4000}}};
const trip={from:'A',to:'B',riders:2,bags:1,kind:'category',key:'sedan',timing:'scheduled',trip:'one_way'};

test('tranche2: B4 onboarding, B5 photo staging/moderation, C5 offers batching/bounds, C2 return lifecycle',{timeout:180000},async t=>{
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
  const roles={owner:'partner',outsider:'partner',pending:'partner',rejected:'partner',a:'customer',
    applicant:'customer',pilot:'driver',content:'admin',contentNoMfa:'admin',ops:'admin',supportOnly:'admin'};
  for(const [alias,role] of Object.entries(roles)){
    accounts[alias]=await User.create({email:alias+'@example.invalid',password:'unused',firstName:'Test',lastName:alias,role,
      phoneVerified:true,phone:'91'+String(Object.keys(accounts).length+9200000000),
      partnerStatus:role!=='partner'?'not_applicable':alias==='pending'?'pending':alias==='rejected'?'rejected':'approved'});
  }
  async function session(alias,staffUntil){
    const access=secret(),u=await User.findById(accounts[alias]._id);
    await M.Session.create({access:digest(access),refresh:secret(),user:u._id,authVersion:u.authVersion,
      accessUntil:iso(3600000),expiresAt:iso(3600000),staffUntil});
    accounts[alias].cookie='tz_access='+access;
  }
  for(const alias in accounts)await session(alias,
    alias==='contentNoMfa'?iso(-60000):['content','ops','supportOnly'].includes(alias)?iso(3600000):undefined);
  await M.StaffAccess.create({user:accounts.content._id,scopes:['content']});
  await M.StaffAccess.create({user:accounts.contentNoMfa._id,scopes:['content']});
  await M.StaffAccess.create({user:accounts.ops._id,scopes:['operations','support']});
  await M.StaffAccess.create({user:accounts.supportOnly._id,scopes:['support']});
  await M.Branch.create({_id:branch,profile:oid(),branchCode:'test',timezone:'Asia/Kolkata',status:'active'});
  await M.Branch.create({_id:branchOff,profile:oid(),branchCode:'off',timezone:'Asia/Kolkata',status:'archived'});
  await M.Membership.create({branch,user:accounts.owner._id,roles:['owner'],status:'active'});
  await require('../models/PartnerProfile').create({user:accounts.owner._id,businessName:'Fixture Ops',displayName:'Fixture Ops'});
  async function cleared(applicant,kind,vehicle){
    const expiresAt=iso(1000000000);
    const review=await M.OperationsReview.create({applicant,kind,vehicle,status:'approved',details:{fixture:true},documentsUntil:expiresAt});
    await M.Evidence.create({owner:applicant,review:review._id,status:'clean',decision:'approved',expiresAt,docType:'fixture-doc'});
    return review;
  }
  await cleared(accounts.owner._id,'commercial');
  for(const v of allCars){
    await Vehicle.create({_id:v,branch:v===variant.branchOff?branchOff:branch,
      partner:v===variant.pendingPartner?accounts.pending._id:accounts.owner._id,
      vehicleName:'Test '+String(v).slice(-4),vehicleNumber:String(v),canonicalRegistration:String(v),
      vehicleType:'sedan',fuelType:'petrol',seatCapacity:4,luggageCapacity:2,
      categoryKey:v===photoCar?'photo':'sedan',
      documentsUntil:v===variant.docsExpired?iso(-60000):iso(864000000),
      vehicleStatus:'active',adminApproval:'approved'});
    if(v!==variant.noClearance)await cleared(accounts.owner._id,'vehicle',v);
    if(v!==variant.noHead)await M.ScheduleHead.create({resourceType:'vehicle',resourceId:v});
  }
  await M.Commitment.create({resourceType:'vehicle',resourceId:variant.conflict,booking:oid(),kind:'trip',state:'active',
    start:new Date(Date.now()+3600000),end:new Date(Date.now()+10800000)});
  await Booking.create({customer:accounts.a._id,vehicle:variant.legacy,serviceType:'ride',serviceName:'legacy',
    bookingNumber:'legacy-t2',travelDate:iso(7200000),bookingStatus:'confirmed'});
  const driver=await M.DriverProfile.create({user:accounts.pilot._id,status:'approved',documentsUntil:iso(864000000),verifiedPersonRef:'fixture'});
  await M.Membership.create({branch,user:accounts.pilot._id,roles:['driver'],status:'active'});
  await cleared(accounts.pilot._id,'driver');
  await M.ScheduleHead.create({resourceType:'driver',resourceId:driver._id});
  await M.Shift.create({driver:driver._id,branch,start:new Date(Date.now()-3600000),end:new Date(Date.now()+36000000),kind:'duty'});
  await M.RideReview.create({booking:oid(),customer:accounts.a._id,partner:accounts.owner._id,
    vehicle:eligibleCars[0],rating:5,body:'fixture',status:'published'});

  async function call(who,path,body,status=200,key=randomUUID()){
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{method:body?'POST':'GET',
      headers:{'x-forwarded-for':'127.0.1.'+(Object.keys(accounts).indexOf(who)+2),origin:process.env.CLIENT_URL,
        cookie:accounts[who].cookie,'content-type':'application/json','idempotency-key':key},
      body:body?JSON.stringify(body):undefined});
    const data=await r.json();
    assert.equal(r.status,status,path+' '+(data.code||''));
    return data;
  }
  const api=(who,path,...args)=>call(who,'v2/'+path,...args);
  const cmd=(who,b,name,fields={},status)=>api(who,'bookings/'+b.id+'/'+name,{expectedVersion:b.version,...fields},status);

  await t.test('B4 pending partner: own review/history only, no inventory',async()=>{
    const review=await api('pending','operations/documents',{reference:'fixture pending',expiresAt:iso(86400000)});
    const home=await api('pending','onboarding');
    assert.equal(home.onboarding,true);assert.equal(home.partnerStatus,'pending');assert.equal(home.applicantKind,'partner');
    assert.equal(home.reviews[0]._id,review.id);assert.equal(home.fleet,undefined);assert.equal(home.bookings,undefined);
    assert.deepEqual(home.reviews[0].requiredDocTypes,['fixture-doc']);
    const detail=await api('pending','onboarding/reviews/'+review.id);
    assert.equal(detail.review.status,'pending');assert.equal(detail.review.decidedAt,null);
    await api('outsider','onboarding/reviews/'+review.id,null,404);
    await api('a','onboarding/reviews/'+review.id,null,403);
    const history=await api('pending','onboarding/history?limit=1');
    assert.equal(history.rows.length,1);
    const ops=await api('pending','operations');
    assert.equal(ops.onboarding,true);assert.equal(ops.partnerStatus,'pending');assert.equal(ops.fleet,undefined);
    assert.equal((await api('pending','operations/history?type=reviews&page=1')).rows[0]._id,review.id);
    await api('pending','operations/history?type=bookings&page=1',null,403);
    await api('pending','partner/fleet',{branchId:branch,vehicleNumber:'GJ01A1234',vehicleName:'X',vehicleType:'sedan',
      fuelType:'diesel',seatCapacity:4,luggageCapacity:2,categoryKey:'sedan',modelKey:'test'},403);
    await api('pending','bookings',null,403);
    // Staff rejection lands in own approval history with reason + decidedAt, no staff id.
    await api('ops','control/approvals/'+review.id+'/decision',{action:'rejected',reason:'fixture incomplete'});
    const after=await api('pending','onboarding');
    assert.equal(after.reviews[0].status,'rejected');
    assert.equal(after.reviews[0].decisionReason,'fixture incomplete');
    assert.ok(after.reviews[0].decidedAt);
    assert.equal(after.reviews[0].decidedBy,undefined);
    // Bounded evidence metadata on own review detail.
    await M.Evidence.insertMany(Array.from({length:55},()=>({owner:accounts.pending._id,review:review.id,
      status:'clean',decision:'pending',expiresAt:iso(86400000),docType:'fixture-doc'})));
    const bounded=await api('pending','onboarding/reviews/'+review.id);
    assert.equal(bounded.evidence.length,50);assert.equal(bounded.evidenceMore,true);
    const evidenceList=await api('pending','evidence/review/'+review.id);
    assert.equal(evidenceList.rows.length,50);assert.equal(evidenceList.more,true);
  });

  await t.test('B4 rejected partner and driver applicant parity',async()=>{
    const old=await M.OperationsReview.create({applicant:accounts.rejected._id,kind:'commercial',status:'rejected',
      details:{},decisionReason:'fixture no',decidedAt:new Date(),decidedBy:accounts.ops._id,documentsUntil:iso(86400000)});
    await M.AuditLog.create({actor:accounts.ops._id,action:'account.rejected: fixture account no',
      target:String(accounts.rejected._id),requestId:'fixture'});
    const home=await api('rejected','onboarding');
    assert.equal(home.partnerStatus,'rejected');
    assert.equal(home.reviews[0]._id,String(old._id));
    assert.equal(home.accountDecisions[0].action,'rejected');
    assert.equal(home.accountDecisions[0].reason,'fixture account no');
    await api('rejected','operations/documents',{reference:'retry',expiresAt:iso(86400000)});
    assert.equal((await User.findById(accounts.rejected._id)).partnerStatus,'pending');

    const profile=await M.DriverProfile.create({user:accounts.applicant._id,status:'pending'});
    const dHome=await api('applicant','onboarding');
    assert.equal(dHome.onboarding,true);assert.equal(dHome.applicantKind,'driver');assert.equal(dHome.driver.status,'pending');
    const dOps=await api('applicant','operations');
    assert.equal(dOps.onboarding,true);assert.deepEqual(dOps.assignments,[]);assert.deepEqual(dOps.shifts,[]);
    assert.equal(dOps.duty,undefined);
    const dReview=await api('applicant','operations/documents',{reference:'driver fixture',expiresAt:iso(86400000)});
    assert.equal((await api('applicant','onboarding/reviews/'+dReview.id)).review.kind,'driver');
    await api('a','onboarding/reviews/'+dReview.id,null,403);
    await api('applicant','operations/history?type=bookings&page=1',null,403);
    await M.DriverProfile.updateOne({_id:profile._id},
      {$set:{status:'rejected',statusReason:'fixture driver no',statusChangedAt:new Date(),statusChangedBy:accounts.ops._id}});
    const rejectedHome=await api('applicant','onboarding');
    assert.equal(rejectedHome.driver.status,'rejected');
    assert.equal(rejectedHome.driver.statusReason,'fixture driver no');
    assert.equal(rejectedHome.driver.statusChangedBy,undefined);
    await api('applicant','operations/documents',{reference:'driver retry',expiresAt:iso(86400000)});
    assert.equal((await M.DriverProfile.findById(profile._id)).status,'pending');
    await api('a','onboarding',null,403);
    assert.equal((await api('owner','onboarding')).onboarding,false);
  });

  await t.test('B5 staging fail-closed without provider, then producer+moderation lifecycle',async()=>{
    const stagePath='partner/fleet/'+photoCar+'/photos/stage';
    assert.equal((await api('owner',stagePath,{},503)).code,'PHOTO_UPLOAD_DISABLED');
    assert.equal(await M.PhotoStage.countDocuments({vehicle:photoCar}),0);
    assert.equal((await api('owner','operations')).photosEnabled,false);
    let calls=0;
    app.locals.photoStageProvider={stage:async({requestKey})=>{calls++;
      return {url:'https://res.cloudinary.com/fixture/image/upload/'+requestKey+'.png',expiresAt:iso(3600000)};}};
    try{
      assert.equal((await api('owner','operations')).photosEnabled,true);
      const staged=await api('owner',stagePath,{},201,'stage-key-0001');
      assert.equal(staged.status,'pending');assert.equal(String(staged.vehicle),String(photoCar));
      assert.equal(String(staged.owner),String(accounts.owner._id));
      const replay=await api('owner',stagePath,{},200,'stage-key-0001');
      assert.equal(replay._id,staged._id);assert.equal(calls,1);
      await api('outsider',stagePath,{},404,'stage-key-0002');
      await api('a',stagePath,{},403,'stage-key-0003');
      await api('pending',stagePath,{},403,'stage-key-0004');
      const mine=await api('owner','partner/fleet/'+photoCar+'/photos');
      assert.equal(mine.rows.length,1);assert.equal(mine.photosEnabled,true);
      await api('outsider','partner/fleet/'+photoCar+'/photos',null,404);
      // Moderation: content scope + MFA only.
      await api('contentNoMfa','control/photos',null,403);
      await api('ops','control/photos',null,403);
      const queue=await api('content','control/photos?status=pending');
      assert.ok(queue.rows.some(r=>r._id===staged._id));
      const decide=(who,body,status)=>api(who,'control/photos/'+staged._id+'/decision',body,status);
      await decide('ops',{decision:'approved',reason:'ok',expectedVersion:0},403);
      await decide('content',{decision:'approved',expectedVersion:0},422);
      await decide('content',{decision:'approved',reason:'ok',expectedVersion:9},409);
      const approved=await decide('content',{decision:'approved',reason:'fixture moderated',expectedVersion:0});
      assert.equal(approved.status,'approved');assert.ok(approved.moderatedAt);
      assert.equal(approved.moderationReason,'fixture moderated');
      await decide('content',{decision:'rejected',reason:'again',expectedVersion:1},409);
      // Attach consumes exactly once and resets vehicle approval.
      const attach=(version,status)=>api('owner','partner/fleet/'+photoCar+'/photo',{photo:staged._id,expectedVersion:version},status);
      const attached=await attach(0,200);
      await attach(attached.version,409);
      const stageRow=await M.PhotoStage.findById(staged._id);
      assert.equal(stageRow.status,'attached');assert.ok(stageRow.attachedAt);assert.equal(stageRow.expiresAt,undefined);
      const vehicle=await Vehicle.findById(photoCar);
      assert.equal(vehicle.adminApproval,'pending');assert.equal(vehicle.vehiclePhotos.length,1);
      // Rejected + withdrawn + expired stages cannot attach or be moderated.
      const second=await api('owner',stagePath,{},201,'stage-key-0005');
      await api('content','control/photos/'+second._id+'/decision',{decision:'rejected',reason:'fixture blurry',expectedVersion:0});
      assert.equal((await api('owner','partner/fleet/'+photoCar+'/photos')).rows
        .find(r=>r._id===second._id).moderationReason,'fixture blurry');
      await api('owner','partner/fleet/'+photoCar+'/photo',{photo:second._id,expectedVersion:vehicle.version},409);
      const third=await api('owner',stagePath,{},201,'stage-key-0006');
      await api('owner','partner/fleet/'+photoCar+'/photos/'+third._id+'/withdraw',{});
      await api('content','control/photos/'+third._id+'/decision',{decision:'approved',reason:'ok',expectedVersion:1},409);
      const expired=await M.PhotoStage.create({owner:accounts.owner._id,vehicle:photoCar,status:'pending',
        url:'https://res.cloudinary.com/fixture/image/upload/expired.png',expiresAt:iso(-60000)});
      await api('content','control/photos/'+expired._id+'/decision',{decision:'approved',reason:'ok',expectedVersion:0},409);
      const expiredApproved=await M.PhotoStage.create({owner:accounts.owner._id,vehicle:photoCar,status:'approved',
        url:'https://res.cloudinary.com/fixture/image/upload/expired2.png',expiresAt:iso(-60000)});
      const vNow=await Vehicle.findById(photoCar);
      await api('owner','partner/fleet/'+photoCar+'/photo',{photo:expiredApproved._id,expectedVersion:vNow.version},409);
      // Provider returning an unapproved host / past expiry stages nothing.
      app.locals.photoStageProvider={stage:async()=>({url:'https://example.invalid/x.png',expiresAt:iso(3600000)})};
      assert.equal((await api('owner',stagePath,{},503,'stage-key-0007')).code,'PHOTO_PROVIDER_INVALID');
      app.locals.photoStageProvider={stage:async()=>{throw new Error('down');}};
      assert.equal((await api('owner',stagePath,{},503,'stage-key-0008')).code,'PHOTO_UPLOAD_DISABLED');
    }finally{delete app.locals.photoStageProvider;}
    assert.equal((await api('owner',stagePath,{},503,'stage-key-0009')).code,'PHOTO_UPLOAD_DISABLED');
  });

  await t.test('C5 offers: batched constant query count, ineligible variants excluded',async()=>{
    const pickupAt=iso(7200000);
    async function offers(limit){
      let queries=0;
      mongoose.set('debug',()=>{queries++;});
      try{
        const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/v2/offers?'+
          new URLSearchParams({...trip,pickupAt,limit:String(limit)}),{headers:{origin:process.env.CLIENT_URL}});
        assert.equal(r.status,200);
        return {data:await r.json(),queries};
      }finally{mongoose.set('debug',false);}
    }
    const small=await offers(2);
    const large=await offers(99);
    assert.equal(large.data.items.length,eligibleCars.length);
    const ids=new Set(large.data.items.map(i=>String(i.vehicleId)));
    for(const v of eligibleCars)assert.ok(ids.has(String(v)),'eligible '+v);
    for(const [name,v] of Object.entries(variant))assert.ok(!ids.has(String(v)),'excluded '+name);
    assert.equal(large.data.items[0].operator,'Fixture Ops');
    assert.equal(large.data.items[0].rating.count,1);
    assert.ok(large.queries<=14,'offers queries bounded, got '+large.queries);
    assert.ok(large.queries<=small.queries+2,
      'query count does not scale with vehicles: small='+small.queries+' large='+large.queries);
    // Bounded saved-items collection with explicit more flag.
    await M.SavedItem.insertMany(Array.from({length:205},(_,i)=>({owner:accounts.a._id,kind:'custom',
      key:'k'+i,label:'L'+i,places:['A']})));
    const saved=await api('a','me/saved');
    assert.equal(saved.rows.length,200);assert.equal(saved.more,true);
  });

  async function makeRide(vehicle,pickupDelay=3500){
    const pickupAt=Date.now()+pickupDelay;
    const q=await api('a','quotes',{...trip,vehicleId:vehicle,pickupAt:new Date(pickupAt).toISOString(),waitMinutes:1});
    const h=await api('a','holds',{quoteId:q.id});
    let ride=await api('a','bookings',{holdId:h.id});
    ride=await cmd('owner',ride,'accept');
    ride=await cmd('owner',ride,'assign',{driverId:driver.id});
    ride=await cmd('pilot',ride,'driver-accept');
    await sleep(Math.max(0,pickupAt-Date.now()+30));
    ride=await cmd('pilot',ride,'arrive');
    const pin=(await api('a','bookings/'+ride.id)).pin;
    ride=await cmd('pilot',ride,'start',{pin});
    return ride;
  }

  await t.test('C2 actual-ready state: delay, explicit ready, no early confirm',async()=>{
    let ride=await makeRide(eligibleCars[0]);
    await sleep(2100);
    ride=await cmd('pilot',ride,'drop',{evidence:'fixture drop'});
    assert.equal(ride.returnState.state,'pending_ready');
    assert.ok(new Date(ride.returnState.actualReadyAt)>new Date());
    assert.equal(ride.returnConflict,undefined);
    await cmd('owner',ride,'return-ready',{},409);
    const later=iso(7200000);
    ride=await cmd('pilot',ride,'return-delay',{readyAt:later,reason:'fixture cleaning'});
    assert.equal(ride.returnState.state,'pending_ready');
    assert.equal(new Date(ride.returnState.actualReadyAt).toISOString(),later);
    const commitment=await M.Commitment.findOne({booking:ride.id,resourceType:'vehicle',state:'active'});
    assert.ok(commitment.end>=new Date(later));
    await cmd('pilot',ride,'return-delay',{readyAt:iso(3600000),reason:'earlier'},409);
    ride=await cmd('owner',ride,'complete');
    assert.equal(ride.returnState.state,'pending_ready');
    // Fixture time travel: buffer elapses, explicit confirmation still required.
    await M.BookingReturn.updateOne({booking:ride.id},{$set:{actualReadyAt:new Date(Date.now()-1000)}});
    ride=await cmd('owner',ride,'return-ready');
    assert.equal(ride.returnState.state,'ready');assert.ok(ride.returnState.readyConfirmedAt);
    await cmd('owner',ride,'return-ready',{},409);
    const view=await api('owner','bookings/'+ride.id);
    assert.equal(view.returnState.state,'ready');
    assert.equal((await api('a','bookings/'+ride.id)).returnState,undefined);
    await M.Commitment.updateMany({booking:ride.id},{$set:{end:new Date(Date.now()-1000)}});
  });

  await t.test('C2 exception lifecycle: reuse, no clock release, staff resolution gates reuse',async()=>{
    let ride=await makeRide(eligibleCars[1]);
    const seededConflict=await M.Commitment.create({resourceType:'vehicle',resourceId:eligibleCars[1],booking:oid(),kind:'trip',state:'active',
      start:new Date(Date.now()+30000),end:new Date(Date.now()+3600000)});
    await sleep(2100);
    ride=await cmd('pilot',ride,'drop',{evidence:'fixture late drop'});
    assert.equal(ride.returnConflict,true);
    assert.equal(ride.returnState.state,'exception_open');
    const caseId=ride.exceptionCase;
    // Delay reuses the same exception case instead of creating a second one.
    ride=await cmd('owner',ride,'return-delay',{readyAt:iso(5400000),reason:'fixture repair'});
    assert.equal(ride.exceptionCase,caseId);
    assert.equal(await M.HelpCase.countDocuments({category:'return-conflict',booking:ride.id}),1);
    // Generic staff update cannot resolve it; resolution before ready fails.
    let exception=await M.HelpCase.findById(caseId);
    await api('ops','control/cases/'+caseId,
      {version:exception.version,message:'done',status:'resolved',priority:'high'},409);
    await api('supportOnly','control/cases/'+caseId+'/return-conflict/resolve',
      {version:exception.version,reason:'handled'},403);
    assert.equal((await api('ops','control/cases/'+caseId+'/return-conflict/resolve',
      {version:exception.version,reason:'handled'},409)).code,'RETURN_NOT_READY');
    // Escalation sweep never transitions return-conflict cases.
    await M.HelpCase.updateOne({_id:caseId},{$set:{targetAt:new Date(Date.now()-60000)}});
    await jobs.escalate(new Date(),{supportSec:60});
    assert.notEqual((await M.HelpCase.findById(caseId)).status,'escalated');
    // Next trip on the same vehicle/driver cannot start while unresolved,
    // even after actualReadyAt passes and readiness is confirmed.
    // Dispatch manually moves the conflicting commitment away; the
    // exception itself remains open until staff resolve it.
    await M.Commitment.deleteOne({_id:seededConflict._id});
    await M.BookingReturn.updateOne({booking:ride.id},{$set:{actualReadyAt:new Date(Date.now()-1000)}});
    await M.Commitment.updateMany({booking:ride.id},{$set:{end:new Date(Date.now()-1000)}});
    const pickupAt=Date.now()+90000;
    const q=await api('a','quotes',{...trip,vehicleId:eligibleCars[1],pickupAt:new Date(pickupAt).toISOString(),waitMinutes:1});
    const h=await api('a','holds',{quoteId:q.id});
    let next=await api('a','bookings',{holdId:h.id});
    next=await cmd('owner',next,'accept');
    next=await cmd('owner',next,'assign',{driverId:driver.id});
    next=await cmd('pilot',next,'driver-accept');
    ride=await cmd('owner',ride,'return-ready');
    assert.equal(ride.returnState.state,'ready');
    // Fixture: bring next trip to arrived so start is attempted now.
    await Booking.updateOne({_id:next.id},{$set:{state:'arrived',pickupAt:new Date(Date.now()-1000)}});
    next={id:next.id,version:next.version};
    const pin=(await api('a','bookings/'+next.id)).pin;
    assert.equal((await cmd('pilot',next,'start',{pin},409)).code,'RETURN_CONFLICT_UNRESOLVED');
    exception=await M.HelpCase.findById(caseId);
    await api('ops','control/cases/'+caseId+'/return-conflict/resolve',
      {version:exception.version+9,reason:'handled'},409);
    const resolved=await api('ops','control/cases/'+caseId+'/return-conflict/resolve',
      {version:exception.version,reason:'backup dispatched manually'});
    assert.equal(resolved.resolved,true);assert.equal(resolved.returnState.state,'resolved');
    assert.equal((await M.HelpCase.findById(caseId)).status,'resolved');
    assert.equal((await M.BookingReturn.findOne({booking:ride.id})).state,'resolved');
    await api('owner','help/cases/'+caseId,{version:exception.version+1,message:'reopen'},409);
    ride=await cmd('owner',ride,'complete');
    next=await cmd('pilot',next,'start',{pin});
    assert.equal(next.state,'in_progress');
  });
});
