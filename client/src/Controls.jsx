import DateTimePicker from './customer/DateTimePicker'
import {useState} from 'react'

import {Alert,Card,Modal,useTask,useRead} from './customer/ui'
import {submit,sendFile,label,get,when,patch} from './customer/api'
import {otp,otpReady,otpToken,OtpCheck,SmsNote} from './customer/otp'
import {useAuth} from './context/AuthContext'

export function Security(){
 const [step,set]=useState(null),task=useTask()
 return <><button type="button" disabled={task.busy} onClick={()=>task.run(async()=>set(await submit('/control/enroll',{})))}>{task.busy?'Working…':'Enroll or rotate authenticator'}</button>
 <Alert>{task.error}</Alert>
 {step&&<Modal title="Private setup" close={()=>set(null)}>
 {step.seed?<form onSubmit={e=>{
   e.preventDefault()
   const code=e.currentTarget.elements.pin.value
   task.run(async()=>set(await submit('/control/enroll',{confirm:true,code})))
 }}><p>Enter this setup key in your authenticator. Never share it.</p><code>{step.seed}</code>
 <label>Six-digit code<input required inputMode="numeric" autoComplete="off" name="pin" pattern="[0-9]{6}"/></label>
 <button type="submit" disabled={task.busy}>Activate</button></form>:<><p>Store these one-use recovery codes privately. They will not appear again.</p>
 {step.codes.map(c=><p key={c}><code>{c}</code></p>)}</>}
 <Alert>{task.error}</Alert></Modal>}</>
}
const pretty=value=>JSON.stringify(value,null,2)
function PolicyFields({policy,update}){
 const labels={quoteSec:'Quote validity (seconds)',holdSec:'Hold validity (seconds)',responseSec:'Partner deadline (seconds)',contactSec:'Driver contact lead (seconds)',dutySec:'Duty limit (seconds)',restSec:'Minimum rest (seconds)',turnaroundSec:'Turnaround (seconds)',commissionBps:'Commission (basis points)',supportSec:'Support target (seconds)',pinAttempts:'PIN attempt limit'}
 const flags={cashEnabled:'Cash bookings',allowPickupCash:'Cash at pickup'}
 const change=patch=>update(pretty({...policy,...patch}))
 const [problem,warn]=useState('')
 const categories=Array.isArray(policy.vehicleCategories)?policy.vehicleCategories:[]
 const trips=policy.bookingTypes||['one_way','round_trip','rental']
 return <><details open><summary>Booking and support rules</summary>
 <div className="rules">{Object.entries(labels).map(([k,title])=><label key={k}>{title}<input type="number" min={0} step={1} value={policy[k]??''} onChange={e=>change({[k]:e.target.value===''?undefined:Number(e.target.value)})}/></label>)}</div>
 <div className="tools">{Object.entries(flags).map(([k,title])=><label key={k}><input type="checkbox" checked={!!policy[k]} onChange={e=>change({[k]:e.target.checked})}/>{title}</label>)}</div>
 <fieldset><legend>Booking types</legend>{['one_way','round_trip','rental'].map(k=><label key={k}><input type="checkbox" checked={trips.includes(k)} onChange={e=>change({bookingTypes:e.target.checked?[...trips,k]:trips.filter(v=>v!==k)})}/>{k.replace('_',' ')}</label>)}</fieldset>
 <div className="tools">{['immediate','reservations'].map(k=><label key={k}><input type="checkbox" checked={policy.features?.[k]!==false} onChange={e=>change({features:{...policy.features,[k]:e.target.checked}})}/>Enable {k}</label>)}</div></details>
 <details><summary>Vehicle categories</summary>
 <p>Partners choose from the active categories. With an empty list they can type any category. Switching one off keeps existing vehicles.</p>
 {categories.map(c=><label key={c.key}><input type="checkbox" checked={c.active===true} onChange={e=>change({vehicleCategories:categories.map(x=>x.key===c.key?{...x,active:e.target.checked}:x)})}/>{c.label} ({c.key})</label>)}
 <form onSubmit={e=>{
   e.preventDefault()
   const name=new FormData(e.currentTarget).get('label').trim(),key=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40)
   if(!key||categories.some(c=>c.key===key)){warn('Use a new category name with letters or numbers.');return}
   warn('')
   change({vehicleCategories:[...categories,{key,label:name,active:true}]})
   e.currentTarget.reset()
 }}><label>New category<input required name="label" maxLength={60}/></label><button type="submit">Add category to draft</button></form><Alert>{problem}</Alert></details>
 <details><summary>Notifications</summary>
 <label><input type="checkbox" checked={policy.notifications?.enabled!==false} onChange={e=>change({notifications:{templates:{},...policy.notifications,enabled:e.target.checked}})}/>Deliver booking notifications (in-app, email and SMS)</label>
 <form onSubmit={e=>{
   e.preventDefault()
   const {event,text}=Object.fromEntries(new FormData(e.currentTarget))
   change({notifications:{enabled:true,...policy.notifications,templates:{...policy.notifications?.templates,[event]:text}}})
   e.currentTarget.reset()
 }}><label>Destination from Notices<input required name="event" maxLength={140}/></label><label>Plain-text template<input required name="text" maxLength={300}/></label><button type="submit">Set template in draft</button></form>
 </details></>
}
export function Settings({data,retry}){
 const [source,set]=useState(pretty(data.policy)),[reason,explain]=useState(''),task=useTask()
 const [proposal,choose]=useState('')
 function load(query){task.run(async()=>set(pretty((await get('/control/settings?'+query)).policy)))}
 let policy
 try{policy=JSON.parse(source)}catch{}
 const changed=Object.keys({...data.published,...policy}).filter(k=>pretty(policy?.[k])!==pretty(data.published[k]))
 function save(stage){
   task.run(async()=>{await submit('/control/settings',{stage,revision:data.revision,reason,policy});retry()})
 }
 return <Card><h2>Operating policy · {data.stage||'Environment baseline'} #{data.revision}</h2>
 <p>Amounts in integer paise. Commission in basis points. Directed routes define service areas. {data.soleAdmin?'You can approve your own draft; every step is recorded.':'Approval requires another settings administrator.'}</p>
 {policy&&typeof policy==='object'&&!Array.isArray(policy)&&(!policy.bookingTypes||Array.isArray(policy.bookingTypes))&&<PolicyFields policy={policy} update={set}/>}
 <label>Approved pricing review ID<input value={proposal} onChange={e=>choose(e.target.value)}/></label>
 <button type="button" disabled={!proposal} onClick={()=>load('proposal='+encodeURIComponent(proposal))}>Import into editor</button>
 <label>Policy JSON<textarea rows={18} spellCheck={false} value={source} onChange={e=>set(e.target.value)}/></label>
 <h3>Preview against published values</h3>
 {!policy?<Alert>Invalid JSON</Alert>:changed.length?changed.map(k=><details key={k}><summary>{k}</summary><pre>{pretty({before:data.published[k],after:policy[k]})}</pre></details>):<p>No changes</p>}
 <label>Decision reason<input value={reason} maxLength={180} onChange={e=>explain(e.target.value)}/></label>
 <div className="tools">{['draft',...(data.stage==='draft'?['approved']:data.stage==='approved'?['published']:[])].map((s,i)=><button type="button" key={s} disabled={task.busy||!reason.trim()||!policy||!!i&&source!==pretty(data.policy)} onClick={()=>save(s)}>{['Save validated draft','Approve','Publish'][['draft','approved','published'].indexOf(s)]}</button>)}</div>
 <Alert>{task.error}</Alert><h3>Version history</h3>
 {data.history.map(h=><p key={h.revision}>#{h.revision} {h.stage} · {when(h.createdAt)} · {h.reason} {h.stage==='published'&&<button type="button" onClick={()=>load('restore='+h.revision)}>Restore to editor</button>}</p>)}</Card>
}
export function Decision({name,row,refresh}){
 const task=useTask(),[key]=useState(()=>crypto.randomUUID()),[action,select]=useState('')
 const choices=({staff:['Modify permissions','Revoke all'],branches:['rename','archive'],members:row.roles?.join()==='driver'&&row.status==='suspended'?['active']:row.roles?.join()==='dispatcher'?[row.status==='active'?'revoked':'active']:[],
  drivers:['pending','suspended','rejected'],schedule:row.kind==='admin_block'&&row.state==='active'?['release']:[],fleet:['pending','rejected','correct','block'],approvals:row.status==='pending'?['approved','rejected']:[],
  reconcile:row.state==='completed'?['Settlement correction']:[]})[name]
 if(!choices?.length)return null
 return <details><summary>Change</summary><form onSubmit={e=>{
   e.preventDefault()
   const values=Object.fromEntries(new FormData(e.currentTarget))
   task.run(async()=>{
    if(action==='block'||action==='release')await submit('/control/exceptions/'+row._id,{action,reason:values.reason,...(action==='block'?{start:new Date(values.start).toISOString(),end:new Date(values.end).toISOString()}:{})})
    else if(name==='staff')await submit('/control/staff/'+row.user,{scopes:action==='Revoke all'?[]:values.scopes.split(',').map(x=>x.trim()),reason:values.reason})
    else if(name==='reconcile')await submit('/control/reconcile/'+row._id,{key,reason:values.reason,amountPaise:Number(values.amount)})
    else await submit('/control/'+name+'/'+row._id+'/decision',{...values,action})
    select('');refresh()
   })
 }}>
 <label>Decision<select required value={action} onChange={e=>select(e.target.value)}><option value="">Choose</option>{choices.map(x=><option key={x} value={x}>{label(x)}</option>)}</select></label>
 {action==='block'&&<><DateTimePicker title="Start" name="start" past/><DateTimePicker title="End" name="end" past/></>}
 {action==='correct'&&<label>Corrected registration<input required name="registration"/></label>}
 {action==='rename'&&<label>Branch code<input name="branchCode" required/></label>}
 {action==='Modify permissions'&&<label>Comma-separated scopes<input required name="scopes" defaultValue={row.scopes.join(',')}/></label>}
 {name==='reconcile'&&<label>Signed paise<input type="number" step="1" required name="amount"/></label>}
 <label>Reason<input required maxLength={180} name="reason"/></label><button type="submit" disabled={task.busy}>Save decision</button><Alert>{task.error}</Alert></form></details>
}
function ContactChange(){
 const {data}=useRead('/contact-change'),[pending,set]=useState(false),task=useTask(),{logout}=useAuth()
 if(!data?.channels.length)return <p>Email and phone verification are unavailable. Contact support for help.</p>
 return <details><summary>Change verified contact</summary><form onSubmit={e=>{
   e.preventDefault()
   const body=Object.fromEntries(new FormData(e.currentTarget))
   task.run(async()=>{
     const result=await submit('/contact-change',body)
     if(result.changed)await logout()
     else set(true)
   })
 }}>
 <label>Contact type<select name="channel" onChange={()=>set(false)}>{data.channels.map(c=><option key={c}>{c}</option>)}</select></label>
 <label>New email or phone (91 followed by ten digits)<input required name="value" autoComplete="off" onChange={()=>set(false)}/></label>
 <label>Current password<input required type="password" name="password" autoComplete="current-password"/></label>
 {pending&&<label>Verification code<input required name="code" autoComplete="one-time-code"/></label>}
 <button type="submit" disabled={task.busy}>{pending?'Confirm and sign out':'Send verification code'}</button><Alert>{task.error}</Alert></form></details>
}
// Free sign-ups start with an unverified number. Verifying it unlocks mobile
// sign-in, booking SMS and becoming a driver.
function VerifyPhone(){
 const {user,refreshAuth}=useAuth(),task=useTask(),[sent,set]=useState(''),[open,show]=useState(false),[round,again]=useState(0)
 if(user.phoneVerified!==false||!otpReady)return null
 return <details onToggle={e=>show(e.currentTarget.open)}><summary>Verify your mobile number</summary><form onSubmit={e=>{
   e.preventDefault()
   const f=Object.fromEntries(new FormData(e.currentTarget)),phone='91'+f.phone.replace(/^\+?91(?=\d{10}$)/,'')
   task.run(async()=>{
     if(!sent){await otp('sendOtp',phone);set(phone);return}
     const msg91AccessToken=otpToken(await otp('verifyOtp',f.code))
     try{await submit('/auth/verify-phone',{phone:sent,msg91AccessToken})}catch(error){set('');again(round+1);throw error}
     await refreshAuth()
   })
 }}>
 <label>Mobile number<input required name="phone" type="tel" readOnly={Boolean(sent)} defaultValue={user.contactPhone} pattern="([+]?91)?[6-9][0-9]{9}"/></label>{open&&<OtpCheck key={round} hidden={Boolean(sent)}/>}
 {sent&&<><SmsNote/><label>Verification code<input required name="code" autoComplete="one-time-code" inputMode="numeric"/></label></>}
 <button type="submit" disabled={task.busy}>{sent?'Verify number':'Send code'}</button><Alert>{task.error}</Alert></form></details>
}
export function Profile(){
 const {user,refreshAuth}=useAuth(),task=useTask(),{data,retry}=useRead('/privacy'),[saved,set]=useState('')
 return <><form className="profile-form" onSubmit={e=>{
   e.preventDefault()
   const values=Object.fromEntries(new FormData(e.currentTarget))
   set('');task.run(async()=>{await submit('/profile',values);await refreshAuth();set('Profile updated')})
 }}>
 {['firstName','lastName','city','address'].map(k=><label key={k}>{({firstName:'First name',lastName:'Last name',city:'City',address:'Address'})[k]}<input name={k} autoComplete={({firstName:'given-name',lastName:'family-name',city:'address-level2',address:'street-address'})[k]} required={k.endsWith('Name')} defaultValue={user[k]} maxLength={180}/></label>)}
 <button type="submit" className="primary" disabled={task.busy}>{task.busy?'Saving…':'Save profile'}</button><p role="status" aria-live="polite">{saved}</p></form>
 <VerifyPhone/>
 <ContactChange/>
 {!data&&<p role="status">Loading privacy choices…</p>}{data&&<form onSubmit={e=>{
  e.preventDefault()
  const consent=e.currentTarget.elements.consent.checked,action=e.nativeEvent.submitter.value
  task.run(async()=>{await submit('/privacy',{action,consent});retry()})
 }}>
 <label><input type="checkbox" name="consent" defaultChecked={data.consent}/> Allow optional communications</label>
 <button type="submit" value="preferences">Save preferences</button>
 <p>Deletion requests are reviewed. Booking and financial records are retained.</p>
 {data.status==='requested'?<button type="submit" value="withdraw">Withdraw deletion request</button>:<button type="submit" value="request">Request account deletion</button>}</form>}
 <Alert>{task.error}</Alert></>
}
// Free route while uploads are off: staff see the original papers in person and
// record it. Each paper becomes an audited, time-limited entry on the review.
export function PapersChecked({review,refresh,approve}){
 const [open,set]=useState(false),[seen,mark]=useState([]),task=useTask()
 const {data,error,retry}=useRead(open?'/evidence/review/'+review._id:null),{data:done,retry:again}=useRead(open?'/control/exemptions/'+review._id:null)
 const needed=data?.requiredDocTypes||[],have=(done?.rows||[]).filter(r=>!r.revokedAt&&new Date(r.expiresAt)>=new Date(review.documentsUntil)).map(r=>r.docType),left=needed.filter(t=>!have.includes(t))
 return <details className="go" onToggle={e=>set(e.currentTarget.open)}><summary>Check original papers</summary>
 {open&&!data&&!error&&<p role="status">Loading the list…</p>}
 {data&&!data.requiredDocTypes&&<p>The list of required papers is not set yet, so nothing can be approved.</p>}
 {have.length>0&&<p role="status">Recorded: {have.map(label).join(', ')}</p>}
 {data?.rows?.some(r=>r.decision==='approved')&&left.length>0&&<p>Some papers were uploaded and approved. If they cover the whole list, <button type="button" className="text" disabled={task.busy} onClick={()=>task.run(async()=>{await approve('Uploaded papers checked');refresh()})}>approve with the uploaded papers</button>.</p>}
 {data?.requiredDocTypes&&done&&(left.length?<form onSubmit={e=>{
   e.preventDefault()
   const reason=('Original seen in person: '+new FormData(e.currentTarget).get('note').trim()).slice(0,180)
   task.run(async()=>{
     try{for(const docType of left)await submit('/control/exemptions/'+review._id,{docType,reason,expiresAt:new Date(review.documentsUntil).toISOString()})}
     finally{again()}
     await approve(reason)
     refresh()
   })
 }}><p>Tick each paper only after you have seen the original. No copy is stored here, so keep your own.</p>
 {left.map(t=><label key={t}><input type="checkbox" required checked={seen.includes(t)} onChange={e=>mark(e.target.checked?[...seen,t]:seen.filter(x=>x!==t))}/>{label(t)}</label>)}
 <label><input type="checkbox" required/>None of them expires before {when(review.documentsUntil)}</label>
 <p><small>That date came from the partner. If a paper ends sooner, refuse this and ask for the right date.</small></p>
 <label>Note, such as where you saw them<input required name="note" maxLength={120}/></label>
 <button type="submit" className="primary" disabled={task.busy}>{task.busy?'Saving…':'I saw these papers, approve'}</button></form>:<div><p role="status">All needed papers are recorded.</p><button type="button" className="primary" disabled={task.busy} onClick={()=>task.run(async()=>{await approve('Papers checked');refresh()})}>Approve</button></div>)}
 <Alert>{error||task.error}</Alert>{error&&<button type="button" onClick={retry}>Retry</button>}</details>
}
export function Attachments({type,target,staff=false}){
 const [open,set]=useState(false),path='/evidence/'+type+'/'+target,{data,retry,error}=useRead(open?path:null),task=useTask()
 return <details onToggle={e=>set(e.currentTarget.open)}><summary>{type==='case'?'Photos and files':'Uploaded papers'}</summary>
 {open&&!data&&!error&&<p role="status">Loading…</p>}
 {data&&!data.rows?.length&&<p role="status">No papers uploaded yet.</p>}
 {data?.rows.map(r=><div key={r._id}>{r.docType?r.docType+' · ':''}{r.status==='clean'?<a href={'/api/v2'+path+'/'+r._id}>Download</a>:r.status==='quarantine'?'Refused by the virus check':label(r.status)} · {when(r.expiresAt)} / {r.decision}
 {staff&&r.status==='clean'&&r.decision==='pending'&&<form onSubmit={e=>{
   e.preventDefault()
   const values=Object.fromEntries(new FormData(e.currentTarget))
   task.run(async()=>{await patch(path+'/'+r._id,values);retry()})
 }}><label>Document decision<select name="decision"><option>approved</option><option>rejected</option></select></label>
 <label>Review reason<input required name="reason" maxLength={180}/></label><button type="submit" disabled={task.busy}>{task.busy?'Recording…':'Record review'}</button></form>}
 </div>)}
 {!staff&&data&&(data.enabled?<form onSubmit={e=>{
   e.preventDefault()
   const body=new FormData(e.currentTarget)
   const form=e.currentTarget
   task.run(async()=>{await sendFile(path,body);form.reset();retry()})
 }}><label>Document type (declared by uploader){data?.requiredDocTypes?.length
   ?<select required name="docType">{data.requiredDocTypes.map(t=><option key={t} value={t}>{t}</option>)}</select>
   :<input required name="docType" maxLength={64} pattern="[A-Za-z0-9][A-Za-z0-9 _.\-]*" title="Letters, numbers, spaces, dots, underscores or hyphens"/>}</label>
  <p><small>Declaring a type does not verify the document; staff review decides.</small></p>
  <label>Photo or PDF, up to 10 MB<input type="file" required name="file" accept="image/jpeg,image/png,application/pdf"/></label><button type="submit" disabled={task.busy}>{task.busy?'Checking for viruses, up to a minute…':'Attach'}</button></form>
 :<fieldset disabled><legend>Attach evidence</legend><p role="status">Secure uploads are disabled, so no file can be attached here and nothing you select would be uploaded. This stays off until an approved scanner, private storage and retention are configured.</p>
  <label>Photo or PDF, up to 10 MB<input type="file" name="file" accept="image/jpeg,image/png,application/pdf"/></label><button type="button" disabled>Attach (unavailable)</button></fieldset>)}
 <Alert>{error||task.error}</Alert>{error&&<button type="button" onClick={retry}>Retry attachments</button>}</details>
}
