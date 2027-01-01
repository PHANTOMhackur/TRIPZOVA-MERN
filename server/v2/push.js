// Free booking alerts on phones and computers (Web Push). Pushes carry no
// content: the service worker wakes up and asks /push/latest with the
// person's own session, so booking details never pass through Google, Apple
// or Mozilla, and a signed-out device shows only a general line.
const router=require('express').Router()
const {createPrivateKey,sign}=require('node:crypto')
const {authenticate}=require('./session')
const {check}=require('./pricing')
const {digest}=require('./core')
const M=require('./models')
const providers=require('../services/providers')

// The address comes from the browser, so only real push services are called.
const HOSTS=/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com|([\w-]+\.)*push\.apple\.com)$/
function validEndpoint(value){
  if(typeof value!=='string'||value.length>2000)return false
  try{const u=new URL(value);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&HOSTS.test(u.hostname)}catch{return false}
}
function privateKey(e){
  const pub=Buffer.from(e.VAPID_PUBLIC_KEY,'base64url')
  const jwk={kty:'EC',crv:'P-256',d:e.VAPID_PRIVATE_KEY,x:pub.subarray(1,33).toString('base64url'),y:pub.subarray(33).toString('base64url')}
  return createPrivateKey({key:jwk,format:'jwk'})
}
function authorization(endpoint,e){
  const part=o=>Buffer.from(JSON.stringify(o)).toString('base64url')
  const body=part({typ:'JWT',alg:'ES256'})+'.'+part({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+43200,sub:'mailto:'+(e.SUPPORT_EMAIL||'tripzovasupport@gmail.com')})
  return 'vapid t='+body+'.'+sign('sha256',Buffer.from(body),{key:privateKey(e),dsaEncoding:'ieee-p1363'}).toString('base64url')+', k='+e.VAPID_PUBLIC_KEY
}
// True when at least one of the person's devices accepted the alert.
async function sendPush(user,e=process.env,fetchImpl=globalThis.fetch){
  if(!providers.enabled('notify-push',e))throw Error('push-disabled')
  const rows=await M.PushDevice.find({user}).limit(10).lean()
  let ok=0,failed=0
  for(const row of rows){
    if(!validEndpoint(row.endpoint))continue
    const status=await fetchImpl(row.endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{Authorization:authorization(row.endpoint,e),TTL:'21600',Urgency:'high','Content-Length':'0'}}).then(r=>r.status,()=>0)
    if(status>=200&&status<300)ok++
    else if([404,410].includes(status))await M.PushDevice.deleteOne({_id:row._id}) // turned off on the device
    else failed++
  }
  if(!ok&&failed)throw Error('push-rejected')
  return ok>0
}

router.get('/push',authenticate,(req,res)=>res.json({key:providers.enabled('notify-push')?process.env.VAPID_PUBLIC_KEY:null}))
router.post('/push',authenticate,async(req,res)=>{
  const {endpoint}=req.body||{}
  check(validEndpoint(endpoint))
  // One browser has one address, so a new sign-in there takes it over.
  await M.PushDevice.updateOne({digest:digest(endpoint)},{$set:{user:req.user._id,endpoint}},{upsert:true})
  const extra=await M.PushDevice.find({user:req.user._id}).sort({updatedAt:-1}).skip(10).select('_id').lean()
  if(extra.length)await M.PushDevice.deleteMany({_id:{$in:extra.map(r=>r._id)}})
  res.json({saved:true})
})
router.post('/push/remove',authenticate,async(req,res)=>{
  const {endpoint}=req.body||{}
  check(typeof endpoint==='string'&&endpoint.length<=2000)
  await M.PushDevice.deleteOne({digest:digest(endpoint),user:req.user._id})
  res.json({removed:true})
})
router.get('/push/latest',authenticate,async(req,res)=>{
  const rows=await M.Delivery.find({recipient:req.user._id,channel:'push',createdAt:{$gt:new Date(Date.now()-600000)}}).sort({_id:-1}).limit(3).lean()
  const items=[]
  for(const d of rows){
    const job=await require('../services/messages').build(d,'')
    if(job)items.push({id:String(d._id),title:job.message.title,body:job.message.brief,url:job.message.url})
  }
  res.set('Cache-Control','no-store').json({items})
})
module.exports={router,sendPush,validEndpoint,authorization}
