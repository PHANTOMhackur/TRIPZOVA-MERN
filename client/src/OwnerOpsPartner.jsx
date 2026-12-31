// TRIPZOVA Tranche 5 (workstream B), extended in Tranche 6: partner/driver
// UI for the owner-ops endpoints (server/v2/ownerOps.js).
//
// Contracts consumed (real API data only; settlement status, outstanding,
// restriction and dispute state are server-derived and displayed as-is,
// never recomputed on the client):
// - GET  /partner/settlements?page=N
//     -> {rows:[{weekStart,weekEnd,statementAt,dueBy,graceUntil,
//        bookingCount,commissionPaise,amountDuePaise,paidPaise,status,
//        outstandingPaise,restrictNewBookings,
//        disputeStatus:none|requested|approved|rejected,disputeReason}],
//        more}
// - POST /partner/settlements/:id/dispute {reason,key}
//     Raises a dispute for staff decision. Raising one does not itself
//     lift a restriction or move money; payments stay disabled and there
//     is no automatic debit.
// - GET  /partner/settlements/:id/payment-status -> {statement:{...derived}}
//     Read-only refresh of the server-derived statement state.
// - GET  /partner/cancellation-reviews
//     -> {rows:[{booking,customer,kind,exemption,status,feePaise,
//        decisionReason,requestedBy,decidedBy,createdAt,updatedAt,
//        history:[{status,actor,reason,at}]}], more?}
// - GET  /driver/declared-work?page=N
//     -> {rows:[{start,end,drivingSec,kind,note,version,createdAt,
//        updatedAt}], more}
// - POST /driver/declared-work {start,end,kind,drivingSec?,note?,key}
//     key is an idempotency key. kind in offline|other_platform|declared,
//     end>start, span <=24h, drivingSec <= span. Declared periods count
//     toward duty caps; drivingSec omitted means the whole period counts
//     as driving time.
// - PATCH  /driver/declared-work/:id {start,end,kind,drivingSec?,note?}
// - DELETE /driver/declared-work/:id
// - POST /bookings/:id/cancellation-review
//     {kind:'no_show',reason,documentedArrival,arrivedAt?,
//      contactAttempted,validReason}
//     -> 201 {id,status} or {id,status,replayed:true} when a no-show
//        review already exists for the booking (unique booking+kind).
//        Staff decide; an approved no-show fee is capped at
//        min(10% of fare, Rs100), ledger-only, no automatic debit, and a
//        pending review charges nothing.
//
// These routes are plain ownerOps handlers, not engine commands, so they
// are posted with submit()/patch() rather than command() (no Command
// record is stored for them server-side). Double submits are guarded by
// useTask. There is no delete helper in customer/api.js, so DELETE uses
// fetch against the same /api/v2 base with credentials included.
import {useId,useRef,useState} from 'react'
import {Alert,Button,Card,Loader,Modal,useRead,useTask} from './customer/ui'
import {get,label,money,patch,submit,when} from './customer/api'
import './owner-ops-partner.css'

// Surface the server's own error code instead of only generic status text.
function withCode(e){
 const code=e.response?.data?.code
 if(code)throw new Error(e.response.status+': '+code.replaceAll('_',' ').toLowerCase()+' ('+code+')')
 throw e
}
async function submitOps(path,body){
 try{return await submit(path,body)}catch(e){withCode(e)}
}
async function patchOps(path,body){
 try{return await patch(path,body)}catch(e){withCode(e)}
}
async function deleteOps(path){
 let response
 try{response=await fetch('/api/v2'+path,{method:'DELETE',credentials:'include'})}
 catch{throw new Error('Connection interrupted. Check your network and try again; the period may not have been deleted.')}
 if(response.ok)return
 let detail=''
 try{const data=await response.json();detail=data.code||data.message||''}catch{/* non-JSON error body */}
 throw new Error('Delete failed ('+response.status+')'+(detail?': '+String(detail).replaceAll('_',' ').toLowerCase():'')+'. The period was not deleted.')
}
const idText=v=>v?String(v):'—'
const dateOrDash=v=>v?when(v):'—'

// Compact audit history: entries are {status,actor,reason,at} as returned.
function History({history}){
 if(!Array.isArray(history)||!history.length)
  return <p><small>No history recorded for this record.</small></p>
 return <details className="oop-history"><summary>History ({history.length})</summary>
  <ol>{history.map((entry,index)=><li key={index}>
   <strong>{label(entry.status||'unknown')}</strong>{' · '}{dateOrDash(entry.at)}
   {' · by '}{idText(entry.actor)}{entry.reason?<> — {entry.reason}</>:null}
  </li>)}</ol></details>
}

function Pager({page,more,onPage,name}){
 if(page<=1&&!more)return null
 return <nav className="oop-pager" aria-label={name+' pagination'}>
  {page>1&&<button type="button" onClick={()=>onPage(page-1)}>Newer {name}</button>}
  <span role="status" aria-live="polite">Page {page}{more?' · more available':''}</span>
  {more&&<button type="button" onClick={()=>onPage(page+1)}>Older {name}</button>}
 </nav>
}

// Dispute-raising + payment-status refresh for one statement. Both trust
// the server-derived fields; neither takes a payment or debits anything.
function SettlementActions({row,onChanged}){
 const disputeTask=useTask(),statusTask=useTask(),uid=useId()
 const [reason,setReason]=useState(''),[notice,setNotice]=useState(''),[checked,setChecked]=useState(null)
 const id=row._id||row.id
 const disputeStatus=row.disputeStatus||'none'
 const disputeBlocked=disputeStatus==='requested'||disputeStatus==='approved'
 function raiseDispute(e){
  e.preventDefault()
  const text=reason.trim()
  if(!text)return disputeTask.warn('Give a short reason for the dispute.')
  if(text.length>180)return disputeTask.warn('The reason can be at most 180 characters.')
  // A fresh idempotency key is generated for each attempt.
  const key=crypto.randomUUID()
  disputeTask.run(async()=>{
   await submitOps('/partner/settlements/'+encodeURIComponent(id)+'/dispute',{reason:text,key})
   setReason('')
   setNotice('Dispute raised for staff review. Raising a dispute does not itself lift any restriction or move money; TRIPZOVA staff decide the outcome, and nothing is debited automatically.')
   onChanged()
  })
 }
 function refreshStatus(){
  statusTask.run(async()=>{
   const result=await get('/partner/settlements/'+encodeURIComponent(id)+'/payment-status')
   setChecked({statement:result.statement||result,at:new Date()})
  })
 }
 const latest=checked?.statement
 return <div className="oop-actions">
  <div>
   <button type="button" disabled={statusTask.busy||!id} onClick={refreshStatus}>
    {statusTask.busy?'Checking payment status…':'Refresh payment status'}</button>
   <p><small>Read-only check of the latest statement state. Online payments are disabled and nothing is debited automatically.</small></p>
   <Alert>{statusTask.error}</Alert>
   {latest&&<div className="oop-notice" role="status" aria-live="polite">
    <p>Latest payment status, checked {checked.at.toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}:</p>
    <dl className="oop-grid">
     <div><dt>Status</dt><dd>{label(latest.status||'unknown')}</dd></div>
     <div><dt>Amount due</dt><dd>{latest.amountDuePaise!=null?money(latest.amountDuePaise):'—'}</dd></div>
     <div><dt>Paid</dt><dd>{latest.paidPaise!=null?money(latest.paidPaise):'—'}</dd></div>
     <div><dt>Outstanding</dt><dd>{latest.outstandingPaise!=null?money(latest.outstandingPaise):'—'}</dd></div>
     <div><dt>New bookings restricted</dt><dd>{latest.restrictNewBookings?'Yes':'No'}</dd></div>
     <div><dt>Dispute status</dt><dd>{label(latest.disputeStatus||'none')}</dd></div>
    </dl>
    {latest.restrictNewBookings
     ?<p>New quotes and bookings are currently restricted for your account. Existing trips are honoured and nothing is debited automatically.</p>
     :<p>New bookings are not restricted by this statement.</p>}
   </div>}
  </div>
  {disputeBlocked
   ?<p role="status">{disputeStatus==='requested'
      ?'A dispute on this statement is already waiting for a staff decision, so another cannot be raised until it is decided.'
      :'A dispute on this statement has been approved, so a new dispute cannot be raised on it.'}
     {row.disputeReason?<> Dispute reason: {row.disputeReason}</>:null}</p>
   :<form className="oop-form" onSubmit={raiseDispute} noValidate>
     <p>{disputeStatus==='rejected'
       ?'The previous dispute on this statement was rejected. You can raise a new dispute if something is still wrong.'
       :'If this statement looks wrong, raise a dispute for staff review.'}
       {' '}Staff decide the outcome; raising a dispute does not itself lift any restriction, take a payment, or debit anything automatically.</p>
     <label htmlFor={uid+'-dispute-reason'}>Dispute reason
      <textarea id={uid+'-dispute-reason'} required maxLength={180} rows={3}
       value={reason} onChange={e=>setReason(e.target.value)}/></label>
     <Alert>{disputeTask.error}</Alert>
     <Button type="submit" disabled={disputeTask.busy||!id}>
      {disputeTask.busy?'Raising dispute…':'Raise dispute'}</Button>
    </form>}
  {notice&&<p className="oop-notice" role="status" aria-live="polite">{notice}</p>}
 </div>
}

export function PartnerSettlements(){
 const [page,setPage]=useState(1)
 const {data,error,retry}=useRead('/partner/settlements?page='+page)
 const rows=data?.rows||[]
 // Server-derived restriction flag; not recomputed from dates or amounts.
 const restricted=rows.filter(r=>r.restrictNewBookings)
 return <>
  <Card dark><small>PARTNER SETTLEMENTS</small><h2>Weekly settlement statements</h2>
  <p>Each statement covers one week of completed bookings and the commission due on them. Online payments are disabled and there is no automatic bank debit: amounts below are statement records, and any payment is recorded by TRIPZOVA staff once verified.</p></Card>
  {restricted.length>0&&<Alert>Restriction warning: {restricted.length===1?'a statement on this page restricts':'statements on this page restrict'} new quotes and bookings for your account until the outstanding amount is resolved or a dispute is approved. Existing trips are honoured and are not cancelled by this restriction. Contact support if you believe a statement is wrong.</Alert>}
  {error?<Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>
  :!data?<Loader label="Loading settlements"/>
  :rows.length?<Card>
   <p role="status" aria-live="polite">{rows.length} statement{rows.length===1?'':'s'} on this page{data.more?', with older statements available':''}.</p>
   {rows.map(r=><article className="oop-row" key={r._id||r.weekStart}>
    <div className="line"><h3>Week of {when(r.weekStart)}</h3><span className="oop-chip">{label(r.status||'unknown')}</span></div>
    <p>{when(r.weekStart)} to {when(r.weekEnd)} · {r.bookingCount??0} completed booking{r.bookingCount===1?'':'s'}</p>
    <dl className="oop-grid">
     <div><dt>Statement date</dt><dd>{when(r.statementAt)}</dd></div>
     <div><dt>Due by</dt><dd>{when(r.dueBy)}</dd></div>
     <div><dt>Grace ends</dt><dd>{when(r.graceUntil)}</dd></div>
     <div><dt>Commission</dt><dd>{money(r.commissionPaise||0)}</dd></div>
     <div><dt>Amount due</dt><dd>{money(r.amountDuePaise||0)}</dd></div>
     <div><dt>Paid</dt><dd>{money(r.paidPaise||0)}</dd></div>
     <div><dt>Outstanding</dt><dd>{r.outstandingPaise!=null?money(r.outstandingPaise):'—'}</dd></div>
     <div><dt>New bookings restricted</dt><dd>{r.restrictNewBookings?'Yes':'No'}</dd></div>
     <div><dt>Dispute status</dt><dd>{label(r.disputeStatus||'none')}</dd></div>
     {r.disputeReason&&<div><dt>Dispute reason</dt><dd>{r.disputeReason}</dd></div>}
    </dl>
    {r.restrictNewBookings&&<p className="oop-restricted" role="status">New quotes and bookings are restricted
     {r.outstandingPaise!=null?<> with {money(r.outstandingPaise)} outstanding</>:null} until this is resolved.
     Existing trips are honoured; nothing is debited automatically.</p>}
    <SettlementActions row={r} onChanged={retry}/>
   </article>)}
  </Card>
  :<Card><p role="status">No settlement statements yet. A statement appears here after TRIPZOVA generates one for a week with completed bookings.</p></Card>}
  <Pager page={page} more={!!data?.more} onPage={setPage} name="statements"/>
  <PartnerCancellationReviews/>
 </>
}

// Cancellation / no-show review status for the partner's own bookings.
// Read-only: staff decide, a pending review charges nothing, and any
// approved fee is capped and ledger-only with no automatic debit.
export function PartnerCancellationReviews(){
 const [page,setPage]=useState(1)
 const {data,error,retry}=useRead('/partner/cancellation-reviews'+(page>1?'?page='+page:''))
 const rows=data?.rows||[]
 return <>
  <Card dark><small>CANCELLATION REVIEWS</small><h2>Review status</h2>
  <p>No-show and cancellation-exemption reviews on your bookings, decided by TRIPZOVA staff. A pending review charges nothing. If a no-show is approved, any fee is capped at the lower of 10% of the fare and ₹100, recorded on the ledger only, with no automatic debit. An approved exemption makes the cancellation fee ₹0.</p></Card>
  {error?<Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>
  :!data?<Loader label="Loading cancellation reviews"/>
  :rows.length?<Card>
   <p role="status" aria-live="polite">{rows.length} review{rows.length===1?'':'s'} on this page{data.more?', with older reviews available':''}.</p>
   {rows.map(r=><article className="oop-row" key={r._id||r.id||r.booking+r.kind}>
    <div className="line"><h3>{label(r.kind||'review')}</h3><span className="oop-chip">{label(r.status||'unknown')}</span></div>
    <dl className="oop-grid">
     <div><dt>Booking</dt><dd>{idText(r.booking)}</dd></div>
     <div><dt>Customer</dt><dd>{idText(r.customer)}</dd></div>
     {r.kind==='cancellation_exemption'&&<div><dt>Exemption claimed</dt><dd>{label(r.exemption||'none')}</dd></div>}
     <div><dt>Fee recorded</dt><dd>{r.feePaise!=null?money(r.feePaise):'—'}</dd></div>
     <div><dt>Requested by</dt><dd>{idText(r.requestedBy)}</dd></div>
     <div><dt>Decided by</dt><dd>{idText(r.decidedBy)}</dd></div>
     <div><dt>Decision reason</dt><dd>{r.decisionReason||'—'}</dd></div>
     <div><dt>Requested</dt><dd>{dateOrDash(r.createdAt)}</dd></div>
     <div><dt>Updated</dt><dd>{dateOrDash(r.updatedAt)}</dd></div>
    </dl>
    {r.status==='pending'&&<p role="status">Waiting for a staff decision. Nothing is charged while this review is pending.</p>}
    <History history={r.history}/>
   </article>)}
  </Card>
  :<Card><p role="status">No cancellation reviews yet. Reviews on your bookings will appear here with their status and any decision reason.</p></Card>}
  <Pager page={page} more={!!data?.more} onPage={setPage} name="reviews"/>
 </>
}

const KIND_LABELS={offline:'Offline work',other_platform:'Other platform',declared:'Declared work'}
function duration(start,end){
 const mins=Math.max(0,Math.round((Date.parse(end)-Date.parse(start))/60000))
 const h=Math.floor(mins/60),m=mins%60
 return h?`${h} h${m?` ${m} min`:''}`:`${m} min`
}

export function DriverDeclaredWork(){
 const [page,setPage]=useState(1)
 const {data,error,retry}=useRead('/driver/declared-work?page='+page)
 const task=useTask(),uid=useId(),formRef=useRef(null)
 const empty={start:'',end:'',kind:'offline',minutes:'',note:''}
 const [form,setForm]=useState(empty),[formError,setFormError]=useState(''),[notice,setNotice]=useState('')
 const [editingId,setEditingId]=useState(null)
 // Idempotency key for creating: kept while the form is unchanged so a
 // retry of the same declaration cannot post it twice, regenerated when
 // the declaration is edited or after a successful create.
 const [key,setKey]=useState(()=>crypto.randomUUID())
 const [deletingId,setDeletingId]=useState(null),[deleteError,setDeleteError]=useState('')
 const set=k=>e=>{setForm(f=>({...f,[k]:e.target.value}));setKey(crypto.randomUUID())}
 const rows=data?.rows||[]
 function cancelEdit(){
  setEditingId(null);setForm(empty);setFormError('');setKey(crypto.randomUUID())
 }
 function startEdit(r){
  setEditingId(r._id||r.id)
  setForm({start:localInput(r.start),end:localInput(r.end),kind:r.kind||'offline',
   minutes:r.drivingSec===undefined||r.drivingSec===null?'':String(Math.round(r.drivingSec/60)),
   note:r.note||''})
  setFormError('');setNotice('')
  requestAnimationFrame(()=>{
   const form=formRef.current
   if(!form)return
   form.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
   form.querySelector('input')?.focus({preventScroll:true})
  })
 }
 async function remove(r){
  const id=r._id||r.id
  if(!window.confirm('Delete this declared period ('+when(r.start)+' to '+when(r.end)+')? It will no longer count toward your duty caps.'))return
  setDeletingId(id);setDeleteError('');setNotice('')
  try{
   await deleteOps('/driver/declared-work/'+encodeURIComponent(id))
   if(editingId===id)cancelEdit()
   setNotice('Declared period deleted. It no longer counts toward your duty and rest caps.')
   retry()
  }catch(e){setDeleteError(e.message||'The period was not deleted. Please retry.')}
  finally{setDeletingId(null)}
 }
 function onSubmit(e){
  e.preventDefault()
  setNotice('')
  const from=Date.parse(form.start),to=Date.parse(form.end)
  const fail=m=>setFormError(m)
  if(!form.start||!form.end||Number.isNaN(from)||Number.isNaN(to))return fail('Enter both a start and an end date and time.')
  if(to<=from)return fail('The end must be after the start.')
  if(to-from>86400000)return fail('A declared period can be at most 24 hours. Split longer work into separate periods.')
  let drivingSec
  if(form.minutes.trim()!==''){
   const mins=Number(form.minutes)
   if(!Number.isInteger(mins)||mins<0)return fail('Driving minutes must be a whole number of minutes, or left blank.')
   if(mins*60>(to-from)/1000)return fail('Driving minutes cannot be longer than the declared period itself.')
   drivingSec=mins*60
  }
  if(form.note.trim().length>300)return fail('The note can be at most 300 characters.')
  setFormError('')
  const body={start:new Date(from).toISOString(),end:new Date(to).toISOString(),kind:form.kind,
   ...(drivingSec!==undefined?{drivingSec}:{}),
   ...(form.note.trim()?{note:form.note.trim()}:{})}
  task.run(async()=>{
   if(editingId){
    await patchOps('/driver/declared-work/'+encodeURIComponent(editingId),body)
    setNotice('Declared period updated. The revised period counts toward your duty and rest caps when trips are assigned.')
   }else{
    await submitOps('/driver/declared-work',{...body,key})
    setNotice('Declared work recorded. It now counts toward your duty and rest caps when trips are assigned.')
   }
   setEditingId(null);setForm(empty);setKey(crypto.randomUUID())
   if(page!==1)setPage(1);else retry()
  })
 }
 return <>
  <Card><h2>{editingId?'Edit declared period':'Declare offline or other-platform work'}</h2>
  <p>Work you do offline or for another platform still counts toward your duty caps, driving limits and rest rules on TRIPZOVA, so declare it here before accepting trips. If you leave driving minutes blank, the whole period counts as driving time. You can edit or delete a declared period below if you make a mistake.</p>
  <form ref={formRef} className="oop-form" onSubmit={onSubmit} noValidate>
   <div className="oop-cols">
    <label htmlFor={uid+'-start'}>Start<input id={uid+'-start'} type="datetime-local" required value={form.start} onChange={set('start')}/></label>
    <label htmlFor={uid+'-end'}>End<input id={uid+'-end'} type="datetime-local" required value={form.end} onChange={set('end')} aria-describedby={uid+'-span-hint'}/></label>
   </div>
   <small id={uid+'-span-hint'}>One period can cover at most 24 hours.</small>
   <div className="oop-cols">
    <label htmlFor={uid+'-kind'}>Kind of work<select id={uid+'-kind'} value={form.kind} onChange={set('kind')}>
     <option value="offline">Offline work</option>
     <option value="other_platform">Other platform</option>
     <option value="declared">Declared work</option>
    </select></label>
    <label htmlFor={uid+'-minutes'}>Driving minutes (optional)<input id={uid+'-minutes'} type="number" min="0" step="1" inputMode="numeric" value={form.minutes} onChange={set('minutes')} aria-describedby={uid+'-minutes-hint'}/></label>
   </div>
   <small id={uid+'-minutes-hint'}>Leave blank if the whole period was driving.</small>
   <label htmlFor={uid+'-note'}>Note (optional)<input id={uid+'-note'} type="text" maxLength={300} value={form.note} onChange={set('note')}/></label>
   <Alert>{formError||task.error}</Alert>
   {notice&&<p className="oop-notice" role="status" aria-live="polite">{notice}</p>}
   <div className="oop-actions">
    <Button type="submit" disabled={task.busy}>
     {task.busy?'Saving…':editingId?'Save changes':'Record declared work'}</Button>
    {editingId&&<button type="button" disabled={task.busy} onClick={cancelEdit}>Cancel editing</button>}
   </div>
  </form></Card>
  <Alert>{deleteError}</Alert>
  {error?<Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>
  :!data?<Loader label="Loading declared work"/>
  :rows.length?<Card>
   <p role="status" aria-live="polite">{rows.length} declared period{rows.length===1?'':'s'} on this page{data.more?', with older periods available':''}.</p>
   {rows.map(r=>{
    const id=r._id||r.id
    return <article className="oop-row" key={id||r.start+r.end}>
    <div className="line"><h3>{KIND_LABELS[r.kind]||label(r.kind||'declared')}</h3><span className="oop-chip">{duration(r.start,r.end)}</span></div>
    <p>{when(r.start)} to {when(r.end)}</p>
    <p>{r.drivingSec===undefined||r.drivingSec===null?'Driving time not declared separately, so the whole period counts as driving.':`Driving time declared: ${Math.round(r.drivingSec/60)} minutes.`}</p>
    {r.note&&<p>Note: {r.note}</p>}
    <small>Declared {when(r.createdAt)}
     {r.updatedAt?<> · Updated {when(r.updatedAt)}</>:null}
     {r.version!=null?<> · Version {r.version}</>:null}</small>
    <div className="oop-actions">
     <button type="button" disabled={!id||deletingId===id} onClick={()=>startEdit(r)}
      aria-label={'Edit declared period starting '+when(r.start)}>Edit</button>
     <button type="button" disabled={!id||deletingId===id} onClick={()=>remove(r)}
      aria-label={'Delete declared period starting '+when(r.start)}>
      {deletingId===id?'Deleting…':'Delete'}</button>
    </div>
   </article>})}
  </Card>
  :<Card><p role="status">No declared work yet. Periods you record above will appear here and count toward your duty caps.</p></Card>}
  <Pager page={page} more={!!data?.more} onPage={setPage} name="periods"/>
 </>
}

// datetime-local value in local time for a server timestamp.
function localInput(at){
 const d=new Date(at)
 if(Number.isNaN(d.getTime()))return ''
 const pad=n=>String(n).padStart(2,'0')
 return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function CancellationReviewAction({id,booking,refresh}){
 const [open,setOpen]=useState(false),[result,setResult]=useState(null),[formError,setFormError]=useState('')
 const task=useTask(),uid=useId()
 const [form,setForm]=useState({documentedArrival:false,arrivedAt:booking?.arrivedAt?localInput(booking.arrivedAt):'',contactAttempted:false,validReason:false,reason:''})
 if(!booking||!['assigned','arrived'].includes(booking.state))return null
 if(result)return <Card><h2>Customer no-show report</h2>
  <p className="oop-notice" role="status" aria-live="polite">{result.replayed
   ?`A no-show review already exists for this booking, so nothing new was submitted. Its current status is ${label(result.status||'pending')}.`
   :`Report submitted for staff review. Its status is ${label(result.status||'pending')}.`}</p>
  <p>Staff review decides the outcome; submitting a report does not cancel the booking or charge the customer. While the review is pending, nothing is charged. If staff approve it, any fee is capped at the lower of 10% of the fare and ₹100, recorded on the ledger only, with no automatic debit.</p></Card>
 const check=k=>e=>setForm(f=>({...f,[k]:e.target.checked}))
 function onSubmit(e){
  e.preventDefault()
  const reason=form.reason.trim()
  if(!reason)return setFormError('Give a short reason for the report.')
  if(reason.length>180)return setFormError('The reason can be at most 180 characters.')
  let arrivedAt
  if(form.arrivedAt){
   const at=Date.parse(form.arrivedAt)
   if(Number.isNaN(at))return setFormError('Enter a valid arrival time, or leave it blank.')
   if(at>Date.now())return setFormError('The arrival time cannot be in the future.')
   arrivedAt=new Date(at).toISOString()
  }
  setFormError('')
  task.run(async()=>{
   const r=await submit('/bookings/'+id+'/cancellation-review',{kind:'no_show',reason,
    documentedArrival:form.documentedArrival,contactAttempted:form.contactAttempted,
    validReason:form.validReason,...(arrivedAt?{arrivedAt}:{})})
   setResult(r);setOpen(false);refresh?.()
  })
 }
 return <Card><h2>Customer no-show</h2>
  <p>If the customer did not show up at pickup, you can report it for staff review. Staff decide the outcome and re-check the conditions; a pending review charges nothing, and any approved fee is capped at the lower of 10% of the fare and ₹100 with no automatic debit.</p>
  <button type="button" onClick={()=>setOpen(true)}>Report customer no-show</button>
  {open&&<Modal title="Report customer no-show" close={()=>setOpen(false)}>
   <form className="oop-form" onSubmit={onSubmit} noValidate>
    <p>Submitting this report does not cancel the booking or charge the customer. Staff review decides, and approval normally needs documented arrival, a 15-minute grace period after arrival, a contact attempt, and no valid reason from the customer. While the review is pending, nothing is charged; if approved, the fee is capped at the lower of 10% of the fare and ₹100, ledger only, with no automatic debit.</p>
    <label className="oop-check" htmlFor={uid+'-documented'}><input id={uid+'-documented'} type="checkbox" checked={form.documentedArrival} onChange={check('documentedArrival')}/><span>Arrival was documented (for example, the driver marked arrived at pickup)</span></label>
    <label htmlFor={uid+'-arrived'}>Arrival time{booking.arrivedAt?'':' (optional)'}<input id={uid+'-arrived'} type="datetime-local" value={form.arrivedAt} onChange={e=>setForm(f=>({...f,arrivedAt:e.target.value}))}/></label>
    <label className="oop-check" htmlFor={uid+'-contact'}><input id={uid+'-contact'} type="checkbox" checked={form.contactAttempted} onChange={check('contactAttempted')}/><span>We tried to contact the customer</span></label>
    <label className="oop-check" htmlFor={uid+'-valid'}><input id={uid+'-valid'} type="checkbox" checked={form.validReason} onChange={check('validReason')}/><span>The customer gave a valid reason for not showing up (staff should not charge a fee)</span></label>
    <label htmlFor={uid+'-reason'}>Reason<textarea id={uid+'-reason'} required maxLength={180} rows={3} value={form.reason} onChange={e=>setForm(f=>({...f,reason:e.target.value}))} aria-describedby={uid+'-reason-hint'}/></label>
    <small id={uid+'-reason-hint'}>At most 180 characters. Do not include licence numbers or other private document details.</small>
    <Alert>{formError||task.error}</Alert>
    <Button type="submit" disabled={task.busy}>{task.busy?'Submitting…':'Submit for staff review'}</Button>
   </form>
  </Modal>}
 </Card>
}
