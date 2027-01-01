// The free server sleeps when nobody uses it, and its host then answers
// website requests with a 429 web page. Only a normal page visit starts it, so
// the visitor is sent to /api/wake, which comes straight back once it is up.
const KEY='tz.wake'
const host=()=>/^(www\.)?tripzova\.in$/.test(location.hostname)?'https://api.tripzova.in':null
export const asleep=(status,type)=>Boolean(host())&&status===429&&/text\/html/.test(type||'')
export function wake(){
  let last=null
  try{last=JSON.parse(sessionStorage.getItem(KEY))}catch{/* start again */}
  // Never loop: if a recent visit did not help, let the page show its error.
  if(!host()||Date.now()-(last?.at||0)<120000)return false
  sessionStorage.setItem(KEY,JSON.stringify({at:Date.now(),back:location.pathname+location.search}))
  location.assign(host()+'/api/wake')
  return true
}
// Back from the server: return to the page the visitor was on.
export function resume(){
  try{
    const {at,back}=JSON.parse(sessionStorage.getItem(KEY))||{}
    if(!back)return
    sessionStorage.setItem(KEY,JSON.stringify({at}))
    if(location.pathname==='/'&&/^\/(?!\/)/.test(back))history.replaceState(null,'',back)
  }catch{/* nothing saved */}
}
