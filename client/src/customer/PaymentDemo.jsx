import {useState} from 'react'
import {Alert,Button,Card,Loader,Modal,useRead,useTask} from './ui'
import {money,submit,submitKey} from './api'

/* Tranche 11: Razorpay demo/test checkout. Demo is a local simulation
 * clearly labelled "no real money"; test mode opens Razorpay Checkout
 * with rzp_test_ keys. Disabled mode shows no payment action and never
 * a fake success. */
function loadCheckout(){
  return new Promise((resolve,reject)=>{
    if(window.Razorpay)return resolve(window.Razorpay)
    const s=document.createElement('script')
    s.src='https://checkout.razorpay.com/v1/checkout.js'
    s.onload=()=>resolve(window.Razorpay);s.onerror=reject
    document.head.appendChild(s)
  })
}
export default function PaymentDemo({trip,retryTrip}){
  const cfg=useRead('/payments/config')
  const state=useRead('/payments/bookings/'+trip.id)
  const task=useTask(),[order,setOrder]=useState(null),[done,setDone]=useState('')
  if(cfg.error||state.error)return <Card><h2>Online payment</h2><Alert>{cfg.error||state.error}</Alert>
    <button type="button" onClick={()=>{cfg.retry();state.retry()}}>Retry</button></Card>
  if(!cfg.data||!state.data)return <Card><Loader label="Loading payment options"/></Card>
  const {mode,configured,label}=cfg.data,d=state.data
  const refresh=()=>{state.retry();retryTrip?.()}
  const start=kind=>task.run(async()=>{
    setDone('')
    const open=d.attempts.find(a=>a.status==='created'&&a.kind===kind&&a.mode===mode)
    const r=open?{attempt:open,keyId:cfg.data.keyId}:await submitKey('/payments/bookings/'+trip.id+'/order',{kind},crypto.randomUUID())
    if(r.alreadyPaid){setDone('Already paid ('+(r.attempt.demo?'demo':'test')+').');refresh();return}
    if(mode==='demo'){setOrder(r.attempt);return}
    const Razorpay=await loadCheckout()
    const rzp=new Razorpay({key:r.keyId,order_id:r.attempt.orderId,amount:r.attempt.amountPaise,
      currency:'INR',name:'TRIPZOVA (test)',description:'Test payment — no real money',
      handler:async resp=>{const check=await submit('/payments/verify',{orderId:resp.razorpay_order_id,
        paymentId:resp.razorpay_payment_id,signature:resp.razorpay_signature})
        setDone(check.pending?'Waiting for capture confirmation.':'Test payment verified. No real money moved.');refresh()},
      modal:{ondismiss:()=>setDone('Test checkout closed. Nothing was charged.')}})
    rzp.on('payment.failed',()=>setDone('Test payment failed. Nothing was charged.'))
    rzp.open()
  })
  const complete=outcome=>task.run(async()=>{
    const r=await submit('/payments/demo/complete',{orderId:order.orderId,outcome})
    setOrder(null)
    setDone(outcome==='success'?'Demo payment successful — no real money moved.'
      :outcome==='failure'?'Demo payment failed — nothing was charged.':'Demo payment cancelled.')
    if(r.attempt.status==='paid')refresh();else state.retry()
  })
  const refund=()=>task.run(async()=>{
    await submitKey('/payments/bookings/'+trip.id+'/refund',{},'refund:'+d.attempts.find(a=>a.refundApproved)?.id)
    setDone((mode==='demo'?'Demo':'Test')+' refund initiated — no real money moves in this mode.');refresh()
  })
  const advanceDue=['confirmed','assigned','arrived','in_progress'].includes(trip.state)&&!d.advancePaidPaise
  const balanceDue=['completed','dropped'].includes(trip.state)&&d.onlinePaidPaise+(trip.collectedPaise||0)<d.duePaise
  return <Card>
    <h2>Online payment{mode!=='disabled'?' · '+(mode==='demo'?'Demo':'Test'):''}</h2>
    <p role="status">{label}. Advance (20%): {money(d.advancePaise)} · Balance (80%): {money(d.balancePaise)}
      {d.onlinePaidPaise>0&&<> · Paid online ({mode}): {money(d.onlinePaidPaise)}</>}</p>
    {mode==='disabled'||!configured
      ?<p>Online payments are unavailable right now. {mode==='test'&&'Razorpay test keys are not configured on the server yet.'} Cash remains available where shown.</p>
      :<div className="inline">
        {advanceDue&&<Button type="button" disabled={task.busy} onClick={()=>start('advance')}>
          Pay advance {money(d.advancePaise)} ({mode})</Button>}
        {balanceDue&&<Button type="button" disabled={task.busy} onClick={()=>start('balance')}>
          Pay balance ({mode})</Button>}
        {d.attempts.some(a=>a.refundApproved)&&<button type="button" disabled={task.busy} onClick={refund}>
          Request {mode} refund</button>}
        {!advanceDue&&!balanceDue&&<p>{d.advancePaidPaise?'Advance paid ('+mode+'). Balance is due at completion.':'Advance payment opens after operator confirmation.'}</p>}
      </div>}
    {done&&<p role="status" aria-live="polite">{done}</p>}
    <Alert>{task.error}</Alert>
    {d.attempts.length>0&&<ul>{d.attempts.map(a=><li key={a.id}>{a.kind} · {money(a.amountPaise)} · {a.status}
      {' '}({a.demo?'demo':'test'}, {a.orderId}){a.refundId&&<> · refund {a.refundId}</>}</li>)}</ul>}
    {order&&<Modal title="Demo payment — no real money" close={()=>complete('cancel')}>
      <p>This is a simulated Razorpay checkout for demonstration. No card is asked for and no money moves.</p>
      <p>Order {order.orderId} · {order.kind} · {money(order.amountPaise)}</p>
      <div className="inline">
        <Button type="button" disabled={task.busy} onClick={()=>complete('success')}>Simulate success</Button>
        <button type="button" disabled={task.busy} onClick={()=>complete('failure')}>Simulate failure</button>
        <button type="button" disabled={task.busy} onClick={()=>complete('cancel')}>Cancel</button>
      </div><Alert>{task.error}</Alert>
    </Modal>}
  </Card>
}
