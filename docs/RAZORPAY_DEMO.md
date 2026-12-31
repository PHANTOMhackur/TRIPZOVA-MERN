# Razorpay demo / test payments (Tranche 11)

TRIPZOVA online payments run in **demo or test mode only**. Live mode is
hard-refused in code (`server/v2/payments.js`): a live flag or any
`rzp_live_` credential throws `LIVE_PAYMENTS_REFUSED` at startup/config
time. Adding live keys alone can never take real money.

## Modes

Set in the server environment (never commit real values):

| Variable | Values | Meaning |
|---|---|---|
| `TRIPZOVA_PAYMENT_MODE` | `demo` (default outside production), `test`, `disabled` (default in production) | Payment mode |
| `RAZORPAY_KEY_ID` | `rzp_test_...` | Test key id (test mode only) |
| `RAZORPAY_KEY_SECRET` | test secret | Server-only, never sent to the browser |
| `RAZORPAY_WEBHOOK_SECRET` | webhook secret | Test webhook verification |

- **Demo**: fully local simulation. Orders get `demo_order_...` ids, the
  customer trip page shows a "Demo payment — no real money" modal with
  Simulate success / failure / cancel. No network, no card details.
- **Test**: real Razorpay Checkout UI and API, but with test keys, so no
  real money moves. Use Razorpay's published test cards/UPI in checkout.
  If test keys are missing the API fails closed with
  `PAYMENT_TEST_KEYS_MISSING` and the UI says so honestly.
- **Disabled**: endpoints return `ONLINE_PAYMENTS_DISABLED`; UI shows no
  payment action and never a fake success.

## Flow (owner policy split)

1. After operator confirmation (`confirmed` onwards) the customer can pay
   the **20% advance** from My trips → trip details.
2. After completion the **80% balance** (minus anything already paid) can
   be paid the same way.
3. Order creation is idempotent (`Idempotency-Key` header): replaying the
   same key returns the same order; reusing it for another booking/kind
   is a 409. An already-paid advance/balance is never charged twice.
4. Test-mode success is verified server-side with the Razorpay checkout
   signature `HMAC_SHA256(order_id|payment_id, key_secret)`; the webhook
   (`POST /api/v2/payments/webhook`, event `payment.captured`) is verified
   with `HMAC_SHA256(raw_body, webhook_secret)`.
5. Refund initiation works in demo/test from the trip page and is recorded
   on the payment attempt with an audit-log entry. Booking
   `onlinePaidPaise` / `advancePaidPaise` / `paymentStatus` update on
   pay/refund.

## Getting Razorpay test keys

1. Sign up / log in at razorpay.com and open the Dashboard.
2. Stay in **Test Mode** (toggle at the top of the dashboard).
3. Settings → API Keys → Generate Test Key. Copy the Key Id
   (`rzp_test_...`) and Key Secret into the server environment variables
   above. Never paste the secret into code, git, screenshots or chat.
4. Optional webhook: Settings → Webhooks → add
   `https://<your-staging-host>/api/v2/payments/webhook`, event
   `payment.captured`, and put its secret in `RAZORPAY_WEBHOOK_SECRET`.
5. Set `TRIPZOVA_PAYMENT_MODE=test` and restart the server.

## Switching to live later (separate approval required)

Not a config change. Checklist before any live code change:

- [ ] Owner explicitly approves live payments in writing
- [ ] Razorpay live account activated: KYC, business details, settlement
      bank account, marketplace/route model agreed if partners are paid out
- [ ] CA/GST invoicing sign-off; refund policy and timelines published
- [ ] Code change removing the live refusal, reviewed and tested in staging
- [ ] Live keys only in production secret store; webhook secret rotated
- [ ] Small-value live smoke test + refund test, then gradual rollout
- [ ] Licensing position confirmed for commercial launch (see
      `docs/COLLEGE_PROJECT_LICENSING.md`)
