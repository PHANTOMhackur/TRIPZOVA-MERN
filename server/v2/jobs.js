const {randomUUID}=require('node:crypto');
const Booking=require('../models/Booking');
const {Assignment,DriverProfile,Posting,Hold,Commitment,Outbox,Notification,BookingEvent,AuditLog,HelpCase,StaffAccess,Evidence}=require('./models');
const {transaction}=require('./transactions');
const {release,fence}=require('./inventory');
const messages=require('../services/messages');

async function expire(now=new Date()){
  for(const h of await Hold.find({status:'held',expiresAt:{$lte:now}}).limit(100)){
    await transaction(async s=>{
      const updated=await Hold.updateOne({_id:h._id,status:'held',expiresAt:{$lte:now}},{$set:{status:'expired'}},{session:s});
      if(!updated.matchedCount)return;
      await fence(s,h.resources.map(({resourceType,resourceId})=>({resourceType,resourceId})));
      await Commitment.updateMany({hold:h._id,state:'held'},{$set:{state:'released'}},{session:s});
      await Outbox.create([{event:randomUUID(),destination:'hold.expired',target:String(h._id),requestId:randomUUID(),recipients:[h.owner]}],{session:s});
    });
  }
  for(const offer of await Assignment.find({active:true,state:'offered',deadline:{$lte:now}}).limit(100)){
    await transaction(async s=>{
      const a=await Assignment.findOne({_id:offer._id,state:'offered',active:true,deadline:{$lte:now}}).session(s);
      if(!a)return;
      const b=await Booking.findOne({assignmentId:a._id,state:'assigned'}).session(s);
      if(!b)return;
      const d=await DriverProfile.findById(a.driver).session(s);
      await release(s,b,true);
      b.state='confirmed';b.version++;
      await b.save({session:s});
      const requestId=randomUUID(),target=String(b._id),actor='000000000000000000000000';
      await BookingEvent.create([{booking:b._id,actor,sequence:b.version,type:'assignment.expired',requestId}],{session:s});
      await AuditLog.create([{actor,target,action:'assignment.expired',requestId}],{session:s});
      await Outbox.create([{event:randomUUID(),destination:'assignment.expired',target,requestId,recipients:[b.customer,b.partner,d.user]}],{session:s});
    });
  }
  for(const item of await Booking.find({state:'requested',dispatchDue:{$lte:now}}).limit(100)){
    await transaction(async s=>{
      const b=await Booking.findOneAndUpdate({_id:item._id,state:'requested',dispatchDue:{$lte:now}},
        {$set:{state:'expired',bookingStatus:'cancelled'},$inc:{version:1}},{session:s,returnDocument:'after'});
      if(!b)return;
      await release(s,b);
      await require('./products').reverse(s,b);
      await Posting.create([{booking:b._id,partner:b.partner,sequence:b.version,kind:'adjustment',amountPaise:-b.duePaise}],{session:s});
      await Booking.updateOne({_id:b._id},{$set:{duePaise:0}},{session:s});
      const requestId=randomUUID(),target=String(b._id);
      const actor='000000000000000000000000';
      await BookingEvent.create([{booking:b._id,actor,sequence:b.version,type:'expired',requestId}],{session:s});
      await AuditLog.create([{actor,target,action:'expired',requestId}],{session:s});
      await Outbox.create([{event:randomUUID(),destination:'expired',target,requestId,recipients:[b.customer,b.partner]}],{session:s});
    });
  }
}
// D4 escalation sweep. C2 return-conflict exceptions are excluded: they
// never transition on the clock, only by explicit staff resolution. Runs only when a support response target is
// configured in the published policy (supportSec, which also stamps
// targetAt at case creation); with no configured target nothing escalates
// and no SLA is claimed anywhere. Unacknowledged high/urgent cases past
// their target escalate exactly once (open -> escalated is the claim) and
// notify the matching staff scope through the essential outbox class.
async function escalate(now=new Date(),settings){
  const policy=settings??await require('./policies').live({});
  if(!policy?.supportSec)return 0;
  let count=0;
  for(const item of await HelpCase.find({status:'open',priority:{$in:['high','urgent']},targetAt:{$lte:now},category:{$ne:'return-conflict'}}).limit(100)){
    await transaction(async s=>{
      const c=await HelpCase.findOneAndUpdate({_id:item._id,status:'open',targetAt:{$lte:now},category:{$ne:'return-conflict'}},
        {$set:{status:'escalated'},$inc:{version:1},
         $push:{events:{actor:item.owner,at:now,status:'escalated',internal:true,
           message:'Escalated: configured response target passed without acknowledgement.'}}},
        {session:s,returnDocument:'after'});
      if(!c)return;
      count++;
      const actor='000000000000000000000000';
      await AuditLog.create([{actor,target:String(c._id),action:'case.escalated',requestId:randomUUID()}],{session:s});
      const recipients=await StaffAccess.distinct('user',{scopes:c.kind}).session(s);
      if(recipients.length)await Outbox.create([{event:randomUUID(),destination:c.kind+'.escalated',
        target:String(c._id),requestId:randomUUID(),recipients}],{session:s});
    });
  }
  return count;
}
async function deliver(){
  const now=new Date();
  const prefs=(await require('./policies').live({})).notifications;
  const due={status:'queued',nextRun:{$lte:now}};
  for(const item of await Outbox.find(due).sort({nextRun:1}).limit(100)){
    try{
      await transaction(async s=>{
        const essential=/^(safety\.|support\.escalated$|operations\.return-conflict$|assignment\.expired$|expired$|\/bookings\/[^/]+\/(cancel|recover-pin|assign|driver-decline)$)/.test(item.destination)
        const claimed=await Outbox.updateOne({_id:item._id,...due},{$set:{status:!essential&&prefs?.enabled===false?'suppressed':'delivered'}},{session:s});
        if(!claimed.matchedCount||(!essential&&prefs?.enabled===false))return;
        const recipients=[...new Set(item.recipients.map(String))];
        await messages.queue(item,recipients,s);
        for(const recipient of recipients){
          if(!essential&&await require('./models').CustomerPrefs.exists({owner:recipient,inApp:false}).session(s))continue
          await Notification.updateOne({recipient,event:item.event},{$setOnInsert:{type:item.destination,target:item.target,message:prefs?.templates?.[item.destination]}},{upsert:true,session:s});
        }
      });
    }catch{
      await Outbox.updateOne({_id:item._id,...due},{$inc:{attempts:1},$set:{
        nextRun:new Date(Date.now()+1000*2**Math.min(item.attempts,10)),status:item.attempts>=9?'dead':'queued'}});
    }
  }
}
// Expired documents are removed from external storage. The default Mongo store
// expires by itself. A file that could not be removed is tried again.
async function purge(store,now=new Date()){
  if(!store)return 0;
  let count=0;
  for(const row of await Evidence.find({status:{$in:['clean','quarantine']},expiresAt:{$lte:now}}).select('+storageKey').limit(50)){
    try{
      await store.remove(row.storageKey);
      await transaction(async s=>{
        const done=await Evidence.updateOne({_id:row._id,status:row.status},{$set:{status:'expired'}},{session:s});
        if(!done.modifiedCount)return;
        count++;
        await AuditLog.create([{actor:'000000000000000000000000',target:String(row._id),action:'evidence.expired',requestId:randomUUID()}],{session:s});
      });
    }catch{console.warn('{"event":"evidence.purge-retry"}');}
  }
  return count;
}
function start({evidenceStore}={}){
  async function tick(){
    try{await expire();await escalate();await deliver();}catch{console.warn('{"event":"worker.retry"}');}
    setTimeout(tick,5000).unref();
  }
  // Mail and SMS run apart so a slow provider never delays expiry.
  async function send(){
    try{await messages.sendDue();}catch{console.warn('{"event":"messages.retry"}');}
    setTimeout(send,5000).unref();
  }
  async function clear(){
    try{await purge(evidenceStore);}catch{console.warn('{"event":"evidence.purge-retry"}');}
    setTimeout(clear,3600000).unref();
  }
  tick();
  send();
  if(evidenceStore)clear();
}
module.exports={start,expire,deliver,escalate,purge};
