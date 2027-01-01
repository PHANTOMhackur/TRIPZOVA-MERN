const router=require('express').Router()
const M=require('./models')
const Vehicle=require('../models/Vehicle')
const {authenticate,authorize}=require('./session')
const {access}=require('./staff')
const {check,id,integer}=require('./pricing')
const {transaction}=require('./transactions')

// B5 PhotoStage producer + moderation backend, fail-closed.
//
// Producer adapter contract (injected by the host as
// app.locals.photoStageProvider; server.js injects Cloudinary,
// services/vehiclePhotos.js, only on the live server once the owner allows it.
// Otherwise staging returns 503 PHOTO_UPLOAD_DISABLED and creates nothing):
//   needsFile: true when a multipart picture (field "file") is required
//   prepare(file) -> Promise<{bytes}>, throws when it is not a picture
//   remove({owner,vehicle,requestKey}) deletes a refused or withdrawn photo
//   stage({owner,vehicle,requestKey,bytes?}) -> Promise<{url,expiresAt}>
//     Must be idempotent per requestKey, must return a public photo URL on
//     the already-approved host shape (res.cloudinary.com image upload, the
//     same shape attach/public rendering accept) and a future expiry. Any
//     other result, or a throw, stages nothing (503). Choosing/enabling a
//     real provider, its retention/expiry values and the moderation
//     standard are owner decisions; this module only enforces binding,
//     provenance and lifecycle once a provider is approved and injected.
//
// Lifecycle: pending --(content staff + MFA, reason)--> approved|rejected
//            pending --(owner withdraw)--> withdrawn
//            approved --(fleet photo attach, engine.js)--> attached (once)
// Expired pending/approved stages cannot be moderated or attached; the TTL
// index removes unattached stages at expiresAt. Public fleet photos stay
// distinct from private evidence: no evidence route reads PhotoStage and
// no photo route reads Evidence.

const PHOTO_URL=/^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\//
const MAX_PENDING_PER_VEHICLE=10
const reasonOf=value=>typeof value==='string'&&value.trim()&&value.length<=180?value.trim():null
const view=row=>({_id:row._id,owner:row.owner,vehicle:row.vehicle,url:row.url,status:row.status,
  expiresAt:row.expiresAt||null,expired:Boolean(row.expiresAt&&row.expiresAt<=new Date()),
  moderationReason:row.moderationReason||null,moderatedAt:row.moderatedAt||null,
  attachedAt:row.attachedAt||null,version:row.version||0,createdAt:row.createdAt})

function provider(req){
  const adapter=req.app.locals.photoStageProvider
  check(adapter&&typeof adapter.stage==='function','PHOTO_UPLOAD_DISABLED',503)
  return adapter
}
const photosEnabled=req=>typeof req.app.locals.photoStageProvider?.stage==='function'

const upload=require('multer')({limits:{fileSize:require('../services/images').MAX_BYTES,files:1,fields:0}}).single('file')
// Best effort: a photo that stays behind was never shown to customers.
const discard=(req,row)=>Promise.resolve(req.app.locals.photoStageProvider?.remove?.({owner:row.owner,vehicle:row.vehicle,requestKey:row.stageKey}))
  .catch(()=>console.warn('{"event":"photo.remove-failed"}'))

async function ownVehicle(req,vehicleId){
  authorize(req.user,['partner'])
  check(id(vehicleId))
  const vehicle=await Vehicle.findOne({_id:vehicleId,partner:req.user._id,vehicleStatus:{$ne:'inactive'}})
  check(vehicle,'NOT_FOUND',404)
  check(await M.Branch.exists({_id:vehicle.branch,status:'active'})&&
    await M.Membership.exists({user:req.user._id,branch:vehicle.branch,status:'active',
      roles:{$in:['owner','manager','dispatcher']}}),'BRANCH_DENIED',403)
  return vehicle
}

// Stage one photo for an owned vehicle. The provider call happens outside
// any transaction; the stage row + audit are written in one transaction.
// Idempotency-Key is required and bound to (owner,vehicle): a replay
// returns the existing stage without calling the provider again.
router.post('/partner/fleet/:id/photos/stage',authenticate,async(req,res,next)=>{
  provider(req)
  req.vehicle=await ownVehicle(req,req.params.id)
  upload(req,res,e=>next(e?Object.assign(Error(),{status:422,publicCode:e.code==='LIMIT_FILE_SIZE'?'FILE_TOO_LARGE':'INVALID_FILE'}):undefined))
},async(req,res)=>{
  const adapter=provider(req),vehicle=req.vehicle
  const key=req.get('Idempotency-Key')
  check(typeof key==='string'&&/^[\w:-]{8,128}$/.test(key),'INVALID_KEY')
  check(req.body&&Object.keys(req.body).length===0)
  const existing=await M.PhotoStage.findOne({owner:req.user._id,vehicle:vehicle._id,stageKey:key})
  if(existing)return res.json(view(existing))
  const pending=await M.PhotoStage.countDocuments({owner:req.user._id,vehicle:vehicle._id,
    status:'pending',expiresAt:{$gt:new Date()}})
  check(pending<MAX_PENDING_PER_VEHICLE,'PHOTO_STAGE_LIMIT',409)
  let bytes,staged
  if(adapter.needsFile){
    check(req.file,'INVALID_FILE')
    try{bytes=(await adapter.prepare(req.file)).bytes}catch{check(false,'INVALID_FILE')}
  }
  try{staged=await adapter.stage({owner:req.user._id,vehicle:vehicle._id,requestKey:key,...(bytes?{bytes}:{})})}
  catch{check(false,'PHOTO_UPLOAD_DISABLED',503)}
  const expiresAt=staged?.expiresAt instanceof Date?staged.expiresAt:new Date(staged?.expiresAt)
  check(typeof staged?.url==='string'&&PHOTO_URL.test(staged.url)&&
    Number.isFinite(+expiresAt)&&expiresAt>new Date(),'PHOTO_PROVIDER_INVALID',503)
  const row=await transaction(async session=>{
    // Re-check ownership/binding inside the transaction: the vehicle may
    // have been archived or transferred while the provider call ran.
    check(await Vehicle.exists({_id:vehicle._id,partner:req.user._id,vehicleStatus:{$ne:'inactive'}}).session(session),
      'NOT_FOUND',404)
    const [created]=await M.PhotoStage.create([{owner:req.user._id,vehicle:vehicle._id,url:staged.url,
      status:'pending',expiresAt,stageKey:key}],{session})
    await M.AuditLog.create([{actor:req.user._id,action:'photo.stage',target:String(created._id),
      requestId:req.id}],{session})
    return created
  })
  res.status(201).json(view(row))
})

router.get('/partner/fleet/:id/photos',authenticate,async(req,res)=>{
  const vehicle=await ownVehicle(req,req.params.id)
  const {after,limit='20'}=req.query
  check(Object.keys(req.query).every(k=>['after','limit'].includes(k))&&
    typeof limit==='string'&&/^[1-9]\d?$/.test(limit)&&(!after||id(after)))
  const rows=await M.PhotoStage.find({owner:req.user._id,vehicle:vehicle._id,
    ...(after?{_id:{$lt:after}}:{})}).sort({_id:-1}).limit(Number(limit)+1)
  const more=rows.length>Number(limit)
  if(more)rows.pop()
  res.json({photosEnabled:photosEnabled(req),rows:rows.map(view),more,
    nextCursor:more?rows.at(-1)._id:null})
})

router.post('/partner/fleet/:id/photos/:stageId/withdraw',authenticate,async(req,res)=>{
  const vehicle=await ownVehicle(req,req.params.id)
  check(id(req.params.stageId))
  const row=await transaction(async session=>{
    const updated=await M.PhotoStage.findOneAndUpdate(
      {_id:req.params.stageId,owner:req.user._id,vehicle:vehicle._id,status:'pending'},
      {$set:{status:'withdrawn'},$inc:{version:1}},{session,returnDocument:'after'})
    check(updated,'STALE_PHOTO_STAGE',409)
    await M.AuditLog.create([{actor:req.user._id,action:'photo.withdraw',target:String(updated._id),
      requestId:req.id}],{session})
    return updated
  })
  await discard(req,row)
  res.json(view(row))
})

// Moderation queue: content scope + unexpired MFA elevation (staff.access
// enforces both), bounded, audited read. Staff see the URL because they
// must inspect the photo to moderate it.
router.get('/control/photos',authenticate,async(req,res)=>{
  await access(req,'content')
  const {status='pending',after,limit='20'}=req.query
  check(Object.keys(req.query).every(k=>['status','after','limit'].includes(k))&&
    ['pending','approved','rejected','withdrawn','attached'].includes(status)&&
    typeof limit==='string'&&/^[1-9]\d?$/.test(limit)&&(!after||id(after)))
  const rows=await M.PhotoStage.find({status,...(after?{_id:{$lt:after}}:{})})
    .sort({_id:-1}).limit(Number(limit)+1)
  const more=rows.length>Number(limit)
  if(more)rows.pop()
  await M.AuditLog.create({actor:req.user._id,action:'read.photos',target:'photos',requestId:req.id})
  res.json({rows:rows.map(view),more,nextCursor:more?rows.at(-1)._id:null})
})

router.post('/control/photos/:id/decision',authenticate,async(req,res)=>{
  await access(req,'content',true)
  const {decision,reason,expectedVersion}=req.body||{}
  const why=reasonOf(reason)
  check(id(req.params.id)&&['approved','rejected'].includes(decision)&&why&&integer(expectedVersion))
  const row=await transaction(async session=>{
    const updated=await M.PhotoStage.findOneAndUpdate(
      {_id:req.params.id,status:'pending',expiresAt:{$gt:new Date()},
        owner:{$ne:req.user._id},version:expectedVersion},
      {$set:{status:decision,moderatedBy:req.user._id,moderatedAt:new Date(),moderationReason:why},
        $inc:{version:1}},{session,returnDocument:'after'})
    check(updated,'STALE_PHOTO_STAGE',409)
    await M.AuditLog.create([{actor:req.user._id,action:'photo.'+decision+':'+why,
      target:String(updated._id),requestId:req.id}],{session})
    return updated
  })
  if(decision==='rejected')await discard(req,row)
  res.json(view(row))
})

module.exports={router,photosEnabled,PHOTO_URL}
