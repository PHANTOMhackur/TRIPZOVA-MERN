import {useEffect,useRef,useState} from 'react'
import {Attachments} from './Controls'
import {MessageCircle} from 'lucide-react'
import {Link,useLocation} from 'react-router-dom'
import {useAuth} from './context/AuthContext'
import {Modal,Alert,Loader,Card,useTask,useRead} from './customer/ui'
import {get,label,shortRef,submit,submitKey,when} from './customer/api'
import './admin.css'

export function Conversation({menu,role,contact}){
 const [path,set]=useState([])
 const current=path.at(-1)
 const options=menu.nodes.filter(n=>n.parent===(current?.id||'')&&(!role||n.enabled&&!n.archived&&n.roles.includes(role)))
 return <div className="conversation" aria-live="polite">
 <h3>{current?.question||menu.greeting}</h3>
 <p>{current?.answer||(!options.length&&menu.fallback)}</p>
 {options.map(n=><button type="button" key={n.id} onClick={()=>set([...path,n])}>{n.question}</button>)}
 {current&&<><button type="button" onClick={()=>set(path.slice(0,-1))}>Back</button><button type="button" onClick={()=>set([])}>Main menu</button></>}
 {menu.escalate&&(contact||role)&&<button type="button" className="primary" disabled={!contact} onClick={()=>contact(path.map(n=>n.question).join(' / '))}>Contact support</button>}
 </div>
}
const STATUS={open:'Waiting for an answer',acknowledged:'Seen by support',escalated:'With a senior person',resolved:'Closed'}
export function Ticket({names={},item,staff=false,refresh}){
 const task=useTask(),[more,show]=useState(false),[old,keep]=useState(null)
 const closed=item.status==='resolved',path=(staff?'/control':'/help')+'/cases/'+item._id,form=useRef()
 // Earlier messages, once loaded, stay above newer ones that arrive live:
 // `total` is how many messages there were when they were loaded.
 const total=item.eventsTotal??item.events.length,further=old?old.more:item.eventsMore
 const shown=old?[...old.rows,...item.events.slice(Math.max(0,old.total-(total-item.events.length)))]:item.events
 const earlier=()=>task.run(async()=>{
  const d=await get(path+'/events?before='+(old?old.before:item.eventsBefore))
  keep({rows:[...d.events,...(old?old.rows:item.events)],before:d.eventsBefore,more:d.eventsMore,total:old?old.total:total})
 })
 const move=(status,text)=>task.run(async()=>{
  const box=form.current?.elements.message
  await submit(path,{message:box?.value.trim()||text,status,priority:item.priority||'normal',internal:false,version:item.version})
  if(box)box.value=''
  refresh()
 })
 const who=e=>staff?names[e.actor]||(String(e.actor)===String(item.owner)?'Customer':'Support'):e.from==='support'?'TRIPZOVA support':'You'
 return <Card><div className="item-head case-head"><div><h3>{label(item.category||'Report')}</h3><p>{[staff&&'From '+(names[item.owner]||'a user'),item.booking&&(names[item.booking]?'Trip '+shortRef(names[item.booking]):'About a trip')].filter(Boolean).join(' · ')}</p></div>
 <div className="item-chip">{staff&&item.priority!=='normal'&&<span className="state-chip" data-s="pending">{label(item.priority||'normal')}</span>}<span className="state-chip" data-s={item.status==='open'?'pending':item.status}>{STATUS[item.status]||label(item.status)}</span></div></div>
 {staff&&item.targetAt&&<p>Answer by {when(item.targetAt)}</p>}
 {further&&<button type="button" className="text" disabled={task.busy} onClick={earlier}>Show earlier messages</button>}
 {!item.events.length&&<p role="status">No messages on this case yet.</p>}
 <ol className="talk">{shown.map((e,i)=><li key={i} data-own={staff?String(e.actor)!==String(item.owner)||undefined:e.from!=='support'||undefined}><small>{who(e)} · {when(e.at)}{e.internal?' · Only staff see this':''}</small><p>{e.message}</p></li>)}</ol>
 {closed&&<p role="status" className="case-closed">{staff?'This chat is closed. The customer can still read it.':'This chat is closed. You can still read it, or write again to open it.'}</p>}
 {staff&&closed?<><button type="button" disabled={task.busy} onClick={()=>move('acknowledged','Chat opened again by support.')}>Open again</button><Alert>{task.error}</Alert></>:<form ref={form} onSubmit={e=>{
   e.preventDefault()
   const form=e.currentTarget,values=Object.fromEntries(new FormData(form))
   task.run(async()=>{
    await submit(path,{...values,...(staff&&{status:values.status||item.status,priority:values.priority||item.priority}),internal:values.internal==='on',version:item.version})
    form.elements.message.value='';if(form.elements.internal)form.elements.internal.checked=false
    refresh()
   })
 }}>
 <label>{staff?'Your answer':'Message'}<textarea required name="message" rows={3} maxLength={2000}/></label>
 {staff&&<><div className="case-set"><label>Status<select key={item.status} name="status" defaultValue={item.status==='open'?'acknowledged':item.status}>{Object.entries(STATUS).map(([x,text])=><option key={x} value={x}>{text}</option>)}</select></label>
 <label>Priority<select key={item.priority} name="priority" defaultValue={item.priority}>{['normal','high','urgent'].map(x=><option key={x} value={x}>{label(x)}</option>)}</select></label></div>
 <label><input name="internal" type="checkbox"/> Only staff can see this message</label>
 <button type="button" className="text" aria-expanded={more} onClick={()=>show(!more)}>{more?'Fewer options':'More options'}</button>
 {more&&<label>Give this to another staff member (account ID)<input name="assignTo" autoComplete="off"/></label>}</>}
 <button type="submit" className={staff?'primary':undefined} disabled={task.busy}>{staff?'Send answer':closed?'Reply and reopen':'Reply'}</button>
 {staff&&item.category!=='return-conflict'&&<button type="button" disabled={task.busy} onClick={()=>move('resolved','Chat closed by support.')}>Close chat</button>}<Alert>{task.error}</Alert>
 </form>}
 <Attachments type="case" target={item._id} staff={staff}/></Card>
}
// One form for every signed-in report: the chat panel and the contact page.
const TOPICS=['Question','Complaint','Payment','Lost item','No-show','Dispute','Other']
export function ReportForm({context='',safety=false,trip='',done}){
 const task=useTask(),trips=useRead('/help/trips'),[topic,pick]=useState('')
 const [attempt]=useState(()=>crypto.randomUUID())
 const needed=safety||['No-show','Dispute'].includes(topic),rows=trips.data?.rows||[]
 return <form onSubmit={e=>{
   e.preventDefault()
   const values=Object.fromEntries(new FormData(e.currentTarget))
   task.run(async()=>{
    // Stable key for this form instance: a retry or double submit replays
    // the original case instead of opening a duplicate.
    await submitKey('/help/cases',{...values,kind:safety?'safety':'support',message:[context,values.message].filter(Boolean).join('\n')},attempt)
    done()
   })
 }}>
 {safety?<input type="hidden" name="category" value="Safety"/>:<label>Category<select required name="category" value={topic} onChange={e=>pick(e.target.value)}><option value="">Choose</option>{TOPICS.map(t=><option key={t}>{t}</option>)}</select></label>}
 <label>{needed?'Which trip?':'Which trip? (optional)'}<select key={rows.length} required={needed} name="booking" defaultValue={rows.find(r=>r.number===trip)?.id||''}><option value="">{needed?'Choose a trip':'Not about a trip'}</option>{rows.map(r=><option key={r.id} value={r.id}>{when(r.pickupAt)+' · '+shortRef(r.number)}</option>)}</select></label>
 {needed&&trips.data&&!rows.length&&<p role="status">You have no trips yet, so this report cannot be sent for a trip.{!safety&&' Choose another category.'}</p>}
 {context&&<p>{context}</p>}<label>Details<textarea required name="message" rows={4} maxLength={2000-context.length-1}/></label>
 <button type="submit" className="primary" disabled={task.busy}>Submit report</button><Alert>{task.error}</Alert>
 </form>
}
function Inbox({context,safety}){
 const [page,set]=useState(1),[status,setStatus]=useState('')
 const {data,error,retry}=useRead('/help/cases?page='+page+(status?'&status='+status:''),0,['cases'])
 const [sent,done]=useState(false)
 return <><Alert>Reports here are not monitored emergency dispatch and may not be read immediately. If anyone is in immediate danger, call 112 (local emergency services) now.</Alert>
 {!sent?<ReportForm context={context} safety={safety} done={()=>{done(true);retry();set(1)}}/>
 :<p role="status">Report saved. Our answer will appear below. It is not monitored emergency dispatch and may not be read immediately; if anyone is in immediate danger, call 112 (local emergency services) now.</p>}
 <h3>My reports</h3>
 <label>Filter by status<select value={status} onChange={e=>{setStatus(e.target.value);set(1)}}>
 <option value="">All statuses</option>{['open','acknowledged','escalated','resolved'].map(s=><option key={s} value={s}>{STATUS[s]}</option>)}</select></label>
 <Alert>{error}</Alert>{error&&<button type="button" onClick={retry}>Retry</button>}{!data&&!error&&<Loader/>}{data&&!data.rows?.length&&<p role="status" className="empty-state">No reports yet.</p>}
 {data?.rows.map(item=><Ticket key={item._id} item={item} refresh={retry}/>)}
 <nav aria-label="My reports pagination" className="inline"><span role="status">Page {page}</span>{page>1&&<button type="button" onClick={()=>set(page-1)}>Previous</button>}{data?.more&&<button type="button" onClick={()=>set(page+1)}>Next</button>}</nav></>
}
// The newest conversation, one press away when the chat opens.
function LastChat({item,open}){
 const last=item.events.at(-1)
 return <button type="button" className="last-chat" onClick={open}><b>Your last chat · {label(item.category||'Report')}</b><span>{last?(last.from==='support'?'TRIPZOVA support: ':'You: ')+last.message:'No messages yet'}</span><small>{STATUS[item.status]}{last&&' · '+when(last.at)}</small></button>
}
function Panel({user}){
 const chats=useRead(user&&user.role!=='admin'?'/help/cases?page=1':null,0,['cases'])
 const at=c=>Date.parse(c.events.at(-1)?.at)||0,last=chats.data?.rows?.toSorted((a,b)=>at(b)-at(a))[0]

 const {data,error}=useRead(user?'/help/menu':'/help/public')
 const [mode,set]=useState('menu'),[context,save]=useState('')
 if(mode==='last'&&last)return <><button type="button" onClick={()=>set('menu')}>Main menu</button><Ticket key={last._id} item={last} refresh={chats.retry}/><button type="button" className="text" onClick={()=>set('support')}>All my chats</button></>
 if(mode!=='menu'&&mode!=='last')return <><button type="button" onClick={()=>set('menu')}>Main menu</button><Inbox context={context} safety={mode==='safety'}/></>
 const contact=s=>{save(s.slice(0,1500));set('support')}
 return <>{!navigator.onLine&&<Alert>Offline. Reconnect to load answers and save reports.</Alert>}{last&&<LastChat item={last} open={()=>set('last')}/>}{data?<Conversation menu={data} contact={user?contact:undefined}/>:error?<p>Automated answers unavailable.</p>:<Loader/>}
 {user?<div className="inline"><button type="button" onClick={()=>contact('')}>Support cases</button>
 {user.role!=='partner'&&<button type="button" onClick={()=>{save('');set('safety')}}>Report safety incident</button>}</div>:<Link to="/contact">Contact the team</Link>}</>
}
import {LogoMark} from './components/Logo'
export default function Help(){
 const {user}=useAuth(),[open,set]=useState(false),{pathname}=useLocation()
 useEffect(()=>set(false),[pathname])
 return <><button type="button" className="bubble" aria-label="Open support" aria-haspopup="dialog" aria-expanded={open} onClick={()=>set(true)}><MessageCircle/></button>
 {open&&<Modal title="How can we help?" close={()=>set(false)}><div className="support-brand"><LogoMark size={28}/> Tripzova support</div><Panel key={user?.id||'guest'} user={user}/></Modal>}</>
}
