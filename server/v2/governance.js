const M=require('./models')
const User=require('../models/User'),Vehicle=require('../models/Vehicle'),Booking=require('../models/Booking')
const {check,id,integer}=require('./pricing')
const {access,changeStaff}=require('./staff')
const I=require('./inventory')
const reason=x=>typeof x==='string'&&x.trim()&&x.length<=180
const router=require('express').Router()
const {authenticate,allow,publicUser}=require('./session')
router.post('/profile',authenticate,allow('customer','traveller'),async(req,res)=>{
  const fields=['firstName','lastName','city','address']
  check(Object.keys(req.body).every(k=>fields.includes(k))&&fields.slice(0,2).every(k=>reason(req.body[k])))
  const data={}
  for(const [k,v] of Object.entries(req.body)){check(typeof v==='string'&&v.length<=180);data[k]=v.trim()}
  const user=await User.findOneAndUpdate({_id:req.user._id,authVersion:req.user.authVersion},{$set:data},{returnDocument:'after',runValidators:true})
  check(user,'STALE_PROFILE',409);res.json(publicUser(user))
})
router.get('/privacy',authenticate,async(req,res)=>res.json(await M.PrivacyRequest.findOne({owner:req.user._id})||{}))
router.post('/privacy',authenticate,allow('customer','traveller'),async(req,res)=>{
  const {action,consent}=req.body
  check(['request','withdraw','preferences'].includes(action)&&typeof consent==='boolean')
  const data={consent}
  if(action!=='preferences')data.status=action==='request'?'requested':'withdrawn'
  res.json(await M.PrivacyRequest.findOneAndUpdate({owner:req.user._id},{$set:data},{upsert:true,returnDocument:'after'}))
})
async function report(req,res){
  const match={activeQuote:{$exists:true}}
  if(req.query.id){check(id(req.query.id));match._id=req.query.id}
  for(const field of ['partner','_id'])if(req.query[field]){check(id(req.query[field]));match[field]=req.query[field]}
  const page=Number(req.query.page||1);check(integer(page)&&page>0&&page<=100000)
  for(const k of ['from','to'])if(req.query[k]){
    const value=req.query[k]
    check(typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value)))
    match.createdAt??={}
    match.createdAt[k==='from'?'$gte':'$lt']=new Date(Date.parse(value)+(k==='to'?86400000:0))
  }
  const rows=await Booking.aggregate([{$match:Booking.find(match).cast()},{$sort:{_id:-1}},{$skip:(page-1)*20},{$limit:21},
    {$lookup:{from:'postings',localField:'_id',foreignField:'booking',as:'entries'}},
    {$project:{partner:1,state:1,bookingNumber:1,duePaise:1,collectedPaise:1,onlinePaidPaise:1,reportedCash:1,completedAt:1,'policySnapshot.commissionBps':1,'policySnapshot.version':1,'policySnapshot.ownerPolicy':1,'policySnapshot.fare':1,entries:1}}])
  res.json({more:rows.length>20,rows:rows.slice(0,20).map(b=>{
    const sum=kind=>b.entries.filter(e=>e.kind===kind).reduce((n,e)=>n+e.amountPaise,0)
    const fare=sum('fare')+sum('discount')+sum('adjustment'),subsidy=sum('platform_subsidy'),cash=sum('cash'),commission=sum('commission'),correction=sum('settlement_adjustment')
    const ownerPolicy=require('./ownerPolicy')
    const passThrough=Math.min((b.duePaise||0)+subsidy,b.policySnapshot?.fare?.passThroughPaise||0)
    const gst=Math.min((b.duePaise||0)+subsidy-passThrough,b.policySnapshot?.fare?.gst?.totalGstPaise||0)
    const expected=b.policySnapshot?.ownerPolicy
      ? ownerPolicy.commissionFor(b.policySnapshot.ownerPolicy,{payablePaise:b.duePaise||0,
          platformSubsidyPaise:subsidy,passThroughPaise:passThrough,gstPaise:gst}).commissionPaise
      : integer(b.policySnapshot?.commissionBps)?Number((BigInt(b.duePaise||0)*BigInt(b.policySnapshot.commissionBps)+5000n)/10000n):null
    const mismatch=fare!==b.duePaise||cash!==b.collectedPaise||b.reportedCash!=null&&b.reportedCash!==cash||
      b.state==='completed'&&(expected!==commission||sum('earnings')!==fare+subsidy-commission||sum('net_pending')!==fare+subsidy-commission-cash)
    return {_id:b._id,booking:b.bookingNumber,partner:b.partner,state:b.state,policy:b.policySnapshot?.version,
      farePaise:fare,discountPaise:sum('discount'),subsidyPaise:subsidy,reportedPaise:b.reportedCash,cashPaise:cash,commissionPaise:commission,refundPaise:sum('refund_due'),
      earningsPaise:sum('earnings'),onlinePaise:b.onlinePaidPaise||0,outstandingPaise:Math.max(0,fare-cash-(b.onlinePaidPaise||0)),correctionPaise:correction,
      settlementPaise:sum('net_pending')+correction,discrepancy:mismatch?'Review':'None',
      cashState:ownerPolicy.cashState({reportedCash:b.reportedCash,collectedPaise:b.collectedPaise,duePaise:b.duePaise}),
      settlement:b.completedAt?ownerPolicy.settlementWindow(b.completedAt):null}
  })})
}
function mount(control,audited){
  require('./policies').mount(control,audited)
  control.get('/control/reconcile',report)
  control.post('/control/reconcile/:id',async(req,res)=>{
    const {amountPaise,reason:why,key}=req.body,booking=req.params.id
    check(id(booking)&&Number.isSafeInteger(amountPaise)&&amountPaise!==0&&reason(why)&&typeof key==='string'&&/^[\w-]{12,80}$/.test(key))
    await audited(req,'settlement.adjust:'+why,booking,async session=>{
      const b=await Booking.findOne({_id:booking,state:'completed',activeQuote:{$exists:true}}).session(session)
      check(b,'COMPLETED_REQUIRED',409)
      const kind='settlement_adjustment'
      const entries=await M.Posting.find({booking,kind:{$in:[kind,'net_pending']}}).session(session)
      const count=entries.filter(e=>e.kind===kind).length
      const total=entries.reduce((n,e)=>n+BigInt(e.amountPaise),BigInt(amountPaise))
      const adjustments=entries.filter(e=>e.kind===kind).reduce((n,e)=>n+BigInt(e.amountPaise),BigInt(amountPaise))
      check([total,adjustments].every(n=>Number.isSafeInteger(Number(n))),'AMOUNT_OUT_OF_RANGE')
      await M.Posting.create([{booking,partner:b.partner,sequence:-1-count,kind,amountPaise,reason:why,adjustmentKey:key}],{session})
    })
    res.json({recorded:true})
  })
  control.post('/control/staff/:id',async(req,res)=>{
    await changeStaff({actor:req.user._id,target:req.params.id,permissions:req.body.scopes,reason:req.body.reason,requestId:req.id})
    res.json({updated:true})
  })
  control.post('/control/exceptions/:id',async(req,res)=>{
    const target=req.params.id,{action,reason:why}=req.body
    check(id(target)&&reason(why)&&['block','release'].includes(action))
    check(req.app.locals.bookingPolicy,'V2_REQUIRED',409)
    await audited(req,'availability.'+action+':'+why,target,async session=>{
      if(action==='release'){
        const item=await M.Commitment.findOne({_id:target,kind:'admin_block',state:'active'}).session(session)
        check(item,'NOT_FOUND',404)
        await I.fence(session,[I.resource(item.resourceType,item.resourceId)])
        item.state='released';await item.save({session})
      }else{
        const v=await Vehicle.findById(target).session(session)
        check(v?.branch&&v.vehicleStatus!=='inactive','INVALID_VEHICLE',409)
        const {date}=require('./pricing'),start=date(req.body.start),end=date(req.body.end)
        check(end>new Date()&&end>start)
        const hold=new (require('mongoose').Types.ObjectId)()
        await require('./transactions').reserve(session,[I.resource('vehicle',target)],{start,end,hold,expiresAt:new Date(Date.now()+60000)})
        await M.Commitment.updateOne({hold},{$set:{kind:'admin_block',state:'active',reason:why,blockOwner:req.user._id,blockBranch:v.branch},$unset:{expiresAt:1}},{session})
      }
    })
    res.json({action})
  })
  control.get('/control/duplicates',async(req,res)=>{
    const page=Number(req.query.page||1);check(integer(page)&&page>0&&page<=100000)
    const rows=await Vehicle.aggregate([
      {$project:{registration:{$toUpper:{$replaceAll:{input:{$replaceAll:{input:'$vehicleNumber',find:' ',replacement:''}},find:'-',replacement:''}}}}},
      {$group:{_id:'$registration',vehicles:{$push:'$_id'},count:{$sum:1}}},
      {$match:{count:{$gt:1}}},{$sort:{_id:1}},{$skip:(page-1)*20},{$limit:21},{$project:{count:1,vehicles:{$slice:['$vehicles',20]}}}
    ])
    res.json({rows:rows.slice(0,20),more:rows.length>20})
  })
  control.get('/control/health',async(req,res)=>{
    const db=require('mongoose').connection,hello=await db.db.admin().command({hello:1})
    const expires={$lt:new Date(Date.now()+30*86400000)}
    res.json({rows:[{ready:Boolean(req.app.locals.indexesReady&&hello.isWritablePrimary&&(hello.setName||hello.msg==='isdbgrid')),
      dead:await M.Outbox.countDocuments({status:'dead'}),overdue:await M.HelpCase.countDocuments({status:{$ne:'resolved'},targetAt:{$lt:new Date()}}),
      commercialDueWithin30Days:await M.OperationsReview.countDocuments({status:'approved',kind:'commercial',documentsUntil:expires}),
      vehiclesDueWithin30Days:await Vehicle.countDocuments({documentsUntil:expires}),driversDueWithin30Days:await M.DriverProfile.countDocuments({documentsUntil:expires}),
      externalDelivery:'Disabled',payments:'Disabled'}]})
  })
  // B3 audited exemption: operations-scope staff (MFA elevation enforced by
  // the /control middleware and access() below) may exempt one configured
  // required document type for one pending review, with reason and expiry.
  // Who should hold this authority is an owner decision; the mechanism is
  // fail-closed (no exemption while the document policy is unconfigured, no
  // self-exemption by the applicant) and every grant is audit-logged.
  control.post('/control/exemptions/:id',async(req,res)=>{
    const target=req.params.id,{docType,reason:why,expiresAt}=req.body
    const {requiredTypes,validDocType}=require('./clearance')
    check(id(target)&&validDocType(docType)&&reason(why)&&
      typeof expiresAt==='string'&&Number.isFinite(Date.parse(expiresAt))&&new Date(expiresAt)>new Date())
    await access(req,'operations',true)
    const exemption=await audited(req,'document.exemption:'+docType+':'+why,target,async session=>{
      const review=await M.OperationsReview.findOne({_id:target,status:'pending'}).session(session)
      check(review,'STALE_REVIEW',409)
      check(!review.applicant.equals(req.user._id),'SELF_EXEMPTION',403)
      const required=requiredTypes(review.kind)
      check(required,'DOCUMENT_POLICY_UNCONFIGURED',409)
      check(required.includes(docType),'INVALID_DOCUMENT_TYPE')
      const [row]=await M.DocumentExemption.create([{review:target,docType,reason:why,
        grantedBy:req.user._id,expiresAt:new Date(expiresAt)}],{session})
      return row
    })
    res.json({id:exemption.id,docType,expiresAt:exemption.expiresAt})
  })
  control.get('/control/exemptions/:id',async(req,res)=>{
    check(id(req.params.id))
    await access(req,'operations')
    const rows=await M.DocumentExemption.find({review:req.params.id})
      .select('docType reason grantedBy expiresAt revokedAt createdAt').sort({_id:-1}).limit(51)
    res.json({rows:rows.slice(0,50),more:rows.length>50})
  })
  control.post('/control/exemptions/:id/revoke',async(req,res)=>{
    const target=req.params.id,{exemptionId,reason:why}=req.body
    check(id(target)&&id(exemptionId)&&reason(why))
    await access(req,'operations',true)
    await audited(req,'document.exemption.revoke:'+why,target,async session=>{
      const saved=await M.DocumentExemption.updateOne({_id:exemptionId,review:target,revokedAt:null},
        {$set:{revokedAt:new Date()}},{session})
      check(saved.modifiedCount,'STALE_EXEMPTION',409)
    })
    res.json({revoked:true})
  })
  control.post('/control/:area/:id/decision',async(req,res)=>{
    const {area,id:target}=req.params,{action,reason:why,branchCode}=req.body
    check(id(target)&&reason(why)&&typeof action==='string')
    const choices={approvals:['approved','rejected'],drivers:['rejected','suspended','pending'],fleet:['rejected','pending','correct'],branches:['rename','archive'],members:['active','revoked']}
    check(Object.hasOwn(choices,area)&&choices[area].includes(action))
    await access(req,'operations',true)
    await audited(req,area+'.'+action+':'+why,target,async session=>{
      let result
      if(area==='approvals'){
        const review=await M.OperationsReview.findOne({_id:target,status:'pending'}).session(session)
        check(review,'STALE_REVIEW',409)
        if(action==='approved'&&review.kind!=='pricing'){
          check(new Date(review.documentsUntil||review.details.expiresAt)>new Date(),'EXPIRED_DOCUMENT',409)
          // B3: per-required-type clearance. Unconfigured document policy
          // blocks with DOCUMENT_POLICY_UNCONFIGURED; pricing is unaffected.
          // Non-qualifying rows do not count and do not veto a complete set.
          await require('./clearance').evidence(review,new Date(review.documentsUntil||review.details.expiresAt),session)
        }
        result=await M.OperationsReview.updateOne({_id:target,status:'pending'},{$set:{status:action,decisionReason:why,decidedAt:new Date(),decidedBy:req.user._id}},{session})
      }else if(area==='branches'){
        const patch=action==='archive'?{status:'archived'}:{branchCode}
        if(action==='rename')check(reason(branchCode))
        else check(!await Vehicle.exists({branch:target,vehicleStatus:{$ne:'inactive'}}).session(session)&&
          !await M.Membership.exists({branch:target,roles:{$ne:'owner'},status:{$ne:'revoked'}}).session(session)&&
          !await M.Shift.exists({branch:target,end:{$gt:new Date()}}).session(session),'BRANCH_IN_USE',409)
        result=await M.Branch.updateOne({_id:target,status:'active'},{$set:patch,$inc:{version:1}},{session})
      }else if(area==='members'){
        const m=await M.Membership.findById(target).session(session)
        check(m&&m.roles.length===1&&((m.roles[0]==='dispatcher'&&m.status===(action==='active'?'revoked':'active'))||
          (m.roles[0]==='driver'&&m.status==='suspended'&&action==='active')),'INVALID_MEMBERSHIP',409)
        check((await M.Branch.updateOne({_id:m.branch,status:'active'},{$inc:{version:1}},{session})).matchedCount)
        result=await M.Membership.updateOne({_id:target,status:m.status},{$set:{status:action},$inc:{version:1}},{session})
      }else{
        const driver=area==='drivers',resource=I.resource(driver?'driver':'vehicle',target)
        if(!driver||await M.ScheduleHead.exists(resource).session(session))await I.fence(session,[resource])
        check(!await M.Commitment.exists({...resource,state:{$in:['held','active']},end:{$gt:new Date()}}).session(session),'IN_USE',409)
        if(driver){
          check(!await M.Assignment.exists({driver:target,active:true}).session(session),'IN_USE',409)
          result=await M.DriverProfile.updateOne({_id:target},{$set:{status:action,statusReason:why,statusChangedAt:new Date(),statusChangedBy:req.user._id},$inc:{version:1}},{session})
        }else{
          check(!await Booking.exists({vehicle:target,$or:[{state:{$in:['requested','confirmed','assigned','arrived','in_progress','dropped']}},{activeQuote:{$exists:false},bookingStatus:{$in:['pending','confirmed']}}]}).session(session),'IN_USE',409)
          const patch={adminApproval:action,vehicleStatus:'pending'}
          if(action==='correct'){
            check(typeof req.body.registration==='string')
            const reg=req.body.registration.toUpperCase().replace(/[ -]/g,'')
            check(/^[A-Z0-9]{5,20}$/.test(reg))
            check(!await Vehicle.exists({_id:{$ne:target},$or:[{canonicalRegistration:reg},{vehicleNumber:reg}]}).session(session),'DUPLICATE',409)
            Object.assign(patch,{vehicleNumber:reg,canonicalRegistration:reg,adminApproval:'pending'})
          }
          result=await Vehicle.updateOne({_id:target,vehicleStatus:{$ne:'inactive'}},{$set:patch,$inc:{version:1}},{session,runValidators:true})
        }
      }
      check(result.matchedCount,'STALE_DECISION',409)
    })
    res.json({action})
  })
}
module.exports={router,mount}
