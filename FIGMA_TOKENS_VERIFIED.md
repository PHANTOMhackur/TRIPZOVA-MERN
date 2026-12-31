# TRIPZOVA Figma tokens — verified extraction (Tranche 7, 30 Dec 2026)

Source: Figma file `ttegaKp8oZPMrpQpeynhDn` ("TRIPZOVA 2.0 • Ride & fleet
experiences"), inspected read-only in the signed-in Figma desktop app on the
owner PC. No edits, comments, shares or setting changes were made. Values
below are read from the Design panel (fill/stroke hex, dimensions, radius,
typography) for the named frame/layer, or from the Variables/Assets panels.
Anything not directly read is listed under **Unverified** and must not be
cited as a Figma token.

## Foundations structure (verified)

- One page: `TRIPZOVA 2.0`. Page background `#E5E5E5`.
- **Variables panel: "No variables created in this file."** There are no
  colour/number/text variables or variable collections to extract; every
  value in the file is a literal on a layer.
- Styles section in the right sidebar showed no local text/colour/effect
  styles (only the create-style affordance). No style names were read.
- **Assets: exactly 1 component created in this file, named `Primary`**
  (preview: teal "Continue" button). Its internal properties/variants were
  not opened (clicking would risk inserting an instance). An external
  "iOS and iPadOS 27" library is also listed; it is not TRIPZOVA evidence.
- Frame families: `City Studio / {390,820,1440} / {Choose,Review,Finding,
  Pickup,No cars nearby}` and `Studio • {390,820,1440} / {Explore,Account,
  Traveller,Driver,Admin,System,directory} / …`. Home is named
  `Studio • {390,820,1440} / Explore / Where to? / home`.

## Colour (verified literals)

| Role | Hex | Evidence |
|---|---|---|
| Primary teal (button/logo/eyebrow) | `#00796E` | "Find a driver · ₹340" rect, City Studio 390 Review; logo "Surface" 34×34; "REQUEST SENT" text |
| Dark ink (headings) | `#102E31` | "Finding a driver", "Economy · ₹340" text, City Studio 390 Finding (node 35-1704) |
| Muted text | `#52696B` | "Waiting for a nearby driver to accept." |
| Secondary button / mint surface | `#E0F6EF` | "Stop searching" rect 350×54 |
| Pale mint surface | `#F1FAF7` | outer radar circle 152×152 |
| White | `#FFFFFF` | City Studio frame fill; Studio card fill |
| Divider | `#DCE8E6` | 390×1 surface under header, y=73 |
| Studio page background | `#F6F8F8` | Admin Live dispatch 390×1367 and 820×1037; Driver earnings 390×1374; Traveller Fleet availability 390×1065 |
| Dark panel / footer | `#0B3636` | Traveller List a vehicle panel rect 355×277, radius 22 |
| Mint accent on dark | `#90EBD5` | "Resolve queue" button rect, Admin Live dispatch |
| Dark secondary button | `#224948` | "Safety desk" rect, radius 12 |
| Card stroke | `#E3EBE9` | white card 355×590, 1px inside stroke, radius 22 |
| Input fill / stroke | `#F8FAF9` / `#DCE6E5` | List a vehicle input 321×51, radius 11, 1px stroke |
| Chart surface | `#D6EDE5` | Admin Live dispatch chart rect 321×205, radius 15 |
| Booking field stroke | `#D5E0DD` | 1440 home booking field 288×70, radius 13 |

Contrast (computed from the hexes above): white on `#00796E` 5.30:1;
`#00796E` on `#E0F6EF` 4.70:1; `#52696B` on white 5.85:1; `#102E31` on
white 14.41:1; white on `#0B3636` 13.16:1; `#90EBD5` on `#0B3636` 9.42:1.
All pass WCAG AA for normal text.

### Corrections to earlier handover values

The handover palette is **not** what the file contains: primary is
`#00796E` (not `#00756C`), dark is `#102E31`/`#0B3636` (not `#0B3032`),
mint surfaces are `#E0F6EF`/`#F1FAF7`/`#90EBD5` (not `#B9F5DA`), border is
`#DCE8E6`/`#E3EBE9`/`#DCE6E5` (not `#D8E5E1`). `#39B9AD` was not observed
in any inspected layer.

## Typography (verified)

Family is **Inter** everywhere inspected (resolves Inter vs Manrope:
Figma uses Inter; shipped code used Manrope Variable as a substitute).
Line height is `Auto` on every inspected text layer.

| Role | Style | Size | Letter spacing | Evidence |
|---|---|---|---|---|
| Hero display (1440) | Inter Bold | 72.14px | −4.08px | "Your next ride," x=90, home node 8-61 |
| Screen heading (390) | Inter Bold | 28px | −3% | "Finding a driver" |
| Panel heading | Inter Bold | 22.33px | −1.03px | "Make and model" on dark panel |
| Logo wordmark | Inter Bold | 22px | −3% | "Tripzova" x=63 y=23 |
| Price/title | Inter Bold | 21px | — | "Economy · ₹340" |
| Button label | Inter Bold | 16px | 0% | "Find a driver · ₹340", "Stop searching" |
| Body / input text | Inter Regular | 15px | 0% | "Waiting for a nearby driver…", "Toyota Innova Crysta" input |
| Eyebrow | Inter Bold | 12px | 0% | "REQUEST SENT" |

## Geometry / components (verified)

- 390 frame: content gutter 20px (primary/secondary buttons 350×54 at
  x=20, radius 15); Studio card/panel 355 wide at x=18, radius 22.
- Header (390 City Studio): logo mark 34×34 radius 11 fill `#00796E` at
  (20,20); wordmark at x=63; "Help" top-right; divider at y=73.
- Primary button: fill `#00796E`, white Inter Bold 16 label, radius 15,
  height 54. Secondary: fill `#E0F6EF`, label `#00796E`, same geometry.
  On dark panels: mint `#90EBD5` primary (radius 12, height 53) and
  `#224948` secondary.
- Input: height 51, radius 11, fill `#F8FAF9`, 1px stroke `#DCE6E5`,
  Inter Regular 15 text inset 13px from field edge (text x=48, field x=35).
- Card: white, radius 22, 1px stroke `#E3EBE9`, no effect/shadow on the
  inspected card, panel, button or input layers (Effects section empty).
- 820 Studio layout: white card and dark panel side by side (two columns),
  top bar with logo, "Partner with us", bell, avatar, menu; dark footer.
  Frame `Studio • 820 / Admin / Live dispatch / live` is 820×1037.
- 1440 home: hero photo with white/mint display heading at x=90, booking
  card overlapping hero, "Popular from Surat" 4-column photo grid, trust
  row, dark footer. Frame 1440×1443, fill white. 820 home is 820×1928
  with the same hero/booking/popular structure stacked.
- 390 Studio screens: header (logo, avatar, menu), back link + workspace
  label, heading, white card, dark action panel, dark footer, bottom dock
  (Book a ride / My trips / Tours / Help / Profile).
- Prototype hotspot layers (`Open …`, 0.1% opacity) sit above buttons;
  they are prototype wiring, not visual design.

## Unverified — do not cite as Figma tokens

- Any spacing scale, shadow/effect token, or motion value: none exists as
  a variable/style; inspected layers had no effects. Shipped code shadows
  remain code-verified only.
- Hover/focus/disabled/error states: not present as inspected variants;
  the single `Primary` component's variants were not opened.
- Status/chip colours (e.g. Reserved/Available/Paused, Urgent/Waiting),
  warning/error/success palettes, and chart series colours: seen on canvas
  but hexes not read layer-by-layer.
- Exact heading sizes for Studio 820/1440 screens other than the 1440 hero,
  and nav/menu item typography: not read.
- Inter font files are not in the repo (only Manrope Variable via
  Fontsource). Code now prefers Inter in the font stack and falls back to
  Manrope; bundling Inter needs a dependency decision by the owner.
