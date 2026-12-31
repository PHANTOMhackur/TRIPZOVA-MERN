# TRIPZOVA Figma design tokens — Tranche 2 (read-only extraction attempt)

Date: 30 Dec 2026, ~13:57 IST. Figma: https://www.figma.com/design/ttegaKp8oZPMrpQpeynhDn
Scope: read-only extraction only. No Figma edit/comment/share/settings change, no deploy/push/production/secrets, no other file modified (this report is the only file written).

## Outcome: extraction NOT attempted — PC idle could not be confirmed

Read `~/docs/devices/windows_app.md` and `FIGMA_TOKENS_TRANCHE1.md` first, then ran read-only PC checks only (no input sent):

- Paired PC `41db3acb-29e9-2c42-8465-8413985eb7c4` (LAPTOP-4N0AH88A): online.
- `frontmost_app`: `name: null`, `pid: null`, `window: null` — per the Windows app docs this means Muse itself, a blocked app, or nothing is in front; these are indistinguishable.
- `list_windows` (4 windows, none foreground):
  - Visual Studio Code — "SOURCE_AUDIT_REMEDIATION.md - TRIPZOVA-MERN-ENHANCED", 1920×1020 at (0,0), `is_foreground: false`
  - Google Chrome — "TRIPZOVA 2.0 • Ride & fleet experiences – Figma", minimised/off-screen (-31992,-32000), `is_foreground: false`
  - Figma app — "TRIPZOVA 2.0 • Ride & fleet experiences - Figma", minimised/off-screen, `is_foreground: false`
  - Adobe Acrobat Reader — "input.html", minimised/off-screen, `is_foreground: false`
- `list_apps`: same 4 running apps, all `frontmost: false`.

This is the same ambiguous state as Tranche 1. Because the owner had just dispatched this task (13:57 IST), Muse itself being frontmost / owner actively using the PC is a live possibility, and nothing in the read-only results rules it out. Per the task rule — only send input if the PC appears idle; if ambiguous, do not send input — **no `computer.control` input was sent**: no activate/open_app/click/key/scroll/zoom, Figma was not brought to front, and no Foundations variables/styles, component patterns, or key frames were inspected in this tranche.

## Verified (unchanged from Tranche 1; nothing new seen in Figma)

Verified in code/docs only (Figma origin still unconfirmed):

- `#39b9ad` — exact in code (`--tripzova-cyan`, loader logo, legacy `--primary`).
- White (`#fff`/`#ffffff`) surfaces throughout.
- Current shipped UI typeface is Manrope Variable (documented substitute); code breakpoints 1050/850/680; frame widths 390/820/1440 documented in `FEATURE_CHECKLIST.md` (Studio 549 labels, City Studio 13 frames × 3 widths, `00 / Foundations` family exists by name).
- Figma file is open (minimised) in both the Figma app and signed-in Chrome on the PC, titled "TRIPZOVA 2.0 • Ride & fleet experiences" — confirmed from window titles only, content not read.

## Unverified — exactly what remains

All of the following still require a live read-only Figma inspection (selection/inspect/zoom) and were **not** verified in Tranche 1 or Tranche 2:

1. Handover colour hexes: dark teal `#0B3032`, teal `#00756C`, mint `#B9F5DA`, border `#D8E5E1` — no exact match in code (nearest: `--deep:#0a3635`/`--ink:#112e30`, `--accent:#00796f`, `--mint:#90ead6`/`--pale:#e6f5f1`, `--line:#dbe6e4`). Whether the handover values are Figma variables or visual approximations is unknown.
2. Typography: Inter (handover) vs Manrope (shipped substitute) — Figma text styles (family, sizes, weights, line-heights, letter-spacing) unread.
3. Foundations (`00 / Foundations`) variables/styles: colour tokens, type scale, spacing scale, radius tokens, effects/shadows — none read; code has only ad-hoc literals (radius {10,11,12,13,14,16,20,24}px, 3 shadows, no spacing scale beyond `--gap:20px`).
4. Component patterns in Figma (buttons, cards, inputs, nav, etc.) and their states/variants — not inspected.
5. Key frames at 390/820/1440: customer home/booking, partner, driver, admin (plus Studio/City Studio flows) — visual parity with code unverified; 820/1440 have no corresponding code breakpoints.

## What unblocks this

Any one of:

1. Owner confirms the PC is idle / gives explicit go-ahead to bring Figma to front while they are using Muse (the current null-frontmost state cannot distinguish idle from owner-in-Muse), then re-run this tranche: inspect `00 / Foundations` variables/styles first, then spot-check customer home/booking, partner, driver, admin frames at 390/820/1440, selection/inspect/zoom only.
2. Owner exports Figma variables (JSON/CSS) or screenshots of Foundations + variable/style panels.
3. A Figma personal access token / Dev Mode seat for API read of variables (note Tranche 1: prior MCP Starter quota blocked node inspection).
