const router=require('express').Router()
const M=require('./models')
const {authenticate}=require('./session')
const {check,id,integer}=require('./pricing')
const {requiredTypes}=require('./clearance')

// B4 scoped onboarding surface.
//
// Own-data only, for applicants who must not reach inventory:
//   - partners whose partnerStatus is pending/rejected (authorize() in
//     session.js blocks them from every partner/inventory route), and
//   - driver applicants: a DriverProfile in any status held by a
//     customer/traveller/driver account (the profile is created pending and
//     the account only becomes role 'driver' on approval, so pending parity
//     means the pre-approval account can read its own review/history).
// Approved partners/drivers may also read their own history here; the
// `onboarding` flag is then false. Customers without a driver profile and
// admins are refused: this is not a staff or inventory surface, and no
// fleet/branch/booking/ledger field is ever projected.
//
// Approval history is the applicant's own OperationsReview decisions
// (status, decisionReason, decidedAt; pre-B4 rows fall back to updatedAt)
// plus, for partners, their own account approve/reject audit events with
// the recorded reason. Staff actor ids are never projected.

const REVIEW_FIELDS='kind vehicle status documentsUntil decisionReason decidedAt createdAt updatedAt'
const reviewView=row=>({
  _id:row._id,kind:row.kind,vehicle:row.vehicle||null,status:row.status,
  documentsUntil:row.documentsUntil||null,
  decisionReason:row.status==='pending'?null:(row.decisionReason||null),
  decidedAt:row.status==='pending'?null:(row.decidedAt||row.updatedAt||null),
  createdAt:row.createdAt,updatedAt:row.updatedAt,
  // Required document types for this kind when a document policy is
  // configured (B3); null means unconfigured and approvals stay blocked.
  requiredDocTypes:requiredTypes(row.kind),
})

async function applicant(req){
  const u=req.user
  check(u.accountStatus==='active','FORBIDDEN',403)
  if(u.role==='partner'){
    check(['pending','rejected','approved'].includes(u.partnerStatus),'FORBIDDEN',403)
    return {kind:'partner',onboarding:u.partnerStatus!=='approved',partnerStatus:u.partnerStatus}
  }
  check(['customer','traveller','driver'].includes(u.role),'FORBIDDEN',403)
  const driver=await M.DriverProfile.findOne({user:u._id})
    .select('status documentsUntil statusReason statusChangedAt version').lean()
  check(driver,'FORBIDDEN',403)
  return {kind:'driver',onboarding:driver.status!=='approved',driver}
}

function paging(req){
  const {after,limit='20'}=req.query
  check(Object.keys(req.query).every(k=>['after','limit'].includes(k))&&
    typeof limit==='string'&&/^[1-9]\d?$/.test(limit)&&(!after||id(after)))
  return {where:after?{_id:{$lt:after}}:{},limit:Number(limit)}
}

async function history(user,pg){
  const rows=await M.OperationsReview.find({applicant:user._id,...pg.where})
    .select(REVIEW_FIELDS).sort({_id:-1}).limit(pg.limit+1).lean()
  const more=rows.length>pg.limit
  if(more)rows.pop()
  return {rows:rows.map(reviewView),more,nextCursor:more?rows.at(-1)._id:null}
}

router.get('/onboarding',authenticate,async(req,res)=>{
  const scope=await applicant(req)
  const page=await history(req.user,{where:{},limit:20})
  const body={onboarding:scope.onboarding,applicantKind:scope.kind,
    reviews:page.rows,more:{reviews:page.more},nextCursor:page.nextCursor}
  if(scope.kind==='partner'){
    body.partnerStatus=scope.partnerStatus
    // Own account decision events only, bounded, reason without actor.
    const events=await M.AuditLog.find({target:String(req.user._id),
      action:/^account\.(approved|rejected):/}).select('action createdAt').sort({_id:-1}).limit(21).lean()
    body.accountDecisions=events.slice(0,20).map(e=>({
      action:e.action.startsWith('account.approved')?'approved':'rejected',
      reason:e.action.slice(e.action.indexOf(':')+1).trim()||null,at:e.createdAt}))
    body.more.accountDecisions=events.length>20
  }else{
    const d=scope.driver
    body.driver={id:d._id,status:d.status,documentsUntil:d.documentsUntil||null,
      statusReason:d.status==='pending'?null:(d.statusReason||null),
      statusChangedAt:d.statusChangedAt||null,version:d.version}
  }
  res.json(body)
})

router.get('/onboarding/history',authenticate,async(req,res)=>{
  await applicant(req)
  res.json(await history(req.user,paging(req)))
})

router.get('/onboarding/reviews/:id',authenticate,async(req,res)=>{
  await applicant(req)
  check(id(req.params.id))
  const row=await M.OperationsReview.findOne({_id:req.params.id,applicant:req.user._id})
    .select(REVIEW_FIELDS).lean()
  check(row,'NOT_FOUND',404)
  // Evidence metadata for the applicant's own review, bounded. The evidence
  // bytes themselves stay behind the audited evidence routes.
  const evidence=await M.Evidence.find({review:row._id,status:{$ne:'deleted'}})
    .select('docType status decision expiresAt size createdAt').sort({_id:-1}).limit(51).lean()
  const exemptions=await M.DocumentExemption.find({review:row._id,revokedAt:null})
    .select('docType expiresAt createdAt').sort({_id:-1}).limit(51).lean()
  res.json({review:reviewView(row),
    evidence:evidence.slice(0,50),evidenceMore:evidence.length>50,
    exemptions:exemptions.slice(0,50),exemptionsMore:exemptions.length>50})
})

module.exports={router,applicant,reviewView}
