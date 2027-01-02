// What changed since the page last looked. Open pages ask this every few
// seconds and reload a list only when its stamp moved, so new bookings and
// reports appear without a refresh. Counts and times only: no names, no
// contents, and no audit row, because nothing about a person is returned.
const router=require('express').Router()
const M=require('./models'),User=require('../models/User'),Vehicle=require('../models/Vehicle'),Booking=require('../models/Booking'),Contact=require('../models/ContactMessage')
const {authenticate}=require('./session')
// `waiting` counts the records that still need an answer.
async function look(Model,filter,waiting){
  const match=Model.find(filter).cast(),due=waiting&&Model.find({...filter,...waiting}).cast()
  const [newest,total,wait]=await Promise.all([Model.findOne(match).sort({updatedAt:-1}).select('updatedAt').lean(),Model.countDocuments(match),due?Model.countDocuments(due):0])
  return {stamp:total+':'+(newest?.updatedAt?.getTime()||0),wait}
}
const staffAreas={
  bookings:['operations',()=>look(Booking,{state:{$exists:true}},{state:'requested'})],
  approvals:['operations',()=>look(M.OperationsReview,{},{status:'pending'})],
  // A car from the old site has no branch and waits for its partner, not staff.
  fleet:['operations',()=>look(Vehicle,{},{adminApproval:'pending',branch:{$exists:true}})],
  drivers:['operations',()=>look(M.DriverProfile,{},{status:'pending'})],
  accounts:['access',()=>look(User,{},{partnerStatus:'pending'})],
  support:['support',()=>look(M.HelpCase,{kind:'support'},{status:'open'})],
  safety:['safety',()=>look(M.HelpCase,{kind:'safety'},{status:'open'})],
  enquiries:['support',()=>look(Contact,{},{status:'new'})]
}
async function ownAreas(user){
  const areas={cases:look(M.HelpCase,{owner:user._id}),notices:look(M.Notification,{recipient:user._id},{readAt:null})}
  if(user.role==='partner')Object.assign(areas,{bookings:look(Booking,{partner:user._id,state:{$exists:true}},{state:'requested'}),
    reviews:look(M.OperationsReview,{applicant:user._id}),fleet:look(Vehicle,{partner:user._id})})
  else if(user.role==='driver'){
    const driver=await M.DriverProfile.findOne({user:user._id}).select('_id updatedAt').lean()
    if(driver)areas.bookings=look(M.Assignment,{driver:driver._id},{active:true,state:'offered'})
    areas.reviews=look(M.OperationsReview,{applicant:user._id})
  }else areas.bookings=look(Booking,{customer:user._id,state:{$exists:true}})
  return areas
}
router.get('/pulse',authenticate,async(req,res)=>{
  let areas
  if(req.user.role==='admin'){
    const scopes=(await M.StaffAccess.findOne({user:req.user._id}).select('scopes').lean())?.scopes||[]
    areas=Object.fromEntries(Object.entries(staffAreas).filter(([,[scope]])=>scopes.includes(scope)).map(([k,[,run]])=>[k,run()]))
  }else areas=await ownAreas(req.user)
  const keys=Object.keys(areas),found=await Promise.all(Object.values(areas))
  res.set('Cache-Control','no-store').json({areas:Object.fromEntries(keys.map((k,i)=>[k,found[i]]))})
})
module.exports=router
