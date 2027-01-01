// Document and car photo upload, using the real AWS client against a pretend
// S3 on this computer. Nothing here contacts Amazon or Cloudinary.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const {once}=require('node:events')
const {Writable}=require('node:stream')
const sharp=require('sharp')
const mongoose=require('mongoose')
const {MongoMemoryReplSet}=require('mongodb-memory-server-core')
const {S3Client}=require('@aws-sdk/client-s3')
const providers=require('../services/providers')
const documents=require('../services/documents')
const vehiclePhotos=require('../services/vehiclePhotos')
const images=require('../services/images')
const isolation=require('../config/isolation')

const live={NODE_ENV:'production',TRIPZOVA_DEPLOYMENT:'production',TRIPZOVA_DEPLOYMENT_IDENTITY:'fixture'}
const s3Env={...live,TRIPZOVA_ALLOW_DOCUMENT_UPLOAD:'yes',EVIDENCE_S3_BUCKET:'fixture',EVIDENCE_S3_REGION:'ap-south-1',
  EVIDENCE_S3_ACCESS_KEY_ID:'fixture',EVIDENCE_S3_SECRET_ACCESS_KEY:'fixture',EVIDENCE_RETENTION_DAYS:'730'}
const photoEnv={...live,TRIPZOVA_ALLOW_PHOTO_UPLOAD:'yes',CLOUDINARY_CLOUD_NAME:'fixture',CLOUDINARY_API_KEY:'1',CLOUDINARY_API_SECRET:'x'}
const jpeg=(width=60,height=40)=>sharp({create:{width,height,channels:3,background:'#16a394'}})
  .withExif({IFD3:{GPSLatitude:'21/1 10/1 0/1'},IFD0:{Artist:'secret-person'}}).jpeg().toBuffer()
const pdf=(extra='')=>Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog'+extra+'>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')

// Stores objects in memory; `verdict` is the tag GuardDuty would write.
async function pretendS3(t){
  const state={objects:new Map(),verdict:'NO_THREATS_FOUND',tagReads:0,slow:0,signed:true}
  const server=http.createServer(async(req,res)=>{
    const chunks=[];for await(const c of req)chunks.push(c)
    const url=new URL(req.url,'http://x'),key=decodeURIComponent(url.pathname).replace('/fixture/','')
    if(!/^AWS4-HMAC-SHA256 Credential=fixture\/.*\/ap-south-1\/s3\//.test(req.headers.authorization||''))state.signed=false
    const missing=()=>{res.writeHead(404,{'content-type':'application/xml'});res.end('<Error><Code>NoSuchKey</Code><Message>none</Message></Error>')}
    if(req.method==='PUT'){state.objects.set(key,{bytes:Buffer.concat(chunks),headers:req.headers});return res.end()}
    if(req.method==='DELETE'){state.objects.delete(key);res.writeHead(204);return res.end()}
    if(!state.objects.has(key))return missing()
    if(url.searchParams.has('tagging')){
      state.tagReads++
      const tag=state.verdict&&state.tagReads>state.slow?'<Tag><Key>GuardDutyMalwareScanStatus</Key><Value>'+state.verdict+'</Value></Tag>':''
      res.setHeader('content-type','application/xml')
      return res.end('<Tagging><TagSet>'+tag+'</TagSet></Tagging>')
    }
    res.end(state.objects.get(key).bytes)
  }).listen(0,'127.0.0.1')
  await once(server,'listening')
  const s3=new S3Client({region:'ap-south-1',endpoint:'http://127.0.0.1:'+server.address().port,forcePathStyle:true,
    maxAttempts:1,credentials:{accessKeyId:'fixture',secretAccessKey:'fixture'}})
  t.after(()=>{s3.destroy();server.closeAllConnections();server.close()})
  return {state,s3}
}

test('uploads stay off unless the live server has every setting',()=>{
  assert.equal(providers.enabled('documents',s3Env),true)
  for(const key of Object.keys(s3Env)){
    assert.equal(providers.enabled('documents',{...s3Env,[key]:''}),false,key)
    assert.deepEqual(documents.adapters({...s3Env,[key]:''}),{},key)
  }
  for(const days of ['0','-1','abc','99999','1.5'])assert.equal(providers.enabled('documents',{...s3Env,EVIDENCE_RETENTION_DAYS:days}),false,days)
  assert.equal(providers.enabled('photos',photoEnv),true)
  for(const key of Object.keys(photoEnv))assert.deepEqual(vehiclePhotos.adapters({...photoEnv,[key]:''}),{},key)
  const local={NODE_ENV:'development',TRIPZOVA_DEPLOYMENT:'development',CLIENT_URL:'http://localhost:5173',
    MONGO_URI:'mongodb://127.0.0.1:27017/tripzova_development?replicaSet=tz_development'}
  assert.doesNotThrow(()=>isolation.verify(local))
  assert.throws(()=>isolation.verify({...local,EVIDENCE_S3_BUCKET:'real'}))
})

test('pictures are rebuilt without hidden data',async()=>{
  const source=await jpeg(4000,3000)
  assert.ok((await sharp(source).metadata()).exif)
  const out=await images.clean(Buffer.concat([source,Buffer.from('<script>hidden</script>')]),'image/jpeg')
  const meta=await sharp(out.bytes).metadata()
  assert.equal(out.media,'image/jpeg');assert.equal(meta.width,2600);assert.equal(meta.exif,undefined)
  assert.ok(!out.bytes.includes('secret-person')&&!out.bytes.includes('<script>'))
  await assert.rejects(images.clean(source,'image/png'))
  await assert.rejects(images.clean(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),'image/svg+xml'))
})

test('GuardDuty answers decide, and a missing answer never counts as clean',async t=>{
  const {state,s3}=await pretendS3(t),scan=documents.scanner(s3,'fixture',{pollMs:5,limitMs:400}).scan
  state.slow=2
  assert.equal(await scan(pdf()),'clean');assert.ok(state.tagReads>=3);assert.ok(state.signed)
  for(const verdict of ['THREATS_FOUND','UNSUPPORTED']){state.verdict=verdict;assert.notEqual(await scan(pdf()),'clean')}
  for(const verdict of ['ACCESS_DENIED','FAILED','']){state.verdict=verdict;await assert.rejects(scan(pdf()),verdict)}
  assert.equal(state.objects.size,0,'scan copies are deleted every time')
})

test('car photos go to Cloudinary under a fixed name and can be removed',async()=>{
  const calls=[]
  const uploader={upload_stream:(options,done)=>new Writable({write(chunk,_,next){calls.push({options,size:chunk.length});next()},
    final(next){done(null,{secure_url:'https://res.cloudinary.com/fixture/image/upload/v1/'+options.public_id+'.jpg'});next()}}),
    destroy:async name=>{calls.push({destroyed:name})}}
  const {photoStageProvider:p}=vehiclePhotos.adapters(photoEnv,uploader)
  const {bytes}=await p.prepare({buffer:await jpeg(),mimetype:'image/jpeg'})
  const request={owner:'o',vehicle:'v',requestKey:'key-00001'}
  const first=await p.stage({...request,bytes});await p.stage({...request,bytes});await p.remove(request)
  assert.match(first.url,require('../v2/photos').PHOTO_URL);assert.ok(first.expiresAt>new Date())
  assert.equal(calls[0].options.public_id,calls[1].options.public_id);assert.equal(calls[2].destroyed,calls[0].options.public_id)
})

test('partner uploads through the API',{timeout:90000},async t=>{
  const M=require('../v2/models'),{digest,secret}=require('../v2/core'),User=require('../models/User'),Vehicle=require('../models/Vehicle')
  const replica=await MongoMemoryReplSet.create({replSet:{count:1,ip:'127.0.0.1'}})
  let server
  t.after(async()=>{server?.close();await mongoose.disconnect();await replica.stop()})
  for(const k of Object.keys(process.env))if(/^(GOOGLE_|MSG91_|SMTP_|CLOUDINARY_|EVIDENCE_|TRIPZOVA_|MONGO_URI)/.test(k))delete process.env[k]
  const uri=replica.getUri('tripzova_fixture'),origin='http://localhost:5173',iso=ms=>new Date(Date.now()+ms)
  Object.assign(process.env,{NODE_ENV:'test',CLIENT_URL:origin,MONGO_URI:uri,JWT_SECRET:secret()})
  const {state,s3}=await pretendS3(t),removed=[]
  const app=require('../app')({scanner:documents.scanner(s3,'fixture',{pollMs:5,limitMs:400}),evidenceStore:documents.store(s3,'fixture'),
    retentionSec:3600,photoStageProvider:{needsFile:true,prepare:f=>images.clean(f.buffer,f.mimetype,{to:'image/jpeg'}),
      stage:async({requestKey,bytes})=>({url:'https://res.cloudinary.com/fixture/image/upload/'+requestKey+'-'+(bytes.length>0)+'.jpg',expiresAt:iso(60000)}),
      remove:async r=>{removed.push(r.requestKey)}}})
  await mongoose.connect(uri)
  await Promise.all(Object.values(mongoose.models).map(m=>m.init()))
  server=app.listen(0,'127.0.0.1');await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port+'/api/v2/'
  async function account(name){
    const user=await User.create({email:name+'@example.invalid',password:'unused',firstName:'T',lastName:name,role:'partner',partnerStatus:'approved'}),access=secret()
    await M.Session.create({access:digest(access),refresh:secret(),user:user._id,authVersion:user.authVersion,accessUntil:iso(600000),expiresAt:iso(600000)})
    return {user,headers:{origin,cookie:'tz_access='+access}}
  }
  const one=await account('one'),two=await account('two')
  const review=await M.OperationsReview.create({applicant:one.user._id,kind:'commercial',status:'pending',details:{},documentsUntil:iso(600000)})
  const send=async(who,path,bytes,type,fields={},headers={})=>{
    const form=new FormData();if(bytes)form.set('file',new Blob([bytes],{type}),'x');for(const k in fields)form.set(k,fields[k])
    const r=await fetch(base+path,{method:'POST',headers:{...who.headers,...headers},body:form})
    return {status:r.status,data:await r.json()}
  }
  const path='evidence/review/'+review.id,doc=(bytes,type)=>send(one,path,bytes,type,{docType:'rc'})

  await t.test('phone photos and PDFs are kept privately and come back with the right type',async()=>{
    for(const [bytes,type,ext] of [[await jpeg(),'image/jpeg','jpg'],[pdf(),'application/pdf','pdf']]){
      const up=await doc(bytes,type);assert.equal(up.status,200,JSON.stringify(up.data));assert.equal(up.data.status,'clean')
      const down=await fetch(base+path+'/'+up.data.id,{headers:one.headers})
      assert.equal(down.status,200);assert.equal(down.headers.get('content-type'),type)
      assert.equal(down.headers.get('content-disposition'),'attachment; filename="document.'+ext+'"')
      assert.match(down.headers.get('cache-control'),/no-store/);assert.equal(down.headers.get('x-content-type-options'),'nosniff')
      if(ext==='pdf')assert.deepEqual(Buffer.from(await down.arrayBuffer()),pdf())
      assert.equal((await fetch(base+path+'/'+up.data.id,{headers:two.headers})).status,403)
    }
    assert.deepEqual([...state.objects.keys()].map(k=>k.split('/')[0]),['documents','documents'])
    assert.ok([...state.objects.values()].every(o=>o.headers['x-amz-server-side-encryption']==='AES256'&&!o.headers['x-amz-acl']))
  })
  await t.test('refused files keep nothing',async()=>{
    const before=state.objects.size
    assert.equal((await doc(pdf('/Encrypt 2 0 R'),'application/pdf')).data.code,'PDF_NOT_ALLOWED')
    assert.equal((await doc(pdf('/JavaScript 2 0 R'),'application/pdf')).data.code,'PDF_NOT_ALLOWED')
    assert.equal((await doc(Buffer.from('<html>'),'application/pdf')).data.code,'INVALID_FILE')
    assert.equal((await doc(Buffer.from('<html>'),'text/html')).data.code,'INVALID_FILE')
    assert.equal((await doc(Buffer.alloc(images.MAX_BYTES+1),'application/pdf')).data.code,'FILE_TOO_LARGE')
    state.verdict='THREATS_FOUND'
    assert.equal((await doc(pdf(),'application/pdf')).data.status,'quarantine')
    state.verdict=''
    const rows=await M.Evidence.countDocuments()
    assert.equal((await doc(pdf(),'application/pdf')).data.code,'SCANNER_UNAVAILABLE')
    assert.equal(await M.Evidence.countDocuments(),rows);assert.equal(state.objects.size,before)
    state.verdict='NO_THREATS_FOUND'
  })
  await t.test('expired documents are removed, once, and a storage fault is tried again',async()=>{
    const {purge}=require('../v2/jobs'),store=documents.store(s3,'fixture')
    assert.equal(await purge(store),0);assert.equal(state.objects.size,2)
    const later=iso(7200000)
    assert.equal(await purge({remove:async()=>{throw Error('down')}},later),0)
    assert.equal(await purge(store,later),3);assert.equal(state.objects.size,0)
    assert.equal(await purge(store,later),0);assert.equal(await purge(undefined,later),0)
    assert.equal(await M.AuditLog.countDocuments({action:'evidence.expired'}),3)
  })
  await t.test('a car photo needs a real picture from the car owner',async()=>{
    const branch=await M.Branch.create({profile:new mongoose.Types.ObjectId(),branchCode:'x',timezone:'Asia/Kolkata',status:'active'})
    await M.Membership.create({branch:branch._id,user:one.user._id,roles:['owner'],status:'active'})
    const car=await Vehicle.create({branch:branch._id,partner:one.user._id,vehicleName:'Fixture',vehicleNumber:'FIX-1',canonicalRegistration:'FIX-1',
      vehicleType:'sedan',fuelType:'petrol',seatCapacity:4,luggageCapacity:2,categoryKey:'sedan',documentsUntil:iso(600000),vehicleStatus:'active',adminApproval:'approved'})
    const stage='partner/fleet/'+car.id+'/photos/stage',key=k=>({'Idempotency-Key':k}),photo=await jpeg()
    assert.equal((await send(two,stage,photo,'image/jpeg',{},key('photo-key-1'))).status,404)
    assert.equal((await send(one,stage,Buffer.from('no'),'image/jpeg',{},key('photo-key-1'))).data.code,'INVALID_FILE')
    assert.equal((await send(one,stage,null,'',{},key('photo-key-1'))).status,422)
    assert.equal(await M.PhotoStage.countDocuments(),0)
    const sent=await send(one,stage,photo,'image/jpeg',{},key('photo-key-1'))
    assert.equal(sent.status,201,JSON.stringify(sent.data));assert.equal(sent.data.status,'pending')
    assert.equal((await send(one,stage,photo,'image/jpeg',{},key('photo-key-1'))).data._id,sent.data._id)
    assert.equal((await Vehicle.findById(car.id)).vehiclePhotos.length,0)
    const r=await fetch(base+'partner/fleet/'+car.id+'/photos/'+sent.data._id+'/withdraw',{method:'POST',headers:{...one.headers,'content-type':'application/json'},body:'{}'})
    assert.equal(r.status,200);assert.deepEqual(removed,['photo-key-1'])
  })
})
