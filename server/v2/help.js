const router=require('express').Router()
const db=require('mongoose')
const {MenuRevision:Menu,HelpCase:Case,AuditLog,Assignment,DriverProfile,Posting,Outbox,OperationsReview}=require('./models')
const User=require('../models/User'),Booking=require('../models/Booking'),Vehicle=require('../models/Vehicle')
const {authenticate,allow}=require('./session')
const {fail}=require('./core')
const audiences=['customer','partner','driver']
function check(ok,code='INVALID_DETAILS',status=422){if(!ok)fail(status,code)}
function str(x,max=2000,optional=false){
  check(typeof x==='string' && x.length<=max && (optional||x.trim()))
  return x.trim()
}
function validate(m,publish){
  check(Array.isArray(m?.nodes)&&m.nodes.length<=Number(process.env.HELP_ITEMS||150))
  const ids=new Map()
  const nodes=m.nodes.map(n=>{
    check(n&&typeof n.id==='string'&&/^[\w-]{1,64}$/.test(n.id)&&!ids.has(n.id))
    check(Array.isArray(n.roles)&&n.roles.length&&n.roles.every(r=>audiences.includes(r))
      &&new Set(n.roles).size===n.roles.length)
    check(typeof n.enabled==='boolean'&&typeof n.archived==='boolean')
    const item={id:n.id,parent:str(n.parent,64,true),question:str(n.question,180),answer:str(n.answer,2000,true),
      roles:n.roles,enabled:n.enabled,archived:n.archived}
    ids.set(item.id,item)
    return item
  })
  for(const node of nodes){
    let at=node,seen=new Set()
    while(at){
      check(!seen.has(at.id)&&seen.size<Number(process.env.HELP_DEPTH||8))
      seen.add(at.id)
      if(!at.parent)break
      at=ids.get(at.parent);check(at)
    }
  }
  check(typeof m.escalate==='boolean')
  const menu={nodes,greeting:str(m.greeting,300,!publish),fallback:str(m.fallback,300,!publish),escalate:m.escalate}
  if(publish){
    check(audiences.some(role=>visible(menu,role).nodes.length))
    // Tranche 9 chatbot admin completeness. Drafts may be unfinished, but a
    // published tree must not strand a visitor: every visible leaf needs an
    // answer, and sibling questions visible to the same audience must not
    // repeat (case/space-insensitive), which would make choices ambiguous.
    for(const role of audiences){
      const seen=visible(menu,role).nodes
      const parents=new Set(seen.map(n=>n.parent).filter(Boolean))
      for(const node of seen)
        check(node.answer||parents.has(node.id),'MENU_DEAD_END')
      const siblings=new Set()
      for(const node of seen){
        const key=node.parent+'\n'+node.question.trim().toLowerCase().replace(/\s+/g,' ')
        check(!siblings.has(key),'MENU_DUPLICATE_QUESTION')
        siblings.add(key)
      }
    }
  }
  return menu
}
function visible(menu,role){
  const nodes=menu.nodes.filter(n=>n.enabled&&!n.archived&&n.roles.includes(role))
  const byId=new Map(nodes.map(n=>[n.id,n]))
  const reachable=n=>!n.parent||byId.has(n.parent)&&reachable(byId.get(n.parent))
  return {...menu,nodes:nodes.filter(reachable).map(({id,parent,question,answer})=>({id,parent,question,answer}))}
}
const latest=filter=>Menu.findOne(filter).sort({revision:-1}).lean()
async function readMenu(req,res){
  const row=await latest({published:true})
  if(!row)fail(404,'UNPUBLISHED')
  res.json(visible(row.menu,req.user?.role==='traveller'?'customer':req.user?.role||'customer'))
}
router.get('/help/public',readMenu)
router.use(['/help','/control'],authenticate)
router.get('/help/menu',readMenu)
function page(req){
  const n=Number(req.query.page||1);check(Number.isSafeInteger(n)&&n>0&&n<=100000)
  return (n-1)*20
}
async function list(req,res,model,filter,fields){
  const sort=model===require('./models').BookingEvent&&filter.booking?{sequence:1}:{_id:-1}
  const rows=await model.find(filter).select(fields).sort(sort).skip(page(req)).limit(21).lean()
  // D4: case rows never carry unbounded embedded history; older events are
  // available through the cursor endpoint below.
  const view=model===Case?rows.slice(0,20).map(c=>({...c,...eventPage(c.events,true)})):rows.slice(0,20)
  res.json({rows:view,more:rows.length>20})
}
// D4 event pagination. Cursor is the raw event index: `before` returns the
// page ending just before that index, newest page first by default. Page
// size is capped; responses always state the total and whether more exist.
const EVENT_PAGE=20,EVENT_PAGE_MAX=50;
function eventPage(events,staff,before,limit=EVENT_PAGE,owner){
  const visible=events.map((e,index)=>({e,index})).filter(({e})=>staff||!e.internal)
  const end=before===undefined?visible.length:visible.filter(({index})=>index<before).length
  const slice=visible.slice(Math.max(0,end-limit),end)
  return {events:slice.map(({e})=>staff?e:{at:e.at,message:e.message,status:e.status,...(owner&&{from:owner.equals(e.actor)?'you':'support'})}),
    eventsTotal:visible.length,eventsMore:end>slice.length,
    eventsBefore:slice.length?slice[0].index:null}
}
function eventQuery(req){
  const before=req.query.before===undefined?undefined:Number(req.query.before)
  const limit=req.query.limit===undefined?EVENT_PAGE:Number(req.query.limit)
  check((before===undefined||Number.isSafeInteger(before)&&before>=0)&&Number.isSafeInteger(limit)&&limit>0&&limit<=EVENT_PAGE_MAX)
  return {before,limit}
}
function mine(c){
  return {_id:c._id,version:c.version,kind:c.kind,category:c.category,status:c.status,booking:c.booking,
    ...eventPage(c.events,false,undefined,undefined,c.owner)}
}
router.get('/help/cases',async(req,res)=>{
  // Tranche 9: status/kind filters for the owner's own case list.
  check(Object.keys(req.query).every(k=>['page','status','kind'].includes(k)))
  const where={owner:req.user._id}
  if(req.query.status!==undefined){
    check(['open','acknowledged','escalated','resolved'].includes(req.query.status))
    where.status=req.query.status
  }
  if(req.query.kind!==undefined){
    check(['support','safety'].includes(req.query.kind))
    where.kind=req.query.kind
  }
  const cases=await Case.find(where).sort({_id:-1}).skip(page(req)).limit(21)
  res.json({rows:cases.slice(0,20).map(mine),more:cases.length>20})
})
// The reporter's own trips, to pick from in the report form.
router.get('/help/trips',allow('customer','traveller','partner','driver'),async(req,res)=>{
  const where={state:{$exists:true}}
  if(req.user.role==='driver'){
    const driver=await DriverProfile.findOne({user:req.user._id}).select('_id')
    where._id={$in:driver?await Assignment.find({driver:driver._id,$or:[{active:true},{state:'completed'}]}).sort({_id:-1}).limit(30).distinct('booking'):[]}
  }else where[req.user.role==='partner'?'partner':'customer']=req.user._id
  const rows=await Booking.find(where).sort({_id:-1}).limit(30).select('bookingNumber pickupAt state').lean()
  res.json({rows:rows.map(b=>({id:b._id,number:b.bookingNumber,pickupAt:b.pickupAt,state:b.state}))})
})
router.get('/help/cases/:id/events',async(req,res)=>{
  check(db.isObjectIdOrHexString(req.params.id))
  const {before,limit}=eventQuery(req)
  const c=await Case.findOne({_id:req.params.id,owner:req.user._id}).select('owner events').lean()
  if(!c)fail(404,'NOT_FOUND')
  res.json(eventPage(c.events,false,before,limit,c.owner))
})
router.post('/help/cases',allow('customer','traveller','partner','driver'),async(req,res)=>{
  const {kind,category,booking,message}=req.body
  check(['support','safety'].includes(kind))
  if(kind==='safety')check(req.user.role!=='partner'&&booking)
  if(booking){
    check(typeof booking==='string'&&db.isObjectIdOrHexString(booking))
    const driver=req.user.role==='driver'&&await DriverProfile.findOne({user:req.user._id})
    const ok=req.user.role==='driver'?driver&&await Assignment.exists({booking,driver:driver._id,$or:[{active:true},{state:'completed'}]}):
      await Booking.exists({_id:booking,[req.user.role==='partner'?'partner':'customer']:req.user._id})
    if(!ok)fail(403,'FORBIDDEN')
  }
  const settings=await require('./policies').live({})
  const targetAt=settings.supportSec?new Date(Date.now()+settings.supportSec*1000):undefined
  if(['dispute','no-show'].includes(str(category,100).toLowerCase()))check(booking)
  // Tranche 9: optional Idempotency-Key makes a retried/double-submitted
  // report replay the original case instead of opening a duplicate. The
  // same key with different content is a conflict, never a silent merge.
  const key=req.get('Idempotency-Key')
  if(key!==undefined)check(/^[A-Za-z0-9_-]{8,128}$/.test(key))
  const requestDigest=key?require('./core').digest(JSON.stringify(
    {kind,category:category.trim(),booking:booking||null,message:message.trim()})):undefined
  const replay=async()=>{
    const existing=await Case.findOne({owner:req.user._id,idempotencyKey:key})
      .select('+requestDigest')
    if(!existing)return null
    check(existing.requestDigest===requestDigest,'KEY_REUSED',409)
    return existing
  }
  if(key){
    const existing=await replay()
    if(existing)return res.json({...mine(existing),replayed:true,emergencyDispatch:false,
      ...(kind==='safety'?{safety:require('./ownerPolicy').safetyStatus(settings.ownerPolicy)}:{})})
  }
  const input={targetAt,owner:req.user._id,kind,category:str(category,100),booking:booking||undefined,
    ...(key?{idempotencyKey:key,requestDigest}:{}),
    status:'open',priority:kind==='safety'?'urgent':['dispute','no-show'].includes(category.trim().toLowerCase())?'high':'normal',events:[{actor:req.user._id,at:new Date(),message:str(message),status:'open'}]}
  let c
  try{
    c=await db.connection.transaction(async session=>{
      const [item]=await Case.create([input],{session})
      if(kind==='safety'){
        const recipients=await M.StaffAccess.distinct('user',{scopes:'safety'}).session(session)
        if(recipients.length)await Outbox.create([{event:require('node:crypto').randomUUID(),destination:'safety.open',target:'safety',requestId:req.id,recipients}],{session})
      }
      return item
    })
  }catch(e){
    if(key&&e.code===11000){
      const existing=await replay()
      if(existing)return res.json({...mine(existing),replayed:true,emergencyDispatch:false,
        ...(kind==='safety'?{safety:require('./ownerPolicy').safetyStatus(settings.ownerPolicy)}:{})})
    }
    throw e
  }
  res.status(201).json({...mine(c),emergencyDispatch:false,
    ...(kind==='safety'?{safety:require('./ownerPolicy').safetyStatus(settings.ownerPolicy)}:{})})
})
async function audited(req,action,target,work){
  return db.connection.transaction(async session=>{
    const result=await work(session)
    await AuditLog.create([{actor:req.user._id,action,target,requestId:req.id}],{session})
    return result
  })
}
const update=staff=>async(req,res)=>{
  const {id}=req.params,{version,message,status,internal,priority}=req.body
  check(db.isObjectIdOrHexString(id)&&Number.isSafeInteger(version))
  const filter={_id:id,version}
  if(!staff)filter.owner=req.user._id;else filter.kind=req.caseKind
  const changes=staff?{agent:req.user._id,priority,status}:{status:'open'}
  if(staff){
    check(['normal','high','urgent'].includes(priority))
    check(['open','acknowledged','escalated','resolved'].includes(status))
  }
  if(staff&&req.body.assignTo){
    const agent=req.body.assignTo
    check(typeof agent==='string'&&db.isObjectIdOrHexString(agent))
    check(await M.StaffAccess.exists({user:agent,scopes:req.caseKind})&&await User.exists({_id:agent,accountStatus:'active',role:'admin'}))
    changes.agent=agent
  }
  // C2: return-conflict exceptions resolve only through the explicit
  // staff resolution endpoint below, never through a generic case update,
  // and the partner owner cannot reopen a resolved exception.
  const existing=await Case.findById(id).select('category status kind owner').lean()
  if(existing?.category==='return-conflict'){
    if(staff&&status==='resolved')fail(409,'USE_RETURN_RESOLUTION')
    if(!staff&&existing.status==='resolved')fail(409,'CASE_RESOLVED')
  }
  const event={actor:req.user._id,at:new Date(),message:str(message),status:changes.status,internal:staff&&internal===true}
  const save=async session=>{
    const c=await Case.findOneAndUpdate(filter,{$set:changes,$inc:{version:1},$push:{events:event}},{session,returnDocument:'after'})
    if(!c)fail(409,'CASE_CHANGED')
    return c
  }
  const c=staff?await audited(req,event.internal?'case.note':'case.reply',id,save):await save(null)
  res.json(staff?{...c.toObject(),...eventPage(c.events,true)}:mine(c))
}
router.post('/help/cases/:id',update(false))
router.use('/control',allow('admin'))
router.get('/control/me',async(req,res)=>{
 const grant=await require('./models').StaffAccess.findOne({user:req.user._id}).select('scopes')
 res.json({scopes:grant?.scopes||[],staffUntil:req.staffUntil,codeRequired:!require('./session').passwordOnly(req.user)})
})
router.post('/control/enroll',require('express-rate-limit')({windowMs:600000,max:10}),require('./staff').enroll)
const {access,verify}=require('./staff')
router.post('/control/verify',require('express-rate-limit')({windowMs:600000,max:10}),verify)
router.use('/control',async(req,res,next)=>{
  const area=req.path.split('/')[1]
  if(!/^[a-z]+$/.test(area))fail(404,'NOT_FOUND')
  const scope=({denials:'access',privacy:'access',staff:'access',settings:'settings',reconcile:'finance',menu:'content',ledger:'finance',support:'support',enquiries:'support',safety:'safety',accounts:'access',audit:'access'})[area]||'operations'
  if(area==='cases'){
    const id=req.path.split('/')[2]
    check(db.isObjectIdOrHexString(id))
    const c=await Case.findById(id).select('kind')
    if(!c)fail(404,'NOT_FOUND')
    await access(req,c.kind,true)
    req.caseKind=c.kind
  }else{
    await access(req,scope,req.method!=='GET'||area==='enquiries')
    if(area==='overview')await access(req,'finance')
  }
  if(req.method==='GET')await AuditLog.create({actor:req.user._id,action:'read.'+area,target:area,requestId:req.id})
  next()
})
require('./governance').mount(router,audited)
router.post('/control/cases/:id',update(true))
router.get('/control/cases/:id/events',async(req,res)=>{
  const {before,limit}=eventQuery(req)
  const c=await Case.findOne({_id:req.params.id,kind:req.caseKind}).select('events').lean()
  if(!c)fail(404,'NOT_FOUND')
  res.json(eventPage(c.events,true,before,limit))
})
// C3: support-triggered pickup PIN rotation. Requires support scope + MFA
// (in addition to the case-kind scope enforced by the /control middleware),
// a linked, unresolved help case owned by the booking customer, and the
// current case version (replay guard). The response never contains the PIN;
// the customer reads the new PIN from their own session. Audited, and the
// customer is notified through the essential outbox class.
router.post('/control/cases/:id/rotate-pin',async(req,res)=>{
  await access(req,'support',true)
  const {version,reason}=req.body
  check(Number.isSafeInteger(version)&&typeof reason==='string'&&reason.trim()&&reason.length<=200)
  if(!req.app.locals.bookingPolicy)fail(409,'USE_V2_INVENTORY')
  const p=require('./pricing').policy(await require('./policies').live(req.app.locals.bookingPolicy))
  const result=await audited(req,'case.pin-rotate: '+reason.trim(),req.params.id,async session=>{
    const c=await Case.findOne({_id:req.params.id,kind:req.caseKind,version}).session(session)
    if(!c)fail(409,'CASE_CHANGED')
    if(!c.booking||c.status==='resolved')fail(409,'LINKED_CASE_REQUIRED')
    const booking=await Booking.findById(c.booking).select('customer').session(session)
    if(!booking||!booking.customer.equals(c.owner))fail(409,'LINKED_CASE_REQUIRED')
    const rotated=await require('./engine').supportRotatePin({s:session,bookingId:c.booking,caseId:c._id,
      actor:req.user,reason:reason.trim(),requestId:req.id,p})
    const updated=await Case.updateOne({_id:c._id,version},{$set:{agent:req.user._id},$inc:{version:1},
      $push:{events:{actor:req.user._id,at:new Date(),status:c.status,internal:true,
        message:'Support triggered pickup PIN rotation. The new PIN is visible only in the customer session.'}}},{session})
    if(!updated.matchedCount)fail(409,'CASE_CHANGED')
    await Outbox.create([{event:require('node:crypto').randomUUID(),
      destination:'/bookings/'+c.booking+'/recover-pin',target:String(c.booking),
      requestId:req.id,recipients:[rotated.customer]}],{session})
    return rotated
  })
  res.json({rotated:true,booking:result.booking,case:req.params.id})
})

// C2 return-conflict exception resolution. Explicit staff lifecycle step:
// operations scope + MFA (in addition to the case-kind scope enforced by
// the /control middleware), current case version, and a recorded reason.
// Nothing auto-resolves on the clock: resolution requires actual readiness
// to have been explicitly confirmed, or actualReadyAt to have passed, and
// the booking to be dropped/completed. Resolving releases nothing by
// itself -- commitments keep their recorded ends; it only closes the
// exception so the vehicle/driver may start again.
router.post('/control/cases/:id/return-conflict/resolve',async(req,res)=>{
  await access(req,'operations',true)
  const {version,reason}=req.body
  check(Number.isSafeInteger(version)&&typeof reason==='string'&&reason.trim()&&reason.length<=200)
  const result=await audited(req,'case.return-conflict.resolve: '+reason.trim(),req.params.id,async session=>{
    const c=await Case.findOne({_id:req.params.id,kind:req.caseKind,version}).session(session)
    if(!c)fail(409,'CASE_CHANGED')
    if(c.category!=='return-conflict'||c.status==='resolved'||!c.booking)fail(409,'RETURN_CONFLICT_REQUIRED')
    const booking=await Booking.findById(c.booking).select('state partner').session(session)
    if(!booking||!['dropped','completed'].includes(booking.state))fail(409,'RETURN_CONFLICT_REQUIRED')
    const ret=await M.BookingReturn.findOne({booking:c.booking,exceptionCase:c._id}).session(session)
    if(!ret||ret.state==='resolved')fail(409,'RETURN_CONFLICT_REQUIRED')
    if(!ret.readyConfirmedAt&&ret.actualReadyAt>new Date())fail(409,'RETURN_NOT_READY')
    const updated=await Case.updateOne({_id:c._id,version},
      {$set:{status:'resolved',agent:req.user._id},$inc:{version:1},
        $push:{events:{actor:req.user._id,at:new Date(),status:'resolved',internal:true,
          message:'Return-conflict exception resolved by operations: '+reason.trim()}}},{session})
    if(!updated.matchedCount)fail(409,'CASE_CHANGED')
    ret.state='resolved';ret.resolvedAt=new Date();ret.resolvedBy=req.user._id;ret.version++
    await ret.save({session})
    await Outbox.create([{event:require('node:crypto').randomUUID(),
      destination:'operations.return-conflict',target:String(c.booking),
      requestId:req.id,recipients:[booking.partner]}],{session})
    return {booking:c.booking,actualReadyAt:ret.actualReadyAt}
  })
  res.json({resolved:true,booking:result.booking,case:req.params.id,
    returnState:{state:'resolved',actualReadyAt:result.actualReadyAt}})
})
router.post('/control/accounts/:id',async(req,res)=>{
  const {id}=req.params,{action,reason}=req.body
  check(db.isObjectIdOrHexString(id)&&['active','suspended','blocked','revoke','approved','rejected'].includes(action))
  const partner=['approved','rejected'].includes(action)
  await audited(req,'account.'+action+': '+str(reason,200),id,async session=>{
    const filter={_id:id,role:{$in:['customer','traveller','partner','driver']}}
    if(action==='approved')await require('./clearance').clearance(id,'commercial',new Date(),session)
    if(partner)Object.assign(filter,{role:'partner',partnerStatus:'pending'})
    const patch={$inc:{authVersion:1}}
    if(action!=='revoke')patch.$set=partner?{partnerStatus:action}:{accountStatus:action}
    const changed=await User.updateOne(filter,patch,{session})
    if(!changed.matchedCount)fail(409,'ACCOUNT_CHANGED')
    await require('./models').Session.updateMany({user:id,revokedAt:null},{$set:{revokedAt:new Date()}},{session})
  })
  res.json({action})
})
// Messages from the public Contact page. Answered by email or phone.
router.post('/control/enquiries/:id',async(req,res)=>{
  const {id}=req.params,{status}=req.body
  check(db.isObjectIdOrHexString(id)&&['new','resolved'].includes(status))
  await audited(req,'enquiry.'+status,id,async session=>{
    const changed=await ContactMessage.updateOne({_id:id},{$set:{status}},{session})
    if(!changed.matchedCount)fail(404,'NOT_FOUND')
  })
  res.json({status})
})
router.post('/control/jobs/:id',async(req,res)=>{
  const {id}=req.params,{action,reason}=req.body
  check(db.isObjectIdOrHexString(id)&&['retry','dead'].includes(action))
  const retry=action==='retry'
  await audited(req,'outbox.'+action+': '+str(reason,200),id,async session=>{
    const result=await Outbox.updateOne({_id:id,status:retry?'dead':'queued',attempts:{$gt:0}},
      {$set:retry?{status:'queued',attempts:0,nextRun:new Date()}:{status:'dead'}},{session})
    if(!result.matchedCount)fail(409,'JOB_CHANGED')
  })
  res.json({action})
})
router.get('/control/menu',async(req,res)=>{
  const current=await latest({})
  const restore=req.query.restore&&await latest({published:true,revision:Number(req.query.restore)})
  const historyRows=await Menu.find({published:true}).sort({revision:-1}).skip(page(req)).limit(21).select('revision createdAt')
  res.json({revision:current?.revision||0,menu:(restore||current)?.menu,history:historyRows.slice(0,20),historyMore:historyRows.length>20})
})
router.post('/control/menu',async(req,res)=>{
  const {revision,publish}=req.body
  check(Number.isSafeInteger(revision)&&typeof publish==='boolean')
  const menu=validate(req.body.menu,publish)
  if(((await latest({}))?.revision||0)!==revision)fail(409,'MENU_CHANGED')
  try{
    await audited(req,publish?'menu.publish':'menu.draft',String(revision+1),session=>
      Menu.create([{revision:revision+1,published:publish,actor:req.user._id,menu}],{session}))
  }catch(e){if(e.code===11000)fail(409,'MENU_CHANGED');throw e}
  res.json({revision:revision+1})
})
const M=require('./models'),ContactMessage=require('../models/ContactMessage')
const views={
  enquiries:[ContactMessage,{},'name email phone subject message status createdAt'],
  denials:[M.AccessDenial,{},'actor action requestId createdAt'],
  privacy:[M.PrivacyRequest,{},'owner status consent updatedAt'],
  staff:[M.StaffAccess,{},'user scopes version'],
  branches:[M.Branch,{},'profile branchCode timezone zones status version'],
  members:[M.Membership,{},'branch user roles status version'],
  notices:[M.Outbox,{},'destination status attempts createdAt nextRun'],
  documents:[M.Evidence,{review:{$exists:true}},'owner review docType status decision expiresAt media size'],

  accounts:[User,{},'firstName lastName role accountStatus partnerStatus'],
  fleet:[Vehicle,{},'version vehicleName vehicleNumber branch partner vehicleStatus adminApproval documentsUntil'],
  drivers:[DriverProfile,{},'user version status documentsUntil'],
  events:[require('./models').BookingEvent,{},'booking sequence type actor createdAt'],
  assignments:[Assignment,{},'booking driver vehicle state active deadline'],
  schedule:[require('./models').Commitment,{},'resourceId resourceType start end kind state booking'],
  bookings:[Booking,{state:{$exists:true}},'bookingNumber version state pickupAt partner customer vehicle branch dispatchDue duePaise'],
  ledger:[Posting,{},'kind amountPaise partner booking createdAt'],
  approvals:[OperationsReview,{},'kind applicant vehicle details status documentsUntil decisionReason createdAt'],
  support:[Case,{kind:'support'},''],safety:[Case,{kind:'safety'},''],
  jobs:[Outbox,{attempts:{$gt:0}},'event status attempts nextRun'],
  audit:[AuditLog,{},'actor action target createdAt']
}
router.get('/control/overview',async(req,res)=>{
  const match=dateFilter(req)
  const group=(Model,key,filter={},value=1)=>Model.aggregate([{$match:filter},{$group:{_id:'$'+key,total:{$sum:value}}}])
  const metrics=await Promise.all([group(User,'role'),group(Vehicle,'vehicleStatus'),group(Booking,'state',{...match,state:{$exists:true}}),
    group(Posting,'kind',match,'$amountPaise'),group(Case,'kind',{status:{$ne:'resolved'}}),group(Outbox,'status'),group(OperationsReview,'status')])
  const now=new Date()
  const [fleet,receivables,pendingPartners,pendingFleet,pendingDrivers]=await Promise.all([
    Vehicle.aggregate([
      {$match:{vehicleStatus:'active',adminApproval:'approved',availabilityStatus:'available',documentsUntil:{$gt:now},canonicalRegistration:{$type:'string'}}},
      {$lookup:{from:'commitments',localField:'_id',foreignField:'resourceId',pipeline:[{$match:{resourceType:'vehicle',start:{$lte:now},end:{$gt:now},$or:[{state:'active'},{state:'held',expiresAt:{$gt:now}}]}},{$limit:1}],as:'busy'}},
      {$match:{'busy.0':{$exists:false}}},{$count:'total'}
    ]),
    Booking.aggregate([{$match:{...match,state:{$in:['completed','dropped','cancelled']}}},{$group:{_id:null,total:{$sum:{$max:[0,{$subtract:['$duePaise','$collectedPaise']}]}}}}]),
    User.countDocuments({partnerStatus:'pending'}),Vehicle.countDocuments({adminApproval:'pending'}),DriverProfile.countDocuments({status:'pending'})
  ])
  metrics.push([{_id:'Unblocked now',total:fleet[0]?.total||0},{_id:'Partner applications',total:pendingPartners},{_id:'Pending vehicles',total:pendingFleet},{_id:'Pending drivers',total:pendingDrivers}],
    [{_id:'Due less collections',total:receivables[0]?.total||0}],[{_id:'new',total:await ContactMessage.countDocuments({status:'new'})}])
  res.json({metrics})
})
function dateFilter(req){
  const {from,to}=req.query,range={}
  for(const d of [from,to])if(d)check(/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d)))
  if(from)range.$gte=new Date(from)
  if(to)range.$lt=new Date(Date.parse(to)+86400000)
  return from||to?{createdAt:range}:{}
}
router.get('/control/:view',async(req,res)=>{
  if(!Object.hasOwn(views,req.params.view))fail(404,'NOT_FOUND')
  const [model,base,fields]=views[req.params.view],filter={...base,...dateFilter(req)}
  if(req.query.state){
    const key=({accounts:'accountStatus',bookings:'state',fleet:'adminApproval',approvals:'status',support:'status',safety:'status',enquiries:'status',drivers:'status',notices:'status'})[req.params.view]
    check(key&&typeof req.query.state==='string'&&/^[a-z_]{1,35}$/.test(req.query.state))
    filter[key]=req.query.state
  }
  if(req.query.search){
    const field=({accounts:'firstName',fleet:'vehicleNumber',bookings:'bookingNumber',branches:'branchCode',support:'category',safety:'category',enquiries:'name'})[req.params.view]
    check(field&&typeof req.query.search==='string'&&/^[a-zA-Z0-9 -]{1,60}$/.test(req.query.search))
    filter[field]={$regex:'^'+req.query.search,$options:'i'}
  }
  if(req.query.id){check(db.isObjectIdOrHexString(req.query.id));filter._id=req.query.id}
  if(req.query.partner&&[Posting,Booking,Vehicle].includes(model)){check(db.isObjectIdOrHexString(req.query.partner));filter.partner=req.query.partner}
  if(req.query.related){
    check(db.isObjectIdOrHexString(req.query.related))
    filter[req.params.view==='schedule'?'resourceId':'booking']=req.query.related
  }
  if(model===Posting&&req.query.csv==='1'){
    await access(req,'finance',true)
    const rows=await audited(req,'ledger.export','postings',session=>Posting.find(filter).sort({_id:-1}).limit(10001).session(session).lean())
    check(rows.length<=10000)
    const lines=rows.map(r=>{
      check(/^[a-z_]+$/.test(r.kind)&&Number.isSafeInteger(r.amountPaise))
      return [r._id,r.booking,r.partner,r.kind,r.amountPaise,r.createdAt.toISOString()].join(',')
    })
    return res.attachment('ledger.csv').send(['id,booking,partner,kind,amountPaise,createdAt',...lines].join('\r\n'))
  }
  return list(req,res,model,filter,fields)
})
module.exports=router
