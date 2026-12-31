'use strict';
/* Tranche 11: Razorpay DEMO / TEST adapter. LIVE mode is hard-refused in
 * code: a live flag or any rzp_live_ credential throws at config time and
 * no code path can create a live order, capture, refund or payout. Going
 * live later requires a separate owner-approved change (see
 * docs/RAZORPAY_DEMO.md), not just new keys.
 * Modes (TRIPZOVA_PAYMENT_MODE): disabled | demo | test.
 * Default: demo outside production, disabled in production.
 * Owner policy split: 20% advance after operator confirmation, 80% balance.
 */
const { createHmac, randomBytes, timingSafeEqual } = require('node:crypto');
const { fail } = require('./core');
const ADVANCE_BPS = 2000;
function configFromEnv(env = process.env) {
  const keyId = env.RAZORPAY_KEY_ID || '';
  const keySecret = env.RAZORPAY_KEY_SECRET || '';
  if (env.TRIPZOVA_PAYMENTS_LIVE === 'true' || env.TRIPZOVA_PAYMENT_MODE === 'live' ||
      keyId.startsWith('rzp_live_') || keySecret.startsWith('rzp_live_'))
    throw Error('LIVE_PAYMENTS_REFUSED: live Razorpay is not approved; use demo or test mode');
  const mode = env.NODE_ENV==='production'||env.TRIPZOVA_DEPLOYMENT==='production'||env.VERCEL_ENV==='production'?'disabled':env.TRIPZOVA_PAYMENT_MODE || (env.NODE_ENV === 'production' ? 'disabled' : 'demo');
  if (!['disabled', 'demo', 'test'].includes(mode)) throw Error('Invalid TRIPZOVA_PAYMENT_MODE: ' + mode);
  const testConfigured = keyId.startsWith('rzp_test_') && keySecret.length >= 8;
  return Object.freeze({ mode, keyId: testConfigured ? keyId : null,
    keySecret: testConfigured ? keySecret : null,
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET || null,
    configured: mode === 'demo' || (mode === 'test' && testConfigured) });
}
const split = totalPaise => {
  const advancePaise = Math.round(totalPaise * ADVANCE_BPS / 10000);
  return { advanceBps: ADVANCE_BPS, advancePaise, balancePaise: totalPaise - advancePaise };
};
const demoId = prefix => prefix + randomBytes(9).toString('hex');
const hmacHex = (secret, data) => createHmac('sha256', secret).update(data).digest('hex');
function safeEqual(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}
const verifyCheckoutSignature = ({ orderId, paymentId, signature }, secret) =>
  Boolean(secret) && safeEqual(hmacHex(secret, orderId + '|' + paymentId), signature);
const verifyWebhookSignature = (rawBody, signature, secret) =>
  Boolean(secret) && safeEqual(hmacHex(secret, rawBody), signature);
async function razorpay(cfg, path, body, fetchImpl = fetch) {
  const r = await fetchImpl('https://api.razorpay.com/v1/' + path, { method: body===undefined?'GET':'POST', signal:AbortSignal.timeout(8000),
    headers: { 'content-type': 'application/json',
      authorization: 'Basic ' + Buffer.from(cfg.keyId + ':' + cfg.keySecret).toString('base64') },
    body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) fail(502, 'PAYMENT_PROVIDER_ERROR');
  return data;
}
function requireMode(cfg) {
  if (cfg.mode === 'disabled') fail(503, 'ONLINE_PAYMENTS_DISABLED');
  if (cfg.mode === 'test' && !cfg.configured) fail(503, 'PAYMENT_TEST_KEYS_MISSING');
}
async function createOrder(cfg, { amountPaise, receipt }, fetchImpl) {
  requireMode(cfg);
  if (cfg.mode === 'demo') return { id: demoId('demo_order_'), amount: amountPaise, currency: 'INR', receipt, demo: true };
  const order = await razorpay(cfg, 'orders', { amount: amountPaise, currency: 'INR', receipt, payment_capture: 1 }, fetchImpl);
  return { id: order.id, amount: order.amount, currency: order.currency, receipt, demo: false };
}
async function refund(cfg, { paymentId, amountPaise }, fetchImpl) {
  requireMode(cfg);
  if (cfg.mode === 'demo') return { id: demoId('demo_rfnd_'), amount: amountPaise, demo: true };
  const r = await razorpay(cfg, 'payments/' + encodeURIComponent(paymentId) + '/refund', { amount: amountPaise }, fetchImpl);
  return { id: r.id, amount: r.amount, status:r.status, currency:r.currency, paymentId:r.payment_id, demo: false };
}
async function readTest(cfg,path){
  requireMode(cfg)
  if(cfg.mode!=='test'||!cfg.keyId.startsWith('rzp_test_'))fail(503,'TEST_MODE_REQUIRED')
  return razorpay(cfg,path,undefined)
}
const current = () => configFromEnv();
module.exports = { readTest, configFromEnv, split, createOrder, refund, requireMode,
  verifyCheckoutSignature, verifyWebhookSignature, hmacHex,
  get enabled() { try { return current().configured; } catch { return false; } },
  get mode() { try { return current().mode; } catch { return 'refused'; } },
  policy: Object.freeze({ mode: 'demo_or_test_only', advanceBps: ADVANCE_BPS, balanceBps: 8000,
    advanceAfter: 'operator_confirmation', refundInitiateWorkingDays: 2, bankCreditWorkingDays: [5, 10] }) };
