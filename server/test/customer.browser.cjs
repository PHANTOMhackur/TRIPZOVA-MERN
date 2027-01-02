const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const mongoose=require('mongoose');
const {MongoMemoryReplSet}=require('mongodb-memory-server-core');
const M=require('../v2/models');
const {digest,secret}=require('../v2/core');
const User=require('../models/User');
const Vehicle=require('../models/Vehicle');
const oid=()=>new mongoose.Types.ObjectId();
const car=oid(),other=oid(),branch=oid();
const iso=delta=>new Date(Date.now()+delta).toISOString();
const rates={depot:'Surat',fixed:{'one_way:Surat>Mumbai':10000},minimumKm:5,perKm:1000,allowance:100,
  tolls:0,parking:0,additional:0,waitMinute:100,rental:{base:20000,minutes:60,meters:1000,extraKm:100,extraMinute:100}};
const policy={version:'test1',matrixVersion:'fixture',validUntil:iso(864000000),confirmation:'instant',cashEnabled:true,
  quoteSec:120,holdSec:60,responseSec:30,contactSec:600,dutySec:43200,restSec:1800,turnaroundSec:60,
  commissionBps:1000,pinAttempts:3,cancellation:[{minSec:0,feePaise:500},{minSec:3600,feePaise:0}],
  rates:{[car]:rates,[other]:rates},routes:{'Surat>Mumbai':{seconds:2,meters:2000},'Mumbai>Surat':{seconds:10,meters:4000}}};
test('customer browser journey',async t=>{
  const replica=await MongoMemoryReplSet.create({replSet:{count:1,ip:'127.0.0.1'}});
  let server;
  t.after(async()=>{server?.close();await mongoose.disconnect();await replica.stop();});
  for(const k of Object.keys(process.env))if(/^(GOOGLE_|MSG91_|SMTP_|CLOUDINARY_)/.test(k))delete process.env[k];
  const uri=replica.getUri('tripzova_fixture');
  assert.match(uri,/^mongodb:\/\/127\.0\.0\.1:\d+\/tripzova_fixture\?replicaSet=\w+$/);
  Object.assign(process.env,{NODE_ENV:'test',CLIENT_URL:'http://localhost:5173',MONGO_URI:uri,JWT_SECRET:secret(),
    TRIPZOVA_INVENTORY:'v2',TRIPZOVA_POLICY_JSON:JSON.stringify(policy),
    TRIPZOVA_DOCUMENT_POLICY_JSON:JSON.stringify({required:{commercial:['fixture-doc'],vehicle:['fixture-doc'],driver:['fixture-doc']}})});
  const app=require('express')();
  await mongoose.connect(uri);

  server=app.listen(0,'127.0.0.1');await require('node:events').once(server,'listening');
  process.env.CLIENT_URL='http://127.0.0.1:'+server.address().port
  const backend=require('../app')()
  await Promise.all(Object.values(mongoose.models).map(m=>m.init()));
  const dist=require('path').resolve(__dirname,'../../client/dist')
  app.use((req,res,next)=>req.path.startsWith('/api/')?backend(req,res,next):next())
  app.use(require('express').static(dist))
  app.use((req,res)=>res.sendFile(dist+'/index.html'))
  const accounts={};
  for(const [alias,role] of Object.entries({owner:'partner',a:'customer',b:'customer',staff:'admin'})){
    const user=await User.create({email:alias+'@example.invalid',password:await require('bcryptjs').hash('TravelTest29!',10),firstName:'Test',lastName:alias,role,phoneVerified:true,
      phone:'91'+String(Object.keys(accounts).length+9000000000),partnerStatus:role==='partner'?'approved':'not_applicable'});
    accounts[alias]=user;
  }
  async function session(alias){
    const access=secret(),u=await User.findById(accounts[alias]._id);
    await M.Session.create({access:digest(access),refresh:secret(),user:u._id,authVersion:u.authVersion,accessUntil:iso(600000),expiresAt:iso(600000)});
    accounts[alias].cookie='tz_access='+access;
  }
  await session('b');
  await require('../models/PartnerProfile').create({user:accounts.owner._id,displayName:'Fixture Travel'})
  await M.Branch.create({_id:branch,profile:oid(),branchCode:'test',timezone:'Asia/Kolkata',status:'active'});
  await M.Membership.create({branch,user:accounts.owner._id,roles:['owner'],status:'active'});
  for(const v of [car,other]){
    await Vehicle.create({_id:v,branch,partner:accounts.owner._id,vehicleName:v===car?'Swift':'Swift Plus',vehicleNumber:String(v),canonicalRegistration:String(v),
      vehicleType:'sedan',fuelType:'petrol',seatCapacity:4,luggageCapacity:2,categoryKey:'sedan',documentsUntil:iso(864000000),
      vehicleStatus:'active',adminApproval:'approved'});
    for(const kind of ['commercial','vehicle']){
      const expiresAt=iso(1500000000)
      const review=await M.OperationsReview.create({applicant:accounts.owner._id,kind,vehicle:kind==='vehicle'?v:undefined,status:'approved',details:{fixture:true},documentsUntil:expiresAt})
      await M.Evidence.create({owner:accounts.owner._id,review:review._id,status:'clean',decision:'approved',expiresAt,docType:'fixture-doc'})
    }
    await M.ScheduleHead.create({resourceType:'vehicle',resourceId:v});
  }
  const {chromium}=require('node:module').createRequire(require.resolve('../../client/package.json'))('playwright-core')
  const browser=await chromium.launch({channel:'msedge'})
  t.after(()=>browser.close())
  const page=await (await browser.newContext({timezoneId:'Asia/Kolkata'})).newPage()
  page.setDefaultTimeout(5000)
  const origin=process.env.CLIENT_URL
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort())
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)console.log(r.status(),new URL(r.url()).pathname)})
  const button=name=>page.getByRole('button',{name}).first()
  const shot=async(name,width,height)=>{
    for(const w of [390,820,1440]){
      await page.setViewportSize({width:w,height:960})
      await page.evaluate(()=>document.fonts.ready)
      const stressed=await page.evaluate(()=>{
        const container=document.querySelector('dialog[open],main,#customer-content')
        if(!container)return false
        const sample=container.querySelector('.metrics h2,.ride-option b,.box h2,h1,h2')
        if(!sample)return true
        const node=document.createElement('span')
        node.textContent=' BookingRef'+('X'.repeat(120))+' INR 99,99,99,99,999.99 '+('Station Road, Surat, Gujarat, India '.repeat(4))
        sample.append(node)
        const fits=document.documentElement.scrollWidth<=innerWidth
        node.remove()
        return fits
      })
      assert.ok(stressed,name+' stress overflow '+w)
      await page.waitForTimeout(220)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow '+w)
    }
    await page.setViewportSize({width,height})
    await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>{i.loading='eager';return i.decode()}))})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name)
    await page.screenshot({path:require('path').join(__dirname,'../../screenshots',name+'.jpg'),quality:81,fullPage:true})
  }
  try{
    await page.goto(origin+'/login')
    await page.getByLabel('Email').waitFor()
    await shot('login',1440,960)
    await page.getByLabel('Email').fill(accounts.a.email)
    await page.getByLabel('Password',{exact:true}).fill('TravelTest29!')
    const loaded=page.waitForResponse(r=>r.url().endsWith('/catalog')&&r.ok())
    await button(/^Sign in/).click()
    await (await loaded).finished()
    await page.waitForURL(origin+'/',{timeout:5000})
    await page.locator('.skeleton').waitFor({state:'hidden'})
    const pick=page.getByRole('combobox',{name:/Pick-up/})
    async function selectPlace(field,name){
      await page.getByRole('button',{name:/Find rides/}).waitFor();await field.fill(name)
      await field.press('Enter');assert.equal(await field.inputValue(),name)
    }
    await selectPlace(pick,'Surat')
    await selectPlace(page.getByRole('combobox',{name:/Drop-off/}),'Mumbai')
    await shot('home-mobile',390,844)
    await shot('home-tablet',820,1180)
    await shot('home-desktop',1440,960)
    await button(/Journey, luggage/).click()
    await page.getByLabel('Bags').fill('9')
    await button(/Find rides/).click()
    await page.getByText(/No cars available/).waitFor()
    await page.goto(origin+'/')
    await button(/Journey, luggage/).click()
    await page.getByLabel('Bags').fill('1')
    await button(/Find rides/).click()
    const offer=button(/Swift/)
    await offer.waitFor()
    assert.equal(await page.getByText(/Fixture Travel/).count(),2)
    await shot('offers',1440,960)
    await offer.click()
    await page.getByText('Fare breakdown').waitFor()
    await page.clock.install()
    await page.clock.fastForward(130000)
    await page.getByText(/Expired\./).waitFor()
    await page.clock.setSystemTime(new Date())
    await page.getByText('Search again').click()
    await offer.click()
    const pay=page.getByRole('radio',{name:'Cash'})
    await pay.check()
    assert.ok(await page.getByRole('radio',{name:/Online/}).isDisabled())
    // A different session secures the selected car while checkout is open.
    const selected=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('tz.checkout')).v.vehicleId)
    const competitor=async (path,data)=>{
      const response=await fetch(origin+'/api/v2/'+path,{method:'POST',headers:{
        origin,cookie:accounts.b.cookie,'content-type':'application/json','idempotency-key':randomUUID()
      },body:JSON.stringify(data)})
      assert.equal(response.status,200)
      return response.json()
    }
    const search=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('tz.search')))
    delete search.fromPlace;delete search.toPlace
    const second=await competitor('quotes',{...search,vehicleId:selected})
    await competitor('holds',{quoteId:second.id})
    await button(/Hold vehicle/).click()
    await page.getByText(/Availability or trip details changed/).waitFor()
    await page.getByText('Back to offers').click()
    await offer.click()
    await pay.check()
    await shot('review',390,844)
    await button(/Hold vehicle/).click()
    await page.route('**/api/v2/bookings',async r=>{await r.fetch();await r.abort()},{times:1})
    await button(/Submit booking/).click()
    await page.getByText('Confirmed',{exact:true}).first().waitFor()
    assert.equal(await require('../models/Booking').countDocuments(),1)
    await shot('trip',820,1180)
    await button(/Reschedule/).click()
    await page.locator('[name=pickupAt]').fill(iso(86400000).slice(0,16))
    await page.getByLabel(/Reason or flight/).fill('Flight delayed')
    await button(/Request new quote/).click()
    await button(/Accept change/).click()
    await button(/Reschedule/).waitFor()
    await button(/Review cancellation/).click()
    await page.getByLabel('Reason for cancelling').fill('Plans changed')
    await button(/Confirm cancellation/).click()
    await page.getByText('Cancelled',{exact:true}).first().waitFor()
    await page.goto(origin+'/dashboard')
    await button(/Cancelled & rejected/).click()
    await page.getByText(/Cancelled/).last().waitFor()
    await shot('history',390,844)
    await t.test('offline warning disappears after reconnect',async()=>{
      await page.context().setOffline(true)
      await page.getByText(/You are offline/).waitFor()
      await page.context().setOffline(false)
      await page.getByText(/You are offline/).waitFor({state:'hidden'})
    })
    await t.test('support dialog keyboard dismissal',async()=>{
    await button('Open support').click()
    await page.getByRole('dialog').waitFor()
    await shot('support-dialog',390,844)
    await page.keyboard.press('Escape')
    assert.equal(await page.getByRole('dialog').count(),0)
    })
    await page.goto(origin+'/profile')
    await page.locator('main').getByText('Sign out').waitFor();await shot('account',820,960)
    await page.locator('main').getByText('Sign out').click()
    await page.waitForURL(/login/)
    await page.getByLabel('Email').waitFor()
    await page.goto(origin+'/customer-dashboard.html')
    await page.waitForURL(/login.*dashboard/)
    await page.getByLabel('Email').waitFor()
    for(const path of ['register','forgot-password','reset-password','about','help','partners','contact','terms','privacy','cancellation-policy','how-it-works','unavailable','scheduled','outstation','airport','rentals']){
      await page.goto(origin+'/'+path)
      await page.locator('main h1').waitFor()
      assert.notEqual(await page.locator('main h1').innerText(),'Page not found',path)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path)
    }
    await t.test('partner and driver workspaces',async()=>{
      const pilot=accounts.b
      await User.updateOne({_id:pilot._id},{$set:{role:'driver'}})
      const driver=await M.DriverProfile.create({user:pilot._id,status:'approved',documentsUntil:iso(86400000)})
      await M.Membership.create({user:pilot._id,branch,status:'active',roles:['driver']})
      const review=await M.OperationsReview.create({applicant:pilot._id,kind:'driver',status:'approved',details:{fixture:true},documentsUntil:iso(86400000)})
      await M.Evidence.create({owner:pilot._id,review:review._id,status:'clean',decision:'approved',expiresAt:iso(172800000),docType:'fixture-doc'})
      await M.ScheduleHead.create({resourceType:'driver',resourceId:driver._id})
      await session('owner')
      const enter=async(alias,path)=>{
        await page.context().addCookies([{name:'tz_access',value:accounts[alias].cookie.split('=')[1],url:origin,httpOnly:true}])
        await page.goto(origin+path)
        await page.getByRole('heading',{name:'Needs attention',exact:true}).waitFor()
      }
      await enter('owner','/partner/')
      await shot('partner',1440,960)
      await page.getByRole('link',{name:'Fleet',exact:true}).click()
      await page.getByText(/Swift Plus/).waitFor()
      await shot('fleet',820,1180)
      await enter('b','/driver/')
      await shot('driver',390,844)
      await page.getByRole('link',{name:'Shift',exact:true}).click()
      await button('Add shift').click()
      await page.locator('select[name=branchId]').selectOption(String(branch))
      await page.locator('[name=start]').fill(iso(25200000).slice(0,16))
      await page.locator('[name=end]').fill(iso(28800000).slice(0,16))
      await button('Confirm add shift').click()
      await page.getByRole('dialog').waitFor({state:'hidden'}).catch(async e=>{throw new Error('shift dialog stayed open: '+(await page.getByRole('dialog').innerText())+' validity='+await page.evaluate(()=>[...document.querySelectorAll('dialog input,dialog select')].map(x=>x.name+':'+x.value+':'+x.validity.valid+':'+x.validationMessage).join('|')))})
      assert.equal(await M.Shift.countDocuments({driver:driver._id}),1)
      await page.locator('.row').first().waitFor()
      await shot('shifts',390,844)
    })
    await t.test('Admin publication and private cases',()=>require('./control.cjs')({page,origin,accounts,session}))
    await t.test('Customer saved journeys, comparisons, sharing and records',()=>require('./customer5c.cjs')({page,origin,accounts,session,car,iso}))
    await t.test('No stored profile and cross-tab sign-out clears journey',async()=>{
      assert.equal(await page.evaluate(()=>localStorage.getItem('tripzovaUser')),null)
      const otherTab=await page.context().newPage()
      await otherTab.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort())
      await otherTab.goto(origin+'/profile')
      await otherTab.getByRole('heading',{name:'Your profile'}).waitFor()
      await page.evaluate(()=>sessionStorage.setItem('tz.private-test','fixture'))
      await otherTab.getByRole('button',{name:'Sign out'}).last().click()
      await page.waitForFunction(()=>!sessionStorage.getItem('tz.private-test'))
      await otherTab.close()
    })
    assert.deepEqual(errors,[])
  }catch(e){console.log((await page.locator('body').innerText()).slice(-800));throw e}
})
