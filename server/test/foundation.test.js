const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { config, digest, secret } = require('../v2/core');
const { command, reserve, transaction, updateVersion } = require('../v2/transactions');
const { ScheduleHead, Commitment, Command, Outbox, AuditLog, Challenge, Branch, Membership } = require('../v2/models');
const User = require('../models/User');
const origin = 'http://localhost:5173';
let replica, http, base, user, app;
const request = (path, body, cookie='', source=origin) => fetch(base+path,{
  method:body?'POST':'GET', redirect:'manual',headers:{origin:source,cookie,'content-type':'application/json'},
  body:body?JSON.stringify(body):undefined
});
const cookies = r => r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ');
const credentials = {email:'fixture@example.invalid',password:'test-only-long-password'};
before(async ()=>{
  process.env.NODE_ENV='test';
  for (const key of Object.keys(process.env)) if (/^(TRIPZOVA_|MONGO_URI|GOOGLE_|MSG91_|SMTP_|CLOUDINARY_)/.test(key)) delete process.env[key];
  replica = await MongoMemoryReplSet.create({replSet:{count:1,ip:'127.0.0.1'}});
  const uri = replica.getUri('tripzova_fixture');
  assert.match(uri,/^mongodb:\/\/127\.0\.0\.1:\d+\/tripzova_fixture\?replicaSet=/);
  Object.assign(process.env,{MONGO_URI:uri,JWT_SECRET:secret(),CLIENT_URL:origin});
  app = require('../app')();
  await mongoose.connect(uri);
  await Promise.all(Object.values(mongoose.models).map(m=>m.init()));
  app.locals.indexesReady=true;
  http = app.listen(0,'127.0.0.1');
  await require('node:events').once(http,'listening');
  base='http://127.0.0.1:'+http.address().port+'/api';
  user=await User.create({firstName:'Test',lastName:'Rider',email:credentials.email,password:await bcrypt.hash(credentials.password,4)});
});
after(async ()=>{
  http?.close();
  await mongoose.disconnect();
  await replica?.stop();
});
test('configuration, health, payment fail-closed and offline migration',async ()=>{
  assert.throws(()=>config({}));
  assert.throws(()=>config({NODE_ENV:'test',MONGO_URI:'mongodb://remote.invalid/db',JWT_SECRET:secret()}),/isolated/);
  await assert.rejects(require('../config/database')(),/disposable/);
  for (const model of Object.values(mongoose.models)) {
    assert.deepEqual((await model.diffIndexes()).toCreate,[],model.modelName);
  }
  assert.equal((await request('/v2/live')).status,200);
  assert.equal((await request('/v2/ready')).status,200);
  app.locals.indexesReady=false;
  assert.equal((await request('/v2/ready')).status,503);
  app.locals.indexesReady=true;
  assert.equal((await request('/v2/payments/config')).status,401); // Tranche 11 demo endpoints are authenticated
  assert.equal((await request('/v2/refunds',{})).status,503); // payouts/refunds stay disabled
  const plan=require('../scripts/migrateDatabase');
  assert.equal(plan({vehicles:[{vehicleNumber:'A-1'},{vehicleNumber:'a1'}]}).registrationConflicts,1);
});
test('A2 capabilities shape in legacy mode; legacy writes are not fenced',async ()=>{
  const response=await request('/v2/capabilities');
  assert.equal(response.status,200);
  const caps=await response.json();
  assert.equal(caps.apiVersion,2);
  assert.equal(caps.inventoryMode,'legacy');
  assert.equal(caps.inventory,false);
  assert.equal(caps.policyVersion,null);
  assert.equal(caps.payments,true); assert.equal(caps.paymentMode,'demo'); // Tranche 11 demo
  assert.equal(typeof caps.google,'boolean');
  // Fence applies only in V2 mode: a legacy write reaches auth, not 409.
  assert.equal((await request('/bookings',{})).status,401);
});
test('invalid fields, operators, markup, forged Google identity, CSRF and privilege escalation',async ()=>{
  for (const [path,body,status] of [
    ['/auth/login',{...credentials,email:{$ne:null}},400],
    ['/auth/login',{...credentials,email:'<script>'},400],
    ['/auth/login',{...credentials,password:'wrong'},401],
    ['/auth/login',{...credentials,role:'admin'},422],
    ['/auth/google/create',{googleId:'invented',email:credentials.email},422],
    ['/auth/google/create',{phone:'9999999999',msg91AccessToken:'bad'},401],
    ['/users/register',{...credentials,firstName:'A',lastName:'B',phone:'9999999999',role:'admin',msg91AccessToken:'bad'},403]
  ]) {
    const response=await request(path,body);
    assert.equal(response.status,status,path);
    assert.ok(response.headers.get('x-request-id'));
    assert.ok(!(await response.text()).includes(credentials.password));
  }
  assert.equal((await request('/auth/login',credentials,'','https://other.invalid')).status,403);
  assert.equal((await request('/auth/google/callback?state=bad')).status,401);
  assert.equal(require('../config/passport').googleIdentity({id:'1',emails:[{value:'a@b.in',verified:false}]}),false);
});
test('browser-bound Google completion is single-use and never auto-links by email',async ()=>{
  const state=secret();
  await Challenge.create({digest:digest(state),purpose:'verified',callbackProof:digest('test-proof'),identity:{email:user.email,googleId:'new'},expiresAt:new Date(Date.now()+60000)});
  assert.equal((await request('/auth/google/finish',{proof:'wrong'},'tz_state='+state)).status,401);
  assert.equal((await request('/auth/google/finish',{proof:'test-proof'},'tz_state=wrong')).status,401);
  assert.equal((await request('/auth/google/finish',{proof:'test-proof'},'tz_state='+state)).status,409);
  assert.equal((await request('/auth/google/finish',{proof:'test-proof'},'tz_state='+state)).status,401);
});
test('rotation, role and object isolation, logout',async ()=>{
  const login=await request('/auth/login',credentials);
  assert.equal(login.status,200);
  assert.ok(login.headers.getSetCookie().every(c=>c.includes('HttpOnly') && c.includes('SameSite=Lax')));
  const initial=cookies(login);
  assert.equal((await request('/admin/users',null,initial)).status,403);
  assert.equal((await request('/bookings/partner',null,initial)).status,403);
  const {authorize}=require('../v2/session');
  assert.throws(()=>authorize(user,['customer'],new mongoose.Types.ObjectId()),/FORBIDDEN/);
  const refreshed=await request('/v2/auth/refresh',{},initial);
  assert.equal(refreshed.status,200);
  const rotated=cookies(refreshed);
  assert.equal((await request('/auth/refresh',{},initial)).status,401);
  assert.equal((await request('/auth/me',null,initial)).status,401);
  assert.equal((await request('/auth/me',null,rotated)).status,200);
  assert.equal((await request('/auth/logout',{},rotated)).status,204);
  assert.equal((await request('/auth/me',null,rotated)).status,401);
});
test('verified OTP phone binding and replay, no real provider calls',async t=>{
  const original=global.fetch;
  process.env.MSG91_AUTHKEY='fixture';
  t.mock.method(global,'fetch',(url,opts)=>String(url).startsWith(base+'/')?original(url,opts):
    Promise.resolve(Response.json({type:'success',message:'919999999999'})));
  const body={phone:'9999999999',msg91AccessToken:secret()};
  await User.updateOne({_id:user._id},{$set:{phone:'919999999999',phoneVerified:true}});
  assert.equal((await request('/auth/phone-login',{...body,phone:'8888888888'})).status,401);
  assert.equal((await request('/auth/phone-login',body)).status,200);
  assert.equal((await request('/auth/phone-login',body)).status,401);
});
test('reset consumes once and invalidates sessions',async ()=>{
  const login=cookies(await request('/auth/login',credentials));
  const token=secret();
  await User.updateOne({_id:user._id},{$set:{resetPasswordToken:digest(token),resetPasswordExpires:new Date(Date.now()+60000)}});
  const reset=()=>request('/auth/reset-password',{token,password:'changed-test-password'});
  assert.deepEqual((await Promise.all([reset(),reset()])).map(r=>r.status).sort(),[200,400]);
  assert.equal((await request('/auth/me',null,login)).status,401);
  assert.equal((await request('/auth/refresh',{},login)).status,401);
});
test('one overlapping winner, adjacent allowed, transaction abort rolls back, missing head fails',async ()=>{
  const resources=['driver','vehicle'].map(resourceType=>({resourceType,resourceId:new mongoose.Types.ObjectId()}));
  await ScheduleHead.create(resources);
  const slot={start:new Date(1000),end:new Date(2000),expiresAt:new Date(Date.now()+60000),hold:new mongoose.Types.ObjectId()};
  const attempt=()=>transaction(s=>reserve(s,resources,slot));
  const outcomes=await Promise.allSettled([attempt(),attempt()]);
  assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);
  assert.equal(outcomes.find(o=>o.reason).reason.message,'OCCUPIED');
  const next={...slot,start:slot.end,end:new Date(3000)};
  await assert.rejects(transaction(async s=>{await reserve(s,resources,next);throw Error('abort');}),/abort/);
  assert.equal(await Commitment.countDocuments(),2);
  await transaction(s=>reserve(s,resources,next));
  await assert.rejects(transaction(s=>reserve(s,[{resourceType:'vehicle',resourceId:new mongoose.Types.ObjectId()}],slot)),/SCHEDULE_NOT_READY/);
});
test('dedupe, branch access, version and outbox commit together',async ()=>{
  const branch=await Branch.create({profile:new mongoose.Types.ObjectId(),branchCode:'test',timezone:'Asia/Kolkata',status:'active'});
  const driver=await User.create({firstName:'Test',lastName:'Driver',email:'driver@example.invalid',role:'driver',password:'unused'});
  const {branchAccess}=require('../v2/session');
  await assert.rejects(branchAccess(driver,branch._id,['driver']),/FORBIDDEN/);
  await Membership.create({branch:branch._id,user:driver._id,roles:['driver'],status:'active'});
  await branchAccess(driver,branch._id,['driver']);
  const args={actor:user._id,operation:'branch.update',key:'test-key-1',payload:{a:1},requestId:secret()};
  const work=async s=>({id:String((await updateVersion(Branch,{_id:branch._id},0,{branchCode:'new'},s))._id)});
  const [one,two]=await Promise.all([command(args,work),command(args,work)]);
  assert.deepEqual(one,two);
  await assert.rejects(command({...args,payload:{a:2}},work),/KEY_REUSED/);
  await assert.rejects(command({...args,key:'test-key-2'},work),/VERSION_CONFLICT/);
  for (const model of [Command,AuditLog,Outbox]) assert.equal(await model.countDocuments(),1);
});

test('local and Google signup use verified fixtures, not client identity',async t=>{
  const original=global.fetch;
  process.env.MSG91_AUTHKEY='fixture';
  let number='918888888888';
  t.mock.method(global,'fetch',(url,opts)=>String(url).startsWith(base+'/')?original(url,opts):
    Promise.resolve(Response.json({type:'success',message:number})));
  const local=await request('/users/register',{firstName:'Test',lastName:'Operator',role:'partner',
    city:'Surat',address:'Fixture',email:'operator@example.invalid',password:'valid-test-password',phone:number,msg91AccessToken:secret()});
  assert.equal(local.status,200);
  assert.equal((await local.json()).user.partnerStatus,'pending');
  assert.equal((await request('/partners/vehicles',null,cookies(local))).status,403);
  const signup=secret();
  number='917777777777';
  const identity={googleId:'fixture-subject',email:'google@example.invalid',firstName:'Test',lastName:'Google'};
  await Challenge.create({purpose:'signup',digest:digest(signup),identity,expiresAt:new Date(Date.now()+60000)});
  const complete=()=>request('/auth/google/create',{phone:number,msg91AccessToken:secret()},'tz_signup='+signup);
  const result=await complete();
  assert.equal(result.status,200);
  assert.equal((await result.json()).user.email,identity.email);
  assert.equal((await complete()).status,401);
  const state=secret();
  await Challenge.create({purpose:'verified',callbackProof:digest('test-proof'),digest:digest(state),identity,expiresAt:new Date(Date.now()+60000)});
  const finish=await request('/auth/google/finish',{proof:'test-proof'},'tz_state='+state);
  assert.equal(finish.headers.get('location'),origin+'/google-success');
  assert.equal((await request('/auth/me',null,cookies(finish))).status,200);
});
test('recovery mail uses a separate one-time code and a clean URL; no SMTP traffic',async t=>{
  const mail=require('nodemailer');
  const stream=mail.createTransport({streamTransport:true,buffer:true});
  let resolve;
  const received=new Promise(r=>{resolve=r;});
  t.mock.method(mail,'createTransport',()=>({async sendMail(message){
    const result=await stream.sendMail(message);
    resolve(result.message.toString());
  }}));
  Object.assign(process.env,{SMTP_HOST:'fixture.invalid',SMTP_USER:'fixture',SMTP_PASS:secret(),SMTP_FROM:'test@example.invalid'});
  const response=await request('/auth/forgot-password',{email:credentials.email});
  const absent=await request('/auth/forgot-password',{email:'nobody@example.invalid'});
  assert.deepEqual(await response.json(),await absent.json());
  const email=await received;
  assert.match(email,/reset-password/);
  assert.doesNotMatch(email,/reset-password\?/);
  assert.match(email,/Code: /);
});
test('expiry releases capacity, rejected operations leave no locks',async ()=>{
  const key={resourceType:'vehicle',resourceId:new mongoose.Types.ObjectId()};
  await ScheduleHead.create(key);
  const slot={start:new Date(5000),end:new Date(7000),expiresAt:new Date(Date.now()+60000),hold:new mongoose.Types.ObjectId()};
  await Commitment.create({...key,...slot,expiresAt:new Date(0),kind:'hold',state:'held'});
  await transaction(session=>reserve(session,[key],slot));
  await assert.rejects(transaction(session=>reserve(session,[key],{...slot,end:slot.start})),/INVALID_INTERVAL/);
  assert.equal(await Commitment.countDocuments(key),2);
});

test('OAuth callback exchanges its proof via POST only and consumes state once',async t=>{
  const passport=require('../config/passport');
  const settings=app.locals.settingsV2;
  settings.google=true;
  settings.callbackOrigin='https://api.example.invalid';
  t.after(()=>{settings.google=false;settings.callbackOrigin=null;});
  const nonce=secret(),state=digest(nonce);
  await Challenge.create({purpose:'oauth',digest:state,expiresAt:new Date(Date.now()+60000)});
  t.mock.method(passport,'authenticate',(provider,options,done)=>()=>done(null,{
    googleId:'another-subject',email:'another@example.invalid',firstName:'Test',lastName:'User'
  }));
  const path='/auth/google/callback?code=fixture&state='+state;
  const result=await request(path);
  assert.equal(result.status,200);
  assert.equal(result.headers.get('location'),null);
  const html=await result.text();
  assert.ok(html.includes('method="post"'));
  const proof=html.match(/value="([a-f0-9]{64})"/)[1];
  assert.equal((await request(path)).status,401);
  const finish=await fetch(base+'/auth/google/finish',{
    method:'POST',redirect:'manual',body:new URLSearchParams({proof}),
    headers:{origin:settings.callbackOrigin,cookie:'tz_state='+nonce}
  });
  assert.equal(finish.headers.get('location'),origin+'/google-account-type');
  assert.ok(cookies(finish).includes('tz_signup='));
});

test('Google sign-in problems return a person to the login page with a reason',async t=>{
  const passport=require('../config/passport');
  const settings=app.locals.settingsV2;
  settings.google=true;settings.callbackOrigin='https://api.example.invalid';
  t.after(()=>{settings.google=false;settings.callbackOrigin=null;});
  const visit=path=>fetch(base+path,{redirect:'manual',headers:{accept:'text/html,*/*'}});
  assert.equal((await visit('/auth/google/callback?error=access_denied&state=x')).headers.get('location'),origin+'/login?google=cancelled');
  assert.equal((await visit('/auth/google/callback?state=bad')).headers.get('location'),origin+'/login?google=failed');
  const nonce=secret();
  await Challenge.create({digest:digest(nonce),purpose:'verified',callbackProof:digest('proof'),identity:{email:user.email,googleId:'new'},expiresAt:new Date(Date.now()+60000)});
  const linked=await fetch(base+'/auth/google/finish',{method:'POST',redirect:'manual',body:new URLSearchParams({proof:'proof'}),
    headers:{origin:settings.callbackOrigin,cookie:'tz_state='+nonce,accept:'text/html'}});
  assert.equal(linked.headers.get('location'),origin+'/login?google=existing');
  assert.equal(cookies(linked).includes('tz_session'),false);
  const single=passport.googleIdentity({id:'1',displayName:'Ismail',name:{givenName:'Ismail'},emails:[{value:'A@b.in',verified:true}]});
  assert.equal(single.lastName,'Ismail');assert.equal(single.email,'a@b.in');
});

test('free customer sign-up: emailed code, bound to the browser, limited tries; number stays unverified',async t=>{
  const sent=[];
  t.mock.method(require('nodemailer'),'createTransport',()=>({async sendMail(m){sent.push(m);}}));
  Object.assign(process.env,{SMTP_HOST:'fixture.invalid',SMTP_USER:'fixture',SMTP_PASS:secret(),SMTP_FROM:'test@example.invalid'});
  t.after(()=>{for(const k of ['SMTP_HOST','SMTP_USER','SMTP_PASS','SMTP_FROM'])delete process.env[k];});
  assert.equal((await (await request('/v2/capabilities')).json()).emailCodes,true);
  const ask=async email=>{const r=await request('/auth/email-code',{email});assert.equal(r.status,200);return [cookies(r),(await r.json()).message,sent.at(-1)];};
  const email='free@example.invalid';
  const form={firstName:'Free',lastName:'Rider',email,password:'valid-test-password',phone:'919812345678'};
  const [jar,reply,mail]=await ask(email),code=/\d{6}/.exec(mail.subject)[0];
  const [,known,notice]=await ask(credentials.email);
  assert.equal(known,reply);assert.doesNotMatch(notice.subject+notice.text,/\d{6}/);
  const join=(body,cookie=jar)=>request('/auth/register',{...form,...body},cookie);
  assert.equal((await join({})).status,422);
  assert.equal((await join({emailCode:code},'')).status,422);                       // another browser
  assert.equal((await join({emailCode:code,email:'other@example.invalid'})).status,422); // another address
  assert.equal((await join({emailCode:code,role:'partner',city:'Surat',address:'A'})).status,422);
  assert.equal((await join({emailCode:code,role:'admin'})).status,403);
  const done=await join({emailCode:code});assert.equal(done.status,200);
  const made=await User.findOne({email});
  assert.equal(made.phone,undefined);assert.equal(made.phoneVerified,false);assert.equal(made.contactPhone,'919812345678');
  assert.equal((await join({emailCode:code,email})).status,422);                    // single use
  // Five wrong guesses close the code, even for the right answer.
  const [jar2,,mail2]=await ask('guess@example.invalid'),right=/\d{6}/.exec(mail2.subject)[0],wrong=right==='000000'?'111111':'000000';
  for(let i=0;i<5;i++)assert.equal((await join({email:'guess@example.invalid',emailCode:wrong},jar2)).status,422);
  assert.equal((await join({email:'guess@example.invalid',emailCode:right},jar2)).status,422);
  // Google customer: no SMS. Google partner: still needs it.
  const signup=async id=>{const n=secret();await Challenge.create({purpose:'signup',digest:digest(n),identity:{googleId:id,email:id+'@example.invalid',firstName:'G',lastName:'U'},expiresAt:new Date(Date.now()+60000)});return 'tz_signup='+n;};
  const jar3=await signup('gfree');
  assert.equal((await request('/auth/google/complete',{phone:form.phone,role:'partner',city:'Surat',address:'A'},jar3)).status,422);
  const google=await request('/auth/google/complete',{phone:form.phone},jar3);assert.equal(google.status,200);
  assert.equal((await User.findOne({googleId:'gfree'})).contactPhone,form.phone);
  // Later the person verifies the number with an SMS code.
  const original=global.fetch;process.env.MSG91_AUTHKEY='fixture';t.after(()=>{delete process.env.MSG91_AUTHKEY;});
  t.mock.method(global,'fetch',(url,o)=>String(url).startsWith(base+'/')?original(url,o):Promise.resolve(Response.json({type:'success',message:form.phone})));
  const verify=await request('/auth/verify-phone',{phone:form.phone,msg91AccessToken:secret()},cookies(done));
  assert.equal(verify.status,200);assert.equal((await verify.json()).user.phoneVerified,true);
  const clash=await request('/auth/verify-phone',{phone:form.phone,msg91AccessToken:secret()},cookies(google));
  assert.equal(clash.status,409);
  // Alert devices: signed in only, real push services only.
  assert.equal((await request('/v2/push')).status,401);
  assert.deepEqual(await (await request('/v2/push',null,cookies(done))).json(),{key:null});
  assert.equal((await request('/v2/push',{endpoint:'https://127.0.0.1/x'},cookies(done))).status,422);
  assert.equal((await request('/v2/push',{endpoint:'https://fcm.googleapis.com/fcm/send/abc'},cookies(done))).status,200);
  assert.deepEqual(await (await request('/v2/push/latest',null,cookies(done))).json(),{items:[]});
});
test('visitors behind the website proxy do not share one request limit',async ()=>{
  const left=async forwarded=>Number((await fetch(base+'/v2/capabilities',{headers:{origin,'x-forwarded-for':forwarded}})).headers.get('ratelimit-remaining'));
  const first=await left('203.0.113.1, 10.0.0.9');
  assert.equal(await left('203.0.113.2, 10.0.0.9'),first);
  assert.equal(await left('203.0.113.1, 10.0.0.9'),first-1);
  assert.ok(await left('not-an-address, 10.0.0.9')>0);
});
