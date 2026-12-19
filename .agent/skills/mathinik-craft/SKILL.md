---
name: mathinik-craft
description: Core architecture, 32-bit dark-fantasy pixel art, animation feel, audio, and UI hygiene rules for Mathinik v2. Always follow when editing core logic, rendering, VFX, SFX, UI, or content catalogs in mathinikV2.
---

# Mathinik v2 — Engineering & Craft Invariants

## 1. Architecture & Layer Isolation
- **`src/core/` is 100% pure TypeScript:** Zero DOM, Canvas, Audio, `window`, or `setTimeout` imports. Every action accepts a serializable `CombatCommand` and returns `{ nextState, events: CombatEvent[] }` (symmetric `Combatant` model ready for Stage 4 LAN PvP).
- **Deterministic PRNG:** Always use internal `Mulberry32` (`SeededRng`)—never raw `Math.random()` inside `src/core/`.
- **Explicit Battle FSM:** Strictly typed states (`INTRO`, `CORRIDOR`, `NAMEPLATE`, `ENEMY_INTRO`, `TURN_STEP`, `DOT_TICK`, `WEAPON_SWAP`, `PLAYER_TURN`, `VERDICT_HOLD`, `ACTION_CINEMATIC`, `DEATH_COLLAPSE`, `REWARD_MODAL`, `STAIRS`, `OUTRO`). Reject out-of-state input cleanly.
- **Atomic Impact Gates:** Pre-compute `TurnResolution` in `< 0.1ms` on submit, then commit visible HP, Shield, Guard, floating numbers, Relic/Covenant bonus procs, hitstop, and SFX strictly at each `hit.t` Impact Gate frame. Never mutate HP at `t = 0`.
- **Single `MasterClock`:** One `requestAnimationFrame` delta-time clock (`dt <= 50ms`) drives ALL timing—poses, hitstop, typewriter, equation timer, Fading Ink fuse, corridors, and black bars. Never hardcode `16.67ms` frames so 60 Hz and 120 Hz displays run identically.
- **TypeScript & File Sizes:** `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`. Keep executable logic/render modules `<= 450–650` lines; pure content catalogs may run `1,000–1,500` lines split cleanly by realm stage.

## 2. 32-Bit `pixelfx` Pipeline & Animation Feel
- **Logical Canvas:** `480 × 270` 16:9 dual buffer (`colorBuf` + additive `lightBuf`) integer-scaled with `image-rendering: pixelated` and `imageSmoothingEnabled = false`. Zero fractional zoom mixels.
- **FPS Split & Living Rigs:** Character skeletons step at crisp **12 FPS** with seamless 8-frame idle loops (last frame bridges into Frame 1) and `60–80ms` eased joint blends into/out of actions. Camera, projectiles, and pooled `pixelfx` particles (`256` particles, `24` floaters, `3` silver dodge ghosts) run at native display FPS (`60/120 Hz`).
- **5 Base Articulated Skeletons:** `Humanoid`, `HeavyBrute`, `FloatingCaster`, `ClockworkConstruct`, `ColossalPinnacle` with live sockets (`head`, `torso`, `shoulder_l/r`, `hand_main/off`, `muzzle`, `back_holster`, `hurtbox`, `feet`). Always compute melee dash standoffs and projectile endpoints from `target.hurtbox` + `attacker.weaponReachPx` so large Champions/Pinnacles and small heroes connect accurately.
- **`.act` Single Source of Truth:** Every move lives in one typed `ActionScript` owning windup, dash, active frames, recovery, hitstop, shake, VFX, and SFX. `#devlab` (`?lab=1`) MUST execute the exact same live renderer and `ActionScript` registry as real combat—zero fake lab-only animations.
- **Impact Juice:**
  - *Hitstop:* Graze `0ms`, Normal `45ms`, Crit `90ms`, Lethal / Guard Break `130ms`. Multi-hit overkills clamp HP at `0` and apply full Crit/Normal hitstop on remaining sub-hits + `130ms` on the final hit before collapse.
  - *Integer Shake:* Normal `2px`, Crit `4–5px`, Ultimates `6–7px`.
  - *Hit-Flash (`80ms`):* `PHYSICAL` stark white, `MAGIC` solid cyan, `TRUE` white-crimson.
  - *Black Bars & HUD:* `11%` top/bottom sliding over `320ms` (`cubic-bezier(0.22, 1, 0.36, 1)`) synced 1:1 with HUD opacity `1 -> 0`. Pale-ivory trailing ghost bar (`150ms` hold → `300ms` drain) on HUD return.
- **Zero Dead-Air Rules:**
  - Verdict bubble holds `250ms` → `200ms` fade → black bars close + attack fires immediately.
  - Hybrid turn-start weapon swap (`~200ms`, only when `AABB` cadence switches weapons) must finish cleanly before bars close even on instant solves.
  - Lethal turn-start DoTs immediately halt remaining ticks and trigger collapse.
  - Collapse + enemy Defeat line play simultaneously (bars OFF) and fade cleanly before reward modals.
  - `2.5s` steady corridor walk with load-gated `SPACE TO SKIP` (`3.5×` smooth fast-forward).

## 3. Audio, UI & Copy Hygiene
- **Audio:** `plinkfx` SFX + custom Medieval Web Audio BGM sequencer through one shared `DynamicsCompressorNode`; `-4 dB` transient impact ducking; spark/flame crackle only at `80–100%` elapsed (never ticking clocks); Pause `450 Hz` muffle separated from Critical-HP heartbeat; mixer channels `Master`, `Music`, `SFX`.
- **UI & Styling:** Zero-framework Modular Token CSS (`tokens.css`, `layout.css`, `components.css`, `battle_hud.css`, `menus.css`), stepped 32-bit pixel bevels, zero raw Unicode emojis, zero native `title="..."` tooltips, feather-quill desktop pixel cursor set, and avoid `()`, `/`, and `&` in player-facing copy wherever clean wording exists.
- **Input & Mobile:** Auto-focus desktop input with minimal empty-Enter shake; forgiving panic-mash sanitizer extracting valid digits/hex from mixed junk; Realm-adaptive mobile numpad; native Portrait and Landscape support.