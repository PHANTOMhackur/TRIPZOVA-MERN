import DateTimePicker from './customer/DateTimePicker'
import {useState,useEffect} from 'react'
import {useLocation} from 'react-router-dom'
import {useAuth} from './context/AuthContext'
import {Alert,Loader,Card,Modal,useRead,useTask} from './customer/ui'
import {command,get,submit,label,money,when} from './customer/api'
import {Conversation,Ticket} from './Help'
import {Security,Settings,Decision,Attachments,PapersChecked} from './Controls'
import OwnerOpsAdmin,{OWNER_OPS_AREAS} from './OwnerOpsAdmin'
import DashboardShell from './dashboard/DashboardShell'
import {Activity,BadgeCheck,BarChart3,Bell,BookOpen,Building2,CalendarDays,CarFront,ClipboardList,Copy,EyeOff,FileText,Gavel,HandCoins,HeartPulse,Image as ImageIcon,History,KeyRound,LayoutGrid,LifeBuoy,ListChecks,Lock,MessageSquare,Receipt,Scale,ScrollText,Settings as SettingsIcon,ShieldAlert,Ticket as TicketIcon,Undo2,Users,Wallet} from 'lucide-react'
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
function Metrics({metrics}){
 return <div className="metrics">{metrics.map((rows,i)=><Card key={i}><h3>{['Accounts','Fleet status','Bookings','Ledger totals','Unresolved reports','Outbox','Reviews','Fleet and approvals','Receivables'][i]}</h3>
 {!rows.length&&<p role="status">No records in this group.</p>}
 {rows.map(r=><div key={r._id}><div className="line"><span>{label(r._id)}</span><strong>{(i===3||i===8)?money(r.total):r.total}</strong></div>
 <meter aria-label={String(r._id)} value={Math.abs(r.total)} max={Math.max(1,...rows.map(x=>Math.abs(x.total)))}/></div>)}</Card>)}</div>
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
function Actions({name,row,refresh}){
 const task=useTask(),{user}=useAuth()
 const choices=name==='bookings'&&['requested','confirmed','assigned','arrived'].includes(row.state)?['cancel']:name==='accounts'&&row.role!=='admin'?['revoke','blocked','suspended','active',...(row.role==='partner'&&row.partnerStatus==='pending'?['approved','rejected']:[])]:
 name==='jobs'?(row.status==='dead'?['retry']:row.status==='queued'?['dead']:[]):
 name==='fleet'&&row.adminApproval==='pending'||name==='drivers'&&row.status!=='approved'?['approve']:[]
 if(!choices.length)return null
 return <form onSubmit={e=>{
   e.preventDefault()
   const values=Object.fromEntries(new FormData(e.currentTarget))
   task.run(async()=>{
     if(values.action==='cancel'){
       if(!window.confirm('Cancel this booking and release its reservation?'))return
       await command('/bookings/'+row._id+'/cancel',{reason:values.reason,expectedVersion:row.version},user.id)
     }else if(values.action==='approve'){
       delete values.action
       values.documentsUntil=new Date(values.documentsUntil).toISOString()
       await command((name==='drivers'?'/drivers/':'/partner/fleet/')+row._id+'/approve',{...values,expectedVersion:row.version??0},user.id)
     }else await submit('/control/'+name+'/'+row._id,values)
     refresh()
   })
 }}>
 <select name="action" required defaultValue="" aria-label={"Action for record "+row._id}><option value="">Choose action</option>{choices.map(x=><option key={x} value={x}>{label(x)}</option>)}</select>
 {choices[0]==='approve'?<><DateTimePicker title="Documents valid until" name="documentsUntil"/>
 {name==='drivers'&&<><label>Branch ID<input name="branchId" required/></label><label>Reviewed person reference<input name="verifiedPersonRef" required/></label></>}<label>Review reason<input name="reason" required maxLength={180}/></label></>:<label>Reason<input name="reason" required maxLength={200}/></label>}
 <button type="submit" disabled={task.busy}>Confirm</button><Alert>{task.error}</Alert></form>
}
// Readable cells: short copyable IDs, coloured states and local dates. The
// full value always stays available (title, copy and screen-reader label).
const heading=k=>k==='_id'?'record':k.replace(/Paise$/,'').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase()
function RecordId({value}){
 const [done,set]=useState(false)
 return <button type="button" className={'id-chip'+(done?' done':'')} title={value} aria-label={'Copy ID '+value} onClick={()=>navigator.clipboard?.writeText(value).then(()=>{set(true);setTimeout(()=>set(false),1500)}).catch(()=>{})}>{done?'Copied':'…'+value.slice(-6)}</button>
}
function Cell({k,v}){
 if(v==null)return '—'
 if(k.endsWith('Paise'))return <span className="money">{money(v)}</span>
 if(Array.isArray(v)&&v.every(x=>typeof x!=='object'))return v.map(label).join(', ')||'None'
 if(typeof v==='object'&&!Array.isArray(v)&&Object.values(v).every(x=>x===null||typeof x!=='object'))return <div className="cell-list">{Object.entries(v).map(([key,x])=><div key={key}>{label(heading(key))}: <b><Cell k={key} v={x}/></b></div>)}</div>
 if(typeof v==='object')return <pre>{JSON.stringify(v,null,2)}</pre>
 const text=String(v)
 if(/^[0-9a-f]{24}$/.test(text))return <RecordId value={text}/>
 if(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(text))return <time dateTime={text}>{when(text)}</time>
 if(/(^state|status|approval)$/i.test(k))return <span className="state-chip" data-s={text}>{label(text)}</span>
 return text
}
function Table({rows,name,refresh}){
 const keys=[...new Set(rows.flatMap(Object.keys))]
 return <div className="scroll" tabIndex={0} role="region" aria-label={label(name)+' records table'}><table><caption className="sr-only">{label(name)} records</caption><thead><tr><th scope="col">Actions</th>{keys.map(k=><th scope="col" key={k}>{heading(k)}</th>)}</tr></thead>
 <tbody>{rows.map(r=><tr key={r._id||name}><td><Decision name={name} row={r} refresh={refresh}/>{name==='approvals'&&r.kind!=='pricing'&&<><Attachments type="review" target={r._id} staff/>{r.status==='pending'&&<PapersChecked review={r} refresh={refresh}/>}</>}<Actions name={name} row={r} refresh={refresh}/></td>{keys.map(k=><td key={k}><Cell k={k} v={r[k]}/></td>)}</tr>)}</tbody></table></div>
}
function View({name}){
 const [page,set]=useState(1),[query,filter]=useState('')
 const {data,error,retry}=useRead('/control/'+name+'?page='+page+'&'+query)
 return <><h1>{name==='menu'?'Chatbot':label(name)}</h1>
 {!['menu','settings','health','duplicates'].includes(name)&&<form className="tools" onSubmit={e=>{e.preventDefault();set(1);filter(new URLSearchParams(new FormData(e.currentTarget)).toString());retry()}}>
 <DateTimePicker title="Created from (UTC)" name="from" dateOnly past required={false}/><DateTimePicker title="Through (UTC)" name="to" dateOnly past required={false}/>
 {name!=='overview'&&<label>Record ID<input name="id"/></label>}
 {['accounts','bookings','fleet','approvals','support','safety','drivers','notices'].includes(name)&&<label>Exact status<input name="state"/></label>}
 {['accounts','fleet','bookings','branches','support','safety'].includes(name)&&<label>Search prefix<input name="search"/></label>}
 {['fleet','bookings','ledger','reconcile'].includes(name)&&<label>Partner ID<input name="partner"/></label>}
 {['events','assignments','schedule'].includes(name)&&<label>{name==='schedule'?'Resource':'Booking'} ID<input name="related"/></label>}
 {name==='ledger'&&<a href={'/api/v2/control/ledger?csv=1&'+query}>Download applied filters (CSV)</a>}
 <button type="submit" className="primary">Apply</button></form>}
 {name==='fleet'&&<p role="status">Approving a vehicle does not approve new photos. Check those under Car photos.</p>}
 {name==='overview'&&<p>Dates apply to bookings and ledger entries. Other counts show current status.</p>}
 {error?<Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>:!data?<Loader/>:name==='settings'?<Settings key={data.revision} data={data} retry={retry}/>:name==='menu'?<Editor key={data.revision} data={data} retry={retry}/>:data.metrics?<Metrics metrics={data.metrics}/>:<>
 {!data.rows.length?<p role="status" className="empty-state">No records match. Adjust the filters or check back later.</p>:['support','safety'].includes(name)?data.rows.map(item=><Ticket key={item._id+item.version} staff item={item} refresh={retry}/>):<Table name={name} refresh={retry} rows={data.rows}/>}</>}
 <nav aria-label="Pagination" className="tools"><span role="status">Page {page}</span>{page>1&&<button type="button" onClick={()=>set(page-1)}>Previous</button>}{(data?.more||data?.history?.length===20)&&<button type="button" onClick={()=>set(page+1)}>Next</button>}</nav></>
}
// Car photos partners sent. Customers see none of them before approval here.
function PhotoReview(){
 const [after,go]=useState(''),{data,error,retry}=useRead('/control/photos'+(after?'?after='+after:'')),task=useTask()
 return <><h1>Car photos</h1><p>Approve only clear photos of the car itself. Refuse photos that show people, documents, phone numbers or another company&apos;s logo.</p>
 {error?<Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>:!data?<Loader/>:!data.rows.length?<p role="status" className="empty-state">No photos are waiting.</p>
 :data.rows.map(r=><Card key={r._id}><img className="review-photo" src={r.url} alt={'Car photo sent '+when(r.createdAt)}/>
 <p>Car <RecordId value={r.vehicle}/> · Partner <RecordId value={r.owner}/> · {when(r.createdAt)}</p>
 {r.expired?<p>This photo expired. The partner can send it again.</p>:<form onSubmit={e=>{
   e.preventDefault()
   const reason=e.currentTarget.elements.reason.value,decision=e.nativeEvent.submitter.value
   task.run(async()=>{await submit('/control/photos/'+r._id+'/decision',{decision,reason,expectedVersion:r.version});retry()})
 }}><label>Reason (the partner sees this)<input required name="reason" maxLength={180}/></label>
 <button type="submit" className="primary" value="approved" disabled={task.busy}>Approve photo</button> <button type="submit" value="rejected" disabled={task.busy}>Refuse photo</button></form>}</Card>)}
 <Alert>{task.error}</Alert>
 <nav aria-label="Pagination" className="tools">{after&&<button type="button" onClick={()=>go('')}>Newest</button>}{data?.more&&<button type="button" onClick={()=>go(data.nextCursor)}>Next</button>}</nav></>
}
const ADMIN_GROUPS=[
 ['Overview',['overview']],
 ['Operations',['approvals','drivers','fleet','photos','schedule','bookings','events','assignments','branches','members','notices','documents','duplicates','jobs','health']],
 ['People & access',['accounts','staff','privacy','denials','audit']],
 ['Finance',['ledger','reconcile','commission-agreements','settlements','refund-reversal']],
 ['Support & safety',['support','safety','cancellation-reviews']],
 ['Content & launch',['menu','launch-invites','launch-metrics']],
 ['System',['settings']],
]
const ADMIN_ICONS={overview:LayoutGrid,accounts:Users,approvals:BadgeCheck,drivers:KeyRound,fleet:CarFront,photos:ImageIcon,schedule:CalendarDays,bookings:BookOpen,events:Activity,assignments:ListChecks,ledger:Wallet,support:LifeBuoy,safety:ShieldAlert,menu:MessageSquare,jobs:Bell,audit:ScrollText,denials:Lock,privacy:EyeOff,staff:Users,settings:SettingsIcon,branches:Building2,members:Users,notices:Bell,documents:FileText,duplicates:Copy,health:HeartPulse,reconcile:Scale,'commission-agreements':Receipt,settlements:HandCoins,'refund-reversal':Undo2,'cancellation-reviews':Gavel,'launch-invites':TicketIcon,'launch-metrics':BarChart3}
export default function Admin(){
 const {user,logout}=useAuth(),path=useLocation().pathname.split('/')[2]?.replace('.html','')
 const {data,error}=useRead('/control/me')
 const scopes=data?.scopes||[]
 const areas={accounts:'access',privacy:'access',denials:'access',staff:'access',audit:'access',ledger:'finance',reconcile:'finance',menu:'content',photos:'content',support:'support',safety:'safety',settings:'settings',...Object.fromEntries(Object.entries(OWNER_OPS_AREAS).map(([n,a])=>[n,a.scope]))}
 const names=['overview','accounts','approvals','drivers','fleet','photos','schedule','bookings','events','assignments','ledger','support','safety','menu','jobs','audit','denials','privacy','staff','settings','branches','members','notices','documents','duplicates','health','reconcile',...Object.keys(OWNER_OPS_AREAS)].filter(n=>scopes.includes(areas[n]||'operations')&&(n!=='overview'||scopes.includes('finance')))
 const name=names.includes(path)?path:({users:'accounts',partners:'accounts',vehicles:'fleet',payments:'ledger',notifications:'jobs','partner-requests':'approvals','partner-earnings':'ledger'})[path]||'overview'
 const current=names.includes(name)?name:names[0]
 const titleOf=n=>n==='menu'?'Chatbot':n==='photos'?'Car photos':OWNER_OPS_AREAS[n]?.title||label(n)
 const grouped=new Set(ADMIN_GROUPS.flatMap(([,keys])=>keys))
 const groups=[...ADMIN_GROUPS.map(([title,keys])=>({title,items:keys.filter(k=>names.includes(k)).map(k=>({key:k,to:'/admin/'+k,label:titleOf(k),icon:ADMIN_ICONS[k]||ClipboardList}))})).filter(g=>g.items.length),
  ...(names.some(n=>!grouped.has(n))?[{title:'More',items:names.filter(n=>!grouped.has(n)).map(k=>({key:k,to:'/admin/'+k,label:titleOf(k),icon:ClipboardList}))}]:[])]
 useEffect(()=>{document.body.classList.add('tripzova-page-ready');document.body.removeAttribute('aria-busy');document.title='Tripzova | Admin'},[])
 return <DashboardShell variant="control" roleLabel="Admin" title={current?titleOf(current):'Admin'}
  userLabel={[user?.firstName,user?.lastName].filter(Boolean).join(' ')||user?.email||'Admin'} userSub={user?.email||''}
  groups={groups} activeKey={current} bottomKeys={['overview','bookings','approvals','support'].filter(k=>names.includes(k))}
  onSignOut={logout}>
 {(error||data&&data.codeRequired!==false)&&<><Verification/><Security/></>}<Alert>{error}</Alert>{error&&!data?<Card><Alert>{error}</Alert><p>Staff permissions could not be loaded. Verify your staff code above, then reload.</p></Card>:names.length?(OWNER_OPS_AREAS[current]?<OwnerOpsAdmin key={current} name={current}/>:current==='photos'?<PhotoReview/>:<View key={current} name={current}/>):data?<Alert>No active staff permissions.</Alert>:<Loader/>}</DashboardShell>
}
