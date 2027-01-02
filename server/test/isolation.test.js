const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {live,verify,knownLiveTarget,identitySummary}=require('../config/isolation')
const {spawnSync}=require('node:child_process')
const clientDir=path.resolve(__dirname,'../../client')
const staging={NODE_ENV:'staging',TRIPZOVA_DEPLOYMENT:'staging',MONGO_URI:'mongodb://127.0.0.1:27017/tripzova_staging?replicaSet=tz_staging',CLIENT_URL:'http://localhost:5173'}
const liveEnv={NODE_ENV:'production',TRIPZOVA_DEPLOYMENT:'production',TRIPZOVA_DEPLOYMENT_IDENTITY:'fixture-deployment'}

test('deny preview and non-disposable targets before connection',()=>{
 verify(staging)
 verify({...staging,NODE_ENV:'development',TRIPZOVA_DEPLOYMENT:'development',MONGO_URI:'mongodb://127.0.0.1:27017/tripzova_development?replicaSet=tz_development'})
 for(const patch of [{SMTP_HOST:'example.invalid'},{MONGO_URI:'mongodb://example.invalid/app'},{CLIENT_URL:'https://example.invalid'},{NODE_ENV:'production',TRIPZOVA_DEPLOYMENT:'production',VERCEL_ENV:'preview'}])assert.throws(()=>verify({...staging,...patch}))
})

test('A3: live requires a deployment identity in addition to flags',()=>{
 assert.equal(live(liveEnv),true)
 verify(liveEnv)
 // Same flags without (or with a blank) identity are not live and refuse.
 for(const patch of [{TRIPZOVA_DEPLOYMENT_IDENTITY:undefined},{TRIPZOVA_DEPLOYMENT_IDENTITY:''},{TRIPZOVA_DEPLOYMENT_IDENTITY:'   '}]) {
   const e={...liveEnv,...patch}
   assert.equal(live(e),false)
   assert.throws(()=>verify(e))
 }
 // Preview / PR hosts are never live, identity or not.
 assert.equal(live({...liveEnv,VERCEL_ENV:'preview'}),false)
 assert.equal(live({...liveEnv,RENDER_PULL_REQUEST:'true'}),false)
 assert.equal(live({...liveEnv,VERCEL_ENV:'production'}),true)
})

test('A3: known live targets are refused in non-live environments',()=>{
 const cases=[
  {CLIENT_URL:'https://tripzova.in'},
  {CLIENT_URL:'https://www.tripzova.in,http://localhost:5173'},
  {TRIPZOVA_API_URL:'https://api.tripzova.in/api'},
  {MONGO_URI:'mongodb+srv://fixture.invalid/tripzova'},
  {MONGO_URI:'mongodb://127.0.0.1:27017/tripzova_prod?replicaSet=tz_staging'},
  {MONGO_URI:'mongodb://127.0.0.1:27017/tripzova?replicaSet=tz_staging'},
  {NODE_ENV:'production',TRIPZOVA_DEPLOYMENT:'production',MONGO_URI:'mongodb+srv://fixture.invalid/tripzova_production'},
 ]
 for(const patch of cases){
   const e={...staging,...patch}
   assert.equal(knownLiveTarget(e),true,JSON.stringify(patch))
   assert.throws(()=>verify(e),/Known live target refused/)
 }
 assert.equal(knownLiveTarget(staging),false)
 // A genuinely live deployment may point at live targets.
 verify({...liveEnv,MONGO_URI:'mongodb+srv://fixture.invalid/tripzova',CLIENT_URL:'https://tripzova.in'})
})

test('A3: boot identity summary carries labels only, no secrets or URIs',()=>{
 const summary=identitySummary({...liveEnv,MONGO_URI:'mongodb+srv://user:pass@fixture.invalid/tripzova'})
 assert.deepEqual(summary,{live:true,mode:'production',deployment:'production',identityPresent:true,vercelEnv:'unset'})
 const text=JSON.stringify(summary)
 assert.doesNotMatch(text,/fixture-deployment|mongodb|pass/)
})

function viteLoad(env){
 const clean={...process.env}
 delete clean.VERCEL_ENV;delete clean.TRIPZOVA_DEPLOY_TARGET
 return spawnSync(process.execPath,['vite.config.js','build'],{cwd:clientDir,env:{...clean,...env},encoding:'utf8'})
}
test('preview vite build is denied before output',()=>{
 const r=viteLoad({VERCEL_ENV:'preview'})
 assert.notEqual(r.status,0);assert.match(r.stderr,/Preview blocked/)
 // An explicit local target does not override the preview block.
 const r2=viteLoad({VERCEL_ENV:'preview',TRIPZOVA_DEPLOY_TARGET:'local'})
 assert.notEqual(r2.status,0);assert.match(r2.stderr,/Preview blocked/)
})
test('A1: vite build fails closed without an explicit deployment target',()=>{
 const noTarget=viteLoad({})
 assert.notEqual(noTarget.status,0);assert.match(noTarget.stderr,/Deployment target required/)
 const bogus=viteLoad({TRIPZOVA_DEPLOY_TARGET:'preview'})
 assert.notEqual(bogus.status,0);assert.match(bogus.stderr,/Deployment target required/)
 for(const env of [{TRIPZOVA_DEPLOY_TARGET:'local'},{TRIPZOVA_DEPLOY_TARGET:'staging'},{TRIPZOVA_DEPLOY_TARGET:'production'},{VERCEL_ENV:'production'}]){
   const r=viteLoad(env)
   assert.equal(r.status,0,JSON.stringify(env)+' '+r.stderr)
 }
 const mismatch=viteLoad({VERCEL_ENV:'production',TRIPZOVA_DEPLOY_TARGET:'local'})
 assert.notEqual(mismatch.status,0);assert.match(mismatch.stderr,/Deployment target mismatch/)
 // Fail-closed guard is present in the committed config.
 assert.match(fs.readFileSync(path.join(clientDir,'vite.config.js'),'utf8'),/TRIPZOVA_DEPLOY_TARGET/)
})

test('A1/D2: vercel configs split production rewrite and carry security headers',()=>{
 const def=JSON.parse(fs.readFileSync(path.join(clientDir,'vercel.json'),'utf8'))
 const prod=JSON.parse(fs.readFileSync(path.join(clientDir,'vercel.production.json'),'utf8'))
 // Default config must never reach the production API.
 assert.doesNotMatch(JSON.stringify(def),/api\.tripzova\.in|tripzova\.in/)
 // Tranche 15: the only /api rewrite in the default config is the
 // internal preview demo function (multi-segment paths 404'd on the old
 // [...path].js catch-all); it still never rewrites to the production API.
 assert.deepEqual(def.rewrites,[
  {source:'/api/v2/:path*',destination:'/api/v2?__tz_path=:path*'},
  {source:'/((?!api/).*)',destination:'/index.html'}])
 // Demo function entry exists; the broken catch-all file is gone.
 assert.equal(fs.existsSync(path.join(clientDir,'api','v2.js')),true)
 assert.equal(fs.existsSync(path.join(clientDir,'api','_demo-handler.js')),true)
 assert.equal(fs.existsSync(path.join(clientDir,'api','v2','[...path].js')),false)
 // Production config has exactly the production /api rewrite plus SPA.
 assert.deepEqual(prod.rewrites,[
  {source:'/api/:path*',destination:'https://api.tripzova.in/api/:path*'},
  {source:'/(.*)',destination:'/index.html'}])
 // Identical security headers in both.
 assert.deepEqual(prod.headers,def.headers)
 const headers=Object.fromEntries(def.headers[0].headers.map(h=>[h.key,h.value]))
 assert.match(headers['Content-Security-Policy'],/frame-ancestors 'none'/)
 // MSG91 sends no SMS code until its hCaptcha box loads and is ticked.
 for(const d of ['script-src','connect-src','style-src','frame-src'])
  assert.match(headers['Content-Security-Policy'],new RegExp(d+' [^;]*https://\\*\\.hcaptcha\\.com'))
 assert.equal(headers['X-Content-Type-Options'],'nosniff')
 // Origin only, never a path: Google checks it against the key's allowed sites.
 assert.equal(headers['Referrer-Policy'],'strict-origin')
 assert.match(headers['Permissions-Policy'],/camera=\(\)/)
 assert.match(headers['Strict-Transport-Security'],/max-age=\d+/)
 // Header CSP promotes the index.html meta policy directive-for-directive.
 const meta=fs.readFileSync(path.join(clientDir,'index.html'),'utf8')
   .match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1]
 for(const directive of meta.split(';').map(s=>s.trim()).filter(Boolean)){
   assert.ok(headers['Content-Security-Policy'].includes(directive),'missing CSP directive: '+directive)
 }
})

test('D2: legacy tree cannot reach dist',()=>{
 const vite=fs.readFileSync(path.join(clientDir,'vite.config.js'),'utf8')
 assert.match(vite,/copyPublicDir:false/)
 assert.match(vite,/public\/travel/)
 assert.doesNotMatch(vite,/public\/legacy/)
 const dist=path.join(clientDir,'dist')
 if(fs.existsSync(dist)){
   const walk=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>
     e.isDirectory()?[e.name,...walk(path.join(dir,e.name))]:[e.name])
   assert.equal(walk(dist).includes('legacy'),false,'dist must not contain legacy assets')
 }
})

test('B1: dead full-message contact read handler is deleted',()=>{
 const src=fs.readFileSync(path.resolve(__dirname,'../controllers/contactController.js'),'utf8')
 assert.doesNotMatch(src,/getContactMessages/)
 assert.deepEqual(Object.keys(require('../controllers/contactController')),['createContactMessage'])
})
