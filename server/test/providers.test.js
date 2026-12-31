const {test}=require('node:test')
const assert=require('node:assert/strict')
const providers=require('../services/providers')

const dev={NODE_ENV:'development',TRIPZOVA_DEPLOYMENT:'development'}
const staging={NODE_ENV:'staging',TRIPZOVA_DEPLOYMENT:'staging'}
const testEnv={NODE_ENV:'test'}
const liveEnv={NODE_ENV:'production',TRIPZOVA_DEPLOYMENT:'production',TRIPZOVA_DEPLOYMENT_IDENTITY:'fixture-deployment'}

function spy(result={ok:true}){
 const fn=async()=>{fn.calls++;return result}
 fn.calls=0
 return fn
}

test('A4: dev/staging dispatch is disabled with zero outbound calls',async()=>{
 for(const env of [dev,staging,{}]){
  for(const provider of providers.PROVIDERS){
   const send=spy()
   const r=await providers.dispatch(provider,send,{...env,MSG91_AUTHKEY:'fixture',TRIPZOVA_ALLOW_MAIL:'yes'},{approvedPhotoProvider:true})
   assert.equal(r.status,'disabled',provider)
   assert.equal(r.provider,provider)
   assert.equal(send.calls,0,provider+' must not send in '+JSON.stringify(env))
  }
 }
})

test('A4: live without allow flag stays disabled; live+allow sends',async()=>{
 const send=spy()
 const denied=await providers.dispatch('mail-contact',send,liveEnv)
 assert.deepEqual(denied,{status:'disabled',provider:'mail-contact',reason:'mail-not-allowed'})
 assert.equal(send.calls,0)
 const allowed=await providers.dispatch('mail-contact',send,{...liveEnv,TRIPZOVA_ALLOW_MAIL:'yes'})
 assert.equal(allowed.status,'sent');assert.equal(send.calls,1)
 // Production flags without deployment identity are not live (A3).
 const noIdentity={...liveEnv,TRIPZOVA_ALLOW_MAIL:'yes'};delete noIdentity.TRIPZOVA_DEPLOYMENT_IDENTITY
 const r=await providers.dispatch('mail-contact',send,noIdentity)
 assert.equal(r.status,'disabled');assert.equal(send.calls,1)
})

test('A4: preserved test exemptions (reset/OTP yes, contact mail no)',async()=>{
 const send=spy()
 assert.equal((await providers.dispatch('mail-reset',send,testEnv)).status,'sent')
 assert.equal((await providers.dispatch('mail-contact',send,{...testEnv,TRIPZOVA_ALLOW_MAIL:'yes'})).status,'disabled')
 assert.equal(send.calls,1)
 // Upload needs both approval and test/live.
 assert.equal(providers.gate('upload',liveEnv,{}).reason,'upload-not-approved')
 assert.equal(providers.gate('upload',dev,{approvedPhotoProvider:true}).status,'disabled')
 assert.equal(providers.gate('upload',liveEnv,{approvedPhotoProvider:true}).status,'enabled')
})

test('A4: OTP verification goes through the boundary',async()=>{
 const fetchSpy=async()=>{fetchSpy.calls++;return {ok:true,json:async()=>({type:'success',message:'919999999999'})}}
 fetchSpy.calls=0
 const denied=await providers.verifyOtpToken('token',dev,fetchSpy)
 assert.equal(denied.status,'disabled');assert.equal(fetchSpy.calls,0)
 const noKey=await providers.verifyOtpToken('token',testEnv,fetchSpy)
 assert.equal(noKey.reason,'otp-not-configured');assert.equal(fetchSpy.calls,0)
 const killSwitch=await providers.verifyOtpToken('token',{...liveEnv,MSG91_AUTHKEY:'fixture',TRIPZOVA_ALLOW_OTP:'no'},fetchSpy)
 assert.equal(killSwitch.reason,'otp-not-allowed');assert.equal(fetchSpy.calls,0)
 const ok=await providers.verifyOtpToken('token',{...testEnv,MSG91_AUTHKEY:'fixture'},fetchSpy)
 assert.equal(ok.status,'sent');assert.equal(ok.result.ok,true);assert.equal(fetchSpy.calls,1)
})

test('A4: emailService itself refuses when gated off',async()=>{
 const nodemailer=require('nodemailer')
 const original=nodemailer.createTransport
 let transports=0
 nodemailer.createTransport=()=>{transports++;return {sendMail:async()=>{}}}
 try{
  const {sendPasswordResetEmail,sendContactEmail}=require('../services/emailService')
  const smtp={SMTP_HOST:'fixture.invalid',SMTP_USER:'fixture',SMTP_PASS:'fixture'}
  const reset=await sendPasswordResetEmail({to:'a@example.invalid',resetUrl:'http://localhost/reset-password',token:'x'},{...dev,...smtp})
  assert.equal(reset.sent,false);assert.equal(reset.status,'disabled')
  const contact=await sendContactEmail({name:'A',email:'a@example.invalid',subject:'S',message:'M'},{...testEnv,...smtp})
  assert.equal(contact.sent,false);assert.equal(contact.status,'disabled')
  assert.equal(transports,0,'no SMTP transport may be created while disabled')
  const sent=await sendPasswordResetEmail({to:'a@example.invalid',resetUrl:'http://localhost/reset-password',token:'x'},{...testEnv,...smtp})
  assert.equal(sent.sent,true);assert.equal(transports,1)
 }finally{nodemailer.createTransport=original}
})

test('A4: contact honeypot stores/mails nothing; delivery state reported',async()=>{
 const ContactMessage=require('../models/ContactMessage')
 const originalCreate=ContactMessage.create
 let created=0
 ContactMessage.create=async()=>{created++;return {_id:'fixture-id'}}
 const {createContactMessage}=require('../controllers/contactController')
 const invoke=async body=>{
  let status,json
  await createContactMessage({body},{status(c){status=c;return this},json(b){json=b;return this}})
  return {status,json}
 }
 try{
  const bot=await invoke({website:'http://spam.invalid',name:'Bot',email:'bot@example.invalid',subject:'S',message:'M'})
  assert.equal(bot.status,201);assert.equal(bot.json.success,true)
  assert.equal(bot.json.reference,undefined);assert.equal(created,0)
  // Development env: message saved, mail delivery disabled (zero outbound).
  const saved=process.env.NODE_ENV
  process.env.NODE_ENV='development'
  try{
   const human=await invoke({name:'A',email:'a@example.invalid',subject:'S',message:'M'})
   assert.equal(human.status,201);assert.equal(human.json.reference,'fixture-id')
   assert.equal(human.json.delivery,'disabled');assert.equal(created,1)
  }finally{
   if(saved===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=saved
  }
 }finally{ContactMessage.create=originalCreate}
})

test('A4: upload controller stays 503 outside test/live even if approved',async()=>{
 const {uploadVehicleImage}=require('../controllers/uploadController')
 const saved=process.env.NODE_ENV
 process.env.NODE_ENV='development'
 try{
  let status,json
  const req={app:{locals:{approvedPhotoProvider:true}},user:{role:'partner',partnerStatus:'approved'},file:{buffer:Buffer.from('x')}}
  await uploadVehicleImage(req,{status(c){status=c;return this},json(b){json=b;return this}})
  assert.equal(status,503);assert.equal(json.code,'UPLOAD_DISABLED')
 }finally{
  if(saved===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=saved
 }
})
