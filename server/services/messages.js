// Booking emails, SMS and phone alerts. The outbox worker (v2/jobs.js) queues one Delivery
// per recipient and channel; sendDue() sends them outside any transaction and
// retries failures. Nothing is sent unless providers.gate() allows it, which
// needs an identified production deployment plus an explicit allow flag.
// Messages never contain the pickup PIN, passwords or other people's contacts.
const providers=require('./providers')
const {sendMail,mailConfigured}=require('./emailService')

const TTL=6*3600000,MAX_ATTEMPTS=6,LEASE=120000
// Addresses on reserved domains belong to demo/fixture accounts.
const realEmail=a=>typeof a==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a)&&!/\.(test|invalid|example|localhost)$|@example\.(com|net|org)$/i.test(a)
const realPhone=p=>/^91[6-9]\d{9}$/.test(String(p||''))

function channels(e=process.env){
  return {email:providers.enabled('notify-mail',e)&&mailConfigured(e),sms:providers.enabled('notify-sms',e),push:providers.enabled('notify-push',e)}
}

// [email subject, sentence, SMS status (only where a text is worth sending).
// India's SMS rules limit each template variable to 30 characters.
const EVENTS={
  created:{
    customer:b=>b.policySnapshot?.confirmation==='instant'
      ?['Your booking is confirmed','Your booking is confirmed. We will write again when a driver accepts your trip.','confirmed']
      :['We received your booking request','The travel partner has been asked to confirm. Your trip is not confirmed yet.','received, not confirmed yet'],
    partner:b=>b.policySnapshot?.confirmation==='instant'
      ?['New confirmed booking','You have a new booking. Please assign a driver.','new booking, assign a driver']
      :['New booking request','You have a new booking request. Please accept or reject it before it expires.','new request, please respond']},
  accept:{customer:()=>['Your booking is confirmed','The travel partner accepted your booking.','confirmed']},
  reject:{customer:()=>['Your booking was not accepted','The travel partner could not take this trip. You can search for another vehicle.','not accepted']},
  cancel:{
    customer:()=>['Your booking is cancelled','This booking is cancelled. Any fee or refund is shown in your trip.','cancelled'],
    partner:()=>['A booking was cancelled','This booking is cancelled. The vehicle and driver are free again.','cancelled'],
    driver:()=>['A trip was cancelled','This trip is cancelled. You do not need to travel.','cancelled']},
  assign:{driver:()=>['New trip offer','You have been offered a trip. Please accept or decline it before it expires.','new trip offer, please respond']},
  'driver-accept':{
    customer:()=>['Your driver is confirmed','A driver accepted your trip. Driver contact and your pickup PIN appear in your trip page.','driver confirmed'],
    partner:()=>['Driver accepted the trip','The assigned driver accepted this trip.']},
  'driver-decline':{partner:()=>['Driver declined the trip','Please assign another driver.','driver declined, reassign']},
  'assignment.expired':{partner:()=>['Driver did not respond','The driver offer expired. Please assign another driver.','driver offer expired, reassign']},
  arrive:{customer:()=>['Your driver has arrived','Your driver is at the pickup point. Share the PIN from your trip page only after checking the car and driver.','driver has arrived']},
  changes:{customer:()=>['Please review a change to your trip','Open your trip to accept or refuse the proposed change.']},
  replacements:{customer:()=>['Please review a replacement vehicle','Your travel partner proposed another vehicle. Open your trip to accept or refuse it.','review replacement vehicle']},
  approve:{
    customer:()=>['Your trip was updated','The change to your trip is accepted. Please check the new details.'],
    partner:()=>['The customer accepted the change','The trip details have changed. Please check the trip and its driver.','change accepted, please check']},
  complete:{customer:()=>['Your trip is complete','Thank you for travelling with us. Your booking record and review form are in your trip page.']},
  expired:{
    customer:()=>['Your booking request expired','The travel partner did not respond in time, so this request was closed. You can search for another vehicle.','request expired'],
    partner:()=>['A booking request expired','You did not respond in time, so this request was closed.']},
}
const eventOf=destination=>destination==='/bookings'?'created':EVENTS[destination]?destination:/^\/bookings\/[^/]+\/([\w-]+)$/.exec(destination)?.[1]
const known=destination=>Object.hasOwn(EVENTS,eventOf(destination)||'')

const html=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
// Booking numbers are long; the last eight characters identify one to a person.
const short=n=>'TZ-'+String(n||'').replace(/^TZ-/,'').slice(-8).toUpperCase()
const money=paise=>'₹'+(paise/100).toLocaleString('en-IN',{minimumFractionDigits:paise%100?2:0})
const when=(d,options={dateStyle:'medium',timeStyle:'short'})=>new Date(d).toLocaleString('en-IN',{...options,timeZone:'Asia/Kolkata'}).replace(/\u202f/g,' ')

function compose(destination,booking,role,origin){
  const text=EVENTS[eventOf(destination)]?.[role]?.(booking)
  if(!text)return null
  const [subject,line,status]=text
  const url=origin+(role==='customer'?'/trips/':'/'+role+'/bookings/')+booking._id
  const number=short(booking.bookingNumber)
  const facts=[['Booking',number],['From',booking.pickup],['To',booking.drop],['Pickup',when(booking.pickupAt)],
    ['Vehicle',booking.vehicleName],...(role==='driver'?[]:[['Amount due',money(booking.duePaise||0)]])].filter(([,v])=>v)
  return {title:subject,brief:line,url,subject:subject+' · '+number,
    text:line+'\n\n'+facts.map(f=>f.join(': ')).join('\n')+'\n\nOpen your trip: '+url+'\n\nTRIPZOVA never asks for a password, card number or bank OTP by email or phone.',
    html:'<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#1f3347"><p style="font-weight:800;font-size:18px;margin:0 0 20px">TRIP<span style="color:#076d65">ZOVA</span></p><h1 style="font-size:22px;margin:0 0 10px">'+html(subject)+'</h1><p style="line-height:1.6">'+html(line)+'</p><table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:15px">'+
      facts.map(([k,v])=>'<tr><td style="padding:9px 12px 9px 0;color:#596273;border-bottom:1px solid #e1ebe8">'+k+'</td><td style="padding:9px 0;border-bottom:1px solid #e1ebe8;font-weight:600">'+html(v)+'</td></tr>').join('')+
      '</table><p><a href="'+html(url)+'" style="display:inline-block;background:#076d65;color:#fff;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:12px">Open your trip</a></p><p style="color:#596273;font-size:13px;line-height:1.5">TRIPZOVA never asks for a password, card number or bank OTP by email or phone.</p></div>',
    sms:status?{number,status,pickup:when(booking.pickupAt,{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}:null}
}

// MSG91 Flow API. India requires a DLT-approved template; its variables are
// number, status and pickup (see docs/GO_LIVE_SERVICES.md).
async function sendSms(phone,vars,e=process.env,fetchImpl=globalThis.fetch){
  const verdict=await providers.dispatch('notify-sms',async()=>{
    const response=await fetchImpl('https://control.msg91.com/api/v5/flow',{method:'POST',signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/json',authkey:e.MSG91_AUTHKEY},
      body:JSON.stringify({template_id:e.MSG91_BOOKING_TEMPLATE_ID,short_url:'0',recipients:[{mobiles:phone,...vars}]})})
    const body=await response.json().catch(()=>null)
    if(!response.ok||body?.type!=='success')throw Error('sms-rejected')
  },e,{throwOnError:true})
  if(verdict.status!=='sent')throw Error('sms-disabled')
}

// Called inside the outbox transaction: the message is owed exactly when the
// in-app notice is. Duplicate events cannot queue a second message.
async function queue(item,recipients,session,e=process.env){
  if(!known(item.destination))return
  const on=channels(e),M=require('../v2/models')
  for(const channel of ['email','sms','push'])if(on[channel])for(const recipient of recipients){
    // A device that turned alerts on is its own preference.
    if(channel==='push'?!await M.PushDevice.exists({user:recipient}).session(session)
      :await M.CustomerPrefs.exists({owner:recipient,[channel]:false}).session(session))continue
    await M.Delivery.updateOne({event:item.event,recipient,channel},
      {$setOnInsert:{destination:item.destination,target:item.target}},{upsert:true,session})
  }
}

async function build(d,origin){
  const M=require('../v2/models'),Booking=require('../models/Booking'),User=require('../models/User')
  const b=await Booking.findById(d.target).select('bookingNumber customer partner pickup drop pickupAt duePaise policySnapshot vehicle').lean()
  const user=await User.findOne({_id:d.recipient,accountStatus:'active'}).select('email phone phoneVerified').lean()
  if(!b||!user)return null
  const role=String(b.customer)===String(d.recipient)?'customer':String(b.partner)===String(d.recipient)?'partner':await M.DriverProfile.exists({user:d.recipient})?'driver':null
  if(!role)return null
  b.vehicleName=(await require('../models/Vehicle').findById(b.vehicle).select('vehicleName').lean())?.vehicleName
  const message=compose(d.destination,b,role,origin)
  if(!message)return null
  if(d.channel==='push')return {to:d.recipient,message}
  if(d.channel==='email')return realEmail(user.email)?{to:user.email,message}:null
  return message.sms&&user.phoneVerified&&realPhone(user.phone)?{to:user.phone,message}:null
}

async function sendDue(e=process.env,{fetchImpl,now=Date.now}={}){
  const on=channels(e)
  if(!Object.values(on).some(Boolean))return 0
  const {Delivery}=require('../v2/models'),origin=String(e.CLIENT_URL||'').split(',')[0].trim()
  let sent=0
  const due=await Delivery.find({status:'queued',nextRun:{$lte:new Date(now())}}).sort({nextRun:1}).limit(25).lean()
  for(const d of due){
    // The moved nextRun is a lease, so two workers never send the same row.
    const claim=await Delivery.updateOne({_id:d._id,status:'queued',nextRun:d.nextRun},
      {$inc:{attempts:1},$set:{nextRun:new Date(now()+LEASE)}})
    if(!claim.modifiedCount)continue
    const finish=set=>Delivery.updateOne({_id:d._id,status:'queued'},{$set:set})
    // "Driver has arrived" hours late is worse than silence.
    if(now()-d.createdAt>TTL){await finish({status:'stale'});continue}
    try{
      const job=await build(d,origin)
      if(!job||!on[d.channel]){await finish({status:'skipped'});continue}
      if(d.channel==='email'){
        const r=await sendMail('notify-mail',{to:job.to,subject:job.message.subject,text:job.message.text,html:job.message.html,
          messageId:'<'+d._id+'@tripzova.in>'},e,fetchImpl)
        if(!r.sent)throw Error('mail-disabled')
      }else if(d.channel==='sms')await sendSms(job.to,job.message.sms,e,fetchImpl)
      else if(!await require('../v2/push').sendPush(job.to,e,fetchImpl)){await finish({status:'skipped'});continue}
      await finish({status:'sent',sentAt:new Date(now())});sent++
    }catch{
      console.warn(JSON.stringify({event:'message.failed',channel:d.channel,attempt:d.attempts+1}))
      await finish(d.attempts+1>=MAX_ATTEMPTS?{status:'dead'}:{nextRun:new Date(now()+30000*2**d.attempts)})
    }
  }
  return sent
}

// Email-change verification for the profile page (v2/contactChange.js).
const adapters=(e=process.env)=>channels(e).email?{email:{async sendVerification(to,code){
  const r=await sendMail('notify-mail',{to,subject:'Your TRIPZOVA verification code',text:'Your verification code is '+code+'. It expires in 5 minutes. If you did not ask for it, ignore this email.'},e)
  if(!r.sent)throw Error('mail-disabled')
}}}:{}

module.exports={channels,compose,build,queue,sendDue,sendSms,adapters,known,realEmail}
