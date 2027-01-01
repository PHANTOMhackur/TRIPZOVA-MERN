const {test,before,after}=require('node:test')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const mongoose=require('mongoose')
const {MongoMemoryReplSet}=require('mongodb-memory-server-core')
const messages=require('../services/messages')
const {sendMail}=require('../services/emailService')

const LIVE={NODE_ENV:'production',TRIPZOVA_DEPLOYMENT:'production',TRIPZOVA_DEPLOYMENT_IDENTITY:'fixture',CLIENT_URL:'https://site.invalid',
  TRIPZOVA_ALLOW_MAIL:'yes',BREVO_API_KEY:'fixture-mail',SMTP_FROM:'from@site.invalid',
  TRIPZOVA_ALLOW_SMS:'yes',MSG91_AUTHKEY:'fixture-sms',MSG91_BOOKING_TEMPLATE_ID:'fixture-template'}
const oid=()=>new mongoose.Types.ObjectId()
let replica,M,Booking,User,customer,partner,booking
const calls=[]
let failing=false
const fetchImpl=async(url,options)=>{
  calls.push({url:String(url),headers:options.headers,body:JSON.parse(options.body)})
  return failing?new Response('{}',{status:500}):Response.json({type:'success'})
}
const queue=async(destination,recipients,event=randomUUID(),e=LIVE)=>{
  const s=await mongoose.startSession()
  try{await s.withTransaction(()=>messages.queue({event,destination,target:String(booking)},recipients.map(String),s,e))}finally{await s.endSession()}
  return event
}
const send=(options={},e=LIVE)=>{calls.length=0;return messages.sendDue(e,{fetchImpl,...options})}

before(async()=>{
  for(const key of Object.keys(process.env))if(/^(TRIPZOVA_|MONGO_URI|GOOGLE_|MSG91_|SMTP_|BREVO_)/.test(key))delete process.env[key]
  replica=await MongoMemoryReplSet.create({replSet:{count:1,ip:'127.0.0.1'}})
  await mongoose.connect(replica.getUri('tripzova_messages'))
  M=require('../v2/models');Booking=require('../models/Booking');User=require('../models/User');require('../models/Vehicle')
  await Promise.all([M.Delivery,M.CustomerPrefs,M.DriverProfile].map(m=>m.init()))
  ;[customer,partner,booking]=[oid(),oid(),oid()]
  await User.collection.insertMany([
    {_id:customer,email:'rider@mail.in',phone:'919876543210',phoneVerified:true,accountStatus:'active',googleId:'a'},
    {_id:partner,email:'demo@tripzova.test',phone:'919876543211',phoneVerified:false,accountStatus:'active',googleId:'b'}])
  await Booking.collection.insertOne({_id:booking,bookingNumber:'TZ-aaaabbbb-cccc-dddd-eeee-ffff12345678',customer,partner,
    pickup:'<b>Surat</b> station',drop:'Vadodara',pickupAt:new Date('2027-02-03T05:00:00Z'),duePaise:250000,policySnapshot:{confirmation:'partner'}})
})
after(async()=>{await mongoose.disconnect();await replica?.stop()})

test('nothing is queued or sent outside an identified live server with the allow flags',async()=>{
  for(const e of [{...LIVE,NODE_ENV:'development'},{...LIVE,NODE_ENV:'test'},{...LIVE,TRIPZOVA_DEPLOYMENT_IDENTITY:''},
    {...LIVE,TRIPZOVA_ALLOW_MAIL:'',TRIPZOVA_ALLOW_SMS:''}]){
    assert.deepEqual(messages.channels(e),{email:false,sms:false})
    await queue('/bookings',[customer],undefined,e)
    assert.equal(await send({},e),0);assert.equal(calls.length,0)
  }
  assert.equal(await M.Delivery.countDocuments(),0)
  // The example SMTP values are not a mail account.
  const example={...LIVE,BREVO_API_KEY:'',SMTP_HOST:'smtp.example.com',SMTP_USER:'your_smtp_username',SMTP_PASS:'x'}
  assert.equal(messages.channels(example).email,false)
  assert.equal((await sendMail('notify-mail',{to:'a@b.in'},{...example,NODE_ENV:'development'})).sent,false)
})

test('one booking event sends one email and one SMS to a verified customer, once',async()=>{
  const event=await queue('/bookings',[customer,partner])
  await queue('/bookings',[customer,partner],event) // a repeated event adds nothing
  assert.equal(await M.Delivery.countDocuments({event}),4)
  await Promise.all([send(),messages.sendDue(LIVE,{fetchImpl})]) // two workers at once
  assert.equal(calls.length,2)
  const mail=calls.find(c=>c.url.includes('brevo')).body,sms=calls.find(c=>c.url.includes('msg91')).body
  assert.equal(mail.to[0].email,'rider@mail.in')
  assert.match(mail.subject,/received your booking request/)
  assert.match(mail.textContent,/not confirmed yet/);assert.match(mail.textContent,/₹2,500/)
  assert.match(mail.textContent,new RegExp('https://site.invalid/trips/'+booking))
  assert.ok(mail.htmlContent.includes('&lt;b&gt;Surat')&&!mail.htmlContent.includes('<b>Surat'))
  assert.equal(sms.template_id,'fixture-template')
  assert.equal(sms.recipients[0].mobiles,'919876543210');assert.equal(sms.recipients[0].number,'TZ-12345678')
  // Reserved-domain address and unverified phone are never contacted.
  assert.equal(await M.Delivery.countDocuments({event,recipient:partner,status:'skipped'}),2)
  assert.equal(await send(),0);assert.equal(calls.length,0)
})

test('failures retry, then stop; late messages and opted-out channels are not sent',async t=>{
  t.mock.method(console,'warn',()=>{})
  await M.CustomerPrefs.create({owner:customer,sms:false})
  const event=await queue('/bookings/'+booking+'/arrive',[customer])
  assert.deepEqual(await M.Delivery.distinct('channel',{event}),['email'])
  failing=true
  let now=Date.now()
  for(let i=0;i<9;i++){await send({now:()=>now});now+=20*60000}
  failing=false
  const dead=await M.Delivery.findOne({event})
  assert.equal(dead.status,'dead');assert.equal(dead.attempts,6)
  const late=await queue('/bookings/'+booking+'/accept',[customer])
  await send({now:()=>Date.now()+7*3600000})
  assert.equal((await M.Delivery.findOne({event:late})).status,'stale');assert.equal(calls.length,0)
})

test('only known events produce messages; PINs are never written; SMS values fit the template',async()=>{
  for(const d of ['/bookings/'+booking+'/recover-pin','/bookings/'+booking+'/cash','/quotes','safety.opened'])assert.equal(messages.known(d),false,d)
  const b={_id:booking,bookingNumber:'TZ-x',pickup:'A',drop:'B',pickupAt:new Date(),duePaise:1,pin:'123456',policySnapshot:{}}
  let texts=0
  for(const name of ['accept','reject','cancel','assign','driver-accept','driver-decline','arrive','changes','replacements','approve','complete','assignment.expired','expired','created'])
    for(const role of ['customer','partner','driver'])for(const confirmation of ['instant','partner']){
      const d=name==='created'?'/bookings':name.includes('expired')?name:'/bookings/x/'+name
      const m=messages.compose(d,{...b,policySnapshot:{confirmation}},role,'https://site.invalid')
      if(!m)continue
      assert.ok(!JSON.stringify(m).includes('123456'))
      if(role==='driver')assert.ok(!m.text.includes('Amount due'))
      if(m.sms)for(const v of Object.values(m.sms)){assert.ok(v.length<=30,v);assert.match(v,/^[\x20-\x7e]+$/,v);texts++}
    }
  assert.ok(texts>20)
})
