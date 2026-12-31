# TRIPZOVA — Legacy & Alias Inventory (Tranche 3)

Date: 30 December 2026. Scope: VM working copy
`~/workspace/projects/TRIPZOVA-LOCAL` only. **Inventory and archive plan
only — nothing was deleted, moved, deployed, or written to the owner PC.**
Sources: `client/src/App.jsx`, `client/src/customer/Customer.jsx`,
`client/src/Admin.jsx`, `client/src/Operations.jsx`,
`client/public/legacy/**`, `server/app.js`, `server/routes/*.js`,
`SOURCE_AUDIT_REMEDIATION.md` (D2/A2), `TRANCHE2_REPORT.md`.

## Headline findings

1. The live SPA entry (`client/src/App.jsx`) routes only four branches:
   `/admin/*` (admin-role `ProtectedRoute` → `Admin`), `/partner/*` and
   `/driver/*` (→ `Operations`), and `*` (→ `Customer`). It does **not**
   import `client/src/pages/**`, `client/src/layouts/**`, or
   `client/src/hooks/useLegacyPage.js`.
2. The legacy tree already cannot reach a production bundle:
   `client/vite.config.js` sets `build.copyPublicDir:false` and copies
   only `public/travel` into `dist` (test-asserted, D2). Legacy DOM-sink
   risk in shipped code is therefore nil; the risk is confusion,
   accidental re-import, and stale bookmarks/aliases — not live exposure.
3. Legacy **server** routes are still mounted (see §4) and are fenced, not
   removed: in V2 inventory mode every legacy mutating route returns
   `409 USE_V2_INVENTORY` except shared auth + public contact intake;
   `/api/admin/*` always returns `403 USE_CONTROL`. Legacy reads remain
   for rollback checks. **Do not archive server routes on the same
   schedule as client legacy files** — they are part of the rollback path
   (`docs/CUTOVER_ROLLBACK.md`).

## 1. Client route aliases (live, must be preserved or consciously retired)

### Customer (`client/src/customer/Customer.jsx`)

Explicit alias map (redirect, query string preserved):

| Legacy URL | Redirects to |
|---|---|
| `/user`, `/user/`, `/user/index.html`, `/index.html` | `/` |
| `/vehicle-list.html` | `/vehicles` |
| `/customer-dashboard.html` | `/dashboard` |

Generic rule: any other path ending in `.html` redirects to the same path
with `.html` stripped (e.g. `/login.html` → `/login`,
`/booking-status.html` → `/booking-status`). This silently covers every
old static-page bookmark whose stem matches a current route.

Current customer routes the aliases land on: `/`, `/vehicles`,
`/scheduled`, `/outstation`, `/rentals`, `/airport`, `/vehicles/:id`,
`/operators/:id`, `/tours`, `/tours/:id`, `/shared`, `/places`,
`/favourites`, `/cases`, `/rewards`, `/booking`, `/login`, `/register`,
`/google-account-type`, `/google-success`, `/forgot-password`,
`/reset-password`, `/dashboard`, `/trips`, `/trips/:id`,
`/booking-status`, `/records`, `/profile`, `/notifications`, plus the
`*` info catch-all (`/how-it-works`, `/about`, `/partners`, `/terms`,
`/privacy`, `/cancellation-policy`, `/contact`, `/support`,
`/complaints`, `/faq`, `/help`). Note `/tours*` and `/rewards` render
honest "not available" states — tours/coupons/rewards are later scope
(owner policy §10), not legacy debt to delete.

### Admin (`client/src/Admin.jsx`)

Segment after `/admin/` has `.html` stripped, then legacy names map to
current areas; unknown segments fall back to `overview`:

| Legacy segment | Current area |
|---|---|
| `users`, `partners` | `accounts` |
| `vehicles` | `fleet` |
| `payments`, `partner-earnings` | `ledger` |
| `notifications` | `jobs` |
| `partner-requests` | `approvals` |

Current areas: `overview accounts approvals drivers fleet schedule
bookings events assignments ledger support safety menu jobs audit
denials privacy staff settings branches members notices documents
duplicates health reconcile` (scope-filtered; MFA elevation required for
reads and writes, B2).

### Partner / Driver (`client/src/Operations.jsx`)

First segment after `/partner/` or `/driver/` has `.html` stripped.
Partner tabs: `overview bookings vehicles(Fleet) drivers calendar
(Dispatch) earnings notifications history profile` (+ `settings` renders
the profile view). Driver tabs: `overview bookings(Trips) shifts(Shift)
notifications history profile`. Legacy partner page names that do **not**
match a tab (e.g. `add-vehicle`, `customers`) fall through to the
overview content — they are not redirected; see open item O2.

## 2. Dead client tree (unreachable from `App.jsx`)

- `client/src/pages/**` — 35 page components (`admin/` 13, `partner/` 10,
  `public/` 12), each a thin `useLegacyPage` wrapper injecting legacy
  CSS/JS (and, for admin/partner, Bootstrap 5.3.3 + Bootstrap Icons from
  jsDelivr CDN; login/register/google pages also inject the MSG91 OTP
  script; booking injects Google Maps). No live file imports them.
- `client/src/hooks/useLegacyPage.js` — legacy script/style loader; only
  referenced by the dead pages above.
- `client/src/layouts/{AdminLayout,MainLayout,PartnerLayout}.jsx` — no
  live imports.
- `client/src/components/{Button,Loader,Modal,ProtectedRoute}.jsx` —
  **not** all dead: `ProtectedRoute` is live (admin gate). Verify each
  before archiving; do not bulk-move `components/`.

## 3. Legacy static assets (`client/public/legacy/**`, 46 files, ~828 KB)

Public/customer: `booking.{css,js}`, `booking-status.{css,js}`,
`contact.css`, `customer-dashboard.{css,js}`, `forgot-password.{css,js}`,
`google-account-type.{css,js}`, `login.{css,js}`, `register.{css,js}`,
`reset-password.{css,js}`, `style.css`, `vehicle-list.{css,js}`,
`user/css/style.css`, `user/js/main.js` (`user/assets/images/` is empty).

Admin: `admin/css/admin.css`, `admin/js/{admin,bookings,dashboard,
notifications,partner-earnings,partners,payments,reports,rides,settings,
tours,users,vehicles}.js`.

Partner: `partner/css/partner.css`, `partner/js/{add-vehicle,bookings,
customers,dashboard,earnings,notifications,partner,profile,settings,
vehicles}.js`.

Only consumers are the dead `pages/**` wrappers (§2). `public/travel/*.jpg`
is **live** (copied to `dist/travel`) and must not be archived with legacy.

## 4. Legacy server routes (mounted, fenced — rollback path)

Mounted in `server/app.js` after `/api/v2`:

| Mount | File | Surface | V2-mode behaviour |
|---|---|---|---|
| `/api/auth` | `routes/authRoutes.js` | login, phone-login, otp/verify, google(+callback/finish/create/complete), register, forgot/reset-password, refresh, logout, me | **Allowlisted writer** (shared auth) |
| `/api/users` | `routes/userRoutes.js` | `POST /register` | **Allowlisted writer** |
| `/api/contact` | `routes/contactRoutes.js` | `POST /` intake; `GET /` admin-gated | POST allowlisted; GET is a read |
| `/api/bookings` | `routes/bookingRoutes.js` | create, my, partner, accept/reject/complete/cancel/update, `GET /:id` | Writes 409 in V2 mode |
| `/api/partners` | `routes/partnerRoutes.js` | dashboard, profile, uploads/vehicle-image, vehicles CRUD + availability | Writes 409 in V2 mode (upload already 503 behind provider gate, B5) |
| `/api/vehicles` | `routes/vehicleSearchRoutes.js` | search, `:id/availability`, `:id` | Reads only |
| `/api/admin` | `routes/adminRoutes.js` | dashboard, partners, users, bookings, vehicles (+approve/reject/status) | **Always 403 `USE_CONTROL`** (mounted after the fence; unreachable) |

Present but **not mounted** in `app.js`: `routes/otpRoutes.js`
(`POST /verify`), `routes/passwordRoutes.js` (forgot/reset-password —
duplicates auth routes). Confirm no other entry point mounts them before
archiving. Legacy controllers/models (`server/controllers/*`,
`server/models/{Booking,ContactMessage,PartnerProfile,User,Vehicle,
VehicleReservation}.js`) are shared with V2 (same collections) and are
**not** legacy-archive candidates.

## 5. Archive plan (no deletion; owner approval required per step)

1. **Freeze & tag.** Before any move, tag the pre-archive tree in git and
   record this inventory + alias tables as the rollback reference.
   Confirm the PC copy and VM copy agree (PC was mixed pending the
   Tranche 2 JS ZIP — reconcile first, see `TRANCHE2_REPORT.md`).
2. **Prove deadness in CI.** Add/keep assertions: no import of
   `pages/**`, `layouts/**`, `useLegacyPage` from live entry graph;
   `dist` contains no `legacy/` path; alias redirects (§1) covered by
   tests. Run server suite + client build + browser suite (PC Edge).
3. **Move, don't delete.** `git mv client/public/legacy
   archive/legacy-public`, `git mv client/src/pages archive/legacy-pages`,
   likewise `useLegacyPage.js` and dead layouts — outside `client/` so no
   build tool can pick them up. Keep `public/travel`, live components.
   One commit, revertible as a unit.
4. **Keep aliases.** The §1 redirects stay in live code indefinitely
   (bookmarks, printed material, partner links); retiring any alias is a
   separate owner decision with analytics evidence of zero hits.
5. **Server routes last, separately.** Only after the Surat pilot has run
   on V2 with rollback no longer requiring legacy writers: first remove
   unmounted `otpRoutes`/`passwordRoutes`, then fence-tighten, then
   unmount `bookings/partners/vehicles` legacy routers. `/api/auth`,
   `/api/users/register`, `/api/contact` are shared infrastructure, not
   legacy. `/api/admin` (403) can be unmounted once tests assert
   `USE_CONTROL` via the fence alone.
6. **Verify after each step:** capabilities shape, boot gate, legacy-write
   409 spot checks, alias redirects, CSP/header parity, no `legacy/`
   asset requests in staging logs.

## Open items for owner

- O1: Confirm no external system (partner bookmarks, QR codes, printed
  material, Google Business Profile links) depends on legacy `.html`
  URLs beyond the §1 aliases.
- O2: Decide redirects for legacy partner names with no tab equivalent
  (`/partner/add-vehicle` → `/partner/vehicles`? `/partner/customers` →
  ?; `/admin/reports|rides|tours|settings` currently fall back to
  overview/`settings` area). Proposed mapping needs owner sign-off.
- O3: Retention period for `archive/` before any permanent deletion is
  even proposed (recommend: through pilot + one full rollback window).

## Tranche 8 readiness re-check (30 Dec 2026)

- Live entry points (`main.jsx`, `App.jsx`, `Admin.jsx`, `Operations.jsx`,
  `customer/Customer.jsx`) still import nothing from `client/src/pages/**`,
  `client/src/layouts/**`, or `useLegacyPage` — asserted by
  `server/test/tranche8.test.js`.
- Legacy tree remains 82 files across `client/src/pages` +
  `client/public/legacy` (~1.2 MB), excluded from the production bundle.
  External Google-Fonts `@import`s exist only inside quarantined legacy
  CSS; the live app now self-hosts Inter Variable and makes no external
  font requests. CSP still permits Google Fonts/jsDelivr for the legacy
  rollback path; tightening it is a cutover decision, not done here.
- Archive readiness: client legacy files are safe to archive only after
  the alias-retirement decision in this inventory is owner-approved and
  the Edge browser suite is green on the owner PC. Nothing deleted.
