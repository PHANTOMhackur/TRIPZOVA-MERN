import {useState,useEffect} from 'react'
import {Link,useLocation,useNavigate,useParams} from 'react-router-dom'
import {Heart,Star} from 'lucide-react'
import {useAuth} from '../context/AuthContext'
import {Alert,Button,Card,Loader,Workspace,useRead,useTask} from './ui'
import {submit,label,keyLabel,when} from './api'
import {Ticket} from '../Help'
import './explore.css'
import LocationInput from './LocationInput'
import {catalogToPlace,placeKey} from './places'

export function Load({read,children}){
 if(read.error)return <Card><Alert>{read.error}</Alert><button type="button" onClick={read.retry}>Retry</button></Card>
 return read.data?children(read.data):<Loader label="Loading"/>
}
function Pages({page,set,more}){
 return <nav className="inline" aria-label="Pagination">{page>1&&<button type="button" onClick={()=>set(page-1)}>Previous page</button>}<span role="status">Page {page}</span>{more&&<button type="button" onClick={()=>set(page+1)}>Next page</button>}</nav>
}
export function Stars({rating}){
 return <small className="inline"><Star size={15} aria-hidden="true"/><span>{rating?'Rated '+rating.average.toFixed(1)+' out of 5 · '+rating.count+' verified reviews':'No published reviews'}</span></small>
}
function Save({kind,target}){
 const {user}=useAuth(),read=useRead(user?'/me/saved':null),task=useTask()
 if(!user)return <Link to={'/login?redirect='+encodeURIComponent(location.pathname)}>Sign in to save</Link>
 if(!['customer','traveller'].includes(user.role))return null
 const item=read.data?.rows.find(r=>r.kind===kind&&r.target===target)
 return <><button type="button" disabled={!read.data||task.busy} aria-pressed={!!item} onClick={()=>task.run(async()=>{
   await submit(item?'/me/saved/'+item._id+'/remove':'/me/saved',item?{}:{kind,target});read.retry()
 })}><Heart size={16} aria-hidden="true"/> {item?'Remove favourite':'Save '+kind}</button><Alert>{task.error||read.error}</Alert></>
}
function PlanLink({kind,id,children}){
 const nav=useNavigate()
 return <button type="button" className="primary" onClick={()=>nav('/',{state:{plan:kind==='vehicle'?{kind:'exact',key:id,operator:undefined}:{operator:id,kind:'category',key:''}}})}>{children}</button>
}
function Directory({kind,id}){
 const [page,set]=useState(1),read=useRead('/discover/'+kind+'/'+id+'?page='+page),task=useTask(),[reported,mark]=useState([])
 return <Workspace title={kind==='vehicle'?'Vehicle details':'Operator profile'}><Load read={read}>{d=><>
 <Card><div className="line"><h2>{d.name}</h2><Save kind={kind} target={id}/></div>
 <Stars rating={d.rating}/>
 {kind==='vehicle'?<>
 <div className="car-gallery">{d.photos.map((src,i)=><img src={src} key={src} alt={d.name+' photo '+(i+1)} loading="lazy"/>)}</div>
 <p>{[d.category&&keyLabel(d.category),d.ac==='ac'?'AC':d.ac&&label(d.ac)].filter(Boolean).join(' · ')}</p>
 <p>{d.seats} passengers · {d.bags} bags</p>
 <p>{d.features.length?d.features.join(' · '):'No additional features verified.'}</p>
 <Link to={'/operators/'+d.partner}>{d.operator} →</Link>
 <p>{d.available?'Check the route and time for availability.':'Not available for booking.'}</p>
 {d.available&&<PlanLink kind={kind} id={id}>Plan with this vehicle</PlanLink>}</>:<>
 {d.city&&<p>{d.city}</p>}
 <h3>Fleet</h3>{d.fleet.map(v=><Link className="line row" key={v._id} to={'/vehicles/'+v._id}>{v.vehicleName} · {keyLabel(v.categoryKey)} →</Link>)}
 {d.fleet.length?<PlanLink kind={kind} id={id}>Search this operator</PlanLink>:<p>No available fleet listed.</p>}</>}
 </Card>
 <Card><h2>Verified trip reviews</h2>{!d.reviews.length&&<p role="status" className="empty-state">No published reviews.</p>}
 {d.reviews.map(r=><article key={r._id} className="row"><strong>{r.rating} / 5</strong> · {when(r.createdAt)}<p>{r.body}</p>
 {r.reply&&<blockquote>Operator reply: {r.reply}</blockquote>}
 {reported.includes(r._id)?<p role="status">Reported for moderation</p>:<details><summary>Report review</summary><form onSubmit={e=>{
   e.preventDefault();const reason=e.currentTarget.reason.value
   task.run(async()=>{await submit('/reviews/'+r._id+'/report',{reason});mark([...reported,r._id])})
 }}><label>Reason<input required name="reason" maxLength={400}/></label><button type="submit">Send report</button></form></details>}</article>)}
 <Alert>{task.error}</Alert><Pages {...{page,set,more:d.more}}/></Card></>}</Load></Workspace>
}
function Places(){
 const read=useRead('/me/saved'),catalog=useRead('/catalog'),task=useTask(),[edit,set]=useState(null),nav=useNavigate()
 const rows=read.data?.rows||[],places=catalog.data?.places||[]
 const remove=item=>task.run(async()=>{await submit('/me/saved/'+item._id+'/remove',{});read.retry();set(null)})
 const [kind,choose]=useState('home')
 const [points,change]=useState([null])
 const pretty=k=>places.find(p=>p.key===k)?.name||label(String(k).replace(/^in-/,'').replaceAll('-',' '))
 function start(item){
   set(item);choose(item?.kind||'home')
   change(item?.places?.length?item.places.map(k=>places.find(p=>p.key===k)?catalogToPlace(places.find(p=>p.key===k)):{key:k,label:pretty(k),name:pretty(k),state:'',lat:null,lng:null,type:'place',source:'saved'}):[null])
   document.getElementById('place-form')?.scrollIntoView()
 }
 return <Workspace title="Saved places & routes">
 <Card><form key={edit?._id||'new'} id="place-form" onSubmit={e=>{
   e.preventDefault()
   const data=Object.fromEntries(new FormData(e.currentTarget))
   task.run(async()=>{await submit('/me/saved',{...data,kind,itemId:edit?._id,places:points.map(pl=>placeKey(pl))});start(null);read.retry()})
 }}>
 <h2>{edit?'Edit saved item':'Save a place or route'}</h2>
 <label>Type<select value={kind} disabled={!!edit} onChange={e=>{choose(e.target.value);change(e.target.value==='route'?[null,null]:[null])}}>{['home','work','custom','route'].map(k=><option key={k} value={k}>{label(k)}</option>)}</select></label>
 {['custom','route'].includes(kind)&&<label>Label<input required name="label" maxLength={60} defaultValue={edit?.label}/></label>}
 {points.map((point,i)=><LocationInput key={i} label={kind==='route'?'Waypoint '+(i+1):'Location'} catalog={places} value={point} placeholder="Any city, area or address in India" required onChange={place=>change(points.map((p,j)=>i===j?place:p))}/>)}
 {kind==='route'&&<div className="inline">{points.length<10&&<button type="button" onClick={()=>change([...points,null])}>Add waypoint</button>}{points.length>2&&<button type="button" onClick={()=>change(points.slice(0,-1))}>Remove last</button>}</div>}
 <Button type="submit" disabled={task.busy||points.some(pl=>!pl)}>Save {kind==='route'?'route':'location'}</Button>{edit&&<button type="button" onClick={()=>start(null)}>Cancel edit</button>}
 <Alert>{catalog.error||task.error}</Alert></form></Card>
 <Load read={read}>{()=>['Saved locations','Favourite routes','Recent locations'].map((title,i)=>{
   const items=rows.filter(r=>r.places?.length&&(i===2?r.kind==='recent':i===1?r.kind==='route':!['recent','route'].includes(r.kind)))
   return <Card key={title}><h2>{title}</h2>{!items.length&&<p role="status" className="empty-state">Nothing here yet.</p>}
   {items.map(r=><div className="row" key={r._id}><b>{r.label}</b><p>{r.places.map(pretty).join(' → ')}</p>
   <div className="inline">{(i===1?['Use route']:['Use for pickup','Use for drop-off']).map((a,j)=><button type="button" key={a} onClick={()=>{const asPlace=k=>places.find(p=>p.key===k)?catalogToPlace(places.find(p=>p.key===k)):{key:k,label:pretty(k),name:pretty(k),state:'',lat:null,lng:null,type:'place',source:'saved'};nav('/',{state:{plan:i===1?{from:r.places[0],to:r.places.at(-1),fromPlace:asPlace(r.places[0]),toPlace:asPlace(r.places.at(-1)),stops:r.places.slice(1,-1),stopPlaces:r.places.slice(1,-1).map(asPlace)}:{[j?'to':'from']:r.places[0],[j?'toPlace':'fromPlace']:asPlace(r.places[0])}}})}}>{a}</button>)}
   {i!==2&&<button type="button" onClick={()=>start(r)}>Edit</button>}<button type="button" disabled={task.busy} onClick={()=>remove(r)}>Remove</button></div></div>)}</Card>
 })}</Load></Workspace>
}
function Favourites(){
 const read=useRead('/me/saved'),task=useTask()
 return <Workspace title="Favourites"><Load read={read}>{d=>['vehicle','operator'].map(kind=>{
   const rows=d.rows.filter(r=>r.kind===kind)
   return <Card key={kind}><h2>{label(kind)}s</h2>{!rows.length&&<p role="status" className="empty-state">Save a {kind} from its profile.</p>}
   {rows.map(r=><div className="line row" key={r._id}>{r.item?<Link to={'/'+kind+'s/'+r.target}>{r.item.name}{r.item.available===false?' · Unavailable':''}</Link>:<span>Unavailable {kind}</span>}
   <button type="button" disabled={task.busy} onClick={()=>task.run(async()=>{await submit('/me/saved/'+r._id+'/remove',{});read.retry()})}>Remove</button></div>)}</Card>
 })}</Load><Alert>{task.error}</Alert><Link to="/">Compare rides</Link></Workspace>
}
function Tours(){
 // Rides-only launch scope: no tour listing, itinerary or quote/booking
 // sales controls are rendered, whatever tour inventory exists server-side.
 // Direct /tours links land on this honest unavailable notice instead.
 return <Workspace title="Tours"><Card><h2>Tours are not available for online booking</h2><p>Tripzova currently offers chauffeur-driven rides only. Tour packages cannot be booked or paid for here.</p><Link className="primary" to="/">Book a ride</Link></Card></Workspace>
}
function Shared(){
 const {hash}=useLocation(),[data,set]=useState(null)
 useEffect(()=>{
  set(null)
  let live=true,expiry
  const load=()=>submit('/shared-trip',{token:hash.slice(1)}).then(d=>{if(live){set(d);clearTimeout(expiry);expiry=setTimeout(()=>set(false),Math.max(0,Date.parse(d.expiresAt)-Date.now()))}}).catch(()=>{if(live)set(false)})
  load();const timer=setInterval(load,15000)
  return()=>{live=false;clearTimeout(expiry);clearInterval(timer)}
 },[hash])
 return <Workspace title="Shared trip"><Card>{data===null?<Loader label="Loading shared trip"/>:data&&Date.parse(data.expiresAt)>Date.now()?<><h2>{label(data.state)}</h2><p>Scheduled pickup: {when(data.pickupAt)}</p><small>Status only. No live location. Access expires {when(data.expiresAt)}.</small></>:<Alert>Sharing unavailable. The link may have expired or been revoked.</Alert>}</Card></Workspace>
}
function Cases(){
 const [page,set]=useState(1),read=useRead('/help/cases?page='+page)
 return <Workspace title="Support history"><Load read={read}>{d=><>{!d.rows.length&&<Card><p role="status" className="empty-state">No reports yet. Open support to create one.</p></Card>}{d.rows.map(item=><Ticket key={item._id+item.version} item={item} refresh={read.retry}/>)}<Pages {...{page,set,more:d.more}}/></>}</Load></Workspace>
}
export default function Explore(){
 const {pathname}=useLocation(),{id}=useParams()
 if(pathname==='/places')return <Places/>
 if(pathname==='/favourites')return <Favourites/>
 if(pathname==='/cases')return <Cases/>
 if(pathname==='/shared')return <Shared/>
 if(pathname.startsWith('/tours'))return <Tours/>
 if(pathname==='/rewards')return <Workspace title="Rewards"><Card><h2>Rewards are unavailable</h2><p>Tripzova currently offers chauffeur-driven rides only and does not offer rewards, promotional credits, a stored-value wallet, deposits, transfers or withdrawals.</p><Link to="/">Book a ride</Link></Card></Workspace>
 return <Directory kind={pathname.startsWith('/vehicles/')?'vehicle':'operator'} id={id}/>
}
