import axios from 'axios'
import {asleep,wake} from '../wake'
import {clearActorState} from '../utils/auth'
const api = axios.create({baseURL:'/api/v2',withCredentials:true,timeout:15000})
let refresh
// B6: one in-flight refresh per tab, coalesced across tabs with Web Locks
// where available. Without Web Locks the server's single-use rotation means
// a racing tab gets 401 and clears actor state for a clean re-login (see
// server/v2/session.js for why there is no server grace window).
export function renew(){
  const rotate=()=>api.post('/auth/refresh')
  return refresh ??= (navigator.locks?navigator.locks.request('tz-auth',rotate):rotate()).finally(()=>{refresh=null})
}
api.interceptors.response.use(r=>r,async e=>{
  const c=e.config
  if(asleep(e.response?.status,e.response?.headers?.['content-type'])){
    // Reading a page can wait for the server; a sent form stays on screen.
    if(c?.method==='get'&&wake())return new Promise(()=>{})
    e.response.data={code:'SERVER_ASLEEP'}
  }
  if(e.response?.status===401 && c && !c.url.startsWith('/auth/')){
    if(!c.retried){
      try{await renew();return api({...c,retried:true})}
      catch(error){if(error.response?.status!==401)throw error}
    }
    clearActorState()
    window.dispatchEvent(new Event('session-ended'))
  }
  throw e
})
export const get=async path=>(await api.get(path)).data
export const patch=async(path,body)=>(await api.patch(path,body)).data
export const submit=async(path,body)=>(await api.post(path,body)).data
export const submitKey=async(path,body,key)=>(await api.post(path,body,{headers:{'Idempotency-Key':key}})).data
// Files take longer: a phone photo on a slow network, then the virus check.
export const sendFile=async(path,form,key)=>(await api.post(path,form,{timeout:120000,headers:key?{'Idempotency-Key':key}:{}})).data
export const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:n%100?2:0}).format(n/100)
export const when=s=>new Date(s).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})
// Category and model keys, such as compact-suv, as words.
export const keyLabel=s=>label(s||'').replaceAll('-',' ').replace(/\b(suv|muv|ev)\b/gi,x=>x.toUpperCase())
// Long booking numbers are shown short; the start is enough to search by.
export const shortRef=s=>s?.length>20?s.slice(0,11):s
export const label=s=>String(s).replaceAll('_',' ').replace(/^./,c=>c.toUpperCase())
// Saved places can carry a short key instead of an address; show it as words.
export const place=s=>/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s||'')?s.split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join(' '):s
export const count=(n,one)=>n+' '+one+(Number(n)===1?'':'s')
export function duration(minutes){
  const h=Math.floor(minutes/60),m=minutes%60
  return [h&&count(h,'hour'),(m||!h)&&count(m,'minute')].filter(Boolean).join(' ')
}
// Fee tiers, longest notice first, as sentences a customer can follow.
export const feeTiers=tiers=>[...tiers].sort((a,b)=>b.minSec-a.minSec).map((t,i,all)=>({...t,
  text:t.minSec>0?duration(t.minSec/60)+' or more before pickup':i?'Less than '+duration(all[i-1].minSec/60)+' before pickup':'Any time before pickup'}))
export function message(e){
  const sms={otp:'That code did not work. Check it, or request another one.','otp-login':'No verified account uses this mobile number yet. Create an account, or sign in with email or Google.','otp-captcha':'Tick the “I am human” box first, then press Send code.','otp-send':'The code could not be sent. Check the number and try again in a few minutes.','otp-blocked':'SMS codes could not start. Turn off any ad blocker for this site, then reload the page.'}[e.message]
  if(sms)return sms
  if(!e.response)return e.message==='unknown'?'The server may have received this request. Retry to check it before continuing.':'Connection interrupted. Check your network and try again.'
  const {status,data}=e.response
  const known={EMAIL_CODE_INVALID:'That code is wrong or expired. Check it, or ask for a new one.',EMAIL_UNAVAILABLE:'We could not send the email right now. Please try again later.',
    FILE_TOO_LARGE:'This file is bigger than 10 MB. Choose a smaller one.',INVALID_FILE:'This file could not be read. Choose a clear photo or a PDF.',
    PDF_NOT_ALLOWED:'This PDF is locked or contains extras we cannot accept. Send a photo or an unlocked PDF.',
    SCANNER_UNAVAILABLE:'The virus check did not finish, so nothing was saved. Please try again in a few minutes.',
    PHOTO_STAGE_LIMIT:'Ten photos of this car are already waiting for review.',PHOTO_UPLOAD_DISABLED:'Photo upload is not available right now.',
    SERVER_ASLEEP:'The booking service was resting. Your details were not sent. Open the site in a new tab, wait for it to load, then try again here.',
    INVALID_PHONE:'Enter a valid 10-digit Indian mobile number.',PHONE_ALREADY_VERIFIED:'Your mobile number is already verified.'}[data?.code]
  if(known)return known
  if(data?.code==='OUTSIDE_SERVICE_AREA')return 'This operator does not cover every stop. Change your journey or choose another operator.'
  if(['INVALID_PLACE','ADDRESS_MISMATCH'].includes(data?.code))return 'Choose a verified address in India for each location.'
  if(/^(ROUTING_|PLACES_|ROUTE_)/.test(data?.code))return 'Address or road verification is unavailable. Please retry later.'
  return ({401:'Please sign in again or check your credentials.',403:'You do not have access to this action.',404:'This service or record is unavailable.',409:'Availability or trip details changed. Refresh before continuing.',422:'Check the locations, times and details and try again.',429:'Too many requests. Please wait and try again.',503:'Service temporarily unavailable.'})[status] || (status>=500?'We could not verify this request. Please retry.':data.message||'Unable to continue.')
}
const pending=new Map()
export async function command(path,body,actor,lookupOnly=false){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([actor,path,body])))
  const tag='tz.cmd.'+Array.from(new Uint8Array(bytes)).join('.')
  if(pending.has(tag))return pending.get(tag)
  const old=sessionStorage.getItem(tag),key=old||crypto.randomUUID()
  if(lookupOnly){
    if(!old)return null
    try{return (await get('/commands/'+old)).items.find(i=>i.operation===path)?.result||null}
    catch(e){if(e.response?.status===404)return null;throw e}
  }
  sessionStorage.setItem(tag,key)
  const execute=async()=>{
    if(old){
      try{
        const found=(await get('/commands/'+key)).items.find(i=>i.operation===path)
        if(found)return found.result
      }catch(e){if(e.response?.status!==404)throw e}
    }
    try{return (await api.post(path,body,{headers:{'Idempotency-Key':key}})).data}
    catch(e){
      if(e.response?.status<500)throw e
      try{
        const found=(await get('/commands/'+key)).items.find(i=>i.operation===path)
        if(found)return found.result
      }catch{}
      throw Error('unknown')
    }
  }
  const task=execute().then(data=>{if(data)sessionStorage.removeItem(tag);return data}).finally(()=>pending.delete(tag))
  pending.set(tag,task)
  return task
}
export function clearJourney(){
  for(const k of Object.keys(sessionStorage).filter(k=>k.startsWith('tz.')))sessionStorage.removeItem(k)
}
