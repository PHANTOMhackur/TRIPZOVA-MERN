# TRIPZOVA Figma design tokens — Tranche 1 (read-only)

Date: 30 Dec 2026 (IST). Figma: https://www.figma.com/design/ttegaKp8oZPMrpQpeynhDn
Scope: read-only extraction. No Figma edit/comment/share/settings change, no project-code or PC-file modification (this report is the only file written, in the VM copy).

## Method and access limitation (important)

- Read `~/docs/devices/windows_app.md` first, then checked the paired PC (device `41db3acb-29e9-2c42-8465-8413985eb7c4`, online).
- `frontmost_app` returned `name: null` (Muse itself, a blocked app, or nothing — indistinguishable), and `list_windows` showed no foreground window: Visual Studio Code (audit doc), File Explorer ×2, Google Chrome with the Figma file title, and the Figma app, the latter four minimised/off-screen.
- Because idle-vs-owner-actively-using-Muse could not be confirmed, **no `computer.control` input was sent** (no activate/click/key/scroll), per the task's idle-only rule. Consequently **no token below is verified against live Figma node properties in this tranche**; "verified" means verified in the VM copy's docs/code, with the source cited. Figma-side values from the handover are marked unverified where the VM copy does not corroborate them.
- VM sources used: root `*.md` docs (esp. `FEATURE_CHECKLIST.md`, `PHASE_3_PROGRESS.md`, `REMAINING_REQUIREMENTS.md`, audits), `client/src/**/*.css` (5 files), `client/index.html`, `client/package.json`, and legacy CSS under `client/public/legacy/` for contrast only.

## Handover tokens vs evidence

| Handover token | In VM code/docs? | Closest current value | Status |
|---|---|---|---|
| Dark teal `#0B3032` | No exact match anywhere in `client/src` or docs | `--deep:#0a3635`, `--ink:#112e30`, footer `#112f33`, admin nav `#123937` | **Unverified** (plausible family, exact hex unconfirmed) |
| Teal `#00756C` | No exact match | `--accent:#00796f`; variants `#0b7567`, `#087970`, `#008374`, hover `#005b54` | **Unverified** |
| `#39B9AD` | **Yes, exact**: `--tripzova-cyan:#39b9ad` (`client/src/styles/tripzova-global.css`), loader logo bg `#39b9ad` (`client/index.html`), legacy `--primary/--tz-primary:#39b9ad` (×5 files) | — | **Verified in code** (Figma origin still unconfirmed) |
| Mint `#B9F5DA` | No exact match | `--mint:#90ead6`, `--pale:#e6f5f1`, dark-on text `#d7ede8` | **Unverified** |
| Border `#D8E5E1` | No exact match | `--line:#dbe6e4`; also `#dce6e4`, `#dde6e3`, `#eaf0ef`, `#cbdad7` | **Unverified** (near-identical family) |
| White | Yes: `white`/`#fff` surfaces throughout; theme-color `#ffffff` | — | Verified in code |
| Inter | Only boot loader (`client/index.html`, not loaded as a webfont there) and legacy CSS (`@import` Inter 400–800, Poppins in places). Current React UI uses Manrope (below). `PHASE_3_PROGRESS.md` says "Local Manrope … are substitutes" for unverified Figma type | Manrope Variable | **Unverified for Figma**; code deliberately substitutes Manrope |
| Widths 390 / 820 / 1440 | Documented as Figma frame widths: 176 matched IDs + 7 menu labels at each width = 549 Studio labels (`FEATURE_CHECKLIST.md:5`); City Studio 13 frames × 3 widths listed by name; Phase 3/4 captures at those widths | Code breakpoints are 1050 / 850 / 680 (below), not 820/1440 | Frame widths **documented, visual parity unverified** |

Net: of the handover set, only `#39B9AD` and white are corroborated exactly by code; the rest are close-but-different teals/mints/borders, consistent with Phase 3's "visual interpretation, not a pixel match; precise tokens … not verified."

## Current client tokens (verified in code)

### Colour — scoped `.tz` system (`client/src/customer/customer.css:1`)
| Token | Value | Role |
|---|---|---|
| `--ink` | `#112e30` | body text |
| `--accent` | `#00796f` | links, primary button, icons |
| `--deep` | `#0a3635` | dark card / ops rail active bg |
| `--mint` | `#90ead6` | emphasis on dark, dark-card primary |
| `--pale` | `#e6f5f1` | button/icon-chip bg |
| `--line` | `#dbe6e4` | borders/dividers |
| `--muted` | `#516765` | secondary text |
| `--paper` | `#f5f8f7` | page bg |
| `--radius` | `20px` (16px ≤680px) | panel/box/dialog/auth |
| `--gap` | `20px` (16px ≤680px) | stack/form gap |

Global (`tripzova-global.css`): `--tripzova-cyan:#39b9ad`, `--tripzova-cyan-dark:#2ca297`; selection `rgba(57,185,173,.22)` on `#172033`; focus outline `rgba(57,185,173,.24)`.
Other hard-coded colours in `client/src` (no token): `#123937` admin nav active, `#0b7567`/`#087970` meter/accent, `#dde6e3` table border, `#f4f8f7` ops bg, `#112f33` footer, `#005b54` primary hover, `#edf7f4` trust band, `#eaf0ef` tab border, `#da8510` focus outline (customer), `#008374` focus outline (explore), warning `#fff2df`/`#873900`, skeleton `#e3efed`/`#f7fbfa`, hero overlay `#031c20e8`→`#051e1e10`, backdrop `#071f24a6`, loader bg `#f7fbfb`, text `#172033`. No hex colours in any `client/src/**/*.jsx`.
Legacy (`client/public/legacy/`, separate system, Inter/Poppins): `--primary:#39b9ad`, `--primary-dark:#2ca297`/`#2da49a`, `--dark/--tz-ink:#172033`, `--text:#202633`, `--muted:#6b7280`, `--border:#e5e7eb`, admin sidebar `#171b2d`, success `#28c76f`, warning `#ff9f43` — do not mix with `.tz` tokens.

### Typography
- Family: `'Manrope Variable', system-ui, sans-serif` via `@fontsource-variable/manrope` (imported in `client/src/customer/Customer.jsx`); ops/admin inherit `.tz`. Monospace only for admin `pre/textarea` (14px/1.5).
- Base: `550 15px/1.55`; ≤680px `14px`. Paragraph `line-height:1.65`, muted.
- Headings h1/h2/brand: weight `850`, `letter-spacing:-.055em`, `line-height:1.13`; h1 `clamp(32px,3.1vw,44px)`, h2 `clamp(23px,2.1vw,32px)`, brand `25px` (20px mobile).
- Hero h1 `clamp(55px,5.15vw,85px)`, `-.066em`, `1.055`; mobile `clamp(37px,9.9vw,54px)`. Hero eyebrow `12px/750/.14em` (10px mobile); hero p `clamp(15px,1.14vw,19px)`.
- UI text: nav/tabs/labels `14px` (weights 750–800), small `13px/550`, picker label `12px`, input `16px` (48px min-height), dock `12px`. No named type scale/tokens — sizes are literals.

### Spacing / layout
- Container `.wrap`: `min(87.5%,1260px)`; ≤1050px `92%`. Header min-height `80px` (70px ≤1050px).
- Recurring spacing literals (frequency in `client/src` CSS): 12px, 14px, 6px, 10px, 16px, 20px, 8px, 18px, 42px section padding; fluid `clamp(20px,2.2vw,36px)` card padding, `clamp(16px,5vw,90px)` header gap. No spacing scale variable beyond `--gap`.
- Touch targets: links/buttons `min-height:44px`, primary `52px`, inputs `48px`, tabs `62px` (50px mobile).
- Breakpoints: `max-width:1050px` (nav→mobile, search grid reflow), `850px` (ops rail), `680px` (mobile: dock, radius/gap shrink). **No 820px or 1440px breakpoint** — 820 falls in the ≤1050 layout, 1440 in the default layout with 1260px container.

### Radius
`--radius:20px/16px` cards; buttons/primary `12px`; inputs `11px`; picker `13px`; photos/compare `16px`; car gallery `14px`; ops rail `14px`; admin nav pill `24px`; aside links/offer icon/warning `10px`; brand mark/avatar/icon `11px`/`50%`; loader logo `14px`.

### Shadows (only three in `client/src`, plus loader)
- Panel: `0 12px 36px #1b484510`
- Mobile nav: `0 10px 18px #183c3820`
- Chat bubble: `0 5px 20px #122d3233`
- Loader logo: `0 10px 28px rgba(57,185,173,.22)`
No elevation token scale.

## Component / frame inventory

Figma (documented names only, `FEATURE_CHECKLIST.md`): Studio 176 IDs + directory/menuExplore/menuAccount/menuTraveller/menuDriver/menuAdmin/menuSystem at each of 390/820/1440 (549 labels; menus are design navigation, not production pages); City Studio 13 frames per width (Choose/Finding/Pickup/Review × Dzire/Economy/Innova Crysta + No cars nearby); plus non-Studio families: `00 / Foundations`, `01 / Book a ride`, Admin ×7, Desktop ×6, Driver ×7, Options ×10, Rider ×19, Tablet, Traveller ×8, START. `00 / Foundations` is presumably where Figma variables/styles live — **not yet inspected**; that is the highest-value next read.
Code components: `client/src/customer/ui.jsx` (Logo, Alert, Loader/skeleton, Modal dialog, primary Button, Card/dark, Payment, Fare, Workspace shell, Summary), `components/{Button,Loader,Modal,ProtectedRoute}.jsx` (thin wrappers), layouts Main/Admin/Partner, customer screens Explore/Search/Journey/Trips/Records/Auth/Info, ops/admin shells. No shared token file: tokens live in `customer.css` scope + 2 global vars; admin/ops reuse `.tz` classes with hard-coded overrides.

## Gaps vs current client CSS

1. Handover dark teal/teal/mint/border hexes do not exist in code; nearest values differ (table above). Either Figma values differ from the implemented interpretation, or the handover values are themselves approximate — cannot distinguish without Figma node/variable read.
2. Type: handover says Inter; shipped UI is Manrope Variable (documented substitute). Legacy is Inter/Poppins. Three type systems coexist.
3. No design-token layer: 12 CSS variables total, rest literals; focus colour inconsistent (`#da8510` vs `#008374` vs cyan rgba); accent has ≥5 near-duplicate teals.
4. Breakpoints (1050/850/680) don't map to frame widths (1440/820/390); 820 tablet layout is the ≤1050 compromise, unverified against the 820 frames.
5. Shadows/radius/spacing are ad-hoc literals, no scale; radius set {10,11,12,13,14,16,20,24} suggests no single Figma radius token was followed.
6. Docs agree parity is unproven: `REMAINING_REQUIREMENTS.md` "Figma parity is Blocked by Figma access… Confirm mapping against authorized frames at 390, 820 and 1440"; audits call for a design-token system + frame-to-route inventory.

## Still needs owner / Figma access

1. **Idle-PC window or explicit go-ahead to bring Figma to front** so `00 / Foundations` (variables/styles: colour, type, spacing, radius, effects) can be read read-only, plus spot-checks of one Studio frame per width (390/820/1440) and one City Studio flow — selection/inspect only, no edits.
2. Alternatively, owner exports: Figma variables (JSON/CSS) or screenshots of Foundations + variable panel; or a Figma personal access token / Dev Mode seat for API read of variables (note: prior MCP Starter quota blocked node inspection).
3. Owner decision: is Inter the target typeface (handover) or Manrope (shipped substitute)? And are City Studio frames approved navigation or reference-only (docs flag conflict with Studio Find driver)?
4. Confirm whether handover hexes came from Figma variables or from visual sampling — determines whether code or handover should change.
