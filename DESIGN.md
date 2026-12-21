---
name: Mathinik v2
description: 32-bit dark-fantasy medieval pixel RPG where solving math is forbidden magic and combat.
colors:
  obsidian-void: "#0b0a10"
  ink-contour: "#08070d"
  catacomb-slate: "#16141f"
  iron-bevel: "#282436"
  steel-highlight: "#47405c"
  parchment-ivory: "#e9e2d0"
  ash-muted: "#9b93a8"
  runic-gold: "#e2b144"
  ember-crimson: "#d93b48"
  blood-deep: "#7a1c28"
  arcane-cyan: "#3fd2e8"
  verdict-crit: "#f2c14e"
  verdict-normal: "#e9e2d0"
  verdict-graze: "#d49a52"
  verdict-whiff: "#8e889c"
  verdict-backlash: "#e03c4b"
  shield-silver: "#c6d4e1"
  ward-gold: "#ffd666"
  heresy-violet: "#b35cff"
  edict-upside: "#5cd68d"
typography:
  display:
    fontFamily: "'Silkscreen', monospace"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "0.04em"
  headline:
    fontFamily: "'Silkscreen', monospace"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.03em"
  title:
    fontFamily: "'Pixelify Sans', sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "0.02em"
  body:
    fontFamily: "'Pixelify Sans', sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: "0.01em"
  label:
    fontFamily: "'Silkscreen', monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.2
    letterSpacing: "0.04em"
  numeric:
    fontFamily: "'JetBrains Mono', monospace"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "0.02em"
    fontFeature: '"zero" 1'
rounded:
  none: "0px"
  portrait: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.blood-deep}"
    textColor: "{colors.parchment-ivory}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "10px 18px"
  button-primary-hover:
    backgroundColor: "{colors.ember-crimson}"
    textColor: "{colors.parchment-ivory}"
  button-secondary:
    backgroundColor: "{colors.catacomb-slate}"
    textColor: "{colors.parchment-ivory}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "10px 16px"
  button-secondary-hover:
    backgroundColor: "{colors.iron-bevel}"
    textColor: "{colors.runic-gold}"
  panel-reliquary:
    backgroundColor: "{colors.catacomb-slate}"
    textColor: "{colors.parchment-ivory}"
    rounded: "{rounded.none}"
    padding: "16px"
  equation-deck:
    backgroundColor: "{colors.obsidian-void}"
    textColor: "{colors.parchment-ivory}"
    typography: "{typography.numeric}"
    rounded: "{rounded.none}"
    padding: "12px 16px"
  numpad-key:
    backgroundColor: "{colors.catacomb-slate}"
    textColor: "{colors.parchment-ivory}"
    typography: "{typography.numeric}"
    rounded: "{rounded.none}"
    width: "48px"
    height: "48px"
---

# Design System: Mathinik v2

## Overview

**Creative North Star: "The Heretic's Reliquary"**

Mathinik v2 inhabits a high-contrast 32-bit dark-fantasy medieval world shaped by the crisp silhouette clarity of *Dead Cells* and the austere liturgical ironwork of *Blasphemous*. Every pixel, panel bevel, and combat flash reads like wrought iron, blackened stone, tarnished brass, and forbidden candlelight rather than modern web chrome. The interface serves combat tension: equations cut through the dark with razor-sharp monospace contrast while the `480x270` integer-scaled arena remains the uncontested stage.

All rounded SaaS conventions are explicitly rejected: no soft border-radii on structural cards or buttons, no glassmorphic blur cards, no pastel gradients, no floating hover tooltip bubbles, and no raw Unicode emojis. Visual polish comes from pixel-exact geometry, stepped iron bevels, crisp `1px` dark-ink contours, quantized light blooms, and weighted mechanical transitions.

**Key Characteristics:**
- **Integer-Locked 32-Bit Pixel Craft:** `480x270` offscreen `colorBuf` paired with a clamped additive `lightBuf` (`globalAlpha <= 0.72`) and strict `snapPx()` draw alignment.
- **Wrought-Iron & Parchment Hierarchy:** Deep obsidian surfaces (`#0b0a10`), hammered catacomb slate panels (`#16141f`), warm parchment ivory text (`#e9e2d0`), and restrained runic gold (`#e2b144`) or blood crimson (`#d93b48`) accents.
- **Verdict-Coded Combat Legibility:** Every solve outcome (`Crit`, `Normal`, `Graze`, `Whiff`, `Backlash`), damage channel (`PHYSICAL`, `MAGIC`, `TRUE`), and defense state (`Silver Block`, `Golden Ward`) carries a dedicated, unmistakable hue.
- **Zero-Noise Offline Precision:** 100% locally bundled `.woff2` fonts (`Silkscreen`, `Pixelify Sans`, `JetBrains Mono` with slashed `0`) and pixel/SVG iconography.

## Colors

A dark catacomb stone foundation punctuated by liturgical gold, fresh crimson, and arcane cyan so combat telemetry reads at a glance during sub-second solve windows.

### Primary
- **Runic Gold** (`#e2b144`): Primary progression accent for Runic Gold currency, Crits, active selection frames, and Heretic reliquary highlights.
- **Ember Crimson** (`#d93b48`): Primary combat urgency accent for HP bars, lethal threats, Boss Ultimate Charge pulses, and primary action highlights.
- **Blood Deep** (`#7a1c28`): Grounded dark-crimson fill for primary forged action buttons and danger borders.

### Secondary
- **Arcane Cyan** (`#3fd2e8`): `MAGIC` damage flashes, Nethercore runic highlights, and arcane status telemetry.
- **Heresy Violet** (`#b35cff`): `Heresy` / `Arch-Heresy` equation frames and `Oracle's Halting Seal` rewind shimmer.

### Tertiary (Combat Verdicts & Defense States)
- **Verdict Crit** (`#f2c14e`): Fast solve bursts, finisher glints, and Crit callouts.
- **Verdict Normal** (`#e9e2d0`): Clean standard solves and physical impact flashes.
- **Verdict Graze** (`#d49a52`): Danger-zone (`90-100%` elapsed) weak correct solves.
- **Verdict Whiff** (`#8e889c`): Safe wrong answers (`0-89%` elapsed) with zero recoil.
- **Verdict Backlash** (`#e03c4b`): Danger-zone wrong answers, timeouts, and `TRUE` white-crimson strikes.
- **Shield Silver** (`#c6d4e1`): Absorbed Shield ripple flashes and iron-glass Shield Break shards.
- **Ward Gold** (`#ffd666`): Continuous golden invulnerability outline and `Last Rites` immunity shell.
- **Edict Upside** (`#5cd68d`): Green positive-upside token paired with vertically stacked upward double-arrowhead pixel SVGs on Edict toggle rows (contrasted with `Ember Crimson` `#d93b48` vertically stacked downward double-arrowhead pixel SVGs for challenge lines).

### Neutral
- **Obsidian Void** (`#0b0a10`): Deepest viewport backdrop and equation frame well.
- **Ink Contour** (`#08070d`): Mandatory `1px` dark-ink pixel outline around every sprite, weapon, and UI bevel.
- **Catacomb Slate** (`#16141f`): Primary stone surface for modals, cards, HUD plates, and numpad keys.
- **Iron Bevel** (`#282436`): Raised inner iron ledges, dividers, and hover fills.
- **Steel Highlight** (`#47405c`): Top-left `1px` stepped bevel highlight catching ambient torchlight.
- **Parchment Ivory** (`#e9e2d0`): Primary readable foreground copy and pale-ivory HP ghost drain bar.
- **Ash Muted** (`#9b93a8`): Secondary metadata, labels, and inactive indicators.

### Named Rules
**The Dark-Ink Contour Rule.** Every fighter rig, weapon, and structural UI surface is bounded by `1px` `#08070d` dark ink so silhouettes never bleed into dark biome corridors.

**The Five-Verdict Semantics Rule.** Never reuse a verdict hue for unrelated chrome; players must distinguish `Crit`, `Normal`, `Graze`, `Whiff`, and `Backlash` purely by peripheral color flash within `350ms`.

**The Jet-Black Letterbox Rule.** Cinematic `11%` black bars stay pure `#000000` at all times; 1–2 frame impact flashes render strictly inside the arena canvas behind fighters and never wash over letterbox bars.

## Typography

**Display & Label Font:** `Silkscreen` (`400`, `700`, offline `.woff2`) delivers razor-sharp pixel titles, modal headers, and compact HUD badges without anti-aliased blur.
**UI Body Font:** `Pixelify Sans` (`400`, `700`, offline `.woff2`) balances gothic pixel character with comfortable readability across Codex entries, Sigil descriptions, and dialogue.
**Equation & Numeric Font:** `JetBrains Mono` (`400`, `600`, `700`, offline `.woff2`, `font-feature-settings: "zero" 1`, `font-variant-numeric: slashed-zero tabular-nums`) is mandatory for all equations, binary/hex strings, timers, HP/Shield readouts, and numpad inputs so `0` never collides with `O` and digits never jitter horizontally while counting down.

### Hierarchy
- **Display** (`Silkscreen` 700, `2rem`, line-height `1.15`, tracking `0.04em`): Title screen, Boss nameplates, and Debrief outcomes.
- **Headline** (`Silkscreen` 700, `1.25rem`, line-height `1.2`, tracking `0.03em`): Page headers, modal titles, and Codex section banners.
- **Title** (`Pixelify Sans` 700, `1.125rem`, line-height `1.25`, tracking `0.02em`): Class names, Sigil titles, and Pursuer entries.
- **Body** (`Pixelify Sans` 400, `0.9375rem`, line-height `1.4`, tracking `0.01em`): Passive rules, lore passages, and modal descriptions.
- **Label** (`Silkscreen` 400, `0.75rem`, line-height `1.2`, tracking `0.04em`): Buttons, status pills, realm tags, and bit-width badges (`4-BIT`, `8-BIT`, `HEX`).
- **Numeric** (`JetBrains Mono` 700, `1.5rem`, line-height `1.1`, tracking `0.02em`, slashed `0`): Active combat equation, countdown fuse, damage readouts, and input deck.

## Layout

- **Viewport Frame:** Strict `100dvh` non-scrolling application shell (`box-sizing: border-box`) with safe-area padding for mobile shells.
- **Arena Canvas:** `480x270` logical pixel resolution rendered with `image-rendering: pixelated` and `imageSmoothingEnabled = false`.
  - **Desktop (`>= 1024px`):** Dynamic integer-scaled cover-fill on non-16:9 screens with zero black sidebars; compact HUD flanking top and bottom around the centered combat stage.
  - **Portrait Mobile (`390x844`):** Tight `320x210` integer crop of the combat arena anchored at top, with Timeline, Equation Deck, and full-width Adaptive Numpad stacked cleanly below above the `visualViewport` safe area.
  - **Calibrated Landscape Mobile (`844x390`):** Strict 2-column combat cockpit—left `62%` houses the fixed-aspect `480x270` arena canvas, slim HUD, and equation strip; right `38%` houses the full-height adaptive numpad with `Skip` and `Reroll` pinned at opposite ends (`>= 48x48px` targets).
- **Spacing Rhythm:** `4px` pixel-grid base (`xs: 4px`, `sm: 8px`, `md: 12px`, `lg: 16px`, `xl: 24px`).
- **Pre-Run Briefing (3-Step Zero-Prose Wizard):**
  - *Step 1 — Class:* Filter tabs (`ALL`, `MELEE`, `RANGED`, `HYBRID`) over slim compact rows (`40x40` portrait, name, weapon icon, damage pip) paired with a live `480x270` torchlit pedestal (`150ms`-cooldown clickable poke, alternating Weapon A/B on Hybrids), Signature Passive rule, and `2x3` stat bars. Unowned Shop Hybrids render as dimmed locked rows (`UNLOCK IN SHOP` badge, previewable on the pedestal with poke disabled and without overriding the equipped owned class).
  - *Step 2 — Realm & Difficulty:* Side-by-side `OVERWORLD` and `NETHERCORE` cards featuring full animated 32-bit pixelated thumbnails driven by `biome_renderer.ts` via `MasterClock` (animating on hover and while selected, honoring `Particles` and `prefers-reduced-motion`), plus four Difficulty cards and one static `Enemy Stats 1.0x` note — zero prose descriptions and zero equation preview box.
  - *Step 3 — Edicts & Launch:* Scoped tabs (`ALL`, `GENERAL`, active realm) showing strictly General + active-realm Edicts as wax-seal toggles with `+10% RG` badge, green `Edict Upside` (`#5cd68d`) **vertically stacked double arrowheads** (two stacked upward arrowheads as inline pixel SVG) for the upside line, and red `Ember Crimson` (`#d93b48`) **vertically stacked double arrowheads** (two stacked downward arrowheads as inline pixel SVG) for the challenge line. `BEGIN ESCAPE` sits strictly on Step 3.

## Elevation & Depth

Mathinik v2 uses **stepped pixel bevels and flat tonal stone layering** rather than blurred CSS drop shadows. Depth is communicated through crisp `2px` pixel border steps: light steel highlight (`#47405c`) on top/left inner edges, dark obsidian ink (`#08070d`) on outer edges and bottom/right ledges, and hard `0 4px 0 #08070d` mechanical press offsets.

### Shadow Vocabulary
- **Stepped Bevel Frame** (`inset 2px 2px 0 #47405c, inset -2px -2px 0 #08070d, 0 0 0 2px #08070d`): Standard stone/iron panel, card, and modal container.
- **Hard Mechanical Lift** (`0 4px 0 #08070d`): Resting depth for clickable buttons and numpad keys; collapses to `0 1px 0 #08070d` with `translateY(3px)` on active press.
- **Arena Additive Bloom** (`lightBuf` clamped at `globalAlpha <= 0.72` with 2–3 quantized glow rings): Reserved strictly for canvas VFX, torchlight, and spell cores—never replicated with blurry UI CSS glows.

**The Weighted Iron Motion Rule.** UI panels, modals, and Timeline FLIP swaps transition with weighted medieval inertia (`cubic-bezier(0.22, 1, 0.36, 1)`), never bouncy elastic springs or abrupt unsmoothed snaps.

## Shapes

- **Structural Geometry (`0px` radius):** All panels, buttons, cards, modals, input wells, and numpad keys have sharp `0px` corners with stepped pixel bevel frames.
- **Circular Portrait Medallions (`9999px` radius):** Reserved exclusively for the circular HUD stat plates housing cached `64x64` integer pixel portraits rendered from live rigs (pulsing crimson-red when a Champion or Pinnacle is in Ultimate Charge).
- **Outline Discipline:** `1px` `#08070d` contour plus `1px` biome rim light on characters; `2px` black-reddish outline reserved strictly for Crit Bow arrow, Crit Throwing Dagger finisher, and Champion/Pinnacle Ultimate projectiles.

## Components

### Primary Button
Forged blood-iron action trigger for decisive commands (`BEGIN ESCAPE`, `CONFIRM`, `UNLOCK`).
- **Shape & Color:** `0px` radius, `Blood Deep` (`#7a1c28`) fill, `Parchment Ivory` (`#e9e2d0`) `Silkscreen` label, stepped `2px` bevel with `0 4px 0 #08070d` hard lift.
- **Padding:** `10px 18px` (`min-height: 44px` desktop, `>= 48px` mobile touch).
- **States:** Hover shifts to `Ember Crimson` (`#d93b48`); Focus renders a crisp `2px solid #e2b144` outer outline with `2px` offset; Active presses `translateY(3px)` with `0 1px 0 #08070d`; Disabled drops to `Catacomb Slate` fill with `Ash Muted` text and zero lift.

### Secondary Button
Wrought-slate utility control for navigation, Codex tabs, Redraw, and Pause actions.
- **Shape & Color:** `0px` radius, `Catacomb Slate` (`#16141f`) fill, `Parchment Ivory` (`#e9e2d0`) text, stepped `Iron Bevel` / `Ink Contour` border.
- **Padding:** `10px 16px`.
- **States:** Hover shifts fill to `Iron Bevel` (`#282436`) and text to `Runic Gold` (`#e2b144`); Focus uses `2px solid #e2b144`; Active compresses mechanical lift.

### Reliquary Panel & Draft Card
Stone-beveled container for Sigils (`[LONE]` / `[COVENANT]`), Major Relics, Edicts, and modals.
- **Shape & Color:** `0px` radius, `Catacomb Slate` (`#16141f`) interior, `16px` padding, stepped pixel bevel frame.
- **States:** Hover highlights border to `Runic Gold` (`#e2b144`) on selectable cards; selected/equipped state pins a crisp gold inner rule and inline status pill.

### Equation & Input Deck
High-contrast combat casting console showing the active expression, shrinking countdown fuse, and typed answer.
- **Shape & Color:** `0px` radius, `Obsidian Void` (`#0b0a10`) well, `JetBrains Mono` (`font-feature-settings: "zero" 1`), `12px 16px` padding.
- **States:** Normal border in `Steel Highlight`; `80-89%` elapsed Sparks Warning triggers ember crackle highlight; `90-100%` Danger Zone shifts border to `Ember Crimson`; `Heresy` / `Arch-Heresy` wraps frame in `Heresy Violet`; `Oracle's Halting Seal` triggers gold-violet rewind flash.

### Adaptive Numpad Key
Tactile grid key supporting Overworld digits, dynamic `.` key when `Fractured Scales` is active, and Nethercore binary/hex (`0-9`, `A-F`, backspace, submit).
- **Shape & Color:** `0px` radius, minimum `48x48px` touch target, `Catacomb Slate` (`#16141f`) fill, `JetBrains Mono` bold glyph, stepped bevel with `0 4px 0 #08070d` mechanical lift.
- **States:** Hover brightens to `Iron Bevel` with `Runic Gold` glyph (`cubic-bezier(0.22, 1, 0.36, 1)`); Active presses `translateY(3px)` with `0 1px 0 #08070d`.

### Over-Under FLIP Timeline Card
Horizontal turn-order index cards showing Hero and Pursuer action sequence without directional arrows.
- **Shape & Color:** `0px` radius stepped stone index card paired with unit silhouette badge and live `Tempo` readout; reorders smoothly via Over-Under FLIP swap (`cubic-bezier(0.22, 1, 0.36, 1)`).

### Circular Portrait Stat Plate
Compact combat HUD plate pairing a circular `64x64` integer-scaled live rig portrait with HP bar (plus `150ms` hold -> `300ms` pale-ivory ghost drain), Shield overlay, Guard pips (Milestones only), and inline status pills.
- **States:** Syncs opacity `1:1` with cinematic `11%` black bars (`320ms` transition); pulses crimson-red outer ring during Champion/Pinnacle Ultimate Charge.

## Do's and Don'ts

### Do:
- **Do** use `0px` corners with stepped `2px` pixel bevels on all cards, buttons, modals, and inputs (`#47405c` top/left highlight, `#08070d` ink outline).
- **Do** render every equation, timer, binary/hex value, and numeric readout in `JetBrains Mono` with `font-feature-settings: "zero" 1` and `tabular-nums`.
- **Do** keep `480x270` arena graphics integer-scaled (`image-rendering: pixelated`, `imageSmoothingEnabled = false`) and snap draw coordinates strictly via `snapPx()`.
- **Do** enforce `>= 48x48px` touch targets on mobile numpad keys and place `Skip` and `Reroll` at opposite ends of the control rail.
- **Do** use `aria-label` attributes and crisp inline pills for metadata and status explanations.
- **Do** keep player-facing UI copy concise and medieval, avoiding `()`, `/`, and `&` wherever clean wording exists.

### Don't:
- **Don't** apply soft rounded corners (`border-radius: 8px+`), glassmorphic `backdrop-filter` blur cards, or blurry ambient drop shadows to game UI chrome.
- **Don't** use raw Unicode emojis anywhere in `index.html` or `src/**` — render 32-bit pixel or SVG icons instead.
- **Don't** add native HTML `title="..."` hover tooltips or floating hover tooltip bubbles.
- **Don't** load Google Fonts or any external font/icon CDN at runtime — serve exclusively from `public/fonts/*.woff2`.
- **Don't** use fractional zoom on Milestone boss intros (`1.0x` integer pan + dark vignette only) or let impact flashes bleed over the `11%` jet-black letterbox bars.
- **Don't** introduce `Reduced` comfort tiers or SFX slider release test blips — keep comfort settings strict `ON` / `OFF` booleans.
