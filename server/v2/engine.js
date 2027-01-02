const express=require('express');
const {createHmac,randomUUID,timingSafeEqual}=require('node:crypto');
const {Types}=require('mongoose');
const Booking=require('../models/Booking');
const User=require('../models/User');
const M=require('./models');
const {price,policy,id,integer,date,check}=require('./pricing');
const owner=require('./ownerPolicy');
const I=require('./inventory');
const {command,updateVersion,reserve}=require('./transactions');
const {authenticate:identify,authorize}=require('./session');
const authenticate=(req,res,next)=>identify(req,res,async()=>{
  try{
    if(req.user.role==='admin'){
      await require('./staff').access(req,'operations',req.method==='POST')
      if(req.method==='GET')await M.AuditLog.create({actor:req.user._id,action:'read.inventory',target:req.route.path,requestId:req.id})
    }
    next()
  }catch(e){next(e)}
});

const router=express.Router();
const products=require('./products');
const customers=['customer','traveller'],partner=['partner'],admin=['admin'],drivers=['driver'];
const participants=[...customers,...partner,...admin];
const open=['requested','confirmed','assigned','arrived'];
const plain=x=>typeof x==='string' && x.trim() && x.length<=300;
const same=(a,b)=>String(a)===String(b);
const get=async (model,filter,s)=>{
  const row=await model.findOne(filter).session(s);
  check(row,'NOT_FOUND',404);
  return row;
};
const create=async (model,data,s)=>(await model.create([data],{session:s}))[0];
const result=(row,more={})=>({id:String(row._id),version:row.version,...more});
const pin=a=>String(createHmac('sha256',process.env.JWT_SECRET).update('pickup:'+a._id+(a.pinEpoch?':'+a.pinEpoch:'')).digest().readUInt32BE()%1000000).padStart(6,'0');
function shape(x,keys){
  check(x && Object.getPrototypeOf(x)===Object.prototype && Object.keys(x).every(k=>keys.split(' ').includes(k)));
  for(const [k,v] of Object.entries(x)){
    if(k==='stops')check(Array.isArray(v)&&v.length<=8&&v.every(plain));
    else if(k==='fromPlaceId'||k==='toPlaceId')check(require('./serviceRoutes').validId(v))
    else if(k==='stopIds')check(Array.isArray(v)&&Array.isArray(x.stops)&&v.length===x.stops.length&&v.length<=8&&v.every(i=>i===null||require('./serviceRoutes').validId(i)))
    else if(k.endsWith('Id'))check(id(v));
    else if(k==='expectedVersion')check(integer(v));
    else if(/(Lat|Lng)$/.test(k))check(Number.isFinite(v));
    else if(typeof v==='string')check(plain(v));
    else check(integer(v));
  }
}
function scoped(user,b){
  if(user.role==='admin')return;
  authorize(user,participants,user.role==='partner'?b.partner:b.customer);
}
async function staff(s,u,branch){
  check(await M.Branch.exists({_id:branch,status:'active'}).session(s) &&
    await M.Membership.exists({user:u._id,branch,status:'active',roles:{$in:['owner','manager','dispatcher']}}).session(s),'BRANCH_DENIED',403);
}
function post(path,roles,keys,work){
  router.post(path,authenticate,async(req,res)=>{
    const intake=path==='/operations/documents'&&req.user.role==='partner'&&['pending','rejected'].includes(req.user.partnerStatus)&&req.user.accountStatus==='active'
    if(!intake)authorize(req.user,roles);
    if(req.user.role==='admin'&&path.startsWith('/bookings/'))check(path.endsWith('/cancel')&&plain(req.body.reason),'ADMIN_REASON_REQUIRED',403);
    if(req.user.role==='admin')check(plain(req.body.reason),'ADMIN_REASON_REQUIRED',422)
    shape(req.body,keys+(req.user.role==='admin'?' reason':''));
    for(const value of Object.values(req.params))check(id(value));
    let p=policy(req.bookingPolicy);
    const key=req.get('Idempotency-Key'),requestId=req.id,u=req.user,x=req.body;
    const payload={...x};
    let refreshed
    if(path.endsWith('/changes')||path.endsWith('/replacements')){
      const b=await get(Booking,{_id:req.params.id,activeQuote:{$exists:true}},null)
      scoped(u,b)
      if(u.role==='partner')await staff(null,u,b.branch)
      check(b.version===x.expectedVersion,'VERSION_CONFLICT',409)
      const q=await get(M.Quote,{_id:b.activeQuote},null)
      const j=q.journey
      if(j.fromPlaceId||j.toPlaceId||j.stopIds){
        check((!x.from||x.from===j.from)&&(!x.to||x.to===j.to),'ADDRESS_MISMATCH',422)
        const vehicle=path.endsWith('/replacements')?x.vehicleId:String(b.vehicle)
        const resolved=await require('./serviceRoutes').resolveJourney(p,vehicle,j)
        p=resolved.policy
        refreshed={quote:q._id,input:resolved.input}
      }
    }
    if(path==='/quotes'&&!x.tourId){
      check(id(x.vehicleId))
      const resolved=await require('./serviceRoutes').resolveJourney(p,x.vehicleId,x)
      p=resolved.policy
      for(const field of Object.keys(x))if(!Object.hasOwn(resolved.input,field))delete x[field]
      Object.assign(x,resolved.input)
    }
    if(payload.pin!==undefined)payload.pin=createHmac('sha256',process.env.JWT_SECRET).update('attempt:'+String(payload.pin)).digest('hex');
    const response=await command({actor:u._id,operation:req.path,key,payload,requestId},async s=>{
      if(['/quotes','/holds','/bookings'].includes(path)||path.endsWith('/approve')||path.endsWith('/changes')||path.endsWith('/replacements'))await require('./policies').fence(s,p.version,req.app.locals.bookingPolicy?.version)
      return work({s,x,p,key,u,requestId,param:req.params.id,refreshed})
    });
    res.status(response.denied?403:200).json(response);
  });
}
const journey='from to stops trip timing pickupAt returnAt minutes waitMinutes riders bags kind key fromLabel toLabel fromState toState fromLat fromLng toLat toLng fromPlaceId toPlaceId stopIds';
function quoteView(q){
  return result(q,{tour:q.terms.tour,cashEnabled:q.terms.cashEnabled===true,confirmation:q.terms.confirmation,cancellation:q.terms.cancellation,
    cancellationRule:q.terms.cancellationRule,ownerPolicyVersion:q.terms.ownerPolicy?.version,fare:q.terms.fare,
    journey:q.journey,legs:q.legs,breakdown:q.breakdown,totalPaise:q.totalPaise,currency:q.currency,
    expiresAt:q.expiresAt,meters:q.meters,seconds:q.seconds,policyVersion:q.policyVersion});
}
post('/quotes',customers,'vehicleId tourId coupon '+journey,async({x,p,u,s,key})=>{
  const {vehicleId,coupon,tourId,...input}=x;
  check(id(vehicleId));
  const v=await I.vehicle(s,vehicleId);
  if(tourId)check(!coupon&&Object.keys(input).every(k=>['pickupAt','riders','bags'].includes(k)))
  const data=tourId?await products.quoteTour(p,v,x,s):price(p,v,input)
  if(coupon)await products.discount(data,coupon,u._id,s)
  await I.eligible(s,data);
  if(data.terms.ownerPolicy){
    // Tranche 4: Surat invite-only gate, settlement restriction on new
    // bookings, and per-partner commission agreement snapshot.
    const ops=require('./ownerOps');
    await ops.assertLaunchAllowed(s,{partner:v.partner,branch:v.branch,policy:data.terms.ownerPolicy});
    await ops.assertPartnerNotRestricted(s,v.partner);
    await ops.snapshotCommission(s,v.partner,data);
    await ops.recordLaunchEvent(s,{kind:'attempt',dedupeKey:'quote:'+key,target:String(v.partner)});
  }
  return quoteView(await create(M.Quote,{...data,customer:u._id,requestKey:key},s));
});
function fresh(q,p){
  check(q.expiresAt>new Date() && q.policyVersion===p.version && q.routeEvidence===p.matrixVersion,'QUOTE_EXPIRED',409);
}
post('/holds',customers,'quoteId',async({x,u,s,key,p})=>{
  check(id(x.quoteId));
  const q=await get(M.Quote,{_id:x.quoteId,customer:u._id,sourceBooking:null},s);
  fresh(q,p);
  await products.lockTour(q,s);
  await I.eligible(s,q);
  const resources=[I.resource('vehicle',q.vehicle)];
  const expiresAt=new Date(Math.min(+q.expiresAt,Date.now()+p.holdSec*1000));
  const h=await create(M.Hold,{owner:u._id,quote:q._id,requestKey:key,resources,expiresAt},s);
  await reserve(s,resources,{start:q.start,end:q.end,hold:h._id,expiresAt});
  return result(h,{expiresAt});
});
function apply(b,q){
  const j=q.journey;
  Object.assign(b,{activeQuote:q._id,vehicle:q.vehicle,pickup:j.fromLabel||j.from,drop:j.toLabel||j.to,pickupAt:new Date(j.pickupAt),
    travelDate:new Date(j.pickupAt),returnDate:j.returnAt?new Date(j.returnAt):null,guests:j.riders,
    serviceName:j.trip,tripType:j.trip==='round_trip'?'round_trip':'one_way',duePaise:q.totalPaise});
}
async function event(s,b,u,type,requestId,reason){
  await create(M.BookingEvent,{actor:u._id,booking:b._id,sequence:b.version,version:b.version,type,requestId,evidence:reason?[reason]:[]},s);
}
// Everything the customer has actually paid: acknowledged cash + captured online.
const received=b=>(b.collectedPaise||0)+(b.onlinePaidPaise||0);
async function postMoney(s,b,kind,amountPaise){
  check(Number.isSafeInteger(amountPaise));
  await create(M.Posting,{booking:b._id,partner:b.partner,sequence:b.version,kind,amountPaise},s);
}
post('/bookings',customers,'holdId forWhom passengerName passengerPhone contactConsent instructions requirements notes',async({x,s,p,u,requestId})=>{
  check(id(x.holdId));
  const h=await M.Hold.findOneAndUpdate({_id:x.holdId,owner:u._id,status:'held',expiresAt:{$gt:new Date()}},
    {$set:{status:'confirmed'}},{session:s});
  check(h,'HOLD_EXPIRED',409);
  const q=await get(M.Quote,{_id:h.quote,customer:u._id},s);
  fresh(q,p);
  await products.lockTour(q,s);
  await I.eligible(s,q);
  await I.fence(s,[I.resource('vehicle',q.vehicle)]);
  const instant=q.terms.confirmation==='instant';
  const b=new Booking({bookingNumber:'TZ-'+randomUUID(),customer:u._id,partner:q.partner,branch:q.branch,
    holdId:h._id,quoteId:q._id,quoteSnapshot:quoteView(q),policySnapshot:q.terms,serviceType:q.terms.tour?'tour':'ride',
    state:instant?'confirmed':'requested',bookingStatus:instant?'confirmed':'pending',
    dispatchDue:new Date(Math.min(+q.start,Date.now()+p.responseSec*1000)),paymentMethod:'cash'});
  apply(b,q);
  const locked=await M.Commitment.updateOne({hold:h._id,state:'held',expiresAt:{$gt:new Date()}},
    {$set:{booking:b._id,state:'active',kind:'trip'},$unset:{expiresAt:1}},{session:s});
  check(locked.matchedCount,'HOLD_EXPIRED',409);
  if(q.terms.tour)b.serviceName=q.terms.tour.title
  await products.redeem(s,b,q)
  await create(M.Passenger,{booking:b._id,...products.passenger(x,u)},s)
  await b.save({session:s});
  await event(s,b,u,b.state,requestId);
  await postMoney(s,b,'fare',q.terms.discount?.gross??b.duePaise);
  if(q.terms.discount)await postMoney(s,b,'discount',-q.terms.discount.amount)
  return result(b,{state:b.state,bookingNumber:b.bookingNumber,recipients:[u._id,b.partner]});
});

function action(name,roles,states,keys,handler){
  post('/bookings/:id/'+name,roles,'expectedVersion '+keys,async ctx=>{
    const {u,param,s,x,requestId}=ctx;
    const b=await get(Booking,{_id:param,activeQuote:{$exists:true}},s);
    if(u.role==='partner'&&['assign','accept','reject','return-ready','return-delay'].includes(name))await dispatchAccess(s,u,b);
    else if(u.role!=='driver')scoped(u,b);
    if(u.role==='partner')await staff(s,u,b.branch);
    check(b.version===x.expectedVersion,'VERSION_CONFLICT',409);
    check(states.includes(b.state),'ILLEGAL_STATE',409);
    if(b.state==='requested')check(b.dispatchDue>new Date(),'REQUEST_EXPIRED',409);
    const q=await get(M.Quote,{_id:b.activeQuote},s);
    const a=b.assignmentId?await get(M.Assignment,{_id:b.assignmentId,active:true},s):null;
    const d=a?await get(M.DriverProfile,{_id:a.driver},s):null;
    if(u.role==='driver'){
      check(d?.user.equals(u._id),'FORBIDDEN',403);
      await I.driver(s,d._id,b.branch,new Date());
    }
    b.version++;
    const more=await handler({...ctx,b,q,a,d})||{};
    if(more.denied)return {id:param,denied:true,recipients:[]};
    b.bookingStatus=({requested:'pending',rejected:'rejected',cancelled:'cancelled',completed:'completed'})[b.state]||'confirmed';
    b.$where={version:x.expectedVersion};
    await b.save({session:s});
    await event(s,b,u,name,requestId,x.reason);
    return result(b,{state:b.state,...more,recipients:[b.customer,b.partner,d?.user,more.driverUser].filter(Boolean)});
  });
}
action('accept',partner,['requested'],'',async({s,b,q})=>{
  await I.eligible(s,q);b.state='confirmed';
});
function fee(b,u,now=Date.now(),exemption=null){
  if(!customers.includes(u.role)||b.state==='requested')return 0;
  const sec=Math.max(0,(b.pickupAt-now)/1000);
  // Owner-policy snapshots use free >=6h, then up to 10% capped at Rs100
  // subject to documented review; legacy snapshots keep their fixed tiers.
  if(b.policySnapshot.ownerPolicy)
    return owner.cancellationFee(b.policySnapshot.ownerPolicy,
      {farePaise:b.duePaise,secondsBeforePickup:sec,confirmed:true,exemption}).feePaise;
  return Math.min(b.duePaise,b.policySnapshot.cancellation.filter(t=>sec>=t.minSec).at(-1).feePaise);
}
router.get('/bookings/:id/cancellation-preview',authenticate,async(req,res)=>{
  check(id(req.params.id));
  const b=await get(Booking,{_id:req.params.id,activeQuote:{$exists:true}},null);
  scoped(req.user,b);if(req.user.role==='partner')await staff(null,req.user,b.branch);
  check(open.includes(b.state),'ILLEGAL_STATE',409);
  const exemption=b.policySnapshot.ownerPolicy
    ?await require('./ownerOps').approvedExemption(null,b._id):null;
  const feePaise=fee(b,req.user,Date.now(),exemption);
  const rule=b.policySnapshot.ownerPolicy?owner.cancellationFee(b.policySnapshot.ownerPolicy,
    {farePaise:b.duePaise,secondsBeforePickup:Math.max(0,(b.pickupAt-Date.now())/1000),
     confirmed:b.state!=='requested',exemption}):null;
  res.json({version:b.version,feePaise,refundPaise:Math.max(0,received(b)-feePaise),
    ...(rule?{reviewRequired:rule.reviewRequired,free:rule.free,
      freeBeforeSec:b.policySnapshot.ownerPolicy.cancellation.freeBeforeSec}:{})});
});
for(const name of ['reject','cancel']){
  action(name,name==='reject'?partner:participants,name==='reject'?['requested']:open,'reason feePaise',async({s,b,x,u})=>{
    check(plain(x.reason));
    const exemption=name==='cancel'&&b.policySnapshot.ownerPolicy
      ?await require('./ownerOps').approvedExemption(s,b._id):null;
    const amount=fee(b,u,Date.now(),exemption);
    if(customers.includes(u.role))check(amount===x.feePaise,'REVIEW_FEE',409);
    b.state=name==='reject'?'rejected':'cancelled';
    b.cancelledReason=x.reason;
    await products.reverse(s,b)
    await I.release(s,b);
    await postMoney(s,b,'adjustment',amount-b.duePaise);
    b.duePaise=amount;
    if(received(b)>amount)await postMoney(s,b,'refund_due',received(b)-amount);
    return {feePaise:amount};
  });
}

action('assign',partner,['confirmed','assigned'],'driverId',async({s,b,q,p,x})=>{
  check(id(x.driverId));
  check(q.finish>new Date(),'TRIP_ELAPSED',409);
  await I.eligible(s,q);
  const r=I.resource('driver',x.driverId);
  await I.fence(s,[r]);
  const d=await I.duty(s,x.driverId,{...q.toObject?.()??q,branch:q.branch,start:q.start,end:q.end,booking:b._id},p);
  await I.release(s,b,true);
  await I.occupy(s,r,q,b);
  const a=await create(M.Assignment,{booking:b._id,leg:0,driver:d._id,vehicle:b.vehicle,
    generation:b.version,active:true,state:'offered',attempts:0,deadline:new Date(Math.min(+q.finish,Date.now()+p.responseSec*1000))},s);
  b.assignmentId=a._id;b.state='assigned';
  return {assignmentId:a._id,driverUser:d.user};
});
action('driver-decline',drivers,['assigned'],'reason',async({s,b,a,x})=>{
  check(plain(x.reason)&&a.state==='offered','ILLEGAL_STATE',409);
  await I.release(s,b,true);
  b.state='confirmed';
});
action('driver-accept',drivers,['assigned'],'',async({a,b,s,q,p})=>{
  check(a.state==='offered'&&a.deadline>new Date(),'OFFER_EXPIRED',409);
  await I.duty(s,a.driver,{branch:q.branch,start:q.start,end:q.end,booking:b._id},p);
  a.state='accepted';await a.save({session:s});
});
action('arrive',drivers,['assigned'],'',async({a,b,s,q,p})=>{
  check(a.state==='accepted'&&Date.now()>=q.start&&Date.now()<q.finish,'NOT_DUE',409);
  await I.duty(s,a.driver,{branch:q.branch,start:q.start,end:q.end,booking:b._id},p);
  b.state='arrived';b.arrivedAt=new Date();
});
// PIN rotation shared by customer recovery and the audited support trigger
// (C3, help.js). The PIN itself is derived, never stored or returned here;
// only the customer can read the new PIN from their own session. Rotation
// requires exhausted attempts and honours the existing 5-minute cooldown.
// The conditional update on the observed attempts/epoch makes concurrent
// rotate/start/recover attempts single-winner.
const PIN_ROTATION_COOLDOWN_MS=300000;
async function rotatePin(s,a,p,q,beforeRotate){
  check(a&&a.attempts>=p.pinAttempts&&Date.now()<q.finish&&(!a.rotatedAt||Date.now()-a.rotatedAt.getTime()>=PIN_ROTATION_COOLDOWN_MS),'RECOVERY_BLOCKED',409)
  if(beforeRotate)await beforeRotate()
  const update=await M.Assignment.updateOne({_id:a._id,active:true,attempts:a.attempts,pinEpoch:a.pinEpoch??{$exists:false}},
    {$inc:{pinEpoch:1},$set:{attempts:0,rotatedAt:new Date()}},{session:s})
  check(update.modifiedCount,'CONFLICT',409)
}
action('recover-pin',customers,['arrived'],'',async({s,a,p,q})=>rotatePin(s,a,p,q))

// C2 actual-ready state. actualReadyAt derives only from the existing
// quote: drop/delay time plus the quote's end-finish leg (home leg +
// turnaround already priced into the quote). No buffer, duty, backup or
// auto-release policy value is invented: an exception case stays open
// until staff explicitly resolve it (help.js), and an unresolved
// exception blocks starting another trip on the vehicle/driver even after
// actualReadyAt passes. A non-conflicting buffer simply elapses as before.
const returnView=ret=>ret?{state:ret.state,actualReadyAt:ret.actualReadyAt,
  readyConfirmedAt:ret.readyConfirmedAt||null,exceptionCase:ret.exceptionCase||null,version:ret.version}:null
async function returnConflicts(s,b,driverId,ready){
  return M.Commitment.find({booking:{$ne:b._id},start:{$lt:ready},end:{$gt:new Date()},
    $or:[{...I.resource('vehicle',b.vehicle),state:'active'},
      {...I.resource('driver',driverId),state:'active'},
      {...I.resource('vehicle',b.vehicle),state:'held',expiresAt:{$gt:new Date()}},
      {...I.resource('driver',driverId),state:'held',expiresAt:{$gt:new Date()}}]})
    .select('_id').limit(20).session(s)
}
async function raiseReturnException(s,b,ret,conflicts,requestId,message){
  let exception=null
  if(ret.exceptionCase){
    exception=await M.HelpCase.findOneAndUpdate(
      {_id:ret.exceptionCase,category:'return-conflict',status:{$ne:'resolved'}},
      {$set:{priority:'high'},$inc:{version:1},
        $push:{events:{actor:b.partner,at:new Date(),status:'open',internal:true,message}}},
      {session:s,returnDocument:'after'})
  }
  if(!exception){
    [exception]=await M.HelpCase.create([{owner:b.partner,booking:b._id,kind:'support',category:'return-conflict',
      priority:'high',status:'open',events:[{actor:b.partner,at:new Date(),status:'open',internal:true,message}]}],{session:s})
  }
  ret.exceptionCase=exception._id
  ret.conflictCommitments=conflicts.map(c=>c._id)
  await M.Outbox.create([{event:randomUUID(),destination:'operations.return-conflict',target:String(b._id),
    requestId,recipients:[b.partner]}],{session:s})
  return exception
}
action('start',drivers,['arrived'],'pin',async({s,b,a,q,x,p})=>{
  check(typeof x.pin==='string'&&/^\d{6}$/.test(x.pin));
  check(a.attempts<p.pinAttempts && Date.now()>=b.pickupAt && Date.now()<q.finish,'START_BLOCKED',409);
  await I.eligible(s,q);await I.duty(s,a.driver,{branch:q.branch,start:q.start,end:q.end,booking:b._id},p);
  if(!timingSafeEqual(Buffer.from(pin(a)),Buffer.from(x.pin))){
    await M.Assignment.updateOne({_id:a._id},{$inc:{attempts:1}},{session:s});
    return {denied:true};
  }
  await I.fence(s,[I.resource('vehicle',b.vehicle),I.resource('driver',a.driver)]);
  check(!await M.Commitment.exists({booking:{$ne:b._id},state:'active',start:{$lte:new Date()},end:{$gt:new Date()},$or:[I.resource('vehicle',b.vehicle),I.resource('driver',a.driver)]}).session(s),'RETURN_BUFFER',409)
  // C2: an unresolved return-conflict exception never auto-releases on the
  // clock or on ready-confirmation alone; staff must resolve the case
  // before this vehicle/driver starts another trip.
  const openReturns=await M.BookingReturn.find({booking:{$ne:b._id},
    state:{$in:['exception_open','ready']},exceptionCase:{$exists:true},
    $or:[{vehicle:b.vehicle},{driver:a.driver}]}).select('exceptionCase').limit(20).session(s)
  check(!openReturns.length||!await M.HelpCase.exists(
    {_id:{$in:openReturns.map(r=>r.exceptionCase)},category:'return-conflict',status:{$ne:'resolved'}})
    .session(s),'RETURN_CONFLICT_UNRESOLVED',409)
  const otherAssignments=await M.Assignment.find({driver:a.driver,active:true,booking:{$ne:b._id}}).session(s).distinct('booking');
  check(!await Booking.exists({state:{$in:['in_progress','dropped']},$or:[{vehicle:b.vehicle},{_id:{$in:otherAssignments}}]}).session(s),'TRIP_OVERRUN',409);
  b.state='in_progress';b.startedAt=new Date();
});
action('drop',drivers,['in_progress'],'evidence',async({s,b,x,q,a,requestId})=>{
  check(plain(x.evidence)&&b.startedAt && Date.now()-b.startedAt>=q.seconds*1000,'DROP_EVIDENCE_REQUIRED',409);
  await I.fence(s,[I.resource('vehicle',b.vehicle),I.resource('driver',a.driver)])
  const ready=new Date(Date.now()+Math.max(0,q.end-q.finish))
  await M.Commitment.updateMany({booking:b._id,state:'active'},{$max:{end:ready}},{session:s})
  b.dropEvidence=x.evidence;b.state='dropped';
  const conflicts=await returnConflicts(s,b,a.driver,ready)
  const [ret]=await M.BookingReturn.create([{booking:b._id,vehicle:b.vehicle,driver:a.driver,
    partner:b.partner,branch:b.branch,state:conflicts.length?'exception_open':'pending_ready',
    droppedAt:new Date(),scheduledFinish:q.finish,scheduledEnd:q.end,actualReadyAt:ready,
    conflictCommitments:conflicts.map(c=>c._id)}],{session:s})
  if(!conflicts.length)return {returnState:returnView(ret)};
  const exception=await raiseReturnException(s,b,ret,conflicts,requestId,
    'Return buffer extension overlaps the next commitment for this vehicle/driver. Manual dispatch review required; resources are not auto-released.')
  await ret.save({session:s})
  return {returnConflict:true,exceptionCase:exception._id,returnState:returnView(ret)};
});
action('cash',drivers,['arrived','dropped'],'amountPaise',async({b,x,p})=>{
  check(b.state==='dropped'||(b.policySnapshot.allowPickupCash??p.allowPickupCash)===true,'PICKUP_CASH_DISABLED',409);
  check(integer(x.amountPaise)&&x.amountPaise>0&&x.amountPaise<=b.duePaise-(b.onlinePaidPaise||0)&&!b.reportedCash);
  b.reportedCash=x.amountPaise;
});
action('acknowledge-cash',customers,['arrived','dropped'],'amountPaise',async({b,x,s})=>{
  check(b.reportedCash && !b.collectedPaise && b.reportedCash===x.amountPaise);
  check(x.amountPaise<=b.duePaise-(b.onlinePaidPaise||0),'CASH_DISPUTED',409);
  b.collectedPaise=x.amountPaise;
  if(received(b)>=b.duePaise)b.paymentStatus='paid';
  await postMoney(s,b,'cash',b.collectedPaise);
});
action('complete',[...drivers,...partner,...admin],['dropped'],'',async({s,b})=>{
  check(b.startedAt&&b.dropEvidence);
  check(!b.reportedCash || b.collectedPaise===b.reportedCash,'CASH_DISPUTED',409);
  b.completedAt=new Date();b.state='completed';
  const subsidy=b.policySnapshot.discount?.funder==='platform'?b.policySnapshot.discount.amount:0
  if(subsidy)await postMoney(s,b,'platform_subsidy',subsidy)
  // Owner policy: commission on the eligible service fare only -- after
  // partner-funded discounts, excluding GST and itemised pass-through
  // tolls/parking/state charges snapshotted in terms.fare. Legacy snapshots
  // keep commission on duePaise exactly as sold.
  const passThrough=Math.min(b.duePaise+subsidy,b.policySnapshot.fare?.passThroughPaise||0);
  const gst=Math.min(b.duePaise+subsidy-passThrough,b.policySnapshot.fare?.gst?.totalGstPaise||0);
  const commission=b.policySnapshot.ownerPolicy
    ? owner.commissionFor(b.policySnapshot.ownerPolicy,{payablePaise:b.duePaise,
        platformSubsidyPaise:subsidy,passThroughPaise:passThrough,gstPaise:gst}).commissionPaise
    : Number((BigInt(b.duePaise)*BigInt(b.policySnapshot.commissionBps)+5000n)/10000n);
  await postMoney(s,b,'commission',commission);
  await postMoney(s,b,'earnings',b.duePaise+subsidy-commission);
  await postMoney(s,b,'net_pending',b.duePaise+subsidy-commission-b.collectedPaise);
  // Preserve the scheduled return buffer even after an early drop.
  // Completing the booking does not confirm actual readiness and does not
  // resolve a return-conflict exception; both stay explicit (C2).
  await M.Assignment.updateOne({_id:b.assignmentId},{$set:{active:false,state:'completed'}},{session:s});
  b.assignmentId=undefined;
  const ret=await M.BookingReturn.findOne({booking:b._id}).session(s)
  return ret?{returnState:returnView(ret)}:{};
});
// C2 explicit actual-ready confirmation. Partner (owner/dispatcher),
// assigned driver (before completion clears the assignment) or operations
// staff may confirm, but never before actualReadyAt: confirmation cannot
// shorten the priced buffer. Confirming does not resolve an exception
// case; staff resolution is a separate explicit step (help.js).
action('return-ready',[...drivers,...partner,...admin],['dropped','completed'],'',async({s,b,u})=>{
  const ret=await get(M.BookingReturn,{booking:b._id},s)
  check(['pending_ready','exception_open'].includes(ret.state),'RETURN_STATE_CLOSED',409)
  check(ret.actualReadyAt<=new Date(),'RETURN_NOT_READY',409)
  ret.state='ready';ret.readyConfirmedAt=new Date();ret.readyConfirmedBy=u._id;ret.version++
  await ret.save({session:s})
  if(ret.exceptionCase)await M.HelpCase.updateOne({_id:ret.exceptionCase,category:'return-conflict',status:{$ne:'resolved'}},
    {$inc:{version:1},$push:{events:{actor:u._id,at:new Date(),status:'open',internal:true,
      message:'Actual readiness confirmed. Staff resolution of this exception is still required.'}}},{session:s})
  return {returnState:returnView(ret)}
});
// C2 explicit not-ready / delay report. Moves actualReadyAt forward only,
// extends this booking's active commitments to match, and re-checks for a
// conflict with later commitments. No maximum extension or escalation
// threshold is invented; the reason is audited with the booking event and
// any cap is an owner policy decision.
action('return-delay',[...drivers,...partner,...admin],['dropped','completed'],'readyAt reason',async({s,b,x,u,requestId})=>{
  check(plain(x.reason))
  const readyAt=date(x.readyAt)
  const ret=await get(M.BookingReturn,{booking:b._id},s)
  check(ret.state!=='resolved','RETURN_STATE_CLOSED',409)
  check(readyAt>ret.actualReadyAt&&readyAt>new Date(),'RETURN_DELAY_INVALID',409)
  await I.fence(s,[I.resource('vehicle',b.vehicle),I.resource('driver',ret.driver)])
  await M.Commitment.updateMany({booking:b._id,state:'active'},{$max:{end:readyAt}},{session:s})
  ret.actualReadyAt=readyAt;ret.delayReason=x.reason
  ret.readyConfirmedAt=undefined;ret.readyConfirmedBy=undefined;ret.version++
  const conflicts=await returnConflicts(s,b,ret.driver,readyAt)
  if(conflicts.length){
    ret.state='exception_open'
    const exception=await raiseReturnException(s,b,ret,conflicts,requestId,
      'Actual-ready time moved later and now overlaps the next commitment for this vehicle/driver. Manual dispatch review required; resources are not auto-released.')
    await ret.save({session:s})
    return {returnConflict:true,exceptionCase:exception._id,returnState:returnView(ret)}
  }
  const openCase=ret.exceptionCase&&await M.HelpCase.exists(
    {_id:ret.exceptionCase,category:'return-conflict',status:{$ne:'resolved'}}).session(s)
  ret.state=openCase?'exception_open':'pending_ready'
  ret.conflictCommitments=[]
  await ret.save({session:s})
  return {returnState:returnView(ret)}
});

for(const kind of ['changes','replacements']){
  const replacement=kind==='replacements';
  action(kind,replacement?partner:[...partner,...customers],['confirmed','assigned'],replacement?'vehicleId reason':'from to timing pickupAt returnAt reason',async({s,b,q,p,key,x,refreshed})=>{
    check(plain(x.reason));
    check(!q.terms.tour&&!q.terms.discount,'SPECIAL_REQUOTE_UNAVAILABLE',409)
    const input={...(refreshed?.input||q.journey),timing:'scheduled'};
    // Never carry an old address or Google ID into a different matrix journey.
    if(input.fromPlaceId||input.toPlaceId||input.stopIds)check(refreshed&&same(refreshed.quote,q._id),'VERSION_CONFLICT',409)
    for(const side of ['from','to'])if(x[side]!==undefined&&x[side]!==input[side]){
      for(const suffix of ['Label','Lat','Lng','State'])delete input[side+suffix]
      if(p.placeLabels?.[x[side]])input[side+'Label']=p.placeLabels[x[side]]
    }
    if(replacement){
      check(id(x.vehicleId)&&!same(x.vehicleId,b.vehicle));
      if(input.kind==='exact')input.key=x.vehicleId;
    }else{
      check(x.pickupAt);
      for(const k of refreshed?['pickupAt','returnAt']:['from','to','pickupAt','returnAt'])if(x[k]!==undefined)input[k]=x[k];
    }
    const v=await I.vehicle(s,replacement?x.vehicleId:b.vehicle);
    check(v.partner.equals(b.partner)&&v.branch.equals(b.branch),'BRANCH_DENIED',403);
    const data=price(p,v,input);
    await I.eligible(s,data);
    if(replacement && data.totalPaise>b.duePaise){
      data.breakdown.push({label:'operator credit',amountPaise:b.duePaise-data.totalPaise});
      data.totalPaise=b.duePaise;
    }
    const next=await create(M.Quote,{...data,sourceBooking:b._id,customer:b.customer,requestKey:'proposal:'+b._id+':'+key},s);
    const proposal=await create(M.Proposal,{booking:b._id,quote:next._id,version:b.version,kind,reason:x.reason,state:'pending'},s);
    return {proposalId:proposal._id,quote:quoteView(next),deltaPaise:next.totalPaise-b.duePaise};
  });
}
for(const decision of ['approve','decline']){
  action(decision,customers,['confirmed','assigned'],'proposalId',async({s,b,x,p})=>{
    check(id(x.proposalId));
    const proposal=await get(M.Proposal,{_id:x.proposalId,booking:b._id,state:'pending',version:b.version-1},s);
    proposal.state=decision;await proposal.save({session:s});
    if(decision==='decline')return;
    const next=await get(M.Quote,{_id:proposal.quote,sourceBooking:b._id},s);
    fresh(next,p);
    await I.eligible(s,next);
    const r=I.resource('vehicle',next.vehicle);
    await I.fence(s,[r,I.resource('vehicle',b.vehicle)]);
    await I.release(s,b);
    await I.occupy(s,r,next,b);
    const delta=next.totalPaise-b.duePaise;
    apply(b,next);b.state='confirmed';
    await postMoney(s,b,'adjustment',delta);
    if(received(b)>b.duePaise)await postMoney(s,b,'refund_due',received(b)-b.duePaise);
  });
}
post('/drivers',partner,'branchId userId',async({s,x,u})=>{
  check(id(x.branchId)&&id(x.userId));
  await get(M.Membership,{user:u._id,branch:x.branchId,status:'active',roles:{$in:['owner','manager']}},s);
  const user=await get(User,{_id:x.userId,role:{$in:['customer','traveller','driver']},accountStatus:'active',phoneVerified:true},s);
  const d=await M.DriverProfile.findOneAndUpdate({user:user._id},{$setOnInsert:{status:'pending'}},{upsert:true,returnDocument:'after',session:s});
  check((await M.Branch.updateOne({_id:x.branchId,status:'active'},{$inc:{version:1}},{session:s})).matchedCount)
  await create(M.Membership,{user:user._id,branch:x.branchId,roles:['driver'],status:'invited'},s);
  return result(d,{recipients:[user._id]});
});
post('/drivers/:id/join',customers.concat(drivers),'branchId',async({s,x,u,param})=>{
  check(id(x.branchId));
  const d=await get(M.DriverProfile,{_id:param,user:u._id},s);
  const m=await get(M.Membership,{user:u._id,branch:x.branchId,status:'invited'},s);
  m.status='submitted';await m.save({session:s});
  return result(d);
});
post('/drivers/:id/approve',admin,'branchId documentsUntil verifiedPersonRef expectedVersion',async({s,x,param,u})=>{
  check(id(x.branchId)&&plain(x.verifiedPersonRef)&&date(x.documentsUntil)>new Date());
  const d=await updateVersion(M.DriverProfile,{_id:param},x.expectedVersion,{
    status:'approved',documentsUntil:date(x.documentsUntil),verifiedPersonRef:x.verifiedPersonRef,
    statusReason:x.reason,statusChangedAt:new Date(),statusChangedBy:u._id},s);
  const m=await get(M.Membership,{user:d.user,branch:x.branchId,roles:'driver',status:{$in:['submitted','active']}},s);
  await require('./clearance').clearance(d.user,'driver',date(x.documentsUntil),s)
  m.status='active';await m.save({session:s});
  const user=await get(User,{_id:d.user,role:{$in:['customer','traveller','driver']}},s);
  user.role='driver';user.$inc('authVersion',1);await user.save({session:s});
  await M.ScheduleHead.updateOne(I.resource('driver',d._id),{$setOnInsert:{version:0}},{session:s,upsert:true});
  return result(d,{recipients:[d.user]});
});
post('/shifts',drivers,'branchId start end',async({s,x,u,p})=>{
  const start=date(x.start),end=date(x.end);
  check(id(x.branchId)&&start<end&&end-start<=p.dutySec*1000&&end>new Date());
  const d=await get(M.DriverProfile,{user:u._id},s);
  await I.driver(s,d._id,x.branchId,end);
  await I.fence(s,[I.resource('driver',d._id)]);
  // Owner duty: at least 12 consecutive hours off between duty periods
  // (shift length itself is capped by dutySec, validated <=8h with ownerPolicy).
  const rest=Math.max(p.restSec,p.ownerPolicy?owner.normalizeOwnerPolicy(p.ownerPolicy).duty.offBetweenDutySec:0)*1000;
  check(!await M.Shift.exists({driver:d._id,start:{$lt:new Date(+end+rest)},end:{$gt:new Date(+start-rest)}}).session(s),'DUTY_CONFLICT',409);
  return result(await create(M.Shift,{driver:d._id,branch:x.branchId,start,end,kind:'duty'},s));
});
post('/partner/blocks',partner,'vehicleId driverId branchId start end kind reason',async({s,x,u,p})=>{
  check(id(x.branchId));await staff(s,u,x.branchId);await get(M.Membership,{branch:x.branchId,user:u._id,status:'active',roles:{$in:['owner','manager']}},s);
  check(id(x.branchId)&&plain(x.reason)&&['maintenance','offline','blocked'].includes(x.kind)&&(x.vehicleId||x.driverId));
  await staff(s,u,x.branchId);
  const start=date(x.start),end=date(x.end);
  check(start<end&&end>new Date());
  const resources=[];
  if(x.vehicleId){
    await get(VehicleModel,{_id:x.vehicleId,branch:x.branchId,partner:u._id},s);
    resources.push(I.resource('vehicle',x.vehicleId));
  }
  if(x.driverId){
    await I.driver(s,x.driverId,x.branchId,end);
    if(x.kind==='offline')await I.duty(s,x.driverId,{branch:x.branchId,start,end},p);
    resources.push(I.resource('driver',x.driverId));
  }
  const group=new Types.ObjectId();
  await reserve(s,resources,{start,end,hold:group,expiresAt:new Date(Date.now()+60000)});
  await M.Commitment.updateMany({hold:group},{$set:{state:'active',kind:x.kind,reason:x.reason,blockOwner:u._id,blockBranch:x.branchId},$unset:{expiresAt:1}},{session:s});
  return {id:String(group)};
});
post('/partner/blocks/:id/release',partner,'reason',async({s,param,u,x})=>{
  check(plain(x.reason));
  const rows=await M.Commitment.find({hold:param,blockOwner:u._id,state:'active'}).session(s);
  check(rows.length,'NOT_FOUND',404);
  await staff(s,u,rows[0].blockBranch);
  await I.fence(s,rows.map(row=>I.resource(row.resourceType,row.resourceId)));
  await M.Commitment.updateMany({hold:param,blockOwner:u._id,state:'active'},{$set:{state:'released'}},{session:s});
  return {id:param};
});
const VehicleModel=require('../models/Vehicle');
function page(req,extra=[]){
  const {after,limit='20'}=req.query;
  check(Object.keys(req.query).every(k=>['after','limit',...extra].includes(k))&&typeof limit==='string'&&/^[1-9]\d?$/.test(limit)&&(!after||id(after)));
  return {where:after?{_id:{$lt:after}}:{},limit:Number(limit)};
}
async function list(req,res,model,where,fields){
  const pg=page(req);
  const items=await model.find({...where,...pg.where}).select(fields).sort({_id:-1}).limit(pg.limit+1).lean();
  const more=items.length>pg.limit;
  if(more)items.pop();
  res.json({items,nextCursor:more?items.at(-1)._id:null});
}
// Tranche 9 in-app notification completeness: read state, unread filter and
// count, type filter, idempotent mark-read (single + all). Own rows only;
// marking an already-read notice replays without moving readAt.
router.get('/notifications',authenticate,async(req,res)=>{
  const pg=page(req,['unread','type']);
  const where={recipient:req.user._id,...pg.where};
  if(req.query.unread!==undefined){check(req.query.unread==='1');where.readAt=null}
  if(req.query.type!==undefined){check(typeof req.query.type==='string'&&/^[\w/-]{1,80}$/.test(req.query.type));where.type=req.query.type}
  const [items,unreadCount]=await Promise.all([
    M.Notification.find(where).select('target type message readAt createdAt').sort({_id:-1}).limit(pg.limit+1).lean(),
    M.Notification.countDocuments({recipient:req.user._id,readAt:null})]);
  const more=items.length>pg.limit; if(more)items.pop();
  res.json({items,nextCursor:more?items.at(-1)._id:null,unreadCount});
});
router.post('/notifications/read-all',authenticate,async(req,res)=>{
  check(req.body&&Object.keys(req.body).length===0);
  const changed=await M.Notification.updateMany({recipient:req.user._id,readAt:null},{$set:{readAt:new Date()}});
  res.json({read:true,marked:changed.modifiedCount,unreadCount:0});
});
router.post('/notifications/:id/read',authenticate,async(req,res)=>{
  check(id(req.params.id)&&req.body&&Object.keys(req.body).length===0);
  const row=await M.Notification.findOneAndUpdate(
    {_id:req.params.id,recipient:req.user._id,readAt:null},
    {$set:{readAt:new Date()}},{returnDocument:'after'}).select('readAt').lean()
    ||await M.Notification.findOne({_id:req.params.id,recipient:req.user._id}).select('readAt').lean();
  check(row,'NOT_FOUND',404);
  res.json({read:true,readAt:row.readAt,
    unreadCount:await M.Notification.countDocuments({recipient:req.user._id,readAt:null})});
});
async function authorizedBranches(user){
  const ids=await M.Membership.distinct('branch',{user:user._id,status:'active',roles:{$in:['owner','manager','dispatcher']}})
  return M.Branch.distinct('_id',{_id:{$in:ids},status:'active'})
}
function statementScope(partner,ids){
  return [{$lookup:{from:Booking.collection.name,localField:'booking',foreignField:'_id',pipeline:[{$match:{partner,branch:{$in:ids}}},{$project:{_id:1}}],as:'authorized'}},{$match:{'authorized.0':{$exists:true}}}]
}
router.get('/partner/statements',authenticate,async(req,res)=>{
  authorize(req.user,partner);
  if(req.query.csv!==undefined){
    // Tranche 9 export: same branch scope as the list, hard cap, audited.
    check(req.query.csv==='1'&&Object.keys(req.query).length===1);
    const ids=await authorizedBranches(req.user);
    const rows=await M.Posting.aggregate([
      {$match:{partner:req.user._id}},{$sort:{_id:-1}},...statementScope(req.user._id,ids),
      {$limit:10001},{$project:{booking:1,kind:1,amountPaise:1,createdAt:1}}]);
    check(rows.length<=10000,'EXPORT_TOO_LARGE',422);
    await M.AuditLog.create({actor:req.user._id,action:'export.partner-statements',target:'postings',requestId:req.id});
    const lines=rows.map(r=>{check(/^[a-z_]+$/.test(r.kind)&&Number.isSafeInteger(r.amountPaise));
      return [r._id,r.booking,r.kind,r.amountPaise,r.createdAt.toISOString()].join(',')});
    return res.attachment('partner-statements.csv')
      .send(['id,booking,kind,amountPaise,createdAt',...lines].join('\r\n'));
  }
  const pg=page(req)
  const partnerId=req.user._id
  const items=await M.Posting.aggregate([
    {$match:{partner:partnerId,...(req.query.after?{_id:{$lt:new Types.ObjectId(req.query.after)}}:{})}},
    {$sort:{_id:-1}},...statementScope(partnerId,await authorizedBranches(req.user)),
    {$limit:pg.limit+1},{$project:{booking:1,kind:1,amountPaise:1,createdAt:1}}
  ])
  const more=items.length>pg.limit
  if(more)items.pop()
  res.json({items,nextCursor:more?items.at(-1)._id:null})
});
router.get('/driver/assignments',authenticate,async(req,res)=>{
  authorize(req.user,drivers);
  const d=await get(M.DriverProfile,{user:req.user._id,status:'approved'},null);
  return list(req,res,M.Assignment,{driver:d._id,active:true},'booking state deadline vehicle');
});
const BOOKING_STATES=['requested','rejected','held','matching','confirmed','assigned','arrived','in_progress','dropped','completed','cancelled','expired'];
router.get('/bookings',authenticate,async(req,res)=>{
  const u=req.user;authorize(u,participants);
  // Tranche 9: state filtering happens server-side (comma list), so a
  // filtered page is complete instead of filtering one fetched page.
  let states;
  if(req.query.state!==undefined){
    check(typeof req.query.state==='string');
    states=[...new Set(req.query.state.split(','))];
    check(states.length>=1&&states.length<=BOOKING_STATES.length&&states.every(s=>BOOKING_STATES.includes(s)));
  }
  const pg=page(req,['state']);
  const where={activeQuote:{$exists:true},...(states?{state:{$in:states}}:{}),...pg.where,
    ...(u.role==='admin'?{}:u.role==='partner'?{partner:u._id,branch:{$in:await authorizedBranches(u)}}:{customer:u._id})};
  const items=await Booking.find(where).select('bookingNumber state pickupAt vehicle duePaise paymentStatus version')
    .sort({_id:-1}).limit(pg.limit+1).lean();
  const more=items.length>pg.limit; if(more)items.pop();
  res.json({items,nextCursor:more?items.at(-1)._id:null});
});
// Tranche 9 read models: partner monthly analytics and driver trip activity.
// Aggregates of existing records only -- no payout, wage or commission rule
// is invented; money fields are sums of recorded due/collected paise.
function monthWindow(req){
  check(Object.keys(req.query).every(k=>k==='months'));
  const months=req.query.months===undefined?6:Number(req.query.months);
  check(integer(months)&&months>=1&&months<=12);
  const ist=new Date(Date.now()+330*60000);
  const keys=[],starts=[];
  for(let i=months-1;i>=0;i--){
    const y=ist.getUTCFullYear(),m=ist.getUTCMonth()-i;
    const first=new Date(Date.UTC(y,m,1));
    keys.push(first.toISOString().slice(0,7));
    starts.push(new Date(first.getTime()-330*60000));
  }
  return {months,keys,from:starts[0],timezone:'Asia/Kolkata'};
}
router.get('/partner/analytics',authenticate,async(req,res)=>{
  authorize(req.user,partner);
  const win=monthWindow(req),ids=await authorizedBranches(req.user);
  const rows=await Booking.aggregate([
    {$match:{partner:req.user._id,branch:{$in:ids},activeQuote:{$exists:true},pickupAt:{$gte:win.from}}},
    {$group:{_id:{$dateToString:{format:'%Y-%m',date:'$pickupAt',timezone:win.timezone}},
      bookings:{$sum:1},
      completed:{$sum:{$cond:[{$eq:['$state','completed']},1,0]}},
      cancelled:{$sum:{$cond:[{$in:['$state',['cancelled','rejected','expired']]},1,0]}},
      grossCompletedPaise:{$sum:{$cond:[{$eq:['$state','completed']},'$duePaise',0]}},
      collectedPaise:{$sum:{$cond:[{$eq:['$state','completed']},{$ifNull:['$collectedPaise',0]},0]}},
      outstandingPaise:{$sum:{$cond:[{$in:['$state',['cancelled','rejected','expired']]},0,
        {$max:[0,{$subtract:['$duePaise',{$add:[{$ifNull:['$collectedPaise',0]},{$ifNull:['$onlinePaidPaise',0]}]}]}]}]}}}}]);
  const byMonth=new Map(rows.map(r=>[r._id,r]));
  const [rating]=await M.RideReview.aggregate([
    {$match:{partner:req.user._id,status:'published'}},
    {$group:{_id:null,count:{$sum:1},average:{$avg:'$rating'}}}]);
  res.json({timezone:win.timezone,basis:'pickupAt month; recorded due/collected paise only, not a payout statement',
    months:win.keys.map(month=>{const r=byMonth.get(month)||{};
      return {month,bookings:r.bookings||0,completed:r.completed||0,cancelled:r.cancelled||0,
        grossCompletedPaise:r.grossCompletedPaise||0,collectedPaise:r.collectedPaise||0,
        outstandingPaise:r.outstandingPaise||0}}),
    rating:rating?{count:rating.count,average:rating.average}:null});
});
router.get('/driver/activity',authenticate,async(req,res)=>{
  authorize(req.user,drivers);
  const win=monthWindow(req);
  const d=await get(M.DriverProfile,{user:req.user._id,status:'approved'},null);
  const rows=await M.Assignment.aggregate([
    {$match:{driver:d._id,createdAt:{$gte:win.from}}},
    {$group:{_id:{month:{$dateToString:{format:'%Y-%m',date:'$createdAt',timezone:win.timezone}},state:'$state'},
      count:{$sum:1}}}]);
  const months=win.keys.map(month=>{
    const states=Object.fromEntries(rows.filter(r=>r._id.month===month).map(r=>[r._id.state,r.count]));
    return {month,assignments:Object.values(states).reduce((a,b)=>a+b,0),
      completed:states.completed||0,states};
  });
  res.json({timezone:win.timezone,payroll:false,
    note:'Trip activity only. Driver pay is set by the operator and is not calculated here.',
    months,totals:{assignments:months.reduce((a,m)=>a+m.assignments,0),
      completed:months.reduce((a,m)=>a+m.completed,0)}});
});
router.get('/bookings/:id',authenticate,async(req,res)=>{
  check(id(req.params.id));
  const u=req.user,b=await get(Booking,{_id:req.params.id,activeQuote:{$exists:true}},null);
  const a=b.assignmentId?await get(M.Assignment,{_id:b.assignmentId,active:true},null):null;
  const d=a?await get(M.DriverProfile,{_id:a.driver},null):null;
  if(u.role==='driver'&&b.state==='completed'){
    const profile=await get(M.DriverProfile,{user:u._id},null)
    check(await M.Assignment.exists({driver:profile._id,booking:b._id,state:'completed',active:false}),'FORBIDDEN',403)
    return res.json({id:b.id,bookingNumber:b.bookingNumber,state:b.state,completedAt:b.completedAt})
  }
  if(u.role==='driver'){
    check(d?.user.equals(u._id),'FORBIDDEN',403);
    await I.driver(null,d._id,b.branch,new Date());
  }else if(u.role==='partner')await dispatchAccess(null,u,b);else scoped(u,b)
  const q=await get(M.Quote,{_id:b.activeQuote},null);
  const refundRows=await M.Posting.find({booking:b._id,kind:'refund_due'}).select('amountPaise createdAt -_id').sort({_id:-1}).limit(51);
  const refunds=refundRows.slice(0,50);
  const bookedVehicle=await VehicleModel.findById(b.vehicle).select('vehicleName modelKey categoryKey seatCapacity luggageCapacity -_id');
  const view=result(b,{specialFare:Boolean(q.terms.tour||q.terms.discount),delegated:u.role==='partner'&&!same(u._id,b.partner),branch:b.branch,dispatchDue:b.dispatchDue,assignmentState:a?.state,deadline:a?.deadline,refundObligations:refunds,bookedVehicle,paymentStatus:b.paymentStatus,bookingNumber:b.bookingNumber,state:b.state,vehicle:b.vehicle,quote:quoteView(q),
    duePaise:b.duePaise,collectedPaise:b.collectedPaise,onlinePaidPaise:b.onlinePaidPaise||0,reportedCash:b.reportedCash,
    cashState:owner.cashState({reportedCash:b.reportedCash,collectedPaise:b.collectedPaise,duePaise:b.duePaise}),assignmentId:b.assignmentId});
  if(u.role==='driver'&&a?.state==='accepted'&&['assigned','arrived','in_progress'].includes(b.state)){
    view.pickupDetails=await M.Passenger.findOne({booking:b._id}).select('instructions requirements -_id')
  }
  if(customers.includes(u.role)&&d?.status==='approved'&&d.documentsUntil>new Date()&&a?.state==='accepted'&&['assigned','arrived','in_progress'].includes(b.state)
      && Date.now()>=+b.pickupAt-b.policySnapshot.contactSec*1000){
    await I.driver(null,d._id,b.branch,new Date());
    view.driver=await User.findOne({_id:d.user,accountStatus:'active'}).select('firstName phone -_id');
    if(b.state==='arrived'){view.pin=pin(a);view.pinLocked=a.attempts>=req.bookingPolicy.pinAttempts}
  }
  if(u.role!=='driver'){
    const proposal=await M.Proposal.findOne({booking:b._id,version:b.version,state:'pending'});
    if(proposal){
      const proposed=await M.Quote.findById(proposal.quote);
      const vehicleDetails=await VehicleModel.findById(proposed.vehicle).select("vehicleName modelKey categoryKey seatCapacity luggageCapacity -_id");
      view.proposal={kind:proposal.kind,vehicleDetails,id:proposal._id,reason:proposal.reason,vehicle:proposed.vehicle,quote:quoteView(proposed),deltaPaise:proposed.totalPaise-b.duePaise};
    }
  }
  view.refundObligationsMore=refundRows.length>50;
  if(u.role!=='customer'&&!customers.includes(u.role)){
    const ret=await M.BookingReturn.findOne({booking:b._id})
      .select('state actualReadyAt readyConfirmedAt exceptionCase conflictCommitments version -_id').lean();
    if(ret)view.returnState=ret;
  }
  view.events=await M.BookingEvent.find({booking:b._id}).sort({sequence:-1}).limit(50).select('sequence type createdAt');
  res.json(view);
});


// Discovery uses the same pricing function but is never a reservation.
//
// C5 batching: eligibility for a page of offers is resolved with a constant
// number of queries (branches, partners, clearance reviews, evidence,
// exemptions, legacy bookings, schedule heads, overlapping commitments,
// profiles, ratings) instead of ~12 queries per vehicle. Semantics mirror
// inventory.eligible()/clearance() fail-closed: any missing branch,
// partner approval, clearance document, schedule head, or any overlapping
// commitment / legacy booking excludes the vehicle. The one bounded
// approximation is clearance-review history: at most the 100 newest
// approved reviews per applicant/kind/vehicle are considered, so an older
// qualifying review beyond that window excludes the offer (discovery only;
// the quote path still checks clearance exactly).
async function batchEligible(candidates){
  const eligible=new Set()
  const empty={eligible,profileByPartner:new Map(),ratingByPartner:new Map()}
  if(!candidates.length)return empty
  const {requiredTypes}=require('./clearance')
  const required={commercial:requiredTypes('commercial'),vehicle:requiredTypes('vehicle')}
  if(!required.commercial||!required.vehicle)return empty
  const vehicleIds=candidates.map(c=>c.v._id)
  const partnerIds=[...new Map(candidates.map(c=>[String(c.v.partner),c.v.partner])).values()]
  const branchIds=[...new Map(candidates.filter(c=>c.v.branch).map(c=>[String(c.v.branch),c.v.branch])).values()]
  const minUntil=new Date(Math.min(...candidates.map(c=>+c.data.end)))
  const [branches,partners,reviewGroups,legacy,heads,conflicts,profiles,ratings]=await Promise.all([
    M.Branch.find({_id:{$in:branchIds},status:'active'}).select('_id').lean(),
    User.find({_id:{$in:partnerIds},role:'partner',partnerStatus:'approved',accountStatus:'active'}).select('_id').lean(),
    M.OperationsReview.aggregate([
      {$match:{applicant:{$in:partnerIds},status:'approved',documentsUntil:{$gte:minUntil},
        $or:[{kind:'commercial'},{kind:'vehicle',vehicle:{$in:vehicleIds}}]}},
      {$sort:{_id:-1}},
      {$group:{_id:{applicant:'$applicant',kind:'$kind',vehicle:'$vehicle'},
        reviews:{$push:{_id:'$_id',documentsUntil:'$documentsUntil'}}}},
      {$project:{reviews:{$slice:['$reviews',100]}}}
    ]),
    Booking.distinct('vehicle',{vehicle:{$in:vehicleIds},activeQuote:{$exists:false},bookingStatus:{$in:['pending','confirmed']}}),
    M.ScheduleHead.find({resourceType:'vehicle',resourceId:{$in:vehicleIds}}).select('resourceId').lean(),
    M.Commitment.aggregate([
      {$match:{$or:candidates.map(c=>({resourceType:'vehicle',resourceId:c.v._id,
        start:{$lt:c.data.end},end:{$gt:c.data.start},
        $or:[{state:'active'},{state:'held',expiresAt:{$gt:new Date()}}]}))}},
      {$group:{_id:'$resourceId'}}
    ]),
    require('../models/PartnerProfile').find({user:{$in:partnerIds}}).select('user businessName displayName').lean(),
    M.RideReview.aggregate([{$match:{partner:{$in:partnerIds},status:'published'}},
      {$group:{_id:'$partner',count:{$sum:1},average:{$avg:'$rating'}}}])
  ])
  const branchOk=new Set(branches.map(b=>String(b._id)))
  const partnerOk=new Set(partners.map(u=>String(u._id)))
  const legacyBlocked=new Set(legacy.map(String))
  const headOk=new Set(heads.map(h=>String(h.resourceId)))
  const conflicted=new Set(conflicts.map(c=>String(c._id)))
  const profileByPartner=new Map(profiles.map(pr=>[String(pr.user),pr]))
  const ratingByPartner=new Map(ratings.map(r=>[String(r._id),{count:r.count,average:r.average}]))
  // Latest approved review (by _id) whose documentsUntil covers `until`,
  // mirroring clearance()'s findOne+sort for each candidate.
  const reviewKey=(applicant,kind,vehicle)=>applicant+':'+kind+':'+(vehicle||'')
  const reviewsByKey=new Map(reviewGroups.map(g=>[
    reviewKey(String(g._id.applicant),g._id.kind,g._id.vehicle?String(g._id.vehicle):null),g.reviews]))
  const selected=new Map() // candidate index -> {commercial:reviewId,vehicle:reviewId}
  const selectedIds=new Map()
  candidates.forEach((c,index)=>{
    const pick=(kind,vehicle)=>{
      const rows=reviewsByKey.get(reviewKey(String(c.v.partner),kind,vehicle))||[]
      return rows.find(r=>r.documentsUntil>=c.data.end)?._id||null
    }
    const entry={commercial:pick('commercial',null),vehicle:pick('vehicle',String(c.v._id))}
    selected.set(index,entry)
    for(const reviewId of Object.values(entry))if(reviewId)selectedIds.set(String(reviewId),reviewId)
  })
  const docTypes=[...new Set([...required.commercial,...required.vehicle])]
  const evidenceRows=selectedIds.size?await M.Evidence.aggregate([
    {$match:{review:{$in:[...selectedIds.values()]},owner:{$in:partnerIds},status:'clean',
      decision:'approved',docType:{$in:docTypes},expiresAt:{$gte:minUntil}}},
    {$group:{_id:{review:'$review',docType:'$docType',owner:'$owner'},expiresAt:{$max:'$expiresAt'}}}
  ]):[]
  const evidenceCovers=(reviewId,docType,owner,until)=>
    evidenceRows.some(r=>String(r._id.review)===String(reviewId)&&r._id.docType===docType&&
      String(r._id.owner)===String(owner)&&r.expiresAt>=until)
  // Exemptions only for types evidence does not already satisfy somewhere.
  let exemptionRows=[]
  const needsExemption=candidates.some((c,index)=>['commercial','vehicle'].some(kind=>{
    const reviewId=selected.get(index)[kind]
    return reviewId&&required[kind].some(type=>!evidenceCovers(reviewId,type,c.v.partner,c.data.end))
  }))
  if(needsExemption&&selectedIds.size){
    exemptionRows=await M.DocumentExemption.aggregate([
      {$match:{review:{$in:[...selectedIds.values()]},docType:{$in:docTypes},revokedAt:null,
        expiresAt:{$gte:minUntil},grantedBy:{$exists:true},reason:/\S/}},
      {$group:{_id:{review:'$review',docType:'$docType'},expiresAt:{$max:'$expiresAt'}}}
    ])
  }
  const exemptionCovers=(reviewId,docType,until)=>
    exemptionRows.some(r=>String(r._id.review)===String(reviewId)&&r._id.docType===docType&&r.expiresAt>=until)
  candidates.forEach((c,index)=>{
    const v=c.v
    if(!v.branch||!v.canonicalRegistration||typeof v.canonicalRegistration!=='string')return
    if(!(v.documentsUntil>=c.data.end))return
    if(!branchOk.has(String(v.branch))||!partnerOk.has(String(v.partner)))return
    if(legacyBlocked.has(String(v._id))||!headOk.has(String(v._id))||conflicted.has(String(v._id)))return
    for(const kind of ['commercial','vehicle']){
      const reviewId=selected.get(index)[kind]
      if(!reviewId)return
      if(!required[kind].every(type=>evidenceCovers(reviewId,type,v.partner,c.data.end)||
        exemptionCovers(reviewId,type,c.data.end)))return
    }
    eligible.add(String(v._id))
  })
  return {eligible,profileByPartner,ratingByPartner}
}
router.get('/offers',async(req,res)=>{
  const {after,limit='20',minPaise,maxPaise,model,feature,operator,category,...query}=req.query;
  if(query.stops!==undefined){check(typeof query.stops==='string');query.stops=query.stops.split(',')}
  for(const value of [minPaise,maxPaise])if(value!==undefined)check(typeof value==='string'&&/^\d{1,12}$/.test(value))
  for(const value of [model,feature,category])if(value!==undefined)check(plain(value))
  if(operator)check(id(operator))
  check((!after||id(after))&&typeof limit==='string'&&/^[1-9]\d?$/.test(limit));
  for(const field of ['minutes','riders','bags','waitMinutes']){
    if(query[field]!==undefined){
      check(typeof query[field]==='string'&&/^\d+$/.test(query[field]));
      query[field]=Number(query[field]);
    }
  }
  for(const field of ['fromLat','fromLng','toLat','toLng']){
    if(query[field]!==undefined){
      check(typeof query[field]==='string'&&/^-?\d+(\.\d+)?$/.test(query[field]));
      query[field]=Number(query[field]);
    }
  }
  if(query.stopIds!==undefined){
    check(typeof query.stopIds==='string'&&query.stopIds.length<=2200)
    try{query.stopIds=JSON.parse(query.stopIds)}catch{check(false)}
  }
  shape(query,journey);
  check(integer(query.riders)&&query.riders>0&&integer(query.bags));
  check(['category','model','exact'].includes(query.kind)&&plain(query.key));
  const match=query.kind==='exact'?{_id:query.key}:{[query.kind==='model'?'modelKey':'categoryKey']:query.key};
  if(query.kind==='exact')check(id(query.key));
  const where={...match,adminApproval:'approved',vehicleStatus:'active',availabilityStatus:'available',
    seatCapacity:{$gte:query.riders},luggageCapacity:{$gte:query.bags}};
  if(model)where.modelKey=model
  if(category)where.categoryKey=category
  if(operator)where.partner=operator
  if(feature)where.features=feature
  if(after)where.$and=[{_id:{$lt:after}}];
  const rows=await VehicleModel.find(where).sort({_id:-1}).limit(+limit+1);
  const lookups=new Map()
  let providerError,uncovered=0,unverified=0
  const candidates=[]
  for(const v of rows.slice(0,+limit)){
    try{
      const resolved=await require('./serviceRoutes').resolveJourney(req.bookingPolicy,String(v._id),query,fetch,undefined,lookups)
      const data=price(resolved.policy,v,resolved.input);
      if(data.totalPaise<Number(minPaise??0)||data.totalPaise>Number(maxPaise??Infinity))continue
      candidates.push({v,data})
    }catch(error){
      if(!error.publicCode||error.status===422)throw error;
      if(error.publicCode==='OUTSIDE_SERVICE_AREA')uncovered++
      if(/^(ROUTING_|PLACES_|ROUTE_)/.test(error.publicCode)){providerError=error;unverified++}
    }
  }
  const {eligible,profileByPartner,ratingByPartner}=candidates.length
    ?await batchEligible(candidates):{eligible:new Set(),profileByPartner:new Map(),ratingByPartner:new Map()}
  const items=candidates.filter(c=>eligible.has(String(c.v._id))).map(({v,data})=>{
    const profile=profileByPartner.get(String(v.partner))
    return {partner:v.partner,legs:data.legs,meters:data.meters,seconds:data.seconds,
      photos:require('./customer').photos(v),rating:ratingByPartner.get(String(v.partner))||null,
      operator:profile?.businessName||profile?.displayName||null,features:v.features||[],ac:v.airConditioning,
      vehicleId:v._id,name:v.vehicleName,seats:v.seatCapacity,bags:v.luggageCapacity,
      model:v.modelKey,category:v.categoryKey,totalPaise:data.totalPaise,currency:'INR',breakdown:data.breakdown}
  })
  if(!items.length&&providerError)throw providerError
  const reason=items.length?undefined:uncovered&&uncovered===Math.min(rows.length,+limit)?'OUTSIDE_SERVICE_AREA':'NO_AVAILABLE_VEHICLES'
  // Partial provider outage: say how many vehicles could not be checked.
  res.json({items,reason,...(unverified?{unverified}:{}),nextCursor:rows.length>+limit?rows[+limit-1]._id:null});
});
router.get('/partner/calendar',authenticate,async(req,res)=>{
  authorize(req.user,partner);
  const {vehicleId,after,limit}=req.query;
  check(id(vehicleId)&&Object.keys(req.query).every(k=>['vehicleId','after','limit'].includes(k)));
  const vehicle=await get(VehicleModel,{_id:vehicleId,partner:req.user._id},null);
  await staff(null,req.user,vehicle.branch);
  const paging=page({query:{after,limit}});
  const items=await M.Commitment.find({...paging.where,resourceType:'vehicle',resourceId:vehicleId,
    $or:[{state:'active'},{state:'held',expiresAt:{$gt:new Date()}}]}).sort({_id:-1}).limit(paging.limit+1)
    .select('kind start end state booking hold').lean();
  const more=items.length>paging.limit;
  if(more)items.pop();
  res.json({items,nextCursor:more?items.at(-1)._id:null});
});
router.get('/catalog',async(req,res)=>{
  const p=req.bookingPolicy;
  const keys=[...new Set(Object.keys(p.routes||{}).flatMap(pair=>pair.split('>')))];
  const vehicleRows=await VehicleModel.find({_id:{$in:Object.keys(p.rates||{}).filter(id)},vehicleStatus:'active',adminApproval:'approved',availabilityStatus:'available'})
    .select('vehicleName categoryKey modelKey features').sort({_id:-1}).limit(501).lean();
  res.json({places:keys.map(key=>({key,name:p.placeLabels?.[key]||key,label:p.placeLabels?.[key]||key,
      state:p.placeStates?.[key]||null,coordinates:p.placeCoordinates?.[key]||null,
      lat:p.placeCoordinates?.[key]?.lat??null,lng:p.placeCoordinates?.[key]?.lng??null})),
    vehicles:vehicleRows.slice(0,500),more:{vehicles:vehicleRows.length>500},categories:categories(p),cashEnabled:p.cashEnabled===true,
    // Same rule as price(): the planner must not offer "Now" when it is refused.
    immediate:p.features?.immediate!==false&&(p.ownerPolicy===undefined||owner.normalizeOwnerPolicy(p.ownerPolicy).scope.immediate===true)});
});
// Tranche 16: suggest approved places by prefix/substring. Real pricing
// stays route-matrix only; a production geocoder (Nominatim/Google
// Places) can widen this list later without changing the shape.
router.get('/locations/suggest',async(req,res)=>{
  const q=String(req.query.q??'').toLowerCase().trim();
  check(q.length<=100&&Object.keys(req.query).every(k=>['q','limit'].includes(k)));
  const limit=Math.min(25,Math.max(1,Number(req.query.limit)||10));
  const p=req.bookingPolicy;
  const keys=[...new Set(Object.keys(p.routes||{}).flatMap(pair=>pair.split('>')))];
  const items=keys.map(key=>({key,name:p.placeLabels?.[key]||key,label:p.placeLabels?.[key]||key,
      state:p.placeStates?.[key]||null,coordinates:p.placeCoordinates?.[key]||null,
      lat:p.placeCoordinates?.[key]?.lat??null,lng:p.placeCoordinates?.[key]?.lng??null}))
    .filter(x=>!q||x.name.toLowerCase().includes(q)||x.key.toLowerCase().includes(q))
    .sort((a,b)=>Number(b.name.toLowerCase().startsWith(q))-Number(a.name.toLowerCase().startsWith(q)))
    .slice(0,limit);
  res.json({items});
});
const amounts='fixedPaise perKmPaise rentalBasePaise rentalMinutes rentalMeters extraKmPaise extraMinutePaise minimumKm allowancePaise tollsPaise parkingPaise waitMinutePaise additionalPaise'
post('/partner/rate-proposals',partner,'vehicleId depot from to '+amounts,async({s,u,x,p})=>{
  check(id(x.vehicleId)&&[x.from,x.to,x.depot].every(k=>plain(k)&&/^[\w-]+$/.test(k))&&p.routes[x.from+'>'+x.to])
  check(amounts.split(' ').every(k=>integer(x[k]))&&x.rentalMinutes>0)
  const v=await get(VehicleModel,{_id:x.vehicleId,partner:u._id,vehicleStatus:{$ne:'inactive'}},s)
  await staff(s,u,v.branch)
  await I.fence(s,[I.resource('vehicle',v._id)])
  return result(await create(M.OperationsReview,{applicant:u._id,vehicle:v._id,kind:'pricing',details:x,status:'pending'},s))
})
post('/operations/documents',[...partner,...drivers,...customers],'reference expiresAt vehicleId',async({s,u,x})=>{
  // B4 parity: a driver applicant (profile pending/rejected, account may
  // still be customer/traveller) submits for their own review only, exactly
  // like a pending/rejected partner. No inventory route opens up.
  let driverProfile=null
  if(u.role!=='partner')driverProfile=await get(M.DriverProfile,{user:u._id},s)
  check(plain(x.reference)&&date(x.expiresAt)>new Date())
  if(x.vehicleId){
    authorize(u,partner);check(id(x.vehicleId))
    await get(VehicleModel,{_id:x.vehicleId,partner:u._id},s)
  }
  if(u.role==='partner'&&u.partnerStatus==='rejected')await User.updateOne({_id:u._id,partnerStatus:'rejected'},{$set:{partnerStatus:'pending'}},{session:s})
  if(driverProfile?.status==='rejected')await M.DriverProfile.updateOne({_id:driverProfile._id,status:'rejected'},
    {$set:{status:'pending',statusChangedAt:new Date()},$unset:{statusReason:1},$inc:{version:1}},{session:s})
  return result(await create(M.OperationsReview,{applicant:u._id,vehicle:x.vehicleId,kind:x.vehicleId?'vehicle':u.role==='partner'?'commercial':'driver',documentsUntil:date(x.expiresAt),details:x,status:'pending'},s))
})
const Profile=require('../models/PartnerProfile')
post('/partner/profile',partner,'displayName businessName city address phone expectedVersion',async({s,u,x})=>{
  const {displayName,businessName,city,address,phone,expectedVersion}=x
  check([displayName,businessName,city,address,phone].every(plain)&&integer(expectedVersion))
  let profile=await Profile.findOne({user:u._id}).session(s)
  check((profile?.__v||0)===expectedVersion,'VERSION_CONFLICT',409)
  if(!profile)profile=new Profile({user:u._id})
  Object.assign(profile,{displayName,businessName,city,address,phone})
  profile.increment()
  await profile.save({session:s})
  return {id:profile.id,version:profile.__v}
})
post('/partner/staff',partner,'branchId userId',async({s,u,x})=>{
  check(id(x.branchId)&&id(x.userId))
  await get(M.Membership,{user:u._id,branch:x.branchId,status:'active',roles:'owner'},s)
  await get(User,{_id:x.userId,role:'partner',partnerStatus:'approved',accountStatus:'active'},s)
  check((await M.Branch.updateOne({_id:x.branchId,status:'active'},{$inc:{version:1}},{session:s})).matchedCount)
  const m=await create(M.Membership,{user:x.userId,branch:x.branchId,roles:['dispatcher'],status:'invited'},s)
  return result(m,{recipients:[x.userId]})
})
post('/partner/staff/:id/join',partner,'',async({s,u,param})=>{
  const m=await get(M.Membership,{_id:param,user:u._id,status:'invited',roles:'dispatcher'},s)
  m.status='active';await m.save({session:s});return result(m)
})
post('/partner/staff/:id/revoke',partner,'',async({s,u,param})=>{
  const m=await get(M.Membership,{_id:param,roles:'dispatcher'},s)
  await get(M.Membership,{branch:m.branch,user:u._id,status:'active',roles:'owner'},s)
  m.status='revoked';await m.save({session:s});return result(m)
})
async function dispatchAccess(s,u,b){
  authorize(u,partner)
  await staff(s,u,b.branch)
  if(!same(u._id,b.partner)){
    await get(M.Membership,{user:b.partner,branch:b.branch,status:'active',roles:'owner'},s)
    await get(M.Membership,{user:u._id,branch:b.branch,status:'active',roles:'dispatcher'},s)
  }
}
post('/partner/branches',partner,'branchCode',async({s,u,x})=>{
  check(plain(x.branchCode))
  const profile=await get(Profile,{user:u._id},s)
  const b=await create(M.Branch,{profile:profile._id,branchCode:x.branchCode.trim(),timezone:'Asia/Kolkata',status:'active'},s)
  await create(M.Membership,{branch:b._id,user:u._id,roles:['owner'],status:'active'},s)
  return result(b)
})
const specs='vehicleName categoryKey modelKey seatCapacity luggageCapacity vehicleType fuelType'
// Admin manages the category list in the versioned policy. Without a list any
// text is accepted, and a vehicle keeps a category that was later switched off.
const categories=p=>(p.vehicleCategories||[]).filter(c=>c.active).map(({key,label})=>({key,label}))
function fields(x,p,current){
  check(['vehicleName','categoryKey','modelKey','vehicleType','fuelType'].every(k=>plain(x[k]))&&integer(x.seatCapacity)&&x.seatCapacity>0&&integer(x.luggageCapacity))
  check(!p.vehicleCategories||x.categoryKey===current||categories(p).some(c=>c.key===x.categoryKey),'INVALID_CATEGORY')
  return Object.fromEntries(specs.split(' ').map(k=>[k,x[k]]))
}
const plate=n=>String(n).toUpperCase().replace(/[ -]/g,'')
const oldSite={branch:{$exists:false},canonicalRegistration:{$exists:false},vehicleStatus:{$ne:'inactive'}}
post('/partner/fleet',partner,specs+' branchId vehicleNumber',async({u,s,x,p})=>{
  check(id(x.branchId)&&plain(x.vehicleNumber))
  await staff(s,u,x.branchId)
  await get(M.Membership,{user:u._id,branch:x.branchId,status:'active',roles:{$in:['owner','manager']}},s)
  const reg=plate(x.vehicleNumber)
  check(/^[A-Z0-9]{5,20}$/.test(reg))
  // A car from the old site (no branch yet) is completed in place by its own
  // partner, so its photos and past trips stay with it. Review starts again.
  const old=(await VehicleModel.find({...oldSite,partner:u._id}).limit(500).session(s)).find(v=>plate(v.vehicleNumber)===reg)
  check(!await VehicleModel.exists({...(old&&{_id:{$ne:old._id}}),$or:[{canonicalRegistration:reg},{vehicleNumber:reg}]}).session(s),'DUPLICATE',409)
  check((await M.Branch.updateOne({_id:x.branchId,status:'active'},{$inc:{version:1}},{session:s})).matchedCount)
  const data={...fields(x,p),partner:u._id,branch:x.branchId,vehicleNumber:reg,canonicalRegistration:reg,vehicleStatus:'pending',adminApproval:'pending'}
  const v=old||await create(VehicleModel,data,s)
  // The old site's on/off switch has no control here; "Block time" replaces it.
  if(old){Object.assign(old,data,{availabilityStatus:'available',availabilityNote:''});old.version++;await old.save({session:s})}
  await M.ScheduleHead.updateOne(I.resource('vehicle',v._id),{$setOnInsert:{version:0}},{session:s,upsert:true})
  return result(v)
})
for(const op of ['archive','edit','approve','photo']){
  post('/partner/fleet/:id/'+op,op==='approve'?admin:partner,'expectedVersion '+(op==='photo'?'photo':op==='edit'?specs:op==='approve'?'documentsUntil':''),async({s,param,u,x,p})=>{
    const v=await get(VehicleModel,{_id:param},s)
    if(op!=='approve'){authorize(u,partner,v.partner);await staff(s,u,v.branch)}
    check(v.version===x.expectedVersion&&v.vehicleStatus!=='inactive','VERSION_CONFLICT',409)
    const r=I.resource('vehicle',v._id)
    await I.fence(s,[r])
    check(!await M.Commitment.exists({...r,end:{$gt:new Date()},$or:[{state:'active'},{state:'held',expiresAt:{$gt:new Date()}}]}).session(s)&&
      !await Booking.exists({vehicle:v._id,$or:[{state:{$in:[...open,'in_progress','dropped']}},{activeQuote:{$exists:false},bookingStatus:{$in:['pending','confirmed']}}]}).session(s),'IN_USE',409)
    if(op==='approve'){
      check(date(x.documentsUntil)>new Date()&&v.adminApproval==='pending')
      await require('./clearance').clearance(v.partner,'vehicle',date(x.documentsUntil),s,v._id)
      Object.assign(v,{documentsUntil:x.documentsUntil,vehicleStatus:'active',adminApproval:'approved'})
    }else if(op==='archive')v.vehicleStatus='inactive'
    else if(op==='photo'){
      check(id(x.photo)&&v.vehiclePhotos.length<10)
      check(!v.vehiclePhotos.includes(x.photo),'PHOTO_NOT_APPROVED',409)
      const asset=await M.PhotoStage.findOneAndUpdate({_id:x.photo,owner:u._id,vehicle:v._id,status:'approved',expiresAt:{$gt:new Date()}},{$set:{status:'attached',attachedAt:new Date()},$inc:{version:1},$unset:{expiresAt:1}},{session:s})
      check(asset&&require('./photos').PHOTO_URL.test(asset.url)&&!v.vehiclePhotos.includes(asset.url),'PHOTO_NOT_APPROVED',409)
      v.vehiclePhotos.push(asset.url);v.vehicleStatus='pending';v.adminApproval='pending'
    }
    else Object.assign(v,fields(x,p,v.categoryKey),{vehicleStatus:'pending',adminApproval:'pending'})
    v.version++;await v.save({session:s});return result(v)
  })
}
post('/partner/drivers/:id/reinstate',partner,'branchId expectedVersion reason',async({s,u,x,param})=>{
  check(id(x.branchId)&&plain(x.reason))
  await get(M.Membership,{user:u._id,branch:x.branchId,status:'active',roles:'owner'},s)
  const d=await get(M.DriverProfile,{_id:param,status:'approved',documentsUntil:{$gt:new Date()}},s)
  await I.fence(s,[I.resource('driver',param)])
  return result(await updateVersion(M.Membership,{branch:x.branchId,user:d.user,status:'suspended',roles:'driver'},x.expectedVersion,{status:'active'},s))
})
post('/partner/drivers/:id/suspend',partner,'branchId expectedVersion',async({s,u,x,param})=>{
  check(id(x.branchId))
  await get(M.Membership,{user:u._id,branch:x.branchId,status:'active',roles:{$in:['owner','manager']}},s)
  const d=await get(M.DriverProfile,{_id:param},s)
  await I.fence(s,[I.resource('driver',param)])
  check(!await M.Assignment.exists({driver:param,active:true}).session(s),'IN_USE',409)
  return result(await updateVersion(M.Membership,{branch:x.branchId,user:d.user,status:'active',roles:'driver'},x.expectedVersion,{status:'suspended'},s))
})
router.get('/operations/history',authenticate,async(req,res)=>{
  const user=req.user
  // B4: pending/rejected partners and driver applicants may read their own
  // review history; bookings history still requires an approved partner.
  check(user.accountStatus==='active'&&
    (user.role==='partner'?['pending','rejected','approved'].includes(user.partnerStatus)
      :[...drivers,...customers].includes(user.role)),'FORBIDDEN',403)
  const n=Number(req.query.page||1)
  check(integer(n)&&n>0&&n<=100000)
  let model=M.OperationsReview,where={applicant:user._id},fields='kind vehicle status documentsUntil decisionReason decidedAt createdAt updatedAt'
  if(req.query.type==='assignments'){
    const driver=await get(M.DriverProfile,{user:user._id},null)
    model=M.Assignment;where={driver:driver._id};fields='booking state active createdAt'
  }else if(req.query.type==='bookings'){
    authorize(user,partner)
    const branches=await authorizedBranches(user)
    const delegated=await M.Membership.distinct('branch',{user:user._id,roles:'dispatcher',status:'active',branch:{$in:branches}})
    model=Booking;where={activeQuote:{$exists:true},$or:[{partner:user._id,branch:{$in:branches}},{branch:{$in:delegated}}]}
    fields='bookingNumber state pickupAt vehicle createdAt'
  }else check(req.query.type==='reviews')
  const rows=await model.find(where).sort({_id:-1}).skip((n-1)*25).limit(26).select(fields).lean()
  res.json({rows:rows.slice(0,25),more:rows.length>25})
})
router.get('/operations',authenticate,async(req,res)=>{
  const u=req.user,p=req.bookingPolicy
  // C5: every collection is bounded; `more` flags truncation explicitly.
  // Full history stays available through the paginated endpoints.
  const capped=async(query,cap)=>{const rows=await query.limit(cap+1);return{rows:rows.slice(0,cap),more:rows.length>cap}}
  const reviewsPage=await capped(M.OperationsReview.find({applicant:u._id}).select('kind vehicle status documentsUntil decisionReason decidedAt createdAt updatedAt').sort({_id:-1}),30)
  const reviews=reviewsPage.rows
  if(u.role==='partner'&&u.partnerStatus!=='approved')return res.json({reviews,onboarding:true,applicantKind:'partner',partnerStatus:u.partnerStatus,photosEnabled:false,more:{reviews:reviewsPage.more}})
  const membershipsPage=await capped(M.Membership.find({user:u._id,status:{$in:['active','invited','submitted']}}).populate('branch','branchCode status'),500)
  const branches=membershipsPage.rows.filter(m=>m.branch?.status==='active').map(m=>({membership:m._id,id:m.branch._id,name:m.branch.branchCode,status:m.status,roles:m.roles}))
  if(u.role!=='partner'){
    authorize(u,[...drivers,...customers])
    const d=await M.DriverProfile.findOne({user:u._id}).select('status documentsUntil statusReason statusChangedAt version')
    // B4 driver parity: a non-approved driver applicant gets the scoped
    // onboarding summary only -- no assignments, shifts or duty values.
    if(d&&d.status!=='approved')return res.json({reviews,branches,driver:d,onboarding:true,applicantKind:'driver',
      assignments:[],shifts:[],returnStates:[],photosEnabled:false,
      more:{reviews:reviewsPage.more,branches:membershipsPage.more,assignments:false,shifts:false,returnStates:false}})
    const assignmentsPage=d?await capped(M.Assignment.find({driver:d._id}).sort({active:-1,_id:-1}).select('booking state deadline active createdAt'),100):{rows:[],more:false}
    const shiftsPage=d?await capped(M.Shift.find({driver:d._id,end:{$gt:new Date()}}).sort({start:1}),50):{rows:[],more:false}
    const returnPage=d?await capped(M.BookingReturn.find({driver:d._id,state:{$in:['pending_ready','exception_open']}}).sort({_id:-1})
      .select('booking vehicle state actualReadyAt exceptionCase version'),50):{rows:[],more:false}
    return res.json({reviews,branches,driver:d,assignments:assignmentsPage.rows,shifts:shiftsPage.rows,returnStates:returnPage.rows,duty:p.dutySec,rest:p.restSec,
      more:{reviews:reviewsPage.more,branches:membershipsPage.more,assignments:assignmentsPage.more,shifts:shiftsPage.more,returnStates:returnPage.more}})
  }
  authorize(u,partner)
  const ids=branches.filter(b=>b.status==='active'&&b.roles.some(r=>['manager','owner','dispatcher'].includes(r))).map(b=>b.id)
  const owned=branches.filter(b=>b.roles.includes('owner')&&b.status==='active').map(b=>b.id)
  const dispatch=branches.filter(b=>b.roles.includes('dispatcher')&&b.status==='active').map(b=>b.id)
  const staffPage=await capped(M.Membership.find({branch:{$in:owned},roles:'dispatcher',status:{$ne:'revoked'}}).select('user status branch'),500)
  const where={partner:u._id,branch:{$in:ids}}
  const fleetPage=await capped(VehicleModel.find(where).select(specs+' branch version vehicleNumber vehicleStatus availabilityStatus adminApproval documentsUntil vehiclePhotos'),500)
  const fleet=fleetPage.rows
  const windowFilter={$or:[where,{branch:{$in:dispatch}}],activeQuote:{$exists:true}}
  const summary=await Booking.aggregate([{$match:{...where,activeQuote:{$exists:true}}},{$group:{_id:'$state',count:{$sum:1},cash:{$sum:'$reportedCash'},outstanding:{$sum:{$max:[0,{$subtract:['$duePaise',{$add:[{$ifNull:['$collectedPaise',0]},{$ifNull:['$onlinePaidPaise',0]}]}]}]}}}}])
  const bookingsPage=await capped(Booking.find(windowFilter).sort({_id:-1}).select('partner bookingNumber pickupAt state duePaise collectedPaise reportedCash branch dispatchDue vehicle'),100)
  const [statement]=await M.Posting.aggregate([{$match:{partner:u._id}},{$sort:{_id:-1}},...statementScope(u._id,ids),
    {$facet:{ledger:[{$limit:101},{$project:{booking:1,kind:1,amountPaise:1,createdAt:1}}],totals:[{$group:{_id:'$kind',amount:{$sum:'$amountPaise'}}}]}}])
  const ledger=statement.ledger.slice(0,100),totals=Object.fromEntries(statement.totals.map(r=>[r._id,r.amount]))
  const membersPage=await capped(M.Membership.find({branch:{$in:ids},roles:'driver'}).populate('user','firstName lastName'),500)
  const members=membersPage.rows
  const people=await M.DriverProfile.find({user:{$in:members.map(m=>m.user?._id)}}).select('user status documentsUntil').limit(500)
  const team=members.map(m=>({name:m.user?.firstName+' '+m.user?.lastName,branch:m.branch,status:m.status,version:m.version,driver:people.find(d=>d.user.equals(m.user?._id))}))
  const calendarPage=await capped(M.Commitment.find({resourceType:'vehicle',resourceId:{$in:fleet.map(v=>v._id)},end:{$gt:new Date()},$or:[{state:'active'},{state:'held',expiresAt:{$gt:new Date()}}]}).select('resourceId start end kind hold blockOwner expiresAt').sort({start:1}),500)
  const profile=await Profile.findOne({user:u._id}).select('businessName displayName phone address city __v')
  const returnPage=await capped(M.BookingReturn.find({partner:u._id,state:{$in:['pending_ready','exception_open']}}).sort({_id:-1})
    .select('booking vehicle driver state actualReadyAt exceptionCase version'),50)
  const oldCars=await VehicleModel.find({...oldSite,partner:u._id}).select('vehicleName vehicleNumber vehicleType fuelType seatCapacity').sort({_id:1}).limit(50)
  res.json({oldCars,reviews,staffList:staffPage.rows,photosEnabled:require('./photos').photosEnabled(req),branches,fleet,bookings:bookingsPage.rows,summary,ledger,totals,team,calendar:calendarPage.rows,profile,returnStates:returnPage.rows,
    vehicleCategories:categories(p),
    rates:Object.fromEntries(fleet.map(v=>[v.id,p.rates[v.id]])),
    more:{reviews:reviewsPage.more,branches:membershipsPage.more,staffList:staffPage.more,fleet:fleetPage.more,
      bookings:bookingsPage.more,ledger:statement.ledger.length>100,team:membersPage.more,calendar:calendarPage.more,returnStates:returnPage.more}})
})
// C3 support-triggered PIN rotation, invoked only from the staff case route
// in help.js (support scope + MFA + linked case are enforced there). This
// helper re-checks booking state and the rotation preconditions inside the
// caller's transaction and records a BookingEvent. It never computes or
// returns the PIN.
// OWNER DECISION FLAGGED: no rotation-cap policy value exists in config, so
// support-triggered rotation is conservatively capped at one per booking
// (customer self-recovery is unaffected) until the owner sets a real cap.
const SUPPORT_PIN_ROTATION_CAP=1;
router.supportRotatePin=async({s,bookingId,caseId,actor,reason,requestId,p})=>{
  const b=await get(Booking,{_id:bookingId,activeQuote:{$exists:true}},s);
  check(b.state==='arrived','ILLEGAL_STATE',409);
  const q=await get(M.Quote,{_id:b.activeQuote},s);
  const a=b.assignmentId?await get(M.Assignment,{_id:b.assignmentId,active:true},s):null;
  await rotatePin(s,a,p,q,async()=>{
    const prior=await M.BookingEvent.countDocuments({booking:b._id,type:'support-recover-pin'}).session(s);
    check(prior<SUPPORT_PIN_ROTATION_CAP,'PIN_ROTATION_CAP',409);
  });
  b.version++;
  b.$where={version:b.version-1};
  await b.save({session:s});
  await event(s,b,actor,'support-recover-pin',requestId,reason+' (case '+caseId+')');
  return {booking:b._id,customer:b.customer,partner:b.partner};
};
module.exports=router;
