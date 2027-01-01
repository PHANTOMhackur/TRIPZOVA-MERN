const router=require('express').Router()
const M=require('./models')
const {authenticate,allow}=require('./session')
const {check,id,date,integer,price}=require('./pricing')
const {transaction}=require('./transactions')
const I=require('./inventory')
const Vehicle=require('../models/Vehicle')
const {digest}=require('./core')
// No production promotion switch until funding and cancellation rules are signed off.
const enabled=()=>process.env.NODE_ENV==='test'&&process.env.TRIPZOVA_FIXTURE_PROMOTIONS==='approved'
const validText=x=>typeof x==='string'&&x.trim()&&x.length<=250
async function discount(data,code,user,s){
  // Launch scope is rides only: coupons stay off under owner policy even in
  // the test-fixture promotion mode.
  check(data.terms?.ownerPolicy?.scope?.coupons!==false,'PROMOTIONS_DISABLED',503)
  check(enabled(),'PROMOTIONS_DISABLED',503)
  check(typeof code==='string'&&/^[A-Z0-9_-]{3,40}$/.test(code))
  const now=new Date()
  const c=await M.RideCampaign.findOne({code,enabled:true,starts:{$lte:now},ends:{$gt:now}}).session(s)
  check(c&&['platform','partner'].includes(c.funder)&&typeof c.restoreOnCancel==='boolean'&&
    (c.funder!=='partner'||c.partner)&&(!c.partner||c.partner.equals(data.partner))&&(!c.vehicle||c.vehicle.equals(data.vehicle))&&
    (!c.from||c.from===data.journey.from)&&(!c.to||c.to===data.journey.to)&&!data.journey.stops?.length&&
    [c.limit,c.used,c.perCustomer,c.minPaise,c.capPaise].every(integer)&&c.used<c.limit&&data.totalPaise>=c.minPaise,'OFFER_UNAVAILABLE',409)
  check((c.fixedPaise==null)!==(c.bps==null)&&
    (integer(c.fixedPaise)||integer(c.bps)&&c.bps<=10000),'INVALID_OFFER',409)
  const count=await M.Redemption.countDocuments({customer:user,campaign:c._id,state:'used'}).session(s)
  check(count<c.perCustomer,'OFFER_LIMIT',409)
  const gross=data.totalPaise
  const amount=Math.min(c.capPaise,c.fixedPaise??Number(BigInt(gross)*BigInt(c.bps)/10000n))
  check(integer(amount)&&amount>0&&amount<gross,'INVALID_OFFER',409)
  data.terms.discount={campaign:c._id,version:c.version,code,amount,gross,funder:c.funder,restore:c.restoreOnCancel}
  data.breakdown.push({label:'discount',amountPaise:-amount})
  data.totalPaise-=amount
  data.expiresAt=new Date(Math.min(+data.expiresAt,+c.ends))
  data.fingerprint=digest(JSON.stringify([data.fingerprint,data.terms.discount]))
}
async function redeem(s,b,q){
  const d=q.terms.discount
  if(!d)return
  check(enabled(),'PROMOTIONS_DISABLED',503)
  const now=new Date()
  const c=await M.RideCampaign.findOneAndUpdate({_id:d.campaign,version:d.version,enabled:true,starts:{$lte:now},ends:{$gt:now},$expr:{$lt:['$used','$limit']}},
    {$inc:{used:1}},{session:s,returnDocument:'after'})
  check(c,'OFFER_EXHAUSTED',409)
  const filter={customer:b.customer,campaign:c._id,state:'used'}
  check(await M.Redemption.countDocuments(filter).session(s)<c.perCustomer,'OFFER_LIMIT',409)
  await M.Redemption.create([{...filter,booking:b._id,amountPaise:d.amount}],{session:s})
}
async function reverse(s,b){
  if(!b.policySnapshot?.discount?.restore)return
  const row=await M.Redemption.findOneAndUpdate({booking:b._id,state:'used'},{$set:{state:'reversed'}},{session:s})
  if(row)check((await M.RideCampaign.updateOne({_id:row.campaign,used:{$gt:0}},{$inc:{used:-1}},{session:s})).modifiedCount,'OFFER_CONFLICT',409)
}
function passenger(x,u){
  const other=x.forWhom==='other'
  check(!x.forWhom||['self','other'].includes(x.forWhom))
  if(other)check(validText(x.passengerName)&&typeof x.passengerPhone==='string'&&/^91[6-9]\d{9}$/.test(x.passengerPhone)&&x.contactConsent==='yes')
  else check(!x.passengerName&&!x.passengerPhone)
  return {owner:u._id,other,name:other?x.passengerName.trim():[u.firstName,u.lastName].join(' '),
    phone:other?x.passengerPhone:u.phoneVerified?u.phone:u.contactPhone||undefined,consentAt:other?new Date():undefined,
    requirements:x.requirements,instructions:x.instructions,notes:x.notes}
}
function tourFields(x){
  check([x.title,x.category].every(validText)&&id(x.vehicle)&&[x.minutes,x.capacity,x.pricePaise].every(n=>integer(n)&&n>0))
  for(const field of ['itinerary','inclusions','exclusions','places','dates'])check(Array.isArray(x[field])&&x[field].length<=100&&x[field].every(validText))
  check(x.itinerary.length&&x.places.length>=2&&x.places.length<=10&&x.dates.length&&x.places.every(k=>/^[\w-]{1,128}$/.test(k)))
  const dates=x.dates.map(date);check(dates.every(d=>d>new Date()))
  return {title:x.title,category:x.category,vehicle:x.vehicle,minutes:x.minutes,capacity:x.capacity,pricePaise:x.pricePaise,
    itinerary:x.itinerary,inclusions:x.inclusions,exclusions:x.exclusions,places:x.places,dates}
}
function tourPrice(p,v,t,pickupAt,riders,bags){
  // Tours are later than the rides-only launch under owner policy.
  check(p.ownerPolicy?.scope?.tours!==false,'TOURS_DISABLED',503)
  check(integer(riders)&&riders>0&&riders<=t.capacity&&t.dates.some(d=>+d===+date(pickupAt)),'INVALID_DEPARTURE',409)
  const data=price(p,v,{kind:'exact',key:String(v._id),from:t.places[0],to:t.places.at(-1),stops:t.places.slice(1,-1),trip:'one_way',timing:'scheduled',pickupAt,riders,bags})
  const extra=t.minutes*60-data.seconds
  check(extra>=0,'TOUR_TOO_SHORT',409)
  data.finish=new Date(+data.finish+extra*1000);data.end=new Date(+data.end+extra*1000)
  check(data.end-data.start<=p.dutySec*1000&&data.end<=new Date(p.validUntil),'OUTSIDE_POLICY',409)
  data.terms.tour={id:t._id,title:t.title,version:t.version,minutes:t.minutes,inclusions:t.inclusions,exclusions:t.exclusions,itinerary:t.itinerary}
  data.totalPaise=t.pricePaise;data.breakdown=[{label:'private tour package',amountPaise:t.pricePaise}]
  data.fingerprint=digest(JSON.stringify([data.fingerprint,data.terms.tour,t.pricePaise]))
  return data
}
async function quoteTour(p,v,x,s){
  const t=await M.TourProduct.findOne({_id:x.tourId,status:'published',vehicle:v._id,partner:v.partner}).session(s)
  check(t,'TOUR_UNAVAILABLE',409)
  return tourPrice(p,v,t,x.pickupAt,x.riders,x.bags)
}
async function lockTour(q,s){
  const t=q.terms.tour
  if(t)check((await M.TourProduct.updateOne({_id:t.id,version:t.version,status:'published'},{$inc:{locks:1}},{session:s})).matchedCount,'TOUR_CHANGED',409)
}
router.post('/tour-management',authenticate,allow('partner','admin'),async(req,res)=>{
  const {action,version,tourId,reason}=req.body,admin=req.user.role==='admin'
  check(['draft','publish','archive'].includes(action)&&validText(reason))
  if(admin)await require('./staff').access(req,'operations',true)
  else check(action==='draft','FORBIDDEN',403)
  if(tourId!==undefined)check(id(tourId)&&integer(version))
  const result=await transaction(async s=>{
    const row=tourId?await M.TourProduct.findOne({_id:tourId,version,...(admin?{}:{partner:req.user._id})}).session(s):new M.TourProduct()
    check(row&&(!tourId||id(tourId)&&integer(version)),'STALE_TOUR',409)
    if(action==='draft'){
      const fields=tourFields(req.body)
      const vehicle=await I.vehicle(s,fields.vehicle)
      check((admin||vehicle.partner.equals(req.user._id))&&fields.capacity<=vehicle.seatCapacity,'INVALID_OPERATOR',403)
      Object.assign(row,fields,{partner:vehicle.partner,status:'draft'})
    }else{
      check(tourId&&row.status==='draft'||tourId&&action==='archive')
      if(action==='publish'){
        const v=await I.vehicle(s,row.vehicle)
        check(v.partner.equals(row.partner)&&row.capacity<=v.seatCapacity)
        for(const d of row.dates)await I.eligible(s,tourPrice(req.bookingPolicy,v,row,d.toISOString(),row.capacity,0))
      }
      row.status=action==='publish'?'published':'archived'
    }
    row.version++;await row.save({session:s})
    await M.AuditLog.create([{actor:req.user._id,action:'tour.'+action+':'+reason,target:row.id,requestId:req.id}],{session:s})
    return {id:row.id,version:row.version,status:row.status}
  })
  res.json(result)
})
router.get('/tour-management',authenticate,allow('partner','admin'),async(req,res)=>{
  if(req.user.role==='admin')await require('./staff').access(req,'operations')
  const page=Number(req.query.page||1);check(integer(page)&&page>0&&page<=10000)
  const rows=await M.TourProduct.find(req.user.role==='admin'?{}:{partner:req.user._id}).sort({_id:-1}).skip((page-1)*20).limit(21)
  res.json({rows:rows.slice(0,20),more:rows.length>20})
})
router.get(['/tours','/tours/:id'],async(req,res)=>{
  const page=Number(req.query.page||1);check(integer(page)&&page>0&&page<=10000)
  const filter={status:'published',dates:{$gt:new Date()}}
  if(req.params.id){check(id(req.params.id));filter._id=req.params.id}
  if(req.query.category){check(validText(req.query.category));filter.category=req.query.category}
  const rows=await M.TourProduct.find(filter).sort({_id:-1}).skip((page-1)*12).limit(13)
  const items=[]
  for(const row of rows.slice(0,12)){
    try{
      const v=await I.vehicle(null,row.vehicle)
      if(!v.partner.equals(row.partner)||row.capacity>v.seatCapacity)continue
      const dates=[]
      for(const d of row.dates.filter(d=>d>new Date())){
        try{
          const q=tourPrice(req.bookingPolicy,v,row,d.toISOString(),1,0)
          await I.eligible(null,q)
          if(!await M.Commitment.exists({resourceType:'vehicle',resourceId:v._id,start:{$lt:q.end},end:{$gt:q.start},$or:[{state:'active'},{state:'held',expiresAt:{$gt:new Date()}}]}))dates.push(d)
        }catch(e){if(!e.publicCode)throw e}
      }
      items.push({...row.toObject(),dates,vehicleName:v.vehicleName,bags:v.luggageCapacity})
    }catch(e){if(!e.publicCode)throw e}
  }
  if(req.params.id)check(items.length,'NOT_FOUND',404)
  res.json({items,more:rows.length>12})
})
module.exports={router,enabled,discount,redeem,reverse,passenger,quoteTour,lockTour}
