import {useState,useEffect} from 'react'
import {useLocation} from 'react-router-dom'
import {useAuth} from './context/AuthContext'
import {Alert,Loader,Card,Modal,useRead,useTask} from './customer/ui'
import {get,submit,label,when} from './customer/api'
import {Conversation} from './Help'
import {Security,Settings} from './Controls'
import AdminRecords,{adminTitle} from './AdminRecords'
import OwnerOpsAdmin,{OWNER_OPS_AREAS} from './OwnerOpsAdmin'
import DashboardShell from './dashboard/DashboardShell'
import {Activity,BadgeCheck,BarChart3,Bell,BookOpen,Building2,CalendarDays,CarFront,ClipboardList,Copy,EyeOff,FileText,Gavel,HandCoins,HeartPulse,Image as ImageIcon,History,KeyRound,LayoutGrid,LifeBuoy,ListChecks,Mail,Lock,MessageSquare,Receipt,Scale,ScrollText,Settings as SettingsIcon,ShieldAlert,Ticket as TicketIcon,Undo2,Users,Wallet} from 'lucide-react'
import './admin.css'

const roles=['customer','partner','driver']
function Editor({data,retry}){
 const [menu,set]=useState(data.menu||{nodes:[],greeting:'',fallback:'',escalate:true})
 const [preview,show]=useState(''),[notice,say]=useState(''),[search,setSearch]=useState(''),task=useTask()
 const change=patch=>{set({...menu,...patch});say('')}
 const edit=(id,patch)=>change({nodes:menu.nodes.map(n=>n.id===id?{...n,...patch}:n)})
 function move(i,d){
   const nodes=[...menu.nodes]
   nodes.splice(i+d,0,...nodes.splice(i,1))
   change({nodes})
 }
 function save(publish){
   task.run(async()=>{
     await submit('/control/menu',{menu,revision:data.revision,publish})
     say(publish?'Published.':'Draft saved.')
     retry()
   })
 }
 return <><h2>Answer library · revision {data.revision}</h2>
 <p role="status">{menu.nodes.length} question{menu.nodes.length===1?'':'s'}. Publishing is blocked while any visible question has no answer and no follow-up questions, or while sibling questions repeat for the same audience. Drafts may stay unfinished.</p>
 <label>Search questions<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Filter by question or answer text"/></label>
 <Card>{['greeting','fallback'].map(k=><label key={k}>{label(k)}<input maxLength={300} value={menu[k]} onChange={e=>change({[k]:e.target.value})}/></label>)}
 <label><input type="checkbox" checked={menu.escalate} onChange={e=>change({escalate:e.target.checked})}/> Offer human support</label></Card>
 {menu.nodes.map((n,i)=>({n,i})).filter(({n})=>!search||(n.question+' '+n.answer).toLowerCase().includes(search.toLowerCase())).map(({n,i})=><Card key={n.id}>
 <label>Question {i+1}<input value={n.question} maxLength={180} onChange={e=>edit(n.id,{question:e.target.value})}/></label>
 <label>Answer<textarea maxLength={2000} value={n.answer} onChange={e=>edit(n.id,{answer:e.target.value})}/></label>
 <label>Parent<select value={n.parent} onChange={e=>edit(n.id,{parent:e.target.value})}><option value="">Main menu</option>
 {menu.nodes.filter(x=>x!==n).map(x=><option key={x.id} value={x.id}>{x.question}</option>)}</select></label>
 <div className="tools">{roles.map(r=><label key={r}><input type="checkbox" checked={n.roles.includes(r)} onChange={e=>edit(n.id,{roles:e.target.checked?[...n.roles,r]:n.roles.filter(x=>x!==r)})}/>{label(r)}</label>)}
 {['enabled','archived'].map(k=><label key={k}><input type="checkbox" checked={n[k]} onChange={()=>edit(n.id,{[k]:!n[k]})}/>{label(k)}</label>)}
 <button type="button" disabled={!i} aria-label={'Move question up: '+(n.question||(i+1))} onClick={()=>move(i,-1)}>Up</button><button type="button" disabled={i===menu.nodes.length-1} aria-label={'Move question down: '+(n.question||(i+1))} onClick={()=>move(i,1)}>Down</button></div></Card>)}
 <div className="tools"><button type="button" onClick={()=>change({nodes:[...menu.nodes,{id:crypto.randomUUID(),question:'',answer:'',roles,parent:'',enabled:true,archived:false}]})}>Add question</button>
 <button type="button" onClick={()=>show('customer')}>Preview</button>
 <button type="button" disabled={task.busy} onClick={()=>save(false)}>Save draft</button>
 <button type="button" className="primary" disabled={task.busy} onClick={()=>save(true)}>Publish</button></div>
 <Alert>{task.error}</Alert><p role="status" aria-live="polite">{notice}</p>
 {preview&&<Modal title="Preview" close={()=>show('')}><select aria-label="Audience" value={preview} onChange={e=>show(e.target.value)}>{roles.map(r=><option key={r}>{r}</option>)}</select><Conversation menu={menu} key={preview} role={preview}/></Modal>}
 <h3>Published versions</h3><div className="tools">{data.history.map(h=><button type="button" key={h.revision} onClick={()=>task.run(async()=>{
   const old=await get('/control/menu?restore='+h.revision)
   set(old.menu);say('Restored in editor only. Publish to make live.')
 })}>Restore #{h.revision} · {when(h.createdAt)}</button>)}</div></>
}
function Verification(){
 const task=useTask(),[until,set]=useState('')
 return <form className="tools" onSubmit={e=>{
   e.preventDefault()
   const form=e.currentTarget,code=form.elements.factor.value
   form.reset()
   task.run(async()=>set((await submit('/control/verify',{code})).staffUntil))
 }}>
 <label>One-time staff code<input type="password" inputMode="numeric" autoComplete="one-time-code" required name="factor"/></label>
 <button type="submit" disabled={task.busy}>Verify for changes</button>
 {until&&<span role="status">Verified until {when(until)}</span>}<span><small>Staff reads and changes need an unexpired verification.</small></span><Alert>{task.error}</Alert></form>
}
// Car photos partners sent. Customers see none of them before approval here.
function PhotoReview(){
 const [after,go]=useState(''),{data,error,retry}=useRead('/control/photos'+(after?'?after='+after:'')),task=useTask()
 return <><h1>Car photos</h1><p>Approve only clear photos of the car itself. Refuse photos that show people, documents, phone numbers or another company&apos;s logo.</p>
 {error?<Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>:!data?<Loader/>:!data.rows.length?<p role="status" className="empty-state">No photos are waiting.</p>
 :data.rows.map(r=><Card key={r._id}><img className="review-photo" src={r.url} alt={'Car photo sent '+when(r.createdAt)}/>
 <p>{[data.names?.[r.vehicle],data.names?.[r.owner],when(r.createdAt)].filter(Boolean).join(' · ')}</p>
 {r.expired?<p>This photo expired. The partner can send it again.</p>:<form onSubmit={e=>{
   e.preventDefault()
   const reason=e.currentTarget.elements.reason.value,decision=e.nativeEvent.submitter.value
   task.run(async()=>{await submit('/control/photos/'+r._id+'/decision',{decision,reason,expectedVersion:r.version});retry()})
 }}><label>Reason (the partner sees this)<input required name="reason" maxLength={180}/></label>
 <button type="submit" className="primary" value="approved" disabled={task.busy}>Approve photo</button> <button type="submit" value="rejected" disabled={task.busy}>Refuse photo</button></form>}</Card>)}
 <Alert>{task.error}</Alert>
 <nav aria-label="Pagination" className="tools">{after&&<button type="button" onClick={()=>go('')}>Newest</button>}{data?.more&&<button type="button" onClick={()=>go(data.nextCursor)}>Next</button>}</nav></>
}
// Daily work first. Rarely needed technical pages stay folded under Advanced.
const ADMIN_GROUPS=[
 ['Daily work',['overview','bookings','approvals','fleet','drivers','accounts','photos','support','enquiries','safety']],
 ['Money',['settlements','ledger','cancellation-reviews','commission-agreements','refund-reversal','reconcile']],
 ['Setup',['settings','launch-invites','branches','menu','staff','privacy']],
 ['Advanced',['schedule','assignments','events','members','documents','duplicates','notices','jobs','health','launch-metrics','audit','denials']],
]
const NEWS={bookings:{text:'New booking request',to:'/admin/bookings?state=requested'},support:{text:'New support report',to:'/admin/support'},enquiries:{text:'New contact message',to:'/admin/enquiries?state=new'},safety:{text:'New safety report',to:'/admin/safety'},approvals:{text:'New papers to check',to:'/admin/approvals'},fleet:{text:'A car is waiting for approval',to:'/admin/fleet?state=pending'},drivers:{text:'A driver is waiting for approval',to:'/admin/drivers?state=pending'},accounts:{text:'A new partner is waiting',to:'/admin/accounts'}}
const ADMIN_ICONS={overview:LayoutGrid,accounts:Users,approvals:BadgeCheck,drivers:KeyRound,fleet:CarFront,photos:ImageIcon,schedule:CalendarDays,bookings:BookOpen,events:Activity,assignments:ListChecks,ledger:Wallet,support:LifeBuoy,enquiries:Mail,safety:ShieldAlert,menu:MessageSquare,jobs:Bell,audit:ScrollText,denials:Lock,privacy:EyeOff,staff:Users,settings:SettingsIcon,branches:Building2,members:Users,notices:Bell,documents:FileText,duplicates:Copy,health:HeartPulse,reconcile:Scale,'commission-agreements':Receipt,settlements:HandCoins,'refund-reversal':Undo2,'cancellation-reviews':Gavel,'launch-invites':TicketIcon,'launch-metrics':BarChart3}
export default function Admin(){
 const {user,logout}=useAuth(),{pathname,search}=useLocation(),path=pathname.split('/')[2]?.replace('.html','')
 const {data,error}=useRead('/control/me')
 const scopes=data?.scopes||[]
 const areas={accounts:'access',privacy:'access',denials:'access',staff:'access',audit:'access',ledger:'finance',reconcile:'finance',menu:'content',photos:'content',support:'support',enquiries:'support',safety:'safety',settings:'settings',...Object.fromEntries(Object.entries(OWNER_OPS_AREAS).map(([n,a])=>[n,a.scope]))}
 const names=['overview','accounts','approvals','drivers','fleet','photos','schedule','bookings','events','assignments','ledger','support','enquiries','safety','menu','jobs','audit','denials','privacy','staff','settings','branches','members','notices','documents','duplicates','health','reconcile',...Object.keys(OWNER_OPS_AREAS)].filter(n=>scopes.includes(areas[n]||'operations')&&(n!=='overview'||scopes.includes('finance')))
 const name=names.includes(path)?path:({users:'accounts',partners:'accounts',vehicles:'fleet',payments:'ledger',notifications:'jobs','partner-requests':'approvals','partner-earnings':'ledger'})[path]||'overview'
 const current=names.includes(name)?name:names[0]
 const titleOf=n=>adminTitle(n,OWNER_OPS_AREAS[n]?.title)
 const grouped=new Set(ADMIN_GROUPS.flatMap(([,keys])=>keys))
 const groups=[...ADMIN_GROUPS.map(([title,keys])=>({title,folded:title==='Advanced',items:keys.filter(k=>names.includes(k)).map(k=>({key:k,to:'/admin/'+k,label:titleOf(k),icon:ADMIN_ICONS[k]||ClipboardList}))})).filter(g=>g.items.length),
  ...(names.some(n=>!grouped.has(n))?[{title:'More',items:names.filter(n=>!grouped.has(n)).map(k=>({key:k,to:'/admin/'+k,label:titleOf(k),icon:ClipboardList}))}]:[])]
 useEffect(()=>{document.body.classList.add('tripzova-page-ready');document.body.removeAttribute('aria-busy');document.title='Tripzova | Admin'},[])
 return <DashboardShell variant="control" roleLabel="Admin" title={current?titleOf(current):'Admin'}
  userLabel={[user?.firstName,user?.lastName].filter(Boolean).join(' ')||user?.email||'Admin'} userSub={user?.email||''}
  groups={groups} activeKey={current} bottomKeys={['overview','bookings','approvals','fleet'].filter(k=>names.includes(k))}
  news={NEWS} onSignOut={logout}>
 {(error||data&&data.codeRequired!==false)&&<><Verification/><Security/></>}<Alert>{error}</Alert>{error&&!data?<Card><Alert>{error}</Alert><p>Staff permissions could not be loaded. Verify your staff code above, then reload.</p></Card>:names.length?(OWNER_OPS_AREAS[current]?<OwnerOpsAdmin key={current} name={current}/>:current==='photos'?<PhotoReview/>:<AdminRecords key={current+search} name={current}>{current==='settings'?({data,retry})=><Settings key={data.revision} data={data} retry={retry}/>:current==='menu'?({data,retry})=><Editor key={data.revision} data={data} retry={retry}/>:null}</AdminRecords>):data?<Alert>No active staff permissions.</Alert>:<Loader/>}</DashboardShell>
}
