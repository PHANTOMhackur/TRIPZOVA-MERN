const {test,before,after}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {spawn}=require('node:child_process')
const {MongoClient,ObjectId,Long,Double,Int32,Decimal128,Binary,BSONRegExp,Timestamp}=require('mongodb')
const {MongoMemoryReplSet}=require('mongodb-memory-server-core')
const {backup,verify,reason}=require('../scripts/backup-database')
const SCRIPT=path.join(__dirname,'..','scripts','backup-database.js')
let replica,client,dir,writes
before(async()=>{
  replica=await MongoMemoryReplSet.create({replSet:{count:1,ip:'127.0.0.1'}})
  client=await new MongoClient(replica.getUri()).connect()
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'tz-backup-'))
  const db=client.db('shop')
  await db.collection('users').insertMany([
    {_id:new ObjectId(),email:'a@example.test',long:Long.fromString('9007199254740993'),whole:new Double(5),int:new Int32(5),
      money:Decimal128.fromString('10.50'),at:new Date(0),bin:new Binary(Buffer.from([1,2])),re:new BSONRegExp('a','i'),
      ts:new Timestamp({t:1,i:2}),none:null,nested:[{x:'ગુજરાતી'}]},
    {_id:'text-id',email:'b@example.test'}])
  await db.collection('users').createIndex({email:1},{unique:true,sparse:true})
  await db.collection('many').insertMany(Array.from({length:1700},(_,i)=>({i,pad:'x'.repeat(900)})))
  await db.createCollection('empty')
  await client.db('test').collection('cars').insertOne({name:'Ertiga'})
  await client.db('sample_mflix').collection('movies').insertOne({a:1})
})
after(async()=>{await client?.close();await replica?.stop({doCleanup:true,force:true});fs.rmSync(dir,{recursive:true,force:true})})
const fingerprint=async()=>Promise.all(['shop','test','sample_mflix'].map(n=>client.db(n).command({dbHash:1}).then(r=>r.md5)))

test('copy restores exactly and the source is untouched',{timeout:60000},async()=>{
  const was=await fingerprint(),lines=[]
  const {file,totals}=await backup(replica.getUri(),dir,l=>lines.push(l))
  assert.deepEqual(Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,v.docs])),
    {'shop.users':2,'shop.many':1700,'shop.empty':0,'test.cars':1})
  const {indexProblems}=await verify(file,totals)
  assert.deepEqual(indexProblems,[])
  assert.deepEqual(await fingerprint(),was)
  assert.match(lines.join(),/skipped sample_mflix/)
  // A cut-off or altered file must never pass.
  const bytes=fs.readFileSync(file),cut=path.join(dir,'cut.gz')
  fs.writeFileSync(cut,bytes.subarray(0,bytes.length-200))
  await assert.rejects(verify(cut,totals))
  const other=structuredClone(totals);other['shop.users'].sha256='0'
  await assert.rejects(verify(file,other),/does not match/)
})
test('refuses to save inside the public project',async()=>{
  await assert.rejects(backup(replica.getUri(),path.join(__dirname,'..','backups'),()=>{}),/outside the project/)
  assert.equal(fs.existsSync(path.join(__dirname,'..','backups')),false)
})
test('command works and never shows the address',{timeout:60000},async()=>{
  const run=(uri,out)=>new Promise(resolve=>{
    const child=spawn(process.execPath,[SCRIPT,'--out='+out],{env:{...process.env,NODE_TEST_CONTEXT:''}});let text=''
    child.stdout.on('data',d=>text+=d);child.stderr.on('data',d=>text+=d)
    child.on('close',code=>resolve({code,text}));child.stdin.end(uri)})
  const bad=path.join(dir,'bad')
  const [good,wrong,down]=await Promise.all([run(replica.getUri(),path.join(dir,'good')),run('hello-secret',bad),
    run('mongodb://user:top-secret@127.0.0.1:1/x?serverSelectionTimeoutMS=500',bad)])
  assert.equal(good.code,0,good.text);assert.match(good.text,/RESTORE TEST PASSED/);assert.ok(!good.text.includes('mongodb://'))
  assert.equal(wrong.code,1);assert.ok(!wrong.text.includes('hello-secret'))
  assert.equal(down.code,1);assert.ok(!down.text.includes('secret'));assert.match(down.text,/STOPPED/)
  assert.deepEqual(fs.existsSync(bad)?fs.readdirSync(bad):[],[])
  assert.ok(!reason(Object.assign(Error('mongodb://u:p@h'),{name:'X'})).includes('u:p'))
})
