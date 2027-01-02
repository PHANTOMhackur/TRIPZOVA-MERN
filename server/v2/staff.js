const {StaffAccess,Session,AuditLog,StaffLock}=require('./models')
const User=require('../models/User')
const {fail,digest,secret}=require('./core')
const {transaction}=require('./transactions')
const {check,id}=require('./pricing')
const crypto=require('node:crypto')
const OTP=require('otpauth')
const scopes=['access','operations','content','finance','support','safety','settings']
const audit=(req,action,target,session)=>AuditLog.create([{actor:req.user._id,action,target:String(target),requestId:req.id}],{session})
// Sensitive-read matrix (B2, fail-closed): every staff scope
// (access/operations/content/finance/support/safety/settings) requires an
// unexpired MFA elevation (req.staffUntil, set by verify()) for reads and
// writes alike; there is no content-read exemption. The owner may later
// exempt named low-sensitivity reads explicitly. Enrollment (enroll) and
// recovery-code/TOTP verification (verify) deliberately do not call access(),
// so a non-elevated admin session can still elevate or rotate its factor.
async function access(req,scope,write=false){
  if(req.user.role!=='admin')fail(403,'FORBIDDEN')
  const grant=await StaffAccess.findOne({user:req.user._id})
  if(!grant?.scopes.includes(scope))fail(403,'FORBIDDEN')
  if(!(req.staffUntil>new Date()))fail(403,'STAFF_FACTOR_REQUIRED')
}
function key(){
  const value=process.env.STAFF_MFA_KEY
  if(!/^[a-f0-9]{64}$/i.test(value||''))fail(503,'MFA_UNCONFIGURED')
  return Buffer.from(value,'hex')
}
function seal(value,user){
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key(),iv)
  cipher.setAAD(Buffer.from(String(user)))
  return Buffer.concat([iv,cipher.update(value,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64')
}
function validate(box,user,code,last){
  check(box&&typeof code==='string'&&/^\d{6}$/.test(code),'INVALID_FACTOR',403)
  const data=Buffer.from(box,'base64'),cipher=crypto.createDecipheriv('aes-256-gcm',key(),data.subarray(0,12))
  cipher.setAAD(Buffer.from(String(user)));cipher.setAuthTag(data.subarray(-16))
  const seed=Buffer.concat([cipher.update(data.subarray(12,-16)),cipher.final()]).toString()
  const otp=new OTP.TOTP({secret:seed}),timestamp=Date.now()
  const delta=otp.validate({token:code,window:1,timestamp})
  const step=Math.floor(timestamp/30000)+delta
  check(delta!==null&&step>(last??0),'INVALID_FACTOR',403)
  return step
}
async function verify(req,res){
  const code=req.body.code,user=req.user._id
  check(typeof code==='string'&&code.length<=128)
  const staffUntil=new Date(Date.now()+600000)
  await transaction(async session=>{
    const grant=await StaffAccess.findOne({user}).select('+factor +codeDigests').session(session)
    check(grant?.scopes.length,'INVALID_FACTOR',403)
    if(code.length>=20){
      const hash=digest(code)
      check(grant.codeDigests.includes(hash),'INVALID_FACTOR',403)
      grant.codeDigests.pull(hash)
    }else grant.lastStep=validate(grant.factor,user,code,grant.lastStep)
    await grant.save({session})
    const result=await Session.updateOne({_id:req.sessionId,revokedAt:null},{$set:{staffUntil}},{session})
    if(!result.matchedCount)fail(401,'SESSION_INVALID')
    await audit(req,'staff.verify',user,session)
  })
  res.json({staffUntil})
}
async function enroll(req,res){
  check(req.staffUntil>new Date(),'STAFF_FACTOR_REQUIRED',403)
  const user=req.user._id,seed=new OTP.Secret({size:24}).base32
  const codes=Array.from({length:8},()=>secret())
  await transaction(async session=>{
    const grant=await StaffAccess.findOne({user}).select('+pending +factor +codeDigests').session(session)
    check(grant?.scopes.length,'FORBIDDEN',403)
    if(req.body.confirm===true){
      check(grant.pendingUntil>new Date(),'ENROLLMENT_EXPIRED',409)
      grant.lastStep=validate(grant.pending,user,req.body.code)
      grant.factor=grant.pending;grant.pending=undefined;grant.pendingUntil=undefined
      grant.codeDigests=codes.map(digest)
      await Session.updateMany({user,_id:{$ne:req.sessionId}},{$set:{revokedAt:new Date()}},{session})
    }else{
      grant.pending=seal(seed,user);grant.pendingUntil=new Date(Date.now()+300000)
    }
    await grant.save({session})
    await audit(req,req.body.confirm===true?'staff.rotate':'staff.enroll',user,session)
  })
  res.json(req.body.confirm===true?{codes}:{seed})
}
async function changeStaff({actor,target,permissions,reason,requestId,bootstrap=false,code,newAccount}){
  check(id(target)&&Array.isArray(permissions)&&permissions.every(p=>scopes.includes(p))&&
    typeof reason==='string'&&reason.trim()&&reason.length<=180)
  check(bootstrap||String(actor)!==target.toLowerCase(),'SELF_CHANGE',403)
  await transaction(async session=>{
    await StaffLock.updateOne({key:'grants'},{$inc:{version:1}},{session,upsert:true})
    if(bootstrap&&newAccount){
      const {firstName,lastName,email,password}=newAccount
      check([firstName,lastName,email,password].every(x=>typeof x==='string'&&x.trim())&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&password.length>=16&&Buffer.byteLength(password)<=72)
      await User.create([{_id:target,firstName,lastName,email,password:await require('bcryptjs').hash(password,12),role:'admin',authProvider:'local'}],{session})
    }
    const user=await User.findOne({_id:target,role:'admin',accountStatus:'active'}).session(session)
    check(user,'ACTIVE_ADMIN_REQUIRED',409)
    if(!bootstrap){
      const current=await StaffAccess.findOne({user:actor,scopes:'access'}).session(session)
      const prior=await StaffAccess.findOne({user:target}).session(session)
      check(current&&[...permissions,...(prior?.scopes||[])].every(x=>current.scopes.includes(x)),'FORBIDDEN',403)
      check(prior,'OFFLINE_ENROLLMENT_REQUIRED',409)
    }
    const patch={scopes:[...new Set(permissions)]}
    if(bootstrap){check(code?.length>=32);patch.codeDigests=[digest(code)]}
    await StaffAccess.updateOne({user:target},{$set:patch,$inc:{version:1},$unset:{pending:1,pendingUntil:1,...(bootstrap?{factor:1,lastStep:1}:{})}},{session,upsert:bootstrap})
    const remaining=await StaffAccess.distinct('user',{scopes:'access'}).session(session)
    check(await User.exists({_id:{$in:remaining},role:'admin',accountStatus:'active'}).session(session),'LAST_ADMIN',409)
    await User.updateOne({_id:target},{$inc:{authVersion:1}},{session})
    await Session.updateMany({user:target},{$set:{revokedAt:new Date()}},{session})
    await AuditLog.create([{actor,action:'staff.'+(bootstrap?'provision':'change')+':'+permissions.join(',')+':'+reason,target,requestId}],{session})
  })
}
// Owner choice (2027-01-02): with one admin, that admin may approve their own
// price rules and partner invites. Every step is still written to the audit log.
// Commission agreements and refunds keep their second reviewer.
const soleAdmin=()=>process.env.TRIPZOVA_SINGLE_ADMIN==='yes'
module.exports={soleAdmin,access,verify,enroll,changeStaff,scopes}
