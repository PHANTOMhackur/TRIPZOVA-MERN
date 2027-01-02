// Keeps open pages current. One small request every five seconds asks what
// changed (server/v2/pulse.js); a list reloads only when its own stamp moved.
// A tab in the background asks every thirty seconds.
import axios from 'axios'
import {useSyncExternalStore} from 'react'
import {get} from './customer/api'

const listeners=new Set()
let areas={},timer,busy=false
const plan=ms=>{clearTimeout(timer);if(listeners.size)timer=setTimeout(look,ms)}
async function look(){
  if(busy)return
  busy=true
  let next=document.hidden?30000:5000
  try{
    const {data}=await axios.get('/api/v2/pulse',{withCredentials:true,timeout:10000})
    if(data?.areas&&JSON.stringify(data.areas)!==JSON.stringify(areas)){areas=data.areas;listeners.forEach(f=>f())}
  }catch(e){
    // A short session is renewed by the normal client; anything else waits.
    if(e.response?.status===401)await get('/me').catch(()=>{})
    else next=30000
  }
  busy=false
  plan(next)
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&listeners.size)look()})
window.addEventListener('session-ended',()=>{areas={}})
function subscribe(f){
  listeners.add(f)
  if(listeners.size===1)plan(0)
  return()=>{listeners.delete(f);if(!listeners.size){clearTimeout(timer);areas={}}}
}
const idle=()=>()=>{}
export const useAreas=on=>useSyncExternalStore(on?subscribe:idle,()=>areas)
// A text that changes whenever one of these areas changed.
export const useStamp=keys=>useSyncExternalStore(keys?subscribe:idle,()=>keys?keys.map(k=>areas[k]?.stamp||'').join('|'):'')
