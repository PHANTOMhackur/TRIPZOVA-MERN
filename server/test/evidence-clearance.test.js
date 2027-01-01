// B3/D3 regression: per-required-type document clearance with fail-closed
// unconfigured policy, audited exemptions, and the evidence scanner/store
// adapter contract (disabled without a scanner, quarantine/scanner-down
// never clean, pictures and PDF only, quota, orphan cleanup, no public URL).
// Fixture document types ("fixture-a"/"fixture-b") are test-only stand-ins;
// no real document list is invented here or in code.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const {MongoMemoryReplSet}=require('mongodb-memory-server-core');
const {PNG}=require('pngjs');
const M=require('../v2/models');
const {digest,secret}=require('../v2/core');
const clearance=require('../v2/clearance');
const User=require('../models/User');
const iso=delta=>new Date(Date.now()+delta).toISOString();
const origin='http://localhost:5173';
const POLICY=JSON.stringify({required:{commercial:['fixture-a','fixture-b'],
  vehicle:['fixture-a'],driver:['fixture-a']},vocabulary:['fixture-extra']});
const png=()=>PNG.sync.write(new PNG({width:1,height:1}));

test('B3/D3 evidence docType, clearance policy and scanner contract',{timeout:90000},async t=>{
  const replica=await MongoMemoryReplSet.create({replSet:{count:1,ip:'127.0.0.1'}});
  let server;
  t.after(async()=>{server?.close();await mongoose.disconnect();await replica.stop();
    delete process.env.TRIPZOVA_DOCUMENT_POLICY_JSON;});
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
  async function account(alias,role,partnerStatus){
    const user=await User.create({email:alias+'@example.invalid',password:'unused',
      firstName:'Test',lastName:alias,role,partnerStatus});
    const access=secret();
    const session=await M.Session.create({access:digest(access),refresh:secret(),user:user._id,
      authVersion:user.authVersion,accessUntil:iso(600000),expiresAt:iso(600000)});
    accounts[alias]={user,session,cookie:'tz_access='+access,ip:'127.0.0.'+(ip++)};
    return accounts[alias];
  }
  const applicant=await account('applicant','partner','approved');
  const outsider=await account('outsider','partner','pending');
  const staff=await account('staff','admin');
  await M.StaffAccess.create({user:staff.user._id,scopes:['operations']});
  await M.Session.updateOne({_id:staff.session._id},{$set:{staffUntil:iso(600000)}});

  const call=async(who,path,body,method)=>{
    const r=await fetch(base+path,{method:method||(body?'POST':'GET'),
      headers:{'x-forwarded-for':accounts[who].ip,origin,cookie:accounts[who].cookie,
        'content-type':'application/json'},
      body:body?JSON.stringify(body):undefined});
    return {status:r.status,data:await r.json().catch(()=>({})),headers:r.headers};
  };
  const review=(kind='commercial',status='approved',owner=applicant.user._id,extra={})=>
    M.OperationsReview.create({applicant:owner,kind,status,details:{fixture:true},
      documentsUntil:iso(864000000),...extra});
  const row=(rev,fields={})=>M.Evidence.create({owner:rev.applicant,review:rev._id,
    status:'clean',decision:'approved',expiresAt:iso(864000000),...fields});
  const until=new Date(Date.now()+3600000);
  const rejectsCode=async(promise,code)=>{
    await assert.rejects(promise,error=>error.publicCode===code,code);
  };

  await t.test('unconfigured or malformed policy blocks non-pricing clearance and approval',async()=>{
    delete process.env.TRIPZOVA_DOCUMENT_POLICY_JSON;
    const approved=await review();
    await row(approved,{docType:'fixture-a'});await row(approved,{docType:'fixture-b'});
    await rejectsCode(clearance.evidence(approved,until),'DOCUMENT_POLICY_UNCONFIGURED');
    await rejectsCode(clearance.clearance(applicant.user._id,'commercial',until),
      'DOCUMENT_POLICY_UNCONFIGURED');
    process.env.TRIPZOVA_DOCUMENT_POLICY_JSON='{not json';
    await rejectsCode(clearance.evidence(approved,until),'DOCUMENT_POLICY_UNCONFIGURED');
    process.env.TRIPZOVA_DOCUMENT_POLICY_JSON=JSON.stringify({required:{vehicle:['fixture-a']}});
    await rejectsCode(clearance.evidence(approved,until),'DOCUMENT_POLICY_UNCONFIGURED');
    process.env.TRIPZOVA_DOCUMENT_POLICY_JSON=JSON.stringify({required:{commercial:[]}});
    await rejectsCode(clearance.evidence(approved,until),'DOCUMENT_POLICY_UNCONFIGURED');
    delete process.env.TRIPZOVA_DOCUMENT_POLICY_JSON;
    // Governance approval is blocked with the same code...
    const pending=await review('commercial','pending');
    await row(pending,{docType:'fixture-a'});await row(pending,{docType:'fixture-b'});
    const blocked=await call('staff','control/approvals/'+pending.id+'/decision',
      {action:'approved',reason:'fixture'});
    assert.equal(blocked.status,409);
    assert.equal(blocked.data.code,'DOCUMENT_POLICY_UNCONFIGURED');
    assert.equal((await M.OperationsReview.findById(pending.id)).status,'pending');
    // ...while pricing reviews are unaffected by the document policy.
    const pricing=await review('pricing','pending');
    const priced=await call('staff','control/approvals/'+pricing.id+'/decision',
      {action:'approved',reason:'fixture'});
    assert.equal(priced.status,200,JSON.stringify(priced.data));
  });

  await t.test('configured policy: each required type needs a qualifying record',async()=>{
    process.env.TRIPZOVA_DOCUMENT_POLICY_JSON=POLICY;
    const cases={
      'zero files':[],
      'wrong type only':[{docType:'fixture-extra'}],
      'missing one of two':[{docType:'fixture-a'}],
      'expired':[{docType:'fixture-a'},{docType:'fixture-b',expiresAt:iso(-1000)}],
      'quarantined':[{docType:'fixture-a'},{docType:'fixture-b',status:'quarantine'}],
      'rejected':[{docType:'fixture-a'},{docType:'fixture-b',decision:'rejected'}],
      'pending decision':[{docType:'fixture-a'},{docType:'fixture-b',decision:'pending'}],
      'typeless legacy rows':[{},{}],
      'wrong owner':[{docType:'fixture-a'},{docType:'fixture-b',owner:outsider.user._id}],
      'deleted':[{docType:'fixture-a'},{docType:'fixture-b',status:'deleted'}]
    };
    for(const [name,rows] of Object.entries(cases)){
      const rev=await review();
      for(const fields of rows)await row(rev,fields);
      await rejectsCode(clearance.evidence(rev,until),'DOCUMENT_REVIEW_REQUIRED');
    }
    const valid=await review();
    await row(valid,{docType:'fixture-a'});await row(valid,{docType:'fixture-b'});
    await clearance.evidence(valid,until);
    // Non-qualifying extras do not veto a complete set (replaceable uploads).
    await row(valid,{docType:'fixture-a',status:'quarantine',decision:'pending'});
    await row(valid,{docType:'fixture-b',decision:'rejected'});
    await clearance.evidence(valid,until);
    // Clearance by applicant/kind resolves the approved review.
    const found=await clearance.clearance(applicant.user._id,'commercial',until);
    assert.ok(found);
    // Expiry between approval and the clearance horizon fails.
    await rejectsCode(clearance.evidence(valid,new Date(Date.now()+900000000)),
      'DOCUMENT_REVIEW_REQUIRED');
  });

  await t.test('audited exemptions satisfy one required type until expiry/revocation',async()=>{
    process.env.TRIPZOVA_DOCUMENT_POLICY_JSON=POLICY;
    const rev=await review('commercial','pending');
    await row(rev,{docType:'fixture-a'});
    const grant=await call('staff','control/exemptions/'+rev.id,
      {docType:'fixture-b',reason:'fixture exemption',expiresAt:iso(900000000)});
    assert.equal(grant.status,200,JSON.stringify(grant.data));
    assert.ok(await M.AuditLog.countDocuments({actor:staff.user._id,
      action:/^document\.exemption:fixture-b:/}));
    const listed=await call('staff','control/exemptions/'+rev.id);
    assert.equal(listed.data.rows.length,1);
    assert.equal(listed.data.rows[0].docType,'fixture-b');
    await clearance.evidence(rev,until);
    // Approval now passes end to end.
    const decided=await call('staff','control/approvals/'+rev.id+'/decision',
      {action:'approved',reason:'fixture'});
    assert.equal(decided.status,200,JSON.stringify(decided.data));
    // Revoked and expired exemptions do not count.
    const rev2=await review();
    await row(rev2,{docType:'fixture-a'});
    const grant2=await call('staff','control/exemptions/'+rev2.id,
      {docType:'fixture-b',reason:'fixture',expiresAt:iso(86400000)});
    assert.equal(grant2.status,409); // rev2 is already approved, not pending
    const rev3=await review('commercial','pending');
    await row(rev3,{docType:'fixture-a'});
    const grant3=await call('staff','control/exemptions/'+rev3.id,
      {docType:'fixture-b',reason:'fixture',expiresAt:iso(86400000)});
    assert.equal(grant3.status,200);
    const revoked=await call('staff','control/exemptions/'+rev3.id+'/revoke',
      {exemptionId:grant3.data.id,reason:'fixture revoke'});
    assert.equal(revoked.status,200);
    await rejectsCode(clearance.evidence(rev3,until),'DOCUMENT_REVIEW_REQUIRED');
    await M.DocumentExemption.create({review:rev3._id,docType:'fixture-b',reason:'expired',
      grantedBy:staff.user._id,expiresAt:iso(-1000)});
    await rejectsCode(clearance.evidence(rev3,until),'DOCUMENT_REVIEW_REQUIRED');
    // Unknown type and unconfigured policy cannot be exempted.
    const badType=await call('staff','control/exemptions/'+rev3.id,
      {docType:'fixture-extra',reason:'fixture',expiresAt:iso(86400000)});
    assert.equal(badType.status,422);
    delete process.env.TRIPZOVA_DOCUMENT_POLICY_JSON;
    const unconfigured=await call('staff','control/exemptions/'+rev3.id,
      {docType:'fixture-b',reason:'fixture',expiresAt:iso(86400000)});
    assert.equal(unconfigured.status,409);
    assert.equal(unconfigured.data.code,'DOCUMENT_POLICY_UNCONFIGURED');
    process.env.TRIPZOVA_DOCUMENT_POLICY_JSON=POLICY;
    // Non-elevated staff cannot grant exemptions (B2).
    await M.Session.updateOne({_id:staff.session._id},{$unset:{staffUntil:1}});
    const denied=await call('staff','control/exemptions/'+rev3.id,
      {docType:'fixture-b',reason:'fixture',expiresAt:iso(86400000)});
    assert.equal(denied.status,403);
    assert.equal(denied.data.code,'STAFF_FACTOR_REQUIRED');
    await M.Session.updateOne({_id:staff.session._id},{$set:{staffUntil:iso(600000)}});
  });

  // --- D3 upload adapter contract -------------------------------------------
  const blobs=new Map();
  const fakeStore={put:(key,bytes)=>blobs.set(key,bytes),get:key=>blobs.get(key),
    remove:key=>blobs.delete(key)};
  const upload=async(who,path,{bytes=png(),docType,type='image/png'}={})=>{
    const form=new FormData();
    form.set('file',new Blob([bytes],{type}),'fixture.png');
    if(docType!==undefined)form.set('docType',docType);
    const r=await fetch(base+path,{method:'POST',
      headers:{'x-forwarded-for':accounts[who].ip,origin,cookie:accounts[who].cookie},body:form});
    return {status:r.status,data:await r.json().catch(()=>({}))};
  };
  const noPublicUrl=data=>{
    const text=JSON.stringify(data);
    assert.ok(!/https?:\/\//.test(text),text);
    assert.ok(!('url' in data)&&!('storageKey' in data),text);
  };

  await t.test('upload stays 503 without scanner/retention, storing nothing',async()=>{
    process.env.TRIPZOVA_DOCUMENT_POLICY_JSON=POLICY;
    const rev=await review('commercial','pending');
    delete app.locals.scanEvidence;delete app.locals.retentionSec;delete app.locals.evidenceStore;
    const disabled=await upload('applicant','evidence/review/'+rev.id,{docType:'fixture-a'});
    assert.equal(disabled.status,503);
    assert.equal(disabled.data.code,'UPLOAD_DISABLED');
    app.locals.scanEvidence=async()=>'clean'; // retention still missing
    assert.equal((await upload('applicant','evidence/review/'+rev.id,
      {docType:'fixture-a'})).status,503);
    app.locals.retentionSec=3600;app.locals.evidenceStore={put:async()=>{}}; // malformed store
    assert.equal((await upload('applicant','evidence/review/'+rev.id,
      {docType:'fixture-a'})).status,503);
    assert.equal(await M.Evidence.countDocuments({review:rev._id}),0);
    app.locals.evidenceStore=fakeStore;
  });

  await t.test('clean upload records docType, lists and downloads privately',async()=>{
    const rev=await review('commercial','pending');
    app.locals.scanEvidence=async()=>'clean';
    const missing=await upload('applicant','evidence/review/'+rev.id,{});
    assert.equal(missing.status,422);
    assert.equal(missing.data.code,'INVALID_DOCUMENT_TYPE');
    const wrongVocab=await upload('applicant','evidence/review/'+rev.id,{docType:'not-a-type'});
    assert.equal(wrongVocab.status,422);
    assert.equal(wrongVocab.data.code,'INVALID_DOCUMENT_TYPE');
    const good=await upload('applicant','evidence/review/'+rev.id,{docType:'fixture-a'});
    assert.equal(good.status,200,JSON.stringify(good.data));
    assert.equal(good.data.status,'clean');
    assert.equal(good.data.docType,'fixture-a');
    noPublicUrl(good.data);
    const stored=await M.Evidence.findById(good.data.id);
    assert.equal(stored.docType,'fixture-a');
    assert.equal(blobs.size,1);
    const listed=await call('applicant','evidence/review/'+rev.id);
    assert.equal(listed.status,200);
    assert.deepEqual(listed.data.requiredDocTypes,['fixture-a','fixture-b']);
    assert.equal(listed.data.documentPolicyConfigured,true);
    assert.equal(listed.data.rows[0].docType,'fixture-a');
    noPublicUrl(listed.data);
    // Vocabulary extras may be uploaded but never satisfy clearance alone.
    const extra=await upload('applicant','evidence/review/'+rev.id,{docType:'fixture-extra'});
    assert.equal(extra.status,200);
    // Owner downloads bytes; another partner is denied; staff needs elevation.
    const download=await fetch(base+'evidence/review/'+rev.id+'/'+good.data.id,
      {headers:{cookie:accounts.applicant.cookie}});
    assert.equal(download.status,200);
    assert.equal(download.headers.get('content-type'),'image/png');
    assert.ok(Buffer.from(await download.arrayBuffer()).length>0);
    assert.equal((await call('outsider','evidence/review/'+rev.id+'/'+good.data.id)).status,403);
    assert.equal((await call('staff','evidence/review/'+rev.id)).status,200);
    // Unconfigured policy: any well-formed type is recorded, clearance blocked.
    delete process.env.TRIPZOVA_DOCUMENT_POLICY_JSON;
    const rev2=await review('commercial','pending');
    const recorded=await upload('applicant','evidence/review/'+rev2.id,{docType:'anything-declared'});
    assert.equal(recorded.status,200);
    assert.equal((await M.Evidence.findById(recorded.data.id)).docType,'anything-declared');
    const listed2=await call('applicant','evidence/review/'+rev2.id);
    assert.equal(listed2.data.requiredDocTypes,null);
    assert.equal(listed2.data.documentPolicyConfigured,false);
    process.env.TRIPZOVA_DOCUMENT_POLICY_JSON=POLICY;
  });

  await t.test('quarantine and scanner-down never produce clean evidence',async()=>{
    const rev=await review('commercial','pending');
    app.locals.scanEvidence=async()=>'infected';
    const quarantined=await upload('applicant','evidence/review/'+rev.id,{docType:'fixture-a'});
    assert.equal(quarantined.status,200);
    assert.equal(quarantined.data.status,'quarantine');
    assert.equal((await call('applicant',
      'evidence/review/'+rev.id+'/'+quarantined.data.id)).status,404);
    app.locals.scanEvidence=async()=>'unknown';
    assert.equal((await upload('applicant','evidence/review/'+rev.id,
      {docType:'fixture-b'})).data.status,'quarantine');
    const before=await M.Evidence.countDocuments({review:rev._id});
    const blobCount=blobs.size;
    app.locals.scanEvidence=async()=>{throw Error('scanner down');};
    const down=await upload('applicant','evidence/review/'+rev.id,{docType:'fixture-a'});
    assert.equal(down.status,503);
    assert.equal(down.data.code,'SCANNER_UNAVAILABLE');
    assert.equal(await M.Evidence.countDocuments({review:rev._id}),before);
    assert.equal(blobs.size,blobCount);
  });

  await t.test('unreadable, wrongly declared and oversize uploads are rejected',async()=>{
    const rev=await review('commercial','pending');
    app.locals.scanEvidence=async()=>'clean';
    assert.equal((await upload('applicant','evidence/review/'+rev.id,
      {bytes:Buffer.from('not a png at all, definitely not'),docType:'fixture-a'})).status,422);
    assert.equal((await upload('applicant','evidence/review/'+rev.id,
      {docType:'fixture-a',type:'image/jpeg'})).status,422);
    const oversize=Buffer.concat([png(),Buffer.alloc(10*1024*1024)]);
    assert.equal((await upload('applicant','evidence/review/'+rev.id,
      {bytes:oversize,docType:'fixture-a'})).status,422);
    assert.equal(await M.Evidence.countDocuments({review:rev._id}),0);
  });

  await t.test('quota is enforced per owner and orphan blobs are compensated',async()=>{
    const quotaUser=await account('quota','partner','pending');
    const rev=await review('commercial','pending',quotaUser.user._id);
    app.locals.scanEvidence=async()=>'clean';
    app.locals.evidenceQuota={maxFiles:1};
    const first=await upload('quota','evidence/review/'+rev.id,{docType:'fixture-a'});
    assert.equal(first.status,200,JSON.stringify(first.data));
    const blobCount=blobs.size;
    const over=await upload('quota','evidence/review/'+rev.id,{docType:'fixture-b'});
    assert.equal(over.status,409);
    assert.equal(over.data.code,'EVIDENCE_QUOTA_EXCEEDED');
    assert.equal(blobs.size,blobCount);
    delete app.locals.evidenceQuota;
    // A store that fails after writing must not leave an orphan blob or row.
    app.locals.evidenceStore={put:(key,bytes)=>{blobs.set(key,bytes);throw Error('store down');},
      get:key=>blobs.get(key),remove:key=>blobs.delete(key)};
    const failed=await upload('quota','evidence/review/'+rev.id,{docType:'fixture-b'});
    app.locals.evidenceStore=fakeStore;
    assert.equal(failed.status,500);
    assert.equal(blobs.size,blobCount);
    assert.equal(await M.Evidence.countDocuments({review:rev._id}),1);
    // Deleting own pending evidence removes its blob.
    const deleted=await call('quota','evidence/review/'+rev.id+'/'+first.data.id,null,'DELETE');
    assert.equal(deleted.status,200,JSON.stringify(deleted.data));
    assert.equal(blobs.size,blobCount-1);
    assert.equal((await M.Evidence.findById(first.data.id)).status,'deleted');
  });

  await t.test('B4 evidence intake: pending partner manages own review evidence only',async()=>{
    // Review creation itself is engine-owned (deferred); the evidence surface
    // is already independent of booking policy and owner-scoped.
    const rev=await review('commercial','pending',outsider.user._id);
    app.locals.scanEvidence=async()=>'clean';
    const mine=await upload('outsider','evidence/review/'+rev.id,{docType:'fixture-a'});
    assert.equal(mine.status,200,JSON.stringify(mine.data));
    assert.equal((await call('outsider','evidence/review/'+rev.id)).status,200);
    assert.equal((await call('applicant','evidence/review/'+rev.id)).status,403);
    assert.equal((await upload('applicant','evidence/review/'+rev.id,
      {docType:'fixture-a'})).status,403);
    const removed=await call('outsider','evidence/review/'+rev.id+'/'+mine.data.id,null,'DELETE');
    assert.equal(removed.status,200);
  });
});
