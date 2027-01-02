import DateTimePicker from './customer/DateTimePicker'
import {useState} from 'react'
import {Alert,Card,Loader,useRead,useTask} from './customer/ui'
import {get,submit,label,money,when} from './customer/api'
import './owner-ops.css'

// Tranche 5 workstream A, extended in Tranche 6 (refund-reversal list,
// reason/history fields, server-derived settlement status, pure-read
// launch metrics with explicit assessment and freeze history): admin UI
// for the owner-ops endpoints
// (server/v2/ownerOps.js). Real API data only. Staff writes are scoped-MFA
// gated server-side (finance / operations); the Verification form in
// Admin.jsx provides the elevation, and API errors are surfaced as-is.

// Surface the server's own error code (e.g. AUTHOR_CANNOT_APPROVE) instead
// of only the generic status text message() would produce.
async function submitOps(path,body){
  try{return await submit(path,body)}
  catch(e){
    const code=e.response?.data?.code
    if(code)throw new Error(e.response.status+': '+code.replaceAll('_',' ').toLowerCase()+' ('+code+')')
    throw e
  }
}
// Strict rupees -> integer paise. No floats: "123.4" -> 12340, "123.45" -> 12345.
export function rupeesToPaise(value){
  const text=String(value??'').trim()
  if(!/^\d+(\.\d{1,2})?$/.test(text))return null
  const [rupees,paise='']=text.split('.')
  const total=Number(rupees)*100+Number(paise.padEnd(2,'0'))
  return Number.isSafeInteger(total)?total:null
}
const dateOrDash=value=>value?when(value):'—'
const yesNo=value=>value?'Yes':'No'
const idText=value=>value?String(value):'—'

function Shell({title,scope,children,notice}){
  return <section className="owner-ops" aria-labelledby="owner-ops-title">
    <h1 id="owner-ops-title">{title}</h1>
    <p className="oo-note">This area needs the {scope} staff permission. If a staff code box is shown above, verify
      first. The server enforces the permission and any refusal (for example 403) is shown below exactly as returned. Every change is audit-logged.</p>
    <p role="status" aria-live="polite" className="oo-notice">{notice}</p>
    {children}
  </section>
}
function Pager({page,setPage,more}){
  return <nav aria-label="Pagination" className="tools oo-pager">
    <span role="status">Page {page}</span>
    {page>1&&<button type="button" onClick={()=>setPage(page-1)}>Previous</button>}
    {more&&<button type="button" onClick={()=>setPage(page+1)}>Next</button>}
  </nav>
}
// Shared list states: loading / error+retry / empty. Renders rows via children.
function ListState({data,error,retry,empty,children}){
  if(error)return <Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>
  if(!data)return <Loader label="Loading records"/>
  if(!data.rows?.length)return <p role="status" className="empty-state">{empty}</p>
  return children(data.rows)
}
function PartnerFilter({id,onApply}){
  const [error,setError]=useState('')
  return <form className="tools oo-filter" onSubmit={e=>{
    e.preventDefault()
    const partner=new FormData(e.currentTarget).get('partner').trim()
    // The list endpoints silently ignore a malformed partner filter and
    // return every row, so reject it here instead of misleading staff.
    if(partner&&!/^[a-f0-9]{24}$/i.test(partner)){setError('Partner ID must be the 24-character record ID, or blank for all partners.');return}
    setError('');onApply(partner)
  }}>
    <label htmlFor={id}>Partner ID (optional filter)<input id={id} name="partner" autoComplete="off"/></label>
    <button type="submit">Apply filter</button>
    <Alert>{error}</Alert>
  </form>
}
function Facts({items}){
  return <dl className="oo-facts">{items.map(([term,value])=>
    <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>
}
const Status=({value})=><span className="oo-status">{label(value||'unknown')}</span>
const textOrDash=value=>value?String(value):'—'
// Compact audit history shared by agreements / reviews / invites:
// entries are {status,actor,reason,at} from the server, shown as-is.
function History({history}){
  if(!Array.isArray(history)||!history.length)
    return <p className="oo-hint">No history recorded for this record.</p>
  return <details className="oo-history"><summary>History ({history.length})</summary>
    <ol>{history.map((entry,index)=><li key={index}>
      <strong>{label(entry.status||'unknown')}</strong>
      {' · '}{dateOrDash(entry.at)}
      {' · by '}{idText(entry.actor)}
      {entry.reason?<> — {entry.reason}</>:null}
    </li>)}</ol></details>
}

// Decision form shared by agreements / reviews / invites: action + reason,
// optional confirm for destructive actions.
function DecisionForm({legend,actions,confirmFor=[],onDone,submitLabel='Record decision'}){
  const task=useTask(),[action,setAction]=useState('')
  if(!actions.length)return null
  return <details className="oo-decision"><summary>{legend}</summary>
    <form onSubmit={e=>{
      e.preventDefault()
      const form=e.currentTarget,reason=new FormData(form).get('reason').trim()
      if(confirmFor.includes(action)&&!window.confirm('Confirm “'+label(action)+'”? This is recorded in the audit log.'))return
      task.run(async()=>{await onDone(action,reason);form.reset();setAction('')})
    }}>
      <label>Decision<select required value={action} onChange={e=>setAction(e.target.value)}>
        <option value="">Choose decision</option>
        {actions.map(a=><option key={a} value={a}>{label(a)}</option>)}
      </select></label>
      <label>Reason<input required name="reason" maxLength={180}/></label>
      <button type="submit" className="primary" disabled={task.busy||!action}>{task.busy?'Recording…':submitLabel}</button>
      <Alert>{task.error}</Alert>
    </form></details>
}

// --- Commission agreements (finance) ---------------------------------------
function CommissionAgreements(){
  const [page,setPage]=useState(1),[partner,setPartner]=useState(''),[notice,say]=useState('')
  const [bps,setBps]=useState('500'),task=useTask()
  const query='/control/commission-agreements?page='+page+(partner?'&partner='+encodeURIComponent(partner):'')
  const {data,error,retry}=useRead(query)
  const bpsNumber=Number(bps),bpsValid=/^\d+$/.test(bps)&&bpsNumber>0&&bpsNumber<=750
  return <Shell title="Commission agreements" scope="finance" notice={notice}>
    <p>Standard commission is 5% (500 bps). A higher rate, up to the 7.5% cap (750 bps), applies only
      under an approved agreement and is snapshotted into quotes at quote time. The author of a draft
      cannot approve it — a different finance staffer must decide.</p>
    <Card><h2>Draft a commission agreement</h2>
      <form className="oo-form" onSubmit={e=>{
        e.preventDefault()
        const form=e.currentTarget,values=Object.fromEntries(new FormData(form))
        if(!bpsValid){task.warn('Commission must be a whole number of basis points between 1 and 750.');return}
        const effectiveFrom=values.effectiveFrom?new Date(values.effectiveFrom):null
        const expiresAt=values.expiresAt?new Date(values.expiresAt):null
        if(effectiveFrom&&expiresAt&&expiresAt<=effectiveFrom){task.warn('Expiry must be after the effective-from time.');return}
        task.run(async()=>{
          const row=await submitOps('/control/commission-agreements',{
            partner:values.partner.trim(),bps:bpsNumber,agreementRef:values.agreementRef.trim(),
            ...(effectiveFrom?{effectiveFrom:effectiveFrom.toISOString()}:{}),
            ...(expiresAt?{expiresAt:expiresAt.toISOString()}:{}),
            reason:values.reason.trim()})
          form.reset();setBps('500');say('Draft agreement '+row.id+' created at '+row.bps+' bps. Another finance staffer must approve it.')
          retry()
        })
      }}>
        <label>Partner ID<input required name="partner" autoComplete="off"/></label>
        <label>Commission (basis points, max 750)
          <input required name="bps" type="number" min="1" max="750" step="1" inputMode="numeric"
            value={bps} onChange={e=>setBps(e.target.value)} aria-describedby="oo-bps-hint"/></label>
        <p id="oo-bps-hint" className="oo-hint">{bpsValid
          ?bpsNumber+' bps = '+(bpsNumber/100)+'% commission'+(bpsNumber<=500?' (at or below the 5% standard rate)':' (above standard; needs this approved agreement)')
          :'Enter 1–750 bps (100 bps = 1%, so 500 = 5% and the cap 750 = 7.5%).'}</p>
        <label>Agreement reference<input required name="agreementRef" minLength={3} maxLength={300}/></label>
        <DateTimePicker title="Effective from (optional; defaults to now)" name="effectiveFrom" past required={false}/>
        <DateTimePicker title="Expires at (optional)" name="expiresAt" required={false}/>
        <label>Reason<input required name="reason" maxLength={180}/></label>
        <button type="submit" className="primary" disabled={task.busy}>{task.busy?'Drafting…':'Create draft'}</button>
        <Alert>{task.error}</Alert>
      </form></Card>
    <h2>Agreements</h2>
    <PartnerFilter id="oo-agreement-partner" onApply={value=>{setPartner(value);setPage(1)}}/>
    <ListState data={data} error={error} retry={retry} empty="No commission agreements match. Draft one above or clear the partner filter.">
      {rows=><ul className="oo-rows">{rows.map(row=><li key={row._id}><Card>
        <div className="line"><strong>{row.agreementRef}</strong><Status value={row.status}/></div>
        <Facts items={[
          ['Rate',row.bps+' bps ('+(row.bps/100)+'%)'],
          ['Partner',idText(row.partner)],
          ['Author',idText(row.author)],
          ['Approver',idText(row.approver)],
          ['Effective from',dateOrDash(row.effectiveFrom)],
          ['Expires',row.expiresAt?dateOrDash(row.expiresAt):'No expiry'],
          ['Reason',textOrDash(row.reason)],
          ['Created',dateOrDash(row.createdAt)],
          ['Updated',dateOrDash(row.updatedAt)],
          ['Agreement ID',row._id]]}/>
        <History history={row.history}/>
        {row.status==='draft'&&<p className="oo-hint">The author cannot approve this draft; a different finance staffer must approve or reject it.</p>}
        <DecisionForm legend={'Decide on '+row.agreementRef}
          actions={row.status==='draft'?['approved','rejected']:row.status==='approved'?['revoked']:[]}
          confirmFor={['revoked']}
          onDone={async(action,reason)=>{
            const result=await submitOps('/control/commission-agreements/'+row._id+'/decision',{action,reason})
            say('Agreement '+result.id+' is now '+label(result.status)+'.');retry()
          }}/>
      </Card></li>)}</ul>}
    </ListState>
    <Pager page={page} setPage={setPage} more={data?.more}/>
  </Shell>
}

// --- Settlements (finance) --------------------------------------------------
function SettlementPayment({row,onDone}){
  const task=useTask(),[key,setKey]=useState(()=>crypto.randomUUID())
  return <details className="oo-decision"><summary>Record verified payment</summary>
    <form onSubmit={e=>{
      e.preventDefault()
      const form=e.currentTarget,values=Object.fromEntries(new FormData(form))
      const amountPaise=rupeesToPaise(values.amount)
      if(!amountPaise){task.warn('Enter an amount in rupees with at most two decimal places, above zero.');return}
      task.run(async()=>{
        const result=await submitOps('/control/settlements/'+row._id+'/payment',{
          amountPaise,reference:values.reference.trim(),reason:values.reason.trim(),key})
        form.reset();setKey(crypto.randomUUID())
        onDone('Payment of '+money(amountPaise)+' recorded; statement is now '+label(result.statement.status)+
          (result.statement.outstandingPaise!=null?' with '+money(result.statement.outstandingPaise)+' outstanding':'')+
          '. No bank debit was initiated.')
      })
    }}>
      <label>Amount received (₹)<input required name="amount" inputMode="decimal" placeholder="e.g. 1250.50"/></label>
      <label>Payment reference<input required name="reference" maxLength={300}/></label>
      <label>Reason<input required name="reason" maxLength={180}/></label>
      <p className="oo-hint">Records a verified offline payment only. Idempotency key {key} is reused if you retry, so the same payment cannot be recorded twice.</p>
      <button type="submit" className="primary" disabled={task.busy}>{task.busy?'Recording…':'Record payment'}</button>
      <Alert>{task.error}</Alert>
    </form></details>
}
function SettlementDispute({row,onDone}){
  const task=useTask(),[decision,setDecision]=useState('')
  if(row.disputeStatus!=='requested')
    return <p className="oo-hint">{row.disputeStatus==='approved'
      ?'A dispute is approved for this statement, so the new-quote restriction does not apply while it stands. No dispute decision is waiting.'
      :row.disputeStatus==='rejected'
        ?'The dispute on this statement was rejected. No dispute decision is waiting; the partner may raise a new dispute.'
        :'No dispute has been raised on this statement, so there is no dispute decision to record.'}</p>
  return <details className="oo-decision"><summary>Record dispute decision</summary>
    <form onSubmit={e=>{
      e.preventDefault()
      const form=e.currentTarget,reason=new FormData(form).get('reason').trim()
      task.run(async()=>{
        const result=await submitOps('/control/settlements/'+row._id+'/dispute',{approved:decision==='approved',reason})
        form.reset();setDecision('')
        onDone('Dispute '+(decision==='approved'?'approved — the new-quote restriction is lifted while it stands':'rejected')+
          '; statement is now '+label(result.statement.status)+'.')
      })
    }}>
      <label>Dispute decision<select required value={decision} onChange={e=>setDecision(e.target.value)}>
        <option value="">Choose decision</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
      </select></label>
      <label>Reason<input required name="reason" maxLength={180}/></label>
      <button type="submit" className="primary" disabled={task.busy||!decision}>{task.busy?'Recording…':'Record dispute decision'}</button>
      <Alert>{task.error}</Alert>
    </form></details>
}
function Settlements(){
  const [page,setPage]=useState(1),[partner,setPartner]=useState(''),[notice,say]=useState('')
  const task=useTask()
  const query='/control/settlements?page='+page+(partner?'&partner='+encodeURIComponent(partner):'')
  const {data,error,retry}=useRead(query)
  const done=message=>{say(message);retry()}
  return <Shell title="Settlement statements" scope="finance" notice={notice}>
    <p>Weekly (IST) statements derived from immutable ledger postings: commission net of reversals plus
      adjustments is what the partner owes TRIPZOVA. Statement Monday, due Wednesday, then 48 hours of
      grace. Past grace with an outstanding balance and no approved dispute, the partner is restricted
      from new quotes; existing trips are always honoured. There is no automatic bank debit and no cash wallet.</p>
    <Card><h2>Generate a statement</h2>
      <form className="oo-form" onSubmit={e=>{
        e.preventDefault()
        const form=e.currentTarget,values=Object.fromEntries(new FormData(form))
        task.run(async()=>{
          const result=await submitOps('/control/settlements/generate',{
            partner:values.partner.trim(),reason:values.reason.trim(),
            ...(values.at?{at:new Date(values.at).toISOString()}:{})})
          const s=result.statement
          form.reset()
          say('Statement for week of '+dateOrDash(s.weekStart)+' generated: '+money(s.amountDuePaise)+
            ' due, '+money(s.paidPaise)+' paid, status '+label(s.status)+'.')
          retry()
        })
      }}>
        <label>Partner ID<input required name="partner" autoComplete="off"/></label>
        <DateTimePicker title="Week containing (optional; defaults to the current IST week)" name="at" past required={false}/>
        <label>Reason<input required name="reason" maxLength={180}/></label>
        <button type="submit" className="primary" disabled={task.busy}>{task.busy?'Generating…':'Generate statement'}</button>
        <Alert>{task.error}</Alert>
      </form></Card>
    <h2>Statements</h2>
    <PartnerFilter id="oo-settlement-partner" onApply={value=>{setPartner(value);setPage(1)}}/>
    <ListState data={data} error={error} retry={retry} empty="No settlement statements match. Generate one above or clear the partner filter.">
      {rows=><ul className="oo-rows">{rows.map(row=>{
        // Status, outstanding, restriction and dispute state are derived
        // by the server; the client displays them and never recomputes.
        const outstanding=row.outstandingPaise
        return <li key={row._id}><Card>
          <div className="line"><strong>Week of {dateOrDash(row.weekStart)}</strong><Status value={row.status}/></div>
          <Facts items={[
            ['Partner',idText(row.partner)],
            ['Week',dateOrDash(row.weekStart)+' – '+dateOrDash(row.weekEnd)],
            ['Statement issued',dateOrDash(row.statementAt)],
            ['Due by',dateOrDash(row.dueBy)],
            ['Grace until',dateOrDash(row.graceUntil)],
            ['Completed bookings',row.bookingCount??0],
            ['Commission (net)',money(row.commissionPaise||0)],
            ['Cash collected',money(row.cashCollectedPaise||0)],
            ['Partner earnings',money(row.earningsPaise||0)],
            ['Adjustments',money(row.adjustmentsPaise||0)],
            ['Amount due',money(row.amountDuePaise||0)],
            ['Paid',money(row.paidPaise||0)],
            ['Outstanding',outstanding!=null?money(outstanding):'—'],
            ['New bookings restricted',yesNo(row.restrictNewBookings)],
            ['Dispute status',label(row.disputeStatus||'none')],
            ...(row.disputeReason?[['Dispute reason',row.disputeReason]]:[]),
            ['Statement ID',row._id]]}/>
          {row.restrictNewBookings&&<p className="oo-hint">Restricted: the server reports new bookings are restricted for this partner
            {outstanding!=null?<> with {money(outstanding)} outstanding</>:null}, so new quotes are blocked.
            Existing trips are honoured. Recording payment in full or approving a dispute lifts the restriction.</p>}
          {row.disputeStatus==='approved'&&<p className="oo-hint">An approved dispute is in place, so the new-quote restriction does not apply while it stands.</p>}
          {row.disputeStatus==='requested'&&<p className="oo-hint">A dispute has been raised on this statement and is waiting for a finance decision below.</p>}
          {row.status==='grace'&&<p className="oo-hint">In the 48-hour grace period after the due date; restriction starts after {dateOrDash(row.graceUntil)} if still outstanding.</p>}
          <p className="oo-hint">No automatic debit is ever taken for this statement; payments are verified offline and recorded here.</p>
          <SettlementPayment row={row} onDone={done}/>
          <SettlementDispute row={row} onDone={done}/>
        </Card></li>})}</ul>}
    </ListState>
    <Pager page={page} setPage={setPage} more={data?.more}/>
  </Shell>
}

// --- Refund commission reversal (finance) -----------------------------------
function RefundReversal(){
  const task=useTask(),[result,setResult]=useState(null),[key,setKey]=useState(()=>crypto.randomUUID())
  const [booking,setBooking]=useState(''),[filterError,setFilterError]=useState('')
  const [page,setPage]=useState(1)
  const listQuery='/control/refund-reversals'+(booking?'?booking='+encodeURIComponent(booking):'')
    +(page>1?(booking?'&':'?')+'page='+page:'')
  const list=useRead(listQuery)
  const detailTask=useTask(),[detail,setDetail]=useState(null)
  const showDetail=id=>detailTask.run(async()=>{
    const row=await get('/control/refund-reversals/'+encodeURIComponent(id))
    setDetail(row?.reversal||row)
  })
  return <Shell title="Refund commission reversal" scope="finance"
    notice={result?'Reversal recorded.':''}>
    <p>Reverses commission proportionally when part of a completed booking’s eligible fare is refunded,
      capped at the commission actually taken (net of earlier reversals). This is a ledger/audit entry
      only — the payment gateway is disabled, so no money moves and no refund is sent from here.</p>
    <Card><h2>Record a reversal</h2>
      <form className="oo-form" onSubmit={e=>{
        e.preventDefault()
        const form=e.currentTarget,values=Object.fromEntries(new FormData(form))
        const refundedEligiblePaise=rupeesToPaise(values.amount)
        if(!refundedEligiblePaise){task.warn('Enter the refunded eligible amount in rupees with at most two decimal places, above zero.');return}
        task.run(async()=>{
          const outcome=await submitOps('/control/bookings/'+encodeURIComponent(values.booking.trim())+'/refund-reversal',{
            refundedEligiblePaise,reason:values.reason.trim(),key})
          setResult({...outcome,refundedEligiblePaise})
          form.reset();setKey(crypto.randomUUID());list.retry()
        })
      }}>
        <label>Completed booking ID<input required name="booking" autoComplete="off"/></label>
        <label>Refunded eligible fare (₹)<input required name="amount" inputMode="decimal" placeholder="e.g. 400.00"/></label>
        <label>Reason<input required name="reason" maxLength={180}/></label>
        <p className="oo-hint">Idempotency key {key} is reused on retry, so the same reversal cannot be posted twice.
          The booking must be completed under an owner policy with commission taken.</p>
        <button type="submit" className="primary" disabled={task.busy}>{task.busy?'Recording…':'Record reversal'}</button>
        <Alert>{task.error}</Alert>
      </form>
      {result&&<div aria-live="polite"><h3>Result</h3>
        <Facts items={[
          ['Reversal ID',result.id],
          ['Refunded eligible fare',money(result.refundedEligiblePaise)],
          ['Commission reversed',money(result.commissionReversalPaise||0)],
          ...(result.eligibleFarePaise!=null?[['Eligible fare',money(result.eligibleFarePaise)]]:[]),
          ['Gateway','Disabled — ledger only, no refund sent'],
          ...(result.replayed?[['Replayed','Yes — this key was already recorded, nothing was posted again']]:[])]}/>
      </div>}
    </Card>
    <h2>Recorded refund reversals</h2>
    <p>Ledger entries already recorded, newest first as returned by the server. Amounts are shown in
      rupees. Viewing this list moves no money; the payment gateway remains disabled.</p>
    <form className="tools oo-filter" onSubmit={e=>{
      e.preventDefault()
      const value=new FormData(e.currentTarget).get('booking').trim()
      if(value&&!/^[a-f0-9]{24}$/i.test(value)){
        setFilterError('Booking ID must be the 24-character record ID, or blank for all bookings.');return}
      setFilterError('');setBooking(value);setPage(1);setDetail(null)
    }}>
      <label htmlFor="oo-reversal-booking">Booking ID (optional filter)
        <input id="oo-reversal-booking" name="booking" autoComplete="off"/></label>
      <button type="submit">Apply filter</button>
      <Alert>{filterError}</Alert>
    </form>
    <ListState data={list.data} error={list.error} retry={list.retry}
      empty={booking?'No refund reversals are recorded for that booking.':'No refund reversals have been recorded yet.'}>
      {rows=><ul className="oo-rows">{rows.map(row=>{
        const id=row._id||row.id
        return <li key={id}><Card>
          <div className="line"><strong>Booking {idText(row.booking)}</strong><Status value={row.status}/></div>
          <Facts items={[
            ['Partner',idText(row.partner)],
            ['Refunded eligible fare',row.refundedEligiblePaise!=null?money(row.refundedEligiblePaise):'—'],
            ['Commission reversed',row.commissionReversalPaise!=null?money(row.commissionReversalPaise):'—'],
            ['Reason',textOrDash(row.reason)],
            ['Recorded by',idText(row.actor)],
            ['Created',dateOrDash(row.createdAt)],
            ['Updated',dateOrDash(row.updatedAt)],
            ['Reversal ID',idText(id)]]}/>
          <div className="oo-actions">
            <button type="button" disabled={detailTask.busy} onClick={()=>showDetail(id)}>
              {detailTask.busy?'Loading detail…':'View detail'}</button>
          </div>
        </Card></li>})}</ul>}
    </ListState>
    <Pager page={page} setPage={setPage} more={list.data?.more}/>
    <Alert>{detailTask.error}</Alert>
    {detail&&<Card><div aria-live="polite">
      <div className="line"><h3>Reversal detail</h3><Status value={detail.status}/></div>
      <Facts items={[
        ['Reversal ID',idText(detail._id||detail.id)],
        ['Booking',idText(detail.booking)],
        ['Partner',idText(detail.partner)],
        ['Refunded eligible fare',detail.refundedEligiblePaise!=null?money(detail.refundedEligiblePaise):'—'],
        ['Commission reversed',detail.commissionReversalPaise!=null?money(detail.commissionReversalPaise):'—'],
        ['Reason',textOrDash(detail.reason)],
        ['Recorded by',idText(detail.actor)],
        ['Created',dateOrDash(detail.createdAt)],
        ['Updated',dateOrDash(detail.updatedAt)],
        ['Gateway','Disabled — ledger only, no refund sent']]}/>
      <div className="oo-actions">
        <button type="button" onClick={()=>setDetail(null)}>Close detail</button>
      </div>
    </div></Card>}
  </Shell>
}

// --- Cancellation reviews (operations) --------------------------------------
function CancellationReviews(){
  const [page,setPage]=useState(1),[status,setStatus]=useState('pending'),[notice,say]=useState('')
  const query='/control/cancellation-reviews?page='+page+(status?'&status='+status:'')
  const {data,error,retry}=useRead(query)
  return <Shell title="Cancellation reviews" scope="operations" notice={notice}>
    <p>No-show and cancellation-exemption reviews. An approved no-show charges the capped fee —
      10% of the fare, at most ₹100 — as a ledger entry only; there is no automatic debit, and any
      collected excess becomes refund-due. An approved exemption makes the cancellation fee ₹0.
      A pending review never charges. The person who requested the review cannot decide it.</p>
    <form className="tools oo-filter" onSubmit={e=>e.preventDefault()}>
      <label htmlFor="oo-review-status">Status filter
        <select id="oo-review-status" value={status} onChange={e=>{setStatus(e.target.value);setPage(1)}}>
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select></label>
    </form>
    <ListState data={data} error={error} retry={retry}
      empty={'No '+(status?label(status).toLowerCase()+' ':'')+'cancellation reviews. Nothing is waiting on a decision here.'}>
      {rows=><ul className="oo-rows">{rows.map(row=><li key={row._id}><Card>
        <div className="line"><strong>{label(row.kind)}</strong><Status value={row.status}/></div>
        <Facts items={[
          ['Booking',idText(row.booking)],
          ['Customer',idText(row.customer)],
          ['Partner',idText(row.partner)],
          ...(row.kind==='cancellation_exemption'?[['Exemption claimed',label(row.exemption||'none')]]:[]),
          ['Fee recorded',money(row.feePaise||0)],
          ['Documented arrival',yesNo(row.documentedArrival)],
          ['Arrived at',dateOrDash(row.arrivedAt)],
          ['Contact attempted',yesNo(row.contactAttempted)],
          ['Valid reason claimed',yesNo(row.validReason)],
          ['Requested by',idText(row.requestedBy)],
          ['Decided by',idText(row.decidedBy)],
          ['Decision reason',textOrDash(row.decisionReason)],
          ['Requested',dateOrDash(row.createdAt)],
          ['Updated',dateOrDash(row.updatedAt)],
          ['Review ID',row._id]]}/>
        <History history={row.history}/>
        {row.kind==='no_show'&&row.status==='pending'&&<p className="oo-hint">Approving re-checks documented arrival, the 15-minute grace,
          a contact attempt and no valid reason; the fee is capped at min(10%, ₹100) and is never auto-debited.</p>}
        {row.kind==='cancellation_exemption'&&row.status==='pending'&&<p className="oo-hint">Approving makes the cancellation fee ₹0;
          rejecting leaves the standard inside-window cap (10%, at most ₹100) to the normal cancel path. No fee is posted by this decision itself.</p>}
        <DecisionForm legend={'Decide this '+label(row.kind).toLowerCase()+' review'}
          actions={row.status==='pending'?['approved','rejected']:[]}
          onDone={async(action,reason)=>{
            const result=await submitOps('/control/cancellation-reviews/'+row._id+'/decision',{action,reason})
            say(label(result.kind)+' review '+result.id+' '+label(result.status).toLowerCase()+
              (result.feePaise?'; capped fee '+money(result.feePaise)+' recorded in the ledger, no automatic debit.':'; no fee charged.'))
            retry()
          }}/>
      </Card></li>)}</ul>}
    </ListState>
    <Pager page={page} setPage={setPage} more={data?.more}/>
  </Shell>
}

// --- Launch invites (operations) --------------------------------------------
function LaunchInvites(){
  const [page,setPage]=useState(1),[partner,setPartner]=useState(''),[notice,say]=useState('')
  const task=useTask()
  const query='/control/launch-invites?page='+page+(partner?'&partner='+encodeURIComponent(partner):'')
  const {data,error,retry}=useRead(query)
  return <Shell title="Launch invites" scope="operations" notice={notice}>
    <p>Surat invite-only pilot. Owner-policy quotes need an approved invite covering an approved service
      area, an approved and active partner, and no active launch freeze. The staffer who invites a
      partner cannot approve that invite — a different operations staffer must decide.</p>
    <Card><h2>Invite a partner</h2>
      <form className="oo-form" onSubmit={e=>{
        e.preventDefault()
        const form=e.currentTarget,values=Object.fromEntries(new FormData(form))
        const serviceAreas=values.serviceAreas.split(',').map(a=>a.trim()).filter(Boolean)
        if(serviceAreas.length>20){task.warn('At most 20 service areas can be listed.');return}
        task.run(async()=>{
          const row=await submitOps('/control/launch-invites',{
            partner:values.partner.trim(),
            ...(values.branch.trim()?{branch:values.branch.trim()}:{}),
            city:values.city.trim(),
            ...(serviceAreas.length?{serviceAreas}:{}),
            reason:values.reason.trim()})
          form.reset();say('Invite '+row.id+' created for '+row.city+'. Another operations staffer must approve it.')
          retry()
        })
      }}>
        <label>Partner ID<input required name="partner" autoComplete="off"/></label>
        <label>Branch ID (optional; leave blank for all branches)<input name="branch" autoComplete="off"/></label>
        <label>City<input required name="city" defaultValue="Surat" maxLength={300}/></label>
        <label>Service areas (comma-separated; blank uses the city)
          <input name="serviceAreas" placeholder="Surat"/></label>
        <label>Reason<input required name="reason" maxLength={180}/></label>
        <button type="submit" className="primary" disabled={task.busy}>{task.busy?'Inviting…':'Create invite'}</button>
        <Alert>{task.error}</Alert>
      </form></Card>
    <h2>Invites</h2>
    <PartnerFilter id="oo-invite-partner" onApply={value=>{setPartner(value);setPage(1)}}/>
    <ListState data={data} error={error} retry={retry} empty="No launch invites match. Invite a partner above or clear the partner filter.">
      {rows=><ul className="oo-rows">{rows.map(row=><li key={row._id}><Card>
        <div className="line"><strong>{row.city}</strong><Status value={row.status}/></div>
        <Facts items={[
          ['Partner',idText(row.partner)],
          ['Branch',row.branch?idText(row.branch):'All branches'],
          ['Service areas',(row.serviceAreas?.length?row.serviceAreas:[row.city]).join(', ')],
          ['Invited by',idText(row.invitedBy)],
          ['Approved by',idText(row.approvedBy)],
          ['Reason',textOrDash(row.reason)],
          ['Created',dateOrDash(row.createdAt)],
          ['Updated',dateOrDash(row.updatedAt)],
          ['Invite ID',row._id]]}/>
        <History history={row.history}/>
        {row.status==='invited'&&<p className="oo-hint">The inviter cannot approve this invite; a different operations staffer must approve it before the partner can receive owner-policy quotes.</p>}
        <DecisionForm legend={'Decide invite for partner '+idText(row.partner)}
          actions={row.status==='invited'?['approved','revoked']:row.status==='approved'?['revoked']:[]}
          confirmFor={['revoked']}
          onDone={async(action,reason)=>{
            const result=await submitOps('/control/launch-invites/'+row._id+'/decision',{action,reason})
            say('Invite '+result.id+' is now '+label(result.status)+'.');retry()
          }}/>
      </Card></li>)}</ul>}
    </ListState>
    <Pager page={page} setPage={setPage} more={data?.more}/>
  </Shell>
}

// --- Launch metrics (operations) --------------------------------------------
const SEVERE_KINDS=['duplicate_booking','data_exposure','data_corruption','payment_mismatch','unsafe_dispatch']
function LaunchMetrics(){
  // GET /control/launch-metrics is a pure read (assessmentOnly): refreshing
  // never creates a freeze. Only the explicit "Assess now" POST below can.
  const {data,error,retry}=useRead('/control/launch-metrics')
  const [freezePage,setFreezePage]=useState(1)
  const freezes=useRead('/control/launch-freezes'+(freezePage>1?'?page='+freezePage:''))
  const [notice,say]=useState(''),severeTask=useTask(),releaseTask=useTask(),assessTask=useTask()
  const [key,setKey]=useState(()=>crypto.randomUUID()),[confirmed,setConfirmed]=useState(false)
  const refreshAll=()=>{retry();freezes.retry()}
  return <Shell title="Launch metrics" scope="operations" notice={notice}>
    <p>Rolling-window assessment of quote attempts. Rollback review is flagged when unexpected failures
      exceed 2% over 30 minutes with at least 50 attempts. A severe event freezes new owner-policy quotes
      immediately. Nothing rolls back destructively or automatically — committed trips and the ledger are preserved.</p>
    {error?<Card><Alert>{error}</Alert><button type="button" onClick={retry}>Retry</button></Card>
      :!data?<Loader label="Loading launch metrics"/>
      :<Card><div className="line"><h2>Current status</h2>
        <Status value={data.frozen?'frozen':'not_frozen'}/></div>
        <Facts items={[
          ['Verdict',data.verdict?label(data.verdict):'—'],
          ['Quote attempts in window',data.attempts??0],
          ['Unexpected failures',data.unexpectedFailures??0],
          ['Unexpected failure rate',((data.failureBps??0)/100)+'% ('+(data.failureBps??0)+' bps)'],
          ['Window',Math.round((data.windowSec??0)/60)+' minutes'],
          ['Frozen',yesNo(data.frozen)],
          ['Freeze ID',data.freezeId||'None'],
          ['Assessment only (read-only)',yesNo(data.assessmentOnly)],
          ['Freeze would trigger on assessment',yesNo(data.freezeWouldTrigger)],
          ['Rollback review flagged',yesNo(data.rollbackReview)],
          ['Severe events in window',data.severeEvents?.length?data.severeEvents.map(label).join(', '):'None'],
          ['Automatic destructive rollback',yesNo(data.automaticDestructiveRollback)],
          ['Committed trips and ledger preserved',yesNo(data.preserveCommittedTripsAndLedger)]]}/>
        {data.frozen&&<p className="oo-hint">New owner-policy quotes are blocked while this freeze is active. Release it below only after the severe event is understood and resolved.</p>}
        {!data.frozen&&data.freezeWouldTrigger&&<p className="oo-hint" role="status">The current window would trigger a freeze if an assessment runs.
          Refreshing this page has not created one — it is a read-only check. Use “Assess now” below only if you intend to run the assessment and create the freeze.</p>}
        {!data.frozen&&!data.freezeWouldTrigger&&<p className="oo-hint">The current window would not trigger a freeze on assessment.</p>}
        {data.rollbackReview&&<p className="oo-hint">Rollback review threshold crossed (over 2% unexpected failures, at least 50 attempts in the window). Review before continuing the pilot; no rollback happens automatically.</p>}
        <div className="oo-actions">
          <button type="button" onClick={retry}>Refresh status (read-only)</button>
        </div>
        <p className="oo-hint">Refreshing only re-reads the metrics. It does not run an assessment and cannot create a freeze.</p>
      </Card>}
    <Card><h2>Assess now</h2>
      <p>Running an assessment applies the launch rules to the current window. If the freeze threshold is
        met, this creates a freeze and blocks new owner-policy quotes. This is separate from refreshing,
        which never changes anything.</p>
      <form className="oo-form" onSubmit={e=>{
        e.preventDefault()
        const form=e.currentTarget,reason=new FormData(form).get('reason').trim()
        if(!window.confirm('Run the launch assessment now? If the threshold is met, this creates a freeze and blocks new owner-policy quotes.'))return
        assessTask.run(async()=>{
          const result=await submitOps('/control/launch-metrics/assess',{reason})
          form.reset()
          const frozen=result.frozen??result.assessment?.frozen
          const freezeId=result.freezeId??result.assessment?.freezeId
          say(frozen
            ?'Assessment run: launch is frozen'+(freezeId?' (freeze '+freezeId+')':'')+'. New owner-policy quotes are blocked.'
            :'Assessment run: no freeze was created.')
          refreshAll()
        })
      }}>
        <label>Assessment reason<input required name="reason" maxLength={180}/></label>
        <button type="submit" className="primary" disabled={assessTask.busy}>
          {assessTask.busy?'Assessing…':'Assess now'}</button>
        <Alert>{assessTask.error}</Alert>
      </form></Card>
    <h2>Freeze history</h2>
    <ListState data={freezes.data} error={freezes.error} retry={freezes.retry}
      empty="No launch freezes have been recorded.">
      {rows=><ul className="oo-rows">{rows.map((row,index)=><li key={row._id||row.id||index}><Card>
        <div className="line"><strong>{row.active?'Active freeze':'Released freeze'}</strong>
          <Status value={row.active?'active':'released'}/></div>
        <Facts items={[
          ['Reason',textOrDash(row.reason)],
          ['Severe event',row.severeEvent?label(row.severeEvent):'None recorded'],
          ['Created',dateOrDash(row.createdAt)],
          ['Updated',dateOrDash(row.updatedAt)],
          ['Released by',idText(row.releasedBy)],
          ['Released at',dateOrDash(row.releasedAt)],
          ['Release reason',textOrDash(row.releaseReason)],
          ['Freeze ID',idText(row._id||row.id)]]}/>
      </Card></li>)}</ul>}
    </ListState>
    <Pager page={freezePage} setPage={setFreezePage} more={freezes.data?.more}/>
    <Card><h2>Report a severe event</h2>
      <p>Reporting freezes new owner-policy quotes straight away. Use only for a confirmed severe event.</p>
      <form className="oo-form" onSubmit={e=>{
        e.preventDefault()
        const form=e.currentTarget,values=Object.fromEntries(new FormData(form))
        if(!window.confirm('Report “'+label(values.failureKind)+'” as a severe event? This freezes new owner-policy quotes.'))return
        severeTask.run(async()=>{
          const result=await submitOps('/control/launch-metrics/severe',{
            failureKind:values.failureKind,reason:values.reason.trim(),key})
          form.reset();setKey(crypto.randomUUID())
          say('Severe event recorded. Launch is '+(result.frozen?'frozen (freeze '+result.freezeId+')':'not frozen')+'.')
          refreshAll()
        })
      }}>
        <label>Severe event kind<select required name="failureKind" defaultValue="">
          <option value="">Choose event kind</option>
          {SEVERE_KINDS.map(kind=><option key={kind} value={kind}>{label(kind)}</option>)}
        </select></label>
        <label>Reason<input required name="reason" maxLength={180}/></label>
        <p className="oo-hint">Idempotency key {key} is reused on retry, so the same report is not recorded twice.</p>
        <button type="submit" className="primary" disabled={severeTask.busy}>{severeTask.busy?'Reporting…':'Report severe event and freeze'}</button>
        <Alert>{severeTask.error}</Alert>
      </form></Card>
    <Card><h2>Release the launch freeze</h2>
      {data&&!data.frozen
        ?<p role="status">No freeze is active, so there is nothing to release.</p>
        :<form className="oo-form" onSubmit={e=>{
          e.preventDefault()
          const form=e.currentTarget,reason=new FormData(form).get('reason').trim()
          releaseTask.run(async()=>{
            const result=await submitOps('/control/launch-freeze/release',{reason})
            form.reset();setConfirmed(false)
            say('Freeze '+result.freezeId+' released. No destructive rollback was performed.')
            refreshAll()
          })
        }}>
          <label>Release reason<input required name="reason" maxLength={180}/></label>
          <label className="oo-check"><input type="checkbox" checked={confirmed}
            onChange={e=>setConfirmed(e.target.checked)}/>
            I confirm the severe event is resolved and new owner-policy quotes may resume.</label>
          <button type="submit" className="primary" disabled={releaseTask.busy||!confirmed}>
            {releaseTask.busy?'Releasing…':'Release freeze'}</button>
          <Alert>{releaseTask.error}</Alert>
        </form>}
    </Card>
  </Shell>
}

export const OWNER_OPS_AREAS={
  'commission-agreements':{scope:'finance',title:'Commission agreements',View:CommissionAgreements},
  'settlements':{scope:'finance',title:'Settlements',View:Settlements},
  'refund-reversal':{scope:'finance',title:'Refund reversal',View:RefundReversal},
  'cancellation-reviews':{scope:'operations',title:'Cancellation reviews',View:CancellationReviews},
  'launch-invites':{scope:'operations',title:'Launch invites',View:LaunchInvites},
  'launch-metrics':{scope:'operations',title:'Launch metrics',View:LaunchMetrics},
}
export default function OwnerOpsAdmin({name}){
  const area=OWNER_OPS_AREAS[name]
  if(!area)return <Alert>Unknown owner-operations area.</Alert>
  const {View}=area
  return <View/>
}
