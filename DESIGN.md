---
name: "Mamdani Signal — Sunlit Architectural Civic Folio"
description: "Fine-art-informed NYC civic field agent design system fusing Impressionist daylight physics, Renaissance folio proportions and Venetian typography, and Civic Modernist orthogonal hairlines."
colors:
  primary: "#141926"
  on-primary: "#FCFBF7"
  canvas: "#F6F2E9"
  surface: "#FCFBF7"
  surface-muted: "#EFECE3"
  on-surface: "#141926"
  on-surface-muted: "#3E485C"
  rule: "#D8D2C5"
  border-ui: "#7A766C"
  masthead-muted: "#D8D2C5"
  viridian: "#006633"
  wash-viridian: "#EDF6F0"
  cobalt: "#004D9E"
  wash-cobalt: "#EDF3FA"
  ochre: "#7E4500"
  wash-ochre: "#FBF3E4"
  sienna: "#962B19"
  wash-sienna: "#FBF0EC"
  vermilion: "#B81A1A"
  wash-vermilion: "#FBEFEF"
typography:
  display:
    fontFamily: "Newsreader"
    fontSize: "clamp(1.625rem, 2.2vw, 2rem)"
    fontWeight: "500"
    lineHeight: "1.1"
    letterSpacing: "-0.03em"
  heading:
    fontFamily: "Newsreader"
    fontSize: "clamp(1.25rem, 1.5vw, 1.375rem)"
    fontWeight: "500"
    lineHeight: "1.25"
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Public Sans"
    fontSize: "0.9375rem"
    fontWeight: "400"
    lineHeight: "1.55"
  body-editorial:
    fontFamily: "Newsreader"
    fontSize: "0.9375rem"
    fontWeight: "400"
    lineHeight: "1.65"
  sm:
    fontFamily: "Public Sans"
    fontSize: "0.8125rem"
    fontWeight: "500"
    lineHeight: "1.45"
rounded:
  none: "0px"
  DEFAULT: "2px"
  full: "9999px"
spacing:
  unit: "8px"
  sheet-padding: "28px"
  stratum-gap: "24px"
motion:
  calibrated:
    duration: "180ms"
    timingFunction: "cubic-bezier(0.22, 1, 0.36, 1)"
  acoustic:
    duration: "140ms"
    timingFunction: "cubic-bezier(0.22, 1, 0.36, 1)"
components:
  masthead:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.display}"
    height: "56px"
  folio-sheet:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.none}"
  recessed-band:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.on-surface-muted}"
    rounded: "{rounded.none}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.sm}"
    rounded: "{rounded.DEFAULT}"
    height: "44px"
    padding: "0 16px"
  button-cobalt:
    backgroundColor: "{colors.cobalt}"
    textColor: "{colors.on-primary}"
    typography: "{typography.sm}"
    rounded: "{rounded.DEFAULT}"
    height: "44px"
    padding: "0 16px"
  button-viridian:
    backgroundColor: "{colors.viridian}"
    textColor: "{colors.on-primary}"
    typography: "{typography.sm}"
    rounded: "{rounded.DEFAULT}"
    height: "44px"
    padding: "0 16px"
  button-911:
    backgroundColor: "{colors.vermilion}"
    textColor: "{colors.on-primary}"
    typography: "{typography.sm}"
    rounded: "{rounded.DEFAULT}"
    height: "44px"
    padding: "0 16px"
  button-911-triage:
    backgroundColor: "{colors.wash-vermilion}"
    textColor: "{colors.vermilion}"
    typography: "{typography.sm}"
    rounded: "{rounded.DEFAULT}"
    height: "44px"
    padding: "0 14px"
  stratum-detour:
    backgroundColor: "{colors.wash-viridian}"
    textColor: "{colors.viridian}"
    typography: "{typography.body}"
  stratum-vision:
    backgroundColor: "{colors.wash-cobalt}"
    textColor: "{colors.cobalt}"
    typography: "{typography.body}"
  stratum-barge-in:
    backgroundColor: "{colors.wash-ochre}"
    textColor: "{colors.ochre}"
    typography: "{typography.sm}"
  stratum-alert:
    backgroundColor: "{colors.wash-sienna}"
    textColor: "{colors.sienna}"
    typography: "{typography.sm}"
---

# Mamdani Signal — Sunlit Architectural Civic Folio

## Overview

Mamdani Signal is a live, voice-and-vision NYC civic field agent designed for use on sun-drenched city sidewalks and in asynchronous judge evaluations. Its visual identity synthesizes three art-historical lineages into one cohesive modern civic artifact:

1. **Impressionist Daylight Physics (Monet, Pissarro, Seurat, Degas):** Shadows are never dead neutral gray. A sunlit limestone ground (`#F6F2E9`) with a soft zenith light wash surrounds glare-reducing daylight paper (`#FCFBF7`) and deep ultramarine-obsidian ink (`#141926`). Complementary optical halos modulate the live acoustic orb in real time, and street-camera frames use frameless, curb-weighted urban photography framing.
2. **Renaissance Proportions & Venetian Humanism (Alberti, Leonardo, Aldus Manutius):** The workspace follows Alberti's harmonic 5:7 proportion (`minmax(360px, 5fr)` left console rail beside `7fr` City Hall civic dossier). Typography pairs optical-size Venetian serif `Newsreader` with USWDS humanist grotesk `Public Sans` so formal escalation memoranda carry genuine municipal gravitas.
3. **Civic Modernism & Bauhaus Acoustic Geometry (Mondrian, Kandinsky, Rothko, Kelly, Vignelli):** Floating SaaS drop-shadow card cages are retired in favor of one continuous flush architectural folio sheet partitioned by `1px` orthogonal hairlines (`#D8D2C5`) and `3px` hard-edge Ellsworth Kelly semantic top bars.

## Colors

Every foreground/background pairing meets or exceeds WCAG 2.1 AA (`>= 4.5:1` for text; `>= 3:1` for UI controls) on both `#FCFBF7` daylight paper and `#EFECE3` recessed stone:

- **Limestone Ground (`#F6F2E9`) & Daylight Paper (`#FCFBF7`):** Eliminates pure-white outdoor screen glare while establishing warm plein-air luminosity.
- **Ultramarine Ink (`#141926`, 16.95:1) & Chromatic Slate (`#3E485C`, 8.87:1):** Cool blue-black shadow ink inspired by Monet's limestone shadows.
- **Strict Semantic Separation:**
  - **Vermilion (`#B81A1A`)** is reserved **exclusively** for 911 life-safety triage (`Call 911`, `#life-safety-911-banner`, `Test 911 triage`, `life_safety_alert`, and the 911 orb state). It never appears on routine subtitles or 311 counts.
  - **Burnt Sienna (`#962B19`)** communicates chronic/no-action 311 closure patterns, barge-in interruptions, and non-911 service errors.
  - **Deep Ochre (`#7E4500`)** signals in-flight Gemini connection, concurrent ADK tool execution, and live barge-in reroute strips.
  - **Viridian (`#006633`)** signals safe accessible detours, active microphone listening, and completed verification nodes.
  - **Cobalt (`#004D9E`)** signals active Gemini audio speech, optical vision viewfinder ticks, NYC 311 portal links, and keyboard focus rings.

## Typography

Strict 2-font discipline with **no 3rd monospace font**:

- **Editorial Serif — `Newsreader`** (`400`, `500`, `500i`, optical size `opsz`): Used for the masthead `<h1>`, section headers, detour intersection headings, 311 packet headings, and formal City Hall escalation letter prose (`max-w-[64ch]`).
- **Civic Sans — `Public Sans`** (`400`, `500`, `600`, `700`): Used for all interactive controls, detours, transcript dialogue, metadata, and structured numeric data with `font-variant-numeric: tabular-nums` (`.tabular-nums-strict`).
- **Strict 4-Token Scale (`13px` hard floor):** Display `clamp(1.625rem, 2.2vw, 2rem)` (`<h1>` and 3-column 311 KPI numerals), Heading `clamp(1.25rem, 1.5vw, 1.375rem)`, Body `0.9375rem` (`15px`), and Small `0.8125rem` (`13px`). All UI labels use crisp **sentence case** with zero tracked-out `ALL CAPS` eyebrows.

## Layout

- **Immediate Workspace Opening:** A `56px` sticky `#141926` masthead opens directly into the live `max-w-[1240px]` `#FCFBF7` folio sheet — never a marketing banner pushing controls below the fold.
- **Vertical Strata:** Flush `DemoBar` Field Walk index (`border-b border-[#141926]`) above the `lg:grid-cols-[minmax(360px,5fr)_7fr]` Alberti 5:7 workspace (`lg:divide-x lg:divide-[#D8D2C5]`).
- **Mobile `375px–390px` Ergonomics:** `overflow-x: clip` on the root preserves sticky positioning while guaranteeing `0px` horizontal overflow. Every interactive button or link enforces `min-h-[44px]` (`min-w-[44px]` for icon buttons), and every flex/grid child enforces `min-w-0`.

## Elevation & Depth

Depth is expressed through Impressionist **surface-temperature stepping** (`#F6F2E9` ground -> `#FCFBF7` paper -> `#EFECE3` recessed stone -> chromatic temperature washes) and `1px` structural hairlines rather than drop shadows or nested card borders.

## Shapes

- Architectural sheet containers, strata, and media plates use `0px` crisp corners.
- Interactive buttons and inputs use subtle `2px` (`rounded-[2px]`) corners.
- Only the `VoiceOrb` tactile core (`88x88px`) and completed trace status discs are circular.

## Motion & Micro-interaction

- All UI transitions use explicit properties (`color`, `background-color`, `border-color`, `transform`, `opacity`) at `140ms–220ms` with `cubic-bezier(0.22, 1, 0.36, 1)`.
- `VoiceOrb` modulates its Seurat complementary halo and single Kandinsky SVG ring smoothly from live RMS `--rms` values.
- `@media (prefers-reduced-motion: reduce)` halts all SVG rotation, opacity breathing, and RMS scaling, communicating state purely through crisp chromatic and stroke swaps.

## Voice & Content Strategy

Direct, authoritative, sentence-case NYC civic copy. No buzzwords, no tracked uppercase eyebrow kickers, no decorative numbering (`01`/`02`/`03` or `1`/`2`/`3` circles), no fake `LIVE` indicator dots, and no non-interactive badge clutter. Every workspace must still open with a compact plain-language orientation stating **what the tool does** and **how to start in 3 seconds**, and every clickable index cell must carry a clear action cue (such as `Run demo ->` + `cursor-pointer`) so de-badging never makes interactive buttons look like static text.

## Components

- **3-Layer `VoiceOrb` (`148x148`):** (1) Feathered Seurat/Rothko radial light-field scaling with `--rms`; (2) Single calibrated SVG ring (`r=62`) morphing dash/color across `idle`, `connecting`, `thinking`, `listening`, `speaking`, `interrupted/error`, and static `2.5px` `911 alert`, plus 4 cardinal optical viewfinder ticks (`0°/90°/180°/270°`) when vision is active; (3) Sculptural `88x88px` off-center sunlit tactile core button.
- **Frameless Degas Street-Photo Plate:** Edge-to-edge `aspect-[16/9] max-h-[180px]` container with curb-weighted `object-[50%_62%]` framing and a lower ultramarine atmospheric scrim carrying one `13px` `#FCFBF7` caption.
- **Departure-Board `AgentTrace`:** Flush `1px`-ruled ledger with `10px` geometric status glyphs, `tabular-nums` latency/timestamps, and a collapsible verified summary bar.
- **Venetian `BriefCard` Dossier:** Continuous City Hall manuscript partitioned by `3px` Kelly semantic top bars (Viridian Detour, Ultramarine 311 Ledger, Cobalt Escalation Brief & Formal Letter) with zero nested card boxes.

## Do's and Don'ts

- **Do** include a concise top-of-folio orientation explaining what the app solves and the 1-2-3 flow, plus explicit clickable cues (`Run demo ->`) on interactive index items.
- **Do** keep `#B81A1A` Vermilion strictly reserved for 911 life-safety triggers and banners.
- **Do** use `Public Sans` with `.tabular-nums-strict` for all numerals, coordinates, timestamps, and JSON payloads.
- **Do** maintain `>= 44px` outdoor touch targets and `>= 13px` typography across every viewport.
- **Don't** sacrifice interactive affordances or plain-language onboarding when stripping away decorative chips and badges.
- **Don't** reintroduce `.civic-card` drop-shadow boxes, nested bordered sub-cards, or `border-double` borders.
- **Don't** add a 3rd monospace font, uppercase tracked eyebrow labels, decorative non-interactive pills/chips, or idle spinning neon rings.
