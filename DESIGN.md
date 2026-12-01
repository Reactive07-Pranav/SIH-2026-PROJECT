---
name: Field Evidence Logger
description: Tamper-evident presumptive drug test records, presented as cinematic void.
colors:
  void: "#000000"
  spectral: "#f0f0fa"
  text-secondary: "#a9a9b6"
  text-tertiary: "#80808d"
  ghost: "rgba(240,240,250,0.10)"
  ghost-line: "rgba(240,240,250,0.35)"
  hairline: "rgba(240,240,250,0.13)"
  hairline-strong: "rgba(240,240,250,0.24)"
  result-positive: "#f07579"
  result-negative: "#5cd68f"
  result-inconclusive: "#ec994f"
  integrity-verified: "#7fd0e6"
typography:
  display:
    fontFamily: "D-DIN, Barlow, Noto Sans Devanagari Variable, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 5vw, 4rem)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.015em"
    textTransform: uppercase
  verdict:
    fontSize: "clamp(3.5rem, 10vw, 8rem)"
    fontWeight: 700
    lineHeight: 0.88
  label:
    fontSize: "11–12.5px"
    fontWeight: 600
    letterSpacing: "0.14em"
    textTransform: uppercase
  body:
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.6
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.86em"
rounded:
  pill: "32px"
  sm: "3px"
components:
  button: { background: "{colors.ghost}", border: "1px {colors.ghost-line}", rounded: "{rounded.pill}", height: "46px", hover: "fills spectral, text black" }
  button-primary: { background: "{colors.spectral}", textColor: "#000", hover: "#fff + scale(1.03)" }
  input: { background: "rgba(240,240,250,0.05)", border: "1px {colors.hairline-strong}", rounded: "{rounded.sm}", height: "48px" }
  badge: { rounded: "{rounded.pill}", height: "28px", label: "10.5px / 700 / uppercase" }
---

# Design System: Field Evidence Logger

## Overview

**North Star: "Cinematic Void."** Adapted from a SpaceX-style mission-webcast language: a pure black canvas,
spectral white type in a DIN grotesque, uppercase with positive tracking, ghost buttons, and no cards or shadows.
Every page opens on footage. Text sits directly on the void or on that footage behind a veil.

Colour comes from exactly two places:
1. **Footage**: live-rendered scenes (below) and the evidence photos themselves.
2. **Meaning**: the results family and the integrity family. Everything else is black and spectral white.

## Footage (rendered live, no video files)

All scenes are canvas/WebGL in `FRONTEND/src/scenes/`, driven by `engine.ts`'s `useScene`: they run only while on
screen and the tab is visible, cap their frame rate, and render one still frame under `prefers-reduced-motion`.
They weigh kilobytes and work offline in the PWA.

| Scene | What it shows | Where |
| --- | --- | --- |
| `OrbitScene` | Night orbit over the subcontinent: limb airglow, city lights from real coordinates, record pings | Login hero |
| `ReactionScene` | Macro of the pad reacting: reagent-orange ink folding into violet (NIJ Marquis + amphetamine, then + morphine, read from the reference data) | Login 01, Quick scan hero |
| `CardScene` | The calibration pipeline, filmed: 5 taps on a ColorChecker 24, chart flattened, colour corrected, references ranked by the real `identify` | Login 02 |
| `CurveScene` | Points of y² = x³ − 3x + b over a small prime field; a pen walks a double-and-add chain | Login 03, Evidence log hero, record fallback |
| Sample orb (CSS) | The result's own corrected RGB rendered as a lit sphere | Result hero |
| Evidence photo | The captured photo, pushed in slowly behind the title | Record detail hero |
| Live map | OSM tiles inverted to dark monochrome, result markers glowing | Dashboard hero |

Film grain is a CSS noise tile jittered in steps (`.grain`). Heroes always carry a veil that fades fully to black.

## Colour rules

- **Spectral, not white.** Text is `#f0f0fa`; secondary `#a9a9b6`; tertiary `#80808d` (≥ 4.5:1 on black).
- **Two Families.** Results: positive red, negative green, inconclusive orange. Integrity: verified cyan, invalid
  (= positive red), unverified (secondary text). Cyan never marks a result; green never marks a signature.
- **Word and icon.** No state is colour alone: every badge, verdict and custody step carries its word and icon.
- Saturation is capped at 80%.

## Typography

- D-DIN when installed on the device; **Barlow** is the web stand-in (Google Fonts, cached by the service worker);
  Noto Sans / Noto Sans Devanagari are self-hosted for Hindi and the offline fallback.
- Headings, nav, buttons, labels, badges, table heads: **uppercase, tracked +0.06–0.14em**.
- Prose (hints, notices, story paragraphs) stays sentence case for reading speed in bad light.
- **Hindi:** `:lang(hi)` removes all tracking, which would break the Devanagari headline bar.
- **Mono** (JetBrains Mono) only for machine values: IDs, hashes, signatures, RGB, coordinates. Never uppercased.

## Layout

- Fixed top bar (68px; 56px on phone) over the footage, transparent until content scrolls under it, then black 82%
  with blur and a hairline. Phone keeps a bottom tab bar for one-handed use.
- Content is capped at 1280px with a fluid gutter, `clamp(16px, 3.4vw, 48px)`.
- No containers: sections are separated by hairlines (`.panel` is a top rule plus a heading). Facts are a spec sheet
  of label/value rows.
- Login is a scroll story: orbit hero with sign-in, then four 100vh scenes, a real sequence numbered 01–04.
- z-index: base 0, top bar 100, toast 500.

## Motion

- One entrance per page: fade + 16px rise, 540ms, `cubic-bezier(.22,1,.36,1)`, staggered 120ms (`.rise`).
- Login story sections reveal once on scroll (`.reveal`).
- Hover: ghost buttons fill spectral; primary lifts with `scale(1.03)`.
- Only transform and opacity are animated, apart from the working ruler and skeleton shimmer.
- `prefers-reduced-motion`: animations collapse, and scenes draw a single still frame.

## Signature elements

- **Chain of custody as a mission timeline**: nodes on a hairline. Solid cyan is done, dashed is waiting, red is
  invalid. Vertical on phones.
- **Match list**: the closest reference colours as ranked rows (swatch, substance, drug / not-a-drug, ΔE00 bar).
  Rows inside the candidate window are shaded, so a tie between a drug and a non-drug is visible, not hidden.
- **Viewfinder HUD** on capture: corner brackets, a live status, dashed guides for card and pad, a white shutter.

## Don'ts

- No cards, panels with fills, or drop shadows. A ring or a glow on a light source is fine; elevation is not.
- No accent colour for decoration. If it is coloured, it is a result, an integrity state, or footage.
- Never uppercase or track mono values, inputs, or Devanagari.
- Never let a result look more certain than it is: inconclusive gets the orange hatched ring on its orb, and the
  uncalibrated and inconclusive notices stay loud.
