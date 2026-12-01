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
  result-positive: "#ff4f64"
  result-negative: "#2fe58c"
  result-inconclusive: "#ffa329"
  integrity-verified: "#35d9ff"
  reagent-orange: "#ff6a2b"
  reagent-magenta: "#ff3d8b"
  reagent-violet: "#a647ff"
typography:
  display:
    fontFamily: "D-DIN, Barlow, Noto Sans Devanagari Variable, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, 5vw, 4rem)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.015em"
    textTransform: uppercase
  verdict:
    fontSize: "clamp(2rem, 10vw, 8rem)"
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
  button: { background: "{colors.ghost}", border: "1px {colors.ghost-line}", rounded: "{rounded.pill}", height: "46px", hover: "fills spectral, text black, scale 1.04", press: "scale 0.93 + ripple" }
  button-primary: { background: "reagent gradient (orange → magenta → violet)", textColor: "#000", hover: "gradient shifts + magenta glow + scale 1.05", press: "scale 0.93 + white ripple + haptic tick" }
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
| `OrbitScene` | Night orbit over the subcontinent: violet limb airglow, city lights from real coordinates, record pings in result colours. The camera leans toward the pointer; a tap opens a ring where it lands | Login hero |
| `ReactionScene` | Macro of the pad reacting: reagent-orange ink folding into violet (NIJ Marquis + amphetamine, then + morphine, read from the reference data, graded saturated). A finger stirs the ink; a tap is a drop of sample that blooms violet | Login 01, Quick scan hero |
| `CardScene` | The calibration pipeline, filmed: 5 taps on a ColorChecker 24, chart flattened, colour corrected, references ranked by the real `identify` | Login 02 |
| `CurveScene` | Points of y² = x³ − 3x + b over a small prime field; a pen walks a double-and-add chain | Login 03, Evidence log hero, record fallback |
| Sample orb (CSS) | The result's own corrected RGB rendered as a lit sphere; it leans toward the finger, its highlight follows, and it squashes when pressed | Result hero |
| Evidence photo | The captured photo, pushed in slowly behind the title | Record detail hero |
| Live map | OSM tiles inverted to dark monochrome, result markers glowing | Dashboard hero |

Film grain is a CSS noise tile jittered in steps (`.grain`). Heroes always carry a veil that fades fully to black.

## Colour rules

- **Spectral, not white.** Text is `#f0f0fa`; secondary `#a9a9b6`; tertiary `#80808d` (≥ 4.5:1 on black).
- **Two Families.** Results: positive red, negative green, inconclusive orange. Integrity: verified cyan, invalid
  (= positive red), unverified (secondary text). Cyan never marks a result; green never marks a signature.
- **Word and icon.** No state is colour alone: every badge, verdict and custody step carries its word and icon.
- **Vivid.** Result and integrity colours are fully saturated and stay above 6:1 on black.
- **One accent: the reagent spectrum.** A Marquis reaction, orange → magenta → violet, marks actions only: primary
  buttons, the active nav and tab indicator, the shutter, tap points, story step rules. Never a result, never a state.
- **Evidence colours are never graded.** Swatches, the orb body and RGB values show the measured colour exactly; only
  footage (scenes) and glows are saturated for effect.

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

- **Scale, with a spring.** Entrances scale in from 0.9 with a small overshoot (`--spring: cubic-bezier(.34,1.56,.64,1)`),
  800ms, staggered 110ms (`.rise`). Login story sections do the same on scroll (`.reveal`).
- **The verdict lands.** The verdict word and icon pop from 0.5; the sample orb springs in from 0.5 and then breathes
  (±3.5%, 6 s). Match rows scale in one by one and their ΔE bars grow out in each reference's colour.
- **Touch answers.** Every pressable (buttons, rows, tabs, nav, shutter) swells on hover and squashes on press
  (0.93–0.975) with a ripple from the exact point touched. Primary actions, the shutter and capture taps add a haptic
  tick on phones that support it. Tap points pop with an expanding ring.
- **Footage reacts.** Scenes read a smoothed pointer and recent taps from `useScene`; the result orb follows the finger.
- Only transform, scale and opacity are animated, apart from the working ruler and skeleton shimmer.
- `prefers-reduced-motion`: animations collapse, ripples and tilt are off, and scenes draw a single still frame.

## Signature elements

- **Chain of custody as a mission timeline**: nodes on a hairline. Solid cyan is done, dashed is waiting, red is
  invalid. Vertical on phones.
- **Match list**: the closest reference colours as ranked rows (swatch, substance, drug / not-a-drug, ΔE00 bar).
  Rows inside the candidate window are shaded, so a tie between a drug and a non-drug is visible, not hidden.
- **Viewfinder HUD** on capture: corner brackets, a live status, dashed guides for card and pad, a white shutter.

## Don'ts

- No cards, panels with fills, or drop shadows. A coloured glow on a light source (the orb, the verdict, a primary
  action) is fine; grey elevation is not.
- No accent colour for decoration. If it is coloured, it is a result, an integrity state, footage, or an action in the
  reagent spectrum.
- No gradient text. The reagent gradient fills surfaces and rules, never letters.
- Never uppercase or track mono values, inputs, or Devanagari.
- Never let a result look more certain than it is: inconclusive gets the orange hatched ring on its orb, and the
  uncalibrated and inconclusive notices stay loud.
