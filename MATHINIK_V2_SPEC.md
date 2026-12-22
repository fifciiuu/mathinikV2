# MATHINIK v2 — Master Technical & Design Specification (v2.5 — FROZEN)

> **Execution Protocol:** Execute strictly **ONE Pass (or Sub-Pass) per fresh chat**. Read `[ALL PASSES]`, `FEATURE_MAP.json`, and only the active pass section (plus `docs/CATALOG_NUMBERS.md` when working on data, combat, or balance). Never advance until every verification gate and required verification artifact for the current pass is 100% green. Never weaken a test or guardrail to pass CI.

---

## 1. Product Identity, Lore & Engineering Invariants `[ALL PASSES]`

- **Core Premise ("Math as Blasphemy"):** A 32-bit dark-fantasy medieval pixel RPG (*Dead Cells* / *Blasphemous* contrast) where solving math IS forbidden magic and combat. You are an accused heretic escaping execution. Defeated pursuers are incapacitated rather than killed, explaining why all 30 pursue you again in Endless Chase.
- **Stack & Packaging:** TypeScript + Vite SPA wrapped by **Tauri v2** (Desktop) and **Capacitor** (Mobile) from one bundle. Offline-first **IndexedDB** persistence (`mathinik_v2_db`). Zero Flask, SQLite, or static build rewriters for Solo.
- **Installed Skills & Tooling (Committed on `main`):** `pixelfx`, `plinkfx`, `impeccable`, `no-ai-slop`, `hallmark`, custom `.agent/skills/mathinik-craft/SKILL.md`, `vitest`, `fast-check`, and local `playwright` Chromium (`npm run qa:visual`).
- **Production-Grade Guardrails & Engineering Hygiene:**
  - **Codebase as a Garden (Zero Bad Precedent):** Never copy an existing hack or banned pattern—fix root causes immediately.
  - **AST-Verified Boundary & API Confinement:** `scripts/check-guardrails.mjs` uses the installed `typescript` compiler API (`ts.createSourceFile`) to walk real AST nodes (zero fragile regex false positives). Never call `innerHTML`/`outerHTML`/`insertAdjacentHTML`, `localStorage`/`sessionStorage`, raw `AudioContext`/`createOscillator`/`createBuffer`, or raw `setTimeout`/`setInterval` in product modules. Route exclusively through `SaveService`, `AudioDirector`, `MasterClock` (fed by `clock_driver.ts`), and safe DOM builders (`document.createElement` + `textContent`).
  - **99% Comment Ban & Zero Unsolicited Markdown:** Never create unsolicited `.md` files outside `docs/` and never edit `.agent/skills/*` unless explicitly asked. Never write "what" comments, refactor changelog comments (`// previously ...`), or excuse/workaround comments (`TODO`, `FIXME`, `HACK`, `workaround`, `fine for now`). Keep only ~1% surgical notes for non-obvious math constants or draw-snap invariants. Convert every repeated mistake into an AST lint rule or Vitest/`fast-check` assertion.
  - **Context & Custom CLIs First:** Read `FEATURE_MAP.json` before searching the repo, and keep it updated whenever routes, flags, or major systems change. Use project CLIs (`npm run check`, `npm run sim:balance`, `npm run qa:visual`, `node scripts/export-fsm-chart.mjs`).
  - **Verification Artifacts Over Diff Reading:** Every pass must present concrete verification artifacts (`npm run check` output, `docs/battle_fsm.mmd`, `sim:balance` tables, `#devlab` contact sheets, or multi-viewport Playwright screenshots + chaos-pass logs).
  - **Strict TypeScript:** `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`. Keep executable logic/render files `<= 450–650` lines; pure content catalogs may run `1,000–1,500` lines split cleanly by realm stage.
- **Visual & Copy Hygiene:**
  - **Zero Raw Unicode Emojis & Zero Native Tooltips:** Use 32-bit pixel/SVG icons everywhere. Ban `title="..."` and floating hover tooltip bubbles; use `aria-label` and inline pills.
  - **Soft UI Copy Hygiene:** Avoid parentheses `()`, slashes `/`, and ampersands `&` in player-facing labels whenever clean wording exists (e.g., `SPACE TO SKIP`, mixer labels `Master`, `Music`, `SFX`, Codex tab `Reliquary`).
  - **Locked Medieval Dictionary:**
    - Solve outcomes: `Crit`, `Normal`, `Graze` (weak correct), `Whiff` (safe wrong), `Backlash` (danger wrong or timeout).
    - Bonus equations: `Heresy` / `Arch-Heresy`.
    - Posture & Timeline: `Guard` / `Staggered`, `Combo` (`x5`), `Tempo`.
    - Progression: `Sigils` split strictly into `[LONE]` (standalone) and `[COVENANT]` (3-piece set); `Redraw` (draft shuffle); `Edicts` (mutators); `Relics`; `Runic Gold`; Codex tab `Pursuers`.
    - Milestone Ranks: Regular -> `Titan` (R5, R15, R25) -> `Champion` (R10, R20) -> `Pinnacle` (R30).
  - **Explicit Cuts (Never Implement):** Honors/trophies, active combat Scratchpad/Bit Ruler (formula converter lives strictly in Codex `Formula Grimoire`), Run Seeds (`?seed=`), Leaderboards, JSON Save Export/Import, `Reduced` toggle tiers (strict `ON` / `OFF` only), SFX slider release test blip, `snappy` vs `cinematic` pacing toggle, Philosopher class & Blunder Pressure, Ultra-Fast solves, 2/3 partial set bonuses, 6/7-piece megasets, historical figures, persistent floor decals, jump animations against tall bosses, and "getting hit" enemy barks.

---

## 2. Target Repository Architecture `[ALL PASSES]`

```text
mathinikV2/
├── MATHINIK_V2_SPEC.md
├── FEATURE_MAP.json                  # Machine-readable route, flag & user-flow map
├── scripts/
│   ├── check-guardrails.mjs          # TypeScript AST boundary & hygiene linter
│   ├── export-fsm-chart.mjs          # Exports & checks docs/battle_fsm.mmd from BATTLE_FSM_TRANSITIONS
│   ├── sim-balance.mjs               # Headless Monte Carlo balance CLI (npm run sim:balance)
│   └── qa-visual.mjs                 # Local Playwright multi-viewport + UI chaos QA (npm run qa:visual)
├── docs/
│   ├── CATALOG_NUMBERS.md            # Frozen numeric source of truth (Classes, Sigils, Edicts, Relics, Curves)
│   └── battle_fsm.mmd                # Auto-generated FSM state chart
├── public/
│   └── fonts/                        # Offline-bundled pixel display + JetBrains Mono (slashed 0) .woff2
├── src/
│   ├── core/                         # 100% PURE TS (ZERO DOM, Canvas, Audio, window, setTimeout, rAF, Math.random)
│   │   ├── rng.ts                    # Mulberry32 SeededRng
│   │   ├── types.ts                  # Combatant, CombatCommand, CombatEvent, TurnResolution, ActiveRunState
│   │   ├── math/
│   │   │   ├── math_engine.ts        # Overworld compact-chain & Nethercore generators, 15 Edicts, 24-entry dedup
│   │   │   ├── sanitizer.ts          # Context-aware panic-mash sanitizer & exact decimal/unsigned parser
│   │   │   └── evaluator.ts          # Solve windows, +100ms grace, Graze/Normal/Crit multipliers
│   │   ├── timing/
│   │   │   ├── master_clock.ts       # Pure tick-driven clock (clock.step(nowMs), dt <= 50ms, hitstop, abort tokens)
│   │   │   └── action_schema.ts      # Typed ActionScript (.act) schema & validator
│   │   ├── combat/
│   │   │   ├── fsm.ts                # Explicit Battle FSM + BATTLE_FSM_TRANSITIONS
│   │   │   ├── damage.ts             # Damage stack, hyperbolic mitigation, multi-hit exact remainder split
│   │   │   ├── statuses.ts           # 25 statuses, DOT_TICK 6-fusion priority loop, Torpor, Grievous, Crit Buffs
│   │   │   ├── tempo.ts              # Tempo AV math, +30% Crit advance, 2-turn soft cap, tie-breaks
│   │   │   ├── combat_engine.ts      # Pure reducer: dispatch(state, cmd) -> { nextState, events }
│   │   │   └── enemy_ai.ts           # Anti-repeat 3–4 move pool + 4th-turn (3rd in Desperation) Ultimate Charge
│   │   └── progression/
│   │       ├── sigil_draft.ts        # 3-pick-1, 4/6 Covenant cap, Redraws, empty-pool checker
│   │       ├── economy.ts            # Runic Gold payouts, Shop purchases, Endless R31 sawtooth
│   │       └── analytics.ts          # Dual-realm Trial Ledger & explicit 0% accuracy calculation
│   ├── data/
│   │   ├── classes.ts                # 10 Base Classes + 5 Shop Hybrids (350–1,500 RG)
│   │   ├── weapons.ts                # 5v5 weapon definitions (incl. Gauntlets) & .act ActionScripts
│   │   ├── sigils.ts                 # 12 Universal 3-Piece Covenants (36 cards) + 42 [LONE] Sigils
│   │   ├── edicts.ts                 # 15 Edicts (5 General, 5 Overworld, 5 Nethercore)
│   │   ├── relics.ts                 # 6 Major Relics
│   │   ├── statuses.ts               # 25 Status & Fusion visual/rule metadata
│   │   ├── biomes.ts                 # 8 animated biome palettes, parallax configs & stair vectors
│   │   └── enemies/
│   │       ├── scaling_curves.ts     # Canonical Round 1–30 HP/ATK/DEF/RES/SPD curves + archetype stubs
│   │       ├── move_primitives.ts    # Shared remixed regular move library
│   │       ├── overworld_s1.ts       # R1–10 (incl. Warden Malakor & Executioner Vane)
│   │       ├── overworld_s2.ts       # R11–20 (incl. Captain Seraphine & Lord Commander Aldric)
│   │       ├── overworld_s3.ts       # R21–30 (incl. Confessor Morvath & Grand Inquisitor Aurelius)
│   │       ├── nethercore_s1.ts      # R1–10 (incl. Archivist Vesper & Magister Voltaris)
│   │       ├── nethercore_s2.ts      # R11–20 (incl. Mistress Carmilla & Arch-Construct Malphas)
│   │       └── nethercore_s3.ts      # R21–30 (incl. Censor Noctis & High Thaumaturge Vaelor)
│   ├── storage/
│   │   └── save_service.ts           # Versioned IndexedDB (profile + activeRun, corruption backup, memory fallback)
│   ├── presentation/
│   │   ├── clock_driver.ts           # Browser requestAnimationFrame + visibilitychange driver feeding MasterClock
│   │   ├── render/
│   │   │   ├── viewport_layout.ts    # Adaptive 480–640x270 overscan layout, 480-centered projection & snapPx()
│   │   │   ├── compositor.ts         # Dynamic 480–640x270 colorBuf + <=0.72 lightBuf, snapPx(), pixelated scaling
│   │   │   ├── skeletons.ts          # 5 base skeletons, sockets, 12 FPS idle/cloth, universal pose blend
│   │   │   ├── weapon_renderer.ts    # Detached hand/holster weapons (incl. Gauntlets), upward aim, 2px Crit outlines
│   │   │   ├── portrait_cache.ts     # Auto-rendered 64x64 integer pixel portraits from live rigs
│   │   │   ├── biome_renderer.ts     # Cached parallax corridors, offscreen stairs, intro/outro scenes
│   │   │   └── pools.ts              # 3 priority-tiered pools (128 ambient, 384 combatFx, 32 floater)
│   │   ├── vfx/
│   │   │   ├── pixelfx_bridge.ts     # Direct pixelfx recipes + slash/projectile/impact/shield/gold-aura/Halting Seal
│   │   │   ├── fusion_vfx.ts         # Parameterized FusionCollisionVfx (all 6 DoT fusions)
│   │   │   └── buff_ascension_vfx.ts # Parameterized BuffAscensionVfx (1 pillar + N orbiting shards)
│   │   ├── battle/
│   │   │   ├── choreographer.ts      # MasterClock runner driving FSM, Impact Gates & Last Rites split
│   │   │   └── battle_renderer.ts    # Unified Z-order live renderer (shared 1:1 with #devlab)
│   │   └── audio/
│   │       ├── audio_director.ts     # Shared DynamicsCompressorNode, plinkfx, -4 dB ducking, 3 channels
│   │       └── medieval_bgm.ts       # 32–64 bar modal compositions (Lute/Brass/Dark Organ/Bells/Boss)
│   ├── ui/
│   │   ├── scene_router.ts           # Persistent #scene-curtain, navToken, MasterClock 2.5s watchdog
│   │   ├── timeline_flip.ts          # LASS Studio Over-Under Index Card FLIP Swap (horizontal, no arrows)
│   │   ├── input_deck.ts             # Auto-focus, panic sanitizer, adaptive numpad, visualViewport tracker
│   │   ├── modals.ts                 # Pause (live timer + Chronicle + Save & Quit), Settings, Sigil Draft, Relic
│   │   └── pages/
│   │       ├── home_page.ts
│   │       ├── briefing_page.ts
│   │       ├── battle_page.ts
│   │       ├── debrief_page.ts
│   │       ├── shop_page.ts
│   │       └── codex_page.ts
│   ├── dev/
│   │   └── dev_lab.ts                # Full-screen #devlab (?lab=1) executing 100% live combat modules
│   └── styles/
│       ├── tokens.css                # Offline @font-face, 32-bit gothic palette, 5 verdict colors, 3 cursors
│       ├── layout.css                # 100dvh frame, Desktop/Portrait/Calibrated Landscape 844x390 grids
│       ├── components.css            # Stepped pixel bevels, modals, smooth medieval transitions, FLIP swap
│       ├── battle_hud.css            # Circular portraits, Timeline, 11% black bars, HUD opacity sync, numpad
│       └── menus.css                 # Campfire Home, 3-step Briefing, Shop pedestal, 5-tab Codex
└── tests/
    ├── save.test.ts                  # IndexedDB schema, corruption backup & memory fallback tests
    ├── math.test.ts                  # 1,000+ seeded tests + fast-check fuzzing
    ├── timing.test.ts                # MasterClock & ActionScript integrity tests
    ├── combat.test.ts                # Combat invariants, DOT_TICK fusions, Last Rites, Covenant caps, <1ms perf
    └── catalog.test.ts               # 60-pursuer dialogue uniqueness & schema validation
```

---

## 3. Master Bite-Sized Pass Map `[ALL PASSES]`

| Stage | Pass ID | Exact Scope (1 Pass = 1 Fresh Chat) |
| :--- | :--- | :--- |
| **Foundation** | Pass 0 | Strict TS, `fast-check`, AST `check-guardrails.mjs`, `FEATURE_MAP.json`, offline `.woff2` fonts, `SaveService`, `/impeccable init` |
| **Core Kernel** | Pass 1A | Pure Math Engine (compact-chain Overworld + unsigned Nethercore), Sanitizer, Evaluator + 1,000-seed `fast-check` tests |
| | Pass 1B | Pure tick-driven `MasterClock` + `clock_driver.ts` + typed `ActionScript` (`.act`) schema & registry validator + `tests/timing.test.ts` |
| | Pass 1C | Pure Combat Kernel (`dispatch` reducer, Battle FSM + `export-fsm-chart.mjs`, Damage, `DOT_TICK` 25 Statuses/6 Fusions, Tempo, Hybrid `AABB` swap, Enemy AI) |
| | Pass 1D | Progression (`sigil_draft`, `economy`, `analytics`), full data catalogs from `docs/CATALOG_NUMBERS.md`, enemy scaling curves + `npm run sim:balance` |
| **32-Bit Engine** | Pass 2A | Dual-buffer `480×270` Compositor, `snapPx()`, 3 Priority Pools, 5 Base Articulated Skeletons + `#devlab` skeleton bench |
| | Pass 2B-1 | 5 Melee Weapon Kits (`Sword`, `2H Axe`, `Greatsword`, `Spear`, `Gauntlets`) + flinches, ghost dodge, collapse in `#devlab` |
| | Pass 2B-2 | 5 Ranged Weapon Kits (`Wand`, `Tome`, `Bow`, `Throwing Daggers`, `Astral Orb`) + upward boss aim + `2px` outlines in `#devlab` |
| | Pass 2C | Signature VFX: Silver Block / Shield Break / Golden Ward / `Last Rites` split, `FusionCollisionVfx`, `BuffAscensionVfx`, Guard Break, 10-Hit Singularity, `Oracle's Halting Seal` rewind VFX, `64×64` Portrait Cache |
| | Pass 2D | All 8 Biomes, Corridors, Offscreen Stairs, Weaponless R1 Intros, `3.6s` Boss Intros (`1.0×` pan+vignette), `AudioDirector` + `medieval_bgm.ts` |
| | Pass 2E-1..3 | 15 Hero Visual Silhouettes & Spammable Pokes (**5 heroes/pass**: `2E-1` Melee Base, `2E-2` Ranged Base, `2E-3` 5 Hybrids — or 1 hero/chat for extra tuning) |
| **UI & Content** | Pass 3A | Modular CSS (`tokens`/`layout`/`components`/`menus`), Offline Fonts, 3 Pixel Cursors, `SceneRouter`, Home, 3-Step Briefing, Settings |
| | Pass 3B | Battle Arena HUD (Desktop, Portrait `390×844`, Calibrated Landscape `844×390`), LASS FLIP Timeline, Input Deck, Adaptive Numpad, Pause/Draft/Relic Modals, Debrief & Trial Ledger |
| | Pass 3C | Shop (live pedestal + alternating Hybrid pokes) + 5-Tab Lazy Codex (`Classes`, `Pursuers`, `Reliquary`, `Afflictions`, `Formula Grimoire`) |
| | Pass 3D-R1..R12 | **48 Regular Pursuers — 4 Regulars per pass** (R1–R4, R6–R9 per stage across 6 stages, `no-ai-slop` active) |
| | Pass 3D-B1..B12 | **12 Milestone Bosses — 1 Boss per pass** (R5, R10, R15, R20, R25, R30 per realm, bespoke `.act` Ultimates + `#devlab` visual sign-off) |
| **Ship & PvP** | Pass 4A | `/impeccable critique` + `polish`, `hallmark`, Playwright multi-viewport + 60-action chaos QA, gzip budget, Tauri v2 + Capacitor |
| | Pass 4B | Stage 4 Transport-Agnostic WebSocket LAN PvP (parked until Solo is spotless) |

---

## 4. Pass 0 — Guardrails, AST Linter, Offline Fonts, Save Schema & Design Init `[PASS 0]`

1. **Dependencies & Strict TSConfig:**
   - Install `fast-check` (`npm install -D fast-check`).
   - Update `tsconfig.json` with `"strict": true`, `"noUncheckedIndexedAccess": true`, `"exactOptionalPropertyTypes": true`.
   - Remove Vite starter clutter (`src/counter.ts`, `src/assets/hero.png`, `src/assets/typescript.svg`, `src/assets/vite.svg`).
2. **Offline Pixel Font Pair (`public/fonts/`):**
   - Bundle open-license `.woff2` files locally in `public/fonts/` (zero runtime Google Fonts/CDN calls): **Silkscreen** or **Pixelify Sans** for gothic-pixel headers/UI + **JetBrains Mono** (configured with `font-feature-settings: "zero" 1` for slashed `0`) strictly for equations, timers, and numeric input.
3. **AST-Powered Guardrail Script (`scripts/check-guardrails.mjs` -> `npm run check:guardrails`):**
   Use the installed `typescript` compiler API (`ts.createSourceFile`) to inspect actual AST nodes—printing an **instructive agent-facing fix message** on every violation:
   - Ban `src/core/**` from importing `src/presentation/**`, `src/ui/**`, or `src/storage/**`, and ban `window`, `document`, `setTimeout`, `setInterval`, `requestAnimationFrame`, and `Math.random` inside `src/core/**` (*"Use `SeededRng`, pure `clock.step(nowMs)`, or emit a `CombatEvent`"*).
   - Ban `setTimeout` and `setInterval` across all `src/**` product modules (*"Schedule through `MasterClock` or `ActionScript`"*).
   - Ban `Math.round(` across `src/presentation/**` (*"Keep floats in simulation; use `snapPx(pos)` from `compositor.ts` strictly at final draw calls"*). (`Math.round(` remains permitted in `src/core/` integer RPG damage/economy math.)
   - Ban `innerHTML`, `outerHTML`, and `insertAdjacentHTML` across `src/**` (*"Build DOM via `document.createElement` + `textContent`"*).
   - Ban `localStorage` and `sessionStorage` across `src/**` (*"Persist exclusively through `SaveService`"*).
   - Ban direct `AudioContext`, `createOscillator`, and `createBuffer` calls outside `src/presentation/audio/` (*"Route SFX through `AudioDirector` or `plinkfx`"*), and ban `createBuffer(` inside `play*()` methods (*"Pre-allocate shared noise buffers at init"*).
   - Ban excuse/changelog comments (`TODO`, `FIXME`, `HACK`, `workaround`, `fine for now`, `previously used`) and unsolicited root `.md` files outside `MATHINIK_V2_SPEC.md`, `PRODUCT.md`, `DESIGN.md`, `README.md`, and `docs/`.
   - Ban raw Unicode pictographic emojis (`/\p{Extended_Pictographic}/u`) and native `title=` attributes across `index.html` and `src/**`.
   - Verify `docs/battle_fsm.mmd` matches `BATTLE_FSM_TRANSITIONS` (`node scripts/export-fsm-chart.mjs --check`) automatically once `src/core/combat/fsm.ts` exists (Pass 1C+), skipping cleanly during Passes 0–1B.
   - Wire unified scripts in `package.json`: `"check:guardrails": "node scripts/check-guardrails.mjs"` and `"check": "npx tsc --noEmit && node scripts/check-guardrails.mjs && npx vitest run"`.
4. **Machine-Readable `FEATURE_MAP.json`:** Map every route (`home`, `briefing`, `battle`, `debrief`, `shop`, `codex`, `devlab`), query flag (`?lab=1`), and core user flow to exact entry files.
5. **IndexedDB `SaveService` (`src/storage/save_service.ts`):**
   - `mathinik_v2_db` (`schemaVersion: 1`) with 2 sibling object stores:
     - `profile`: defaults to `username: "Heretic"`, `runicGold: 0`, all 10 Base Classes in `unlockedClassIds`, `seenIntroOverworld: false`, `seenIntroNethercore: false`, `seenBossIntros: {}`, `encounteredEnemies: []`, `vanquishedEnemies: []`, `lastLoadout: { classId: "vagrant_bladesman", realm: "OVERWORLD", difficulty: "MEDIUM", edictIds: [] }`, `settings` (normalized `0.0–1.0` floats for `master`, `music`, `sfx` + mutes; strict `boolean` `ON`/`OFF` toggles for `screenShake`, `impactFlash`, `particles`), and accumulated lifetime `stats`.
     - `activeRun`: atomic snapshot saved (a) on wave defeat (locking exact 3 rolled Sigils, `remainingRedraws`, pending Champion Relic — zero refresh save-scumming), (b) on post-Draft corridor entry, and (c) on **Turn-Boundary Save & Quit** (preserving exact battle turn, HP, Shield, Guard, Combo, active statuses, `rngState`, `activeVerbs`, and locked problem seed; resumes with a fresh solve clock and Save & Quit stays enabled at all times). Deleted immediately on Defeat or Escape Conclude.
   - Corruption & Private-Mode Safety: if a stored record fails schema validation, back up the raw blob under a timestamped backup key and return clean defaults. If IndexedDB is unavailable, fall back strictly to an in-memory session store + non-blocking status flag (never `localStorage`).
6. **Impeccable Design Foundation:** Run `/impeccable init` to generate `PRODUCT.md` and `DESIGN.md` locked to our 32-bit dark-fantasy medieval aesthetic (*Dead Cells* / *Blasphemous* contrast, stepped pixel bevels, zero rounded SaaS slop, zero raw emojis).

**Pass 0 Verification Gate & Artifacts:** Present `npm run check` passing with 0 errors (including `tests/save.test.ts` testing schema validation, corruption backup, and memory fallback), bundled `public/fonts/*.woff2`, `FEATURE_MAP.json`, and generated `PRODUCT.md` + `DESIGN.md`.

---

## 5. Pass 1A — Pure Math Engine & Sanitizer `[PASS 1A]`

### A. Realm Rules & Timers (`math_engine.ts`)
- **Typed Request API:** `generateProblem(req: ProblemRequest)` (never positional arguments).
- **Overworld (Arithmetic — Compact Digits, Longer Chains):** Base `15s` (`20s` Heresy).
  - **Core Difficulty Philosophy:** Escalate via **more short, crisp chained calculations** rather than tedious multi-digit mental arithmetic (exact bounds in `docs/CATALOG_NUMBERS.md`).
  - Strictly positive integer operands (`>= 1`) and strictly non-negative (`>= 0`) **every intermediate step AND final answer** (evaluating left-to-right / PEMDAS cleanly).
  - Split subtraction chains cleanly so every intermediate prefix stays `>= 0` (e.g., `HARD_CHAIN_ADD` `a + b + c`, `HARD_CHAIN_SUB` `a + b - c` enforcing `a + b >= c`, and 4-term Nightmare chains guaranteeing non-negative sub-steps).
  - `Fractured Scales` (Decimals): Overworld-scoped; strictly terminating decimals (`/2`, `/4`, `/5` or exact tenths scaled to tier, never downgrading Nightmare/Heresy complexity); `+10s` added **once** only; exact float comparison `Math.abs(parsed - exact) < 1e-9`.
  - `Ciphered Ledger` (Missing-Number Algebra): `20%` chance of `a + ? = c`, `a - ? = c`, `a × ? = c`, or `? ÷ b = c` with strictly positive integer operands and strictly positive integer `?` answer (zero ambiguous `0 × ? = 0`).
- **Nethercore (Bitwise / Binary / Hex):** Base `25s` (`30s` Heresy).
  - Strictly unsigned `4-BIT` (Easy/Medium) and `8-BIT` (Hard/Nightmare) explicitly tagged (`4-BIT`, `8-BIT`, `HEX`, `DEC`) with nibble grouping (`1011 0101`). Exact pools in `docs/CATALOG_NUMBERS.md`.
  - Remove `TWOS_COMP` completely. Expand 2-digit hex to full `0x10–0xFF`. Add unsigned `BIT_NOT` (`~a & 0xF` / `~a & 0xFF`).
  - `Runic Veil` hides **both** nibble spacing AND the bit-width/base badge.
  - `Deep Congruence` enables double-digit composite moduli across all difficulties (including Easy).
  - Binary inputs never accept decimal equivalents; dynamic input ceiling `>= 12` chars.
- **Multiple Math Edicts Stacking:** Roll mutually exclusive special twist per equation (`20%` *Ciphered Ledger*, `40%` *Fractured Scales*, else `+1` chained operand / compound bitwise op from *Trial of Chains*).
- **Heresy & Anti-Trivial Guard:** `12%` base (`8%` Easy, no back-to-back random Heresies), **100% guaranteed** (with full `+5s` buffer + tier upgrade) whenever a Champion or Pinnacle is in their 1-turn Ultimate Charge stance. Reject operands `0`, `1`, multiples of `10`, repdigits (`11`/`22`/`33`), `a ÷ a`, `a - a`, `x % y === 0`, and binary `0`/`1`/`0000`. Tier-matched deterministic fallbacks.
- **24-Entry Graceful Deduplication:** Run-wide 24-entry `historyBuffer` with sorted commutative keys (`ADD`, `MUL`, `AND`, `OR`, `XOR`). Try up to 20 candidates; if pool saturates, pick the **least-recently-seen** valid problem (never repeating the immediate previous turn and never hanging).

### B. Panic-Mash Sanitizer & Solve Windows (`sanitizer.ts`, `evaluator.ts`)
- **Context-Aware Sanitizer:**
  - *Overworld Integer:* Keep `0–9`; strip leading zeros preserving `"0"` via `cleaned.replace(/^0+(?=\d)/, "")`.
  - *Overworld Decimal:* Keep `0–9` and strictly the **first `.`** (`".5"` -> `"0.5"`, `"1.50"` -> `"1.5"`, `"."` -> invalid).
  - *Nethercore Binary:* Strip optional `0b`/`0B` prefix, keep `0–1`, strip leading zeros preserving `"0"`.
  - *Nethercore Hex:* Strip optional `0x`/`0X` prefix, keep `0–9` & `A–F`, uppercase, strip leading zeros preserving `"0"`.
- **Solve Windows & `+100ms` Grace:**
  - `remainingRatio = Math.max(0, 1 - elapsed / timeLimit)`.
  - Accept valid answers up to `elapsed <= timeLimit + 0.10` (human grace clamps to `Graze` at `0.10×`).
  - **Crit:** `remainingRatio >= effectiveFastThreshold` (default `0.70` = `0–30%` elapsed; `Iron Inquisitor` scales relative `30% -> 18%` = `0.82`; `Nightblade Calculist` widens `+3%` = `0.67`). `solveMult = 1.5`, `+30%` Tempo advance.
  - **Normal:** `0.10 < remainingRatio < effectiveFastThreshold`. Linear `solveMult = 1.0 + 0.25 * ((remainingRatio - 0.10) / (effectiveFastThreshold - 0.10))`.
  - **Sparks Warning:** `80–89%` elapsed (visual sparks + subtle crackle SFX only; still Normal solve).
  - **Danger Zone (`90–100%` elapsed, `remainingRatio <= 0.10`):** Correct = **`Graze`** (`solveMult = 0.10 + 0.70 * (remainingRatio / 0.10)`, preserves Combo, `-1` Agility, deals `17` Guard damage, still triggers on-solve class passives); Wrong or Timeout = **`Backlash`** (self-damage + halves Agility + resets Combo).
  - **Safe Wrong (`0–89%` elapsed):** **`Whiff`** (`0` recoil, halves Combo `floor(combo / 2)`, halves Agility `floor(agi / 2)`).
  - **Separate `heresyMult`:** `1.5×` (Heresy) / `2.0×` (Arch-Heresy) stays strictly separate from `solveMult`. Under `Measured Tempo`, Crit flattens **only** `solveMult -> 1.0×` while preserving `heresyMult`, `+30%` Tempo advance, `51` Guard crack, Crit Buff rolls, and Class Crit passives.

**Pass 1A Verification Gate & Artifacts:** Present `npm run check` passing with `tests/math.test.ts` + `fast-check` running 1,000+ seeded generations per realm × difficulty × Edict combo asserting zero negative operands/intermediates/answers, compact-digit chain compliance, exact decimal/unsigned-bitwise grading, `"0"` preservation, and zero dedup hangs.

---

## 6. Pass 1B — Pure `MasterClock`, `clock_driver.ts` & `.act` `ActionScript` Registry `[PASS 1B]`

- **Pure Tick-Driven `MasterClock` (`src/core/timing/master_clock.ts`):**
  - 100% pure TypeScript with **zero** `window`, `document`, or `requestAnimationFrame` references. Advances solely via `clock.step(nowMs: number)` (clamping `dt <= 50ms`) so Vitest tests run deterministically with synthetic timestamps and native **60 Hz and 120 Hz** displays behave identically (zero hardcoded `16.67ms` frames).
  - Selective hitstop freeze: freezes rig poses, projectile travel, and corridor scroll while letting camera shake and contact sparks vibrate at display Hz.
  - Monotonic `motionToken` + cleanup subscriptions on every phase transition.
  - **Pause & Background State Machine:** Opening Pause during `PLAYER_TURN` keeps the equation timer ticking live; Pause during any other state freezes `MasterClock` instantly with zero `dt` jump on resume. On `onVisibilityChange(hidden, nowMs)`, keep `PLAYER_TURN` timer honest via wall-clock delta and auto-pause cleanly the instant `PLAYER_TURN` ends.
- **Browser Clock Driver (`src/presentation/clock_driver.ts`):**
  - Thin presentation-layer wrapper owning the single `requestAnimationFrame` loop, `document.visibilitychange`, and Capacitor `appStateChange` hooks, feeding `performance.now()` timestamps into `MasterClock.step(nowMs)`.
- **`ActionScript` Schema (`src/core/timing/action_schema.ts`):**
  - Single source of truth per move: `{ id, windupMs, dashMs, activeMs, recoveryMs, isContinuousRanged, hits: [{ t, freezeMs, shakePx, impactFlash, dmgWeight, vfxId, sfxId }] }`.
  - Provide typed registry validator enforcing `sum(dmgWeight) === 1.0` (within `1e-6`), `0 <= hit.t <= activeMs`, and valid `vfxId`/`sfxId` union keys.

**Pass 1B Verification Gate & Artifacts:** Present `npm run check` green with `tests/timing.test.ts` proving `dt <= 50ms` clamp, selective hitstop, zero-drift pause/resume, tab-hide wall-clock handoff, and `ActionScript` schema validation.

---

## 7. Pass 1C — Pure Combat Kernel, FSM & Unified `DOT_TICK` Statuses `[PASS 1C]`

- **PvP-Ready Seam:** Hero and Pursuer share a symmetric `Combatant` interface; `dispatch(state, cmd: CombatCommand) -> { nextState, events: CombatEvent[] }`.
- **Explicit Battle FSM (`fsm.ts`):** 15 canonical states: `INTRO -> CORRIDOR -> NAMEPLATE -> ENEMY_INTRO -> TURN_STEP -> DOT_TICK -> WEAPON_SWAP -> PLAYER_TURN -> VERDICT_HOLD -> ACTION_CINEMATIC -> DEATH_COLLAPSE -> VICTORY_FLOURISH -> REWARD_MODAL -> STAIRS -> OUTRO`. `DEATH_COLLAPSE -> VICTORY_FLOURISH` runs strictly on enemy defeat (Hero defeat bypasses `VICTORY_FLOURISH` directly to `OUTRO`); `COMPLETE_VICTORY_FLOURISH` routes `VICTORY_FLOURISH -> REWARD_MODAL` or `OUTRO`. Build `scripts/export-fsm-chart.mjs` to generate `docs/battle_fsm.mmd` and enforce `--check` parity inside `check-guardrails.mjs`.
- **Hybrid Stance Cadence (`WEAPON_SWAP`):** Hybrids start every battle on Weapon A (Slot 1) and roll 50/50 at `WEAPON_SWAP` with a strict max-2-consecutive-turns cap (`AABB`, `BBAA`, `ABABB` valid; `AAA`/`BBB` forces a weapon swap).
- **Atomic Pre-Computation (`< 1ms` median):** Compute the full deterministic `TurnResolution` on submit/enemy turn start (damage per hit via `ActionScript` `dmgWeights`, Crit Buff rolls, Relic/Covenant procs, Shield break, Guard break, `Last Rites` check, survive-to-reflect check, lethal flag). Zero posthumous reflect race conditions; zero `t=0` HP mutations.
- **Exact Combat Math Invariants:**
  - `preMit = Math.round(atk * solveMult * heresyMult * comboMult * (1 + additiveBonusSum) * weakMult * vulnMult)` (`comboMult = 1 + Math.min(comboCap, Math.round(Math.sqrt(Math.max(0, combo - 1)) * 20) / 100)`, `comboCap = 0.60` or `0.90` w/ `Asymptote`; `weakMult = Math.max(0.4, 1 - 0.15 * weakStacks)` on BOTH units; `vulnMult = 1 + 0.15 * vulnStacks`).
  - **Hyperbolic Mitigation:** Skipped on `TRUE`. Apply flat DEF/RES reductions (`Sunder`, `Gangrene`) first, percentage modifiers (`Branded`, `Sundered Ward` `0.8×`) second, and clamp `effectiveStat = Math.max(0, effectiveStat)` (`0` while `Staggered`) before PEN so hyperbolic mitigation never divides near `-100`. `statAfterPen = effectiveStat * (100 / (100 + effectivePen))` -> `mitigationMult = clamp(1 - statAfterPen / (statAfterPen + 100), minFloor, 1.0)` (`0.25` Player, `0.05` Enemy). Minimum `1` damage.
  - **Multi-Hit Exact Remainder Split:** `Math.max(1, Math.floor(totalDamage * weight))`, final hit takes `totalDamage - sum(earlier)`. Procs, Guard damage, and Lifesteal roll **once per attack**.
  - **Shield Cap:** `Math.round(unit.maxHp * 2.0)` (resets to `0` between waves before battle-start Sigils). `TRUE` bypasses Shield.
  - **Player Backlash:** `Math.max(8, Math.round(player.maxHp * 0.12))`, **blocked by Shield** by default (`Heretic's Brand` adds `+50%` recoil and shatters Shield first); can trigger `Last Rites`; never triggers `Vengeful Justiciar` reflect.
  - **Tempo (`AV`):** `effectiveSpd = clamp(baseSpd + hasteBonus - slowPenalty - venombloodDrag, 30, 300)` live on BOTH units and timeline prediction. `baseInterval = 10000 / effectiveSpd`; `currentTempo >= 0`; ties favor Player. Crit = `+30%` Tempo advance; soft cap of **2 consecutive turns** from raw speed/advance (bonus-turn revives bypass cap).
  - **Agility & Dodge (10 Pips, 5 Overlapping Slots):** `4%/pip` (1–5), `2%/pip` (6–10), cap `55%` (`65%` w/ `Quicksilver Spur`). `TRUE` CAN be dodged; Champion/Pinnacle Ultimates CANNOT. Full multi-hit flurry dodged for `-1` pip total.
  - **Guard / Staggered (Milestones Only):** Regulars have NO Guard bar. Stacks: `3–4` Titan, `6–8` Champion, `10` Pinnacle (`100` pts/stack; Graze `17`, Normal `34`, Crit `51`, Heresy `+100`). Break cancels charging Ultimates, pushes `+1` full turn Tempo, zeroes `DEF`/`RES`, skips their next full turn cleanly, and refills over `1.2s`.
  - **Enemy AI & Flat 5% Backlash:** Regulars/Titans pick randomly from 3–4 moves (never repeating twice in a row). Champions/Pinnacles enter 1-turn Ultimate Charge every **4th** enemy turn (**3rd** turn while in `<= 30% HP` Desperation; counter resets on Guard Break). Desperation grants `+20%` DMG, `+15%` lifesteal, and converts Hard CC into `+20` Tempo delay + `20%` Shield shred. Non-Ultimate enemy moves roll flat `5%` Backlash (`Math.max(5, Math.round(atk * 0.5))` `TRUE` self-damage, cancels debuff/shield, `+25%` base turn Tempo delay).
- **25 Statuses & Unified `DOT_TICK` Fusion Loop (Exact numbers in `docs/CATALOG_NUMBERS.md`):**
  - All base DoTs (`Blaze`, `Bleed`, `Poison`, `Blight`, 3 turns, cap `3` / `5` with Covenant, refresh on re-apply) AND all **6 DoT Fusions** resolve strictly during the afflicted unit's **`DOT_TICK`** phase:
    1. Run priority fusion loop consuming **1 stack** of each primer per fusion until no valid pair remains: `Hellfire` (`Blaze+Blight`: shreds **50%** target Shield + `TRUE` burst) -> `Plagueburst` (`Poison+Blight`: necrotic `TRUE` DoT + 1-turn `Stun`) -> `Cauterize` (`Blaze+Bleed`: `TRUE` burst + `2` `Sunder`) -> `Brimstone` (`Blaze+Poison`: `MAGIC` blast + `+20` Tempo delay) -> `Gangrene` (`Bleed+Blight`: freezes Guard recovery + `-10 DEF/RES`, cleanly unfreezes on expiry) -> `Venomblood` (`Bleed+Poison`: hybrid DoT + `-15% SPD` drag).
    2. Tick remaining base & persistent fusion DoTs (`Blaze` [`1.75×` vs Shield] -> `Bleed` -> `Poison` -> `Blight` -> `Plagueburst` -> `Venomblood`).
    3. Lethal tick aborts all remaining ticks immediately and enters `DEATH_COLLAPSE`.
  - **Locked Combat Nuances (`1A` / `2A` / `3A` / `6A`):**
    - **`1A` (Bastion Warden *Bulwark*):** Primed *Bulwark* awards its converted Shield **after** the triggering incoming hit resolves, and is consumed even on 1-damage hits for at least `+1` Shield.
    - **`2A` (Runefist Ascetic Flat DR):** While Shielded, `-5` flat damage reduction per hit is capped at **`-5` total** across Champion and Pinnacle multi-hit Ultimates.
    - **`3A` (Blight Astrologer Crit Detonation):** Crit `50%` `Blight` detonation damage is capped at **`2.5×` player `ATK`**.
    - **`6A` (`Last Rites` Mid-`DOT_TICK`):** When `Last Rites` triggers during `DOT_TICK`, all remaining ticks in that phase resolve as `IMMUNE` and emit `LAST_RITES_TRIGGERED`.
  - **Hard CC + Debuffs + Crit Buffs:** `Stun`, `Slumber` (woken only by DoT ticks), `Torpor` (`Stun+Slumber`, unified 3-turn Hard CC player cooldown); 6 Debuffs (`Branded`, `Slow`, `Weak`, `Sunder`, `Vulnerable`, `Grievous` — 3 turns, cap 3 stacks, `Grievous` inverts enemy `SIPHON_HP` into `50%` `TRUE` self-damage); 6 Crit Buffs (`Aegis`, `Haste`, `Empower`, `Fortify`, `Ward`, `Pierce` — roll all-or-nothing pre-hit on Crit at `50% - 5% * (owned - 1)`, 5 turns refresh).

**Pass 1C Verification Gate & Artifacts:** Present `npm run check` green (`tests/combat.test.ts` + `fast-check` fuzzing verifying `HP >= 0`, `Shield <= 2 * maxHp`, `Tempo >= 0`, `effectiveStat >= 0`, `sum(hits) === totalDamage`, `DOT_TICK` fusion priority & 50% Hellfire shred, Hybrid `AABB` swap cap, zero FSM deadlocks, `< 1ms` median `TurnResolution` over 1,000 turns) and `node scripts/export-fsm-chart.mjs --check` passing with rendered `docs/battle_fsm.mmd`.

---

## 8. Pass 1D — Progression, Complete Catalogs & Headless Balance Sim `[PASS 1D]`

- Implement all pure progression modules (`sigil_draft.ts`, `economy.ts`, `analytics.ts`) and data catalogs (`classes.ts`, `weapons.ts`, `sigils.ts`, `edicts.ts`, `relics.ts`, `statuses.ts`, `biomes.ts`, `enemies/scaling_curves.ts`, `enemies/move_primitives.ts`) using **exact numbers from `docs/CATALOG_NUMBERS.md`** (zero invented values).
- **Locked Progression Rules:**
  - **Active Verbs (`Reroll` / `Skip`):** Start every run with **1 Reroll + 1 Skip** (single-use per run — **never auto-refills without Sigils**). Refill cadences and extra charges come exclusively from Sigils. `Reroll` swaps the problem cleanly and resets both solve timer and `Fading Ink` fuse to 100%. Manual `Skip` = Normal solve; timeout empty-input auto-`Skip` = Graze.
  - **Sigil Draft:** Strictly 3 cards pick 1; `2` Redraws per run (`3` with `Fate Weaver`); R5/15/25 = 3 Epics; R10/20/30 = 3 Legendaries; Standard Covenant cap `4` (`completed + started <= 4`), expanding to `6` in Endless; empty pool in Endless skips Draft immediately.
  - **Endless Duplicate Relics:** Owned Champion/Pinnacle Relics in R31+ skip the Relic modal and award **`+100` Runic Gold** + the 3-Legendary Draft.
  - **Difficulty Stat Scaling:** `1.0×` enemy stats across Easy/Medium/Hard/Nightmare (Difficulty scales math complexity + Runic Gold only).
  - **Headless Monte Carlo CLI (`scripts/sim-balance.mjs` -> `npm run sim:balance`):** Uses `enemies/scaling_curves.ts` + archetype stubs across all 15 classes with a deterministic Medium bot (`85%` accuracy: `35%` Crit / `55%` Normal / `10%` Graze; greedy Sigil drafting) proving **Regular waves last `>= 5` turns** and **Milestone fights last `20–50` turns**.

**Pass 1D Verification Gate & Artifacts:** Present `npm run check` green and `npm run sim:balance` turn-count & win-rate table across all 15 classes.

---

## 9. Pass 2A — Dual-Buffer Compositor, `snapPx`, Pools & 5 Articulated Skeletons `[PASS 2A]`

- **Dual-Buffer Compositor (`480 × 270` Logical Resolution):**
  - Offscreen `colorBuf` + additive `lightBuf` clamped at `globalAlpha <= 0.72` with quantized 2–3 band pixel glow rings.
  - Pixel-crisp scaling (`image-rendering: pixelated`, `imageSmoothingEnabled = false`) preserving strict `480 × 270` internal buffer: `'fit-16x9'` sizes the CSS box to fill 100% of the available stage at exact `16:9` aspect ratio (`1080p` `F11` fullscreen automatically resolves to exact `4×` `1920×1080`, eliminating `< 540px` laptop postage-stamp quantization), alongside `'integer-fit'`, `'desktop-cover'`, and `'portrait-crop'` (`320 × 210` crop on Portrait phones `390×844`).
  - Export `snapPx(v: number): number { return Math.floor(v + 0.5); }` from `compositor.ts` — keep all physics/camera/trajectories in pure floats and snap strictly through `snapPx()` at draw calls.
- **3 Priority-Tiered Pools:** `ambientPool` (`128`), `combatFxPool` (`384`, never drops core spell bursts), `floaterPool` (`32`). **Zero persistent floor decals.**
- **5 Base Articulated Skeletons (`Humanoid`, `HeavyBrute`, `FloatingCaster`, `ClockworkConstruct`, `ColossalPinnacle`):**
  - Authored facing Right (`+X`), mirrored via `scaleX = -1` for enemies (unflipped floaters/badges/bubbles).
  - Live sockets: `head`, `torso`, `shoulder_l/r`, `hand_main/off`, `muzzle`, `back_holster`, `hurtbox`, `feet` (`feet.y === FLOOR_Y` constant across all 8 biomes + contact shadow).
  - 12 FPS seamless 8-frame idle loop + 12 FPS cloth trails; universal pose blending (`60–80ms`, `35ms` on spammable pokes).
  - Strict local draw order (`backArm -> backWeapon -> torso -> head -> frontArm -> mainWeapon`) + anatomical shoulder/elbow angle clamps so arms never clip torsos. `1px` dark-ink contour (`#08070d`) + `1px` biome rim.
- Bootstrap `#devlab` (`?lab=1`) shell displaying live skeletons, socket gizmos, and `0.25×` slow-mo scrubber.

**Pass 2A Verification Gate & Artifacts:** Present `npm run check` green plus `#devlab` Playwright contact sheets showing all 5 skeletons across idle/blend frames with zero arm/body clipping.

---

## 10. Pass 2B-0, Pass 2B-1 & Pass 2B-2 — Production Combat Plumbing, 10-Weapon Matrix & Core Choreography `[PASS 2B-1 / 2B-2]`

- **Pass 2B-0 / 2B-1 Locked Production Rig, Weapon & VFX Architecture (v2.5 — Governs `2B-M1`–`2B-M5` & `2B-VFX` 1:1):**
  - *Rig Architecture (`ik_solver.ts`, `anim_clip.ts`):* 2-bone analytical IK + Weapon-Driven Grip Rails (`solveTwoBoneIK`, `solveWeaponGripHands`, `clampWeaponAboveFloor`) with strict **human-flexibility anatomical joint caps** (unlocking realistic overhead reach and full punch extension down to `elbowFlex >= 0.06 rad` via combat opt-in flags `allowOverheadReach` / `allowFullExtension`, while forbidding backwards elbow hyper-extension past `0 rad` or impossible shoulder inversions) + `WeaponAnimClip` continuous keyframe clips (`sampleAnimClip` with `linear`, `easeInQuad`, `easeOutQuad`, `easeInOutCubic`, `easeOutExpo` across `dashCarry -> anticipation -> swingArc -> contact -> followThrough -> crouch -> backHop -> land`) and a zero-allocation fixed-capacity `WeaponTipTrailBuffer` (`12` samples of `(tipX, tipY, baseX, baseY, active)`).
  - *Weapon-Specific Locks (`2B-M1`–`2B-M5`):*
    - **Sword (`2B-M1`):** High outward raised-shoulder curved diagonal X-cut (`\` Normal; `\` -> `/` -> `380ms` glint -> `1.5× \` Crit).
    - **2H Axe (`2B-M2`):** Heavy diagonal across-chest cradle idle (rear hand low pommel, lead hand choked high near head with crisp `#08070d` ink & honed steel bevel separating haft/head cleanly from torso armor) + sliding lead hand (`handSlide`) into full-arm swings.
    - **Greatsword (`2B-M3`):** Marcus low rear-drag counterweight + Weapon-Driven 2-Hand IK + `tipY <= FLOOR_Y - 2` clamp (relaxed strictly on Crit Hit 2 guillotine floor-slam & Victory Flourish floor plant).
    - **Spear (`2B-M4`):** Weapon-Driven 2-Hand shaft lock + grounded horizontal/upward `/` aim axis.
    - **Gauntlets (`2B-M5`):** Bounded boxer step-in + 4th-hit dodge weave (suppressing Hit 4 vertical launch when `hitDodged === true`).
  - *Combat VFX (`2B-VFX`):* *Dead Cells* razor-exaggerated smears driven by weapon-tip motion history (`10–18px` tapered ink-rimmed ribbons, 4-point starbursts, directional sparks), weapon-themed slash palettes (cold steel for Sword/Axe/Greatsword/Spear; **dark gritty forged iron-umber / burnt-bronze** for Gauntlets with crisp warm-ivory leading edge & `#08070d` outline — NOT cyan), and damage-type enemy hit-flashes/sparks (`PHYSICAL` white / `MAGIC` cyan / `TRUE` white-crimson). **Zero full-screen backdrop flash/strobe**: keep the arena corridor continuously visible and readable at all times, letting hitstop freeze + locked defender hit-flash + integer screen shake + localized contact VFX carry all impact punch.
  - *Unified `BattleCamera`, Generalized Reactions, `WeaponClipRegistry`, Adaptive-Wide Overscan & Full-Stage `#devlab` Rail:* Default display mode is `'adaptive-wide'` (`480–640×270` even-width overscan, locked `270px` vertical height, crisp `image-rendering: pixelated` edge-to-edge fill up to `640×270` `~21.3:9`, narrow `< 16:9` fallback to `480×270` aspect-fit, zero Pixel Perfect Settings toggle, preserving `'fit-16x9'`, `'integer-fit'`, `'desktop-cover'`, and `'portrait-crop'`) with canonical `480`-centered projection (`viewOriginOffsetX = (logicalW - 480) / 2`, `visibleMinX = -viewOriginOffsetX`, `visibleMaxX = 480 + viewOriginOffsetX`, mapping world `x = 240` cleanly to `logicalW / 2` at `camera.x === 0`). Desktop combat anchors stay strictly immutable (`heroHomeX = 114`, `enemyHomeX = 366`, zero fighter spread on wide screens, zero aspect-dependent dash/velocity/projectile shifts, zero mid-attack resize teleports), tightening symmetrically to `150 / 330` in `320×210` Portrait. Single `BattleCamera` (`camera.ts`) routes `viewOriginOffsetX` through `worldToScreenX` and applies `snapPx(camera.x)` in lockstep across phase-locked parallax corridor layers (`0.15×`, `0.40×`, `0.70×`, seamlessly tiled across `[visibleMinX - 64 .. visibleMaxX + 64]`), `1.0×` `FLOOR_Y` stone masonry, contact shadows, fallen bodies, fighters, weapons, VFX, and floaters; derives lead symmetrically from Hero right-dash / Enemy left-dash (`maxLead = isPortrait ? 6 : 14`); hard-locks `cameraLeadX = 0` during `BACKLASH` (zero horizontal X shift on either fighter). Tip-based `GRAZE` reach (`clamp(targetHurtboxFrontX - weapon.grazeTipOffsetPx, attackerHomeX + 10, targetFootX - 16)`), hitstop-locked defender hit-flash (`45ms` rapid setup decay w/ 1-frame dark blink; `80ms` Normal/Finisher), arbitrary `N`-hit progressive dodge (`hitIndex = 0, 1, 2, 3+` with dedicated 4th-hit weave clamped inside `arenaRightBound - defender.bodyHalfW - 8`), and `WeaponClipRegistry` (`src/presentation/render/clips/clip_registry.ts`) isolating per-weapon `WeaponAnimClip` sets (`'idle' | 'normal' | 'crit' | 'graze' | 'whiff' | 'victory_flourish'`, `>= 1600ms` flourish duration) with seamless legacy fallback. `#devlab` defaults to `'adaptive-wide'` (`480–640×270` filling 100% of the available stage alongside the `248px` Right-Side Control Rail or edge-to-edge when `[F]` hides the rail; `[P]` toggles `320×210` Portrait crop filling stage height proportionally) with always-visible inline keybind badges (`[1]–[5]`, `[Q/W/E/R/T]`, `[D/L/V/X/H]`, `[Space/S/./P/F]`).
- **Pass 2B-1 & 2B-1b (5 Melee Weapons, Perspective States, Heavy *Blasphemous* Pacing, Holsters, Camera Lead & Tragic Death):**
  - *Archetype-Weighted Pacing (`1.0×` Speed):* Normal attacks run `~1.3–1.8s`, light Crits run `~2.2–2.5s`, and heavy/flurry Crits run `~2.8–3.3s` so every windup, impact freeze, and follow-through reads tactilely without slow-mo.
  - *Heavy Blasphemous Hitstop & Finisher Anticipation:* Graze `0ms`, Normal `100ms`, Crit Setup `90ms`, Crit Finisher `220ms`, Lethal `260ms` (shake & contact sparks keep vibrating at display Hz during hitstop). Multi-hit Crit finishers hold a `360–440ms` coiled anticipation beat with converging air-pull particles and a 4-point steel-gold glint star before releasing.
  - *Weapon Perspective States & Blade-Locked FX Lifecycle:* Explicit weapon perspective states (`profile`, `horizontal_forehand`, `horizontal_backhand`, `overhead_hoist`, `thrust_lunge`, `fitted_gauntlet`, `holstered`). Every slash ribbon and thrust cone renders strictly during active extension frames, anchored to the weapon tip or contact point, snapping off cleanly *before* retract and leaving only a `~120ms` pixel spark-dissolve tail.
  - *Sword:* Zero poking, zero vertical chops. Dedicated foreshortened edge-on sideways blade sprites + wide elliptical Z-plane horizontal slash ribbons: Normal = coiled low-left stance -> wide R->L horizontal sweep into held follow-through; Crit = Forehand Sweep (R->L) -> Backhand Return (L->R) -> `380ms` hip-draw glint -> Deep Wide Horizontal Cleave (3 distinct heights).
  - *2H Axe:* Sharp bearded medieval executioner's axe (`~38%` compact head with crescent edge + rear spike) strictly two-hand grip-locked (`hand_off -> hand_main`). Normal = weighty angled downward chop; Crit = Hit 1 low knee-to-shoulder upward gut-rip (rising sparks) -> `400ms` two-handed overhead hoist + air-pull glint -> Hit 2 lunging diagonal downward cleaver slam + ground dust.
  - *Greatsword (Heavy Knightly Overhaul):* Wide, planted, slightly hunched idle stance holding the massive broad greatsword low and trailing behind the rear leg/hip as a counterweight; strict two-handed pommel-lock (`hand_off` pommel -> `hand_main` below crossguard) every frame. Normal (`1 hit`) = Rear-Drag Heavy Sweeping Cleave (drags blade low behind rear boot into massive low-to-mid horizontal lunging cleave + dust); Crit (`2 hits: 0.30 / 0.70`) = Hit 1 rising upward diagonal cleave carrying momentum behind the shoulders -> `410ms` Two-Handed Overhead Guillotine Hoist (air-pull + 4-point glint) -> Hit 2 vertical guillotine floor-slam crashing into `FLOOR_Y` with stone dust & shockwave sparks.
  - *Spear:* Recoil-cock (`~100ms`) behind hip before every thrust, then drive straight along the aim vector with a blade-locked silver-white piercing needle cone + tight concentric impact ring vanishing cleanly before retract (`~120ms` steel spark scatter). Crit = rapid tap-tap (Low-Torso -> High-Chest, `~160ms` apart) -> `380ms` coiled rear-brace glint -> Full-Lunge Impaling Pierce.
  - ***Gauntlets*** (slim articulated steel-plate bracers + plated knuckle guards hugging forearm/hand bones, darker rear gauntlet vs brighter steel-rimmed lead gauntlet, elbow extension down to `0.05 rad`): Straight punch / 4-hit flurry (**Hit 1 high-jaw Left -> Hit 2 deep-body Right -> Hit 3 snapping high-chin Left** with `10–14px` forward knuckle shock-cones -> **`390ms` coiled shoulder glint -> Hit 4 Rising Right Uppercut** anchored directly across the defender's chin/hurtbox). Hit 4 launches the defender **strictly vertically** (zero horizontal off-screen knockback; contact shadow stays pinned on `FLOOR_Y` and shrinks at apex), scaled by skeleton weight (`Humanoid`/`ClockworkConstruct`/`FloatingCaster` full pop + floor drop, `HeavyBrute` medium pop, `ColossalPinnacle` heavy jaw-snap heave); on survival, defender drops onto `FLOOR_Y` with dust and rises smoothly back into `idle` ~180–220ms after the hero hops home; on lethal, they stay down straight into physical collapse.
  - *Hybrids-Only Compact Holsters & `~280ms` Equip/Unequip:* Only Hybrids render an inactive `back_holster` weapon (compact `0.75×` tucked tight against far shoulder/cloak at `78%` brightness; hidden when Gauntlets are inactive). Dedicated `~280ms` swap animations: over-shoulder draw/stow with `1px` steel glint for blades/polearms; wrist-slam metallic spark lock for Gauntlets equip and brisk downward wrist-flick retract for Gauntlets unequip.
  - *Wide Corridor Anchors, Unified `BattleCamera`, Zero Backdrop Strobe & Bold Floaters:* Desktop `'adaptive-wide'` (`480–640×270`) locks canonical combat anchors strictly at `heroHomeX = 114`, `enemyHomeX = 366` (`252px` runway, zero spread on wide screens); Portrait `320×210` uses `heroHomeX = 150`, `enemyHomeX = 330`. Unified `BattleCamera` routes `viewOriginOffsetX` through `worldToScreenX` and applies `snapPx()` integer camera lead (`±14px` Desktop / `±6px` Portrait following Hero right-dash or Enemy left-dash, `0` hard-lock on `BACKLASH`) across all seamlessly tiled parallax layers (`[visibleMinX - 64 .. visibleMaxX + 64]`) and floor in lockstep. Keep the arena corridor continuously visible and readable at all times (zero abrupt full-backdrop black/crimson contrast flash); carry impact punch via hitstop freeze + hitstop-locked defender hit-flash + integer screen shake + localized concentric clash rings & contact sparks. Bold `5×7` (Normal/Graze) and `8×11` (Crit/Lethal + `!` + gold glint) outlined pixel floaters with `1px` `#08070d` contour + drop shadow (`3×5` reserved for gizmos), weighty gravity arc with apex hang on single hits, and staggered vertical-arc pop on multi-hits.
  - *Return to Home (`recoveryMs`):* Never flip the sprite to run backward. Execute a coiled single-jump **back-hop** while staying faced toward the target (`~55ms` crouch push-off -> `~260–280ms` low parabolic backward leap back to `homeX` with grounded shadow pinned on `FLOOR_Y` and cape trailing forward, height scaled by archetype weight / smooth backward glide for `FloatingCaster` -> heel-dust landing blending over `60–80ms` into `idle`), scaling cleanly into a tight back-step on `320×210` Portrait lanes.
  - *Knightly Palette Discipline:* Steel, iron, and charcoal-slate anchor the dominant knightly palette; heavy gold/brass is reserved strictly for Sanctum bosses, `ClockworkConstruct`, `Gilded Cutthroat`, and `Void Architect` accents.
  - *Progressive Dodge, Overkill Clamp & `~1.15s` Tragic 3-Beat Death:* Melee Whiff swings cleanly through empty air (no enemy dodge); Graze `0.82×` shallow clip (`0ms` hitstop, `1px` shake); Backlash drives grounded recoil via `shared_weapon_backlash`. On multi-hit dodges, trigger synced micro-evade steps + 3 cool-silver ghosts (`220ms` decay) on **every hit** (`-6px` duck -> `-12px` step -> `-18px` deep sway), holding evaded until attacker begins back-hop. On multi-hit lethal flurries, clamp defender at `0 HP` taking stagger-flinches through setup hits and trigger lethal freeze (`260ms`) + physical collapse strictly on the Finisher's Impact Gate: `260ms` lethal freeze -> `240ms` stagger reel (weapon slips loose) -> `220ms` drop onto one knee + `200ms` slumped dramatic hang -> `230ms` collapse flat onto `FLOOR_Y` with stone dust + dropped weapon bouncing once (`~1.15s` total).
- **Pass 2B-2 (5 Ranged Weapons + Bidirectional Targeting + `2px` Outlines):**
  - *Wand:* Quick ember bolt / 3-hit Crit (2 priming arcane sparks -> coiled tip-charge spiral + piercing beam-bolt).
  - *Tome:* Single rune seal / levitating 3-sigil converging volley.
  - *Bow:* Single arrow / **1.2× larger heavy high-arc arrow** (`2px` black-reddish outline) with `~180ms` pin-and-vibrate impact beat.
  - *Throwing Daggers:* Single spinning knife / 3-knife fan ending in **deep full-shoulder commitment windup** throwing bigger faster blade (`2px` black-reddish outline).
  - *Astral Orb:* Drifting energy sphere / overhead split + collapsing star-burst.
  - Grounded martial failures for Bow (weak drop / boot graze / bowstring snap-back) and Daggers (floor miss / armor nick / hand-jolt spark); Ranged magic Whiff sputters at `t = 0.25`; Graze `t = 0.85`.
  - Bidirectional tall-boss / small-hero targeting (no jump animations) + parametric Portrait standoff (`dashX = clamp(targetHurtboxX - attacker.weaponReachPx - target.bodyHalfW, attackerHomeX + 12, targetFootX - 18)`). Readable `360–440ms` finisher anticipation glint + converging air-pull on multi-hit Crits.

**Pass 2B-1 / 2B-2 Verification Gate & Artifacts:** Present `npm run check` green plus `#devlab` contact sheets verifying every Normal, Crit, Graze, Whiff, and Backlash animation and upward boss targeting at `0.25×` slow-mo.

---

## 11. Pass 2C — Signature Combat VFX, Boss Beats & Portrait Cache `[PASS 2C]`

- **Silver Block vs. Golden Invulnerability & `Last Rites` Split:** 100% Shield absorb flashes silver outer ripple + metallic clang (no bare-HP flash); Shield Break triggers glass-iron shatter + `80ms` hitstop + FM shatter before overflow damage flashes. Invulnerability displays continuous animated golden silhouette outline + golden shimmer + bell-chime + hex ring + `IMMUNE`. Mid-flurry `Last Rites`: continuous ranged/field barrages remain unbroken (remaining ticks ping off gold dome); discrete melee/arrow/dagger flurries pause attacker in idle while hero rises, then resume pinging off gold shell.
- **Parameterized VFX:** `FusionCollisionVfx` (`220ms` dual-color collision + `60ms` hitstop + single-word callout for all 6 DoT fusions at `DOT_TICK`) and `BuffAscensionVfx` (1 golden-white light pillar + color-coded orbiting shard ring).
- **`Oracle's Halting Seal` Rewind VFX/SFX:** Dedicated gold-violet runic seal fracture + brief clock-rewind shimmer across the equation frame + resonant arcane rewind chime + `"HALTING SEAL"` callout when negating the first wrong/timeout answer each battle.
- **Boss & CC Beats:** Guard Break radial shatter -> kneeling `Staggered` pose with dedicated `staggered_flinch` -> `1.2s` upward refill; distinct `Stun`, `Slumber`, and breath-frozen `Torpor` poses; 10-hit Pinnacle Ultimate (`190ms -> 100ms` ticks 1–9 -> `280ms` near-silent pinpoint singularity inhale -> Hit 10 `55%` detonation at `150ms` hitstop, `7px` shake, white-crimson flash).
- **`64×64` Live Portrait Cache (`portrait_cache.ts`):** Auto-render cached integer `64×64` head+shoulders portraits from live rigs for circular HUD stat plates.

**Pass 2C Verification Gate & Artifacts:** Present `npm run check` green plus `#devlab` contact sheets verifying Silver Block, Golden Ward, all 6 Fusions, Buff Ascension, `Halting Seal`, `Staggered` flinch, Pinnacle singularity, and cached `64×64` portraits.

---

## 12. Pass 2D — 8 Biomes, Corridors, Stairs, Cutscenes & Procedural Audio `[PASS 2D]`

- **8 Biomes & Exact Stair Vectors (`biomes.ts`, `biome_renderer.ts`):**
  - *Overworld:* Prison Cells (S1) -> **UP stairs** -> Castle Keep (S2) -> **UP stairs** -> Grand Inquisition Sanctum (S3) -> Citadel Gates (Outro) -> Spruce Forest (Endless).
  - *Nethercore:* High Spire Dark Blue (S1) -> **DOWN stairs** -> Mid Tower Dark Red (S2) -> **DOWN stairs** -> Tower Base Dark Purple (S3) -> Tower Doors (Outro) -> Volcanic Mountains (Endless).
- **Corridors, Stairs & Cutscenes (Adaptive-Wide `480–640×270` Overscan Contract):**
  - All 8 biomes and special rooms (R1 Prison Cell, R1 Rune Chamber, R30 Citadel Gates / Tower Doors, and Staircase Archway) must tile seamlessly across `[-96..576]` (and `[visibleMinX - 64 .. visibleMaxX + 64]`) so zero seams or black edge strips appear up to `640×270` under max camera lead + `7px` screen shake.
  - Weaponless Round 1 intros (Overworld Prison Cell / Nethercore 4-tether Rune Binding) -> escape -> weapon(s) materialize with `pixelfx` burst + `plinkfx` cue -> corridor walk (unskippable 1st time per realm, then `SPACE TO SKIP` after `0.5s`).
  - Steady `3.0s` corridor walk using constant `px/s` velocity (independent of `logicalW`), integer modulo parallax, enemies on `1.0×` floor plane, load-gated `SPACE TO SKIP` `3.5×` fast-forward. Incoming pursuers spawn off-screen at `visibleMaxX + 28`, fallen bodies cull cleanly at `visibleMinX - 48`, and `ambientPool` spawn rate scales gently with `logicalW / 480`.
  - Seamless offscreen stairs after R10 & R20 Champions (`400ms` curtain fade while walking offscreen right, emerging off final stairs in next biome).
  - Milestone Boss Intros (`~3.6s` before speech): **crisp `1.0×` integer pixels + slow camera pan toward the boss + dark gothic edge vignette** (zero fractional zoom/mixels), entrance VFX, nameplate slam, extended horn/organ fading cleanly (per-boss skip persistence via `seenBossIntros`).
  - Simultaneous Death & Defeat Line (`~700ms`, black bars OFF, dialogue fades completely before modals).
- **Procedural Medieval Audio (`audio_director.ts`, `medieval_bgm.ts`):**
  - `plinkfx` SFX + custom **32–64 bar modal Medieval BGM** (Dorian/Phrygian/Harmonic Minor, 4–5 layered voices: Campfire Lute/Harp, Overworld Lute/Brass, Nethercore Dark Organ/Bells, Titan percussion, Champion/Pinnacle Choir/Organ/Brass with bar-boundary `+20%` speedup) routed through one shared `DynamicsCompressorNode`.
  - `-4 dB` transient impact ducking (`180ms` hold / `250ms` recovery); **spark/flame crackle SFX ONLY** at `80–100%` elapsed (zero clock ticks); Pause `450 Hz` lowpass separated from Critical-HP heartbeat; 3 enemy typewriter timbres (`±6%` jitter); 3 mixer channels (`Master`, `Music`, `SFX`), zero release test blip.

**Pass 2D Verification Gate & Artifacts:** Present `npm run check` green plus `#devlab` Playwright screenshots of all 8 biomes, stairs, R1 intros, and `1.0×` pan+vignette boss intro with zero console/`AudioContext` errors.

---

## 13. Pass 2E-1..3 — 15 Hero Silhouettes, Holsters & Interactive Pokes `[PASS 2E-1..3]`

Split into **3 passes of 5 heroes** (or run 1 hero at a time if iterating silhouettes closely):
- **Pass 2E-1:** 5 Melee Base Classes (`Vagrant Bladesman`, `Flagellant Reaver`, `Bastion Warden`, `Aether Lancer`, `Runefist Ascetic` with `Gauntlets`).
- **Pass 2E-2:** 5 Ranged Base Classes (`Cinder Apostate`, `Sanguine Scribe`, `Gallows Marksman`, `Nightblade Calculist`, `Blight Astrologer`).
- **Pass 2E-3:** 5 Shop Hybrids (`Spellblade Heretic`, `Gilded Cutthroat`, `Bloodforged Ravager` w/ `2H Axe` + `Gauntlets`, `Vengeful Justiciar`, `Void Architect` w/ 3 orbiting brass triangles), inactive `back_holster` weapon at `75–80%` brightness (zero idle particles), escalating VFX auras, and alternating Weapon A/B spammable pokes (`150ms` cooldown, `35ms` blend).
- **Palette Discipline (All 15 Heroes):** Anchor default knightly armor, trim, and forged weapons in steel, iron, and charcoal-slate; reserve heavy gold/brass strictly for Sanctum bosses, `ClockworkConstruct`, `Gilded Cutthroat`, and `Void Architect` accents.

**Pass 2E Verification Gate & Artifacts:** Present `npm run check` green plus `#devlab` contact sheets showing all 5 heroes in the batch (idle, `64×64` circular portrait, attack, and poke frames).

---

## 14. Pass 3A — Modular CSS, `SceneRouter`, Home, Briefing & Settings `[PASS 3A]`

- **Zero-Framework Modular Token CSS (`src/styles/`):** `tokens.css` (wiring local `public/fonts/*.woff2`, 5 verdict colors, desktop-only 3 pixel SVG cursors: feather quill default, gilded pointing gauntlet, medieval nib I-beam), `layout.css`, `components.css`, `menus.css`. Stepped 32-bit pixel bevels and **smooth weighted non-bouncy medieval transitions** (`cubic-bezier(0.22, 1, 0.36, 1)`) everywhere (nothing snaps).
- **`SceneRouter`:** Persistent `#scene-curtain`, monotonic `navToken`, `try/catch/finally` mount guard, **`MasterClock`-driven `2.5s` safety watchdog** (zero `setTimeout`), single-flight `uiActionLock`.
- **Home, 3-Step Briefing & Settings:**
  - *Home:* Live animated 32-bit campfire backdrop, inline username, `START`, `CONTINUE` (when `activeRun` exists), `SHOP`, `CODEX`, `SETTINGS`, `LAN PVP` (disabled placeholder).
  - *Briefing (3-Step Wizard Recalling `lastLoadout`, Zero Flavor Descriptions, `BEGIN ESCAPE` Strictly on Step 3):*
    - *Persistent Frame:* Top stepper (`HOME`, clickable `1. CLASS` · `2. REALM` · `3. EDICTS`, Runic Gold) and bottom loadout ribbon (equipped class portrait/name, realm/difficulty tag, active Edict count, live RG multiplier, `BACK`/`NEXT` or `BEGIN ESCAPE`).
    - *Step 1 — Class:* Filter tabs `ALL`, `MELEE`, `RANGED`, `HYBRID` (slim compact vertical rows: `40×40` portrait, name, weapon icon, damage type pip—zero stat walls or grids). Unowned Shop Hybrids render as **dimmed locked rows** (previewable on pedestal with poke disabled and `UNLOCK IN SHOP` badge, never overriding the equipped owned class in the bottom ribbon). Right live `480×270` torchlit pedestal (clickable `150ms`-cooldown poke, alternating A/B on Hybrids), Signature Passive rule, and `2×3` `HP`, `ATK`, `SPD`, `DEF`, `RES`, `PEN` bars with exact numbers.
    - *Step 2 — Realm & Difficulty:* Side-by-side `OVERWORLD` and `NETHERCORE` cards with **full animated 32-bit pixelated thumbnails** driven from `biome_renderer.ts` via `MasterClock` (animating live on hover and while selected, respecting `Particles` toggle and `prefers-reduced-motion`). Switching Realms clears mismatched Realm Edicts while preserving active General Edicts. Four Difficulty cards (`EASY` `0.75×`, `MEDIUM` `1.00×`, `HARD` `1.30×`, `NIGHTMARE` `1.60×`) plus one static `Enemy Stats 1.0×` note—**no equation preview box and no descriptions**.
    - *Step 3 — Edicts & Launch:* Filter tabs `ALL`, `GENERAL`, and active realm (`OVERWORLD` or `NETHERCORE`); `ALL` displays strictly the 5 General + 5 active-realm Edicts (never the unselected realm's 5). Wax-seal toggle rows display name, `+10% RG` seal, green inline pixel-SVG **vertically stacked double arrowheads** (two stacked upward arrowheads in green — not side-by-side `^^`) upside line, and red inline pixel-SVG **vertically stacked double arrowheads** (two stacked downward arrowheads in red — not side-by-side `vv`) challenge line (zero raw Unicode emojis, zero prose). `0` active displays `STANDARD OATH`; `CLEAR ALL` appears when `>= 1` active.
  - *Settings:* `Master`, `Music`, `SFX` sliders + mutes (no test blip); strict `ON` / `OFF` toggles (`Screen Shake`, `Impact Flash`, `Particles`); two-step `Reset Profile`; zero JSON Export/Import.

**Pass 3A Verification Gate & Artifacts:** Present `npm run check` green plus multi-viewport Playwright screenshots (`1920×1080`, `1280×800`, `390×844`, `844×390`) of Home, Briefing (Step 1 `ALL` + locked Hybrid preview, Step 2 active/hovered Realm thumbnails, Step 3 `ALL` filtered Edicts), and Settings.

---

## 15. Pass 3B — Battle Arena HUD, Calibrated Mobile Layouts, Modals & Debrief `[PASS 3B]`

- **Battle Arena (`100dvh`, Native Desktop, Portrait & Calibrated Landscape):**
  - *Desktop & Portrait (`390×844`):* Default Desktop arena renders in `'adaptive-wide'` (`480–640×270` crisp pixelated edge-to-edge fill with locked `480`-centered combat anchors `114 / 366`, zero scaling toggle). Battle HUD (`64×64` circular portraits, Top-Left Hero Plate, Top-Center Horizontal Turn Timeline, Top-Right Enemy Plate, and speech bubbles) stays anchored inside a centered `16:9`-safe inner container so HUD elements never drift out into ultrawide flanks and never shift fighter heights. Portrait renders tight `320×210` logical crop (`150 / 330` anchors) in top ~42% viewport with equation + adaptive numpad below.
  - *Calibrated Landscape Mobile (`844×390`):* Explicit **2-column cockpit** — left `62%` (~`523×390`) houses a fixed-aspect, crisp `480×270` arena canvas centered cleanly with slim `46px` top HUD plates and `58px` equation bar (zero squishing, zero clipping, verified fighter standoff); right `38%` (~`321×390`) docks the full-height adaptive touch numpad + opposite-end `Skip`/`Reroll` (`>= 48×48px` targets).
- **Circular Portraits & LASS FLIP Timeline (`timeline_flip.ts`):** Circular `64×64` pixel portraits on both plates (boss portrait pulses menacing crimson-red during 1-turn Ultimate Charge). Horizontal single-axis `grid-column` Over-Under Index Card FLIP Swap (zero arrows, `scale: 1.025 / 0.975`, `z: 4/5` over `2/3`, untouched chips dim `0.28`, zero-snap commit, `motionToken` abort safety, `prefers-reduced-motion` bypass).
- **Cinematic Timing & Dialogue:** `11%` black bars slide over `320ms` synced 1:1 with HUD opacity `1 -> 0`; pale-ivory ghost HP bar holds `150ms` after HUD returns, then drains over `300ms`. Verdict holds `350ms` -> `200ms` fade -> bars close + attack fires. Hybrid turn-start weapon swap (`~200ms`) finishes before bars close. Enemy speech: `+12px` integer pan + vignette, `32 chars/sec` typewriter, `550ms` post-typewriter hold (1st Space/Tap finishes text, 2nd dismisses), fades before attack. Multi-DoT `DOT_TICK` staggers at `180ms`.
- **Input Deck & Modals:** Auto-focus desktop input (minimal empty-Enter shake + panic-mash sanitizer); `Fading Ink` `4.0s` ember fuse; opposite-end `Skip`/`Reroll` (`>= 48×48px`, click/tap-only); Realm-adaptive touch numpad (`inputmode="none"`, dynamic `.` on *Fractured Scales*, giant `0`/`1` on Binary) + `visualViewport` `--keyboard-offset`.
  - *Pause:* Live during `PLAYER_TURN` (timer ticks), freezes `MasterClock` otherwise; 150-entry color-coded Chronicle; Settings; **Save & Quit** (always enabled, saves locked problem seed & battle state, resumes with fresh solve clock).
  - *Sigil Draft:* 3 cards pick 1, `Redraw` (`R`), two-step keyboard confirm (`1`/`2`/`3` highlights, second press/`Enter` confirms).
  - *Debrief:* Fades over Citadel Gates / Tower Doors -> **Keep Running** fades to `"THE HUNT CONTINUES"` -> R30 Pinnacle Relic modal -> Endless Chase. Explicit outcomes (`"ESCAPED"`, `"ENDLESS_CONCLUDED"` for any R31+ end, `"DEFEATED"` for R1–R30 death). Collapsible **Trial Ledger** (Whiff/Backlash/Graze list + dual-realm per-op medians + explicit `0%` accuracy).

**Pass 3B Verification Gate & Artifacts:** Present `npm run check` green plus Playwright screenshots across `1920×1080`, `1280×800`, `390×844`, and `844×390` proving zero overlap/squish on Landscape cockpit, full R1–R10 vertical slice, and Save & Quit resume.

---

## 16. Pass 3C — Shop & 5-Tab Lazy Codex `[PASS 3C]`

- **Shop (`shop_page.ts`):** 2 tabs (`CLASSES`, `WEAPON SKINS` placeholder/v2.1) with live `480×270` torchlit pedestal and **NO attack test buttons**. Clicking/tapping any unlocked character triggers a spammable interactive poke (`150ms` cooldown, `35ms` blend); Hybrids alternate Weapon A & Weapon B pokes.
- **5-Tab Lazy Codex (`codex_page.ts`):** `Classes` (live pedestal + pokes), `Pursuers` (unmet foes render as pure black silhouettes running 12 FPS idle, zero `"???"`, poke disabled; `encounteredEnemies` recorded on spawn unlocks portrait/title/lore; `vanquishedEnemies` recorded on defeat adds crimson wax `VANQUISHED` stamp + move list), `Reliquary` (all Sigils & Relics, zero subtoggles), `Afflictions` (all 25 statuses + 6 DoT fusion matrix), `Formula Grimoire` (Overworld tips + interactive BIN/DEC/HEX study converter).

**Pass 3C Verification Gate & Artifacts:** Present `npm run check` green plus Playwright screenshots of Shop and all 5 Codex tabs.

---

## 17. Pass 3D — 60 Unique Pursuers (Bite-Sized `no-ai-slop` Passes) `[PASS 3D-R1..R12 & 3D-B1..B12]`

Author all 60 Pursuers strictly in bite-sized passes with **`no-ai-slop` active** so every single fighter has human-grade voice, distinct silhouettes, and zero filler clichés:
- **12 Regular Passes (`Pass 3D-R1..R12` — Strictly 4 Regulars Per Pass):** R1–R4 and R6–R9 for each of the 6 realm stages (`overworld_s1..s3`, `nethercore_s1..s3`). Inherit exact stats from `scaling_curves.ts` and remix `move_primitives.ts`.
  - *Stage Mix Blueprint:* Overworld ~70% martial (`Humanoid`/`HeavyBrute`, pure English) / ~30% zealot casters (English idle + verified spell-matched Latin spell attacks). Nethercore ~55% arcanists (English idle + Latin spells) / ~45% constructs & guards (`ClockworkConstruct`/`HeavyBrute`, pure English).
  - *Mechanical Pacing:* Stage 1 = single hits, basic Shields, 1 status (`Bleed`/`Blaze`/`Slow`); Stage 2 = 2-hit flurries, Siphon, `Weak`/`Vulnerable`, `Poison`/`Blight`; Stage 3 = high-PEN bruisers, `Grievous`, `Sunder`, dual-status setups.
- **12 Dedicated Boss Passes (`Pass 3D-B1..B12` — Strictly 1 Boss Per Pass):**
  - *Overworld:* `B1` Warden Malakor (R5), `B2` Executioner Vane (R10 — *The Silent Guillotine*), `B3` Captain Seraphine (R15), `B4` Lord Commander Aldric (R20 — *Judgment of the Spire*), `B5` Confessor Morvath (R25), `B6` Grand Inquisitor Aurelius (R30 — 10-hit *Edict of Erasure*).
  - *Nethercore:* `B7` Archivist Vesper (R5), `B8` Magister Voltaris (R10 — *Aetheric Fulmination*), `B9` Mistress Carmilla (R15), `B10` Arch-Construct Malphas (R20 — *Zero-Sum Collapse*), `B11` Censor Noctis (R25), `B12` High Thaumaturge Vaelor (R30 — 10-hit *Rite of Unmaking*).
- **Voice Contract (Enforced by `tests/catalog.test.ts`):** Every unique pursuer has **3 unique Intros**, **3 unique Win/Lose lines**, and **move-specific Attack lines** (zero duplicates across all 60 pursuers).

**Pass 3D Verification Gate & Artifacts:** After each micro-pass, present `npm run check` (`tests/catalog.test.ts` green) plus `#devlab` contact sheet of the 4 new regulars or 1 new boss (including its bespoke Ultimate choreography).

---

## 18. Pass 4A & 4B — Polish, Chaos QA, Packaging & Stage 4 LAN PvP `[PASS 4A / 4B]`

- **Pass 4A (Polish, QA & Solo Packaging):**
  1. Run `/impeccable critique`, `/impeccable polish`, `npx impeccable detect`, and `hallmark` review across all screens—strictly preserving dark-gothic 32-bit tokens, stepped bevels, feather-quill cursors, and weighted transitions.
  2. Run `npm run qa:visual` across `1920×1080`, `1280×800`, `390×844` (Portrait), and `844×390` (Landscape) on `#devlab` and all routes: assert zero console errors, `scrollWidth <= innerWidth`, calibrated Landscape `844×390` canvas aspect & bounds, zero clipped modals, zero overlapping `Skip`/`Reroll`/numpad hitboxes, plus a **60-action randomized UI chaos pass** (rapid double-clicks, `Esc`, `Redraw`, empty `Enter`, `Space`, orientation flips) with zero stuck curtains or FSM deadlocks.
  3. Run `npm run build` and log gzip JS/CSS bundle sizes.
  4. Configure `src-tauri/tauri.conf.json` (tightened CSP keeping `ws: wss:`) and `capacitor.config.json` (`webDir: "dist"`, wiring `App.addListener("appStateChange")` into `clock_driver.ts` -> `MasterClock` + `AudioDirector`).
- **Pass 4B (Stage 4 — Transport-Agnostic WebSocket LAN PvP):** Thin WebSocket room server + client peer adapter executing the **exact same host-authoritative `src/core/`** math/combat/Sigil engine with server-bound slot auth tokens and heartbeat disconnect TTL.

**Pass 4A Verification Gate & Artifacts:** Present `npm run check`, `npx impeccable detect`, `npm run qa:visual` multi-viewport screenshots + 60-action chaos-pass log, and `npm run build` gzip report.