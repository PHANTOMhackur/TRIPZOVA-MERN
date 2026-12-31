// Offline operator only. No dotenv, implicit production URI or default credentials.
const db=require('mongoose')
const fs=require('node:fs')
const {randomUUID}=require('node:crypto')
const {changeStaff}=require('./v2/staff')
const {secret}=require('./v2/core')
async function run(){
  const [subject,roles,file,input]=process.argv.slice(2)
  const uri=process.env.STAFF_OFFLINE_URI
  if(!subject||!roles||!file||!uri||process.env.NODE_ENV==='production')throw Error()
  const path=require('node:path')
  const insideProject=p=>!path.relative(path.resolve(__dirname,'..'),path.resolve(p)).startsWith('..')&&!path.isAbsolute(path.relative(path.resolve(__dirname,'..'),path.resolve(p)))
  if(insideProject(file)||input&&insideProject(input))throw Error()
  const newAccount=subject==='new'?JSON.parse(fs.readFileSync(input,'utf8')):undefined
  const target=newAccount?String(new db.Types.ObjectId()):subject
  const code=secret()
  const fd=fs.openSync(file,'wx',0o600)
  try{
    fs.writeFileSync(fd,code);fs.fsyncSync(fd)
    await db.connect(uri,{autoIndex:false,autoCreate:false,serverSelectionTimeoutMS:5000})
    await changeStaff({actor:target,target,permissions:roles.split(','),reason:'offline operator',requestId:randomUUID(),bootstrap:true,code,newAccount})
    console.info('Access provisioned. Transfer the private enrollment file independently.')
  }finally{fs.closeSync(fd);await db.disconnect()}
}
if(require.main===module)run().catch(()=>{console.error('Provisioning failed. Check existing active administrator, roles, replica set and unused private output path.');process.exitCode=1})
