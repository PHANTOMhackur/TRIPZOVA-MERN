import {useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {Bell,CalendarDays,ChevronRight,Heart,LifeBuoy,MapPin,ReceiptText} from 'lucide-react'
import {Alert,Button,Card,Modal,useRead,useTask} from './ui'
import {label,shortRef,submit,when,money} from './api'
import {Load} from './Explore'
import {Ticket} from '../Help'

const links=[['/trips','My trips','See and manage your rides',CalendarDays],['/records','Booking records','Past bookings and summaries',ReceiptText],['/places','Saved places','Home, work and regular routes',MapPin],
 ['/favourites','Favourites','Cars and operators you liked',Heart],['/notifications','Notifications','Choose what we tell you',Bell],['/cases','Support history','Your questions and our replies',LifeBuoy]]
export function AccountLinks(){
 return <nav className="account-menu" aria-label="Your account">{links.map(([to,title,text,Icon])=><Link key={to} to={to}><span className="item-icon"><Icon size={20} aria-hidden="true"/></span><span><b>{title}</b><small>{text}</small></span><ChevronRight size={18} aria-hidden="true"/></Link>)}</nav>
}
export function History(){
 const [page,set]=useState(1),[filter,setFilter]=useState({state:'',search:''})
 const query=new URLSearchParams({page,...(filter.state?{state:filter.state}:{}),
   ...(filter.search?{search:filter.search}:{})})
 const read=useRead('/me/records?'+query)
 return <><form className="record-tools" onSubmit={e=>{e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget));set(1);setFilter({state:v.state||'',search:(v.search||'').trim()})}}>
 <label>Status<select name="state" defaultValue=""><option value="">All statuses</option>
 {['requested','confirmed','assigned','arrived','in_progress','dropped','completed','cancelled','rejected','expired'].map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
 <label>Booking number starts with<input name="search" maxLength={40} pattern="[A-Za-z0-9-]*"/></label>
 <button type="submit">Apply filters</button>
 <a href={'/api/v2/me/records?csv=1'+(filter.state?'&state='+filter.state:'')+(filter.search?'&search='+encodeURIComponent(filter.search):'')} download>Download filtered records (CSV)</a></form>
 <Load read={read}>{d=><><p>Booking summaries, not tax invoices or online payment receipts.</p>
 {!d.rows.length&&<p role="status" className="empty-state">No booking records yet.</p>}
 {d.rows.map(b=><Card key={b._id}><h2><Link to={'/trips/'+b._id} title={b.bookingNumber}>{shortRef(b.bookingNumber)}</Link></h2>
 <p>{label(b.state)} · Amount due {money(b.duePaise)} · Cash acknowledged {money(b.collectedPaise)}</p>
 <a href={'/api/v2/me/trips/'+b._id+'/record'} download>Download booking summary</a></Card>)}
 <nav className="inline" aria-label="Booking records pages"><button type="button" disabled={page===1} onClick={()=>set(page-1)}>Previous page</button><span role="status">Page {page}</span><button type="button" disabled={!d.more} onClick={()=>set(page+1)}>Next page</button></nav></>}</Load></>
}
export function NoticePrefs(){
 const read=useRead('/me/preferences'),task=useTask()
 return <Card><h2>Notification preferences</h2><Load read={read}>{d=><>{[['inApp','Receive new in-app notices'],...(d.channels?.email?[['email','Booking updates by email']]:[]),...(d.channels?.sms?[['sms','Important booking updates by SMS']]:[])].map(([key,text])=><label className="inline" key={key}><input type="checkbox" disabled={task.busy} checked={d[key]} onChange={e=>{
  const on=e.target.checked
  task.run(async()=>{await submit('/me/preferences',{[key]:on});read.retry()})
 }}/>{text}</label>)}
 {!d.channels?.email&&!d.channels?.sms&&<p>Email and SMS updates are not switched on for this site yet.</p>}</>}</Load><small>Turning notices off keeps your history. Check trip status in My trips.</small><Alert>{task.error}</Alert></Card>
}
function Review({path,data,retry}){
 const task=useTask(),r=data.review
 const edit=r&&Date.parse(r.createdAt)+data.editSeconds*1000>Date.now()
 return <Card><h2>{r?'Your review':'Review your trip'}</h2>
 {r&&<p>{r.rating} / 5 · {r.status} · {r.body}</p>}
 {(!r||edit)&&<form onSubmit={e=>{
   e.preventDefault()
   const values=Object.fromEntries(new FormData(e.currentTarget))
   task.run(async()=>{await submit(path+'/review',{rating:Number(values.rating),body:values.body,version:r?.version});retry()})
 }}>
 <label>Rating<select required name="rating" defaultValue={r?.rating||''}><option value="">Choose a rating</option>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} / 5</option>)}</select></label>
 <label>Feedback<textarea required name="body" maxLength={1200} defaultValue={r?.body}/></label>
 <p>Reviews are moderated before publication. Leave out names and contact details.</p>
 <Button type="submit" disabled={task.busy}>Submit review</Button></form>}<Alert>{task.error}</Alert></Card>
}
function Sharing({path,share,retry}){
 const task=useTask(),[url,set]=useState('')
 useEffect(()=>{if(!share)set('')},[share?.expiresAt])
 return <Card><h2>Share trip status</h2><p>Anyone with the link can see trip status and pickup time, not locations or contact details.</p>
 {share?<><p>Access expires {when(share.expiresAt)}</p>
 {url&&<label>Private sharing link<input readOnly value={url} onFocus={e=>e.target.select()}/></label>}
 <button type="button" disabled={task.busy} onClick={()=>task.run(async()=>{await submit(path+'/share',{revoke:true});set('');retry()})}>Revoke sharing</button></>:
 <form onSubmit={e=>{
  e.preventDefault()
  const minutes=Number(e.currentTarget.minutes.value)
  task.run(async()=>{const result=await submit(path+'/share',{minutes});set(location.origin+'/shared#'+result.token);retry()})
 }}><label>Link duration in minutes<input name="minutes" required type="number" min="1" max="1440"/></label><Button type="submit" disabled={task.busy}>Create sharing link</Button></form>}
 <Alert>{task.error}</Alert></Card>
}
function Assistance({trip,cases,retry}){
 const task=useTask(),[open,set]=useState(false)
 return <Card><h2>Trip support</h2><p>If anyone is in immediate danger, call 112 (local emergency services) now. Reports here are not monitored emergency dispatch, may not be read immediately, and do not dispatch emergency help.</p>
 <button type="button" onClick={()=>set(true)}>Report a problem</button>
 {open&&<Modal title="Report a trip issue" close={()=>set(false)}><form onSubmit={e=>{
  e.preventDefault()
  const fields=Object.fromEntries(new FormData(e.currentTarget))
  task.run(async()=>{await submit('/help/cases',{booking:trip.id,...fields,kind:fields.category==='Safety'?'safety':'support'});set(false);retry()})
 }}><label>Issue<select name="category">{['No-show','Breakdown','Dispute','Complaint','Safety'].map(v=><option key={v}>{v}</option>)}</select></label>
 <label>What happened?<textarea name="message" required maxLength={2000}/></label><Button type="submit" disabled={task.busy}>Submit issue</Button><Alert>{task.error}</Alert></form></Modal>}
 {cases.map(c=><p key={c._id}>{c.category} · {c.status} · {when(c.createdAt)}</p>)}
 <Link to="/cases">View reports and replies</Link></Card>
}
export function Records({trip}){
 const path='/me/trips/'+trip.id,read=useRead(path)
 return <Load read={read}>{data=><>
 <Card><h2>Booking records</h2><p>Fare and acknowledged cash history. This is not a tax invoice or proof of online payment.</p>
 <a href={'/api/v2'+path+'/record'} download>Download booking summary</a>
 {data.passenger&&<details><summary>Passenger &amp; notes</summary><p>{data.passenger.name} · {data.passenger.phone}</p><p>{data.passenger.instructions}</p><p>{data.passenger.requirements}</p><p>{data.passenger.notes}</p></details>}</Card>
 {(['requested','confirmed','assigned','arrived','in_progress'].includes(trip.state)||data.share)&&<Sharing path={path} share={data.share} retry={read.retry}/>}
 {trip.state==='completed'&&<Review path={path} data={data} retry={read.retry}/>}
 <Assistance trip={trip} cases={data.cases} retry={read.retry}/></>}</Load>
}
