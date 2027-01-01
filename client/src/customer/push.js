import {submit} from './api'
export const pushSupported=()=>'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window
const current=async()=>{
  try{return pushSupported()&&Notification.permission==='granted'?await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription():null}catch{return null}
}
export const deviceEndpoint=async()=>(await current())?.endpoint||null
// Signing out stops alerts here, so a shared device never shows them.
export async function forgetDevice(){
  const subscription=await current()
  if(!subscription)return
  await submit('/push/remove',{endpoint:subscription.endpoint}).catch(()=>{})
  await subscription.unsubscribe().catch(()=>{})
}
