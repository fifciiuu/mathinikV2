# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Solo players sharpening mental arithmetic and computer-science bitwise/hex fluency through high-stakes dark-fantasy RPG combat, playing offline on desktop (browser or Tauri v2 desktop shell) and mobile devices (browser or Capacitor wrapper in portrait and landscape orientations).

## Product Purpose

Mathinik v2 ("Math as Blasphemy") is an offline-first 32-bit dark-fantasy medieval pixel RPG where solving timed mathematical expressions IS forbidden magic and martial execution. Playing as an accused heretic fleeing execution, the player battles 30 named pursuers across two distinct realms—Overworld (compact-chain mental arithmetic) and Nethercore (unsigned 4-bit/8-bit bitwise, binary, and hex logic)—culminating in Endless Chase (R31+). Defeated pursuers are incapacitated rather than killed, grounding the endless pursuit loop in the world's lore. Success means every equation feels like swinging a weapon under pressure, with instant deterministic feedback, crisp animation choreography, and deep build-crafting across 15 playable classes.

## Positioning

Unlike passive flashcard drills or thin quiz wrappers with tacked-on HP bars, Mathinik v2 binds mathematical speed and accuracy directly to a deterministic tactical combat engine: solve speed governs `Crit`, `Normal`, `Graze`, `Whiff`, and `Backlash` outcomes, drives Action-Value `Tempo` manipulation and `Guard` breaks on milestone bosses, triggers 6 priority-ordered DoT Fusions during `DOT_TICK`, and fuels 3-piece `[COVENANT]` Sigil synergies, 6 Major Relics, and 15 Edict mutators—all running 100% locally with zero backend or network requirement.

## Operating Context

- **Single-Bundle Packaging:** TypeScript + Vite SPA wrapped for Desktop via Tauri v2 and Mobile via Capacitor from one codebase.
- **Offline-First Persistence:** Versioned local IndexedDB (`mathinik_v2_db`, sibling `profile` and `activeRun` stores) with automatic corruption backup and silent in-memory fallback for restricted browsing modes. No cloud account, server database, or runtime CDN dependencies.
- **Play Contexts:** Native 60 Hz and 120 Hz desktop displays (keyboard + mouse), Portrait mobile (`390x844`), and Calibrated Landscape mobile (`844x390` two-column combat cockpit).
- **Session Interruption:** Turn-Boundary `Save & Quit` remains enabled at all times, resuming into exact combat state with a locked problem seed and a fresh solve clock. Wave victories atomically lock rolled Sigil drafts and pending Champion Relics to prevent refresh save-scumming.

## Capabilities and Constraints

- **Core Systems:** Pure deterministic TypeScript kernel (`src/core/`) strictly isolated from DOM, Canvas, Audio, and timers; single tick-driven `MasterClock` (`dt <= 50ms`); 10 Base Classes + 5 Shop Hybrids (unlocked via Runic Gold); 60 distinct Pursuers (30 Overworld, 30 Nethercore); 5-tab lazy Codex (`Classes`, `Pursuers`, `Reliquary`, `Afflictions`, `Formula Grimoire`); live `#devlab` (`?lab=1`) animation and combat bench.
- **Locked Medieval Dictionary:** Solve verdicts (`Crit`, `Normal`, `Graze`, `Whiff`, `Backlash`), bonus equations (`Heresy`, `Arch-Heresy`), posture and timeline (`Guard`, `Staggered`, `Combo`, `Tempo`), progression (`Sigils` split strictly into `[LONE]` and `[COVENANT]`, `Redraw`, `Edicts`, `Relics`, `Runic Gold`, Codex tab `Pursuers`), and Milestone ranks (Regular, `Titan` R5/R15/R25, `Champion` R10/R20, `Pinnacle` R30).
- **Explicit Permanent Cuts (Never Implement):** Honors/trophies, active-combat Scratchpad or Bit Ruler (converter belongs strictly in Codex `Formula Grimoire`), Run Seeds (`?seed=`), Leaderboards, JSON Save Export/Import, `Reduced` comfort tiers (strict `ON` / `OFF` booleans only), SFX slider release test blip, `snappy` vs `cinematic` pacing toggle, Philosopher class and Blunder Pressure, Ultra-Fast solves, 2/3 partial set bonuses, 6/7-piece megasets, historical figures, persistent floor decals, jump animations against tall bosses, and enemy "getting hit" barks.
- **Copy Constraints:** Avoid parentheses `()`, slashes `/`, and ampersands `&` in player-facing labels whenever clean wording exists; zero raw Unicode emojis; zero native browser `title="..."` hover tooltips.
- **Future Scope (Parked):** Stage 4 transport-agnostic WebSocket LAN PvP (`Pass 4B`) remains parked until Solo is complete; the core combat kernel preserves symmetric `Combatant` types and pure `dispatch(state, cmd)` reducers to keep that seam ready.

## Brand Commitments

- **Title & Identity:** Mathinik v2 — "Math as Blasphemy."
- **Tone & Voice:** Grim medieval dark-fantasy gravitas paired with concise, legible tactical wording—atmospheric without verbose filler or AI-slop clichés.
- **Locked Aesthetic Reference:** High-contrast 32-bit dark-fantasy pixel RPG craft (*Dead Cells* and *Blasphemous* contrast) using locally bundled offline pixel and monospace typography (`Silkscreen`, `Pixelify Sans`, `JetBrains Mono` with slashed `0`).

## Evidence on Hand

- Frozen master specification: `MATHINIK_V2_SPEC.md` (v2.3)
- Frozen numeric catalog and balance tables: `docs/CATALOG_NUMBERS.md`
- Machine-readable route and system map: `FEATURE_MAP.json`
- Offline bundled fonts: `public/fonts/*.woff2`
- Versioned IndexedDB persistence layer and test suite: `src/storage/save_service.ts`, `tests/save.test.ts`
- AST-enforced engineering guardrails: `scripts/check-guardrails.mjs`
- **Not on hand (do not fabricate):** External user testimonials, live telemetry benchmarks, pricing tiers, or app-store deployment claims.

## Product Principles

1. **Speed and Accuracy Are Combat Verbs:** Every mathematical decision must translate cleanly and deterministically into tactical impact—never obscured by arbitrary RNG or sluggish UI.
2. **Difficulty Means Depth, Not Tedium:** Overworld scales via brisk compact-digit chains rather than tedious multi-digit slogs; Nethercore scales via clean unsigned 4-bit and 8-bit bitwise logic.
3. **Zero-Friction Offline Reliability:** Every font, sprite, sound, and save record runs locally with deterministic recovery from corruption or restricted storage modes.
4. **Honest Stakes Without Cheap Punishment:** Generous `+100ms` submission grace, panic-mash input sanitization, and always-available Turn-Boundary Save & Quit respect the player's focus while preserving anti-scum integrity.
5. **Single Source of Truth:** Pure core reducers, numeric catalog tables, and `.act` ActionScripts govern gameplay, balance simulation, and `#devlab` inspection identically.

## Accessibility & Inclusion

- **Strict Binary Comfort Controls:** `screenShake`, `impactFlash`, and `particles` expose clean `ON` / `OFF` toggles (never ambiguous partial tiers).
- **Numeric Disambiguation:** All equations, timers, and numeric inputs render in `JetBrains Mono` with slashed zero (`font-feature-settings: "zero" 1`) and tabular numerals to prevent `0`/`O` and `1`/`I` confusion.
- **Touch and Keyboard Ergonomics:** Adaptive on-screen numpad with `>= 48x48px` hit targets, opposite-end `Skip` and `Reroll` placement to prevent mis-taps, context-aware input sanitization, and `+100ms` deadline grace.
- **Tooltip and Assistive Hygiene:** Native `title="..."` attributes are prohibited; interactive controls use explicit `aria-label` attributes and inline status pills.
