const router=require('express').Router()
const M=require('./models')
const User=require('../models/User'),Vehicle=require('../models/Vehicle'),Booking=require('../models/Booking'),Profile=require('../models/PartnerProfile')
const {check,id,integer}=require('./pricing')
const {authenticate,allow}=require('./session')
const {secret,digest}=require('./core')
const {transaction}=require('./transactions')
const client=[authenticate,allow('customer','traveller')]
const limit=require('express-rate-limit')({windowMs:600000,max:25})
const text=(value,max=180)=>{check(typeof value==='string'&&value.trim()&&value.length<=max);return value.trim()}
const oid=value=>{check(id(value));return value}
const found=value=>{check(value,'NOT_FOUND',404);return value}
const page=req=>{const n=Number(req.query.page||1);check(integer(n)&&n>0&&n<100000);return (n-1)*12}
const photos=v=>(v.vehiclePhotos||[]).filter(url=>typeof url==='string'&&/^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\//.test(url)).slice(0,10)
async function rating(filter){
  const [summary]=await M.RideReview.aggregate([{$match:{...filter,status:'published'}},{$group:{_id:null,count:{$sum:1},average:{$avg:'$rating'}}}])
  return summary?{count:summary.count,average:summary.average}:null
}
async function activePartner(target){
  return User.exists({_id:target,role:'partner',accountStatus:'active',partnerStatus:'approved'})
}
async function detail(kind,target){
  const v=kind==='vehicle'?await Vehicle.findOne({_id:target,vehicleStatus:'active',adminApproval:'approved'}):null
  if(kind==='vehicle'&&!v)return null
  const partner=v?.partner||target
  if(!await activePartner(partner))return null
  const business=await Profile.findOne({user:partner}).select('businessName displayName city -_id')
  const result={partner,name:business?.businessName||business?.displayName||'Operator',city:business?.city}
  if(v)Object.assign(result,{name:v.vehicleName,operator:result.name,category:v.categoryKey,model:v.modelKey,
    seats:v.seatCapacity,bags:v.luggageCapacity,features:v.features||[],photos:photos(v),ac:v.airConditioning,
    available:v.availabilityStatus==='available'&&v.documentsUntil>new Date()&&!!await M.Branch.exists({_id:v.branch,status:'active'})})
  return result
}
router.get('/discover/:kind/:id',async(req,res)=>{
  const {kind,id:target}=req.params
  check(['vehicle','operator'].includes(kind));oid(target)
  const item=found(await detail(kind,target))
  const filter=kind==='vehicle'?{vehicle:require('mongoose').Types.ObjectId.createFromHexString(target)}:{partner:require('mongoose').Types.ObjectId.createFromHexString(target)}
  const reviews=await M.RideReview.find({...filter,status:'published'}).sort({_id:-1}).skip(page(req)).limit(13).select('rating body reply createdAt')
  const fleetRows=kind==='operator'?await Vehicle.find({partner:target,vehicleStatus:'active',adminApproval:'approved',availabilityStatus:'available',documentsUntil:{$gt:new Date()}}).select('vehicleName categoryKey').sort({_id:-1}).limit(51):[]
  res.json({...item,fleet:fleetRows.slice(0,50),fleetMore:fleetRows.length>50,rating:await rating(filter),reviews:reviews.slice(0,12),more:reviews.length>12})
})
// C5: saved-item enrichment is batched (vehicles, partners, profiles,
// branches: 4 queries for the page) instead of detail() per row.
async function savedDetails(rows){
  const targets=rows.filter(r=>r.target&&['vehicle','operator'].includes(r.kind))
  if(!targets.length)return
  const vehicles=await Vehicle.find({_id:{$in:targets.filter(r=>r.kind==='vehicle').map(r=>r.target)},
    vehicleStatus:'active',adminApproval:'approved'}).lean()
  const vehicleById=new Map(vehicles.map(v=>[String(v._id),v]))
  const partnerIds=[...new Map(targets.map(r=>{
    const partner=r.kind==='vehicle'?vehicleById.get(String(r.target))?.partner:r.target
    return partner?[String(partner),partner]:null
  }).filter(Boolean)).values()]
  const [partners,profiles,branches]=await Promise.all([
    User.find({_id:{$in:partnerIds},role:'partner',accountStatus:'active',partnerStatus:'approved'}).select('_id').lean(),
    Profile.find({user:{$in:partnerIds}}).select('user businessName displayName city').lean(),
    M.Branch.find({_id:{$in:vehicles.map(v=>v.branch).filter(Boolean)},status:'active'}).select('_id').lean()
  ])
  const partnerOk=new Set(partners.map(u=>String(u._id)))
  const profileByPartner=new Map(profiles.map(pr=>[String(pr.user),pr]))
  const branchOk=new Set(branches.map(b=>String(b._id)))
  for(const row of targets){
    const v=row.kind==='vehicle'?vehicleById.get(String(row.target)):null
    if(row.kind==='vehicle'&&!v){row.item=null;continue}
    const partner=v?.partner||row.target
    if(!partnerOk.has(String(partner))){row.item=null;continue}
    const business=profileByPartner.get(String(partner))
    const result={partner,name:business?.businessName||business?.displayName||'Operator',city:business?.city}
    if(v)Object.assign(result,{name:v.vehicleName,operator:result.name,category:v.categoryKey,model:v.modelKey,
      seats:v.seatCapacity,bags:v.luggageCapacity,features:v.features||[],photos:photos(v),ac:v.airConditioning,
      available:v.availabilityStatus==='available'&&v.documentsUntil>new Date()&&branchOk.has(String(v.branch))})
    row.item=result
  }
}
router.get('/me/saved',...client,async(req,res)=>{
  // Tranche 9: optional kind filter; unfiltered response is unchanged.
  check(Object.keys(req.query).every(k=>k==='kind'));
  const where={owner:req.user._id};
  if(req.query.kind!==undefined){
    check(['vehicle','operator','route','home','work','custom','recent'].includes(req.query.kind));
    where.kind=req.query.kind;
  }
  const found=await M.SavedItem.find(where).sort({updatedAt:-1,_id:-1}).limit(201).lean()
  const rows=found.slice(0,200)
  await savedDetails(rows)
  res.json({rows,more:found.length>200})
})
router.post('/me/saved',...client,async(req,res)=>{
  const owner=req.user._id,{kind,target,places,label,itemId}=req.body
  check(['vehicle','operator','route','home','work','custom','recent'].includes(kind))
  let data={owner,kind}
  if(['vehicle','operator'].includes(kind)){
    found(await detail(kind,oid(target)))
    Object.assign(data,{target,key:target.toLowerCase()})
  }else{
    const keys=new Set(Object.keys(req.bookingPolicy?.routes||{}).flatMap(k=>k.split('>')))
    check(Array.isArray(places)&&places.every(k=>keys.has(k))&&(kind==='route'?places.length>=2&&places.length<=10:places.length===1))
    if(kind==='route')check(places.slice(1).every((b,i)=>req.bookingPolicy.routes[places[i]+'>'+b]))
    const title=['home','work'].includes(kind)?kind:kind==='recent'?places[0]:text(label,60)
    Object.assign(data,{label:title,places,key:kind==='route'?places.join(':'):title.toLowerCase()})
  }
  if(itemId){
    check(['custom','home','work','route'].includes(kind))
    found(await M.SavedItem.findOneAndUpdate({_id:oid(itemId),owner,kind},{$set:data}))
  }else await M.SavedItem.updateOne({owner,kind,key:data.key},{$set:data},{upsert:true})
  if(kind==='recent'){
    const old=await M.SavedItem.find({owner,kind}).sort({updatedAt:-1}).skip(10).select('_id')
    await M.SavedItem.deleteMany({owner,kind,_id:{$in:old.map(x=>x._id)}})
  }
  res.json({saved:true})
})
router.post('/me/saved/:id/remove',...client,async(req,res)=>{
  found(await M.SavedItem.findOneAndDelete({_id:oid(req.params.id),owner:req.user._id}))
  res.json({removed:true})
})
router.get('/me/preferences',...client,async(req,res)=>{
  const pref=await M.CustomerPrefs.findOne({owner:req.user._id})
  res.json({inApp:pref?.inApp!==false,email:pref?.email!==false,sms:pref?.sms!==false,
    channels:require('../services/messages').channels(),rewards:false,promotions:require('./products').enabled()})
})
router.post('/me/preferences',...client,async(req,res)=>{
  const body=req.body||{},keys=Object.keys(body)
  check(keys.length&&keys.every(k=>['inApp','email','sms'].includes(k)&&typeof body[k]==='boolean'))
  await M.CustomerPrefs.updateOne({owner:req.user._id},{$set:body},{upsert:true})
  res.json({saved:true})
})
async function owned(req){
  return found(await Booking.findOne({_id:oid(req.params.id),customer:req.user._id,activeQuote:{$exists:true}}))
}
router.get('/me/holds/:id/booking',...client,async(req,res)=>{
  const b=await Booking.findOne({holdId:oid(req.params.id),customer:req.user._id}).select('_id')
  res.set('Cache-Control','no-store').json({id:b?.id||null})
})
router.get('/me/records',...client,async(req,res)=>{
  // Tranche 9: state filter, booking-number prefix search and a capped,
  // audited CSV export of the customer's own records.
  check(Object.keys(req.query).every(k=>['page','state','search','csv'].includes(k)));
  const where={customer:req.user._id,activeQuote:{$exists:true}};
  if(req.query.state!==undefined){
    check(['requested','rejected','held','matching','confirmed','assigned','arrived',
      'in_progress','dropped','completed','cancelled','expired'].includes(req.query.state));
    where.state=req.query.state;
  }
  if(req.query.search!==undefined){
    check(typeof req.query.search==='string'&&/^[A-Za-z0-9-]{1,40}$/.test(req.query.search));
    where.bookingNumber={$regex:'^'+req.query.search.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),$options:'i'};
  }
  if(req.query.csv!==undefined){
    check(req.query.csv==='1'&&req.query.page===undefined);
    const rows=await Booking.find(where).sort({_id:-1}).limit(10001)
      .select('bookingNumber state duePaise collectedPaise createdAt').lean();
    check(rows.length<=10000,'EXPORT_TOO_LARGE',422);
    await M.AuditLog.create({actor:req.user._id,action:'export.records',target:'bookings',requestId:req.id});
    const lines=rows.map(b=>[b.bookingNumber,b.state,b.duePaise,b.collectedPaise||0,
      b.createdAt.toISOString()].join(','));
    return res.set('Cache-Control','no-store').attachment('booking-records.csv')
      .send(['bookingNumber,state,duePaise,collectedPaise,createdAt',...lines].join('\r\n'));
  }
  const rows=await Booking.find(where)
    .sort({_id:-1}).skip(page(req)).limit(13).select('bookingNumber state duePaise collectedPaise createdAt')
  res.set('Cache-Control','no-store').json({rows:rows.slice(0,12),more:rows.length>12})
})
router.get('/me/trips/:id',...client,async(req,res)=>{
  const b=await owned(req),booking=b._id
  const [share,review,passenger,cases]=await Promise.all([
    M.TripShare.findOne({booking,expiresAt:{$gt:new Date()}}).select('expiresAt'),
    M.RideReview.findOne({booking}).select('rating body status version createdAt'),
    M.Passenger.findOne({booking,owner:req.user._id}).select('-owner'),
    M.HelpCase.find({booking,owner:req.user._id}).select('category status createdAt').sort({_id:-1}).limit(21)
  ])
  res.json({share,review,passenger,cases:cases.slice(0,20),casesMore:cases.length>20,editSeconds:req.bookingPolicy?.reviewEditSec||0})
})
router.get('/me/trips/:id/record',...client,async(req,res)=>{
  const b=await owned(req)
  const q=await M.Quote.findById(b.activeQuote)
  const postingRows=await M.Posting.find({booking:b._id,kind:{$in:['fare','adjustment','cash','refund_due','discount']}}).sort({sequence:1}).limit(1001).select('kind amountPaise createdAt -_id')
  const postings=postingRows.slice(0,1000)
  res.attachment('trip-'+b.id+'.json').json({document:'Booking summary and acknowledged cash history. Not a tax invoice or online payment receipt.',
    booking:b.bookingNumber,status:b.state,currency:'INR',journey:q.journey,quotedPaise:q.totalPaise,breakdown:q.breakdown.map(({label,amountPaise})=>({label,amountPaise})),
    duePaise:b.duePaise,acknowledgedCashPaise:b.collectedPaise,onlinePaidPaise:b.onlinePaidPaise||0,outstandingPaise:Math.max(0,b.duePaise-(b.collectedPaise||0)-(b.onlinePaidPaise||0)),postings,postingsTruncated:postingRows.length>1000})
})
router.post('/me/trips/:id/share',...client,async(req,res)=>{
  const b=await owned(req),minutes=req.body.minutes
  if(req.body.revoke===true){
    await M.TripShare.deleteOne({booking:b._id,owner:req.user._id});return res.json({revoked:true})
  }
  check(integer(minutes)&&minutes>=1&&minutes<=1440&&['requested','confirmed','assigned','arrived','in_progress'].includes(b.state))
  const token=secret(),expiresAt=new Date(Date.now()+minutes*60000)
  await M.TripShare.updateOne({booking:b._id},{$set:{owner:req.user._id,digest:digest(token),expiresAt}},{upsert:true})
  res.json({token,expiresAt})
})
router.post('/shared-trip',async(req,res)=>{
  const {token}=req.body
  check(typeof token==='string'&&/^[a-f0-9]{64}$/.test(token))
  const link=found(await M.TripShare.findOne({digest:digest(token),expiresAt:{$gt:new Date()}}))
  const b=found(await Booking.findOne({_id:link.booking,customer:link.owner,state:{$nin:['cancelled','rejected','expired']}}))
  res.json({state:b.state,pickupAt:b.pickupAt,expiresAt:link.expiresAt})
})
router.post('/me/trips/:id/review',...client,limit,async(req,res)=>{
  const b=await owned(req),{rating,body,version}=req.body
  check(b.state==='completed','NOT_COMPLETED',409)
  check(integer(rating)&&rating>=1&&rating<=5)
  const fields={rating,body:text(body,1200),status:'pending'}
  if(version===undefined){
    try{await M.RideReview.create({...fields,booking:b._id,customer:b.customer,vehicle:b.vehicle,partner:b.partner})}
    catch(e){if(e.code===11000)check(false,'REVIEW_EXISTS',409);throw e}
  }
  else{
    const seconds=req.bookingPolicy?.reviewEditSec
    check(integer(version)&&integer(seconds)&&seconds>0,'EDIT_DISABLED',403)
    const updated=await M.RideReview.updateOne({booking:b._id,customer:b.customer,version,createdAt:{$gt:new Date(Date.now()-seconds*1000)}},
      {$set:fields,$unset:{reply:1,pendingReply:1},$inc:{version:1}})
    check(updated.modifiedCount,'EDIT_UNAVAILABLE',409)
  }
  res.json({status:'pending'})
})
router.post('/reviews/:id/report',...client,limit,async(req,res)=>{
  const review=found(await M.RideReview.findOne({_id:oid(req.params.id),status:'published'}))
  const reason=text(req.body.reason,400)
  // Tranche 9: reporting twice replays instead of erroring; the first
  // reason stands and no second report row is created.
  const existing=await M.ReviewReport.findOne({review:review._id,actor:req.user._id}).select('_id')
  if(existing)return res.json({reported:true,alreadyReported:true})
  try{await M.ReviewReport.create({review:review._id,actor:req.user._id,reason})}
  catch(e){if(e.code!==11000)throw e;return res.json({reported:true,alreadyReported:true})}
  res.json({reported:true,alreadyReported:false})
})
router.get('/reviews/inbox',authenticate,allow('partner','admin'),async(req,res)=>{
  const admin=req.user.role==='admin'
  if(admin){
    await require('./staff').access(req,'content')
    await M.AuditLog.create({actor:req.user._id,action:'read.reviews',target:'reviews',requestId:req.id})
  }
  // Tranche 9: moderation-queue status filter for staff (partners still see
  // published only) plus a rating/status summary for the same scope.
  check(Object.keys(req.query).every(k=>['page','status'].includes(k)));
  const where=admin?{}:{partner:req.user._id,status:'published'};
  if(req.query.status!==undefined){
    check(['pending','published','hidden'].includes(req.query.status));
    check(admin||req.query.status==='published','FORBIDDEN',403);
    where.status=req.query.status;
  }
  const rows=await M.RideReview.find(where).select('partner vehicle rating body status reply pendingReply version').sort({updatedAt:-1,_id:-1}).skip(page(req)).limit(13)
  const reports=admin?await M.ReviewReport.find({review:{$in:rows.map(r=>r._id)}}).select('review reason'):[]
  const scope=admin?{}:{partner:req.user._id};
  const [published,byStatus]=await Promise.all([
    M.RideReview.aggregate([{$match:{...scope,status:'published'}},
      {$group:{_id:null,count:{$sum:1},average:{$avg:'$rating'}}}]),
    admin?M.RideReview.aggregate([{$group:{_id:'$status',count:{$sum:1}}}]):[]]);
  res.json({rows:rows.slice(0,12),more:rows.length>12,reports,
    summary:{published:published[0]?{count:published[0].count,average:published[0].average}:null,
      ...(admin?{byStatus:Object.fromEntries(byStatus.map(r=>[r._id,r.count]))}:{})}})
})
router.post('/reviews/:id/reply',authenticate,allow('partner'),limit,async(req,res)=>{
  check(integer(req.body.version))
  found(await M.RideReview.findOneAndUpdate({_id:oid(req.params.id),partner:req.user._id,status:'published',version:req.body.version},
    {$set:{pendingReply:text(req.body.body,800)},$inc:{version:1}}))
  res.json({pending:true})
})
router.post('/reviews/:id/moderate',authenticate,allow('admin'),async(req,res)=>{
  await require('./staff').access(req,'content',true)
  const {action,version,reason}=req.body
  check(integer(version)&&['published','hidden','approveReply','rejectReply'].includes(action))
  await transaction(async session=>{
    const review=found(await M.RideReview.findOne({_id:oid(req.params.id),version}).session(session))
    if(action.endsWith('Reply')){
      check(review.pendingReply)
      if(action==='approveReply')review.reply=review.pendingReply
      review.pendingReply=undefined
    }else review.status=action
    review.version++;await review.save({session})
    await M.AuditLog.create([{actor:req.user._id,action:'review.'+action+':'+text(reason),target:review.id,requestId:req.id}],{session})
  })
  res.json({saved:true})
})
module.exports={router,photos,rating}
