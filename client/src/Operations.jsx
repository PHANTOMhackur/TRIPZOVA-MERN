import DateTimePicker from './customer/DateTimePicker'
import Help from './Help'
import {Attachments} from './Controls'
import {PartnerSettlements,DriverDeclaredWork,CancellationReviewAction} from './OwnerOpsPartner'
import axios from 'axios'
import {useState,useEffect,useId,useRef} from 'react'
import {Link,Navigate,useLocation} from 'react-router-dom'
import {useAuth} from './context/AuthContext'
import {Button,Card,Field,Loader,Alert,Modal,Fare,useRead,useTask} from './customer/ui'
import {command,count as plural,duration,label,money,place,shortRef,when,submit,sendFile} from './customer/api'
import {ArrowUpRight,Activity,BarChart3,Bell,BookOpen,CalendarDays,CarFront,CircleUser,Clock,FileText,HandCoins,History as HistoryIcon,LayoutGrid,LifeBuoy,PenLine,RefreshCw,Route,Users,Wallet} from 'lucide-react'
import RouteMap from './customer/RouteMap'
import PushAlerts from './customer/PushAlerts'
import DashboardShell from './dashboard/DashboardShell'
import './ops.css'

// A car photo is sent, checked by staff, then added to the car by the partner.
function Photo({v,refresh,enabled}){
 const {user}=useAuth(),task=useTask(),hint=useId(),path='/partner/fleet/'+v._id+'/photos'
 const {data,error,retry}=useRead(enabled?path:null),key=useRef()
 if(!enabled)return <p><small>Photo upload is not available yet.</small></p>
 const waiting=data?.rows.filter(r=>['pending','approved','rejected'].includes(r.status)&&!r.expired)||[]
 return <div className="photo-panel"><form aria-describedby={hint} onSubmit={e=>{
   e.preventDefault()
   const form=e.currentTarget,body=new FormData(form)
   // The same key is used again if this photo has to be sent twice.
   key.current??=crypto.randomUUID()
   task.run(async()=>{await sendFile(path+'/stage',body,key.current);key.current=null;form.reset();retry()})
 }}><p id={hint}>Show the outside of the car in daylight, without people. Staff check each photo before customers can see it.</p>
 <label>Vehicle photo, up to 10 MB<input required type="file" accept="image/jpeg,image/png,image/webp" name="file" onChange={()=>{key.current=null}}/></label>
 <Button type="submit" disabled={task.busy}>{task.busy?'Uploading…':'Upload for review'}</Button></form>
 <Alert>{error||task.error}</Alert>
 {waiting.map(r=><div key={r._id}>{r.status!=='rejected'&&<img src={r.url} alt={'Photo of '+v.vehicleNumber+' sent '+when(r.createdAt)} width="140" loading="lazy"/>}
 <p>{r.status==='pending'?'Waiting for review':r.status==='approved'?'Approved. Adding it sends this car back for approval, so it cannot be booked until staff approve it.':'Not accepted: '+r.moderationReason}</p>
 {r.status==='pending'&&<button type="button" disabled={task.busy} onClick={()=>task.run(async()=>{await submit(path+'/'+r._id+'/withdraw',{});retry()})}>Withdraw photo</button>}
 {r.status==='approved'&&<button type="button" disabled={task.busy} onClick={()=>task.run(async()=>{
   await command('/partner/fleet/'+v._id+'/photo',{expectedVersion:v.version,photo:r._id},user.id);retry();refresh()})}>Add to this car</button>}</div>)}</div>
}
function Deadline({at}){
 const [now,set]=useState(Date.now)
 useEffect(()=>{const t=setInterval(()=>set(Date.now()),1000);return()=>clearInterval(t)},[])
 const left=at?Math.max(0,Math.ceil((Date.parse(at)-now)/1000)):0
 return at?<strong role="timer" className="deadline">{!left?'Time is up':left<60?plural(left,'second')+' left':duration(Math.ceil(left/60))+' left to answer'}</strong>:null
}
const Chip=({s,text})=>s?<span className="state-chip" data-s={s}>{text||label(s)}</span>:null
// One list row: what it is, its state, then what can be done.
const Entry=({title,sub,chips,children})=><div className="entry"><div className="entry-head"><div><b>{title}</b>{sub&&<p>{sub}</p>}</div><div className="item-chip">{chips}</div></div>{children}</div>
function Rows({items,render,empty='No records yet.'}){
 const [q,set]=useState(''),[n,page]=useState(0),id=useId()
 const rows=items.filter(i=>JSON.stringify(i).toLowerCase().includes(q.toLowerCase()))
 const start=Math.min(n,Math.max(0,Math.ceil(rows.length/10)*10-10))
 return <Card>{items.length>5&&<><label className="sr-only" htmlFor={id}>Search this list</label><input id={id} type="search" placeholder="Search this list" value={q} onChange={e=>{set(e.target.value);page(0)}}/></>}
 <p role="status" aria-live="polite" className={rows.length?undefined:'empty-state'}>{rows.length?`Showing ${start+1}–${Math.min(start+10,rows.length)} of ${rows.length}`:items.length?'No matching records.':empty}</p>
 {rows.slice(start,start+10).map((i,k)=><div className="row" key={i._id||start+k}>{render(i)}</div>)}
 <div className="inline">{start>0&&<button type="button" onClick={()=>page(start-10)}>Previous</button>}{start+10<rows.length&&<button type="button" onClick={()=>page(start+10)}>Next</button>}</div></Card>
}
// Form labels for the API's field names. Money is typed in rupees and sent in paise.
const fieldNames={branchId:'Branch',userId:'User ID',driverId:'Driver',vehicleId:'Vehicle',vehicleNumber:'Registration number',modelKey:'Vehicle model',categoryKey:'Vehicle category',pin:'Pickup PIN'}
const fieldLabel=(k,t)=>fieldNames[k]||label(k.replace(/Paise$/,'').replace(/[A-Z]/g,m=>' '+m.toLowerCase()))+(t==='money'?' (₹)':'')
function Action({name,path,body={},fields={},defaults={},refresh,onResult}){
 const [open,set]=useState(false),task=useTask(),{user}=useAuth()
 const blocked=Object.values(fields).some(t=>Array.isArray(t)&&!t.length)
 return <><button type="button" onClick={()=>set({body,path})}>{name}</button>{open&&<Modal title={name} close={()=>set(false)}><form onSubmit={e=>{
 e.preventDefault()
 const x={...open.body}
 for(const [k,v] of new FormData(e.currentTarget)){
 x[k]=fields[k]==='number'?Number(v):fields[k]==='money'?Math.round(Number(v)*100):fields[k]==='datetime-local'?new Date(v).toISOString():v.trim()
 }
 task.run(async()=>{const r=await command(open.path,x,user.id);if(r.denied){task.warn('Verification failed');return}set(false);onResult?.(r);refresh()})
 }}>
 {Object.entries(fields).map(([k,t])=>t==='datetime-local'?<DateTimePicker key={k} title={fieldLabel(k,t)} name={k} past/>:<label key={k}>{fieldLabel(k,t)}
 {Array.isArray(t)?<select name={k} required defaultValue={defaults[k]||(t.length===1?t[0].id||t[0]:'')}><option value="">Choose</option>{t.map(v=><option key={v.id||v} value={v.id||v}>{v.name||v}</option>)}</select>:<input name={k} type={t==='money'?'number':t} required defaultValue={defaults[k]} maxLength={300} {...(t==='money'?{inputMode:'decimal',min:0,step:.01}:t==='number'?{inputMode:'numeric'}:t==='password'?{inputMode:'numeric',autoComplete:'one-time-code'}:t==='tel'?{autoComplete:'tel'}:{})}/>}</label>)}
 {blocked&&<p role="status">No eligible option is available for this action right now, so it cannot be submitted.</p>}<Alert>{task.error}</Alert><Button type="submit" disabled={task.busy||blocked}>{task.busy?'Working…':'Confirm '+name.toLowerCase()}</Button></form></Modal>}</>
}
const time='datetime-local',reason={reason:'text'},interval={start:time,end:time}
const specs={vehicleName:'text',modelKey:'text',categoryKey:'text',vehicleType:['sedan','suv','hatchback','muv','tempo_traveller','minibus','bus','other'],fuelType:['petrol','diesel','cng','electric','hybrid','other'],seatCapacity:'number',luggageCapacity:'number'}
const withCategories=(list,current)=>!list?.length?specs:{...specs,categoryKey:[...list.map(c=>({id:c.key,name:c.label})),
 ...(current&&!list.some(c=>c.key===current)?[{id:current,name:current}]:[])]}
function Detail({id,d,partner,refresh}){
 const [conflict,setConflict]=useState(null)
 const {data:b,retry,error}=useRead('/bookings/'+id,7000,['bookings'])
 if(!b)return error?<Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>:<Loader/>
 if(!partner&&b.state==='completed')return <Card><h2>Completed assignment</h2>{b.bookingNumber} / {when(b.completedAt)}</Card>
 const j=b.quote.journey,s=b.state
 const act=(name,key,fields)=><Action name={name} path={'/bookings/'+id+'/'+key} fields={fields} body={{expectedVersion:b.version}} onResult={r=>{if(r?.returnConflict)setConflict(r)}} refresh={()=>{retry();refresh()}}/>
 return <><Card dark><small>{b.bookingNumber} · {label(s)}</small><h2>{j.fromLabel||place(j.from)} to {j.toLabel||place(j.to)}</h2><p>{when(j.pickupAt)} · {b.bookedVehicle?.vehicleName}</p><p>{plural(j.riders,'passenger')}, {plural(j.bags,'bag')}</p>
 <Deadline at={s==='requested'?b.dispatchDue:b.assignmentState==='offered'?b.deadline:null}/></Card>
 <RouteMap journey={j}/>
 {(conflict||b.returnConflict)&&<Card><Alert>Return conflict: the vehicle/driver ready time overlaps the next commitment. An operations exception case{(conflict?.exceptionCase||b.exceptionCase)?' ('+(conflict?.exceptionCase||b.exceptionCase)+')':''} was raised for manual dispatch review. The next trip has not been auto-released or reassigned; check Help/support cases and do not promise the next pickup time until dispatch confirms.</Alert></Card>}
 <Card><h2>Trip controls</h2>
 {b.assignmentState&&<p>Assignment: {b.assignmentState}</p>}
 {b.proposal&&<p>Awaiting customer review: {b.proposal.reason} / {money(b.proposal.deltaPaise)}</p>}
 <div className="inline">{partner?<>{s==='requested'&&<>{act('Accept booking','accept')}{act('Reject','reject',reason)}</>}
 {['confirmed','assigned'].includes(s)&&<>
 {act(s==='assigned'?'Reassign':'Assign driver','assign',{driverId:d.team.filter(m=>m.branch===b.branch&&m.status==='active').map(m=>({id:m.driver._id,name:m.name}))})}
 {!b.delegated&&!b.proposal&&<>{act('Propose replacement','replacements',{vehicleId:d.fleet.filter(v=>v.branch===b.branch&&v._id!==b.vehicle&&v.vehicleStatus==='active').map(v=>({id:v._id,name:v.vehicleNumber})),...reason})}
 {act('Reschedule or flight delay','changes',{pickupAt:time,...(j.returnAt?{returnAt:time}:{}),...reason})}</>}</>}
 {!b.delegated&&['requested','confirmed','assigned','arrived'].includes(s)&&act('Cancel booking','cancel',reason)}</>:<>
 {b.assignmentState==='offered'&&<>{act('Accept offer','driver-accept')}{act('Decline','driver-decline',reason)}</>}
 {s==='assigned'&&b.assignmentState==='accepted'&&act('Arrived at pickup','arrive')}
 {s==='arrived'&&act('Verify PIN and start','start',{pin:'password'})}
 {s==='in_progress'&&act('Reached destination','drop',{evidence:'text'})}
 {s==='dropped'&&!b.reportedCash&&act('Report cash','cash',{amountPaise:'money'})}</>}
 {!b.delegated&&s==='dropped'&&(!b.reportedCash||b.collectedPaise===b.reportedCash)&&act('Complete trip','complete')}</div>
 <p>Due {money(b.duePaise)} · reported {money(b.reportedCash||0)} · acknowledged {money(b.collectedPaise||0)}{b.onlinePaidPaise>0&&<> / paid online {money(b.onlinePaidPaise)}, collect at most {money(Math.max(0,b.duePaise-b.onlinePaidPaise))} in cash</>}</p>
 {b.pickupDetails&&<p>Pickup: {b.pickupDetails.instructions} · Requirements: {b.pickupDetails.requirements}</p>}
 <button type="button" onClick={retry}>Refresh trip</button></Card>
 {partner&&['assigned','arrived'].includes(s)&&<CancellationReviewAction id={id} booking={b} refresh={()=>{retry();refresh()}}/>}
 <Card><Fare quote={b.quote}/></Card>
 <Rows items={b.events} render={e=><>{label(e.type)} / {when(e.createdAt)}</>}/></>
}
function Rates({rates}){
 const rows=Object.entries(rates||{}).filter(([,v])=>v!=null&&typeof v!=='object')
 return rows.length?rows.map(([k,v])=><div className="line" key={k}><span>{fieldLabel(k)}</span><b>{k.endsWith('Paise')?money(v):String(v)}</b></div>):<p>Not configured</p>
}
function Overview({d,partner,root}){
 const {user}=useAuth()
 const trips=d.bookings||d.assignments||[]
 const count=(...states)=>partner?d.summary.filter(r=>states.includes(r._id)).reduce((n,r)=>n+r.count,0):trips.filter(t=>states.includes(t.state)).length
 const fleet=d.fleet||[],active=d.calendar?.filter(c=>Date.parse(c.start)<=Date.now())||[]
 const maintenance=fleet.filter(v=>v.availabilityStatus==='maintenance'||active.some(c=>c.resourceId===v._id&&c.kind==='maintenance')).length
 const available=fleet.filter(v=>v.vehicleStatus==='active'&&v.availabilityStatus==='available'&&Date.parse(v.documentsUntil)>Date.now()&&!active.some(c=>c.resourceId===v._id)).length
 const sum=k=>d.totals[k]||0
 const metrics=partner?{'Fleet':fleet.length,'Drivers':new Set(d.team.map(m=>m.driver?._id)).size,'Requests':count('requested'),'Active trips':count('arrived','in_progress','dropped'),'Available now':available,'Maintenance':maintenance,'Unavailable':fleet.length-available-maintenance,'Upcoming':count('assigned','confirmed'),'Completed':count('completed'),'Cancelled':count('cancelled'),'Gross completed':money(sum('earnings')+sum('commission')),'Earnings':money(sum('earnings')),'Outstanding':money(d.summary.reduce((a,b)=>a+b.outstanding,0))}:{
 'Incoming':count('offered'),'Accepted':count('accepted'),'Completed':count('completed')}
 return <><Card><small>{partner?'OPERATIONS':'DRIVER'}</small><h2>{partner?d.profile?.businessName||d.profile?.displayName||'Fleet overview':d.shifts.some(i=>Date.parse(i.start)<=Date.now()&&Date.parse(i.end)>Date.now())?'On shift':'Off shift'}</h2>
 {!partner&&<p>Park safely before using trip controls.</p>}<Link className="shift-link" to={root+'bookings'}>Review trips <ArrowUpRight size={16}/></Link></Card>
 <div className="metrics">{Object.entries(metrics).map(([k,v],i)=>{const Icon=[CarFront,Users,CalendarDays,Wallet][i%4];return <Card key={k}><Icon size={19}/><small>{k}</small><h2>{v}</h2></Card>})}</div>
 <h2>Needs attention</h2>{trips.filter(t=>['requested','offered','dropped'].includes(t.state)).length?trips.filter(t=>['requested','offered','dropped'].includes(t.state)).map(t=><p key={t._id}><Link to={root+'bookings/'+(t.booking||t._id)}>{label(t.state)} · {t.bookingNumber?shortRef(t.bookingNumber):'Trip …'+String(t.booking).slice(-6)}</Link></p>):<p role="status">Nothing needs attention in the records loaded.</p>}
 {d.more&&Object.entries(d.more).some(([,v])=>v)&&<p><small>Some lists are truncated to the latest records; use History for older entries.</small></p>}
 {partner&&d.team.filter(m=>m.driver?.documentsUntil&&Date.parse(m.driver.documentsUntil)<Date.now()).map(m=><Alert key={m.driver._id}>{m.name}: documents expired</Alert>)}</>
}
function History({partner,driver}){
 const [type,select]=useState('reviews'),[page,set]=useState(1)
 const {data,error}=useRead('/operations/history?type='+type+'&page='+page)
 return <><Card><label>History type<select value={type} onChange={e=>{select(e.target.value);set(1)}}>
 <option value="reviews">Applications</option>{partner&&<option value="bookings">Bookings</option>}{driver&&<option value="assignments">Assignments</option>}</select></label>
 <Alert>{error}</Alert>{!data&&!error&&<Loader/>}</Card>{data&&<Rows empty="No history records for this type yet." items={data.rows} render={r=><Entry title={r.bookingNumber?shortRef(r.bookingNumber):r.booking?'Trip …'+String(r.booking).slice(-6):r.kind==='pricing'?'Price request':(r.kind==='vehicle'?'Car':r.kind==='commercial'?'Business':label(r.kind))+' papers'} sub={when(r.createdAt)} chips={<Chip s={r.state||r.status}/>}/>}/>}
 <div className="inline">{page>1&&<button type="button" onClick={()=>set(page-1)}>Newer</button>}{data?.more&&<button type="button" onClick={()=>set(page+1)}>Older</button>}</div></>
}

// Tranche 9 read models. Aggregates of recorded bookings/assignments only;
// neither view calculates a payout or driver pay.
function PartnerAnalytics(){
 const {data,error,retry}=useRead('/partner/analytics?months=6')
 if(error)return <Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>
 if(!data)return <Loader label="Loading monthly performance"/>
 return <Card><h2>Monthly performance</h2>
 <p>{data.basis} ({data.timezone}).</p>
 {data.rating&&<p role="status">Published rating {data.rating.average.toFixed(1)} out of 5 from {data.rating.count} reviews.</p>}
 <div className="scroll" tabIndex={0} role="region" aria-label="Monthly performance table"><table>
 <caption className="sr-only">Bookings and recorded amounts by pickup month</caption>
 <thead><tr><th scope="col">Month</th><th scope="col">Bookings</th><th scope="col">Completed</th><th scope="col">Cancelled</th><th scope="col">Gross completed</th><th scope="col">Cash acknowledged</th><th scope="col">Outstanding</th></tr></thead>
 <tbody>{data.months.map(m=><tr key={m.month}><th scope="row">{m.month}</th><td>{m.bookings}</td><td>{m.completed}</td><td>{m.cancelled}</td><td>{money(m.grossCompletedPaise)}</td><td>{money(m.collectedPaise)}</td><td>{money(m.outstandingPaise)}</td></tr>)}</tbody>
 </table></div></Card>
}
function DriverActivity(){
 const {data,error,retry}=useRead('/driver/activity?months=6')
 if(error)return <Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>
 if(!data)return <Loader label="Loading trip activity"/>
 return <Card><h2>Trip activity</h2><p>{data.note}</p>
 <p role="status">{data.totals.completed} completed of {data.totals.assignments} assignments in the last {data.months.length} months ({data.timezone}).</p>
 <div className="scroll" tabIndex={0} role="region" aria-label="Monthly trip activity table"><table>
 <caption className="sr-only">Assignments and completed trips by month</caption>
 <thead><tr><th scope="col">Month</th><th scope="col">Assignments</th><th scope="col">Completed</th></tr></thead>
 <tbody>{data.months.map(m=><tr key={m.month}><th scope="row">{m.month}</th><td>{m.assignments}</td><td>{m.completed}</td></tr>)}</tbody>
 </table></div></Card>
}
const NEWS={partner:{bookings:{text:'New booking request',to:'/partner/bookings'}},driver:{bookings:{text:'New trip offer',to:'/driver/bookings'}}}
export default function Operations(){
 const {pathname}=useLocation(),{user,checkingSession,logout}=useAuth()
 const partner=pathname.startsWith('/partner'),root=partner?'/partner/':'/driver/'
 const [offline,setOffline]=useState(!navigator.onLine)
 useEffect(()=>{const update=()=>setOffline(!navigator.onLine);window.addEventListener('offline',update);window.addEventListener('online',update);return()=>{window.removeEventListener('offline',update);window.removeEventListener('online',update)}},[])
 const [page,id]=pathname.slice(root.length).replace('.html','').split('/')
 const tabs=['overview','bookings',...(partner?['vehicles','drivers','calendar','earnings','analytics','settlements']:['shifts','declared','activity']),'notifications','history','profile']
 const tabLabel=t=>({bookings:partner?'Bookings':'Trips',vehicles:'Fleet',calendar:'Dispatch',shifts:'Shift',drivers:'Drivers',earnings:'Earnings',settlements:'Settlements',declared:'Declared work'}[t]||label(t))
 const allowed=user&&(partner?user.role==='partner':['driver','customer','traveller'].includes(user.role))
 const {data:d,error,retry}=useRead(allowed?'/operations':null,20000,['bookings','reviews','fleet'])
 const notices=useRead(allowed&&page==='notifications'?'/notifications?limit=50':null,20000,['notices'])
 const task=useTask()
 useEffect(()=>{document.body.classList.add('tripzova-page-ready');document.body.removeAttribute('aria-busy');document.title='Tripzova | '+(partner?'Partner':'Driver');window.scrollTo({top:0,behavior:'instant'})},[pathname])
 if(checkingSession)return <div className="tz ops dash-loading"><main className="wrap"><Loader/></main></div>
 if(!user)return <Navigate to={'/login?redirect='+encodeURIComponent(pathname)} replace/>
 const action=(name,path,fields,body,defaults)=><Action {...{name,path,fields,body,defaults,refresh:retry}}/>
 if(d?.onboarding)return <><DashboardShell variant="ops" roleLabel="Partner" title="Partner onboarding"
  userLabel={[user.firstName,user.lastName].filter(Boolean).join(' ')||user.email} userSub={user.email}
  groups={[{title:'Onboarding',items:[{key:'onboarding',to:'/partner/overview',label:'Document review',icon:FileText}]}]}
  activeKey="onboarding" onSignOut={logout}>
 <div className="stack dash-narrow"><h1>Partner document review</h1>
 <Alert>{offline?'Offline. Records may be stale.':error}</Alert>
 <Card><h2>Application status: {label(user.partnerStatus||'pending')}</h2>
 <p>{user.partnerStatus==='rejected'?'Your partner application was not approved. You can review the decision below and submit document references for your own review only.':'Your partner application is awaiting approval.'} Fleet, bookings, dispatch and earnings stay unavailable until the application is approved; submitting a document does not approve it or verify the document.</p>
 {action('Submit document reference','/operations/documents',{reference:'text',expiresAt:time})}
 <p><small>Use a review reference only, not licence numbers or document images.</small></p></Card>
 <Card><h2>Your reviews</h2>
 {!d.reviews?.length?<p role="status">No review has been opened yet. If you have just applied, check back here for its status.</p>:
 d.reviews.map(r=><section className="row" key={r._id}><h3>{label(r.kind||'review')} · {label(r.status)}</h3>
 <p>Submitted {when(r.createdAt)}{r.documentsUntil?' · Documents until '+when(r.documentsUntil):''}</p>
 {r.decisionReason&&<p>Decision: {r.decisionReason}</p>}
 <Attachments type="review" target={r._id}/></section>)}
 {d.more?.reviews&&<p><small>Showing the latest reviews only.</small></p>}
 <p><Link to="/contact">Contact support about onboarding</Link></p></Card>
 </div><Help/></DashboardShell></>
 const branches=d?.branches.filter(b=>b.status==='active'&&!b.roles.includes('dispatcher'))
 function content(){
 if(!allowed)return <Card>Access unavailable. Account: {user.role} {user.partnerStatus}<Link to="/contact">Contact support</Link></Card>
 if(error)return <Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>
 if(!d)return <Loader/>
 if(page==='history')return <History partner={partner} driver={d.driver}/>
 if(page==='notifications')return notices.error?<Card><Alert>{notices.error}</Alert><button type="button" onClick={notices.retry}>Retry</button></Card>:notices.data?<>
 <PushAlerts/>
 <Card><p role="status" aria-live="polite">{notices.data.unreadCount} unread notification{notices.data.unreadCount===1?'':'s'}.</p>
 <button type="button" disabled={task.busy||!notices.data.unreadCount} onClick={()=>task.run(async()=>{await submit('/notifications/read-all',{});notices.retry()})}>Mark all as read</button>
 <Alert>{task.error}</Alert></Card>
 <Rows empty="No notifications yet." items={notices.data.items} render={i=><>{i.message||label((i.type||'notice').split('/').at(-1))} {!i.readAt&&<strong>Unread</strong>} / {when(i.createdAt)}{!i.readAt&&<button type="button" disabled={task.busy} aria-label={'Mark notification as read: '+(i.message||label((i.type||'notice').split('/').at(-1)))} onClick={()=>task.run(async()=>{await submit('/notifications/'+i._id+'/read',{});notices.retry()})}>Mark read</button>}</>}/></>:<Loader/>
 if(page==='profile'||page==='settings')return <Card><h2>{user.firstName} {user.lastName}</h2><p>{[user.email,user.phone&&'+'+user.phone].filter(Boolean).join(' · ')}</p><details><summary>Account ID for support</summary><code>{user.id}</code></details><div className="inline"><Link to="/forgot-password">Reset password</Link><Link to="/contact">Support and safety enquiries</Link></div>
 {partner?<><p>{d.profile?.businessName||'No business details yet'} <Chip s={user.partnerStatus}/></p><div className="inline">{action('Business details','/partner/profile',{displayName:'text',businessName:'text',city:'text',address:'text',phone:'tel'},{expectedVersion:d.profile?.__v||0},d.profile||{})}
 {d.profile&&action('Invite dispatcher','/partner/staff',{branchId:branches.filter(b=>b.roles.includes('owner')),userId:'text'})}
 {d.staffList.map(m=><p key={m._id}>Dispatcher …{String(m.user).slice(-6)} · {label(m.status)} {action('Revoke','/partner/staff/'+m._id+'/revoke')}</p>)}
 {d.profile&&action('Create branch','/partner/branches',{branchCode:'text'})}</div></>:<p>Driver: {d.driver?label(d.driver.status):'waiting for an invitation'} · Papers: {d.driver?.documentsUntil?'valid until '+when(d.driver.documentsUntil):'not approved yet'}</p>}
 {(partner||d.driver)&&<><p>Use a review reference only, not licence numbers or document images. Submission does not verify a document.</p>{action('Submit document reference','/operations/documents',{reference:'text',expiresAt:time})}</>}
 {!d.reviews?.length&&<p role="status">No document reviews yet.</p>}{d.reviews.map(r=><div className="row" key={r._id}><Entry title={r.kind==='pricing'?'Price request':(r.kind==='vehicle'?'Car':r.kind==='commercial'?'Business':label(r.kind))+' papers'} sub={['Sent '+when(r.createdAt),r.documentsUntil&&'valid until '+when(r.documentsUntil),r.decisionReason].filter(Boolean).join(' · ')} chips={<Chip s={r.status}/>}>{r.kind!=='pricing'&&<Attachments type="review" target={r._id}/>}</Entry></div>)}
 {d.branches.map(b=><div key={b.id}>Branch {b.name} <Chip s={b.status}/> {b.status==='invited'&&partner&&action('Accept dispatch access','/partner/staff/'+b.membership+'/join')}{b.status==='invited'&&!partner&&action('Join branch','/drivers/'+d.driver._id+'/join',{}, {branchId:b.id})}</div>)}</Card>
 if(page==='bookings')return id?<Detail {...{id,d,partner,refresh:retry}}/>:<>{d.more?.bookings&&<p>Latest bookings only. See History for older bookings.</p>}{d.more?.assignments&&<p>Latest assignments only. See History for older assignments.</p>}<Rows empty={partner?'No bookings yet.':'No trip assignments yet.'} items={d.bookings||d.assignments} render={b=><Entry title={b.pickupAt?'Pickup '+when(b.pickupAt):b.bookingNumber?shortRef(b.bookingNumber):'Trip …'+String(b.booking).slice(-6)} sub={b.pickupAt&&b.bookingNumber?'Booking '+shortRef(b.bookingNumber):''} chips={<Chip s={b.state}/>}><Deadline at={b.state==='requested'?b.dispatchDue:b.state==='offered'?b.deadline:null}/>{(partner||b.active||b.state==='completed')&&<Link to={root+'bookings/'+(b.booking||b._id)}>Open trip</Link>}</Entry>}/></>
 if(page==='shifts')return <><Card>{Number.isFinite(d.duty)&&Number.isFinite(d.rest)?<>Configured duty limit {d.duty/3600} hours / minimum rest {d.rest/60} minutes. Adding a shift does not guarantee assignments.</>:'Shift rules are not available from the server right now.'}{branches.length>0&&action('Add shift','/shifts',{branchId:branches,...interval})}</Card><Rows empty="No upcoming shifts. Add a shift to show availability; it does not guarantee work." items={d.shifts} render={s=><>{when(s.start)} to {when(s.end)}</>}/></>
 if(page==='drivers')return <>{action('Invite verified driver','/drivers',{branchId:branches,userId:'text'})}<Rows empty="No drivers in your branches yet." items={d.team} render={m=><Entry title={m.name} sub={'Papers: '+(m.driver?.documentsUntil?'valid until '+when(m.driver.documentsUntil):'not approved yet')} chips={<><Chip s={m.status}/>{m.driver?.status!=='approved'&&<Chip s={m.driver?.status} text="Waiting for approval"/>}</>}>{m.status==='suspended'&&action('Reinstate','/partner/drivers/'+m.driver._id+'/reinstate',reason,{branchId:m.branch,expectedVersion:m.version})}{m.status==='active'&&action('Suspend','/partner/drivers/'+m.driver._id+'/suspend',{}, {branchId:m.branch,expectedVersion:m.version})}</Entry>}/></>
 if(page==='vehicles')return <>{action('Register vehicle','/partner/fleet',{branchId:branches,vehicleNumber:'text',...withCategories(d.vehicleCategories)})}
 {d.oldCars?.length>0&&<Card><h2>Cars from the old site</h2><p>Bring a car over by adding its missing details. It is then checked again before customers can book it.{!branches.length&&' Create a branch first.'}</p>
 {d.oldCars.map(v=><div className="row line" key={v._id}><span><b>{v.vehicleName}</b> · {v.vehicleNumber}</span>{action('Bring over','/partner/fleet',{branchId:branches,...withCategories(d.vehicleCategories)},{vehicleNumber:v.vehicleNumber},v)}</div>)}</Card>}
 <Rows empty="No vehicles registered yet." items={d.fleet} render={v=>{
 const base='/partner/fleet/'+v._id+'/',version={expectedVersion:v.version}
 return <Entry title={v.vehicleName} sub={[v.vehicleNumber,plural(v.seatCapacity,'seat'),plural(v.luggageCapacity,'bag')].join(' · ')} chips={v.vehicleStatus==='inactive'?<Chip s="inactive" text="Archived"/>:<Chip s={v.adminApproval} text={v.adminApproval==='pending'?'Waiting for approval':v.adminApproval==='rejected'?'Refused':'Approved'}/>}>
 <Action name="Send car papers" path="/operations/documents" fields={{reference:'text',expiresAt:time}} body={{vehicleId:v._id}} refresh={retry}/>
 {v.vehiclePhotos?.length?v.vehiclePhotos.map(src=><img key={src} alt={'Approved photo of '+v.vehicleName+' '+v.vehicleNumber} width="140" loading="lazy" src={src}/>):null}{v.vehicleStatus!=='inactive'&&<Photo v={v} refresh={retry} enabled={!!d.photosEnabled}/>}
 <details><summary>Prices for this car</summary><Rates rates={d.rates[v._id]}/></details>
 {v.vehicleStatus!=='inactive'&&<div className="inline">{action('Propose rates','/partner/rate-proposals',{depot:'text',from:'text',to:'text',...Object.fromEntries('fixedPaise perKmPaise rentalBasePaise rentalMinutes rentalMeters extraKmPaise extraMinutePaise minimumKm allowancePaise tollsPaise parkingPaise waitMinutePaise additionalPaise'.split(' ').map(k=>[k,k.endsWith('Paise')?'money':'number']))},{vehicleId:v._id})}
 {action('Edit',base+'edit',withCategories(d.vehicleCategories,v.categoryKey),version,v)}{action('Archive',base+'archive',{},version)}{action('Block time','/partner/blocks',{kind:['maintenance','offline','blocked'],...interval,...reason},{branchId:v.branch,vehicleId:v._id})}</div>}</Entry>
 }}/></>
 if(page==='calendar')return <Rows empty="No dispatch commitments or blocks in the loaded window." items={d.calendar} render={c=><Entry title={d.fleet.find(v=>v._id===c.resourceId)?.vehicleNumber||d.team.find(m=>m.driver?._id===c.resourceId)?.name||'Blocked time'} sub={when(c.start)+' to '+when(c.end)} chips={<Chip s={c.kind}/>}>{c.blockOwner===user.id&&action('Release','/partner/blocks/'+c.hold+'/release',reason)}</Entry>}/>
 if(page==='analytics'&&partner)return <PartnerAnalytics/>
 if(page==='activity'&&!partner)return <DriverActivity/>
 if(page==='settlements'&&partner)return <PartnerSettlements/>
 if(page==='declared'&&!partner)return <DriverDeclaredWork/>
 if(page==='earnings')return <><Card dark><h2>Statement</h2>Latest 100 entries; totals cover all authorized entries. Calculated only. Negative net pending means owed, not paid out.
 {['commission','earnings','net_pending','cash','refund_due','adjustment','settlement_adjustment'].map(k=><div className="line" key={k}>{label(k)}<b>{money(d.totals[k]||0)}</b></div>)}
 <p>Adjusted net pending: {money((d.totals.settlement_adjustment||0)+(d.totals.net_pending||0))}</p>
 Reported cash: {money(d.summary.reduce((a,b)=>a+b.cash,0))}<p><small>Online payments and payouts are disabled. Figures are calculated records only, not money sent.</small></p>
 <a href="/api/v2/partner/statements?csv=1" download>Download statement entries (CSV)</a></Card><Rows empty="No ledger entries yet. Online payments and payouts are disabled; nothing here is a payout promise." items={d.ledger} render={l=><Entry title={label(l.kind)} sub={when(l.createdAt)} chips={<b>{money(l.amountPaise)}</b>}/>}/></>
 return <Overview {...{d,partner,root}}/>
 }
 const tabIcons={overview:LayoutGrid,bookings:partner?BookOpen:Route,vehicles:CarFront,drivers:Users,calendar:CalendarDays,earnings:Wallet,analytics:BarChart3,settlements:HandCoins,shifts:Clock,declared:PenLine,activity:Activity,notifications:Bell,history:HistoryIcon,profile:CircleUser}
 const tabItem=t=>({key:t,to:root+t,label:tabLabel(t),icon:tabIcons[t]})
 const groupDefs=partner?[['Main',['overview','bookings']],['Fleet & team',['vehicles','drivers','calendar']],['Money',['earnings','settlements','analytics']],['Account',['notifications','history','profile']]]
  :[['Main',['overview','bookings']],['Work',['shifts','declared','activity']],['Account',['notifications','history','profile']]]
 const groups=[...groupDefs.map(([title,keys])=>({title,items:keys.filter(k=>tabs.includes(k)).map(tabItem)})).filter(g=>g.items.length),
  {title:'Support',items:[{key:'help',to:'/contact',label:'Help',icon:LifeBuoy}]}]
 return <><DashboardShell variant="ops" roleLabel={partner?'Partner':'Driver'} title={tabLabel(page||'overview')}
  userLabel={[user.firstName,user.lastName].filter(Boolean).join(' ')||user.email} userSub={user.email}
  groups={groups} activeKey={page||'overview'}
  bottomKeys={partner?['overview','bookings','vehicles','earnings']:['overview','bookings','shifts','activity']}
  news={allowed?partner?NEWS.partner:NEWS.driver:null} onSignOut={()=>task.run(logout)} signOutDisabled={task.busy}
  headerExtra={<button type="button" className="dash-refresh" aria-label="Refresh records" onClick={retry}><RefreshCw size={18} aria-hidden="true"/></button>}>
 <div className="stack" key={pathname}><h1>{tabLabel(page||'overview')}</h1><Alert>{offline?'Offline. Records may be stale.':task.error}</Alert>{content()}
 {!partner&&<small>If anyone is in immediate danger, call 112 (local emergency services) now. Safety reports are not monitored emergency dispatch and there is no live SOS dispatch.</small>}</div><Help/></DashboardShell></>
}