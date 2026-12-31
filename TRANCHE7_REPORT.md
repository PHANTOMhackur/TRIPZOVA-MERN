# Tranche 7 — Figma verification + design parity (30 Dec 2026)

## Figma pass (read-only, owner PC)

Inspected the signed-in Figma file `ttegaKp8oZPMrpQpeynhDn` in the Figma
desktop app. No edits/comments/shares/settings changes. Full evidence in
`FIGMA_TOKENS_VERIFIED.md`. Headlines:

- **No variables** ("No variables created in this file"), no local styles
  observed, exactly **1 local component: `Primary`** (Continue button).
- **Inter** is the Figma typeface (Bold/Regular, line-height Auto) —
  resolves Inter vs Manrope.
- Verified palette differs from handover: primary `#00796E`, ink
  `#102E31`, dark panel `#0B3636`, mint `#90EBD5`, pale `#E0F6EF`/
  `#F1FAF7`, muted `#52696B`, paper `#F6F8F8`, borders `#DCE8E6`/
  `#E3EBE9`/`#DCE6E5`. `#39B9AD` not observed.
- Geometry: 390 gutter 20, buttons 350×54 radius 15, card/panel 355 wide
  radius 22, input 321×51 radius 11, logo mark 34×34 radius 11, hero
  Inter Bold 72.14 at 1440 (x=90), heading 28 Bold at 390.
- Layouts checked: City Studio 390 Choose/Review/Finding/Pickup; Studio
  390 Admin Live dispatch, Driver earnings, Traveller Fleet availability +
  List a vehicle; Studio 820 Admin Live dispatch (card+panel side by side)
  and 820 home; Studio 1440 home.

## Code changes (CSS/docs only, no JS)

- `client/src/styles/tripzova-global.css`: `--tz-*` tokens updated to
  verified hexes; Inter-first font stack; weights 400/700; button radius
  15, panel radius 22, primary target 54, input target 51; display clamp
  capped at 72px; provenance header rewritten.
- `client/src/customer/customer.css`: scoped vars to verified hexes;
  Inter-first stack, body 400, headings/brand 700 with −3% tracking,
  brand 22px, buttons radius 15, primary 54px, hero clamp 72px, inputs
  `#F8FAF9`/`#DCE6E5` 51px radius 11; 820 columns keep card+panel side by
  side (Studio 820 parity).
- `client/src/customer/explore.css`, `client/src/ops.css`,
  `client/src/admin.css`, `client/src/owner-ops.css`,
  `client/src/owner-ops-partner.css`: fallback hexes updated to verified
  values so partner/driver/admin match even if global CSS loads late.
- `FIGMA_TOKENS_VERIFIED.md` (new), this report.

Accessibility: computed contrast for verified pairs all ≥4.70:1 (white on
accent 5.30, accent on pale 4.70, muted on white 5.85, mint on deep 9.42);
focus ring unchanged (3px accent). Targets grew (54/51), none shrank.

## Verification

- Server suite: **118/118 pass** (unchanged; CSS-only tranche).
- Client build with `TRIPZOVA_DEPLOY_TARGET=local`: clean.
- No `.js`/`.jsx` files changed, so no `node --check` / JS ZIP needed.

## Write-back

Non-JS files written directly to the PC project after modified-time
conflict check. Tranche 6 ZIP was already extracted on the PC
(`server/test/tranche6.test.js` present, 26,499 bytes, checked before the
Figma pass). No Tranche 7 ZIP is required.

## Open items

- Inter font files are not bundled; stack prefers Inter, falls back to
  Manrope Variable. Adding `@fontsource-variable/inter` (free) is an owner
  dependency decision.
- Unverified Figma areas (states, chip/status colours, shadows, spacing
  scale) are listed in `FIGMA_TOKENS_VERIFIED.md`; shipped values retained.
- No deploy/push/production/provider changes. All prior blockers stand.
