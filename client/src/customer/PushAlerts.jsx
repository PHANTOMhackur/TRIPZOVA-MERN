import {useEffect,useState} from 'react'
import {Alert,Card,useRead,useTask} from './ui'
import {submit} from './api'
import {deviceEndpoint,pushSupported} from './push'

const bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
const isApple=()=>/iphone|ipad/i.test(navigator.userAgent)

// quiet: an invitation on the trip page, gone once alerts are on.
export default function PushAlerts({quiet=false}){
  const {data}=useRead('/push'),task=useTask(),[on,set]=useState(null)
  useEffect(()=>{let live=true;deviceEndpoint().then(x=>live&&set(Boolean(x)));return()=>{live=false}},[])
  if(!data||on===null||quiet&&(!data.key||on||!pushSupported()))return null
  const enable=()=>task.run(async()=>{
    if(await Notification.requestPermission()!=='granted')throw Object.assign(Error('denied'),{response:{status:400,data:{message:'Alerts are blocked. Allow notifications for this site in your browser settings, then try again.'}}})
    await navigator.serviceWorker.register('/sw.js')
    const registration=await navigator.serviceWorker.ready
    const old=await registration.pushManager.getSubscription()
    if(old)await old.unsubscribe()
    const subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(data.key)})
    await submit('/push',{endpoint:subscription.endpoint});set(true)
  })
  const disable=()=>task.run(async()=>{
    const registration=await navigator.serviceWorker.getRegistration(),subscription=await registration?.pushManager.getSubscription()
    if(subscription){await submit('/push/remove',{endpoint:subscription.endpoint});await subscription.unsubscribe()}
    set(false)
  })
  return <Card><h2>Phone alerts</h2>
    {!data.key?<p>Phone alerts are not switched on for this site yet.</p>
      :!pushSupported()?<p>{isApple()?'On iPhone, tap Share, then Add to Home Screen, and open TRIPZOVA from there to turn on alerts.':'This browser does not support alerts.'}</p>
      :<><p>{on?'This device shows booking alerts.':'Get a free pop-up on this device when your booking changes.'}</p>
        <button type="button" disabled={task.busy} onClick={on?disable:enable}>{on?'Turn off alerts':'Turn on alerts'}</button></>}
    <Alert>{task.error}</Alert></Card>
}
