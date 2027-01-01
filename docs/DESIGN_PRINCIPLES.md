# Mamdani Signal — Design Principles & Visual Craft Rubric

> **Design North Star**: *Massimo Vignelli's 1970 New York City Transit Authority Graphics Standards Manual* meets a live, voice-first street-corner civic field instrument. Every pixel must earn its place in direct noon sunlight, on a moving sidewalk, with one thumb.

---

## 1. NYC Wayfinding Clarity (Massimo Vignelli / MTA Graphics Standards)

New York City's greatest civic graphic system endures because it refuses ornament in favor of instant spatial comprehension. Mamdani Signal adopts that exact architectural discipline:

### 1.1 Typographic System & Hierarchy
- **Display & UI Sans (Helvetica / Neue Grotesk Discipline)**: Use an unapologetic, zero-latency Neo-Grotesk stack (`"Helvetica Neue", Helvetica, Arial, -apple-system, BlinkMacSystemFont, "Inter", sans-serif`) — faithful to Vignelli's original Akzidenz-Grotesk / Helvetica signage, and immune to external font CDN failures or FOUT on spotty street-level cellular connections.
- **Technical & Evidence Monospace**: Use a crisp tabular monospace (`ui-monospace, "SF Mono", "Menlo", "Consolas", monospace`) with `font-variant-numeric: tabular-nums` exclusively for coordinates, 311 dataset IDs, counts, timestamps, latencies, and Community Board / Council District codes.
- **Architectural Scale & Weight Contrast**:
  - **Primary Masthead / Route Sign (`<h1>`)**: Bold (`700–800`), tight tracking (`-0.025em` to `-0.03em`), unmistakable municipal authority — exactly one `<h1>` per page.
  - **Section Headers**: Bold uppercase micro-headers (`11px–12px`, `tracking-[0.12em]`) paired with solid horizontal structural rules (`2px` obsidian header bars and `1px` crisp dividers) — never timid pale-gray eyebrow labels floating in whitespace.
  - **Primary Verdict & KPI Figures**: Large tabular figures (`28px–40px`, `font-bold`, `tabular-nums`, `leading-none`) so a street observer reads *"94 total · 88 closed"* in under 400 milliseconds.
  - **Body & Field Instructions**: `15px–16px` (`leading-relaxed`) for immediate pedestrian/ADA detour instructions; `14px` for structured civic briefs; never smaller than `11px` even for technical metadata.

### 1.2 Surface Architecture & Outdoor-Sunlight Contrast
- **Canvas & Signage Contrast**:
  - Outer field canvas: Warm architectural stone/concrete (`#F2F1EC` / `#EFECE6`) — cuts glare in bright daylight while cleanly separating pure-white signage plaques.
  - Primary signage surface: Stark pure white (`#FFFFFF`) framed by crisp `1px` architectural borders (`#D4D1C7` or `#111315`) and bold top rule bands (`border-t-[3px] border-[#111315]`).
  - Header & Masthead Authority Band: Solid matte obsidian (`#111315`) with crisp pure white (`#FFFFFF`) typography and a hairline top/bottom accent rule — echoing overhead NYC subway station signage.
  - Primary ink: Deep obsidian (`#111315`) achieving `> 16:1` contrast on white; secondary ink (`#42464D`) achieving `>= 7:1` WCAG AAA contrast. **Zero washed-out `#9CA3AF` gray-on-white body copy.**
- **Zero Decorative Clutter**:
  - **Strictly ZERO** AI purple/indigo/cyan gradients, glowing neon rings, translucent glassmorphism soup, or decorative pill badges with pulsing dots in headings.
  - **Strictly ZERO** nested card-inside-card-inside-card wrappers. Separate regions with Vignelli-style horizontal black rules, crisp hairline grids, and structured tables/rows.

### 1.3 Purposeful Civic & Transit Signal Color Coding
Color is **never decorative** — every chromatic hue carries a strict operational meaning derived from NYC MTA route bullets and municipal traffic signage:

| Semantic Role | Hex Token | Strict Permitted Usage |
| :--- | :--- | :--- |
| **Structural Authority (Obsidian)** | `#111315` | Masthead bar, primary typography, primary actions, thick architectural dividers |
| **Signage Plaque (Pure White)** | `#FFFFFF` | Primary data cards, formal brief sheet, high-contrast button faces |
| **Safe Detour / Live Signal (MTA Lexington Green)** | `#007A3D` (tint `#EBF7F0`) | Verified ADA/accessible detour callout, active live microphone state, completed checkmarks |
| **Civic Routing / Official Data (MTA 8th Ave Blue)** | `#0052A5` (tint `#EBF3FB`) | Official NYC agency routing (DOT / DSNY / NYPD), verified NYC Open Data attribution, active scenario indicator |
| **Audit In-Flight / Caution (MTA Broadway Amber)** | `#B86B00` / `#D97706` (tint `#FEF7E6`) | Running ADK tool traces, caution advisories, warning status indicators |
| **Life Safety / Chronic Hazard (MTA 7th Ave Red)** | `#C81E1E` (tint `#FDF0F0`) | 911 emergency callouts, `CHRONIC / UNFIXED` escalation verdict, active voice-stop / critical alerts |

---

## 2. Field Ergonomics (Standing on a Loud NYC Street Corner)

Users operate Mamdani Signal one-handed while navigating broken curb cuts, blocked bike lanes, or flooded intersections amid traffic noise and bright sky glare.

### 2.1 Touch-Target & Input Discipline
- **Minimum Touch Target (`>= 44px`)**: Every interactive element on mobile and desktop — voice toggle, camera toggle, GPS pin, demo scenario triggers, text input, send button, disclosure toggles, and copy buttons — MUST satisfy `min-h-[44px]` (and `min-w-[44px]` for icon/square buttons). Zero 30–34px cramped pill buttons.
- **Thumb-Zone Priority**: Place the primary **Live Voice / Field Signal** trigger prominently within easy thumb reach, flanked by clear, uncramped secondary field tools (Camera, GPS, Quick Text Dispatch).
- **Zero Layout Thrash or Awkward Wrapping**: Status pills (`Connection Alert`, `Listening`, `Auditing`) and tabular telemetry chips (`842ms`, `3 tools`) MUST enforce `whitespace-nowrap shrink-0` so labels never wrap awkwardly onto two broken lines.

### 2.2 Scannable Progressive Disclosure (No Mobile Scroll Walls)
- **Above-the-Fold Clarity**: On a `390×844` mobile viewport, the user must immediately understand what Mamdani Signal does and see the primary live control + quick street demo scenarios without wading through walls of boilerplate prose.
- **Verdict First, Evidence Expandable**: When a field brief completes, present information in strict urgency order:
  1. **Immediate Safety & Accessible Detour** (top priority, green transit signage band — readable at a glance while standing on the curb).
  2. **Headline 311 Chronic Verdict & KPI Strip** (bold tabular metrics explicitly separating total vs. closed complaints, e.g., `94 Total` / `88 Closed`, plus jurisdiction chips for Borough, Community Board, and Council District).
  3. **Action Bar** (`Copy 311 Packet` & `Copy Formal Brief` — full-width/44px accessible primary buttons).
  4. **Expandable Evidence Drawers** (clean `<details>` / controlled disclosure sections):
     - *Recent 311 History* (summary count visible; expands to tabular ticket rows).
     - *Formal Civic Escalation Letter* (cleanly formatted typographic letter preview — **never raw Markdown `###`, `**`, or backticks** — expandable to full letter while preserving clean Markdown on clipboard copy).
     - *ADK Parallel Tool Trace* (compact live strip during execution; collapsible audit log once complete so it doesn't bloat vertical scroll height on mobile).

### 2.3 Calm, Informative Micro-Interactions
- While parallel ADK tools (`geocode`, `311 Socrata`, `detour`, `civic brief`) execute, display a crisp transit-board status row showing each named step (`RUNNING` / `DONE` / `ERROR`) with live tabular duration (`842ms`) and clean single-line layout.
- Respect `prefers-reduced-motion`: subtle opacity/bar-width transitions only; zero gratuitous bounce, spin-soup, or distracting neon pulses.

---

## 3. Trust, Evidence & Municipal Authority

Civic tools earn trust through **transparency and precision**, not marketing adjectives:
- **Exact Provenance**: Cite real municipal sources cleanly in prose (e.g., *NYC Open Data · 311 Service Requests (`erm2-nwe9`)* styled as a crisp monospace badge, never raw backticks leaked into UI copy).
- **Unambiguous Metrics**: Every KPI card must clearly label both numerator and denominator or state scope (`Total 311 (180d)` vs. `Closed Without Fix` / `Street & Access (88 of 94 closed)`). Never leave a user guessing whether a number is total complaints, open tickets, or closed-without-resolution counts.
- **Formatted Official Correspondence**: Render the Formal Civic Escalation Brief like an authentic municipal memorandum (`TO`, `FROM`, `LOCATION`, `SUBJECT`, clear section headings, bullet points, and reference IDs) rather than dumping raw unparsed Markdown syntax into a `<pre>` block.
- **Zero Console / Asset Errors**: Ship a crisp, self-contained NYC civic signal SVG favicon (plus `/favicon.ico` compatibility) and self-contained typography stack so production browser consoles record **zero 404s and zero failed third-party network requests**.

---

## 4. 5-Dimension Scoring Rubric (1–10 Scale)

Every visual and interaction audit scores the live rendered desktop (`1440×900`) and mobile (`390×844`) views honestly across five dimensions. **Acceptance Bar: All 5 dimensions MUST reach `>= 9/10` before Phase 4 sign-off.**

| Dimension | Score 1–5 (Substandard) | Score 6–7 (Functional but Flawed) | Score 8 (Strong) | Score 9–10 (Acceptance Bar — Civic Craft) |
| :--- | :--- | :--- | :--- | :--- |
| **1. Typography** | Inconsistent fonts, broken webfont fallbacks, poor contrast, raw Markdown/backticks visible in UI copy. | Readable sans/mono, but weak scale contrast, awkward line wraps, or raw syntax leaking into brief/cards. | Crisp hierarchy and clean formatting, minor spacing or tabular-numeral inconsistencies. | Unmistakable Vignelli grotesk + tabular-mono precision; zero raw Markdown/backticks; zero broken wraps; WCAG AAA body/label contrast; zero console font errors. |
| **2. Hierarchy** | Flat wall of boxes; unclear where to look first; safety detour buried below metadata. | Logical sections exist, but heavy card-in-card nesting and long mobile scroll walls dilute scan speed. | Clear focal points on desktop and mobile; minor density or progressive-disclosure friction. | Instant 1-second scan: obsidian transit masthead -> immediate safety detour -> crisp KPI strip -> actions -> cleanly collapsed deep evidence drawers. |
| **3. Mobile Ergonomics** | Overflow, tiny `<36px` tap targets, cramped inputs, `>4000px` undifferentiated scroll walls. | No horizontal overflow, but secondary buttons/inputs fall below `44px` and completed briefs stretch too long vertically. | All controls `>= 44px` with solid thumb layout; minor scroll length or spacing tweaks needed. | Every control `>= 44px`; thumb-zone voice control; compact progressive disclosure keeps mobile viewport effortless and scannable on a noisy street corner. |
| **4. Civic Authority** | Generic AI SaaS gradients, pastel fluff, toy badges, ambiguous stats. | Clean utilitarian layout, but reads like a generic web dashboard rather than an authoritative NYC transit/civic briefing. | Distinct municipal styling and transparent data provenance; minor ambiguity in KPI labels or letter formatting. | Pure NYC MTA/DOT wayfinding authority: stark obsidian/stone/white geometry, disciplined semantic route colors, unambiguous 311 metrics, and authentic municipal brief typography. |
| **5. Motion / State Clarity** | Confusing idle/active/error states, broken status badges, jittery animations, unclear parallel tool progress. | Tool traces work, but status badges wrap awkwardly, latencies jump onto second lines, or active vs. completed states compete visually. | Clear state transitions and tool trace timings; minor visual noise or alignment polish needed. | Effortless, dignified state clarity across idle, listening, parallel ADK auditing, completed brief, and error states — single-line status indicators, tabular timings, zero jitter. |
