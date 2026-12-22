import type { DamageType } from '../core/combat/combat_types.ts';
import { SeededRng } from '../core/rng.ts';
import { getActionTotalDurationMs } from '../core/timing/action_schema.ts';
import { MasterClock } from '../core/timing/master_clock.ts';
import { BIOMES } from '../data/biomes.ts';
import { renderBattleScene } from '../presentation/battle/battle_renderer.ts';
import type {
  BattleSceneSnapshot,
  LanePreset,
  MeleeVerdict,
} from '../presentation/battle/battle_types.ts';
import { createNeutralCameraSnapshot } from '../presentation/battle/camera.ts';
import { BattleChoreographer } from '../presentation/battle/choreographer.ts';
import { ClockDriver } from '../presentation/clock_driver.ts';
import {
  type BufferDebugView,
  DualBufferCompositor,
  FLOOR_Y,
  INK_CONTOUR_HEX,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAX_LIGHT_BUFFER_ALPHA,
  PORTRAIT_CROP_HEIGHT,
  PORTRAIT_CROP_WIDTH,
  PORTRAIT_DEFAULT_CROP_Y,
  type ViewportScaleMode,
  snapPx,
} from '../presentation/render/compositor.ts';
import type { MeleeWeaponId } from '../presentation/render/melee_poses.ts';
import { type RenderPools, createRenderPools } from '../presentation/render/pools.ts';
import {
  SKELETON_ARCHETYPE_IDS,
  type SkeletonArchetypeId,
  SkeletonRig,
} from '../presentation/render/skeletons.ts';
import {
  LINEUP_X,
  SHORT_NAMES,
  drawTestStageBackdrop,
  seedInitialAmbientMotes,
} from './dev_lab_stage.ts';
import { buildDevLabUi, nextDamageType, setButtonLabel } from './dev_lab_ui.ts';

export type DevLabBenchMode = 'melee' | 'skeletons';

export interface DevLabSnapshot {
  readonly mode: DevLabBenchMode;
  readonly weaponId: MeleeWeaponId;
  readonly verdict: MeleeVerdict;
  readonly targetArchetype: SkeletonArchetypeId;
  readonly attackerArchetype: SkeletonArchetypeId;
  readonly damageType: DamageType;
  readonly forceDodge: boolean;
  readonly forceLethal: boolean;
  readonly showHolster: boolean;
  readonly lanePreset: LanePreset;
  readonly railHidden: boolean;
  readonly showGizmos: boolean;
  readonly simTimeMs: number;
  readonly timeScale: number;
  readonly paused: boolean;
  readonly viewportMode: ViewportScaleMode;
  readonly bufferView: BufferDebugView;
  readonly biomeId: string;
  readonly litPixels: number;
  readonly lightAlpha: number;
  readonly battle: BattleSceneSnapshot;
}

export interface DevLabController {
  setBenchMode(mode: DevLabBenchMode): void;
  setWeapon(weaponId: MeleeWeaponId): void;
  setVerdict(verdict: MeleeVerdict, autoPlay?: boolean): void;
  setTargetArchetype(archetypeId: SkeletonArchetypeId): void;
  setAttackerArchetype(archetypeId: SkeletonArchetypeId): void;
  setDamageType(damageType: DamageType): void;
  setForceDodge(enabled: boolean): void;
  setForceLethal(enabled: boolean): void;
  setShowHolster(enabled: boolean): void;
  setLanePreset(preset: LanePreset): void;
  setRailHidden(hidden: boolean): void;
  setGizmos(enabled: boolean): void;
  setBiomeIndex(index: number): void;
  setBufferView(view: BufferDebugView): void;
  setPaused(paused: boolean): void;
  setTimeScale(scale: number): void;
  playStrike(): void;
  playVictoryFlourish(): void;
  swapEquip(targetWeaponId?: MeleeWeaponId): void;
  resetBench(): void;
  stepManualMs(deltaMs: number): void;
  scrubActionMs(targetActionMs: number): void;
  renderNow(): void;
  getSnapshot(): DevLabSnapshot;
  getCanvas(): HTMLCanvasElement;
  dispose(): void;
}

declare global {
  interface Window {
    __MATHINIK_DEVLAB__?: DevLabController;
  }
}

export function mountDevLab(root: HTMLElement): DevLabController {
  const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
  const compositor = new DualBufferCompositor({ lightAlpha: MAX_LIGHT_BUFFER_ALPHA });
  const pools: RenderPools = createRenderPools();
  const rng = new SeededRng(0x2b15f91c);

  let mode: DevLabBenchMode = 'melee';
  let weaponId: MeleeWeaponId = 'sword';
  let verdict: MeleeVerdict = 'Normal';
  let targetArchetype: SkeletonArchetypeId = 'Humanoid';
  let attackerArchetype: SkeletonArchetypeId = 'Humanoid';
  let damageType: DamageType = 'PHYSICAL';
  let forceDodge = false;
  let forceLethal = false;
  let showHolster = false;
  let lanePreset: LanePreset = 'desktop';
  let railHidden = false;
  let showGizmos = false;
  let biomeIndex = 0;
  let ambientAccumulatorMs = 0;
  let manualNowMs = 1000;

  const choreographer = new BattleChoreographer({
    clock,
    pools,
    attackerArchetype,
    defenderArchetype: targetArchetype,
    attackerWeapon: weaponId,
    defenderWeapon: 'sword',
    holsterWeapon: null,
    lanePreset,
    rngSeed: 0x2b1a55,
  });

  const lineupRigs: Readonly<Record<SkeletonArchetypeId, SkeletonRig>> = {
    Humanoid: new SkeletonRig({ archetypeId: 'Humanoid', rootX: LINEUP_X.Humanoid }),
    HeavyBrute: new SkeletonRig({ archetypeId: 'HeavyBrute', rootX: LINEUP_X.HeavyBrute }),
    FloatingCaster: new SkeletonRig({ archetypeId: 'FloatingCaster', rootX: LINEUP_X.FloatingCaster }),
    ClockworkConstruct: new SkeletonRig({ archetypeId: 'ClockworkConstruct', rootX: LINEUP_X.ClockworkConstruct }),
    ColossalPinnacle: new SkeletonRig({ archetypeId: 'ColossalPinnacle', rootX: LINEUP_X.ColossalPinnacle }),
  };

  seedInitialAmbientMotes(pools, BIOMES[0], rng, 14);

  const ui = buildDevLabUi({
    onSelectWeapon: (id) => setWeapon(id),
    onSelectVerdict: (v) => setVerdict(v, true),
    onPlayStrike: () => playStrike(),
    onPlayVictory: () => playVictoryFlourish(),
    onSwapEquip: () => swapEquip(),
    onReset: () => resetBench(),
    onSelectTarget: (arch) => setTargetArchetype(arch),
    onToggleDodge: () => setForceDodge(!forceDodge),
    onToggleLethal: () => setForceLethal(!forceLethal),
    onToggleHolster: () => setShowHolster(!showHolster),
    onCycleDamageType: () => setDamageType(nextDamageType(damageType)),
    onSetSpeed: (s) => { setPaused(false); setTimeScale(s); },
    onToggleSlowMo: () => toggleSlowMo(),
    onTogglePause: () => setPaused(!clock.isPaused()),
    onStepFrame: () => { setPaused(true); stepManualMs(16); },
    onScrubPercent: (pct) => {
      const snap = choreographer.getSnapshot();
      const total = snap.actionDurationMs > 0 ? snap.actionDurationMs : 820;
      scrubActionMs((pct / 100) * total);
    },
    onTogglePortrait: () => setLanePreset(lanePreset === 'portrait' ? 'desktop' : 'portrait'),
    onToggleRail: () => setRailHidden(!railHidden),
    onToggleGizmos: () => setGizmos(!showGizmos),
    onCycleBiome: () => setBiomeIndex((biomeIndex + 1) % BIOMES.length),
    onCycleBufferView: () => {
      const curr = compositor.getDebugView();
      setBufferView(curr === 'composited' ? 'light-only' : curr === 'light-only' ? 'color-only' : 'composited');
    },
    onToggleBenchMode: () => setBenchMode(mode === 'melee' ? 'skeletons' : 'melee'),
  });

  root.replaceChildren(ui.shell);

  function resolvePairedWeapon(active: MeleeWeaponId): MeleeWeaponId {
    if (active === 'axe_2h') return 'gauntlets';
    if (active === 'gauntlets') return 'axe_2h';
    if (active === 'sword') return 'greatsword';
    if (active === 'greatsword') return 'sword';
    return 'sword';
  }

  function resolveHolsterWeapon(active: MeleeWeaponId): MeleeWeaponId | null {
    if (!showHolster) return null;
    const paired = resolvePairedWeapon(active);
    return paired === 'gauntlets' ? null : paired;
  }

  function toggleSlowMo(): void {
    const isSlow = Math.abs(clock.getTimeScale() - 0.25) < 0.01;
    setPaused(false);
    setTimeScale(isSlow ? 1 : 0.25);
  }

  function syncUiState(): void {
    const activeWep = choreographer.getAttackerWeapon();
    weaponId = activeWep;
    for (const [id, btn] of ui.weaponBtns.entries()) btn.classList.toggle('is-active', id === weaponId);
    for (const [v, btn] of ui.verdictBtns.entries()) btn.classList.toggle('is-active', v === verdict);
    for (const [arch, btn] of ui.targetBtns.entries()) btn.classList.toggle('is-active', arch === targetArchetype);

    ui.btnDodge.classList.toggle('is-active', forceDodge);
    ui.btnLethal.classList.toggle('is-active', forceLethal);
    ui.btnVictory.classList.toggle('is-active', choreographer.isVictoryFlourishRunning());
    ui.btnHolster.classList.toggle('is-active', showHolster);
    ui.btnSwapEquip.classList.toggle('is-active', choreographer.isEquipSwapRunning());
    setButtonLabel(ui.btnDamageType, `DMG ${damageType === 'PHYSICAL' ? 'PHYS' : damageType}`);
    ui.btnDamageType.classList.toggle('is-active', damageType !== 'PHYSICAL');

    const paused = clock.isPaused();
    const scale = clock.getTimeScale();
    setButtonLabel(ui.btnPause, paused ? 'PLAY' : 'PAUSE');
    ui.btnPause.classList.toggle('is-active', paused);
    ui.btnSpeed1x.classList.toggle('is-active', !paused && Math.abs(scale - 1) < 0.01);
    ui.btnSpeedSlow.classList.toggle('is-active', !paused && Math.abs(scale - 0.25) < 0.01);

    ui.btnPortrait.classList.toggle('is-active', lanePreset === 'portrait');
    ui.shell.classList.toggle('is-rail-hidden', railHidden);
    ui.btnHideRail.classList.toggle('is-active', railHidden);
    ui.btnGizmos.classList.toggle('is-active', showGizmos);

    const biome = BIOMES[biomeIndex] ?? BIOMES[0];
    if (biome) setButtonLabel(ui.btnBiome, biome.name.split(' ')[0]?.toUpperCase() ?? 'PRISON');

    const view = compositor.getDebugView();
    setButtonLabel(ui.btnLight, view === 'composited' ? 'COMP' : view === 'light-only' ? 'LIGHT' : 'COLOR');
    ui.btnLight.classList.toggle('is-active', view !== 'composited');

    setButtonLabel(ui.btnMode, mode === 'melee' ? 'MELEE' : '5-UP');
    ui.btnMode.classList.toggle('is-active', mode === 'skeletons');
  }

  function spawnAmbientIfDue(simDtMs: number): void {
    const biome = BIOMES[biomeIndex] ?? BIOMES[0];
    if (!biome || simDtMs <= 0) return;
    const spawnIntervalMs = 160 * (LOGICAL_WIDTH / compositor.width);
    const minX = snapPx(compositor.visibleMinX + 12);
    const maxX = snapPx(compositor.visibleMaxX - 12);
    ambientAccumulatorMs += simDtMs;
    while (ambientAccumulatorMs >= spawnIntervalMs) {
      ambientAccumulatorMs -= spawnIntervalMs;
      const glowing = biome.ambientParticleKind === 'ember' || biome.ambientParticleKind === 'rune_mote';
      pools.spawnAmbient({
        kind: biome.ambientParticleKind,
        maxLifeMs: 2200,
        x: rng.nextInt(minX, maxX),
        y: FLOOR_Y - rng.nextInt(6, 128),
        vx: (rng.next() - 0.5) * 10,
        vy: -6 - rng.next() * 9,
        colorHex: biome.palette.rimLight,
        lightColorHex: glowing ? biome.palette.torchGlow : null,
        lightRadiusPx: 6,
        lightIntensity: 0.28,
        driftAmpPx: 5,
        driftPhaseRad: rng.next() * 6.28,
      });
    }
  }

  function renderFrame(): void {
    const biome = BIOMES[biomeIndex] ?? BIOMES[0];
    if (!biome) return;

    const viewportMode: ViewportScaleMode = lanePreset === 'portrait' ? 'fit-16x9' : 'adaptive-wide';
    const cropOverride =
      lanePreset === 'portrait'
        ? { width: PORTRAIT_CROP_WIDTH, height: PORTRAIT_CROP_HEIGHT, y: PORTRAIT_DEFAULT_CROP_Y }
        : undefined;
    const rect = ui.stageWrap.getBoundingClientRect();
    const cw = rect.width > 0 ? rect.width : LOGICAL_WIDTH * 2;
    const ch = rect.height > 0 ? rect.height : LOGICAL_HEIGHT * 2;
    const prepLayout = compositor.syncViewport(cw, ch, viewportMode, LOGICAL_WIDTH * 0.5, cropOverride);
    choreographer.getCamera().setViewOriginOffsetX(prepLayout.viewOriginOffsetX);

    const battleSnap = choreographer.getSnapshot();
    if (mode === 'melee') {
      renderBattleScene(compositor, battleSnap, {
        biome,
        pools,
        showGizmos,
        drawBackdrop: drawTestStageBackdrop,
      });
    } else {
      const ox = prepLayout.viewOriginOffsetX;
      drawTestStageBackdrop(compositor, biome, showGizmos, createNeutralCameraSnapshot(ox));
      pools.renderAmbientAndBackFx(compositor);
      for (const id of SKELETON_ARCHETYPE_IDS) {
        const rig = lineupRigs[id];
        rig.render(compositor, { biomeRimHex: biome.palette.rimLight, offsetX: ox });
        if (showGizmos) {
          rig.renderGizmos(compositor, { showLabels: false, showHurtbox: true, offsetX: ox });
          const hb = rig.getSockets().hurtbox;
          compositor.drawPixelText(SHORT_NAMES[id], rig.getRootX() + ox, Math.max(8, hb.y - 9), '#e2b144', {
            align: 'center',
            outlineHex: INK_CONTOUR_HEX,
          });
        }
      }
      pools.renderFrontFxAndFloaters(compositor);
    }

    const layout = compositor.present(ui.canvas, cw, ch, viewportMode, LOGICAL_WIDTH * 0.5, cropOverride);

    const stats = pools.getTelemetry();
    const simMs = clock.getSimTimeMs();
    const pct = battleSnap.actionDurationMs > 0
      ? Math.min(100, snapPx((battleSnap.actionElapsedMs / battleSnap.actionDurationMs) * 100))
      : 0;
    const scaleText = `${layout.scale.toFixed(2)}X`;
    ui.pillClock.textContent = `T ${snapPx(simMs)}MS ${clock.getTimeScale().toFixed(2)}X${clock.isHitstopActive() ? ' HITSTOP' : ''}`;
    ui.pillAction.textContent = `${weaponId.toUpperCase()} ${verdict.toUpperCase()} ${battleSnap.actionRunning ? `${snapPx(battleSnap.actionElapsedMs)}MS` : battleSnap.victoryFlourishRunning ? 'VICTORY' : 'READY'}`;
    ui.pillStandoff.textContent = `CAM ${snapPx(battleSnap.camera.x)} DASHX ${snapPx(battleSnap.dashX)} HP ${battleSnap.defenderHp}`;
    ui.pillPools.textContent = `FX ${stats.combatFx.activeCount} FLT ${stats.floater.activeCount}`;
    ui.pillViewport.textContent = `${layout.sourceWidth}X${layout.sourceHeight} ${scaleText}`;
    ui.scrubLabel.textContent = `SCRUB ${pct}%`;
    if (!clock.isPaused() && battleSnap.actionRunning) ui.scrubInput.value = String(pct);
  }

  function setBenchMode(next: DevLabBenchMode): void { mode = next; syncUiState(); renderFrame(); }
  function setWeapon(next: MeleeWeaponId): void {
    weaponId = next;
    choreographer.setAttackerWeapon(next);
    choreographer.setHolsterWeapon(resolveHolsterWeapon(next));
    syncUiState();
    renderFrame();
  }
  function setVerdict(next: MeleeVerdict, autoPlay = false): void {
    verdict = next;
    syncUiState();
    if (autoPlay) playStrike();
    else renderFrame();
  }
  function setTargetArchetype(arch: SkeletonArchetypeId): void { targetArchetype = arch; choreographer.setDefenderArchetype(arch); syncUiState(); renderFrame(); }
  function setAttackerArchetype(arch: SkeletonArchetypeId): void { attackerArchetype = arch; choreographer.setAttackerArchetype(arch); syncUiState(); renderFrame(); }
  function setDamageType(next: DamageType): void { damageType = next; syncUiState(); renderFrame(); }
  function setForceDodge(enabled: boolean): void { forceDodge = enabled; if (enabled) forceLethal = false; syncUiState(); renderFrame(); }
  function setForceLethal(enabled: boolean): void { forceLethal = enabled; if (enabled) forceDodge = false; syncUiState(); renderFrame(); }
  function setShowHolster(enabled: boolean): void { showHolster = enabled; choreographer.setHolsterWeapon(resolveHolsterWeapon(weaponId)); syncUiState(); renderFrame(); }
  function setLanePreset(preset: LanePreset): void { lanePreset = preset; choreographer.setLanePreset(preset); syncUiState(); renderFrame(); }
  function setRailHidden(hidden: boolean): void { railHidden = hidden; syncUiState(); renderFrame(); }
  function setGizmos(enabled: boolean): void { showGizmos = enabled; syncUiState(); renderFrame(); }
  function setBiomeIndex(index: number): void {
    biomeIndex = ((index % BIOMES.length) + BIOMES.length) % BIOMES.length;
    const biome = BIOMES[biomeIndex];
    if (biome) {
      choreographer.setFloorY(biome.floorY);
      for (const id of SKELETON_ARCHETYPE_IDS) lineupRigs[id].setFloorY(biome.floorY);
    }
    syncUiState();
    renderFrame();
  }
  function setBufferView(view: BufferDebugView): void { compositor.setDebugView(view); syncUiState(); renderFrame(); }
  function setPaused(paused: boolean): void { clock.setPaused(paused); syncUiState(); renderFrame(); }
  function setTimeScale(scale: number): void { clock.setTimeScale(scale); syncUiState(); renderFrame(); }

  function playStrike(): void {
    mode = 'melee';
    pools.combatFxPool.clear();
    pools.floaterPool.clear();
    choreographer.setHolsterWeapon(resolveHolsterWeapon(weaponId));
    choreographer.playMeleeAction({
      weaponId,
      verdict,
      damageType,
      forceDodge,
      forceLethal,
      targetHp: forceLethal ? 45 : 180,
      targetMaxHp: 180,
    });
    syncUiState();
    renderFrame();
  }

  function playVictoryFlourish(): void {
    mode = 'melee';
    pools.combatFxPool.clear();
    pools.floaterPool.clear();
    choreographer.playVictoryFlourish();
    syncUiState();
    renderFrame();
  }

  function swapEquip(targetWeaponId?: MeleeWeaponId): void {
    mode = 'melee';
    const next = targetWeaponId ?? resolvePairedWeapon(choreographer.getAttackerWeapon());
    choreographer.playEquipSwap(next, showHolster);
    syncUiState();
    renderFrame();
  }

  function resetBench(): void {
    pools.combatFxPool.clear();
    pools.floaterPool.clear();
    choreographer.resetCombatState();
    syncUiState();
    renderFrame();
  }

  function stepManualMs(deltaMs: number): void {
    const safeDelta = Math.max(0, deltaMs);
    const prevPaused = clock.isPaused();
    const prevScale = clock.getTimeScale();
    if (prevPaused) clock.setPaused(false);
    clock.setTimeScale(1);

    manualNowMs += 16;
    clock.step(manualNowMs);
    let remaining = safeDelta;
    while (remaining > 0) {
      const chunk = Math.min(10, remaining);
      manualNowMs += chunk;
      const tick = clock.step(manualNowMs);
      spawnAmbientIfDue(tick.simDtMs);
      if (mode === 'melee') choreographer.step(tick);
      else for (const id of SKELETON_ARCHETYPE_IDS) lineupRigs[id].step(tick.simDtMs, tick.simTimeMs);
      remaining -= chunk;
    }

    clock.setTimeScale(prevScale);
    if (prevPaused) clock.setPaused(true);
    syncUiState();
    renderFrame();
  }

  function scrubActionMs(targetActionMs: number): void {
    const safeTarget = Math.max(0, targetActionMs);
    clock.setPaused(true);
    playStrike();

    const script = choreographer.getSnapshot().activeScript;
    const total = script ? getActionTotalDurationMs(script) : 1400;
    const clampedTarget = Math.min(total + 1250, safeTarget);

    const prevScale = clock.getTimeScale();
    clock.setPaused(false);
    clock.setTimeScale(1);
    manualNowMs += 16;
    clock.step(manualNowMs);

    let simAccum = 0;
    let safetySteps = 0;
    while (simAccum < clampedTarget && safetySteps < 1400) {
      safetySteps += 1;
      const stepChunk = Math.min(10, Math.max(2, clampedTarget - simAccum));
      manualNowMs += stepChunk;
      const tick = clock.step(manualNowMs);
      choreographer.step(tick);
      simAccum += tick.simDtMs;
    }

    clock.setTimeScale(prevScale);
    clock.setPaused(true);
    const pct = total > 0 ? Math.min(100, snapPx((clampedTarget / total) * 100)) : 0;
    ui.scrubInput.value = String(pct);
    ui.scrubLabel.textContent = `SCRUB ${pct}%`;
    syncUiState();
    renderFrame();
  }

  const handleKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    ) {
      return;
    }

    const code = e.code;
    if (code === 'Digit1') { setWeapon('sword'); return; }
    if (code === 'Digit2') { setWeapon('axe_2h'); return; }
    if (code === 'Digit3') { setWeapon('greatsword'); return; }
    if (code === 'Digit4') { setWeapon('spear'); return; }
    if (code === 'Digit5') { setWeapon('gauntlets'); return; }
    if (code === 'KeyQ') { setVerdict('Normal', true); return; }
    if (code === 'KeyW') { setVerdict('Crit', true); return; }
    if (code === 'KeyE') { setVerdict('Graze', true); return; }
    if (code === 'KeyR') { setVerdict('Whiff', true); return; }
    if (code === 'KeyT') { setVerdict('Backlash', true); return; }
    if (code === 'KeyD') { setForceDodge(!forceDodge); return; }
    if (code === 'KeyL') { setForceLethal(!forceLethal); return; }
    if (code === 'KeyV') { playVictoryFlourish(); return; }
    if (code === 'KeyX') { swapEquip(); return; }
    if (code === 'KeyH') { setShowHolster(!showHolster); return; }
    if (code === 'Space') { e.preventDefault(); setPaused(!clock.isPaused()); return; }
    if (code === 'KeyS') { toggleSlowMo(); return; }
    if (code === 'Period') { setPaused(true); stepManualMs(16); return; }
    if (code === 'KeyP') { setLanePreset(lanePreset === 'portrait' ? 'desktop' : 'portrait'); return; }
    if (code === 'KeyF') { setRailHidden(!railHidden); }
  };

  const handleResize = (): void => renderFrame();
  window.addEventListener('resize', handleResize);
  window.addEventListener('keydown', handleKeyDown);
  const resizeObserver =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => renderFrame())
      : null;
  resizeObserver?.observe(ui.stageWrap);

  const driver = new ClockDriver(clock, {
    onTick: (tick) => {
      if (!tick.isPaused) {
        spawnAmbientIfDue(tick.simDtMs);
        if (mode === 'melee') {
          choreographer.step(tick);
        } else if (tick.simDtMs > 0) {
          pools.stepAll(tick.simDtMs);
          for (const id of SKELETON_ARCHETYPE_IDS) lineupRigs[id].step(tick.simDtMs, tick.simTimeMs);
        }
      }
      renderFrame();
    },
  });

  syncUiState();
  driver.start();
  renderFrame();

  const controller: DevLabController = {
    setBenchMode,
    setWeapon,
    setVerdict,
    setTargetArchetype,
    setAttackerArchetype,
    setDamageType,
    setForceDodge,
    setForceLethal,
    setShowHolster,
    setLanePreset,
    setRailHidden,
    setGizmos,
    setBiomeIndex,
    setBufferView,
    setPaused,
    setTimeScale,
    playStrike,
    playVictoryFlourish,
    swapEquip,
    resetBench,
    stepManualMs,
    scrubActionMs,
    renderNow: renderFrame,
    getSnapshot(): DevLabSnapshot {
      const biome = BIOMES[biomeIndex] ?? BIOMES[0];
      return {
        mode,
        weaponId,
        verdict,
        targetArchetype,
        attackerArchetype,
        damageType,
        forceDodge,
        forceLethal,
        showHolster,
        lanePreset,
        railHidden,
        showGizmos,
        simTimeMs: clock.getSimTimeMs(),
        timeScale: clock.getTimeScale(),
        paused: clock.isPaused(),
        viewportMode: compositor.getLastLayout().mode,
        bufferView: compositor.getDebugView(),
        biomeId: biome ? biome.id : 'overworld_prison_cells',
        litPixels: compositor.countLitPixels(),
        lightAlpha: compositor.getLightAlpha(),
        battle: choreographer.getSnapshot(),
      };
    },
    getCanvas: () => ui.canvas,
    dispose(): void {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      resizeObserver?.disconnect();
      driver.dispose();
    },
  };

  window.__MATHINIK_DEVLAB__ = controller;
  return controller;
}
