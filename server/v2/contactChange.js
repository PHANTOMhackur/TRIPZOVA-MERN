const router=require('express').Router()
const {authenticate,allow}=require('./session')
const {Challenge,Session,AuditLog}=require('./models')
const User=require('../models/User')
const {check}=require('./pricing')
const {digest,secret}=require('./core')
const {transaction}=require('./transactions')
const bcrypt=require('bcryptjs')
const limit=require('express-rate-limit')({windowMs:900000,max:8})
router.use('/contact-change',authenticate,allow('customer','traveller'))
router.get('/contact-change',(req,res)=>{
  const channels=['email','sms'].filter(k=>typeof req.app.locals.providers?.[k]?.sendVerification==='function')
  res.json({channels:req.user.authProvider==='local'?channels:[]})
})
router.post('/contact-change',limit,async(req,res)=>{
  const {channel,value,password,code}=req.body
  check(['email','sms'].includes(channel)&&typeof value==='string'&&value.length<=254)
  const provider=req.app.locals.providers?.[channel]
  check(typeof provider?.sendVerification==='function','PROVIDER_UNAVAILABLE',503)
  const user=await User.findById(req.user._id)
  check(user?.authProvider==='local'&&user.authVersion===req.user.authVersion&&typeof password==='string'&&await bcrypt.compare(password,user.password),'REAUTH_REQUIRED',403)
  const email=channel==='email',address=value.trim().toLowerCase()
  check(email?/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address):/^91[6-9]\d{9}$/.test(address))
  const purpose='contact:'+user.id+':'+user.authVersion+':'+channel+':'+digest(address)
  const proof=token=>digest(purpose+':'+token)
  if(code===undefined){
    const token=secret().slice(0,16)
    await Challenge.create({purpose,digest:proof(token),expiresAt:new Date(Date.now()+300000)})
    await provider.sendVerification(address,token)
    return res.json({pending:true})
  }
  check(typeof code==='string'&&/^[a-f0-9]{16}$/.test(code))
  await transaction(async session=>{
    const used=await Challenge.updateOne({purpose,digest:proof(code),consumedAt:null,expiresAt:{$gt:new Date()}},{$set:{consumedAt:new Date()}},{session})
    check(used.modifiedCount,'INVALID_PROOF',403)
    const update=email?{email:address}:{phone:address,phoneVerified:true}
    const saved=await User.updateOne({_id:user._id,authVersion:user.authVersion,accountStatus:'active'},
      {$set:update,$inc:{authVersion:1},$unset:{resetPasswordToken:1,resetPasswordExpires:1}},{session})
    check(saved.modifiedCount,'STALE_ACCOUNT',409)
    await Session.updateMany({user:user._id},{$set:{revokedAt:new Date()}},{session})
    await AuditLog.create([{actor:user._id,target:user.id,action:'contact.'+channel,requestId:req.id}],{session})
  })
  res.json({changed:true})
})
module.exports=router
