const {check}=require('./pricing')
const {resolveRoutes}=require('./routes')
const cache=new Map()
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{3,255}$/.test(id)
function covers(zone,point){
  const rad=Math.PI/180
  const a=Math.sin((zone.lat-point.lat)*rad/2)**2+Math.cos(zone.lat*rad)*Math.cos(point.lat*rad)*Math.sin((zone.lng-point.lng)*rad/2)**2
  return 12742000*Math.asin(Math.sqrt(a))<=zone.radiusMeters
}
let detailsStart=0,detailsCount=0
async function details(id,send){
  const key=process.env.GOOGLE_PLACES_SERVER_KEY
  check(key,'PLACES_CONFIG',503)
  if(Date.now()-detailsStart>=60000){detailsCount=0;detailsStart=Date.now()}
  check(++detailsCount<=120,'PLACES_QUOTA',503)
  let res,p
  try{
    res=await send('https://places.googleapis.com/v1/places/'+id,{signal:AbortSignal.timeout(4500),
      headers:{'X-Goog-Api-Key':key,'X-Goog-FieldMask':'id,formattedAddress,location,addressComponents'}})
    if(res.ok)p=await res.json()
  }catch{check(false,'PLACES_UNAVAILABLE',503)}
  check(res.status!==404,'INVALID_PLACE',422)
  check(res.ok&&p?.id===id&&typeof p.formattedAddress==='string'&&p.formattedAddress.trim()&&p.formattedAddress.length<=200&&Array.isArray(p.addressComponents),'PLACES_UNAVAILABLE',503)
  const lat=p.location?.latitude,lng=p.location?.longitude
  check(p.addressComponents.some(c=>c.types?.includes('country')&&c.shortText==='IN')&&Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=6&&lat<=38&&lng>=68&&lng<=98,'INVALID_PLACE',422)
  return {placeId:id,address:p.formattedAddress,lat,lng}
}
let windowStart=0,calls=0

// Approved service points, never client coordinates, determine coverage.
// Keep provider work outside Mongo retries. Quotes retain the published
// matrix fence plus a short lifetime and the exact calculated legs.
async function resolveJourney(policy,vehicle,input,send=fetch,key=process.env.GOOGLE_ROUTES_SERVER_KEY,lookups=new Map()){
  const {fromPlaceId,toPlaceId,stopIds,stops=[]}=input
  if(fromPlaceId===undefined&&toPlaceId===undefined&&stopIds===undefined){
    const clean={...input}
    for(const side of ['from','to']){
      const name=input[side]
      const label=policy.placeLabels?.[name]||name
      if(input[side+'Label']!==undefined)check(input[side+'Label']===label||input[side+'Label']===name,'ADDRESS_MISMATCH',422)
      for(const suffix of ['Lat','Lng','State','Label'])delete clean[side+suffix]
      if(label!==name)clean[side+'Label']=label
    }
    return {policy,input:clean}
  }
  check(Array.isArray(stops)&&stops.length<=8)
  check(stopIds===undefined||Array.isArray(stopIds)&&stopIds.length===stops.length)
  const approved=policy.servicePoints?.[vehicle],rate=policy.rates?.[vehicle]
  check(approved&&rate?.approved===true&&Object.hasOwn(approved,rate.depot),'OUTSIDE_SERVICE_AREA',409)
  const ids=[fromPlaceId,...(stopIds||stops.map(()=>null)),toPlaceId]
  const points={...approved}
  const zones=policy.serviceAreas?.[vehicle]
  if(!zones?.length)check(ids.every(id=>id==null||Object.values(approved).some(p=>p.placeId===id)),'OUTSIDE_SERVICE_AREA',409)
  for(const id of new Set(ids)){
    if(id==null)continue
    check(validId(id))
    const known=Object.keys(approved).find(k=>approved[k].placeId===id)
    if(!zones?.length)check(known,'OUTSIDE_SERVICE_AREA',409)
    if(!lookups.has(id))lookups.set(id,details(id,send))
    const point=await lookups.get(id)
    check(!zones?.length||zones.some(z=>covers(z,point)),'OUTSIDE_SERVICE_AREA',409)
    const k=known||'g-'+require('./core').digest(id)
    check(known||!Object.hasOwn(approved,k),'OUTSIDE_SERVICE_AREA',409)
    points[k]=point
  }
  const names=[input.from,...stops,input.to].map((name,i)=>{
    const id=ids[i]
    check(typeof name==='string'&&(!id||typeof id==='string'))
    const k=id==null?name:Object.keys(points).find(k=>points[k].placeId===id)
    check(k&&Object.hasOwn(points,k),'OUTSIDE_SERVICE_AREA',409)
    return k
  })
  const from=names[0],to=names.at(-1)
  check(from!==to&&names.every((v,i)=>!i||v!==names[i-1]))
  const normalized={...input,from,to,fromLabel:points[from].address,toLabel:points[to].address}
  if(stops.length)normalized.stops=names.slice(1,-1)
  for(const side of ['from','to'])for(const suffix of ['Lat','Lng','State'])delete normalized[side+suffix]
  for(const side of ['from','to']){
    const point=points[normalized[side]]
    if(point.lat!=null){normalized[side+'Lat']=point.lat;normalized[side+'Lng']=point.lng}
  }
  const path=[rate.depot,...names,...(input.trip==='round_trip'?[from]:[]),rate.depot]
  const pairs=[...new Set(path.slice(1).flatMap((b,i)=>path[i]===b?[]:[path[i]+'>'+b]))]
  const placeIds=Object.fromEntries(Object.entries(points).map(([k,v])=>[k,v.placeId]))
  const routes={...policy.routes}
  let expires=policy.routeExpiresAt??Infinity
  for(const pair of pairs){
    if(Object.hasOwn(routes,pair)&&!zones?.length)continue
    check(key,'ROUTING_CONFIG',503)
    const token=JSON.stringify([policy.version,pair,...pair.split('>').map(k=>placeIds[k])])
    const now=Date.now()
    if(now-windowStart>=60000){windowStart=now;calls=0}
    let item=cache.get(token)
    if(!item||item.until<=now){
      check(++calls<=60,'ROUTING_QUOTA',503)
      item={until:now+120000,promise:resolveRoutes({googlePairs:[pair],placeIds,routeLifetimeSec:120},key,send)}
      if(cache.size>=256)cache.delete(cache.keys().next().value)
      cache.set(token,item)
    }
    try{routes[pair]=(await item.promise).routes[pair]}
    catch{cache.delete(token);check(false,'ROUTING_UNAVAILABLE',503)}
    expires=Math.min(expires,item.until)
  }
  check(expires>Date.now(),'ROUTE_EXPIRED',503)
  return {input:normalized,policy:{...policy,routes,routeLabels:Object.fromEntries(names.map(k=>[k,points[k].address])),...(Number.isFinite(expires)?{routeExpiresAt:expires}:{})}}
}
module.exports={resolveJourney,validId,covers}
