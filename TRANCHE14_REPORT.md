# TRIPZOVA Tranche 14 — UI bug audit, demo roles, preview redeploy

## Admin login (demo preview + local demo seed)
- Admin: `demo-admin@example.invalid` / `TripzovaDemo@2026`
- Partner: `demo-partner@example.invalid` / `TripzovaDemo@2026`
- Driver: `demo-driver@example.invalid` / `TripzovaDemo@2026`
- Customer: `demo-customer@example.invalid` / `TripzovaDemo@2026`
- Preview demo admin auto-elevates on login (all scopes, no authenticator needed);
  "Verify for changes" demo code: `123456`. Local seed admin MFA recovery code:
  `demo-recovery-code-tranche12` (single-use; re-seed restores).
- Preview is behind Vercel Deployment Protection: sign into Vercel first.

## Preview
- New preview: https://tripzova-2026-hq7rva2q5-tripzova.vercel.app
- Deployment dpl_Fs2fLknQ8VhzA6SkmVssXJQuRRJ1, target null (preview), READY.
- Verified: home 200, /api/v2/capabilities 200 (v2, demo payments),
  /api/v2/catalog 200. Production tripzova.in/DNS/DB untouched.
- Demo API now implements admin (23 table areas, owner-ops), partner and
  driver endpoints with synthetic cookie-state data; production guard
  503 DEMO_API_DISABLED intact.

## UI bugs fixed
Customer (26 routes screenshot-audited 390/820/1440, headless Chromium):
giant checkboxes; mobile booking summary/PIN buried at page bottom;
invisible boot-failure message; hero subtitle clipped at 820; clipped
filter tabs; mid-word breaking; squeezed offer rows; unscrollable tall
dialogs; disabled CTA without reason; guests seeing account rail/bell;
tap targets <44px; iOS-zoom picker selects; signup OTP unexplained;
fare min>max silent; records filter stretched; Loader/Button defaults.

Partner/driver/admin/help (static JSX/CSS audit 390/820/1440):
full-width checkboxes; unstyled ops tables overflowing at 390; admin
records table extreme scroll (now sticky header/actions); nav links
corrupted by customer CSS (teal/margin) — admin nav one scroll row;
squeezed alerts/labels; 13 metric cards full-width at 390; help bubble
overlap; owner-ops forms clipping datetime at 820; declared-work edit
no feedback; chatbot save no confirmation; ticket input single-line;
contrast/focus on dark panels; placeholder contrast; input modes.

## Tests
- Server: 146/146 pass (140 + 6 new tranche14 demo-role tests).
- Client preview build clean, no api.tripzova.in in dist.
- Customer audit re-run: no horizontal scroll/page errors.

## Remaining
- Visual pass on owner PC Edge for admin sticky column/nav scroll.
- Deployment Protection still ON (owner decision to disable).
- Registration completion needs MSG91 config (labelled in UI).
