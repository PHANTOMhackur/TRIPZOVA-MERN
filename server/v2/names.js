// Staff lists carry record IDs. This adds readable names beside them, so the
// admin pages can say "Deep Patel" instead of "…d1b28a". Names are added only
// to answers the staff member was already allowed to read.
const router=require('express').Router()
const M=require('./models'),User=require('../models/User'),Vehicle=require('../models/Vehicle'),Booking=require('../models/Booking')
const {authenticate}=require('./session'),{access}=require('./staff')
const HEX=/^[a-f0-9]{24}$/
function ids(value,found=new Set(),depth=0){
  if(typeof value==='string'){if(HEX.test(value)&&found.size<400)found.add(value)}
  else if(value&&typeof value==='object'&&depth<4)for(const item of Object.values(value))ids(item,found,depth+1)
  return found
}
const full=u=>[u.firstName,u.lastName].filter(Boolean).join(' ')||'Unnamed account'
async function names(rows){
  const _id={$in:[...ids(rows)]}
  if(!_id.$in.length)return {}
  const [users,cars,branches,drivers,trips]=await Promise.all([
    User.find({_id}).select('firstName lastName').lean(),Vehicle.find({_id}).select('vehicleName vehicleNumber').lean(),
    M.Branch.find({_id}).select('branchCode').lean(),M.DriverProfile.find({_id}).select('user').lean(),
    Booking.find({_id,bookingNumber:{$type:'string'}}).select('bookingNumber').lean()])
  const people=await User.find({_id:{$in:drivers.map(d=>d.user)}}).select('firstName lastName').lean()
  const person=new Map(people.map(u=>[String(u._id),full(u)])),out={}
  for(const u of users)out[u._id]=full(u)
  for(const v of cars)out[v._id]=[v.vehicleName,v.vehicleNumber].filter(Boolean).join(' · ')
  for(const b of branches)out[b._id]=b.branchCode
  for(const d of drivers)out[d._id]=person.get(String(d.user))||'Driver'
  for(const b of trips)out[b._id]=b.bookingNumber
  return out
}
// The newest approved papers count; otherwise the newest ones sent.
async function papers(filter,key){
  const rows=await M.OperationsReview.find(filter).select('applicant vehicle status documentsUntil decisionReason').sort({_id:-1}).limit(500).lean(),out={}
  for(const r of rows){
    const k=String(r[key])
    if(!out[k]||out[k].status!=='approved'&&r.status==='approved'&&r.documentsUntil>new Date())
      out[k]={status:r.status,documentsUntil:r.documentsUntil,reason:r.decisionReason}
  }
  return out
}
// What still stands between a car or driver and its approval.
async function progress(view,rows){
  if(view==='fleet'){
    const [car,business]=await Promise.all([papers({kind:'vehicle',vehicle:{$in:rows.map(r=>r._id)}},'vehicle'),
      papers({kind:'commercial',applicant:{$in:rows.map(r=>r.partner)}},'applicant')])
    return Object.fromEntries(rows.map(r=>[r._id,{car:car[r._id]||null,business:business[r.partner]||null}]))
  }
  if(view==='drivers'){
    const users=rows.map(r=>r.user)
    const [sent,teams]=await Promise.all([papers({kind:'driver',applicant:{$in:users}},'applicant'),
      M.Membership.find({user:{$in:users},roles:'driver',status:{$in:['invited','submitted','active']}}).select('user branch status').lean()])
    return Object.fromEntries(rows.map(r=>[r._id,{driver:sent[r.user]||null,
      branches:teams.filter(t=>t.user.equals(r.user)).map(t=>({branch:t.branch,status:t.status}))}]))
  }
}
router.use('/control',(req,res,next)=>{
  if(req.method!=='GET')return next()
  // Read now: the path seen later belongs to the handler, not to this mount.
  const send=res.json.bind(res),view=req.path.slice(1)
  res.json=body=>{
    if(res.statusCode!==200||!Array.isArray(body?.rows))return send(body)
    const rows=JSON.parse(JSON.stringify(body.rows))
    Promise.all([progress(view,body.rows),names(rows)])
      .then(async([steps,found])=>send({...body,...(steps?{steps}:{}),names:{...found,...(steps?await names(Object.values(JSON.parse(JSON.stringify(steps)))):{})},soleAdmin:require('./staff').soleAdmin()}))
      .catch(error=>{console.error('ADMIN_NAMES_FAILED',error.message);send(body)})
    return res
  }
  next()
})
// For choosing a partner by name in admin forms.
router.get('/control/partners',authenticate,async(req,res)=>{
  await access(req,'operations').catch(error=>{if(error.code==='FORBIDDEN')return access(req,'finance');throw error})
  const users=await User.find({role:'partner'}).select('firstName lastName partnerStatus').sort({firstName:1,_id:1}).limit(500).lean()
  const profiles=await require('../models/PartnerProfile').find({user:{$in:users.map(u=>u._id)}}).select('user businessName').lean()
  await M.AuditLog.create({actor:req.user._id,action:'read.partners',target:'partners',requestId:req.id})
  res.json({partners:users.map(u=>({id:u._id,name:full(u),business:profiles.find(p=>p.user.equals(u._id))?.businessName||'',status:u.partnerStatus}))})
})
module.exports=router
