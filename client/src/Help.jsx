import {useEffect,useState} from 'react'
import {Attachments} from './Controls'
import {MessageCircle} from 'lucide-react'
import {Link,useLocation} from 'react-router-dom'
import {useAuth} from './context/AuthContext'
import {Modal,Alert,Loader,Card,Field,useTask,useRead} from './customer/ui'
import {submit,when} from './customer/api'
import axios from 'axios'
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
export function Ticket({names={},item,staff=false,refresh}){
 const task=useTask()
 return <Card><h3>{item.category} · {item.status}</h3>
 <small>{item._id} {item.booking&&' · Booking '+item.booking}</small>
 <Attachments type="case" target={item._id} staff={staff}/>
 {staff&&item.targetAt&&<p>Response target: {when(item.targetAt)}</p>}{staff&&!item.targetAt&&<p><small>No response target is configured; no SLA is claimed for this case.</small></p>}
 {staff&&<p>Reporter {names[item.owner]||item.owner} · Agent {item.agent||'Unassigned'}</p>}
 {item.eventsMore&&<p><small>Showing the latest {item.events.length} of {item.eventsTotal} messages.</small></p>}
 {!item.events?.length&&<p role="status">No messages on this case yet.</p>}{item.events.map((e,i)=><p key={i}><small>{when(e.at)} · {e.status} {e.internal?' · Internal note':''}</small><br/>{e.message}</p>)}
 <form onSubmit={e=>{
   e.preventDefault()
   const form=e.currentTarget,values=Object.fromEntries(new FormData(form))
   task.run(async()=>{
    await submit((staff?'/control':'/help')+'/cases/'+item._id,{...values,internal:values.internal==='on',version:item.version})
    form.reset();refresh()
   })
 }}>
 {staff&&<><label>Assign to staff user ID (blank for me)<input name="assignTo" autoComplete="off"/></label><label>Status<select name="status" defaultValue={item.status}>{['open','acknowledged','escalated','resolved'].map(x=><option key={x}>{x}</option>)}</select></label>
 <label>Priority<select name="priority" defaultValue={item.priority}>{['normal','high','urgent'].map(x=><option key={x}>{x}</option>)}</select></label>
 <label><input name="internal" type="checkbox"/> Internal note only</label></>}
 <label>Message<textarea required name="message" rows={4} maxLength={2000}/></label><button type="submit" disabled={task.busy}>{staff?'Save case update':item.status==='resolved'?'Reply and reopen':'Reply'}</button><Alert>{task.error}</Alert>
 </form></Card>
}
function Inbox({context,safety}){
 const [page,set]=useState(1),[status,setStatus]=useState('')
 const {data,error,retry}=useRead('/help/cases?page='+page+(status?'&status='+status:'')),task=useTask()
 const [attempt]=useState(()=>crypto.randomUUID())
 const [sent,done]=useState(false)
 return <><Alert>Reports here are not monitored emergency dispatch and may not be read immediately. If anyone is in immediate danger, call 112 (local emergency services) now.</Alert>
 {!sent?<form onSubmit={e=>{
   e.preventDefault()
   const values=Object.fromEntries(new FormData(e.currentTarget))
   task.run(async()=>{
    // Stable key for this form instance: a retry or double submit replays
    // the original case instead of opening a duplicate.
    await axios.post('/api/v2/help/cases',{...values,kind:safety?'safety':'support',message:[context,values.message].filter(Boolean).join('\n')},
      {withCredentials:true,headers:{'Idempotency-Key':attempt}})
    done(true);retry();set(1)
   })
 }}>
 <Field title="Category" name="category" list="case-types" maxLength={100}/><datalist id="case-types"><option>Complaint</option><option>Dispute</option><option>No-show</option></datalist>
 <Field title={safety?'Booking ID':'Booking ID (optional)'} required={safety} name="booking"/>
 <p>{context}</p><label>Details<textarea required name="message" maxLength={2000-context.length-1}/></label>
 <button type="submit" className="primary" disabled={task.busy}>Submit report</button><Alert>{task.error}</Alert>
 </form>:<p role="status">Report saved. It is not monitored emergency dispatch and may not be read immediately; if anyone is in immediate danger, call 112 (local emergency services) now.</p>}
 <h3>My reports</h3>
 <label>Filter by status<select value={status} onChange={e=>{setStatus(e.target.value);set(1)}}>
 <option value="">All statuses</option>{['open','acknowledged','escalated','resolved'].map(s=><option key={s} value={s}>{s}</option>)}</select></label>
 <Alert>{error}</Alert>{error&&<button type="button" onClick={retry}>Retry</button>}{!data&&!error&&<Loader/>}{data&&!data.rows?.length&&<p role="status" className="empty-state">No reports yet.</p>}
 {data?.rows.map(item=><Ticket key={item._id+item.version} item={item} refresh={retry}/>)}
 <nav aria-label="My reports pagination" className="inline"><span role="status">Page {page}</span>{page>1&&<button type="button" onClick={()=>set(page-1)}>Previous</button>}{data?.more&&<button type="button" onClick={()=>set(page+1)}>Next</button>}</nav></>
}
function Panel({user}){
 const {data,error}=useRead(user?'/help/menu':'/help/public')
 const [mode,set]=useState('menu'),[context,save]=useState('')
 if(mode!=='menu')return <><button type="button" onClick={()=>set('menu')}>Main menu</button><Inbox context={context} safety={mode==='safety'}/></>
 const contact=s=>{save(s.slice(0,1500));set('support')}
 return <>{!navigator.onLine&&<Alert>Offline. Reconnect to load answers and save reports.</Alert>}{data?<Conversation menu={data} contact={user?contact:undefined}/>:error?<p>Automated answers unavailable.</p>:<Loader/>}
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
