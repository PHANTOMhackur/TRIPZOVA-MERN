# TRIPZOVA Tranche 11 — Razorpay demo/test payments

Owner instruction: "for now make razorpay demo afterward we make it real
link and this is college project so what license".

## What was built

- **Modes** (`TRIPZOVA_PAYMENT_MODE`): `demo` (default outside
  production), `test`, `disabled` (default in production). **Live is
  hard-refused in code**: live flag or any `rzp_live_` credential throws
  `LIVE_PAYMENTS_REFUSED`. No live order/capture/refund/payout path exists.
- **Demo**: fully local simulated checkout, `demo_order_`/`demo_pay_`/
  `demo_rfnd_` ids, no network, UI modal labelled "Demo payment — no
  real money" with Simulate success/failure/cancel.
- **Test**: Razorpay test API order creation + Checkout.js + server-side
  checkout signature verification + webhook signature verification
  (raw body). Keys only from env (`RAZORPAY_KEY_ID` must be `rzp_test_`,
  `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`); missing keys fail
  closed with `PAYMENT_TEST_KEYS_MISSING`.
- **Policy split**: 20% advance after operator confirmation, 80% balance
  after completion. Idempotent order creation, already-paid protection,
  demo/test refund initiation, audit log entries, booking
  `onlinePaidPaise`/`advancePaidPaise`/`paymentStatus` transitions.
- **UI**: payment card on customer trip details (advance/balance/refund,
  attempt history, honest disabled/test-key-missing states, no fake
  success). CSP updated for checkout.razorpay.com in index.html and both
  vercel configs.
- **Docs**: `docs/RAZORPAY_DEMO.md` (setup, test keys, live checklist),
  `docs/COLLEGE_PROJECT_LICENSING.md` (college/demo needs no aggregator
  licence; commercial Gujarat launch would — not legal advice).

## Verification

- Server tests: 129 → **133** (4 new tranche11 tests: live refusal,
  signatures, demo adapter, DB demo flow incl. idempotency/failure/
  balance/refund/audit). Older capability/CSP/fail-closed assertions
  updated for demo mode.
- Client build clean with `TRIPZOVA_DEPLOY_TARGET=local`.
- `node --check` clean on changed server JS.
- New indexes before any deployment: `paymentAttempts`
  `{customer,idempotencyKey}` unique, `{orderId}` unique,
  `{booking,kind,status}`.

## Write-back

Non-JS files written directly to PC (conflict-checked). Changed `.js`
files packaged in `TRIPZOVA-LOCAL-TRANCHE11-JS.zip` for owner extraction
into the PC project root, overwriting. PC tree is mixed until extracted —
do not run/deploy from PC before then. No deploy, push, production,
live payments/refunds/payouts, or secrets touched.
