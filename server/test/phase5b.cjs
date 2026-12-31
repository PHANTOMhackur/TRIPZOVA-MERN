const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const M=require('../v2/models')
const User=require('../models/User')
const {secret}=require('../v2/core')
const {changeStaff,scopes}=require('../v2/staff')
const {PNG}=require('pngjs')
module.exports=async function run({t,api,accounts,session,app,server,policy,done,car,quote,hold,book,cmd,trip,iso}){
  const actor=accounts.admin._id,target=String(actor),reason='fixture control'
  const bootstrap=(user,permissions,code)=>changeStaff({actor:user._id,target:user.id,permissions,bootstrap:true,code,reason,requestId:randomUUID()})
  const staff=(path,...args)=>api('admin','control/'+path,...args)
  await t.test('offline grants, last access administrator, TOTP rotation and recovery',async()=>{
    process.env.STAFF_MFA_KEY=secret()
    const code=secret()
    await bootstrap(accounts.admin,scopes,code)
    await staff('me',null,401)
    await assert.rejects(bootstrap(accounts.admin,['content'],secret()),/LAST_ADMIN/)
    await session('admin')
    await staff('ledger?csv=1',null,403)
    await staff('verify',{code})
    await staff('staff/'+target,{scopes,reason},403)
    const {seed}=await staff('enroll',{})
    const token=new (require('otpauth').TOTP)({secret:seed}).generate()
    const {codes}=await staff('enroll',{confirm:true,code:token})
    assert.equal(codes.length,8)
    await staff('verify',{code:token},403)
    await staff('verify',{code:codes[0]})
    await staff('verify',{code:codes[0]},403)
    const second=await staff('enroll',{})
    const next=new (require('otpauth').TOTP)({secret:second.seed}).generate()
    await staff('enroll',{confirm:true,code:next})
    await staff('verify',{code:codes[1]},403)
    accounts.reviewer=await User.create({firstName:'Test',lastName:'Reviewer',email:'reviewer@example.invalid',role:'admin',password:'unused'})
    const factor=secret()
    await bootstrap(accounts.reviewer,['settings'],factor)
    await session('reviewer')
    await api('reviewer','control/verify',{code:factor})
    await api('reviewer','control/staff/'+target,{scopes:[],reason},403)
  })
  await t.test('offline command provisions a new staff account without emitting credentials',async()=>{
    const fs=require('node:fs/promises'),path=require('node:path')
    const root=path.resolve(__dirname,'../..'),tmp=path.resolve(require('node:os').tmpdir()),rel=path.relative(root,tmp)
    const base=rel.startsWith('..')&&!path.isAbsolute(rel)?tmp:path.dirname(root)
    const dir=await fs.mkdtemp(path.join(base,'tz-staff-'))
    const input=path.join(dir,'identity'),output=path.join(dir,'bootstrap')
    const uri=process.env.MONGO_URI
    assert.match(uri,/^mongodb:\/\/127\.0\.0\.1:\d+\/tripzova_fixture\?replicaSet=\w+$/)
    try{
      await fs.writeFile(input,JSON.stringify({firstName:'Test',lastName:'Operator',email:'operator@example.invalid',password:secret()}),{mode:0o600})
      const {stdout}=await require('node:util').promisify(require('node:child_process').execFile)(process.execPath,
        [require.resolve('../createAdmin'),'new','support',output,input],{windowsHide:true,env:{...process.env,STAFF_OFFLINE_URI:uri}})
      const proof=await fs.readFile(output,'utf8')
      assert.ok(proof.length===64&&!stdout.includes(proof))
      const u=await User.findOne({email:'operator@example.invalid'})
      assert.equal(u.role,'admin')
      assert.deepEqual((await M.StaffAccess.findOne({user:u._id})).scopes.toObject(),['support'])
    }finally{
      await fs.rm(input,{force:true});await fs.rm(output,{force:true});await fs.rmdir(dir)
    }
  })
  await t.test('immutable cash reconciliation, scoped correction and duplicate reference',async()=>{
    const path='reconcile/'+done.id,body={key:randomUUID(),amountPaise:-10,reason}
    await api('reviewer','control/'+path,body,403)
    await staff(path,body)
    await staff(path,body,409)
    const [summary]=(await staff('reconcile?_id='+done.id)).rows
    assert.equal(summary.correctionPaise,-10)
    assert.equal(summary.discrepancy,'None')
    await assert.rejects(M.Posting.deleteMany({booking:done.id}).exec(),/Immutable/)
  })
  await t.test('profile whitelist, retained deletion, disputes and no-show authorization',async()=>{
    await api('a','profile',{firstName:'Safe',lastName:'Test',role:'admin'},422)
    await api('a','profile',{firstName:'Safe',lastName:'Test',email:'changed@example.invalid'},422)
    assert.equal((await api('a','profile',{firstName:'Safe',lastName:'Test'})).firstName,'Safe')
    await api('a','privacy',{action:'request',consent:false})
    assert.equal((await api('a','privacy')).status,'requested')
    await api('a','privacy',{action:'withdraw',consent:false})
    for(const category of ['Dispute','No-show']){
      const body={category,kind:'support',booking:done.id,message:'fixture'}
      await api('b','help/cases',body,403)
      await api('a','help/cases',body,201)
    }
  })
  await t.test('completed driver safety report is private and can be acknowledged',async()=>{
    const body={kind:'safety',category:'Incident',message:'fixture only',booking:done.id}
    const incident=await api('pilot','help/cases',body,201)
    await api('owner','help/cases',body,422)
    await staff('cases/'+incident._id,{priority:'urgent',status:'acknowledged',message:'Review started',version:0})
    assert.equal((await api('pilot','help/cases')).rows[0].status,'acknowledged')
  })
  await t.test('private evidence: disabled, invalid, quarantine, owner delivery, denial',async()=>{
    const c=await M.HelpCase.findOne({owner:accounts.a._id})
    const path='evidence/case/'+c.id
    const send=async bytes=>{
      const form=new FormData()
      form.set('file',new Blob([bytes],{type:'image/png'}),'fixture.png')
      form.set('docType','fixture-doc')
      return fetch('http://127.0.0.1:'+server.address().port+'/api/v2/'+path,{method:'POST',headers:{origin:process.env.CLIENT_URL,cookie:accounts.a.cookie},body:form})
    }
    const bytes=PNG.sync.write(new PNG({width:1,height:1}))
    assert.equal((await send(bytes)).status,503)
    const blobs=new Map()
    app.locals.evidenceStore={put:(k,b)=>blobs.set(k,b),get:k=>blobs.get(k),remove:k=>blobs.delete(k)}
    app.locals.retentionSec=60;app.locals.scanEvidence=async()=>'unknown'
    assert.equal((await send(Buffer.from('not png'))).status,422)
    const bad=await (await send(bytes)).json()
    assert.equal(bad.status,'quarantine')
    await api('a',path+'/'+bad.id,null,404)
    app.locals.scanEvidence=async()=>{throw Error()}
    assert.equal((await send(bytes)).status,503)
    app.locals.scanEvidence=async()=>'clean'
    const good=await (await send(bytes)).json()
    await api('b',path+'/'+good.id,null,403)
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/v2/'+path+'/'+good.id,{headers:{cookie:accounts.a.cookie}})
    assert.equal(response.headers.get('content-type'),'image/png')
    const decision=await fetch('http://127.0.0.1:'+server.address().port+'/api/v2/'+path+'/'+good.id,{
      method:'PATCH',headers:{origin:process.env.CLIENT_URL,cookie:accounts.admin.cookie,'content-type':'application/json'},
      body:JSON.stringify({decision:'approved',reason})})
    assert.equal(decision.status,200)
    assert.equal((await M.Evidence.findById(good.id)).decision,'approved')
  })
  await t.test('review decisions, stale review rejection and hidden chatbot ancestors',async()=>{
    const r=await M.OperationsReview.create({applicant:accounts.owner._id,kind:'commercial',status:'pending',details:{reference:'fixture'}})
    await staff('approvals/'+r.id+'/decision',{action:'rejected',reason})
    await staff('approvals/'+r.id+'/decision',{action:'approved',reason},409)
    const valid=await M.OperationsReview.create({applicant:accounts.owner._id,kind:'commercial',status:'pending',details:{reference:'fixture',expiresAt:iso(86400000)}})
    await staff('approvals/'+valid.id+'/decision',{action:'approved',reason},409)
    const file=await M.Evidence.create({review:valid._id,owner:accounts.owner._id,status:'quarantine',decision:'approved',expiresAt:iso(172800000),docType:'fixture-doc'})
    await staff('approvals/'+valid.id+'/decision',{action:'approved',reason},409)
    file.status='clean';await file.save()
    await staff('approvals/'+valid.id+'/decision',{action:'approved',reason})
    assert.equal((await M.OperationsReview.findById(valid.id)).status,'approved')
    const node={roles:['customer'],archived:false,enabled:true,question:'Question',answer:'Text',parent:''}
    const menu={greeting:'Test',fallback:'Unavailable',escalate:true,nodes:[{...node,id:'root'},{...node,id:'off',enabled:false},{...node,id:'child',parent:'off'},{...node,id:'old',archived:true},{...node,id:'other',parent:'old'}]}
    await staff('menu',{menu,revision:0,publish:true})
    assert.deepEqual((await api('a','help/menu')).nodes.map(n=>n.id),['root'])
    await staff('menu',{menu:{...menu,greeting:'<script>'},revision:1,publish:true},400)
  })
  await t.test('availability exceptions lock inventory and reject overlapping intervals',async()=>{
    const path='exceptions/'+car,body={action:'block',reason,start:iso(259200000),end:iso(259300000)}
    await staff(path,body)
    await staff(path,body,409)
    const block=await M.Commitment.findOne({kind:'admin_block',state:'active'})
    await staff('exceptions/'+block.id,{action:'release',reason})
    assert.equal((await M.Commitment.findById(block.id)).state,'released')
    assert.ok((await api('owner','operations/history?type=bookings')).rows.length)
  })
  await t.test('two-person policy review, racing publish, quote price and revocation',async()=>{
    const p=structuredClone(policy)
    p.rates[car].fixed['one_way:A>B']=12345
    await staff('settings',{revision:0,stage:'draft',reason,policy:{...p,commissionBps:10001}},422)
    await staff('settings',{revision:0,stage:'draft',reason,policy:p})
    await staff('settings',{revision:1,stage:'approved',reason},403)
    await api('reviewer','control/settings',{revision:1,stage:'approved',reason})
    const publish=()=>staff('settings',{revision:2,stage:'published',reason})
    const results=await Promise.allSettled([publish(),publish()])
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
    assert.equal(await M.PolicyRevision.countDocuments({stage:'published'}),1)
    const q=await quote('a',car,{pickupAt:iso(172800000)})
    const row=await M.Quote.findById(q.id)
    assert.equal(row.totalPaise,12445)
    assert.equal(row.policyVersion,'db-3')
    await assert.rejects(require('../v2/transactions').transaction(s=>require('../v2/policies').fence(s,policy.version)),/STALE_POLICY/)
    const saved=await staff('settings?restore=3')
    assert.equal(saved.policy.version,'db-3')
    const changed={...saved.policy,features:{reservations:false}}
    await staff('settings',{revision:3,stage:'draft',policy:changed,reason})
    await api('reviewer','control/settings',{revision:4,stage:'approved',reason})
    await staff('settings',{revision:5,stage:'published',reason})
    await api('a','quotes',{...trip,vehicleId:car},409)
    await staff('settings',{revision:6,stage:'draft',policy:saved.policy,reason})
    await api('reviewer','control/settings',{revision:7,stage:'approved',reason})
    await staff('settings',{revision:8,stage:'published',reason})
    assert.equal((await M.Quote.findById(q.id)).policyVersion,'db-3')
    await staff('staff/'+accounts.reviewer.id,{scopes:[],reason})
    await api('reviewer','control/me',null,401)
  })
  await t.test('verified contact is bound to the target and revokes sessions',async()=>{
    const password=secret()
    await User.updateOne({_id:accounts.b._id},{$set:{password:await require('bcryptjs').hash(password,10)}})
    const body={channel:'email',value:'updated@example.invalid',password}
    await api('b','contact-change',body,503)
    let proof
    app.locals.providers={email:{sendVerification:async(to,token)=>{proof=token}}}
    await api('b','contact-change',body)
    await api('b','contact-change',{...body,value:'other@example.invalid',code:proof},403)
    await api('b','contact-change',{...body,code:proof})
    await api('b','me',null,401)
  })
  await t.test('concurrent cancellations release a single reservation once',async()=>{
    const b=await book('a',await hold('a',await quote('a',car,{pickupAt:iso(86400000)})))
    const cancel=()=>cmd('a',b,'cancel',{reason,feePaise:0})
    const results=await Promise.allSettled([cancel(),cancel()])
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
    assert.equal(await M.Commitment.countDocuments({booking:b.id,state:'active'}),0)
    assert.equal(await M.Posting.countDocuments({booking:b.id,kind:'adjustment'}),1)
  })
}
