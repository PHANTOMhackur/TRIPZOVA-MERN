'use strict';
/* Tranche 11: customer payment endpoints for Razorpay demo/test.
 * Demo orders are local simulations labelled demo everywhere; test orders
 * go to Razorpay's test API with rzp_test_ keys from env. Live is refused
 * in payments.configFromEnv. Refunds here are demo/test initiation only. */
const router = require('express').Router();
const mongoose = require('mongoose');
const M = require('./models');
const Booking = require('../models/Booking');
const payments = require('./payments');
const { fail } = require('./core');
const { authenticate, allow } = require('./session');
const client = [authenticate, allow('customer', 'traveller')];
const check = (ok, code = 'INVALID_PAYMENT', status = 422) => { if (!ok) fail(status, code); };
const oid = v => { check(mongoose.isObjectIdOrHexString(v)); return v; };

const view = a => ({ id: a._id, booking: a.booking, kind: a.kind, mode: a.mode, demo: a.mode === 'demo',
  orderId: a.orderId, paymentId: a.paymentId || null, amountPaise: a.amountPaise, currency: a.currency,
  status: a.status, refundApproved:Boolean(a.approvalBy&&a.status==='paid'),refundId: a.refundId || null, refundAmountPaise: a.refundAmountPaise || 0 });

async function ownedBooking(req) {
  const b = await Booking.findOne({ _id: oid(req.params.id), customer: req.user._id, activeQuote: { $exists: true } });
  check(b, 'NOT_FOUND', 404); return b;
}
const {transaction}=require('./transactions')
const eligible=(b,kind)=>kind==='advance'?['confirmed','assigned','arrived','in_progress'].includes(b.state):['completed','dropped'].includes(b.state)
const outstanding=b=>Math.max(0,b.duePaise-(b.collectedPaise||0)-(b.onlinePaidPaise||0))
// captured=true: the provider has confirmed it holds the money. It must be
// recorded even if the booking was cancelled or repriced meanwhile; any excess
// becomes a refund obligation instead of an unrecorded payment.
async function transition(req,attempt,status,paymentId,captured=false){
  return transaction(async session=>{
    const a=await M.PaymentAttempt.findById(attempt._id).session(session)
    check(a,'NOT_FOUND',404)
    if(a.status===status&&(!paymentId||a.paymentId===paymentId))return a
    check(a.status==='created','PAYMENT_NOT_PAYABLE',409)
    if(status==='paid'){
      const b=await Booking.findOne({_id:a.booking,customer:a.customer}).session(session)
      check(b&&(captured||eligible(b,a.kind)&&outstanding(b)>=a.amountPaise),'PAYMENT_NOT_PAYABLE',409)
      check(captured||a.amountPaise===(a.kind==='advance'?payments.split(b.duePaise).advancePaise:outstanding(b)),'AMOUNT_CHANGED',409)
      a.paymentId=paymentId
      const excess=()=>Math.max(0,(b.collectedPaise||0)+(b.onlinePaidPaise||0)-b.duePaise),before=excess()
      b.onlinePaidPaise=(b.onlinePaidPaise||0)+a.amountPaise
      if(a.kind==='advance')b.advancePaidPaise=(b.advancePaidPaise||0)+a.amountPaise
      b.paymentStatus=outstanding(b)?'partially_paid':'paid'
      const owed=excess()-before
      if(owed>0){
        b.version=(b.version||0)+1
        await M.Posting.create([{booking:b._id,partner:b.partner,sequence:b.version,kind:'refund_due',amountPaise:owed,reason:'late_capture'}],{session})
        await M.AuditLog.create([{actor:a.customer,action:'payment.late_capture_refund_due',target:String(a._id),requestId:req.id}],{session})
      }
      await b.save({session})
    }else a.activeSlot=undefined
    a.status=status
    await a.save({session})
    await M.AuditLog.create([{actor:a.customer,action:'payment.'+a.mode+'.'+status,target:String(a._id),requestId:req.id}],{session})
    return a
  })
}
router.get('/payments/config', ...client, (req, res) => {
  const cfg = payments.configFromEnv();
  res.json({ mode: cfg.mode, configured: cfg.configured, demo: cfg.mode === 'demo',
    label: cfg.mode === 'demo' ? 'Demo payment — no real money'
      : cfg.mode === 'test' ? 'Razorpay test mode — no real money' : 'Online payments unavailable',
    keyId: cfg.mode === 'test' ? cfg.keyId : null,
    advanceBps: payments.policy.advanceBps, balanceBps: payments.policy.balanceBps });
});
router.get('/payments/bookings/:id', ...client, async (req, res) => {
  const b = await ownedBooking(req);
  const attempts = await M.PaymentAttempt.find({ booking: b._id, customer: req.user._id })
    .sort({ _id: -1 }).limit(50).lean();
  const { advancePaise, balancePaise } = payments.split(b.duePaise || 0);
  res.json({ mode: payments.mode, duePaise: b.duePaise, advancePaise, balancePaise,
    onlinePaidPaise: b.onlinePaidPaise || 0, advancePaidPaise: b.advancePaidPaise || 0,
    paymentStatus: b.paymentStatus || 'unpaid', attempts: attempts.map(view) });
});
router.post('/payments/bookings/:id/order', ...client, async (req, res) => {
  const cfg = payments.configFromEnv(); payments.requireMode(cfg);
  const kind = req.body?.kind;
  check(['advance', 'balance'].includes(kind));
  const key = req.get('idempotency-key');
  check(typeof key === 'string' && key.length >= 8 && key.length <= 128, 'IDEMPOTENCY_KEY_REQUIRED');
  const b = await ownedBooking(req);
  const replay = await M.PaymentAttempt.findOne({ customer: req.user._id, idempotencyKey: key });
  if (replay) {
    check(replay.mode===cfg.mode&&replay.status!=='ordering','ORDER_PENDING',409);
    check(String(replay.booking) === String(b._id) && replay.kind === kind, 'KEY_REUSED', 409);
    return res.json({ attempt: view(replay), keyId: cfg.mode === 'test' ? cfg.keyId : null, replay: true });
  }
  if (kind === 'advance')
    check(['confirmed', 'assigned', 'arrived', 'in_progress'].includes(b.state), 'ADVANCE_NOT_AVAILABLE', 409);
  else check(['completed', 'dropped'].includes(b.state), 'BALANCE_NOT_AVAILABLE', 409);
  // Cash reported by the driver but not yet acknowledged: settle that first.
  check(kind==='advance'||!b.reportedCash||b.collectedPaise,'CASH_PENDING',409);
  const paid = await M.PaymentAttempt.findOne({ booking: b._id, kind, status: 'paid' });
  if (paid) return res.json({ attempt: view(paid), alreadyPaid: true });
  const amountPaise=kind==='advance'?payments.split(b.duePaise).advancePaise:outstanding(b)
  check(amountPaise>0&&amountPaise<=outstanding(b),'NOTHING_DUE',409)
  const activeSlot=b._id+':'+kind
  const pendingId=new mongoose.Types.ObjectId()
  let attempt
  try{
    attempt=await M.PaymentAttempt.create({_id:pendingId,booking:b._id,customer:req.user._id,kind,mode:cfg.mode,
      activeSlot,orderId:'pending_'+pendingId,amountPaise,status:'ordering',idempotencyKey:key})
  }catch(e){
    if(e.code!==11000)throw e
    const prior=await M.PaymentAttempt.findOne({activeSlot,customer:req.user._id,mode:cfg.mode})
    check(prior&&prior.idempotencyKey===key&&prior.status!=='ordering','ORDER_PENDING',409)
    return res.json({attempt:view(prior),replay:true,keyId:cfg.keyId})
  }
  // Never retry an ambiguous external write. The durable ordering row
  // identifies its receipt for reconciliation after a transport failure.
  const order=await payments.createOrder(cfg,{amountPaise,receipt:'tz_'+pendingId})
  check(typeof order.id==='string'&&order.id&&order.amount===amountPaise&&order.currency==='INR','PAYMENT_PROVIDER_ERROR',502)
  attempt=await transaction(async session=>{
    const a=await M.PaymentAttempt.findOneAndUpdate({_id:pendingId,status:'ordering'},{$set:{orderId:order.id,status:'created'}},{new:true,session})
    check(a,'ORDER_PENDING',409)
    await M.AuditLog.create([{actor:a.customer,action:'payment.'+cfg.mode+'.order_created',target:String(a._id),requestId:req.id}],{session})
    return a
  })
  res.status(201).json({ attempt: view(attempt), keyId: cfg.mode === 'test' ? cfg.keyId : null });
});
// Demo completion: success | failure | cancel, local simulation only.
router.post('/payments/demo/complete', ...client, async (req, res) => {
  const cfg = payments.configFromEnv();
  check(cfg.mode === 'demo', 'DEMO_NOT_ENABLED', 503);
  const { orderId, outcome } = req.body || {};
  check(typeof orderId === 'string' && orderId.startsWith('demo_order_'));
  check(['success', 'failure', 'cancel'].includes(outcome));
  const attempt = await M.PaymentAttempt.findOne({ orderId, customer: req.user._id, mode: 'demo' });
  check(attempt, 'NOT_FOUND', 404);
  if (attempt.status === 'paid') return res.json({ attempt: view(attempt), replay: true });
  const updated=await transition(req,attempt,outcome==='success'?'paid':outcome==='failure'?'failed':'cancelled',outcome==='success'?'demo_pay_'+orderId.slice(11):undefined)
  res.json({attempt:view(updated)});
});
// Test-mode checkout verification (Razorpay signature).
router.post('/payments/verify', ...client, async (req, res) => {
  const cfg = payments.configFromEnv(); payments.requireMode(cfg);
  check(cfg.mode === 'test', 'TEST_MODE_REQUIRED', 503);
  const { orderId, paymentId, signature } = req.body || {};
  check([orderId, paymentId, signature].every(v => typeof v === 'string' && v.length <= 254));
  const attempt = await M.PaymentAttempt.findOne({ orderId, customer: req.user._id, mode: 'test' });
  check(attempt, 'NOT_FOUND', 404);
  check(payments.verifyCheckoutSignature({ orderId, paymentId, signature }, cfg.keySecret),
    'PAYMENT_SIGNATURE_INVALID', 400);
  // A checkout signature alone is not proof of capture.
  res.status(attempt.status==='paid'?200:202).json({attempt:view(attempt),pending:attempt.status!=='paid'});
});
// Finance must explicitly approve a cancellation refund, even in simulation.
router.post('/payments/attempts/:id/approve-refund',authenticate,async(req,res)=>{
  await require('./staff').access(req,'finance',true)
  const cfg=payments.configFromEnv();payments.requireMode(cfg)
  const {reason,amountPaise}=req.body
  check(typeof reason==='string'&&reason.trim()&&reason.length<=300&&Number.isSafeInteger(amountPaise)&&amountPaise>0)
  await transaction(async session=>{
    const a=await M.PaymentAttempt.findOne({_id:oid(req.params.id),mode:cfg.mode,status:'paid',approvalBy:{$exists:false}}).session(session)
    check(a&&String(a.customer)!==String(req.user._id)&&amountPaise===a.amountPaise,'REFUND_INELIGIBLE',409)
    const b=await Booking.findById(a.booking).session(session)
    check(b?.state==='cancelled'&&b.onlinePaidPaise-b.duePaise>=amountPaise,'REFUND_INELIGIBLE',409)
    Object.assign(a,{approvalBy:req.user._id,approvalReason:reason,approvedPaise:amountPaise})
    await a.save({session})
    await M.AuditLog.create([{actor:req.user._id,action:'payment.refund_approved',target:String(a._id),requestId:req.id}],{session})
  })
  res.json({approved:true})
})
router.post('/payments/bookings/:id/refund',...client,async(req,res)=>{
  const cfg=payments.configFromEnv();payments.requireMode(cfg)
  const key=req.get('idempotency-key')
  check(typeof key==='string'&&/^[a-zA-Z0-9_:-]{8,128}$/.test(key),'IDEMPOTENCY_KEY_REQUIRED')
  const filter={booking:oid(req.params.id),customer:req.user._id,mode:cfg.mode}
  const attempt=await transaction(async session=>{
    const prior=await M.PaymentAttempt.findOne({...filter,refundKey:key}).session(session)
    if(prior){check(prior.status==='refunded'&&(!('amountPaise' in req.body)||req.body.amountPaise===prior.approvedPaise),'REFUND_PENDING',409);return prior}
    const a=await M.PaymentAttempt.findOne({...filter,status:'paid',approvalBy:{$exists:true}}).session(session)
    check(a&&a.approvedPaise===a.amountPaise&&(req.body.amountPaise??a.amountPaise)===a.amountPaise,'REFUND_APPROVAL_REQUIRED',409)
    const b=await Booking.findOne({_id:a.booking,customer:a.customer,state:'cancelled'}).session(session)
    check(b&&b.onlinePaidPaise-b.duePaise>=a.amountPaise,'REFUND_INELIGIBLE',409)
    // Serialize refund reservations on this booking, including different attempts.
    await M.StaffLock.updateOne({key:'refund:'+b._id},{$inc:{version:1}},{upsert:true,session})
    check(!await M.PaymentAttempt.exists({...filter,status:'refunding'}).session(session),'REFUND_PENDING',409)
    a.status='refunding';a.refundKey=key
    await a.save({session})
    return a
  })
  if(attempt.status==='refunded')return res.json({attempt:view(attempt),replay:true})
  const r=await payments.refund(cfg,{paymentId:attempt.paymentId,amountPaise:attempt.amountPaise})
  check(r.id&&r.amount===attempt.amountPaise,'PAYMENT_PROVIDER_ERROR',502)
  if(cfg.mode==='test'){
    check(r.currency==='INR'&&r.paymentId===attempt.paymentId,'REFUND_MISMATCH',502)
    await M.PaymentAttempt.updateOne({_id:attempt._id,status:'refunding'},{$set:{refundId:r.id}})
    if(r.status!=='processed')return res.status(202).json({pending:true})
  }
  res.json({attempt:view(await finishRefund(req,attempt,r))})
})
async function finishRefund(req,attempt,r){
  return transaction(async session=>{
    const a=await M.PaymentAttempt.findOne({_id:attempt._id,status:'refunding'}).session(session)
    check(a,'REFUND_PENDING',409)
    const b=await Booking.findById(a.booking).session(session)
    check(b.state==='cancelled'&&b.onlinePaidPaise-b.duePaise>=a.amountPaise,'REFUND_INELIGIBLE',409)
    b.onlinePaidPaise-=a.amountPaise
    if(a.kind==='advance')b.advancePaidPaise-=a.amountPaise
    b.paymentStatus=b.onlinePaidPaise?'partially_paid':'refunded'
    Object.assign(a,{status:'refunded',refundId:r.id,refundAmountPaise:a.amountPaise})
    await b.save({session});await a.save({session})
    await M.AuditLog.create([{actor:a.customer,action:'payment.'+a.mode+'.refunded',target:String(a._id),requestId:req.id}],{session})
    return a
  })
}
// Read-only provider requests; never re-issue an order or refund on retry.
router.post('/payments/attempts/:id/reconcile',authenticate,async(req,res)=>{
  await require('./staff').access(req,'finance',true)
  const cfg=payments.configFromEnv()
  check(cfg.mode==='test'&&cfg.configured,'TEST_MODE_REQUIRED',503)
  const a=await M.PaymentAttempt.findOne({_id:oid(req.params.id),mode:'test'})
  check(a,'NOT_FOUND',404)
  if(a.status==='ordering'){
    const receipt='tz_'+a._id
    const result=await payments.readTest(cfg,'orders?receipt='+encodeURIComponent(receipt))
    const rows=result.items?.filter(o=>o.receipt===receipt&&o.amount===a.amountPaise&&o.currency==='INR'&&typeof o.id==='string')
    check(rows?.length===1,'RECONCILIATION_REQUIRED',409)
    await M.PaymentAttempt.updateOne({_id:a._id,status:'ordering'},{$set:{status:'created',orderId:rows[0].id}})
    return res.json({recovered:true})
  }
  if(a.status==='refunding'){
    const refunds=await payments.readTest(cfg,'payments/'+encodeURIComponent(a.paymentId)+'/refunds')
    const matches=refunds.items?.filter(r=>r.payment_id===a.paymentId&&r.status==='processed'&&r.currency==='INR'&&r.amount===a.amountPaise&&r.id&&(!a.refundId||a.refundId===r.id))
    check(matches?.length===1,'RECONCILIATION_REQUIRED',409)
    return res.json({attempt:view(await finishRefund(req,a,matches[0]))})
  }
  if(a.status==='created'){
    const result=await payments.readTest(cfg,'orders/'+encodeURIComponent(a.orderId)+'/payments')
    const matches=result.items?.filter(p=>p.order_id===a.orderId&&p.amount===a.amountPaise&&p.currency==='INR'&&p.captured===true&&p.status==='captured'&&/^pay_[a-zA-Z0-9]+$/.test(p.id))
    check(matches?.length===1,'RECONCILIATION_REQUIRED',409)
    return res.json({attempt:view(await transition(req,a,'paid',matches[0].id,true))})
  }
  res.json({attempt:view(a)})
})
// Razorpay webhook (test mode). Signature over the raw body; secret from env.
router.post('/payments/webhook', async (req, res) => {
  const cfg = payments.configFromEnv();
  check(cfg.mode === 'test' && cfg.configured && cfg.webhookSecret, 'WEBHOOK_NOT_CONFIGURED', 503);
  const raw=req.rawBody;check(Buffer.isBuffer(raw),'INVALID_BODY',400);
  check(payments.verifyWebhookSignature(raw, req.get('x-razorpay-signature'), cfg.webhookSecret),
    'WEBHOOK_SIGNATURE_INVALID', 400);
  const entity = req.body?.payload?.payment?.entity;
  if(req.body?.event==='payment.captured'){
    check(typeof entity?.order_id==='string'&&typeof entity.id==='string'&&/^pay_[a-zA-Z0-9]+$/.test(entity.id))
    const attempt=await M.PaymentAttempt.findOne({orderId:entity.order_id,mode:'test'})
    check(attempt,'NOT_FOUND',404)
    check(entity.amount===attempt.amountPaise&&entity.currency==='INR'&&entity.status==='captured'&&entity.captured===true,'CAPTURE_MISMATCH',422)
    if(!(['refunding','refunded'].includes(attempt.status)&&attempt.paymentId===entity.id))await transition(req,attempt,'paid',entity.id,true)
  }
  res.json({ received: true });
});
module.exports = router;
