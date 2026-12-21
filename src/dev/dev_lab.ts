import { SeededRng } from '../core/rng.ts';
import { MasterClock } from '../core/timing/master_clock.ts';
import { BIOMES } from '../data/biomes.ts';
import { ClockDriver } from '../presentation/clock_driver.ts';
import {
  type BufferDebugView,
  DualBufferCompositor,
  FLOOR_Y,
  INK_CONTOUR_HEX,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAX_LIGHT_BUFFER_ALPHA,
  type ViewportScaleMode,
  snapPx,
} from '../presentation/render/compositor.ts';
import { type RenderPools, createRenderPools } from '../presentation/render/pools.ts';
import {
  type FacingDirection,
  IDLE_FRAME_COUNT,
  IDLE_FRAME_DURATION_MS,
  POKE_POSE_BLEND_MS,
  SKELETON_ARCHETYPE_IDS,
  type SkeletonArchetypeId,
  type SkeletonPoseId,
  SkeletonRig,
  get12FpsFrameIndex,
} from '../presentation/render/skeletons.ts';
import {
  LINEUP_X,
  SHORT_NAMES,
  drawTestStageBackdrop,
  emitDevLabPoolBurst,
  seedInitialAmbientMotes,
} from './dev_lab_stage.ts';

export type DevLabSelection = 'ALL_5' | SkeletonArchetypeId;

export interface DevLabSnapshot {
  readonly selection: DevLabSelection;
  readonly facing: FacingDirection;
  readonly showGizmos: boolean;
  readonly poseId: SkeletonPoseId;
  readonly blendAlpha: number;
  readonly idleFrame: number;
  readonly simTimeMs: number;
  readonly timeScale: number;
  readonly paused: boolean;
  readonly viewportMode: ViewportScaleMode;
  readonly bufferView: BufferDebugView;
  readonly biomeId: string;
  readonly litPixels: number;
  readonly lightAlpha: number;
  readonly ambientActive: number;
  readonly combatFxActive: number;
  readonly floaterActive: number;
}

export interface DevLabController {
  setSelection(selection: DevLabSelection): void;
  setFacing(facing: FacingDirection): void;
  setGizmos(enabled: boolean): void;
  setPose(poseId: SkeletonPoseId, blendMs?: number): void;
  runPoseChain(): void;
  setPaused(paused: boolean): void;
  setTimeScale(scale: number): void;
  stepManualMs(deltaMs: number): void;
  scrubIdleFrame(frameIndex: number): void;
  setViewportMode(mode: ViewportScaleMode): void;
  setBufferView(view: BufferDebugView): void;
  setBiomeIndex(index: number): void;
  triggerPoolBurst(): void;
  clearPools(): void;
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

function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeBtn(label: string, ariaLabel: string, onClick: () => void, primary = false): HTMLButtonElement {
  const btn = makeEl('button', primary ? 'devlab-btn devlab-btn-primary' : 'devlab-btn', label);
  btn.type = 'button';
  btn.setAttribute('aria-label', ariaLabel);
  btn.addEventListener('click', onClick);
  return btn;
}

export function mountDevLab(root: HTMLElement): DevLabController {
  const clock = new MasterClock({ initialPhase: 'ACTION_CINEMATIC', timeScale: 1 });
  const compositor = new DualBufferCompositor({ lightAlpha: MAX_LIGHT_BUFFER_ALPHA });
  const pools: RenderPools = createRenderPools();
  const rng = new SeededRng(0x2a5f91c3);

  let selection: DevLabSelection = 'ALL_5';
  let facing: FacingDirection = 1;
  let showGizmos = false;
  let activePoseId: SkeletonPoseId = 'idle';
  let viewportMode: ViewportScaleMode = 'integer-fit';
  let portraitPreviewFit = false;
  let biomeIndex = 0;
  let ambientAccumulatorMs = 0;
  const scheduledChainTaskIds: number[] = [];

  const rigs: Readonly<Record<SkeletonArchetypeId, SkeletonRig>> = {
    Humanoid: new SkeletonRig({ archetypeId: 'Humanoid', rootX: LINEUP_X.Humanoid }),
    HeavyBrute: new SkeletonRig({ archetypeId: 'HeavyBrute', rootX: LINEUP_X.HeavyBrute }),
    FloatingCaster: new SkeletonRig({ archetypeId: 'FloatingCaster', rootX: LINEUP_X.FloatingCaster }),
    ClockworkConstruct: new SkeletonRig({ archetypeId: 'ClockworkConstruct', rootX: LINEUP_X.ClockworkConstruct }),
    ColossalPinnacle: new SkeletonRig({ archetypeId: 'ColossalPinnacle', rootX: LINEUP_X.ColossalPinnacle }),
  };

  seedInitialAmbientMotes(pools, BIOMES[0], rng, 18);

  const shell = makeEl('div', 'devlab-shell');
  const topBar = makeEl('header', 'devlab-topbar');
  const brand = makeEl('div', 'devlab-brand', 'MATHINIK V2 DEVLAB PASS 2A');
  const telemetryStrip = makeEl('div', 'devlab-telemetry numeric');

  const pillClock = makeEl('span', 'devlab-pill', 'T 0MS F0 1.00X');
  const pillPose = makeEl('span', 'devlab-pill', 'POSE IDLE 100%');
  const pillLight = makeEl('span', 'devlab-pill', 'LIGHT 0.72');
  const pillPools = makeEl('span', 'devlab-pill', 'AMB 0 FX 0 FLT 0');
  const pillViewport = makeEl('span', 'devlab-pill', '480X270 1X');
  telemetryStrip.append(pillClock, pillPose, pillLight, pillPools, pillViewport);
  topBar.append(brand, telemetryStrip);

  const stageWrap = makeEl('section', 'devlab-stage-wrap');
  stageWrap.setAttribute('aria-label', 'Live 480x270 dual-buffer arena stage');
  const arenaCanvas = makeEl('canvas', 'devlab-canvas');
  stageWrap.append(arenaCanvas);

  const deck = makeEl('section', 'devlab-deck');
  const rowRig = makeEl('div', 'devlab-row');
  const rigButtons = new Map<DevLabSelection, HTMLButtonElement>();
  const addSelectionBtn = (key: DevLabSelection, label: string): void => {
    const btn = makeBtn(label, `Select ${label}`, () => setSelection(key));
    btn.dataset.selection = key;
    rigButtons.set(key, btn);
    rowRig.append(btn);
  };
  addSelectionBtn('ALL_5', '5 UP LINEUP');
  addSelectionBtn('Humanoid', 'HUMANOID');
  addSelectionBtn('HeavyBrute', 'HEAVY BRUTE');
  addSelectionBtn('FloatingCaster', 'CASTER');
  addSelectionBtn('ClockworkConstruct', 'CLOCKWORK');
  addSelectionBtn('ColossalPinnacle', 'PINNACLE');

  const btnFacing = makeBtn('FACING +X', 'Toggle facing orientation', () => setFacing(facing === 1 ? -1 : 1));
  btnFacing.dataset.control = 'facing';
  const btnGizmos = makeBtn('GIZMOS OFF', 'Toggle live socket gizmos and hurtbox', () => setGizmos(!showGizmos));
  btnGizmos.dataset.control = 'gizmos';
  rowRig.append(btnFacing, btnGizmos);

  const rowPoses = makeEl('div', 'devlab-row');
  const poseButtons = new Map<SkeletonPoseId, HTMLButtonElement>();
  const addPoseBtn = (poseId: SkeletonPoseId, label: string, blendMs?: number): void => {
    const btn = makeBtn(label, `Trigger ${label} pose`, () => {
      cancelChainTasks();
      setPose(poseId, blendMs);
    });
    btn.dataset.pose = poseId;
    poseButtons.set(poseId, btn);
    rowPoses.append(btn);
  };
  addPoseBtn('idle', 'IDLE');
  addPoseBtn('windup', 'WINDUP');
  addPoseBtn('strike', 'STRIKE');
  addPoseBtn('flinch', 'FLINCH');
  addPoseBtn('poke', 'POKE 35MS', POKE_POSE_BLEND_MS);

  const btnChain = makeBtn('CHAIN SEQUENCE', 'Run idle to windup to strike to flinch to idle sequence', () => runPoseChain(), true);
  btnChain.dataset.control = 'chain';
  const btnBurst = makeBtn('BURST POOLS', 'Spawn priority-protected combatFx glow burst and floater', () => triggerPoolBurst());
  btnBurst.dataset.control = 'burst';
  const btnBiome = makeBtn('BIOME PRISON CELLS', 'Cycle 8 arena biomes', () => setBiomeIndex((biomeIndex + 1) % BIOMES.length));
  btnBiome.dataset.control = 'biome';
  rowPoses.append(btnChain, btnBurst, btnBiome);

  const rowTimeAndView = makeEl('div', 'devlab-row');
  const btnSpeed1x = makeBtn('1.0X', 'Run at normal speed', () => { setPaused(false); setTimeScale(1); });
  const btnSpeedSlow = makeBtn('0.25X SLOW', 'Run at quarter slow motion', () => { setPaused(false); setTimeScale(0.25); });
  btnSpeedSlow.dataset.control = 'slowmo';
  const btnPause = makeBtn('PAUSE', 'Toggle clock pause', () => setPaused(!clock.isPaused()));
  btnPause.dataset.control = 'pause';
  const btnStepFrame = makeBtn('+1 FRAME', 'Step one 12 FPS frame forward', () => { setPaused(true); stepManualMs(IDLE_FRAME_DURATION_MS); });

  const scrubWrap = makeEl('label', 'devlab-scrub-wrap');
  const scrubText = makeEl('span', 'devlab-scrub-label numeric', 'SCRUB F0');
  const scrubInput = makeEl('input', 'devlab-scrubber');
  scrubInput.type = 'range';
  scrubInput.min = '0';
  scrubInput.max = String(IDLE_FRAME_COUNT - 1);
  scrubInput.step = '1';
  scrubInput.value = '0';
  scrubInput.setAttribute('aria-label', '12 FPS idle frame scrubber');
  scrubInput.addEventListener('input', () => {
    const idx = Number.parseInt(scrubInput.value, 10);
    scrubIdleFrame(Number.isFinite(idx) ? idx : 0);
  });
  scrubWrap.append(scrubText, scrubInput);

  const btnViewFit = makeBtn('480X270 FIT', '480x270 integer fit preview', () => { portraitPreviewFit = false; setViewportMode('integer-fit'); });
  const btnViewCover = makeBtn('480X270 COVER', '480x270 non-16:9 desktop integer cover', () => { portraitPreviewFit = false; setViewportMode('desktop-cover'); });
  const btnViewPortrait = makeBtn('320X210 PORTRAIT', '320x210 Portrait crop preview', () => { portraitPreviewFit = true; setViewportMode('portrait-crop'); });
  btnViewPortrait.dataset.control = 'portrait';

  const btnLightMode = makeBtn('LIGHT COMPOSITED', 'Cycle colorBuf and lightBuf inspection', () => {
    const curr = compositor.getDebugView();
    setBufferView(curr === 'composited' ? 'light-only' : curr === 'light-only' ? 'color-only' : 'composited');
  });
  btnLightMode.dataset.control = 'lightview';

  rowTimeAndView.append(btnSpeed1x, btnSpeedSlow, btnPause, btnStepFrame, scrubWrap, btnViewFit, btnViewCover, btnViewPortrait, btnLightMode);
  deck.append(rowRig, rowPoses, rowTimeAndView);
  shell.append(topBar, stageWrap, deck);
  root.replaceChildren(shell);

  function cancelChainTasks(): void {
    while (scheduledChainTaskIds.length > 0) {
      const id = scheduledChainTaskIds.pop();
      if (id !== undefined) clock.cancelTask(id);
    }
  }

  function syncRigPositions(): void {
    for (const id of SKELETON_ARCHETYPE_IDS) {
      rigs[id].setFacing(facing);
      rigs[id].setRootX(selection === 'ALL_5' ? LINEUP_X[id] : LOGICAL_WIDTH * 0.5);
    }
  }

  function activeRigList(): readonly SkeletonRig[] {
    return selection === 'ALL_5' ? SKELETON_ARCHETYPE_IDS.map((id) => rigs[id]) : [rigs[selection]];
  }

  function syncButtonStates(): void {
    for (const [key, btn] of rigButtons.entries()) btn.classList.toggle('is-active', key === selection);
    for (const [poseKey, btn] of poseButtons.entries()) btn.classList.toggle('is-active', poseKey === activePoseId);
    btnFacing.textContent = facing === 1 ? 'FACING +X' : 'FACING -X';
    btnGizmos.textContent = showGizmos ? 'GIZMOS ON' : 'GIZMOS OFF';
    btnGizmos.classList.toggle('is-active', showGizmos);

    const paused = clock.isPaused();
    const scale = clock.getTimeScale();
    btnPause.textContent = paused ? 'RESUME' : 'PAUSE';
    btnPause.classList.toggle('is-active', paused);
    btnSpeed1x.classList.toggle('is-active', !paused && Math.abs(scale - 1) < 0.01);
    btnSpeedSlow.classList.toggle('is-active', !paused && Math.abs(scale - 0.25) < 0.01);

    btnViewFit.classList.toggle('is-active', viewportMode === 'integer-fit' && !portraitPreviewFit);
    btnViewCover.classList.toggle('is-active', viewportMode === 'desktop-cover');
    btnViewPortrait.classList.toggle('is-active', viewportMode === 'portrait-crop');

    const view = compositor.getDebugView();
    btnLightMode.textContent = view === 'composited' ? 'LIGHT COMPOSITED' : view === 'light-only' ? 'LIGHTBUF ONLY' : 'COLORBUF ONLY';
    btnLightMode.classList.toggle('is-active', view !== 'composited');

    const biome = BIOMES[biomeIndex] ?? BIOMES[0];
    if (biome) btnBiome.textContent = `BIOME ${biome.name.toUpperCase()}`;
  }

  function stepSimulation(simDtMs: number, simTimeMs: number): void {
    const biome = BIOMES[biomeIndex] ?? BIOMES[0];
    if (simDtMs > 0 && biome) {
      ambientAccumulatorMs += simDtMs;
      while (ambientAccumulatorMs >= 140) {
        ambientAccumulatorMs -= 140;
        const glowing = biome.ambientParticleKind === 'ember' || biome.ambientParticleKind === 'rune_mote';
        pools.spawnAmbient({
          kind: biome.ambientParticleKind,
          maxLifeMs: 2200,
          x: rng.nextInt(12, LOGICAL_WIDTH - 12),
          y: FLOOR_Y - rng.nextInt(6, 128),
          vx: (rng.next() - 0.5) * 10,
          vy: -6 - rng.next() * 9,
          colorHex: biome.palette.rimLight,
          lightColorHex: glowing ? biome.palette.torchGlow : null,
          lightRadiusPx: 6,
          lightIntensity: 0.3,
          driftAmpPx: 6,
          driftPhaseRad: rng.next() * 6.28,
        });
      }
      pools.stepAll(simDtMs);
    }
    for (const id of SKELETON_ARCHETYPE_IDS) rigs[id].step(simDtMs, simTimeMs);
  }

  function renderFrame(): void {
    const biome = BIOMES[biomeIndex] ?? BIOMES[0];
    if (!biome) return;

    drawTestStageBackdrop(compositor, biome, showGizmos);
    pools.renderAmbientAndBackFx(compositor);

    const visibleRigs = activeRigList();
    for (let i = 0; i < visibleRigs.length; i += 1) {
      const rig = visibleRigs[i];
      if (!rig) continue;
      rig.render(compositor, { biomeRimHex: biome.palette.rimLight });
      if (showGizmos) {
        rig.renderGizmos(compositor, { showLabels: selection !== 'ALL_5', showHurtbox: true });
        if (selection === 'ALL_5') {
          const id = rig.getArchetypeId();
          const hb = rig.getSockets().hurtbox;
          compositor.drawPixelText(SHORT_NAMES[id], rig.getRootX(), Math.max(8, hb.y - 9), '#e2b144', {
            align: 'center', outlineHex: INK_CONTOUR_HEX,
          });
        }
      }
    }

    pools.renderFrontFxAndFloaters(compositor);

    const rect = stageWrap.getBoundingClientRect();
    const cw = rect.width > 0 ? rect.width : LOGICAL_WIDTH * 2;
    const ch = rect.height > 0 ? rect.height : LOGICAL_HEIGHT * 2;
    const layout = compositor.present(arenaCanvas, cw, ch, viewportMode, LOGICAL_WIDTH * 0.5);

    const simMs = clock.getSimTimeMs();
    const fIdx = get12FpsFrameIndex(simMs);
    const leadRig = visibleRigs[0] ?? rigs.Humanoid;
    const blendPct = snapPx(leadRig.getBlendAlpha() * 100);
    const poolStats = pools.getTelemetry();

    pillClock.textContent = `T ${snapPx(simMs)}MS F${fIdx} ${clock.getTimeScale().toFixed(2)}X`;
    pillPose.textContent = `POSE ${leadRig.getPoseId().toUpperCase()} ${blendPct}%`;
    pillLight.textContent = `LIGHT ${compositor.getLightAlpha().toFixed(2)} PX ${compositor.countLitPixels()}`;
    pillPools.textContent = `AMB ${poolStats.ambient.activeCount}:${poolStats.ambient.capacity} FX ${poolStats.combatFx.activeCount}:${poolStats.combatFx.capacity} FLT ${poolStats.floater.activeCount}:${poolStats.floater.capacity}`;
    pillViewport.textContent = `${layout.sourceWidth}X${layout.sourceHeight} ${layout.scale}X`;
    scrubText.textContent = `SCRUB F${fIdx}`;
    if (!clock.isPaused()) scrubInput.value = String(fIdx);
  }

  function setSelection(next: DevLabSelection): void { selection = next; syncRigPositions(); syncButtonStates(); renderFrame(); }
  function setFacing(next: FacingDirection): void { facing = next; syncRigPositions(); syncButtonStates(); renderFrame(); }
  function setGizmos(enabled: boolean): void { showGizmos = enabled; syncButtonStates(); renderFrame(); }

  function setPose(poseId: SkeletonPoseId, blendMs?: number): void {
    activePoseId = poseId;
    for (const id of SKELETON_ARCHETYPE_IDS) {
      if (poseId === 'poke') rigs[id].triggerPoke();
      else rigs[id].setPose(poseId, blendMs !== undefined ? { blendMs } : undefined);
    }
    syncButtonStates();
    renderFrame();
  }

  function runPoseChain(): void {
    cancelChainTasks();
    if (clock.isPaused()) clock.setPaused(false);
    setPose('windup', 70);
    scheduledChainTaskIds.push(
      clock.scheduleSim(240, () => setPose('strike', 65), { scopeToPhase: false }),
      clock.scheduleSim(480, () => setPose('flinch', 65), { scopeToPhase: false }),
      clock.scheduleSim(720, () => setPose('idle', 75), { scopeToPhase: false }),
    );
    syncButtonStates();
  }

  function setPaused(paused: boolean): void { clock.setPaused(paused); syncButtonStates(); renderFrame(); }
  function setTimeScale(scale: number): void { clock.setTimeScale(scale); syncButtonStates(); renderFrame(); }

  function stepManualMs(deltaMs: number): void {
    const safeDelta = Math.max(0, deltaMs);
    const prevPaused = clock.isPaused();
    const prevScale = clock.getTimeScale();
    if (prevPaused) clock.setPaused(false);
    clock.setTimeScale(1);

    let remaining = safeDelta;
    let fakeNow = (clock.getDisplayTimeMs() || 1000) + 16;
    clock.step(fakeNow);
    while (remaining > 0) {
      const chunk = Math.min(40, remaining);
      fakeNow += chunk;
      const tick = clock.step(fakeNow);
      stepSimulation(tick.simDtMs, tick.simTimeMs);
      remaining -= chunk;
    }

    clock.setTimeScale(prevScale);
    if (prevPaused) clock.setPaused(true);
    syncButtonStates();
    renderFrame();
  }

  function scrubIdleFrame(frameIndex: number): void {
    const clampedFrame = ((Math.floor(frameIndex) % IDLE_FRAME_COUNT) + IDLE_FRAME_COUNT) % IDLE_FRAME_COUNT;
    clock.setPaused(true);
    const targetTimeMs = clampedFrame * IDLE_FRAME_DURATION_MS + 1;
    for (const id of SKELETON_ARCHETYPE_IDS) rigs[id].scrubToTime(targetTimeMs);
    scrubInput.value = String(clampedFrame);
    scrubText.textContent = `SCRUB F${clampedFrame}`;
    syncButtonStates();
    renderFrame();
  }

  function setViewportMode(mode: ViewportScaleMode): void { viewportMode = mode; syncButtonStates(); renderFrame(); }
  function setBufferView(view: BufferDebugView): void { compositor.setDebugView(view); syncButtonStates(); renderFrame(); }

  function setBiomeIndex(index: number): void {
    biomeIndex = ((index % BIOMES.length) + BIOMES.length) % BIOMES.length;
    const biome = BIOMES[biomeIndex];
    if (biome) {
      for (const id of SKELETON_ARCHETYPE_IDS) rigs[id].setFloorY(biome.floorY);
    }
    syncButtonStates();
    renderFrame();
  }

  function triggerPoolBurst(): void {
    emitDevLabPoolBurst(pools, activeRigList(), facing, rng);
    renderFrame();
  }

  function clearPools(): void { pools.clearAll(); renderFrame(); }

  const handleResize = (): void => renderFrame();
  window.addEventListener('resize', handleResize);

  const driver = new ClockDriver(clock, {
    onTick: (tick) => {
      if (!tick.isPaused && tick.simDtMs > 0) stepSimulation(tick.simDtMs, tick.simTimeMs);
      renderFrame();
    },
  });

  syncRigPositions();
  syncButtonStates();
  driver.start();
  renderFrame();

  const controller: DevLabController = {
    setSelection,
    setFacing,
    setGizmos,
    setPose,
    runPoseChain,
    setPaused,
    setTimeScale,
    stepManualMs,
    scrubIdleFrame,
    setViewportMode,
    setBufferView,
    setBiomeIndex,
    triggerPoolBurst,
    clearPools,
    renderNow: renderFrame,
    getSnapshot(): DevLabSnapshot {
      const lead = activeRigList()[0] ?? rigs.Humanoid;
      const stats = pools.getTelemetry();
      const biome = BIOMES[biomeIndex] ?? BIOMES[0];
      return {
        selection,
        facing,
        showGizmos,
        poseId: lead.getPoseId(),
        blendAlpha: lead.getBlendAlpha(),
        idleFrame: lead.getSolvedFrame().idleFrameIndex,
        simTimeMs: clock.getSimTimeMs(),
        timeScale: clock.getTimeScale(),
        paused: clock.isPaused(),
        viewportMode,
        bufferView: compositor.getDebugView(),
        biomeId: biome ? biome.id : 'overworld_prison_cells',
        litPixels: compositor.countLitPixels(),
        lightAlpha: compositor.getLightAlpha(),
        ambientActive: stats.ambient.activeCount,
        combatFxActive: stats.combatFx.activeCount,
        floaterActive: stats.floater.activeCount,
      };
    },
    getCanvas: () => arenaCanvas,
    dispose(): void {
      cancelChainTasks();
      window.removeEventListener('resize', handleResize);
      driver.dispose();
    },
  };

  window.__MATHINIK_DEVLAB__ = controller;
  return controller;
}
