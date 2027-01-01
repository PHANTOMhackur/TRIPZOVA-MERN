const router=require('express').Router()
const images=require('../services/images')
const {Evidence,EvidenceBlob,HelpCase,OperationsReview,AuditLog}=require('./models')
const {authenticate}=require('./session')
const {access}=require('./staff')
const {check,id,integer}=require('./pricing')
const {secret}=require('./core')
const {transaction}=require('./transactions')
const {documentPolicy,requiredTypes,validDocType}=require('./clearance')

// D3/Tranche-3 adapter contract (ClamAV-style scanner, see ownerPolicy.js).
// Retention target is 12 months after expiry/offboarding with no automated
// deletion (ownerPolicy.retentionUntil/deletionEligible); the injected
// retentionSec still governs blob expiry until that is wired to records.
// Uploads stay disabled (503 UPLOAD_DISABLED) until the
// host injects both adapters via app.locals. server.js injects Amazon S3 and
// GuardDuty (services/documents.js) only on the live server, once the owner
// has set every key, a retention period and the allow switch.
//   scanEvidence(bytes:Buffer) -> Promise<'clean'|anything else>
//     Only the exact verdict 'clean' marks evidence clean. Any other verdict
//     quarantines it (never downloadable, never counts for clearance). A
//     throw/rejection is scanner-down: 503 SCANNER_UNAVAILABLE and nothing
//     is stored -- a scanner failure can never produce a clean record.
//   retentionSec: integer seconds, 1..315360000, blob/evidence expiry.
//   evidenceStore (optional, default private Mongo blobs, no public URL):
//     put(key,bytes,expiresAt,session), get(key)->bytes|null,
//     remove(key,session?). put must be idempotent per key (transaction
//     retries may repeat it) and remove must be idempotent. jobs.purge
//     removes expired blobs; the store also needs its own age limit as the
//     orphan backstop. A malformed store disables uploads (503).
//   evidenceQuota (optional): {maxFiles?,maxBytes?} positive integers,
//     enforced per owner over non-deleted evidence inside the upload
//     transaction. Unset means no quota beyond the 10 MB per-file cap;
//     choosing quota values is an owner decision. Malformed quota fails
//     closed (503) rather than being ignored.
const privateMongo={
  put:(key,bytes,expiresAt,session)=>EvidenceBlob.create([{key,bytes,expiresAt}],{session}),
  get:async key=>(await EvidenceBlob.findOne({key,expiresAt:{$gt:new Date()}}).select('+bytes'))?.bytes,
  remove:(key,session)=>EvidenceBlob.deleteOne({key},{session})
}
// Pictures are re-encoded. A PDF is kept as sent (and always scanned), but not
// if it is locked or can run or carry something else.
async function accept(f){
  check(f&&['image/jpeg','image/png','application/pdf'].includes(f.mimetype),'INVALID_FILE')
  if(f.mimetype!=='application/pdf'){
    try{return await images.clean(f.buffer,f.mimetype)}catch{check(false,'INVALID_FILE')}
  }
  const text=f.buffer.toString('latin1')
  check(text.startsWith('%PDF-')&&text.slice(-2048).includes('%%EOF'),'INVALID_FILE')
  check(!/\/(Encrypt|JavaScript|Launch|EmbeddedFiles?|RichMedia)\b/.test(text),'PDF_NOT_ALLOWED')
  return {bytes:f.buffer,media:f.mimetype}
}
const EXTENSION={'image/jpeg':'jpg','image/png':'png','application/pdf':'pdf'}
const storeOf=req=>req.app.locals.evidenceStore||privateMongo
function adapters(req){
  const {scanEvidence,retentionSec,evidenceStore,evidenceQuota}=req.app.locals
  const storeOk=evidenceStore===undefined||
    ['put','get','remove'].every(name=>typeof evidenceStore?.[name]==='function')
  const quotaOk=evidenceQuota===undefined||(evidenceQuota&&typeof evidenceQuota==='object'&&
    Object.keys(evidenceQuota).every(k=>['maxFiles','maxBytes'].includes(k))&&
    Object.values(evidenceQuota).every(v=>integer(v)&&v>0))
  check(typeof scanEvidence==='function'&&integer(retentionSec)&&retentionSec>0&&retentionSec<=315360000&&
    storeOk&&quotaOk,'UPLOAD_DISABLED',503)
  return {scanEvidence,retentionSec,evidenceQuota}
}
const upload=require('multer')({limits:{fileSize:images.MAX_BYTES,files:1,fields:1,fieldSize:128}}).single('file')
router.use('/evidence',authenticate)
async function subject(req){
  const {type,target}=req.params
  check(['case','review'].includes(type)&&id(target))
  const item=type==='case'?await HelpCase.findById(target):await OperationsReview.findById(target)
  check(item,'NOT_FOUND',404)
  const owner=item.owner||item.applicant
  if(!owner.equals(req.user._id)){
    check(req.method==='GET'||req.method==='PATCH','FORBIDDEN',403)
    await access(req,type==='case'?item.kind:'operations',true)
  }
  return {filter:type==='case'?{caseId:target}:{review:target},kind:item.kind,review:type==='review',target}
}
const log=(req,action,target,session)=>AuditLog.create([{actor:req.user._id,action:'evidence.'+action,target:String(target),requestId:req.id}],{session})
router.get('/evidence/:type/:target',async(req,res)=>{
  const {filter,kind,review}=await subject(req)
  await log(req,'list',req.params.target)
  const rows=await Evidence.find(filter).select('status decision expiresAt size docType media').sort({_id:-1}).limit(51)
  res.json({enabled:Boolean(req.app.locals.scanEvidence&&req.app.locals.retentionSec),
    documentPolicyConfigured:review?requiredTypes(kind)!==null:Boolean(documentPolicy()),
    requiredDocTypes:review?requiredTypes(kind):null,
    rows:rows.slice(0,50),more:rows.length>50})
})
router.post('/evidence/:type/:target',async(req,res,next)=>{
  req.subject=await subject(req)
  adapters(req)
  upload(req,res,e=>next(e?Object.assign(Error(),{status:422,publicCode:e.code==='LIMIT_FILE_SIZE'?'FILE_TOO_LARGE':'INVALID_FILE'}):undefined))
},async(req,res)=>{
  const {scanEvidence,retentionSec,evidenceQuota}=adapters(req)
  // B3: every upload declares its document type (multipart field docType, or
  // ?docType=). For a review kind with a configured policy the type must be
  // one of its required types or the configured vocabulary; when the policy
  // is unconfigured any well-formed type is recorded and clearance stays
  // blocked until the owner supplies the list. Case attachments are not
  // clearance documents, so only well-formedness is enforced for them.
  const declared=typeof req.body?.docType==='string'?req.body.docType:req.query.docType
  const docType=typeof declared==='string'?declared.trim():''
  check(validDocType(docType),'INVALID_DOCUMENT_TYPE')
  if(req.subject.review){
    const required=requiredTypes(req.subject.kind)
    if(required?.length)
      check(required.includes(docType)||documentPolicy().vocabulary.includes(docType),'INVALID_DOCUMENT_TYPE')
  }
  const {bytes,media}=await accept(req.file)
  const evidenceStore=storeOf(req)
  // ClamAV adapter contract (ownerPolicy.scanEvidenceWith): only the exact
  // verdict 'clean' passes, anything else quarantines, scanner failure is
  // 503 with nothing stored. Fail-closed; no manual-only bypass.
  const status=await require('./ownerPolicy').scanEvidenceWith(scanEvidence,bytes)
  const storageKey=secret(),expiresAt=new Date(Date.now()+retentionSec*1000)
  let stored=false,row
  try{
    row=await transaction(async session=>{
      if(req.subject.review){
        const pending=await OperationsReview.updateOne({_id:req.subject.target,applicant:req.user._id,status:'pending'},{$set:{updatedAt:new Date()}},{session})
        check(pending.matchedCount,'REVIEW_CLOSED',409)
      }
      if(evidenceQuota){
        const [usage]=await Evidence.aggregate([{$match:{owner:req.user._id,status:{$ne:'deleted'}}},
          {$group:{_id:null,files:{$sum:1},bytes:{$sum:{$ifNull:['$size',0]}}}}]).session(session)
        check((evidenceQuota.maxFiles===undefined||(usage?.files||0)<evidenceQuota.maxFiles)&&
          (evidenceQuota.maxBytes===undefined||(usage?.bytes||0)+bytes.length<=evidenceQuota.maxBytes),
          'EVIDENCE_QUOTA_EXCEEDED',409)
      }
      stored=true // a put that throws after writing still needs compensation
      // A refused file is recorded but its bytes are never kept.
      if(status==='clean')await evidenceStore.put(storageKey,bytes,expiresAt,session)
      const [record]=await Evidence.create([{...req.subject.filter,owner:req.user._id,docType,storageKey,expiresAt,media,size:bytes.length,status}],{session})
      await log(req,'upload',record.id,session)
      return record
    })
  }catch(error){
    // Orphan cleanup: an external store cannot roll back with the Mongo
    // transaction, so compensate by removing the blob -- unless a committed
    // evidence row references it (unknown commit outcome), in which case the
    // blob is live and must be kept. Store-side expiry is the backstop.
    if(stored&&!await Evidence.exists({storageKey}).catch(()=>true))
      await evidenceStore.remove(storageKey).catch(()=>{})
    throw error
  }
  res.json({id:row.id,status,docType})
})
router.get('/evidence/:type/:target/:id',async(req,res)=>{
  const {filter}=await subject(req)
  check(id(req.params.id))
  const row=await Evidence.findOne({...filter,_id:req.params.id,status:'clean',expiresAt:{$gt:new Date()}}).select('+storageKey')
  check(row,'NOT_FOUND',404)
  const bytes=await storeOf(req).get(row.storageKey)
  check(bytes,'NOT_FOUND',404)
  await log(req,'download',row.id)
  const media=EXTENSION[row.media]?row.media:'image/png'
  res.set('Cache-Control','private, no-store').attachment('document.'+EXTENSION[media]).type(media).send(bytes)
})
router.patch('/evidence/:type/:target/:id',async(req,res)=>{
  check(req.user.role==='admin','FORBIDDEN',403)
  const {filter}=await subject(req),{decision,reason}=req.body
  check(id(req.params.id)&&['approved','rejected'].includes(decision)&&typeof reason==='string'&&reason.trim()&&reason.length<=180)
  await transaction(async session=>{
    const saved=await Evidence.updateOne({...filter,owner:{$ne:req.user._id},_id:req.params.id,status:'clean',decision:'pending',expiresAt:{$gt:new Date()}},{$set:{decision}},{session})
    check(saved.modifiedCount,'STALE_EVIDENCE',409)
    await log(req,decision+':'+reason,req.params.id,session)
  })
  res.json({decision})
})
router.delete('/evidence/:type/:target/:id',async(req,res)=>{
  const {filter}=await subject(req);check(id(req.params.id))
  const row=await transaction(async session=>{
    const deleted=await Evidence.findOneAndUpdate({...filter,_id:req.params.id,owner:req.user._id,decision:'pending',status:{$ne:'deleted'}},{$set:{status:'deleted'}},{session}).select('+storageKey')
    check(deleted,'NOT_FOUND',404)
    await log(req,'delete',deleted.id,session)
    return deleted
  })
  // Remove the blob only after the deletion commits, so an aborted
  // transaction cannot strand a live row without its blob. A failed removal
  // leaves an orphan bounded by store-side expiry; it is audited, and the
  // evidence is already deleted either way.
  try{await storeOf(req).remove(row.storageKey)}
  catch{await log(req,'delete-orphan',row.id).catch(()=>{})}
  res.json({deleted:true})
})
module.exports=router
