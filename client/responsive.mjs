import {chromium} from 'playwright-core'
import {createServer} from 'node:http'
import fs from 'node:fs'
import handler from './api/v2.js'
import {preview} from 'vite'
const api=createServer(async(req,res)=>{
 const parts=[];for await(const chunk of req)parts.push(chunk)
 req.body=Buffer.concat(parts).toString()
 req.query={__tz_path:new URL(req.url,'http://localhost').pathname.slice(8)}
 res.status=n=>{res.statusCode=n;return res}
 res.json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data))}
 res.send=data=>res.end(data)
 await handler(req,res)
})
await new Promise(r=>api.listen(0,'127.0.0.1',r))
const app=await preview({configFile:false,preview:{host:'127.0.0.1',port:4198,strictPort:true,proxy:{'/api':'http://127.0.0.1:'+api.address().port}}})
const browser=await chromium.launch({channel:'msedge'})
let failed=0
try{
 fs.mkdirSync('../screenshots',{recursive:true})
 for(const role of ['customer','admin','partner','driver']){
 const page=await browser.newPage()
 page.setDefaultTimeout(2000);page.on('pageerror',e=>{failed++;console.log(e.stack)})
 await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:4198/')?r.continue():r.abort())
 const go=path=>page.goto('http://127.0.0.1:4198'+path)
 try{
 await go('/login')
 await page.locator('input[name=email]').fill('demo-'+role+'@example.invalid')
 await page.locator('input[name=password]').fill('TripzovaDemo@2026')
 await Promise.all([page.waitForResponse(r=>r.url().endsWith('/auth/login')),page.locator('form button[type=submit]').first().click()])
 await page.waitForTimeout(500)
 await go(role==='customer'?'/':'/'+role)
 await page.locator(role==='customer'?'.hero':'.dash-top').waitFor()
 for(const width of [320,360,390,430,768,820,1024,1280,1440,1920]){
 await page.setViewportSize({width,height:900})
 await page.waitForTimeout(300)
 await page.locator(role==='customer'?'.hero':'.dash-top').waitFor();const delta=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
 console.log(role,width,delta)
 if(delta>1)failed++
 if([390,1440].includes(width))await page.screenshot({path:'../screenshots/'+role+width+'.png'})
 if(width===320){
 const target=page.locator(role==='customer'?'.hero p':'.dash-title strong').first()
 const original=await target.innerText()
 await target.evaluate(el=>el.textContent='LongAddressAndBookingReference'.repeat(10)+' 999999999999999.99')
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))failed++
 await target.evaluate((el,value)=>el.textContent=value,original)
 }
 if(role!=='customer'&&width===390){
 await page.locator('.dash-burger').click()
 await page.locator('.dash-side.open').waitFor()
 await page.keyboard.press('Escape')
 await page.locator('.dash-side.open').waitFor({state:'detached'})
 }
 if(role!=='customer'&&width===1280){
 await page.locator('.dash-collapse').click()
 await page.locator('.dash.compact').waitFor()
 await page.locator('.dash-collapse').click()
 }
 }
 }catch(e){console.log(role,e.message,(await page.locator('body').innerText()).slice(0,300));failed++}
 await page.close()
 }
}finally{await browser.close();api.close();await app.close()}
process.exitCode=failed?1:0

