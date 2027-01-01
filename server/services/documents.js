// Private partner/driver documents on Amazon S3, virus-checked by Amazon
// GuardDuty Malware Protection for S3. Setup: docs/GO_LIVE_SERVICES.md.
//
// scan(): a copy goes to incoming/, GuardDuty checks it and writes the result
// as an object tag, and the copy is deleted. Only NO_THREATS_FOUND is clean.
// No answer, or an AWS error, throws: the upload is refused, nothing is kept.
// store: checked files live under documents/ and have no public address; they
// are only ever sent out by the signed-in, logged route in v2/evidence.js.
const {randomUUID}=require('node:crypto')
const providers=require('./providers')
const TAG='GuardDutyMalwareScanStatus'
const wait=ms=>new Promise(done=>setTimeout(done,ms))

function client(e){
  const {S3Client}=require('@aws-sdk/client-s3')
  return new S3Client({region:e.EVIDENCE_S3_REGION,maxAttempts:3,
    credentials:{accessKeyId:e.EVIDENCE_S3_ACCESS_KEY_ID,secretAccessKey:e.EVIDENCE_S3_SECRET_ACCESS_KEY},
    requestHandler:{connectionTimeout:5000,requestTimeout:20000}})
}

function scanner(s3,Bucket,{pollMs=2000,limitMs=75000}={}){
  const {PutObjectCommand,GetObjectTaggingCommand,DeleteObjectCommand}=require('@aws-sdk/client-s3')
  return {async scan(bytes){
    const Key='incoming/'+randomUUID()
    try{
      await s3.send(new PutObjectCommand({Bucket,Key,Body:bytes,ContentType:'application/octet-stream',ServerSideEncryption:'AES256'}))
      for(const end=Date.now()+limitMs;Date.now()<end;){
        await wait(pollMs)
        const {TagSet=[]}=await s3.send(new GetObjectTaggingCommand({Bucket,Key}))
        const result=TagSet.find(t=>t.Key===TAG)?.Value
        if(result==='NO_THREATS_FOUND')return 'clean'
        // UNSUPPORTED means it could not be read, e.g. a password-protected file.
        if(result==='THREATS_FOUND'||result==='UNSUPPORTED')return 'refused'
        if(result)throw Error('scan '+result)
      }
      throw Error('scan timed out')
    }finally{
      // The bucket's one-day rule on incoming/ removes a copy this misses.
      await s3.send(new DeleteObjectCommand({Bucket,Key})).catch(()=>{})
    }
  }}
}

function store(s3,Bucket){
  const {PutObjectCommand,GetObjectCommand,DeleteObjectCommand}=require('@aws-sdk/client-s3')
  const Key=key=>'documents/'+key
  return {
    put:(key,bytes)=>s3.send(new PutObjectCommand({Bucket,Key:Key(key),Body:bytes,ContentType:'application/octet-stream',ServerSideEncryption:'AES256'})),
    async get(key){
      try{return Buffer.from(await (await s3.send(new GetObjectCommand({Bucket,Key:Key(key)}))).Body.transformToByteArray())}
      catch(error){if(error.name==='NoSuchKey')return null;throw error}
    },
    remove:key=>s3.send(new DeleteObjectCommand({Bucket,Key:Key(key)}))
  }
}

// Empty until every setting is present, so uploads stay off by default.
function adapters(e=process.env,s3){
  if(!providers.enabled('documents',e))return {}
  s3??=client(e)
  return {scanner:scanner(s3,e.EVIDENCE_S3_BUCKET),evidenceStore:store(s3,e.EVIDENCE_S3_BUCKET),
    retentionSec:Number(e.EVIDENCE_RETENTION_DAYS)*86400}
}
module.exports={adapters,scanner,store}
