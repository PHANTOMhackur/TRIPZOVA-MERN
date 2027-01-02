const {PolicyRevision:Revision,OperationsReview}=require('./models')
const {check,integer,id,policy,date}=require('./pricing')
const {fail}=require('./core')
const {soleAdmin}=require('./staff')
const latest=(filter={},session=null)=>Revision.findOne(filter).sort({revision:-1}).session(session).lean()
const live=async fallback=>(await latest({stage:'published'}))?.policy||fallback
const allowed='version matrixVersion validUntil confirmation cashEnabled allowPickupCash quoteSec holdSec responseSec contactSec dutySec restSec turnaroundSec commissionBps pinAttempts cancellation rates routes serviceAreas servicePoints placeLabels placeCoordinates bookingTypes reviewEditSec supportSec notifications features vehicleCategories ownerPolicy'.split(' ')
// Serialize sales and publication on the same durable record.
// C1: before the first publication, sales run under the env fallback policy,
// which acts as version 0. Callers pass that fallback version so a sale that
// started under the fallback is fenced out (STALE_POLICY) once the first
// revision is published, instead of silently mixing policies. Publication
// takes the same lock, so publish vs sale is strictly ordered.
// Quote/hold semantics on publication (no grace period; owner decision if
// one is ever wanted): un-held quotes and un-booked holds are invalidated
// (fresh() requires the current policyVersion at hold and at booking), while
// confirmed bookings keep their policySnapshot terms.
async function fence(session,expected,fallbackVersion){
 await require('./models').StaffLock.updateOne({key:'policy-publication'},{$inc:{version:1}},{session,upsert:true})
 const current=await latest({stage:'published'},session)
 const effective=current?current.policy.version:(fallbackVersion??null)
 if(expected!==undefined)check(effective===expected,'STALE_POLICY',409)
 return effective
}
function safeBase(base){
  return Object.fromEntries(Object.entries(base||{}).filter(([k])=>allowed.includes(k)))
}
const object=x=>x&&typeof x==='object'&&!Array.isArray(x)
const only=(x,keys)=>check(object(x)&&Object.keys(x).every(k=>keys.includes(k)))
const amount=n=>integer(n)&&n<=1e10
function validate(p){
  only(p,allowed)
  // Tranche 3 owner policy is configurable, not live: when present it must
  // validate against the owner caps and is stored normalized, so draft ->
  // approved -> published revisions all carry the exact same rule set.
  if(p.ownerPolicy!==undefined){
    try{p.ownerPolicy=structuredClone(require('./ownerPolicy').normalizeOwnerPolicy(p.ownerPolicy))}
    catch{fail(422,'INVALID_OWNER_POLICY')}
  }
  try{policy({...p,cashEnabled:true})}catch{fail(422,'INVALID_POLICY')}
  check(typeof p.cashEnabled==='boolean'&&typeof (p.allowPickupCash??false)==='boolean')
  check(date(p.validUntil)>new Date()&&typeof p.matrixVersion==='string'&&/^[\w-]{1,80}$/.test(p.matrixVersion))
  for(const k of Object.keys(p))if(k.endsWith('Sec'))check(integer(p[k])&&p[k]<=31536000)
  check(p.pinAttempts<=20&&p.cancellation.length<=100)
  for(const row of p.cancellation){only(row,['feePaise','minSec']);check(amount(row.feePaise))}
  if(p.bookingTypes!==undefined)check(Array.isArray(p.bookingTypes)&&p.bookingTypes.length&&p.bookingTypes.every(x=>['one_way','round_trip','rental'].includes(x)))
  check(object(p.routes)&&Object.keys(p.routes).length&&object(p.rates)&&Object.keys(p.rates).length)
  const areas=new Set()
  for(const [pair,leg] of Object.entries(p.routes)){
    only(leg,['seconds','meters'])
    check(/^[\w-]{1,128}>[\w-]{1,128}$/.test(pair)&&amount(leg.seconds)&&leg.seconds&&amount(leg.meters)&&leg.meters)
    pair.split('>').forEach(a=>areas.add(a))
  }
  if(p.placeCoordinates!==undefined){
    check(object(p.placeCoordinates))
    for(const [place,v] of Object.entries(p.placeCoordinates)){
      only(v,['lat','lng'])
      check(areas.has(place)&&Number.isFinite(v.lat)&&Number.isFinite(v.lng)&&Math.abs(v.lat)<=90&&Math.abs(v.lng)<=180)
    }
  }
  if(p.serviceAreas!==undefined){
    check(object(p.serviceAreas))
    for(const [vehicle,zones] of Object.entries(p.serviceAreas)){
      check(id(vehicle)&&p.servicePoints?.[vehicle]&&Array.isArray(zones)&&zones.length>0&&zones.length<=50)
      for(const z of zones){
        only(z,['lat','lng','radiusMeters'])
        check(Number.isFinite(z.lat)&&z.lat>=6&&z.lat<=38&&Number.isFinite(z.lng)&&z.lng>=68&&z.lng<=98&&integer(z.radiusMeters)&&z.radiusMeters>0&&z.radiusMeters<=2000000)
      }
    }
  }
  if(p.servicePoints!==undefined){
    check(object(p.servicePoints))
    for(const [vehicle,points] of Object.entries(p.servicePoints)){
      check(id(vehicle)&&p.rates[vehicle]?.approved===true&&object(points))
      check(Object.hasOwn(points,p.rates[vehicle].depot)&&Object.keys(points).length<=200)
      for(const [k,v] of Object.entries(points)){
        only(v,['placeId','address'])
        check(/^[a-zA-Z0-9][\w-]{0,127}$/.test(k)&&typeof v.placeId==='string'&&/^[\w-]{3,255}$/.test(v.placeId))
        check(typeof v.address==='string'&&v.address.trim()&&v.address.length<=200)
      }
      check(new Set(Object.values(points).map(v=>v.placeId)).size===Object.keys(points).length)
    }
  }
  if(p.placeLabels!==undefined)check(object(p.placeLabels))
  for(const [place,label] of Object.entries(p.placeLabels||{}))check(areas.has(place)&&typeof label==='string'&&label.length<=120)
  for(const [vehicle,r] of Object.entries(p.rates)){
    const numbers=['minimumKm','perKm','allowance','tolls','parking','additional','waitMinute']
    only(r,[...numbers,'fixed','rental','depot','approved','minimumKmApproved'])
    check(id(vehicle)&&areas.has(r.depot)&&numbers.every(k=>amount(r[k]))&&r.perKm>0)
    check([r.approved,r.minimumKmApproved].every(v=>v===undefined||typeof v==='boolean'))
    // Partner fares are admin-approved before publication under owner policy.
    if(p.ownerPolicy)check(r.approved===true,'RATE_NOT_APPROVED',409)
    check(r.fixed===undefined||object(r.fixed))
    for(const [key,n] of Object.entries(r.fixed||{}))check(/^(one_way|round_trip):[\w-]+>[\w-]+$/.test(key)&&p.routes[key.split(':')[1]]&&amount(n)&&n>0)
    const fields=['base','minutes','meters','extraKm','extraMinute']
    only(r.rental,fields);check(fields.every(k=>amount(r.rental[k]))&&r.rental.base&&r.rental.minutes)
  }
  if(p.vehicleCategories!==undefined){
    const list=p.vehicleCategories
    check(Array.isArray(list)&&list.length>0&&list.length<=50)
    for(const c of list){
      only(c,['key','label','active'])
      check(typeof c.key==='string'&&/^[a-z0-9][a-z0-9_-]{0,39}$/.test(c.key)&&typeof c.label==='string'&&c.label.trim()&&c.label.length<=60&&typeof c.active==='boolean')
    }
    check(new Set(list.map(c=>c.key)).size===list.length&&list.some(c=>c.active))
  }
  if(p.features!==undefined){only(p.features,['immediate','reservations']);check(Object.values(p.features).every(v=>typeof v==='boolean'))}
  if(p.notifications!==undefined){
    only(p.notifications,['enabled','templates'])
    check(typeof p.notifications.enabled==='boolean'&&object(p.notifications.templates))
    for(const [k,v] of Object.entries(p.notifications.templates))check(/^[\w/:-]{1,140}$/.test(k)&&typeof v==='string'&&v.length<=300)
  }
  return p
}
async function proposed(p,review){
  const row=await OperationsReview.findOne({_id:review,kind:'pricing',status:'approved'})
  check(row,'APPROVED_PROPOSAL_REQUIRED',409)
  const x=row.details
  p.rates[x.vehicleId]={approved:true,depot:x.depot,minimumKm:x.minimumKm,perKm:x.perKmPaise,
    fixed:{...p.rates[x.vehicleId]?.fixed,['one_way:'+x.from+'>'+x.to]:x.fixedPaise},
    allowance:x.allowancePaise,tolls:x.tollsPaise,parking:x.parkingPaise,waitMinute:x.waitMinutePaise,additional:x.additionalPaise,
    rental:{base:x.rentalBasePaise,minutes:x.rentalMinutes,meters:x.rentalMeters,extraKm:x.extraKmPaise,extraMinute:x.extraMinutePaise}}
  return p
}
function mount(router,audited){
  router.get('/control/settings',async(req,res)=>{
    const head=await latest(),published=await live(safeBase(req.app.locals.bookingPolicy))
    let data=head?.policy||published
    if(req.query.restore){
      const row=await latest({revision:Number(req.query.restore),stage:'published'})
      check(row);data=row.policy
    }
    if(req.query.proposal){check(id(req.query.proposal));data=await proposed(structuredClone(data),req.query.proposal)}
    const historyRows=await Revision.find().sort({revision:-1}).limit(101).select('revision stage actor author reason createdAt')
    res.json({soleAdmin:soleAdmin(),revision:head?.revision||0,stage:head?.stage,policy:data,published,history:historyRows.slice(0,100),historyMore:historyRows.length>100})
  })
  router.post('/control/settings',async(req,res)=>{
    const {revision,stage,reason}=req.body
    check(integer(revision)&&['draft','approved','published'].includes(stage)&&typeof reason==='string'&&reason.trim()&&reason.length<=180)
    check(req.app.locals.bookingPolicy&&!req.app.locals.bookingPolicy.googlePairs,'STATIC_MATRIX_REQUIRED',409)
    const actor=req.user._id
    await audited(req,'policy.'+stage,String(revision+1),async session=>{
      if(stage==='published')await fence(session)
      const last=await latest({},session)
      check((last?.revision||0)===revision,'STALE_POLICY',409)
      const draft=stage==='draft'
      if(!draft){
        check(last?.stage===(stage==='approved'?'draft':'approved'),'INVALID_STAGE',409)
        if(stage==='approved')check(soleAdmin()||!actor.equals(last.author),'SECOND_REVIEWER_REQUIRED',403)
      }
      const next=validate({... (draft?req.body.policy:last.policy),version:'db-'+(revision+1)})
      await Revision.create([{revision:revision+1,stage,actor,author:draft?actor:last.author,policy:next,reason}],{session})
    })
    res.json({revision:revision+1,stage})
  })
}
module.exports={mount,live,validate,fence}
