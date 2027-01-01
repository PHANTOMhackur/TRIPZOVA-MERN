// B2 regression: every staff scope requires unexpired MFA elevation for
// reads and writes (no content-read exemption); enrollment/recovery still
// work from a non-elevated session. Fixture pattern follows booking.test.js /
// foundation.test.js: disposable in-memory replica set on loopback, provider
// env stripped, fixture credentials only.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const {MongoMemoryReplSet}=require('mongodb-memory-server-core');
const M=require('../v2/models');
const {digest,secret}=require('../v2/core');
const {scopes}=require('../v2/staff');
const User=require('../models/User');
const iso=delta=>new Date(Date.now()+delta).toISOString();
const origin='http://localhost:5173';

// One representative GET per scope (help.js /control area -> scope mapping,
// plus the customer review inbox which gates on content directly).
const reads={
  access:'control/audit',
  operations:'control/approvals',
  content:'control/menu',
  finance:'control/reconcile',
  support:'control/support',
  safety:'control/safety',
  settings:'control/settings'
};

test('B2 staff MFA elevation required for every scope read and write',{timeout:90000},async t=>{
  const replica=await MongoMemoryReplSet.create({replSet:{count:1,ip:'127.0.0.1'}});
  let server;
  t.after(async()=>{server?.close();await mongoose.disconnect();await replica.stop();});
  for(const k of Object.keys(process.env))
    if(/^(GOOGLE_|MSG91_|SMTP_|CLOUDINARY_|TRIPZOVA_|MONGO_URI)/.test(k))delete process.env[k];
  const uri=replica.getUri('tripzova_fixture');
  assert.match(uri,/^mongodb:\/\/127\.0\.0\.1:\d+\/tripzova_fixture\?replicaSet=\w+$/);
  Object.assign(process.env,{NODE_ENV:'test',CLIENT_URL:origin,MONGO_URI:uri,JWT_SECRET:secret()});
  const app=require('../app')();
  await mongoose.connect(uri);
  await Promise.all(Object.values(mongoose.models).map(m=>m.init()));
  server=app.listen(0,'127.0.0.1');await require('node:events').once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port+'/api/v2/';

  const accounts={};
  let ip=2;
  async function account(alias,role,grantScopes){
    const user=await User.create({email:alias+'@example.invalid',password:'unused',
      firstName:'Test',lastName:alias,role});
    const access=secret();
    const session=await M.Session.create({access:digest(access),refresh:secret(),user:user._id,
      authVersion:user.authVersion,accessUntil:iso(600000),expiresAt:iso(600000)});
    if(grantScopes)await M.StaffAccess.create({user:user._id,scopes:grantScopes});
    accounts[alias]={user,session,cookie:'tz_access='+access,ip:'127.0.0.'+(ip++)};
    return accounts[alias];
  }
  const staff=await account('staff','admin',scopes);
  await account('customer','customer');
  const call=async(who,path,body)=>{
    const r=await fetch(base+path,{method:body?'POST':'GET',
      headers:{'x-forwarded-for':accounts[who].ip,origin,cookie:accounts[who].cookie,
        'content-type':'application/json'},
      body:body?JSON.stringify(body):undefined});
    return {status:r.status,data:await r.json().catch(()=>({}))};
  };
  const elevate=until=>M.Session.updateOne({_id:staff.session._id},{$set:{staffUntil:until}});

  await t.test('each scope GET without elevation is 403 STAFF_FACTOR_REQUIRED',async()=>{
    assert.deepEqual(Object.keys(reads).sort(),[...scopes].sort());
    for(const [scope,path] of Object.entries(reads)){
      const r=await call('staff',path);
      assert.equal(r.status,403,scope+' '+path);
      assert.equal(r.data.code,'STAFF_FACTOR_REQUIRED',scope);
    }
    // Content-scope review inbox (customer.js) is no longer exempt either.
    const inbox=await call('staff','reviews/inbox');
    assert.equal(inbox.status,403);
    assert.equal(inbox.data.code,'STAFF_FACTOR_REQUIRED');
    // Overview needs operations and finance; the first gate already denies.
    assert.equal((await call('staff','control/overview')).data.code,'STAFF_FACTOR_REQUIRED');
    // Writes were already gated and remain so.
    const write=await call('staff','control/menu',{revision:0,publish:false,menu:{}});
    assert.equal(write.status,403);
    assert.equal(write.data.code,'STAFF_FACTOR_REQUIRED');
  });

  await t.test('expired elevation is denied like no elevation',async()=>{
    await elevate(iso(-1000));
    for(const path of [reads.content,'reviews/inbox',reads.finance]){
      const r=await call('staff',path);
      assert.equal(r.status,403,path);
      assert.equal(r.data.code,'STAFF_FACTOR_REQUIRED',path);
    }
  });

  await t.test('each scope GET with unexpired elevation succeeds',async()=>{
    await elevate(iso(600000));
    for(const [scope,path] of Object.entries(reads)){
      const r=await call('staff',path);
      assert.equal(r.status,200,scope+' '+path+' '+(r.data.code||''));
    }
    assert.equal((await call('staff','reviews/inbox')).status,200);
    assert.equal((await call('staff','control/overview')).status,200);
    // Reads are audited (control GETs and the review inbox).
    assert.ok(await M.AuditLog.countDocuments({actor:staff.user._id,action:'read.menu'}));
    assert.ok(await M.AuditLog.countDocuments({actor:staff.user._id,action:'read.reviews'}));
  });

  await t.test('missing scope and non-admin are FORBIDDEN even when elevated',async()=>{
    await M.StaffAccess.updateOne({user:staff.user._id},{$set:{scopes:scopes.filter(s=>s!=='content')}});
    const denied=await call('staff',reads.content);
    assert.equal(denied.status,403);
    assert.equal(denied.data.code,'FORBIDDEN');
    assert.equal((await call('staff','reviews/inbox')).data.code,'FORBIDDEN');
    // Other scopes still work, so this is the grant, not the elevation.
    assert.equal((await call('staff',reads.operations)).status,200);
    await M.StaffAccess.updateOne({user:staff.user._id},{$set:{scopes}});
    assert.equal((await call('customer',reads.content)).status,403);
    assert.equal((await call('customer','reviews/inbox')).status,403);
  });

  await t.test('recovery code elevates a non-elevated session, then enrollment works',async()=>{
    process.env.STAFF_MFA_KEY=secret();
    const recovery=secret();
    await M.StaffAccess.updateOne({user:staff.user._id},{$set:{codeDigests:[digest(recovery)]}});
    await M.Session.updateOne({_id:staff.session._id},{$unset:{staffUntil:1}});
    assert.equal((await call('staff',reads.content)).data.code,'STAFF_FACTOR_REQUIRED');
    const verified=await call('staff','control/verify',{code:recovery});
    assert.equal(verified.status,200);
    assert.ok(new Date(verified.data.staffUntil)>new Date());
    // Recovery codes are single-use.
    assert.equal((await call('staff','control/verify',{code:recovery})).status,403);
    assert.equal((await call('staff',reads.content)).status,200);
    // TOTP enrollment/rotation from the elevated session (unchanged flow).
    const enrolled=await call('staff','control/enroll',{});
    assert.equal(enrolled.status,200);
    const token=new (require('otpauth').TOTP)({secret:enrolled.data.seed}).generate();
    const confirmed=await call('staff','control/enroll',{confirm:true,code:token});
    assert.equal(confirmed.status,200);
    assert.equal(confirmed.data.codes.length,8);
    // A fresh non-elevated session can elevate with a new recovery code.
    await M.Session.updateOne({_id:staff.session._id},{$unset:{staffUntil:1}});
    assert.equal((await call('staff',reads.safety)).data.code,'STAFF_FACTOR_REQUIRED');
    assert.equal((await call('staff','control/verify',{code:confirmed.data.codes[0]})).status,200);
    assert.equal((await call('staff',reads.safety)).status,200);
  });

  await t.test('password-only admin login is off unless the owner sets it, and keeps scopes',async()=>{
    await M.Session.updateOne({_id:staff.session._id},{$unset:{staffUntil:1}});
    assert.equal((await call('staff','control/me')).data.codeRequired,true);
    for(const value of ['','yes'])
      assert.equal((process.env.TRIPZOVA_ADMIN_LOGIN=value,await call('staff',reads.safety)).data.code,'STAFF_FACTOR_REQUIRED');
    process.env.TRIPZOVA_ADMIN_LOGIN='password';
    try{
      assert.equal((await call('staff','control/me')).data.codeRequired,false);
      assert.equal((await call('staff',reads.safety)).status,200);
      await M.StaffAccess.updateOne({user:staff.user._id},{$set:{scopes:scopes.filter(s=>s!=='safety')}});
      assert.equal((await call('staff',reads.safety)).data.code,'FORBIDDEN');
      await M.StaffAccess.updateOne({user:staff.user._id},{$set:{scopes}});
      assert.equal((await call('customer',reads.safety)).status,403);
    }finally{delete process.env.TRIPZOVA_ADMIN_LOGIN}
    assert.equal((await call('staff',reads.safety)).data.code,'STAFF_FACTOR_REQUIRED');
  });
});
