import {useState} from 'react'
import {Link,Navigate,useLocation,useParams} from 'react-router-dom'
import {CalendarDays,Bell} from 'lucide-react'
import {useAuth} from '../context/AuthContext'
import {Alert,Button,Card,Fare,Field,Loader,Modal,PaymentStatus,Summary,Workspace,useRead,useTask} from './ui'
import {command,money,when,label,shortRef,submit} from './api'
import DateTimePicker from './DateTimePicker'
const groups={'Upcoming':['requested','confirmed','assigned'],'Active':['arrived','in_progress','dropped'],'Completed':['completed'],'Cancelled & rejected':['cancelled','rejected','expired']}
import {AccountLinks,NoticePrefs,Records} from './Records'
import {RoutePreview} from './Journey'
import RouteMap from './RouteMap'
import PushAlerts from './PushAlerts'
import {Profile} from '../Controls'
function List({notifications}){
  const [after,page]=useState(''),[filter,select]=useState('All'),[unreadOnly,setUnread]=useState(false),task=useTask()
  const query=notifications?'/notifications?limit=50'+(unreadOnly?'&unread=1':'')
    :'/bookings?limit=50'+(filter==='All'?'':'&state='+groups[filter].join(','))
  const {data,error,retry}=useRead(query+(after?'&after='+after:''),30000,[notifications?'notices':'bookings'])
  const rows=data?.items
  const mark=(path)=>task.run(async()=>{await submit(path,{});retry()})
  return <Workspace title={notifications?'Notifications':'My trips'} side={<Summary className="summary-late"><h2>Going somewhere?</h2><Link to="/" className="primary">Plan another trip</Link><Link to="/contact">Contact support</Link></Summary>}>
    {notifications&&<><NoticePrefs/><PushAlerts/></>}
    {notifications&&data&&<Card><p role="status" aria-live="polite">{data.unreadCount} unread notification{data.unreadCount===1?'':'s'}.</p>
    <div className="inline"><button type="button" aria-pressed={unreadOnly} onClick={()=>{setUnread(!unreadOnly);page('')}}>{unreadOnly?'Show all':'Show unread only'}</button>
    <button type="button" disabled={task.busy||!data.unreadCount} onClick={()=>mark('/notifications/read-all')}>Mark all as read</button></div>
    <Alert>{task.error}</Alert></Card>}
    {error?<Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>:!rows?<Loader label={notifications?'Loading notifications':'Loading your trips'}/>:<Card>
    {!notifications&&<div className="tabs" role="group" aria-label="Filter trips by status">{['All',...Object.keys(groups)].map(k=><button type="button" aria-pressed={filter===k} className={filter===k?'selected':''} key={k} onClick={()=>{select(k);page('')}}>{k}</button>)}</div>}
    {!rows.length&&<p role="status" className="empty-state">No matching {notifications?'notifications':'trips'} on this page.</p>}
    {rows.map(t=>notifications?<div className="row" key={t._id}><Bell size={17} aria-hidden="true"/> {t.message||label((t.type||'notice').split('/').at(-1))} {!t.readAt&&<strong>Unread</strong>}<small>{when(t.createdAt)}</small>{/^[a-f0-9]{24}$/.test(t.target||'')&&<Link to={'/trips/'+t.target}>Open trip</Link>}{!t.readAt&&<button type="button" disabled={task.busy} aria-label={'Mark notification as read: '+(t.message||label((t.type||'notice').split('/').at(-1)))} onClick={()=>mark('/notifications/'+t._id+'/read')}>Mark read</button>}</div>:<Link className="offer line" to={'/trips/'+t._id} key={t._id}><CalendarDays aria-hidden="true"/><span title={t.bookingNumber}>{shortRef(t.bookingNumber)}<small>{when(t.pickupAt)} · {label(t.state)}</small></span><b>{money(t.duePaise)}</b></Link>)}
    {after&&<button type="button" onClick={()=>page('')}>First page</button>}{data.nextCursor&&<button type="button" onClick={()=>page(data.nextCursor)}>Next page</button>}</Card>}
  </Workspace>
}
function Actions({trip:t,retry}){
  const {user}=useAuth(),task=useTask(),[dialog,set]=useState(null)
  const path='/bookings/'+t.id
  const preview=useRead(dialog==='cancel'?path+'/cancellation-preview':null)
  const act=(action,body)=>task.run(async()=>{
    await command(path+'/'+action,{expectedVersion:t.version,...body},user.id)
    set(null);retry()
  })
  const proposal=t.proposal
  const change=e=>{
    e.preventDefault()
    const form=Object.fromEntries(new FormData(e.currentTarget))
    act('changes',{...form,pickupAt:new Date(form.pickupAt).toISOString(),...(form.returnAt?{returnAt:new Date(form.returnAt).toISOString()}:{})})
  }
  const feedback=<><Alert>{task.error}</Alert>{task.error&&<button type="button" onClick={()=>{task.warn('');retry();set(null)}}>Refresh trip</button>}</>
  return <>
    {t.pinLocked&&<Card><h2>Pickup PIN locked</h2>Verify the vehicle and driver before requesting another PIN. <Button type="button" disabled={task.busy} onClick={()=>act('recover-pin',{})}>Replace pickup PIN</Button></Card>}
    {proposal&&<Card><h2>Review proposed change</h2><p>{proposal.reason}</p><p>{label(proposal.kind)}: {proposal.vehicleDetails?.vehicleName||'Vehicle'} ({String(proposal.vehicle).slice(-5)}) · {when(proposal.quote.journey.pickupAt)}</p>{proposal.vehicleDetails&&<p>{proposal.vehicleDetails.seatCapacity} seats, {proposal.vehicleDetails.luggageCapacity} bags</p>}<Fare quote={proposal.quote}/><p>Difference: {money(proposal.deltaPaise)} · Expires {when(proposal.quote.expiresAt)}</p><Button type="button" disabled={task.busy||Date.parse(proposal.quote.expiresAt)<=Date.now()} onClick={()=>act('approve',{proposalId:proposal.id})}>Accept change</Button><button type="button" disabled={task.busy} onClick={()=>act('decline',{proposalId:proposal.id})}>Decline and keep original</button></Card>}
    {t.reportedCash&&!t.collectedPaise&&<Card><h3>Did you pay {money(t.reportedCash)} in cash?</h3><Button type="button" disabled={task.busy} onClick={()=>act('acknowledge-cash',{amountPaise:t.reportedCash})}>Yes, I paid this amount</Button><Link to="/contact">Report a discrepancy</Link></Card>}
    <div className="inline">
    {!t.specialFare&&!proposal&&['confirmed','assigned'].includes(t.state)&&<button type="button" onClick={()=>set('change')}>Reschedule or report a flight delay</button>}
    {['requested','confirmed','assigned','arrived'].includes(t.state)&&<button type="button" onClick={()=>set('cancel')}>Review cancellation</button>}</div>
    {!dialog&&feedback}
    {dialog&&<Modal title={dialog==='change'?'Change pickup':'Cancel this trip?'} close={()=>set(null)}>
      {dialog==='change'?<form onSubmit={change}><p>Your current reservation stays in place until you accept the new quote.</p><DateTimePicker title="New pickup" name="pickupAt"/>{t.quote.journey.returnAt&&<DateTimePicker title="Return time" name="returnAt"/>}<Field title="Reason or flight delay details" name="reason" maxLength={300}/><Button type="submit" disabled={task.busy}>Request new quote</Button></form>:
      preview.error?<Alert>{preview.error}</Alert>:!preview.data?<Loader label="Loading cancellation fees"/>:<form onSubmit={e=>{e.preventDefault();act('cancel',{reason:e.currentTarget.reason.value,feePaise:preview.data.feePaise})}}>
        <p>Fee: {money(preview.data.feePaise)} · Refund due: {money(preview.data.refundPaise)}</p><Field title="Reason for cancelling" name="reason" maxLength={300}/><Button type="submit" disabled={task.busy||preview.data.version!==t.version}>Confirm cancellation</Button>
        {preview.data.version!==t.version&&<button type="button" onClick={preview.retry}>Update fees</button>}
      </form>}{feedback}
    </Modal>}
  </>
}
import {History} from './Records'
import PaymentDemo from './PaymentDemo'
function Detail({id,statusOnly=false}){
  const {data:t,error,retry}=useRead('/bookings/'+id,10000,['bookings'])
  if(error)return <Workspace title="Trip unavailable"><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Workspace>
  if(!t)return <Workspace title="Loading trip"><Loader label="Loading trip details"/></Workspace>
  const j=t.quote.journey
  if(statusOnly)return <Workspace title="Booking status"><Card><h2>{label(t.state)}</h2>
    <p>{t.bookingNumber} · {when(j.pickupAt)}</p>
    {t.state==='requested'&&<p>Awaiting operator confirmation. Your trip is not confirmed yet.</p>}
    <PaymentStatus trip={t}/><div className="inline"><button type="button" onClick={retry}>Refresh status</button><Link to={'/trips/'+id}>Manage trip</Link></div></Card></Workspace>
  return <Workspace title="Manage booking" side={<Summary><h2>{label(t.state)}</h2><p>{t.bookingNumber}</p>{t.state==='requested'&&<p>Waiting for partner confirmation.</p>}{t.state==='assigned'&&!t.driver&&<p>Driver contact is not available yet.</p>}
    {t.driver&&<p>{t.driver.firstName} · <a href={'tel:+'+t.driver.phone}>{t.driver.phone}</a></p>}
    {t.pin&&<><h3>Pickup PIN: {t.pin}</h3><p>Share only after checking your car and driver. Never share a banking OTP.</p></>}
    <Link to={'/booking-status?id='+id}>Booking status</Link><Link to={'/contact?trip='+t.bookingNumber}>Help or complaint</Link><button type="button" onClick={retry}>Refresh status</button></Summary>}>
    <Card><h2>{j.fromLabel||j.from} &rarr; {j.toLabel||j.to}</h2><p>{when(j.pickupAt)} {j.returnAt&&' · Return '+when(j.returnAt)}</p><p>{t.bookedVehicle?.vehicleName} · {j.riders} {j.riders===1?'rider':'riders'} · {j.bags} {j.bags===1?'bag':'bags'}</p><PaymentStatus trip={t}/></Card>
    <RouteMap journey={j}/>
    <Actions trip={t} retry={retry}/>
    {['requested','confirmed','assigned'].includes(t.state)&&<PushAlerts quiet/>}
    <PaymentDemo trip={t} retryTrip={retry}/>
    <Card>{t.quote.tour&&<h2>{t.quote.tour.title}</h2>}<RoutePreview legs={t.quote.legs}/><Fare quote={t.quote}/></Card><Card><h2>Trip timeline</h2>{t.events.map(e=><div className="line row" key={e.sequence}>{label(e.type)}<small>{when(e.createdAt)}</small></div>)}</Card>
    <Records trip={t}/>
  </Workspace>
}
export default function Trips(){
  const {pathname,search}=useLocation(),{id}=useParams(),{user,logout}=useAuth(),task=useTask()
  if(pathname==='/profile')return <Workspace title="Your profile"><section className="box account-head"><span className="account-initial" aria-hidden="true">{(user.firstName||'?')[0]}</span><div><h2>{user.firstName} {user.lastName}</h2><p>{[user.email,user.phone&&'+'+user.phone].filter(Boolean).join(' · ')}</p></div><button type="button" disabled={task.busy} onClick={()=>task.run(logout)}>Sign out</button><Alert>{task.error}</Alert></section>
    <AccountLinks/><Card><h2>Your details</h2><Profile/></Card>
    <Card><h2>Help with your account</h2><div className="inline"><Link to="/forgot-password">Reset password</Link><Link to="/contact">Ask for help</Link><Link to="/driver/">Driver invitations</Link></div><details><summary>Account ID for support</summary><code>{user.id}</code></details></Card></Workspace>
  const query=new URLSearchParams(search),target=query.get('id')||query.get('bookingId')
  if(pathname==='/records')return <Workspace title="Booking records"><History/></Workspace>
  if(pathname==='/booking-status')return /^[a-f0-9]{24}$/i.test(target)?<Detail key={target} id={target} statusOnly/>:<Navigate replace to="/dashboard"/>
  return id?<Detail id={id}/>:<List notifications={pathname==='/notifications'}/>
}
