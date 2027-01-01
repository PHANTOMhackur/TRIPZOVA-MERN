// Booking alerts only. No caching and no fetch handler, so it can never
// serve an old version of the site.
self.addEventListener('install',()=>self.skipWaiting())
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('push',e=>e.waitUntil((async()=>{
  let items=[]
  try{const r=await fetch('/api/v2/push/latest',{credentials:'same-origin'});if(r.ok)items=(await r.json()).items||[]}catch{/* shown below */}
  if(!items.length)items=[{id:'general',title:'TRIPZOVA booking update',body:'Open the site to see what changed.',url:'/dashboard'}]
  for(const i of items.reverse())await self.registration.showNotification(i.title,{body:i.body,tag:i.id,data:i.url})
})()))
self.addEventListener('notificationclick',e=>{
  e.notification.close()
  const url=new URL(String(e.notification.data||'/'),self.location.origin)
  if(url.origin===self.location.origin)e.waitUntil(self.clients.openWindow(url.href))
})
