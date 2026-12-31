# TRIPZOVA Tranche 13 — Functional demo preview

Owner: "yes continue but demo preview is not working".

## What was broken (diagnosed)

1. **Deployment Protection login wall:** the preview URL returns
   `302` to Vercel SSO for anyone not signed into Vercel with access to
   team `tripzova`. That is why it appeared "not working" when opened
   signed-out / in another account. Protection was **not** disabled
   (owner decision, see below).
2. **No API on preview:** the app boot-gates on `GET /api/v2/capabilities`
   (`client/src/main.jsx`); with no staging API the SPA rewrite returned
   HTML, so the app showed "Booking service unavailable" and never
   rendered. Catalog/booking/payment could not work.

## Fix

- New self-contained Vercel serverless demo API:
  `client/api/v2/[...path].js` — synthetic demo data only, demo payments
  only, state in an HttpOnly cookie (resets acceptable). Implements
  capabilities, catalog (Surat places, Demo Sedan/SUV), offers, demo
  login/register/logout, quotes → holds → bookings (confirmed), trips,
  cancellation preview/cancel, payments config/order/demo-complete/refund
  (20% advance), notifications/saved/preferences empty demo states.
- **Production guard:** the function returns `503 DEMO_API_DISABLED`
  when `VERCEL_ENV=production`, so demo accounts/bookings can never be
  served by a production deployment.
- `client/vercel.json` SPA rewrite now excludes `/api/`
  (`/((?!api/).*)`); still no production API rewrite anywhere.
- Seeded demo booking `DEMO-0001` (confirmed) so demo advance payment
  can be tried immediately. Demo login:
  `demo-customer@example.invalid` / `TripzovaDemo@2026`
  (partner/driver/admin variants also work).

## Deployment (preview only)

- Deployment `dpl_9dKbgBZeYGY97wmrAUQu6dJnEsYM`, target null (preview),
  READY: https://tripzova-2026-4mp9enldl-tripzova.vercel.app
- Production `tripzova.in` / DNS untouched; no production DB/API writes;
  no live payments/keys. Snapshot excluded `vercel.production.json` and
  quarantined `public/legacy`; two travel images compressed in the
  deployment snapshot only (upload size limits), source untouched.
- Verified via authenticated Vercel fetch: home 200;
  `/api/v2/capabilities` 200 (`inventoryMode:"v2"`, `paymentMode:"demo"`);
  `/api/v2/catalog` 200 (places + Demo Sedan/SUV);
  `/api/v2/offers?...` 200 (Demo Sedan, ₹198). Full login→quote→hold→
  booking→demo-payment flow verified in tranche13 tests locally
  (authenticated fetch tool is GET-only).

## Tests

- New `server/test/tranche13.test.js` (2 tests): full demo flow +
  production refusal / bad login. Isolation test updated for the new
  SPA rewrite. Client preview build clean, no `api.tripzova.in` in dist.

## Remaining owner step (deployment protection)

To open the preview, sign into Vercel with the account that owns team
`tripzova` in the same browser, then open the preview URL. If the owner
wants a public/shareable preview link, they must explicitly approve
disabling Deployment Protection (Vercel project `tripzova-2026` →
Settings → Deployment Protection) — not done here.
