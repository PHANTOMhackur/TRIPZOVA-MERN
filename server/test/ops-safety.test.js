const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const mongoose=require('mongoose');
const {MongoMemoryReplSet}=require('mongodb-memory-server-core');
const M=require('../v2/models');
const {digest,secret}=require('../v2/core');
const User=require('../models/User');
const Vehicle=require('../models/Vehicle');
const jobs=require('../v2/jobs');
const oid=()=>new mongoose.Types.ObjectId();
const car=oid(),other=oid(),branch=oid();
const iso=delta=>new Date(Date.now()+delta).toISOString();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const rates={depot:'A',fixed:{'one_way:A>B':10000},minimumKm:5,perKm:1000,allowance:100,
  tolls:0,parking:0,additional:0,waitMinute:100,rental:{base:20000,minutes:60,meters:1000,extraKm:100,extraMinute:100}};
const policy={version:'test1',matrixVersion:'fixture',validUntil:iso(864000000),confirmation:'request',cashEnabled:true,
  quoteSec:120,holdSec:60,responseSec:30,contactSec:600,dutySec:43200,restSec:1800,turnaroundSec:60,
  commissionBps:1000,pinAttempts:3,cancellation:[{minSec:0,feePaise:500},{minSec:3600,feePaise:0}],
  rates:{[car]:rates,[other]:rates},routes:{'A>B':{seconds:2,meters:2000},'B>A':{seconds:10,meters:4000}}};
const trip={from:'A',to:'B',riders:2,bags:1,kind:'category',key:'sedan',timing:'scheduled',trip:'one_way'};

test('B6/D4 client copy and unified clearing are pinned',()=>{
  const read=p=>fs.readFileSync(path.join(__dirname,'../../client/src',p),'utf8');
  const help=read('Help.jsx');
  assert.match(help,/not monitored emergency dispatch/);
  assert.match(help,/call 112 \(local emergency services\)/);
  const main=read('main.jsx');
  assert.match(main,/legacy mode/);
  assert.match(main,/version mismatch/);
  assert.match(main,/could not be reached/);
  const auth=read('utils/auth.js');
  assert.match(auth,/clearActorState/);
  assert.match(auth,/removeItem\('tz\.current'\)/);
  assert.match(auth,/removeItem\('tripzovaToken'\)/);
  assert.match(read('context/AuthContext.jsx'),/clearActorState/);
  assert.match(read('customer/api.js'),/clearActorState/);
  assert.match(fs.readFileSync(path.join(__dirname,'../v2/session.js'),'utf8'),/NO reuse grace/);
});

test('ops safety: PIN support rotation, return conflict, help pagination, escalation, bounding, policy fence',{timeout:120000},async t=>{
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
  for(const [alias,role] of Object.entries({owner:'partner',a:'customer',b:'customer',pilot:'driver',
      support:'admin',ops:'admin',supportNoMfa:'admin'})){
    accounts[alias]=await User.create({email:alias+'@example.invalid',password:'unused',firstName:'Test',lastName:alias,role,
      phoneVerified:true,phone:'91'+String(Object.keys(accounts).length+9100000000),
      partnerStatus:role==='partner'?'approved':'not_applicable'});
  }
  async function session(alias,staffUntil){
    const access=secret(),u=await User.findById(accounts[alias]._id);
    await M.Session.create({access:digest(access),refresh:secret(),user:u._id,authVersion:u.authVersion,
      accessUntil:iso(3600000),expiresAt:iso(3600000),staffUntil});
    accounts[alias].cookie='tz_access='+access;
  }
  for(const alias in accounts)await session(alias,
    alias==='supportNoMfa'?iso(-60000):['support','ops'].includes(alias)?iso(3600000):undefined);
  await M.StaffAccess.create({user:accounts.support._id,scopes:['support','safety']});
  await M.StaffAccess.create({user:accounts.ops._id,scopes:['operations']});
  await M.StaffAccess.create({user:accounts.supportNoMfa._id,scopes:['support']});
  await M.Branch.create({_id:branch,profile:oid(),branchCode:'test',timezone:'Asia/Kolkata',status:'active'});
  await M.Membership.create({branch,user:accounts.owner._id,roles:['owner'],status:'active'});
  async function cleared(applicant,kind,vehicle){
    const expiresAt=iso(1000000000);
    const review=await M.OperationsReview.create({applicant,kind,vehicle,status:'approved',details:{fixture:true},documentsUntil:expiresAt});
    await M.Evidence.create({owner:applicant,review:review._id,status:'clean',decision:'approved',expiresAt,docType:'fixture-doc'});
  }
  for(const v of [car,other]){
    await Vehicle.create({_id:v,branch,partner:accounts.owner._id,vehicleName:'Test',vehicleNumber:String(v),canonicalRegistration:String(v),
      vehicleType:'sedan',fuelType:'petrol',seatCapacity:4,luggageCapacity:2,categoryKey:'sedan',documentsUntil:iso(864000000),
      vehicleStatus:'active',adminApproval:'approved'});
    await cleared(accounts.owner._id,'vehicle',v);
    await M.ScheduleHead.create({resourceType:'vehicle',resourceId:v});
  }
  await cleared(accounts.owner._id,'commercial');
  const driver=await M.DriverProfile.create({user:accounts.pilot._id,status:'approved',documentsUntil:iso(864000000),verifiedPersonRef:'fixture'});
  await M.Membership.create({branch,user:accounts.pilot._id,roles:['driver'],status:'active'});
  await cleared(accounts.pilot._id,'driver');
  await M.ScheduleHead.create({resourceType:'driver',resourceId:driver._id});
  await M.Shift.create({driver:driver._id,branch,start:new Date(Date.now()-3600000),end:new Date(Date.now()+36000000),kind:'duty'});

  async function call(who,path,body,status=200,key=randomUUID()){
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{method:body?'POST':'GET',
      headers:{'x-forwarded-for':'127.0.0.'+(Object.keys(accounts).indexOf(who)+2),origin:process.env.CLIENT_URL,
        cookie:accounts[who].cookie,'content-type':'application/json','idempotency-key':key},
      body:body?JSON.stringify(body):undefined});
    const data=await r.json();
    assert.equal(r.status,status,path+' '+(data.code||''));
    return data;
  }
  const api=(who,path,...args)=>call(who,'v2/'+path,...args);
  const cmd=(who,b,name,fields={},status)=>api(who,'bookings/'+b.id+'/'+name,{expectedVersion:b.version,...fields},status);
  async function makeRide(vehicle){
    const pickupAt=Date.now()+3500;
    const q=await api('a','quotes',{...trip,vehicleId:vehicle,pickupAt:new Date(pickupAt).toISOString(),waitMinutes:1});
    const h=await api('a','holds',{quoteId:q.id});
    let ride=await api('a','bookings',{holdId:h.id});
    ride=await cmd('owner',ride,'accept');
    ride=await cmd('owner',ride,'assign',{driverId:driver.id});
    ride=await cmd('pilot',ride,'driver-accept');
    await sleep(Math.max(0,pickupAt-Date.now()+30));
    ride=await cmd('pilot',ride,'arrive');
    return {ride,totalPaise:q.totalPaise};
  }
  const wrong=pin=>pin==='000000'?'111111':'000000';
  async function exhaust(ride,pin){
    for(let i=0;i<3;i++)await cmd('pilot',ride,'start',{pin:wrong(pin)},403);
  }

  await t.test('C3 support-triggered PIN rotation',async()=>{
    let {ride,totalPaise}=await makeRide(car);
    const view=await api('a','bookings/'+ride.id);
    const pin1=view.pin;
    assert.match(pin1,/^\d{6}$/);
    assert.equal((await api('pilot','bookings/'+ride.id)).pin,undefined);
    await exhaust(ride,pin1);
    await cmd('pilot',ride,'start',{pin:pin1},409);
    const helpCase=await api('a','help/cases',{kind:'support',category:'PIN locked',booking:ride.id,message:'Driver is here, PIN locked'},201);
    assert.equal(helpCase.emergencyDispatch,false);
    const rotate=(who,caseId,version,status)=>api(who,'control/cases/'+caseId+'/rotate-pin',{version,reason:'identity verified with customer'},status);
    await rotate('ops',helpCase._id,helpCase.version,403);
    await rotate('supportNoMfa',helpCase._id,helpCase.version,403);
    await rotate('a',helpCase._id,helpCase.version,403);
    await rotate('support',oid(),0,404);
    const unlinked=await api('a','help/cases',{kind:'support',category:'General',message:'No booking'},201);
    assert.equal((await rotate('support',unlinked._id,unlinked.version,409)).code,'LINKED_CASE_REQUIRED');
    assert.equal((await rotate('support',helpCase._id,helpCase.version+9,409)).code,'CASE_CHANGED');
    const rotated=await rotate('support',helpCase._id,helpCase.version);
    assert.equal(rotated.rotated,true);
    assert.equal(rotated.pin,undefined);
    assert.ok(!Object.values(rotated).includes(pin1));
    const after=await api('a','bookings/'+ride.id);
    const pin2=after.pin;
    assert.match(pin2,/^\d{6}$/);
    assert.notEqual(pin2,pin1);
    assert.equal(after.pinLocked,false);
    ride={id:ride.id,version:after.version};
    // Replay and cooldown: same case version, fresh version, customer path.
    await rotate('support',helpCase._id,helpCase.version,409);
    const listed=await api('support','control/support?page=1');
    const freshVersion=listed.rows.find(r=>r._id===helpCase._id).version;
    assert.equal((await rotate('support',helpCase._id,freshVersion,409)).code,'RECOVERY_BLOCKED');
    await cmd('a',ride,'recover-pin',{},409);
    // Old PIN replay fails and re-exhausts attempts.
    await cmd('pilot',ride,'start',{pin:pin1},403);
    await cmd('pilot',ride,'start',{pin:wrong(pin2)},403);
    await cmd('pilot',ride,'start',{pin:wrong(pin2)},403);
    await cmd('a',ride,'recover-pin',{},409);
    assert.equal((await rotate('support',helpCase._id,freshVersion,409)).code,'RECOVERY_BLOCKED');
    // Past the cooldown the conservative support cap still applies, while
    // customer self-recovery remains available.
    await M.Assignment.updateOne({_id:after.assignmentId},{$set:{rotatedAt:new Date(Date.now()-360000)}});
    assert.equal((await rotate('support',helpCase._id,freshVersion,409)).code,'PIN_ROTATION_CAP');
    assert.equal(await M.AuditLog.countDocuments({action:/^case\.pin-rotate/}),1);
    ride=await cmd('a',ride,'recover-pin');
    const pin3=(await api('a','bookings/'+ride.id)).pin;
    assert.notEqual(pin3,pin2);
    ride=await cmd('pilot',ride,'start',{pin:pin3});
    await sleep(2100);
    const dropped=await cmd('pilot',ride,'drop',{evidence:'fixture drop'});
    assert.equal(dropped.returnConflict,undefined);
    assert.equal(await M.HelpCase.countDocuments({category:'return-conflict'}),0);
    ride=await cmd('pilot',dropped,'cash',{amountPaise:totalPaise});
    ride=await cmd('a',ride,'acknowledge-cash',{amountPaise:totalPaise});
    ride=await cmd('owner',ride,'complete');
    assert.equal(ride.state,'completed');
    await M.Commitment.updateMany({booking:ride.id},{$set:{end:new Date(Date.now()-1000)}});
  });

  await t.test('C2 late drop overlapping next commitment raises exception',async()=>{
    let {ride}=await makeRide(other);
    const pin=(await api('a','bookings/'+ride.id)).pin;
    ride=await cmd('pilot',ride,'start',{pin});
    await M.Commitment.create({resourceType:'vehicle',resourceId:other,booking:oid(),kind:'trip',state:'active',
      start:new Date(Date.now()+30000),end:new Date(Date.now()+3600000)});
    await sleep(2100);
    const dropped=await cmd('pilot',ride,'drop',{evidence:'fixture late drop'});
    assert.equal(dropped.returnConflict,true);
    assert.ok(dropped.exceptionCase);
    const exception=await M.HelpCase.findOne({category:'return-conflict',booking:ride.id});
    assert.equal(exception.priority,'high');
    assert.ok(await M.Outbox.exists({destination:'operations.return-conflict',target:ride.id}));
    const safety=await api('a','help/cases',{kind:'safety',category:'Incident',booking:ride.id,message:'Fixture incident'},201);
    assert.equal(safety.emergencyDispatch,false);
  });

  await t.test('D4 help event pagination caps history for customer and staff',async()=>{
    const events=Array.from({length:55},(_,i)=>({actor:accounts.a._id,at:new Date(),status:'open',
      internal:i%11===0,message:'m'+i}));
    const seeded=await M.HelpCase.create({owner:accounts.a._id,kind:'support',category:'pagination',
      priority:'normal',status:'open',events});
    const mine=await api('a','help/cases?page=1');
    const row=mine.rows.find(r=>r._id===String(seeded._id));
    assert.equal(row.events.length,20);
    assert.equal(row.eventsTotal,50);
    assert.equal(row.eventsMore,true);
    assert.equal(row.events.at(-1).message,'m54');
    assert.ok(row.events.every(e=>!['m0','m11','m22','m33','m44'].includes(e.message)));
    const pages=[];
    let before;
    do{
      const page=await api('a','help/cases/'+seeded._id+'/events?limit=20'+(before===undefined?'':'&before='+before));
      pages.unshift(page.events.map(e=>e.message));
      before=page.eventsMore?page.eventsBefore:undefined;
    }while(before!==undefined);
    const all=pages.flat();
    assert.equal(all.length,50);
    assert.equal(new Set(all).size,50);
    assert.equal(all[0],'m1');
    assert.equal(all.at(-1),'m54');
    await api('b','help/cases/'+seeded._id+'/events',null,404);
    const staffList=await api('support','control/support?page=1');
    const staffRow=staffList.rows.find(r=>r._id===String(seeded._id));
    assert.equal(staffRow.events.length,20);
    assert.equal(staffRow.eventsTotal,55);
    assert.equal(staffRow.eventsMore,true);
    const staffPage=await api('support','control/cases/'+seeded._id+'/events?limit=50');
    assert.equal(staffPage.events.length,50);
    assert.equal(staffPage.eventsTotal,55);
    const older=await api('support','control/cases/'+seeded._id+'/events?limit=50&before='+staffPage.eventsBefore);
    assert.deepEqual(older.events.map(e=>e.message),['m0','m1','m2','m3','m4']);
    await api('support','help/cases/'+seeded._id+'/events?limit=51',null,422);
  });

  await t.test('D4 essential safety/escalation notices bypass preferences',async()=>{
    await M.Outbox.updateMany({},{$set:{status:'delivered'}});
    await M.CustomerPrefs.create({owner:accounts.support._id,inApp:false});
    for(const destination of ['safety.open','support.escalated','case.reply']){
      await M.Outbox.create({event:randomUUID(),destination,target:'fixture',requestId:randomUUID(),
        recipients:[accounts.support._id]});
    }
    await jobs.deliver();
    const types=(await M.Notification.find({recipient:accounts.support._id}).select('type')).map(n=>n.type);
    assert.ok(types.includes('safety.open'));
    assert.ok(types.includes('support.escalated'));
    assert.ok(!types.includes('case.reply'));
  });

  await t.test('D4 escalation sweep only with configured target, exactly once',async()=>{
    const now=new Date(),past=new Date(Date.now()-60000),future=new Date(Date.now()+3600000);
    const seed=(kind,priority,status,targetAt)=>M.HelpCase.create({owner:accounts.a._id,kind,category:'esc',
      priority,status,targetAt,events:[{actor:accounts.a._id,at:now,status,message:'fixture'}]});
    const urgent=await seed('safety','urgent','open',past);
    const high=await seed('support','high','open',past);
    const acked=await seed('safety','urgent','acknowledged',past);
    const later=await seed('safety','urgent','open',future);
    const normal=await seed('support','normal','open',past);
    await M.Outbox.updateMany({},{$set:{status:'delivered'}});
    assert.equal(await jobs.escalate(now,{}),0);
    assert.equal((await M.HelpCase.findById(urgent._id)).status,'open');
    // Fixture config only: a configured supportSec in the published policy.
    assert.equal(await jobs.escalate(now,{supportSec:60}),2);
    assert.equal(await jobs.escalate(now,{supportSec:60}),0);
    assert.equal((await M.HelpCase.findById(urgent._id)).status,'escalated');
    assert.equal((await M.HelpCase.findById(high._id)).status,'escalated');
    assert.equal((await M.HelpCase.findById(acked._id)).status,'acknowledged');
    assert.equal((await M.HelpCase.findById(later._id)).status,'open');
    assert.equal((await M.HelpCase.findById(normal._id)).status,'open');
    assert.ok(await M.Outbox.exists({destination:'safety.escalated',target:String(urgent._id),status:'queued'}));
    assert.ok(await M.Outbox.exists({destination:'support.escalated',target:String(high._id),status:'queued'}));
    assert.equal(await M.AuditLog.countDocuments({action:'case.escalated'}),2);
  });

  await t.test('C5 operations collections are bounded with more flags',async()=>{
    await M.OperationsReview.insertMany(Array.from({length:35},()=>({applicant:accounts.owner._id,
      kind:'commercial',status:'pending',details:{fixture:true}})));
    const ops=await api('owner','operations');
    assert.equal(ops.reviews.length,30);
    assert.equal(ops.more.reviews,true);
    assert.equal(ops.more.fleet,false);
    assert.ok(ops.fleet.length<=500&&ops.calendar.length<=500&&ops.team.length<=500);
    for(const key of ['branches','staffList','bookings','ledger','team','calendar'])assert.equal(typeof ops.more[key],'boolean',key);
    const driverOps=await api('pilot','operations');
    assert.equal(typeof driverOps.more.assignments,'boolean');
    assert.ok(driverOps.assignments.length<=100);
  });

  await t.test('C1 first-publish fence and quote/hold semantics',async()=>{
    const {transaction}=require('../v2/transactions');
    const {fence}=require('../v2/policies');
    await transaction(s=>fence(s,'test1','test1'));
    await assert.rejects(transaction(s=>fence(s,'other','test1')),/STALE_POLICY/);
    await assert.rejects(transaction(s=>fence(s,'test1')),/STALE_POLICY/);
    const stale=await api('a','quotes',{...trip,vehicleId:car,pickupAt:iso(7200000)});
    assert.equal(stale.policyVersion,'test1');
    await M.PolicyRevision.create({revision:1,stage:'published',author:accounts.support._id,
      actor:accounts.support._id,policy:{...policy,version:'db-1'},reason:'fixture publish'});
    await api('a','holds',{quoteId:stale.id},409);
    const fresh=await api('a','quotes',{...trip,vehicleId:car,pickupAt:iso(7200000)});
    assert.equal(fresh.policyVersion,'db-1');
    await api('a','holds',{quoteId:fresh.id});
    assert.equal((await api('a','capabilities')).policyVersion,'db-1');
    await assert.rejects(transaction(s=>fence(s,'test1','test1')),/STALE_POLICY/);
    await transaction(s=>fence(s,'db-1','test1'));
  });
});
