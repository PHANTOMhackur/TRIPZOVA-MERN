import {useState} from 'react'
import {Link,useSearchParams} from 'react-router-dom'
import {CarFront,FileText,Mail,IdCard,MapPin,Search,UserRound,Wallet} from 'lucide-react'
import DateTimePicker from './customer/DateTimePicker'
import {Alert,Card,Loader,useRead,useTask} from './customer/ui'
import {command,label,money,shortRef,submit,when} from './customer/api'
import {useAuth} from './context/AuthContext'
import {Attachments,Decision,PapersChecked} from './Controls'
import {Ticket} from './Help'

// Admin lists. People, cars, papers and trips are cards with one clear next
// step; log-like records stay a table with plain headings and names.
const WORDS={new:'New',resolved:'Done',open:'Waiting for an answer',acknowledged:'Seen',pending:'Waiting',rejected:'Refused',active:'Active',inactive:'Archived',suspended:'Paused',requested:'Waiting for partner',in_progress:'On trip',dropped:'Trip ended',not_applicable:'',invited:'Invited',submitted:'Joined'}
const word=s=>WORDS[s]??label(s)
export const State=({value,text})=>value&&word(value)?<span className="state-chip" data-s={value}>{text||word(value)}</span>:null
const day=s=>new Date(s).toLocaleDateString('en-IN',{dateStyle:'medium'})
const TITLES={settings:'Prices and rules',menu:'Chatbot',accounts:'People',enquiries:'Messages',approvals:'Papers to check',fleet:'Cars',ledger:'Money records',events:'Trip history',jobs:'Failed messages',notices:'Message queue',denials:'Blocked attempts',documents:'Uploaded papers',duplicates:'Same number plates',health:'System health',reconcile:'Trip money check',members:'Team members',audit:'Staff activity',privacy:'Privacy requests',schedule:'Calendar',assignments:'Driver assignments',photos:'Car photos',staff:'Staff access','launch-invites':'Partner invites','launch-metrics':'Launch numbers','refund-reversal':'Refund commission','commission-agreements':'Commission deals'}
export const adminTitle=(name,fallback)=>TITLES[name]||fallback||label(name)
const HINTS={accounts:'Everyone with an account. Approve new partners here, or block someone.',
  approvals:'Look at the original papers, tick what you saw, then approve. Do this before approving a car, driver or partner.',
  fleet:'A car can be approved after its papers are approved.',drivers:'A driver can be approved after their papers are approved and they joined a branch.',
  bookings:'All trips, newest first. New ones appear by themselves.',enquiries:'Sent from the Contact page by people who are not signed in. Answer by email or phone, then mark it done.',
  support:'Reports from signed-in people. Your answer appears in their account.'}
const SEARCH={accounts:'Search by first name',fleet:'Search by number plate',bookings:'Search by booking number',branches:'Search by branch name',enquiries:'Search by name',support:'Search by topic',safety:'Search by topic'}
const STATES={accounts:['active','suspended','blocked'],approvals:['pending','approved','rejected'],fleet:['pending','approved','rejected'],drivers:['pending','approved','suspended','rejected'],
  bookings:['requested','confirmed','assigned','arrived','in_progress','dropped','completed','cancelled','rejected','expired'],enquiries:['new','resolved'],support:['open','acknowledged','escalated','resolved'],safety:['open','acknowledged','escalated','resolved']}
const CARDS=['enquiries','accounts','approvals','fleet','drivers','bookings']

function Filters({name,value,apply}){
  const states=STATES[name],search=SEARCH[name],extra=name!=='overview'
  const more=Object.entries(value).some(([k,v])=>v&&!['state','search'].includes(k))
  const send=e=>{e.preventDefault();apply(Object.fromEntries(new FormData(e.currentTarget.form||e.currentTarget)))}
  return <form className="finder" role="search" aria-label={'Find '+adminTitle(name).toLowerCase()} onSubmit={send}>
    {(search||states)&&<div className="finder-main">
      {search&&<label className="finder-search"><Search size={18} aria-hidden="true"/><span className="sr-only">{search}</span><input name="search" type="search" placeholder={search} defaultValue={value.search} maxLength={60}/></label>}
      {states&&<label className="finder-state"><span className="sr-only">Show</span><select name="state" defaultValue={value.state||''} onChange={send}><option value="">Show all</option>{states.map(s=><option key={s} value={s}>{word(s)}</option>)}</select></label>}
      {search&&<button type="submit">Search</button>}</div>}
    <details open={more||undefined}><summary>{search||states?'More filters':'Filters'}</summary><div className="finder-more">
      <DateTimePicker title="From date" name="from" dateOnly past required={false}/><DateTimePicker title="To date" name="to" dateOnly past required={false}/>
      {name==='notices'&&<label>Status<input name="state" defaultValue={value.state}/></label>}
      {extra&&<label>Record ID<input name="id" defaultValue={value.id}/></label>}
      {['fleet','bookings','ledger','reconcile'].includes(name)&&<label>Partner ID<input name="partner" defaultValue={value.partner}/></label>}
      {['events','assignments','schedule'].includes(name)&&<label>{name==='schedule'?'Car or driver':'Booking'} ID<input name="related" defaultValue={value.related}/></label>}
      <button type="submit">Apply</button></div></details>
  </form>
}
// One question at a time: pick what to do, then fill in only what it needs.
function Ask({choices,refresh}){
  const [open,set]=useState(null),[more,show]=useState(false),task=useTask()
  const list=choices.filter(Boolean),main=list.filter(c=>!c.rare),rare=list.filter(c=>c.rare)
  if(!list.length)return null
  if(open)return <form className="ask" onSubmit={e=>{
    e.preventDefault()
    const values=Object.fromEntries(new FormData(e.currentTarget))
    task.run(async()=>{await open.run(values);set(null);refresh()})
  }}><h4>{open.title||open.text}</h4>{open.help&&<p>{open.help}</p>}{open.fields}
    <label>{open.reasonLabel||'Reason'}<input name="reason" required maxLength={180} defaultValue={open.reason||''} autoFocus={!open.fields}/></label>
    <Alert>{task.error}</Alert>
    <div className="inline"><button type="submit" className="primary" disabled={task.busy}>{task.busy?'Saving…':open.text}</button><button type="button" onClick={()=>{task.warn('');set(null)}}>Back</button></div></form>
  return <div className="inline ask-buttons">{[...main,...(more?rare:[])].map(c=><button key={c.text} type="button" disabled={c.off} className={c.primary?'primary':''} onClick={()=>set(c)}>{c.text}</button>)}
    {rare.length>0&&<button type="button" className="text" aria-expanded={more} onClick={()=>show(!more)}>{more?'Fewer options':'More options'}</button>}</div>
}
const Item=({icon:Icon,title,sub,chip,children})=><Card><div className="item-head"><span className="item-icon"><Icon size={20} aria-hidden="true"/></span><div><h3>{title}</h3>{sub&&<p>{sub}</p>}</div><div className="item-chip">{chip}</div></div>{children}</Card>
const Facts=({rows})=><dl className="facts">{rows.filter(r=>r&&r[1]!=null&&r[1]!=='').map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
function Step({done,waiting,title,text,to}){
  return <li data-done={done?'yes':waiting?'wait':'no'}><b>{title}</b><span>{text}{to&&<> <Link to={to}>Check papers</Link></>}</span></li>
}
const papersText=p=>!p?'The partner has not sent these yet.':p.status==='approved'?'Approved, valid until '+day(p.documentsUntil):p.status==='pending'?'Sent, waiting for you.':'Refused'+(p.reason?': '+p.reason:'.')
const ready=p=>p?.status==='approved'&&Date.parse(p.documentsUntil)>Date.now()
const decide=(area,id)=>action=>v=>submit('/control/'+area+'/'+id+'/decision',{...v,action})

function Person({r,refresh}){
  const act=action=>v=>submit('/control/accounts/'+r._id,{action,reason:v.reason}),status=r.accountStatus||r.state||'active'
  return <Item icon={UserRound} title={[r.firstName,r.lastName].filter(Boolean).join(' ')||r.name||'Unnamed account'} sub={label(r.role)}
    chip={<><State value={status}/>{r.role==='partner'&&<State value={r.partnerStatus} text={r.partnerStatus==='pending'?'Partner waiting':r.partnerStatus==='approved'?'Approved partner':'Partner refused'}/>}</>}>
    {r.role==='admin'?<p>Admin accounts cannot be changed here.</p>:<Ask refresh={refresh} choices={[
      r.role==='partner'&&r.partnerStatus==='pending'&&{text:'Approve partner',primary:true,help:'Their business papers must be approved first, under Papers to check.',reason:'Business papers checked',reasonLabel:'Note',run:act('approved')},
      r.role==='partner'&&r.partnerStatus==='pending'&&{text:'Refuse partner',run:act('rejected')},
      status!=='active'&&{text:'Allow again',help:'They can sign in again.',run:act('active')},
      status==='active'&&{text:'Pause account',rare:r.partnerStatus==='pending',help:'They cannot sign in until you allow them again.',run:act('suspended')},
      status!=='blocked'&&{text:'Block account',rare:true,help:'They are signed out and cannot sign in.',run:act('blocked')},
      {text:'Sign out everywhere',rare:true,help:'Ends every open session. They can sign in again.',run:act('revoke')}]}/>}</Item>
}
const KINDS={commercial:['Business papers',FileText],vehicle:['Car papers',CarFront],driver:['Driver papers',IdCard],pricing:['New price',Wallet],partner:['Partner papers',FileText]}
function Papers({r,names,refresh}){
  const [title,icon]=KINDS[r.kind]||[label(r.kind||'Papers'),FileText],{reference,expiresAt,vehicleId,...prices}=r.details||{},act=decide('approvals',r._id)
  const subject=names[r.kind==='vehicle'||r.kind==='pricing'?r.vehicle||vehicleId:r.applicant]
  return <Item icon={icon} title={title+(subject?' · '+subject:'')} sub={['Sent by '+(names[r.applicant]||r.name||'partner'),r.createdAt&&when(r.createdAt)].filter(Boolean).join(', ')} chip={<State value={r.status}/>}>
    <Facts rows={[['Reference',reference],['Valid until (from the partner)',(r.documentsUntil||expiresAt)&&day(r.documentsUntil||expiresAt)],r.decisionReason&&['Your note',r.decisionReason]]}/>
    {r.kind==='pricing'&&<Facts rows={Object.entries(prices).filter(([,v])=>v!=null&&typeof v!=='object').map(([k,v])=>[heading(k),/Paise$/.test(k)?money(v):String(v)])}/>}
    {r.status==='pending'&&<>{r.kind!=='pricing'&&<PapersChecked review={r} refresh={refresh} approve={note=>act('approved')({reason:note})}/>}
      <Ask refresh={refresh} choices={[r.kind==='pricing'&&{text:'Approve price',primary:true,help:'This approves the request. The price goes live only after you enter and publish it under Prices and rules.',reason:'Price checked',reasonLabel:'Note',run:act('approved')},
        {text:'Refuse',help:'The partner sees this reason and can send again.',run:act('rejected')}]}/></>}
    {r.kind!=='pricing'&&<Attachments type="review" target={r._id} staff/>}</Item>
}
function Car({r,names,steps,refresh}){
  const {user}=useAuth(),act=decide('fleet',r._id),s=steps[r._id],old=s&&!r.branch,approved=r.adminApproval==='approved',gone=r.vehicleStatus==='inactive'
  const waiting=r.adminApproval==='pending'&&!gone
  return <Item icon={CarFront} title={r.vehicleName} sub={[r.vehicleNumber,names[r.partner]||r.partnerName].filter(Boolean).join(' · ')} chip={gone?<State value="inactive"/>:<State value={r.adminApproval}/>}>
    {approved&&!gone&&r.documentsUntil&&<Facts rows={[['Papers valid until',day(r.documentsUntil)],['Branch',names[r.branch]]]}/>}
    {waiting&&s&&(old?<p className="item-note">This car is from the old site. The partner has to open their Fleet page and press “Bring over” first.</p>
      :<ol className="steps"><Step title="Business papers" done={ready(s.business)} waiting={s.business?.status==='pending'} text={papersText(s.business)} to={s.business?.status==='pending'&&'/admin/approvals'}/>
        <Step title="Car papers" done={ready(s.car)} waiting={s.car?.status==='pending'} text={papersText(s.car)} to={s.car?.status==='pending'&&'/admin/approvals'}/>
        <Step title="Approve the car" text={ready(s.car)?'Ready. Press Approve car.':'Opens after the car papers are approved.'}/></ol>)}
    {!gone&&<Ask refresh={refresh} choices={[waiting&&!old&&{text:'Approve car',primary:true,off:s&&!ready(s.car),reason:'Papers checked',reasonLabel:'Note',
        help:s?.car?'The car is approved until its papers end on '+day(s.car.documentsUntil)+'.':undefined,fields:!s?.car&&<DateTimePicker title="Papers valid until" name="documentsUntil"/>,
        run:v=>command('/partner/fleet/'+r._id+'/approve',{reason:v.reason,documentsUntil:new Date(s?.car?.documentsUntil||v.documentsUntil).toISOString(),expectedVersion:r.version??0},user.id)},
      r.adminApproval!=='rejected'&&{text:'Refuse',rare:approved,help:'Customers cannot book this car.',run:act('rejected')},
      r.adminApproval!=='pending'&&{text:'Check again',rare:approved,help:'The car goes back to waiting and cannot be booked until you approve it again.',run:act('pending')},
      {text:'Correct number plate',rare:true,help:'The car goes back to waiting after this.',fields:<label>Right number plate<input required name="registration" maxLength={20}/></label>,run:act('correct')},
      {text:'Block dates',rare:true,help:'Customers cannot book the car in this time.',fields:<><DateTimePicker title="Start" name="start" past/><DateTimePicker title="End" name="end" past/></>,
        run:v=>submit('/control/exceptions/'+r._id,{action:'block',reason:v.reason,start:new Date(v.start).toISOString(),end:new Date(v.end).toISOString()})}]}/>}</Item>
}
function Driver({r,names,steps,refresh}){
  const {user}=useAuth(),act=decide('drivers',r._id),s=steps[r._id],teams=s?.branches.filter(b=>b.status!=='invited')||[],ok=r.status==='approved'
  return <Item icon={IdCard} title={names[r.user]||r.name||names[r._id]||'Driver'} sub={teams.map(b=>names[b.branch]).filter(Boolean).join(', ')||r.partnerName} chip={<State value={r.status}/>}>
    {ok&&r.documentsUntil&&<Facts rows={[['Papers valid until',day(r.documentsUntil)]]}/>}
    {!ok&&s&&<ol className="steps"><Step title="Joined a branch" done={teams.length>0} text={teams.length?'Yes, '+teams.map(b=>names[b.branch]||'branch').join(', '):s.branches.length?'Invited. The driver has to accept it in their profile.':'The partner has to invite this driver.'}/>
      <Step title="Driver papers" done={ready(s.driver)} waiting={s.driver?.status==='pending'} text={papersText(s.driver).replace('The partner','The driver')} to={s.driver?.status==='pending'&&'/admin/approvals'}/></ol>}
    <Ask refresh={refresh} choices={[!ok&&{text:'Approve driver',primary:true,off:s&&(!ready(s.driver)||!teams.length),reason:'Papers checked',reasonLabel:'Note',
        help:s?.driver?'Approved until the papers end on '+day(s.driver.documentsUntil)+'.':undefined,
        fields:<>{!s?.driver&&<DateTimePicker title="Papers valid until" name="documentsUntil"/>}{s?<label>Branch<select name="branchId" required defaultValue={teams.length===1?teams[0].branch:''}><option value="">Choose</option>{teams.map(b=><option key={b.branch} value={b.branch}>{names[b.branch]||'Branch'}</option>)}</select></label>:<label>Branch ID<input name="branchId" required/></label>}
          <label>How you checked who they are<input name="verifiedPersonRef" required maxLength={120} placeholder="Such as: met in person, licence matches"/></label></>,
        run:v=>command('/drivers/'+r._id+'/approve',{...v,documentsUntil:new Date(s?.driver?.documentsUntil||v.documentsUntil).toISOString(),expectedVersion:r.version??0},user.id)},
      r.status!=='rejected'&&!ok&&{text:'Refuse',run:act('rejected')},
      ok&&{text:'Pause driver',help:'They get no new trips until you approve them again.',run:act('suspended')},
      r.status!=='pending'&&{text:'Check again',rare:true,help:'The driver goes back to waiting.',run:act('pending')}]}/></Item>
}
function Trip({r,names,refresh}){
  const {user}=useAuth()
  return <Item icon={MapPin} title={names[r.customer]||r.pickup||shortRef(r.bookingNumber)} sub={'Pickup '+when(r.pickupAt)} chip={<State value={r.state}/>}>
    <Facts rows={[['Booking',<span title={r.bookingNumber}>{shortRef(r.bookingNumber)}</span>],['Car',names[r.vehicle]],['Partner',names[r.partner]||r.partnerName],['Fare',money(r.duePaise)],r.state==='requested'&&r.dispatchDue&&['Partner must answer by',when(r.dispatchDue)]]}/>
    <Ask refresh={refresh} choices={[['requested','confirmed','assigned','arrived'].includes(r.state)&&{text:'Cancel booking',help:'The customer and partner are told, and the car becomes free again. This cannot be undone.',
      run:v=>command('/bookings/'+r._id+'/cancel',{reason:v.reason,expectedVersion:r.version},user.id)}]}/></Item>
}
function Enquiry({r,refresh}){
  const task=useTask(),set=status=>task.run(async()=>{await submit('/control/enquiries/'+r._id,{status});refresh()}),open=r.status!=='resolved'
  return <Item icon={Mail} title={r.subject} sub={r.name+', '+when(r.createdAt)} chip={<State value={open?'pending':'resolved'} text={open?'New':'Done'}/>}>
    <p className="enquiry-text">{r.message}</p><Facts rows={[['Email',r.email],['Phone',r.phone]]}/>
    <div className="inline"><a className={open?'primary':'button'} href={'mailto:'+encodeURIComponent(r.email)+'?subject='+encodeURIComponent('Re: '+r.subject)}>Answer by email</a>{/^\+?[\d -]{8,}$/.test(r.phone||'')&&<a href={'tel:'+r.phone.replace(/[ -]/g,'')}>Call</a>}
    <button type="button" disabled={task.busy} onClick={()=>set(open?'resolved':'new')}>{open?'Mark as done':'Open again'}</button></div><Alert>{task.error}</Alert></Item>
}
// Which changes reload each page at once (see live.js).
const LIVE={bookings:['bookings'],approvals:['approvals'],fleet:['fleet','approvals'],drivers:['drivers','approvals'],accounts:['accounts'],support:['support'],safety:['safety'],enquiries:['enquiries'],overview:['bookings','approvals','fleet','drivers','accounts','support','safety','enquiries']}
const VIEWS={enquiries:Enquiry,accounts:Person,approvals:Papers,fleet:Car,drivers:Driver,bookings:Trip}

// Readable cells: names where the server knows them, short copyable IDs
// otherwise. The full value stays available as title and for screen readers.
const HEADS={_id:'ID',createdAt:'When',bookingNumber:'Booking',resourceId:'Car or driver',resourceType:'Type',documentsUntil:'Papers until',nextRun:'Next try',docType:'Paper'}
const heading=k=>HEADS[k]||label(k.replace(/Paise$/,'').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase())
export function RecordId({value}){
  const [done,set]=useState(false)
  return <button type="button" className={'id-chip'+(done?' done':'')} title={value} aria-label={'Copy ID '+value} onClick={()=>navigator.clipboard?.writeText(value).then(()=>{set(true);setTimeout(()=>set(false),1500)}).catch(()=>{})}>{done?'Copied':'…'+value.slice(-6)}</button>
}
function Cell({k,v,names}){
  if(v==null||v==='')return '—'
  if(typeof v==='boolean')return v?'Yes':'No'
  if(k.endsWith('Paise'))return <span className="money">{money(v)}</span>
  if(Array.isArray(v)&&v.every(x=>typeof x!=='object'))return v.map(x=>names[x]||label(x)).join(', ')||'None'
  if(typeof v==='object'&&!Array.isArray(v)&&Object.values(v).every(x=>x===null||typeof x!=='object'))return <div className="cell-list">{Object.entries(v).map(([key,x])=><div key={key}>{heading(key)}: <b><Cell k={key} v={x} names={names}/></b></div>)}</div>
  if(typeof v==='object')return <pre>{JSON.stringify(v,null,2)}</pre>
  const text=String(v)
  if(names[text])return <span title={text}>{/^TZ-/.test(names[text])?shortRef(names[text]):names[text]}</span>
  if(/^[0-9a-f]{24}$/.test(text))return <RecordId value={text}/>
  if(/^TZ-/.test(text))return <span title={text}>{shortRef(text)}</span>
  if(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(text))return <time dateTime={text}>{when(text)}</time>
  if(/(^state|status|approval)$/i.test(k))return <span className="state-chip" data-s={text}>{word(text)||'—'}</span>
  return ['kind','type','resourceType','docType','role'].includes(k)?label(text):text
}
const ACTIONS=['staff','branches','members','schedule','reconcile','jobs']
function RowActions({name,row,refresh}){
  const act=action=>v=>submit('/control/jobs/'+row._id,{action,reason:v.reason})
  return name==='jobs'?<Ask refresh={refresh} choices={[row.status==='dead'&&{text:'Try again',run:act('retry')},row.status==='queued'&&{text:'Stop trying',run:act('dead')}]}/>:<Decision name={name} row={row} refresh={refresh}/>
}
function Table({rows,name,names,refresh}){
  const keys=[...new Set(rows.flatMap(Object.keys))].filter(k=>!['version','__v'].includes(k)).sort((a,b)=>(a==='_id')-(b==='_id')),act=ACTIONS.includes(name)
  return <div className="scroll" tabIndex={0} role="region" aria-label={adminTitle(name)+' table'}><table><caption className="sr-only">{adminTitle(name)}</caption><thead><tr>{keys.map(k=><th scope="col" key={k}>{heading(k)}</th>)}{act&&<th scope="col">Change</th>}</tr></thead>
    <tbody>{rows.map(r=><tr key={r._id||name}>{keys.map(k=><td key={k}><Cell k={k} v={r[k]} names={k==='_id'?{}:names}/></td>)}{act&&<td><RowActions name={name} row={r} refresh={refresh}/></td>}</tr>)}</tbody></table></div>
}
function Health({row:h}){
  const rows=[['Booking system',h.ready===false?'Needs attention':'Working'],['Messages that failed',h.dead],['Late support replies',h.overdue],['Business papers ending in 30 days',h.commercialDueWithin30Days],['Car papers ending in 30 days',h.vehiclesDueWithin30Days],['Driver papers ending in 30 days',h.driversDueWithin30Days],['Online payments',h.payments]]
  return <Card><Facts rows={rows}/></Card>
}
// Overview: what needs an answer first, then the counts.
function Overview({metrics}){
  const n=(i,key)=>metrics[i]?.find(r=>r._id===key)?.total||0
  const todo=[['Trips waiting for a partner',n(2,'requested'),'/admin/bookings?state=requested'],['Papers to check',n(6,'pending'),'/admin/approvals'],['Partners waiting',n(7,'Partner applications'),'/admin/accounts'],['Cars waiting',n(7,'Pending vehicles'),'/admin/fleet?state=pending'],['Drivers waiting',n(7,'Pending drivers'),'/admin/drivers?state=pending'],['Open support',n(4,'support'),'/admin/support'],['Open safety reports',n(4,'safety'),'/admin/safety'],['New contact messages',n(9,'new'),'/admin/enquiries?state=new']]
  const groups=[['People',0],['Cars',1],['Trips',2],['Money recorded',3,true],['Still to collect',8,true],['Messages',5]]
  return <><h2>To do</h2><div className="todo">{todo.map(([text,total,to])=><Link key={text} to={to} data-busy={total>0||undefined}><strong>{total}</strong><span>{text}</span></Link>)}</div>
    <h2>Numbers</h2><div className="metrics">{groups.map(([title,i,cash])=><Card key={title}><h3>{title}</h3>{!metrics[i]?.length&&<p role="status">Nothing yet.</p>}
      {metrics[i]?.map(r=><div className="line" key={r._id}><span>{word(r._id)||label(r._id)}</span><strong>{cash?money(r.total):r.total}</strong></div>)}</Card>)}</div></>
}
export default function AdminRecords({name,children}){
  const [params]=useSearchParams(),[page,set]=useState(1)
  const [query,filter]=useState(()=>({state:STATES[name]?.includes(params.get('state'))?params.get('state'):name==='approvals'?'pending':''}))
  const clean=new URLSearchParams(Object.entries(query).filter(([,v])=>v).map(([k,v])=>[k,v.trim()])).toString()
  const {data,error,retry}=useRead('/control/'+name+'?page='+page+(clean&&'&'+clean),0,LIVE[name]||null)
  const names=data?.names||{},steps=data?.steps||{},View=VIEWS[name]
  return <><h1>{adminTitle(name)}</h1>{HINTS[name]&&<p className="page-hint">{HINTS[name]}</p>}
    {!['menu','settings','health','duplicates'].includes(name)&&<Filters name={name} value={query} apply={v=>{set(1);filter(v);retry()}}/>}
    {name==='ledger'&&<p><a href={'/api/v2/control/ledger?csv=1&'+clean}>Download this list (CSV)</a></p>}
    {error?<Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>:!data?<Loader/>:children?children({data,retry}):data.metrics?<Overview metrics={data.metrics}/>
      :!data.rows.length?<p role="status" className="empty-state">{query.state||query.search?'Nothing here. Choose “Show all” to see the rest.':'Nothing here yet.'}</p>
      :['support','safety'].includes(name)?data.rows.map(item=><Ticket key={item._id} names={names} staff item={item} refresh={retry}/>)
      :name==='health'?<Health row={data.rows[0]}/>
      :CARDS.includes(name)?<div className="items">{data.rows.map(r=><View key={r._id+(r.version??'')+(r.status||r.state||r.accountStatus||'')} r={r} names={names} steps={steps} refresh={retry}/>)}</div>
      :<Table name={name} names={names} refresh={retry} rows={data.rows}/>}
    {(page>1||data?.more||data?.history?.length===20)&&<nav aria-label="Pagination" className="tools">{page>1&&<button type="button" onClick={()=>set(page-1)}>Previous</button>}<span role="status">Page {page}</span>{(data?.more||data?.history?.length===20)&&<button type="button" onClick={()=>set(page+1)}>Next</button>}</nav>}</>
}
