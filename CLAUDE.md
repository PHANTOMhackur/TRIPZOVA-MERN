# TRIPZOVA — working notes for Claude

Chauffeur-driven vehicle marketplace for India (not self-drive). Roles: customer, partner, driver, admin.

## Layout
- `client/` React 19 + Vite. Entry `src/main.jsx` (fails closed unless the API reports V2). Customer site `src/customer/`, `Admin.jsx`, `Operations.jsx` (partner + driver), `dashboard/`, `Help.jsx` (chatbot).
- `client/api/` synthetic demo API for Vercel previews only; refuses production. State lives in one cookie, max 4096 bytes.
- `server/v2/` Express 5 + Mongoose engine: `engine.js` booking, `pricing.js`, `serviceRoutes.js` Google places/routes, `paymentRoutes.js`, `policies.js`, `staff.js` MFA.
- `client/src/pages`, `client/public/legacy`: old pages, not imported. Do not extend.

## Design
- Menus and date boxes: `styles/controls.css` (loads last; real `<select>`, one 52px height) and `customer/DateTimePicker.jsx`. Use these, not native date inputs. Buttons never move on hover or press.
- Tokens: `styles/brand.css`. Composition, depth and motion: `styles/experience.css`. Light teal/navy, Inter. Keep surfaces light: no dark panels, header or footer. Three button kinds only: `.primary`, plain `button`, `.text`. Ripple and card glow: `src/motion.js`. Entrance motion must not move sideways (it widens phone pages).
- Hero vehicle: `scene/vehicle.js`, three.js, loaded only when the scene may run. It draws `public/travel/hero-car.glb` (textured, meshopt), a reduced CC BY 4.0 Innova Zenix model: keep the credit on the About page and in `public/travel/CREDITS.md`. The CSP blocks WebAssembly and blob: fetches, hence the plain JS decoder and `TextureLoader`. Static `public/travel/hero-vehicle.webp` is shown for reduced motion, save-data, weak devices and no WebGL. Never present it as a partner's car.

- Admin lists: `client/src/AdminRecords.jsx` (cards with one next step; log-like records stay tables). `server/v2/names.js` adds readable names and approval steps to staff answers. Use plain words, never raw field names or IDs, and keep rare pages under Advanced.

## Rules
- Integer paise. Fares, availability, roles and payment status come from the server only.
- Money received = acknowledged cash + captured online. `net_pending` deliberately subtracts cash only: online money is held by the platform.
- Payments are demo/test; live keys are refused; production forces `disabled`.
- Commission default 5%, cap 7.5%. Do not activate policies, rates or service areas without the owner.
- Never invent ratings, counts, availability or live tracking.
- Customers may sign up free by email code or Google; the unverified number lives in `contactPhone`, never `phone`. Partners and drivers need a verified mobile.
- Booking email/SMS/phone alerts: `server/services/messages.js` and `server/v2/push.js` (alerts carry no content), queued by the outbox worker as `Delivery` rows; sent only when live and allowed. Keep the PIN out, and SMS variables to 30 plain characters. Owner setup: `docs/GO_LIVE_SERVICES.md`.
- Partner documents: `server/services/documents.js` (Amazon S3 + GuardDuty; no clean verdict means nothing is stored). Car photos: `server/services/vehiclePhotos.js` (Cloudinary, staff approve). Pictures are always re-encoded by `services/images.js`. All off until the owner sets the keys and allow switches.
- SMS codes: `client/src/customer/otp.jsx`. MSG91 needs its hCaptcha box loaded and ticked first, so keep `hcaptcha.com` in the CSP (both vercel files and `index.html`). Its tracker `pass.hostnsoft.com` stays blocked on purpose.
- Single admin: `TRIPZOVA_SINGLE_ADMIN=yes` lets one admin approve their own price rules and launch invites (owner choice, 2027-01-02). Commission agreements still need a second reviewer. While uploads are off, papers are checked in person: admin Approvals, "Check original papers". Partners bring old-site cars over from Fleet.
- Live pages: `client/src/live.js` asks `GET /api/v2/pulse` (`server/v2/pulse.js`, counts and times only, not audited) every 5 s; pass area names as the third argument of `useRead` to reload a list when it changes. Signed-in Contact forms become `HelpCase` reports; guests become `ContactMessage`, shown in admin Messages.
- Requests are counted per visitor by the first `x-forwarded-for` address, because all visitors arrive through one proxy (`server/app.js`).
- Never commit `.env`. Never point local tools at production MongoDB; the one exception is the read-only `server/scripts/backup-database.js`, run by the owner.

## Commands
- Server tests: `cd server && npm test` (disposable MongoDB)
- Browser tests (Edge): `node --test test/customer.browser.cjs test/ops.browser.cjs`
- Build: `TRIPZOVA_DEPLOY_TARGET=local npm --prefix client run build`

## Going live
Backend first, then frontend: `docs/CUTOVER_ROLLBACK.md`. With a legacy-mode API the new frontend shows "Booking is not available yet". Production uses `client/vercel.production.json`.
