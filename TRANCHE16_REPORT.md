# TRIPZOVA Tranche 16 — Professional UI redesign (31 Dec 2026)

Owner request: fix text not fitting columns (up/down layout phone+PC),
admin/partner panels as vertical left-side list professional dashboard,
India-wide location search like Google Maps, forget Figma, light colours
like live site, best logo, smooth animated marketplace UI, functions same.

## Preview (private, Vercel sign-in first)
https://tripzova-2026-7rjm9c23w-tripzova.vercel.app
Deployment dpl_4HSNtKWkhB5kR6kMCZ6RGVrkHrNT, target null (preview), READY.
Production tripzova.in/DNS/DB untouched, demo payments only.
Verified authenticated fetch: home 200, /api/v2/capabilities 200
(paymentMode demo), /api/v2/catalog 200 (India places),
/api/v2/locations/suggest?q=indore 200 (Indore + airport).
Role logins verified in tranche16 tests (POST is GET-only via fetch tool).

Demo logins (all password TripzovaDemo@2026):
- demo-customer@example.invalid
- demo-partner@example.invalid
- demo-driver@example.invalid
- demo-admin@example.invalid (verify-for-changes code 123456)

## What changed
- Light palette: bg #F6FAF9, white cards, ink #123332, teal #0B8F87 /
  #08756F, mint #DDF3EE, amber #F5A623 sparingly, border #DCE8E5.
  (Live tripzova.in is an SPA; text fetch extracted no palette, so a
  light teal/mint marketplace palette was designed, no assets copied.)
- New original logo: teal tile, white S-curve route, mint pickup dot,
  amber pin; TRIP ink + ZOVA teal wordmark; favicon/logo SVGs;
  header/footer/auth/account/loading + dashboard sidebar.
- Admin (32 areas grouped), partner and driver: vertical left sidebar
  list, grouped sections, icons, active state, topbar with section
  search + user + sign out; mobile drawer (focus trap, Esc, scrim)
  + bottom nav. All tabs/actions/handlers preserved (diff-verified).
- Text-fit: minmax(0,1fr) grids everywhere, wrapping/hyphens,
  min-width:0 flex children, responsive tables (scroll region, sticky
  header/first/action) and table-to-card stacking on phones,
  390/820/1440 rules. No screenshot walk possible in VM (no Chromium);
  owner preview check at phone width still recommended.
- India-wide location search: accessible combobox, bundled 151-place
  dataset (cities/areas/airports/stations, aliases), OpenStreetMap
  Nominatim India-only (debounce/cache/abort/rate-spaced, attribution),
  free-text always accepted, lat/lng/state passed to offers/quote.
  Google Places plug-in: set VITE_GOOGLE_PLACES_KEY at build time
  (owner Google API key + billing required; not needed now).
- Demo API: 128-place dataset, GET /locations/suggest, arbitrary
  India pickup/drop with haversine demo fares (labelled demo,
  seeded Surat fares unchanged), free-text deterministic fares.
  Real server accepts location metadata; pricing still approved-route
  only, so arbitrary locations cannot invent a real price.
- Smooth: hover lift, rise-in, shimmer skeletons, focus rings,
  prefers-reduced-motion respected.

## Tests
- Server suite 156/156 (149 + 7 new tranche16), 0 fail/skip.
- Staging client build clean; logo/favicon in dist; no
  api.tripzova.in in dist. CSP parity updated (Nominatim + Google
  hosts) in index.html + both vercel configs.

## PC write-back
Non-JS files written directly. Extract
TRIPZOVA-LOCAL-TRANCHE16-JS.zip into the PC project root, overwriting.
Tranche 15 ZIP was already extracted on PC, but the old
client\api\v2 folder still exists there — delete it.
PC tree is mixed until extraction; do not run/deploy from PC before.
