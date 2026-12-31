const {ScheduleHead,Commitment,Shift,Branch,Membership,DriverProfile,Assignment}=require('./models');
const User=require('../models/User');
const Vehicle=require('../models/Vehicle');
const Booking=require('../models/Booking');
const {check}=require('./pricing');
const {reserve}=require('./transactions');
const resource=(resourceType,resourceId)=>({resourceType,resourceId});
async function fence(s,resources){
  const sorted=new Map(resources.map(r=>[r.resourceType+':'+r.resourceId,r]));
  for(const k of [...sorted.keys()].sort()){
    const lock=await ScheduleHead.updateOne(sorted.get(k),{$inc:{version:1}},{session:s});
    check(lock.matchedCount,'SCHEDULE_NOT_READY',409);
  }
}
async function vehicle(s,id,until=new Date()){
  const v=await Vehicle.findOne({_id:id,vehicleStatus:'active',availabilityStatus:'available',
    adminApproval:'approved',documentsUntil:{$gte:until},canonicalRegistration:{$type:'string'}}).session(s);
  check(v?.branch && v.canonicalRegistration && await Branch.exists({_id:v.branch,status:'active'}).session(s)
    && await User.exists({_id:v.partner,role:'partner',partnerStatus:'approved',accountStatus:'active'}).session(s),'VEHICLE_UNAVAILABLE',409);
  const {clearance}=require('./clearance')
  await clearance(v.partner,'commercial',until,s)
  await clearance(v.partner,'vehicle',until,s,v._id)
  check(!await Booking.exists({vehicle:id,activeQuote:{$exists:false},bookingStatus:{$in:['pending','confirmed']}}).session(s),'LEGACY_CONFLICT',409);
  return v;
}
async function eligible(s,q){
  const v=await vehicle(s,q.vehicle,q.end);
  const j=q.journey;
  check(v.branch.equals(q.branch)&&v.partner.equals(q.partner)&&v.seatCapacity>=j.riders&&v.luggageCapacity>=j.bags&&
    ({exact:String(v._id),category:v.categoryKey,model:v.modelKey})[j.kind]===j.key,'VEHICLE_CHANGED',409);
  return v;
}
async function driver(s,id,branch,until){
  const d=await DriverProfile.findOne({_id:id,status:'approved',documentsUntil:{$gte:until}}).session(s);
  check(d && await Membership.exists({user:d.user,branch,status:'active',roles:'driver'}).session(s)
    && await User.exists({_id:d.user,role:'driver',accountStatus:'active'}).session(s),'DRIVER_UNAVAILABLE',409);
  await require('./clearance').clearance(d.user,'driver',until,s)
  return d;
}
async function duty(s,id,q,p){
  const d=await driver(s,id,q.branch,q.end);
  const shift=await Shift.findOne({driver:id,branch:q.branch,kind:'duty',start:{$lte:q.start},end:{$gte:q.end}}).session(s);
  check(shift && shift.end-shift.start<=p.dutySec*1000,'OFF_SHIFT',409);
  if(p.ownerPolicy){
    // Owner duty caps (8h driving / 8h duty per rolling 24h, 30m rest after
    // at most 4 continuous hours) evaluated transactionally over the
    // driver's existing commitments plus this candidate. Commitment
    // duration is the conservative driving proxy; declared offline work is
    // loaded from DeclaredWork records (Tranche 4).
    const owner=require('./ownerPolicy');
    const from=new Date(+q.start-86400000),to=new Date(+q.end+86400000);
    const rows=await Commitment.find({resourceType:'driver',resourceId:id,state:'active',
      start:{$lt:to},end:{$gt:from}}).select('start end booking').limit(200).session(s);
    const periods=rows.filter(r=>!q.booking||String(r.booking)!==String(q.booking))
      .map(r=>({start:r.start,end:r.end}));
    // Tranche 4: declared offline/other-platform work counts toward caps.
    const declaredWork=await require('./ownerOps').declaredWorkFor(s,id,from,to);
    const verdict=owner.evaluateDuty(p.ownerPolicy,{periods,declaredWork,candidate:{start:q.start,end:q.end}});
    check(verdict.ok,verdict.violations[0]||'DUTY_CONFLICT',409);
  }
  return d;
}
async function occupy(s,r,q,b){
  // Reuse the same write fence and overlap predicate as holds.
  await reserve(s,[r],{start:q.start,end:q.end,hold:b.holdId,expiresAt:new Date(Date.now()+60000)});
  await Commitment.updateOne({...r,hold:b.holdId,state:'held'},{$set:{booking:b._id,state:'active',kind:'trip'},$unset:{expiresAt:1}},{session:s});
}
async function release(s,b,onlyDriver=false){
  const filter={booking:b._id,state:'active'};
  if(onlyDriver)filter.resourceType='driver';
  const claims=await Commitment.find(filter).session(s);
  await fence(s,claims.map(c=>resource(c.resourceType,c.resourceId)));
  await Commitment.updateMany(filter,{$set:{state:'released'}},{session:s});
  if(b.assignmentId){
    await Assignment.updateOne({_id:b.assignmentId},{$set:{active:false,state:b.state==='completed'?'completed':'withdrawn'}},{session:s});
    b.assignmentId=undefined;
  }
}
module.exports={resource,fence,vehicle,eligible,driver,duty,occupy,release};
