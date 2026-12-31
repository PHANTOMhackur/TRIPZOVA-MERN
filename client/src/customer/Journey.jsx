import {useState} from 'react'
import {Link} from 'react-router-dom'
import {MapPin,ChevronUp,ChevronDown,Trash2} from 'lucide-react'
import {Alert,Card,Fare,useRead,useTask} from './ui'
import LocationInput from './LocationInput'
import {catalogToPlace,freeTextPlace,placeKey,reverseGeocode} from './places'
import {submit,money,place} from './api'
import {useAuth} from '../context/AuthContext'

export function RoutePreview({legs=[]}){
 if(!legs.length)return null
 return <ol className="route-preview" aria-label="Route legs">{legs.map((l,i)=><li key={i}><b>{place(l.from)} → {place(l.to)}</b><small>{l.distanceMeters/1000} km · {Math.ceil(l.seconds/60)} min driving</small></li>)}</ol>
}
export function Stops({f,set,places}){
 const stops=f.stops||[],stopPlaces=f.stopPlaces||[],{user}=useAuth(),task=useTask()
 const [message,say]=useState(''),[name,title]=useState('')
 const update=(next,nextPlaces)=>set(prev=>({...prev,stops:next,stopPlaces:nextPlaces}))
 const placeAt=i=>stopPlaces[i]||(stops[i]?(places.find(p=>p.key===stops[i])?catalogToPlace(places.find(p=>p.key===stops[i])):freeTextPlace(stops[i])):null)
 function move(i,d){
   const next=[...stops];next.splice(i+d,0,...next.splice(i,1))
   const nextPlaces=stops.map((_,j)=>placeAt(j));nextPlaces.splice(i+d,0,...nextPlaces.splice(i,1))
   update(next,nextPlaces)
 }
 function locate(){
   const fallback=()=>say('Location unavailable. Choose a pickup manually.')
   if(!navigator.geolocation)return fallback()
   say('Checking your location…')
   navigator.geolocation.getCurrentPosition(async ({coords})=>{
     const {latitude:lat,longitude:lng}=coords
     try{
       const place=await reverseGeocode(lat,lng)
       say('Pickup set to '+place.label+'. Confirm it before searching.')
       set(old=>({...old,from:placeKey(place),fromPlace:place}))
     }catch{
       const areas=places.filter(p=>p.coordinates)
       if(!areas.length)return fallback()
       const distance=p=>(p.coordinates.lat-lat)**2+((p.coordinates.lng-lng)*Math.cos(lat*Math.PI/180))**2
       const closest=[...areas].sort((a,b)=>distance(a)-distance(b))[0]
       say('Nearest listed area: '+closest.name+'. Confirm the pickup before searching.')
       set(old=>({...old,from:closest.key,fromPlace:catalogToPlace(closest)}))
     }
   },fallback,{timeout:8000,maximumAge:0})
 }
 return <div className="journey-extra">
 {stops.map((s,i)=><div className="stop-row" key={i}><LocationInput label={'Stop '+(i+1)} catalog={places} value={placeAt(i)} placeholder="City, area or address" required onChange={place=>{
   const nextPlaces=stops.map((_,j)=>placeAt(j));nextPlaces[i]=place
   update(nextPlaces.map(pl=>pl?placeKey(pl):''),nextPlaces)
 }}/>
 <button type="button" aria-label={'Move stop '+(i+1)+' up'} disabled={!i} onClick={()=>move(i,-1)}><ChevronUp/></button>
 <button type="button" aria-label={'Move stop '+(i+1)+' down'} disabled={i===stops.length-1} onClick={()=>move(i,1)}><ChevronDown/></button>
 <button type="button" aria-label={'Remove stop '+(i+1)} onClick={()=>update(stops.filter((_,j)=>j!==i),stops.map((_,j)=>placeAt(j)).filter((_,j)=>j!==i))}><Trash2/></button></div>)}
 <div className="inline">
 {stops.length<8&&<button type="button" onClick={()=>update([...stops,''],[...stops.map((_,j)=>placeAt(j)),null])}>+ Add stop</button>}
 <button type="button" onClick={locate}><MapPin size={16} aria-hidden="true"/> Use location</button>
 <Link to="/places">Saved places</Link>
 {f.operator&&<button type="button" onClick={()=>set({...f,operator:undefined})}>Clear operator filter</button>}</div>
 {user&&f.from&&f.to&&<details><summary>Save this route</summary><div className="inline"><label>Route name<input value={name} maxLength={60} onChange={e=>title(e.target.value)}/></label>
 <button type="button" disabled={!name.trim()||task.busy} onClick={()=>task.run(async()=>{
   const keys=[f.from,...stops,f.to]
   if(!keys.every(k=>places.some(p=>p.key===k))){say('Saved routes currently need bookable service areas. Your search still works for any place in India.');return}
   await submit('/me/saved',{kind:'route',places:keys,label:name});say('Route saved');title('')
 })}>Save route</button></div></details>}
 <Alert>{task.error}</Alert><span role="status" aria-live="polite">{message}</span></div>
}
export function Filters({x,apply}){
 const {data}=useRead('/catalog'),vehicles=data?.vehicles||[],[error,warn]=useState('')
 const named=v=>data?.categories?.find(c=>c.key===v)?.label||v
 const options=k=>[...new Set(vehicles.flatMap(v=>v[k]||[]))].filter(Boolean)
 return <Card><details><summary>Filter rides &amp; fares</summary><form onSubmit={e=>{
   e.preventDefault()
   const f=Object.fromEntries(new FormData(e.currentTarget))
   const filters={}
   if(f.model)filters.model=f.model
   if(f.category)filters.category=f.category
   if(f.feature)filters.feature=f.feature
   if(f.min!==''&&f.max!==''&&Number(f.min)>Number(f.max)){warn('Minimum fare must not be higher than maximum fare.');return}
   warn('')
   if(f.min!=='')filters.minPaise=Math.round(Number(f.min)*100)
   if(f.max!=='')filters.maxPaise=Math.round(Number(f.max)*100)
   const journey={...x,riders:Number(f.riders),bags:Number(f.bags)}
   if(f.category){journey.kind='category';journey.key=f.category}
   else if(f.model){journey.kind='model';journey.key=f.model}
   apply(journey,filters)
 }}>
 <div className="options">{[['Category','category','categoryKey'],['Model','model','modelKey'],['Features & accessibility','feature','features']].map(([name,key,field])=><label key={key}>{name}<select name={key}><option value="">No extra filter</option>{options(field).map(v=><option key={v} value={v}>{key==='category'?named(v):v}</option>)}</select></label>)}
 {['min','max'].map(k=><label key={k}>{k==='min'?'Minimum fare (₹)':'Maximum fare (₹)'}<input name={k} type="number" step="0.01" min={0}/></label>)}
 <label>Passengers<input type="number" name="riders" required min={1} defaultValue={x.riders}/></label><label>Bags<input type="number" name="bags" min={0} required defaultValue={x.bags}/></label></div>
 <Alert>{error}</Alert><button type="submit">Apply filters</button><button type="reset" onClick={()=>apply(x,{})}>Reset filters</button></form></details></Card>
}
export function Compare({items}){
 if(!items.length)return null
 return <Card><h2>Compare selected rides</h2><div className="compare-grid">{items.map(v=><article key={v.vehicleId}>
 {v.photos?.[0]&&<img className="ride-photo" loading="lazy" src={v.photos[0]} alt={v.name}/>}<h3>{v.name}</h3><p>{v.operator} · {v.seats} seats · {v.bags} bags</p><Fare quote={v} title="Quoted charges"/><Link to={'/vehicles/'+v.vehicleId}>View vehicle</Link>
 </article>)}</div></Card>
}
export function Passenger({value,set}){
 const {user}=useAuth()
 const field=(key,title,required=false)=><label>{title}<input value={value[key]||''} maxLength={key==='passengerPhone'?12:250} required={required} pattern={key==='passengerPhone'?'91[6-9][0-9]{9}':undefined} autoComplete={key==='passengerName'?'name':key==='passengerPhone'?'tel':undefined} inputMode={key==='passengerPhone'?'tel':undefined} placeholder={key==='passengerPhone'?'91 followed by 10 digits':undefined} onChange={e=>set({...value,[key]:e.target.value})}/></label>
 return <Card><h2>Passenger details</h2>
 <label>Booking for<select value={value.forWhom||'self'} onChange={e=>set({forWhom:e.target.value})}><option value="self">Myself</option><option value="other">Another passenger</option></select></label>
 {value.forWhom==='other'?<>{field('passengerName','Passenger name',true)}{field('passengerPhone','Mobile with country code 91',true)}
 <label className="inline"><input type="checkbox" required checked={value.contactConsent==='yes'} onChange={e=>set({...value,contactConsent:e.target.checked?'yes':''})}/>I have permission to provide these details.</label></>:<p>{user.firstName} {user.lastName} · {user.phoneVerified?user.phone:'No verified phone'}</p>}
 <small>Only the assigned driver can see pickup instructions and requirements during pickup and travel. Do not include sensitive information.</small>
 {field('instructions','Pickup instructions (optional)')}{field('requirements','Special requirements (optional)')}{field('notes','Private journey notes (optional)')}
 </Card>
}
