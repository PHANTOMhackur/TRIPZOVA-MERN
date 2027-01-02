const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const mongoose=require('mongoose');
const {MongoMemoryReplSet}=require('mongodb-memory-server-core');
const M=require('../v2/models');
const {price}=require('../v2/pricing');
const {digest,secret}=require('../v2/core');
const User=require('../models/User');
const Vehicle=require('../models/Vehicle');
const jobs=require('../v2/jobs');
const oid=()=>new mongoose.Types.ObjectId();
const car=oid(),other=oid(),branch=oid();
const iso=delta=>new Date(Date.now()+delta).toISOString();
const rates={depot:'A',fixed:{'one_way:A>B':10000},minimumKm:5,perKm:1000,allowance:100,
  tolls:0,parking:0,additional:0,waitMinute:100,rental:{base:20000,minutes:60,meters:1000,extraKm:100,extraMinute:100}};
const policy={version:'test1',matrixVersion:'fixture',validUntil:iso(864000000),confirmation:'request',cashEnabled:true,
  quoteSec:120,holdSec:60,responseSec:30,contactSec:600,dutySec:43200,restSec:1800,turnaroundSec:60,
  commissionBps:1000,pinAttempts:3,cancellation:[{minSec:0,feePaise:500},{minSec:3600,feePaise:0}],
  rates:{[car]:rates,[other]:rates},routes:{'A>B':{seconds:2,meters:2000},'B>A':{seconds:10,meters:4000}}};
const trip={from:'A',to:'B',riders:2,bags:1,kind:'category',key:'sedan',timing:'scheduled',trip:'one_way',pickupAt:iso(7200000)};
test('directional rates, UTC offset, rental, minimum, return legs, immediate, capacity and fail closed',()=>{
  const v={_id:car,categoryKey:'sedan',seatCapacity:4,luggageCapacity:2};
  const t=Date.parse('2030-01-01T10:00:00Z');
  const calc=changes=>price({...policy,validUntil:'2031-01-01T00:00:00Z'},v,{...trip,pickupAt:'2030-01-02T00:00:00+05:30',...changes},t);
  assert.equal(calc({}).start.toISOString(),'2030-01-01T18:30:00.000Z');
  assert.equal(calc({waitMinutes:3}).totalPaise,10400);
  assert.equal(calc({from:'B',to:'A'}).totalPaise,5100);
  assert.equal(calc({trip:'round_trip',returnAt:'2030-01-01T19:00:00Z'}).totalPaise,6100);
  assert.equal(calc({trip:'rental',minutes:90}).totalPaise,23200);
  assert.equal(calc({timing:'immediate',pickupAt:undefined}).start.getTime(),t+90000);
  for(const input of [{to:'C'},{bags:4},{riders:6},{kind:'exact',key:'missing'},{pickupAt:'bad'}])assert.throws(()=>calc(input));
});
test('V2 inventory and lifecycle',{timeout:90000},async t=>{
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
  for(const [alias,role] of Object.entries({owner:'partner',outsider:'partner',a:'customer',b:'customer',pilot:'customer',admin:'admin'})){
    const user=await User.create({email:alias+'@example.invalid',password:'unused',firstName:'Test',lastName:alias,role,phoneVerified:true,
      phone:'91'+String(Object.keys(accounts).length+9000000000),partnerStatus:role==='partner'?'approved':'not_applicable'});
    accounts[alias]=user;
  }
  async function session(alias){
    const access=secret(),u=await User.findById(accounts[alias]._id);
    await M.Session.create({access:digest(access),refresh:secret(),user:u._id,authVersion:u.authVersion,accessUntil:iso(600000),expiresAt:iso(600000)});
    accounts[alias].cookie='tz_access='+access;
  }
  for(const alias in accounts)await session(alias);
  await M.StaffAccess.create({user:accounts.admin._id,scopes:['operations']});
  await M.Session.updateOne({user:accounts.admin._id},{$set:{staffUntil:iso(600000)}});
  await M.Branch.create({_id:branch,profile:oid(),branchCode:'test',timezone:'Asia/Kolkata',status:'active'});
  await M.Membership.create({branch,user:accounts.owner._id,roles:['owner'],status:'active'});
  for(const v of [car,other]){
    await Vehicle.create({_id:v,branch,partner:accounts.owner._id,vehicleName:'Test',vehicleNumber:String(v),canonicalRegistration:String(v),
      vehicleType:'sedan',fuelType:'petrol',seatCapacity:4,luggageCapacity:2,categoryKey:'sedan',documentsUntil:iso(864000000),
      vehicleStatus:'active',adminApproval:'approved'});
    for(const kind of ['commercial','vehicle']){
      const expiresAt=iso(1500000000)
      const review=await M.OperationsReview.create({applicant:accounts.owner._id,kind,vehicle:kind==='vehicle'?v:undefined,status:'approved',details:{fixture:true},documentsUntil:expiresAt})
      await M.Evidence.create({owner:accounts.owner._id,review:review._id,status:'clean',decision:'approved',expiresAt,docType:'fixture-doc'})
    }
    await M.ScheduleHead.create({resourceType:'vehicle',resourceId:v});
  }
  async function call(who,path,body,status=200,key=randomUUID()){
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{method:body?'POST':'GET',
      headers:{'x-forwarded-for':'127.0.0.'+(Object.keys(accounts).indexOf(who)+2),origin:process.env.CLIENT_URL,cookie:accounts[who].cookie,'content-type':'application/json','idempotency-key':key},
      body:body?JSON.stringify(body):undefined});
    const data=await r.json();
    assert.equal(r.status,status,path+' '+(data.code||''));
    return data;
  }
  const api=(who,path,...args)=>call(who,'v2/'+path,...args);
  async function raw(who,method,path,body={}){
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{method,
      headers:{'x-forwarded-for':'127.0.0.'+(Object.keys(accounts).indexOf(who)+2),origin:process.env.CLIENT_URL,cookie:accounts[who].cookie,'content-type':'application/json'},
      body:method==='GET'?undefined:JSON.stringify(body)});
    return {status:r.status,data:await r.json().catch(()=>({}))};
  }
  const quote=(who,v=car,changes={})=>api(who,'quotes',{...trip,vehicleId:v,...changes});
  const hold=(who,q,status)=>api(who,'holds',{quoteId:q.id},status);
  const book=(who,h,status)=>api(who,'bookings',{holdId:h.id},status);
  const cmd=(who,b,name,fields={},status,key)=>api(who,'bookings/'+b.id+'/'+name,{expectedVersion:b.version,...fields},status,key);
  const spec={branchId:branch,vehicleNumber:'GJ 01 A1234',vehicleName:'New',vehicleType:'sedan',fuelType:'diesel',seatCapacity:4,luggageCapacity:2,categoryKey:'sedan',modelKey:'test'};
  await api('a','partner/fleet',spec,403);
  await api('owner','partner/fleet',{...spec,branchId:oid()},403);
  await t.test('Pending partner can submit own review, not inventory',async()=>{
    await User.updateOne({_id:accounts.outsider._id},{partnerStatus:'pending'})
    const review=await api('outsider','operations/documents',{reference:'fixture pending',expiresAt:iso(60000)})
    assert.equal((await api('outsider','operations')).reviews[0]._id,review.id)
    await api('outsider','partner/fleet',spec,403)
    await api('a','evidence/review/'+review.id,null,403)
    await User.updateOne({_id:accounts.outsider._id},{partnerStatus:'approved'})
  })
  await t.test('Scoped contact reads and bounded intake',async()=>{
    await call('a','contact',null,403)
    await call('admin','contact',null,403)
    await call('a','contact',{name:'x'.repeat(101)},422)
  })
  await t.test('A2 capabilities shape and legacy writer fence in V2 mode',async()=>{
    const caps=await api('a','capabilities');
    assert.deepEqual({apiVersion:caps.apiVersion,inventoryMode:caps.inventoryMode,inventory:caps.inventory,
      policyVersion:caps.policyVersion,payments:caps.payments},
      {apiVersion:2,inventoryMode:'v2',inventory:true,policyVersion:'test1',payments:true});
    const id=oid();
    const legacyWrites=[
      ['POST','bookings'],['PUT','bookings/'+id+'/accept'],['PUT','bookings/'+id+'/reject'],
      ['PUT','bookings/'+id+'/complete'],['PUT','bookings/'+id+'/cancel'],['PUT','bookings/'+id],
      ['POST','partners/vehicles'],['PUT','partners/vehicles/'+id],
      ['PATCH','partners/vehicles/'+id+'/availability'],['DELETE','partners/vehicles/'+id],
      ['POST','partners/uploads/vehicle-image'],['PUT','partners/profile'],
      ['POST','vehicles'],['PUT','vehicles/'+id],['DELETE','vehicles/'+id],
      ['PUT','admin/bookings/'+id],['PUT','admin/vehicles/'+id],['POST','admin/users'],
      ['POST','users/profile'],['PATCH','users/'+id]
    ];
    for(const [method,path] of legacyWrites){
      const r=await raw('owner',method,path);
      assert.equal(r.status,409,method+' '+path);
      assert.equal(r.data.code,'USE_V2_INVENTORY',method+' '+path);
    }
    // Explicit allowlist (auth/contact) and legacy reads are not fenced.
    assert.notEqual((await raw('a','POST','auth/login',{email:'a@example.invalid',password:'wrong'})).status,409);
    assert.notEqual((await raw('a','POST','users/register',{email:'bad'})).status,409);
    assert.equal((await raw('a','POST','contact',{name:'x'.repeat(101)})).status,422);
    assert.notEqual((await raw('a','GET','vehicles/search')).status,409);
    assert.notEqual((await raw('a','GET','bookings/my')).status,409);
    assert.equal((await raw('a','POST','v2/no-such-route')).status,404);
  })
  await t.test('Admin category list limits new vehicles and keeps existing ones',async()=>{
    app.locals.bookingPolicy.vehicleCategories=[{key:'suv',label:'SUV',active:true},{key:'old',label:'Old',active:false}]
    try{
      for(const categoryKey of ['sedan','old'])await api('owner','partner/fleet',{...spec,vehicleNumber:'CATTEST1',categoryKey},422)
      const v=await api('owner','partner/fleet',{...spec,vehicleNumber:'CATTEST1',categoryKey:'suv'})
      assert.deepEqual((await api('owner','operations')).vehicleCategories,[{key:'suv',label:'SUV'}])
      assert.deepEqual((await api('a','catalog')).categories,[{key:'suv',label:'SUV'}])
      app.locals.bookingPolicy.vehicleCategories=[{key:'suv',label:'SUV',active:false},{key:'muv',label:'MUV',active:true}]
      const {branchId,vehicleNumber,...edit}=spec
      await api('owner','partner/fleet/'+v.id+'/edit',{...edit,categoryKey:'suv',expectedVersion:0})
      await api('owner','partner/fleet/'+v.id+'/edit',{...edit,categoryKey:'sedan',expectedVersion:1},422)
    }finally{delete app.locals.bookingPolicy.vehicleCategories}
  })
  await t.test('A car from the old site is completed in place, by its own partner only',async()=>{
    const old=await Vehicle.create({partner:accounts.owner._id,vehicleName:'Old',vehicleNumber:'GJ 05-OLD 77',vehicleType:'suv',fuelType:'diesel',
      seatCapacity:7,vehicleStatus:'active',adminApproval:'approved',availabilityStatus:'maintenance',vehiclePhotos:['https://example.invalid/a.jpg']})
    assert.deepEqual((await api('owner','operations')).oldCars.map(v=>v._id),[old.id])
    const moved=await api('owner','partner/fleet',{...spec,vehicleNumber:'GJ05OLD77'})
    assert.equal(moved.id,old.id)
    const now=await Vehicle.findById(old._id)
    assert.deepEqual([now.vehicleNumber,now.vehicleStatus,now.adminApproval,now.availabilityStatus,now.vehiclePhotos.length],['GJ05OLD77','pending','pending','available',1])
    assert.equal((await api('owner','operations')).oldCars.length,0)
    await api('owner','partner/fleet',{...spec,vehicleNumber:'GJ05OLD77'},409)
    await Vehicle.create({partner:accounts.outsider._id,vehicleName:'Theirs',vehicleNumber:'GJ05THEIRS',vehicleType:'suv',fuelType:'diesel',seatCapacity:7})
    await api('owner','partner/fleet',{...spec,vehicleNumber:'GJ05THEIRS'},409)
  })
  const added=await api('owner','partner/fleet',spec);
  await api('owner','partner/fleet',spec,409);
  await api('outsider','partner/fleet/'+added.id+'/archive',{expectedVersion:0},403);
  const invite=await api('owner','partner/staff',{branchId:branch,userId:accounts.outsider._id});
  await api('outsider','partner/staff/'+invite.id+'/join',{});
  await api('outsider','partner/fleet',spec,404);
  await api('owner','partner/staff/'+invite.id+'/revoke',{});
  async function cleared(applicant,kind,vehicle){
    const expiresAt=iso(1000000000)
    const review=await M.OperationsReview.create({applicant,kind,vehicle,status:'approved',details:{},documentsUntil:expiresAt})
    await M.Evidence.create({owner:applicant,review:review._id,status:'clean',decision:'approved',expiresAt,docType:'fixture-doc'})
  }
  await api('admin','partner/fleet/'+added.id+'/approve',{reason:'empty',expectedVersion:0,documentsUntil:iso(86400000)},409)
  await t.test('Photo ownership, moderation and single consumption',async()=>{
    const v=await api('owner','partner/fleet',{...spec,vehicleNumber:'TESTPHOTOS'})
    const asset=await M.PhotoStage.create({owner:accounts.outsider._id,vehicle:v.id,status:'approved',url:'https://res.cloudinary.com/fixture/image/upload/test.png',expiresAt:iso(60000)})
    const attach=(expectedVersion,status)=>api('owner','partner/fleet/'+v.id+'/photo',{photo:asset.id,expectedVersion},status)
    await attach(0,409)
    asset.owner=accounts.owner._id;asset.status='pending';await asset.save()
    await attach(0,409)
    asset.status='approved';await asset.save()
    await attach(0,200);await attach(1,409)
  })
  await cleared(accounts.owner._id,'vehicle',added.id)
  const approved=await api('admin','partner/fleet/'+added.id+'/approve',{reason:'fixture review',expectedVersion:0,documentsUntil:iso(86400000)});
  const serviceBlock=await api('owner','partner/blocks',{branchId:branch,vehicleId:added.id,kind:'maintenance',reason:'service',start:iso(60000),end:iso(120000)});
  await api('owner','partner/fleet/'+added.id+'/archive',{expectedVersion:approved.version},409);
  await api('owner','partner/blocks/'+serviceBlock.id+'/release',{reason:'done'});
  await api('owner','partner/fleet/'+added.id+'/archive',{expectedVersion:approved.version});
  assert.equal((await api('owner','operations')).fleet.find(v=>v._id===added.id).vehicleStatus,'inactive');
  await call('a','bookings',{},409);
  const offers=await api('a','offers?'+new URLSearchParams(trip));
  assert.equal(offers.items.length,2);
  assert.equal(offers.items[0].vehicleNumber,undefined);
  await t.test('Google HTTP offers, canonical quote, hold, conflict and booking',async()=>{
    const original=app.locals.bookingPolicy,network=global.fetch
    const plan={...trip,pickupAt:iso(172800000),fromPlaceId:'ChIJ_Pickup',toPlaceId:'ChIJ_Drop',stops:['middle'],stopIds:['ChIJ_Stop'],fromLabel:'forged'}
    app.locals.bookingPolicy={...original,rates:{...original.rates,[car]:{...rates,approved:true}},
      servicePoints:{[car]:{A:{placeId:'ChIJ_Pickup',address:'Depot'}}},
      serviceAreas:{[car]:[{lat:21,lng:72,radiusMeters:20000}]}}
    process.env.GOOGLE_PLACES_SERVER_KEY=process.env.GOOGLE_ROUTES_SERVER_KEY='fixture'
    global.fetch=async(url,opts)=>{
      if(url.startsWith('http://127.0.0.1:'))return network(url,opts)
      if(url.startsWith('https://routes.googleapis.com/'))return Response.json({routes:[{distanceMeters:3100,duration:'360s'}]})
      assert.ok(url.startsWith('https://places.googleapis.com/'))
      const id=url.split('/').pop()
      if(id==='outage')return new Response('',{status:503})
      return Response.json({id,formattedAddress:'Verified '+id,location:{latitude:id==='outside'?26:21,longitude:72},addressComponents:[{types:['country'],shortText:id==='foreign'?'US':'IN'}]})
    }
    try{
      const search=(toPlaceId,status)=>api('a','offers?'+new URLSearchParams({...plan,toPlaceId,stopIds:JSON.stringify(plan.stopIds)}),null,status)
      assert.equal((await search('outside')).reason,'OUTSIDE_SERVICE_AREA')
      await search('foreign',422)
      await search('outage',503)
      await api('a','quotes',{...plan,vehicleId:car,stopIds:[]},422)
      const offers=await search(plan.toPlaceId)
      assert.equal(offers.items.length,1)
      const q=await quote('a',car,plan)
      assert.equal(q.journey.fromLabel,'Verified ChIJ_Pickup')
      assert.equal(q.legs.length,2)
      assert.equal(q.totalPaise,offers.items[0].totalPaise)
      const rival=await quote('b',car,plan)
      const h=await hold('a',q)
      await hold('b',rival,409)
      const b=await book('a',h)
      assert.ok(b.id)
      await cmd('a',b,'cancel',{reason:'test complete',feePaise:0})
    }finally{global.fetch=network;app.locals.bookingPolicy=original;delete process.env.GOOGLE_PLACES_SERVER_KEY;delete process.env.GOOGLE_ROUTES_SERVER_KEY}
  })
  const {transaction}=require('../v2/transactions');
  let tries=0;
  await transaction(async s=>{
    await M.AuditLog.create([{actor:accounts.a._id,action:'retry',target:'test',requestId:'retry'}],{session:s});
    if(++tries===1){
      const transient=new mongoose.mongo.MongoServerError({message:'fixture'});
      transient.addErrorLabel('TransientTransactionError');
      throw transient;
    }
  });
  assert.equal(tries,2);
  assert.equal(await M.AuditLog.countDocuments({action:'retry'}),1);
  const old=await require('../models/Booking').create({customer:accounts.a._id,vehicle:car,serviceType:'ride',serviceName:'legacy',
    bookingNumber:'legacy',travelDate:iso(300000),bookingStatus:'confirmed'});
  await api('a','quotes',{...trip,vehicleId:car},409);
  old.bookingStatus='cancelled';await old.save();

  for(const bad of ['distanceKm','commission','amount'])await api('a','quotes',{...trip,vehicleId:car,[bad]:1},422);
  const a=await quote('a'),b=await quote('b');
  await assert.rejects(M.Quote.updateOne({_id:a.id},{$set:{totalPaise:1}}),/Immutable quote/);
  const race=await Promise.allSettled([hold('a',a),hold('b',b)]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  assert.match(race.find(r=>r.reason).reason.message,/OCCUPIED/);
  const winner=race[0].value?'a':'b',loser=winner==='a'?'b':'a';
  let booking=await book(winner,race.find(r=>r.value).value);
  await api(loser,'bookings/'+booking.id,null,403);
  await cmd(winner,booking,'accept',{},403);
  await cmd('owner',booking,'complete',{},409);
  const key=randomUUID();
  const accepted=await cmd('owner',booking,'accept',{},200,key);
  assert.deepEqual(await cmd('owner',booking,'accept',{},200,key),accepted);
  const second=await cmd('owner',await book(loser,await hold(loser,await quote(loser,other))),'accept');
  const proposed=await cmd('owner',accepted,'replacements',{vehicleId:other,reason:'repair'});
  await cmd(winner,proposed,'approve',{proposalId:proposed.proposalId},409);
  assert.equal((await api(winner,'bookings/'+booking.id)).vehicle,String(car));
  booking=await cmd(winner,proposed,'decline',{proposalId:proposed.proposalId});
  const d=await api('owner','drivers',{branchId:branch,userId:accounts.pilot._id});
  await api('pilot','drivers/'+d.id+'/join',{branchId:branch});
  await cleared(accounts.pilot._id,'driver')
  await api('admin','drivers/'+d.id+'/approve',{reason:'fixture review',expectedVersion:0,branchId:branch,verifiedPersonRef:'person',documentsUntil:iso(864000000)});
  await session('pilot');
  await api('pilot','shifts',{branchId:branch,start:iso(-60000),end:iso(36000000)});
  await api('pilot','shifts',{branchId:branch,start:iso(10000),end:iso(30000)},409);
  await api('pilot','operations/documents',{reference:'test review',expiresAt:iso(86400000)});
  assert.equal((await api('pilot','operations')).reviews[0].status,'pending');
  const assigned=await Promise.allSettled([booking,second].map(row=>cmd('owner',row,'assign',{driverId:d.id})));
  assert.equal(assigned.filter(r=>r.value).length,1);
  assert.match(assigned.find(r=>r.reason).reason.message,/OCCUPIED/);
  for(const [i,row] of [booking,second].entries()){
    const actor=i?loser:winner;
    const current=assigned[i].value||row;
    const view=await api(actor,'bookings/'+row.id);
    assert.equal(view.driver,undefined);
    await cmd(actor,current,'cancel',{reason:'plans',feePaise:0});
  }
  const stale=await quote('a');
  await M.Quote.collection.updateOne({_id:new mongoose.Types.ObjectId(stale.id)},{$set:{expiresAt:new Date(0)}});
  await hold('a',stale,409);
  const h=await hold('a',await quote('a'));
  await jobs.expire(new Date(Date.now()+200000));
  await book('a',h,409);
  const pending=await book('a',await hold('a',await quote('a')));
  await jobs.expire(new Date(Date.now()+200000));
  assert.equal((await api('a','bookings/'+pending.id)).state,'expired');
  const original=await cmd('owner',await book('a',await hold('a',await quote('a'))),'accept');
  const change=await cmd('a',original,'changes',{pickupAt:iso(10800000),reason:'flight delay'});
  const changed=await cmd('a',change,'approve',{proposalId:change.proposalId});
  const offer=await cmd('owner',changed,'replacements',{vehicleId:other,reason:'repair'});
  await cmd('a',offer,'approve',{proposalId:offer.proposalId});
  assert.equal((await api('a','bookings/'+original.id)).vehicle,String(other));
  const startTime=Date.now()+3500;
  const live=await quote('a',car,{pickupAt:new Date(startTime).toISOString(),waitMinutes:1});
  let ride=await book('a',await hold('a',live));
  ride=await cmd('owner',ride,'accept');
  ride=await cmd('owner',ride,'assign',{driverId:d.id});
  await cmd('outsider',ride,'assign',{driverId:d.id},403);
  ride=await cmd('owner',ride,'assign',{driverId:d.id});
  ride=await cmd('pilot',ride,'driver-accept');
  const driverView=await api('pilot','bookings/'+ride.id);
  assert.equal(driverView.pin,undefined);
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,startTime-Date.now()+20)));
  ride=await cmd('pilot',ride,'arrive');
  const pickup=await api('a','bookings/'+ride.id);
  assert.ok(pickup.driver.phone);
  assert.match(pickup.pin,/^\d{6}$/);
  await cmd('pilot',ride,'start',{pin:pickup.pin==='000000'?'111111':'000000'},403);
  for(let i=0;i<2;i++)await cmd('pilot',ride,'start',{pin:pickup.pin==='000000'?'111111':'000000'},403)
  await cmd('pilot',ride,'start',{pin:pickup.pin},409)
  await cmd('pilot',ride,'recover-pin',{},403)
  ride=await cmd('a',ride,'recover-pin')
  const rotated=await api('a','bookings/'+ride.id)
  assert.notEqual(rotated.pin,pickup.pin)
  await cmd('a',ride,'recover-pin',{},409)
  ride=await cmd('pilot',ride,'start',{pin:rotated.pin});
  await cmd('a',ride,'cancel',{reason:'late',feePaise:500},409);
  await new Promise(resolve=>setTimeout(resolve,2050));
  await M.Commitment.updateMany({booking:ride.id,state:'active'},{$set:{end:new Date(Date.now()-1)}})
  ride=await cmd('pilot',ride,'drop',{evidence:'fixture drop'});
  assert.equal(await M.Commitment.countDocuments({booking:ride.id,state:'active',end:{$gt:new Date()}}),2)
  ride=await cmd('pilot',ride,'cash',{amountPaise:live.totalPaise});
  ride=await cmd('a',ride,'acknowledge-cash',{amountPaise:live.totalPaise});
  const finalKey=randomUUID();
  const done=await cmd('owner',ride,'complete',{},200,finalKey);
  assert.ok((await api('owner','operations')).ledger.some(l=>l.booking===ride.id&&l.kind==='net_pending'&&l.amountPaise===-1020));
  assert.equal(done.state,'completed');
  const historical=await api('pilot','bookings/'+done.id)
  assert.deepEqual(Object.keys(historical).sort(),['bookingNumber','completedAt','id','state'])
  await api('b','bookings/'+done.id,null,403)
  assert.deepEqual(await cmd('owner',ride,'complete',{},200,finalKey),done);
  assert.equal(await M.Posting.countDocuments({booking:ride.id,kind:'commission'}),1);
  assert.equal((await M.Posting.findOne({booking:ride.id,kind:'net_pending'})).amountPaise,-1020);
  const block={vehicleId:car,branchId:branch,kind:'maintenance',start:iso(14500000),end:iso(15000000),reason:'test'};
  const offline=await api('owner','partner/blocks',{...block,kind:'offline'});
  await api('owner','partner/blocks',block,409);
  await api('owner','partner/blocks/'+offline.id+'/release',{reason:'released'});
  const blocked=await api('owner','partner/blocks',block);
  await hold('a',await quote('a',car,{pickupAt:iso(14600000)}),409);
  await api('owner','partner/blocks/'+blocked.id+'/release',{reason:'fixed'});
  const recover=await cmd('owner',await book('a',await hold('a',await quote('a',car,{pickupAt:iso(14600000)}))),'accept');
  await cmd('owner',recover,'assign',{driverId:d.id});
  await jobs.expire(new Date(Date.now()+60000));
  assert.equal((await api('a','bookings/'+recover.id)).state,'confirmed');
  const quick=await cmd('owner',await book('a',await hold('a',await quote('a',car,{pickupAt:iso(900000)}))),'accept');
  const preview=await api('a','bookings/'+quick.id+'/cancellation-preview');
  assert.equal(preview.feePaise,500);
  await cmd('a',quick,'cancel',{reason:'changed',feePaise:0},409);
  await cmd('a',quick,'cancel',{reason:'changed',feePaise:500});
  const declined=await book('a',await hold('a',await quote('a',car,{pickupAt:iso(900000)})));
  await cmd('owner',declined,'reject',{reason:'unavailable'});
  app.locals.bookingPolicy.allowPickupCash=true;
  const pickupTime=Date.now()+300000;
  let advance=await book('a',await hold('a',await quote('a',car,{pickupAt:new Date(pickupTime).toISOString(),waitMinutes:1})));
  advance=await cmd('owner',advance,'accept');
  advance=await cmd('owner',advance,'assign',{driverId:d.id});
  advance=await cmd('pilot',advance,'driver-accept');
  const clock=t.mock.method(Date,"now",()=>pickupTime+20);
  advance=await cmd('pilot',advance,'arrive');
  clock.mock.restore();
  advance=await cmd('pilot',advance,'cash',{amountPaise:2000});
  advance=await cmd('a',advance,'acknowledge-cash',{amountPaise:2000});
  await cmd('owner',advance,'cancel',{reason:'car failed'});
  assert.equal((await M.Posting.findOne({booking:advance.id,kind:'refund_due'})).amountPaise,2000);
  const retry=await M.Outbox.findOne({status:'queued'});
  const originalUpdate=M.Notification.updateOne;
  let interrupted=false;
  const stub=t.mock.method(M.Notification,'updateOne',function(filter,...rest){
    if(filter.event===retry.event && !interrupted){interrupted=true;throw Error('fixture interruption');}
    return originalUpdate.call(this,filter,...rest);
  });
  await jobs.deliver();
  stub.mock.restore();
  assert.ok(interrupted);
  assert.equal((await M.Outbox.findById(retry._id)).attempts,1);
  await M.Outbox.updateOne({_id:retry._id},{$set:{nextRun:new Date(0)}});
  await jobs.deliver();
  assert.equal((await M.Outbox.findById(retry._id)).status,'delivered');
  const count=await M.Notification.countDocuments();assert.ok(count);
  await jobs.deliver();assert.equal(await M.Notification.countDocuments(),count);
  await require('./phase5b.cjs')({t,api,accounts,session,app,server,policy,done,car,quote,hold,book,cmd,trip,iso});
  await require('./phase5c.cjs')({t,api,accounts,session,done,car,other,trip,iso,quote,book,hold,cmd,app});
});

test('server Routes adapter maps approved place IDs, rejects unknown distance and never uses browser credentials',async()=>{
  const {resolveRoutes}=require('../v2/routes');
  const config={googlePairs:['A>B'],placeIds:{A:'place-a',B:'place-b'},routeLifetimeSec:600};
  const matrix=await resolveRoutes(config,'fixture',async(url,options)=>{
    assert.equal(JSON.parse(options.body).origin.placeId,'place-a');
    assert.equal(options.headers['X-Goog-Api-Key'],'fixture');
    return Response.json({routes:[{distanceMeters:2000,duration:'123.1s'}]});
  });
  assert.deepEqual(matrix.routes['A>B'],{meters:2000,seconds:124});
  await assert.rejects(resolveRoutes(config,null),/ROUTING_CONFIG/);
  await assert.rejects(resolveRoutes(config,'fixture',async()=>Response.json({routes:[]})),/ROUTING_UNAVAILABLE/);
});
