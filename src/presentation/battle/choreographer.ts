import type { DamageType } from '../../core/combat/combat_types.ts';
import { SeededRng } from '../../core/rng.ts';
import { type ActionHit, type ActionScript, getActionTotalDurationMs } from '../../core/timing/action_schema.ts';
import type { ClockTick, MasterClock } from '../../core/timing/master_clock.ts';
import { getWeaponById } from '../../data/weapons.ts';
import { WeaponTipTrailBuffer } from '../render/anim_clip.ts';
import {
  DEFAULT_WEAPON_CLIP_REGISTRY, MIN_REGISTERED_VICTORY_FLOURISH_MS, type WeaponClipRegistry,
  applyVictoryFlourishPlayback, applyWeaponIdlePlayback,
  dispatchAttackerPhasePlayback, stepIdleWeaponRig, verdictToClipSlot,
} from '../render/clips/clip_registry.ts';
import { FLOOR_Y } from '../render/compositor.ts';
import type { MeleePosePhase, MeleeWeaponId } from '../render/melee_poses.ts';
import type { RenderPools } from '../render/pools.ts';
import { ARCHETYPE_SPECS, type SkeletonArchetypeId, SkeletonRig, get12FpsFrameIndex } from '../render/skeletons.ts';
import { type WeaponPerspectiveState, computeMeleeAimAngle, computeMeleeDashX } from '../render/weapon_renderer.ts';
import type {
  BattleSceneSnapshot, DodgeGhostState, DroppedWeaponState, EquipGlintState,
  GlintEffectState, LanePreset, MeleeActionRequest, TriggeredHitGateLog,
} from './battle_types.ts';
import {
  BattleCamera, DESKTOP_ENEMY_X, DESKTOP_HERO_X, MAX_CAMERA_LEAD_DESKTOP,
  MAX_CAMERA_LEAD_PORTRAIT, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X,
} from './camera.ts';
import {
  BLADE_FX_SPARK_TAIL_MS, DODGE_GHOST_DECAY_MS, EQUIP_SWAP_DURATION_MS, type FlinchTracker,
  HIT_FLASH_DURATION_MS, type HitFlashTracker, LETHAL_HITSTOP_MS, type LiveActionState, MAX_SHAKE_PX,
  POST_RETURN_STANDUP_DELAY_MS, RAPID_HIT_DARK_GAP_MS, RAPID_HIT_FLASH_DECAY_MS,
  VICTORY_FLOURISH_DURATION_MS, type VerticalLaunchTracker, applyAttackerPose,
  createHitFlashTracker, createLiveActionState, createVerticalLaunchTracker,
  getFinisherGlintDurationMs, getScriptForVerdict, resolveHitFlashHex, spawnAirPullParticle,
  spawnGroundDustFx, stepCoiledBackHopReturn, stepDefenderReactionState, stepHitFlash,
  triggerHitFlash,
} from './choreographer_fx.ts';
import {
  DEATH_FREEZE_MS, DEATH_TOTAL_TRAGIC_MS, beginTragicCollapse, createCollapseTracker,
  createDodgeTracker, stepDodgeGhosts, stepDroppedWeaponPhysics, triggerProgressiveDodgeHit,
} from './dodge_death.ts';
import {
  type ActiveSlashEntry, type EquipSwapState, applyDefenderHitReaction, buildBattleSceneSnapshot,
  buildBladeLockedSlashEntry, createEquipSwapState, emitHitFeedbackFx, findSpearRecoilHitIndex,
  recordAttackerWeaponTip, resolveActionDashX, resolveFinisherGlintAnchor,
  snapOffBladeLockedSlashEntries, spawnBacklashFeedback, spawnDodgeFloater, spawnWhiffFeedback,
  stepBladeLockedSlashEntries, stepEquipSwapState,
} from './equip_and_arcs.ts';

export {
  BLADE_FX_SPARK_TAIL_MS, DEATH_FREEZE_MS, DEATH_TOTAL_TRAGIC_MS, DESKTOP_ENEMY_X,
  DESKTOP_HERO_X, DODGE_GHOST_DECAY_MS, EQUIP_SWAP_DURATION_MS, HIT_FLASH_DURATION_MS,
  LETHAL_HITSTOP_MS, MAX_CAMERA_LEAD_DESKTOP, MAX_CAMERA_LEAD_PORTRAIT, MAX_SHAKE_PX,
  MIN_REGISTERED_VICTORY_FLOURISH_MS, PORTRAIT_ENEMY_X, PORTRAIT_HERO_X,
  POST_RETURN_STANDUP_DELAY_MS, RAPID_HIT_DARK_GAP_MS, RAPID_HIT_FLASH_DECAY_MS,
  VICTORY_FLOURISH_DURATION_MS,
};

export interface BattleChoreographerConfig {
  readonly clock: MasterClock;
  readonly pools: RenderPools;
  readonly clipRegistry?: WeaponClipRegistry | undefined;
  readonly attackerArchetype?: SkeletonArchetypeId | undefined;
  readonly defenderArchetype?: SkeletonArchetypeId | undefined;
  readonly attackerWeapon?: MeleeWeaponId | undefined;
  readonly defenderWeapon?: MeleeWeaponId | null | undefined;
  readonly holsterWeapon?: MeleeWeaponId | null | undefined;
  readonly lanePreset?: LanePreset | undefined;
  readonly rngSeed?: number | undefined;
}

export class BattleChoreographer {
  private readonly clock: MasterClock;
  private readonly pools: RenderPools;
  private readonly clipRegistry: WeaponClipRegistry;
  private readonly rng: SeededRng;
  private readonly camera = new BattleCamera();
  private readonly tipTrail = new WeaponTipTrailBuffer(12);
  private readonly attackerRig: SkeletonRig;
  private readonly defenderRig: SkeletonRig;

  private lanePreset: LanePreset;
  private attackerWeapon: MeleeWeaponId;
  private defenderWeapon: MeleeWeaponId | null;
  private holsterWeapon: MeleeWeaponId | null;
  private defenderMaxHp = 180;
  private defenderHp = 180;
  private attackerHomeX = DESKTOP_HERO_X;
  private defenderHomeX = DESKTOP_ENEMY_X;
  private currentDashX = DESKTOP_HERO_X + 60;
  private attackerPerspective: WeaponPerspectiveState = 'profile';
  private attackerCustomOrigin: { readonly x: number; readonly y: number } | null = null;
  private attackerSwingAngleRad = 0;
  private attackerAimRad = 0;
  private clipTrailActive = false;
  private activeGlint: GlintEffectState | null = null;
  private equipGlint: EquipGlintState | null = null;
  private lastIdleFrameIdx = -1;

  private liveAction: LiveActionState | null = null;
  private equipSwap: EquipSwapState | null = null;
  private victoryFlourishElapsedMs = -1;
  private victoryFlourishDurationMs = VICTORY_FLOURISH_DURATION_MS;
  private readonly triggeredGates: TriggeredHitGateLog[] = [];
  private readonly slashArcs: ActiveSlashEntry[] = [];
  private readonly defenderDodgeGhosts: DodgeGhostState[] = [];
  private defenderDroppedWeapon: DroppedWeaponState | null = null;

  private attackerHitFlash: HitFlashTracker = createHitFlashTracker();
  private defenderHitFlash: HitFlashTracker = createHitFlashTracker();
  private defenderFlinch: FlinchTracker = { tier: 0, remainingMs: 0 };
  private defenderLaunch: VerticalLaunchTracker = createVerticalLaunchTracker();
  private defenderDodge = createDodgeTracker();
  private defenderCollapse = createCollapseTracker();
  private lethalFreezePending = false;

  constructor(config: BattleChoreographerConfig) {
    this.clock = config.clock;
    this.pools = config.pools;
    this.clipRegistry = config.clipRegistry ?? DEFAULT_WEAPON_CLIP_REGISTRY;
    this.rng = new SeededRng(config.rngSeed ?? 0x2b1c0de);
    this.lanePreset = config.lanePreset ?? 'desktop';
    this.attackerWeapon = config.attackerWeapon ?? 'sword';
    this.defenderWeapon = config.defenderWeapon !== undefined ? config.defenderWeapon : 'sword';
    this.holsterWeapon = config.holsterWeapon !== undefined ? config.holsterWeapon : null;
    this.attackerHomeX = this.lanePreset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
    this.defenderHomeX = this.lanePreset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
    this.attackerRig = new SkeletonRig({ archetypeId: config.attackerArchetype ?? 'Humanoid', rootX: this.attackerHomeX, floorY: FLOOR_Y, facing: 1 });
    this.defenderRig = new SkeletonRig({ archetypeId: config.defenderArchetype ?? 'Humanoid', rootX: this.defenderHomeX, floorY: FLOOR_Y, facing: -1 });
    this.applyWeaponIdleStances(0);
    this.lastIdleFrameIdx = get12FpsFrameIndex(this.clock.getSimTimeMs());
    this.recomputeStandoffDashX();
  }

  getAttackerRig(): SkeletonRig { return this.attackerRig; }
  getDefenderRig(): SkeletonRig { return this.defenderRig; }
  getAttackerWeapon(): MeleeWeaponId { return this.attackerWeapon; }
  getHolsterWeapon(): MeleeWeaponId | null { return this.holsterWeapon; }
  getLanePreset(): LanePreset { return this.lanePreset; }
  getDashX(): number { return this.currentDashX; }
  getCamera(): BattleCamera { return this.camera; }
  getCameraLeadX(): number { return this.camera.x; }
  getWeaponTipTrail(): WeaponTipTrailBuffer { return this.tipTrail; }
  getClipRegistry(): WeaponClipRegistry { return this.clipRegistry; }
  getVictoryFlourishDurationMs(): number { return this.clipRegistry.getVictoryFlourishDurationMs(this.attackerWeapon); }
  isActionRunning(): boolean { return this.liveAction !== null; }
  isEquipSwapRunning(): boolean { return this.equipSwap !== null; }
  isVictoryFlourishRunning(): boolean { return this.victoryFlourishElapsedMs >= 0; }

  setAttackerWeapon(weaponId: MeleeWeaponId): void {
    this.attackerWeapon = weaponId;
    this.attackerPerspective = weaponId === 'gauntlets' ? 'fitted_gauntlet' : 'profile';
    this.recomputeStandoffDashX();
    if (!this.liveAction && !this.equipSwap && this.victoryFlourishElapsedMs < 0) this.applyWeaponIdleStances(0);
  }

  setHolsterWeapon(weaponId: MeleeWeaponId | null): void { this.holsterWeapon = weaponId === 'gauntlets' ? null : weaponId; }
  setAttackerArchetype(archetypeId: SkeletonArchetypeId): void { this.attackerRig.setArchetypeId(archetypeId); this.resetCombatState(); }
  setFloorY(floorY: number): void { this.attackerRig.setFloorY(floorY); this.defenderRig.setFloorY(floorY); }
  setDefenderArchetype(archetypeId: SkeletonArchetypeId): void {
    this.defenderRig.setArchetypeId(archetypeId);
    this.defenderWeapon = archetypeId === 'Humanoid' ? 'sword' : archetypeId === 'HeavyBrute' ? 'axe_2h' : null;
    this.resetCombatState();
  }
  setLanePreset(preset: LanePreset): void {
    this.lanePreset = preset;
    this.attackerHomeX = preset === 'portrait' ? PORTRAIT_HERO_X : DESKTOP_HERO_X;
    this.defenderHomeX = preset === 'portrait' ? PORTRAIT_ENEMY_X : DESKTOP_ENEMY_X;
    this.resetCombatState();
  }

  resetCombatState(): void {
    this.clock.clearHitstop(); this.camera.reset(); this.tipTrail.clear();
    this.liveAction = null; this.equipSwap = null; this.victoryFlourishElapsedMs = -1;
    this.victoryFlourishDurationMs = this.clipRegistry.getVictoryFlourishDurationMs(this.attackerWeapon);
    this.triggeredGates.length = 0; this.slashArcs.length = 0; this.defenderDodgeGhosts.length = 0;
    this.defenderDroppedWeapon = null; this.activeGlint = null; this.equipGlint = null;
    this.attackerCustomOrigin = null; this.attackerSwingAngleRad = 0; this.attackerAimRad = 0; this.clipTrailActive = false;
    this.attackerHitFlash = createHitFlashTracker(); this.defenderHitFlash = createHitFlashTracker();
    this.defenderFlinch = { tier: 0, remainingMs: 0 }; this.defenderLaunch.active = false;
    this.defenderDodge = createDodgeTracker(); this.defenderCollapse = createCollapseTracker();
    this.lethalFreezePending = false; this.defenderHp = this.defenderMaxHp;
    for (const [rig, x, facing] of [[this.attackerRig, this.attackerHomeX, 1], [this.defenderRig, this.defenderHomeX, -1]] as const) {
      rig.setIKOverride(null); rig.setFacing(facing); rig.setRootX(x); rig.setAirborneLiftPx(0); rig.setCollapseProgress(0);
    }
    this.applyWeaponIdleStances(0);
    this.lastIdleFrameIdx = get12FpsFrameIndex(this.clock.getSimTimeMs());
    this.recomputeStandoffDashX();
  }

  playVictoryFlourish(): void {
    this.liveAction = null; this.equipSwap = null; this.slashArcs.length = 0; this.equipGlint = null;
    this.camera.setIdleTarget();
    this.attackerRig.setRootX(this.attackerHomeX); this.attackerRig.setAirborneLiftPx(0);
    this.victoryFlourishElapsedMs = 0;
    const res = applyVictoryFlourishPlayback(this.attackerRig, this.attackerWeapon, 0, get12FpsFrameIndex(this.clock.getSimTimeMs()), 75, this.clipRegistry);
    this.victoryFlourishDurationMs = res.durationMs;
    this.attackerPerspective = res.perspectiveState; this.attackerSwingAngleRad = res.weaponAngleRad; this.clipTrailActive = res.trailActive;
    spawnGroundDustFx(this.pools, this.rng, this.attackerHomeX, FLOOR_Y, 5, '#c6d4e1');
  }

  playEquipSwap(targetWeaponId: MeleeWeaponId, keepHolster = true): void {
    if (targetWeaponId === this.attackerWeapon) return;
    this.liveAction = null; this.victoryFlourishElapsedMs = -1; this.slashArcs.length = 0;
    this.activeGlint = null; this.equipGlint = null; this.clipTrailActive = false;
    this.camera.setIdleTarget();
    this.attackerRig.setIKOverride(null); this.attackerRig.setRootX(this.attackerHomeX); this.attackerRig.setAirborneLiftPx(0);
    const fromWeapon = this.attackerWeapon;
    this.equipSwap = createEquipSwapState(fromWeapon, targetWeaponId, keepHolster);
    applyAttackerPose(this.attackerRig, fromWeapon, fromWeapon === 'gauntlets' ? 'gauntlet_unequip' : 'equip_stow', false, 0, get12FpsFrameIndex(this.clock.getSimTimeMs()), 0, 55);
  }

  playMeleeAction(request: MeleeActionRequest): ActionScript {
    this.attackerWeapon = request.weaponId;
    this.resetCombatState();
    const script = getScriptForVerdict(request.weaponId, request.verdict);
    const damageType: DamageType = request.damageType ?? 'PHYSICAL';
    this.defenderMaxHp = Math.max(1, request.targetMaxHp ?? 180);
    this.defenderHp = Math.max(1, Math.min(this.defenderMaxHp, request.targetHp ?? this.defenderMaxHp));
    const defaultDmg = request.verdict === 'Crit' ? 68 : request.verdict === 'Graze' ? 14 : request.verdict === 'Backlash' ? 18 : 34;
    const rawDamage = request.forceLethal ? Math.max(this.defenderHp + 40, request.totalDamage ?? defaultDmg) : (request.totalDamage ?? defaultDmg);
    const dashX = resolveActionDashX(request.weaponId, request.verdict, script.dashMs, this.attackerHomeX, this.defenderHomeX, this.recomputeStandoffDashX(), this.defenderRig.getSockets().hurtbox.x);
    if (request.verdict === 'Backlash') this.camera.lockBacklash();
    this.currentDashX = dashX;
    this.liveAction = createLiveActionState(
      request, script, verdictToClipSlot(request.verdict), damageType, rawDamage, dashX, getActionTotalDurationMs(script),
    );
    this.dispatchPhase(this.liveAction, 'windup', 0, get12FpsFrameIndex(this.clock.getSimTimeMs()), request.verdict === 'Backlash' ? 0 : 65, 0);
    return script;
  }

  step(tick: ClockTick): void {
    const { displayDtMs: displayDt, simDtMs: simDt } = tick;
    if (displayDt > 0) this.pools.combatFxPool.step(displayDt);
    this.camera.step(displayDt, simDt);
    stepHitFlash(this.attackerHitFlash, displayDt, simDt, tick.hitstopActive);
    stepHitFlash(this.defenderHitFlash, displayDt, simDt, tick.hitstopActive);
    if (simDt <= 0) return;

    if (this.lethalFreezePending) { this.lethalFreezePending = false; this.startDefenderCollapse(); }
    this.pools.ambientPool.step(simDt);
    this.pools.floaterPool.step(simDt);
    stepDodgeGhosts(this.defenderDodgeGhosts, simDt);
    this.defenderDroppedWeapon = stepDroppedWeaponPhysics(this.defenderDroppedWeapon, simDt, (x) => spawnGroundDustFx(this.pools, this.rng, x, FLOOR_Y, 5, '#9b93a8'));

    const idleIdx = get12FpsFrameIndex(this.clock.getSimTimeMs());
    if (this.equipSwap) {
      const res = stepEquipSwapState(this.equipSwap, this.attackerRig, this.pools, this.rng, idleIdx, simDt);
      if (res.swappedWeapon) { this.attackerWeapon = res.swappedWeapon; this.recomputeStandoffDashX(); }
      if (res.swappedHolster !== undefined) this.holsterWeapon = res.swappedHolster;
      this.attackerPerspective = res.perspective; this.attackerCustomOrigin = res.customOrigin; this.equipGlint = res.glint;
      if (res.done) { this.equipSwap = null; this.applyWeaponIdleStances(65); }
    } else if (this.victoryFlourishElapsedMs >= 0) {
      this.stepVictoryFlourish(simDt, idleIdx);
    } else {
      this.stepLiveAction(simDt, idleIdx);
    }

    stepDefenderReactionState({
      rig: this.defenderRig, homeX: this.defenderHomeX, weaponId: this.defenderWeapon, idleIdx,
      heroReturnedHome: this.liveAction === null || this.liveAction.heroReturnedHome,
      attackerReturningHome: this.liveAction === null || this.liveAction.returningHome,
      flinch: this.defenderFlinch, launch: this.defenderLaunch, dodge: this.defenderDodge,
      collapse: this.defenderCollapse, dodgeGhosts: this.defenderDodgeGhosts,
      onGroundDust: (x, count, colorHex) => spawnGroundDustFx(this.pools, this.rng, x, FLOOR_Y, count, colorHex),
      onCameraShake: (amp, dur) => this.camera.triggerShake(amp, dur),
      onStartCollapse: () => this.startDefenderCollapse(),
    }, simDt);

    this.attackerRig.step(simDt, tick.simTimeMs);
    this.defenderRig.step(simDt, tick.simTimeMs);
    stepBladeLockedSlashEntries(this.slashArcs, this.attackerRig, this.defenderRig, this.attackerAimRad, this.attackerPerspective, this.pools, this.rng, simDt);
    recordAttackerWeaponTip(this.tipTrail, this.attackerRig, this.attackerWeapon, this.attackerAimRad, this.attackerSwingAngleRad, this.attackerPerspective, this.clipTrailActive || this.slashArcs.length > 0);
  }

  getSnapshot(): BattleSceneSnapshot {
    return buildBattleSceneSnapshot({
      lanePreset: this.lanePreset, activeScript: this.liveAction ? this.liveAction.script : null,
      activeVerdict: this.liveAction ? this.liveAction.request.verdict : null,
      actionRunning: this.liveAction !== null, equipSwapRunning: this.equipSwap !== null,
      victoryFlourishRunning: this.victoryFlourishElapsedMs >= 0,
      actionElapsedMs: this.liveAction ? this.liveAction.elapsedMs : 0,
      actionDurationMs: this.liveAction ? this.liveAction.totalDurationMs : 0,
      dashX: this.currentDashX, camera: this.camera.getSnapshot(),
      attackerRig: this.attackerRig, defenderRig: this.defenderRig,
      attackerHomeX: this.attackerHomeX, defenderHomeX: this.defenderHomeX,
      attackerWeapon: this.attackerWeapon, defenderWeapon: this.defenderWeapon, holsterWeapon: this.holsterWeapon,
      attackerPerspective: this.attackerPerspective, attackerCustomOrigin: this.attackerCustomOrigin,
      attackerSwingAngleRad: this.attackerSwingAngleRad, attackerAimRad: this.attackerAimRad,
      attackerHitFlashHex: resolveHitFlashHex(this.attackerHitFlash),
      defenderHitFlashHex: resolveHitFlashHex(this.defenderHitFlash),
      defenderFallen: this.defenderCollapse.active && this.defenderRig.getCollapseProgress() >= 0.45,
      defenderLaunched: this.defenderLaunch.active, defenderDroppedWeapon: this.defenderDroppedWeapon,
      defenderDodgeGhosts: this.defenderDodgeGhosts, slashArcs: this.slashArcs, activeGlint: this.activeGlint,
      equipGlint: this.equipGlint, defenderHp: this.defenderHp, defenderMaxHp: this.defenderMaxHp,
      dodgeStepCount: this.defenderDodge.stepCount, lastDodgePoseKind: this.defenderDodge.lastPoseKind,
      deathBeat: this.lethalFreezePending ? 'freeze' : this.defenderCollapse.beat,
      triggeredGates: this.triggeredGates,
    });
  }

  private recomputeStandoffDashX(): number {
    const defSpec = ARCHETYPE_SPECS[this.defenderRig.getArchetypeId()];
    this.currentDashX = computeMeleeDashX({
      attackerHomeX: this.attackerHomeX, attackerFacing: 1, weaponReachPx: getWeaponById(this.attackerWeapon).reachPx,
      targetHurtboxX: this.defenderRig.getSockets().hurtbox.centerX, targetFootX: this.defenderHomeX, targetBodyHalfW: defSpec.hurtboxHalfWidthPx,
    });
    return this.currentDashX;
  }

  private applyWeaponIdleStances(blendMs: number): void {
    const simMs = this.clock.getSimTimeMs();
    const idleIdx = get12FpsFrameIndex(simMs);
    const atkRes = applyWeaponIdlePlayback(this.attackerRig, this.attackerWeapon, simMs, idleIdx, blendMs, this.clipRegistry);
    this.attackerPerspective = atkRes.perspectiveState; this.attackerSwingAngleRad = atkRes.weaponAngleRad; this.clipTrailActive = atkRes.trailActive;
    if (this.defenderWeapon) applyWeaponIdlePlayback(this.defenderRig, this.defenderWeapon, simMs, idleIdx, blendMs, this.clipRegistry);
    else { this.defenderRig.setIKOverride(null); this.defenderRig.setPose('idle', { blendMs }); }
  }

  private stepVictoryFlourish(simDt: number, idleIdx: number): void {
    this.victoryFlourishElapsedMs += simDt;
    if (this.clipRegistry.hasClip(this.attackerWeapon, 'victory_flourish')) {
      const res = applyVictoryFlourishPlayback(this.attackerRig, this.attackerWeapon, this.victoryFlourishElapsedMs, idleIdx, 0, this.clipRegistry);
      this.attackerPerspective = res.perspectiveState; this.attackerSwingAngleRad = res.weaponAngleRad; this.clipTrailActive = res.trailActive;
    }
    const progress = Math.min(1, this.victoryFlourishElapsedMs / Math.max(1, this.victoryFlourishDurationMs));
    const anchor = resolveFinisherGlintAnchor(this.attackerRig, this.attackerWeapon);
    this.activeGlint = progress < 0.72 ? { x: anchor.x, y: anchor.y - 4, progress: progress / 0.72 } : null;
    if (this.victoryFlourishElapsedMs >= this.victoryFlourishDurationMs) {
      this.victoryFlourishElapsedMs = -1; this.activeGlint = null; this.clipTrailActive = false; this.attackerSwingAngleRad = 0;
      this.applyWeaponIdleStances(75); this.lastIdleFrameIdx = idleIdx;
    }
  }

  private stepLiveAction(simDt: number, idleIdx: number): void {
    const act = this.liveAction;
    if (!act) {
      this.camera.setIdleTarget();
      const simMs = this.clock.getSimTimeMs();
      const atkIdle = stepIdleWeaponRig(this.attackerRig, this.attackerWeapon, simMs, idleIdx, this.lastIdleFrameIdx, this.clipRegistry);
      if (atkIdle) { this.attackerPerspective = atkIdle.perspectiveState; this.attackerSwingAngleRad = atkIdle.weaponAngleRad; this.clipTrailActive = atkIdle.trailActive; }
      if (this.defenderWeapon && !this.defenderCollapse.active && !this.defenderLaunch.active && !this.defenderDodge.active && this.defenderFlinch.remainingMs <= 0) {
        stepIdleWeaponRig(this.defenderRig, this.defenderWeapon, simMs, idleIdx, this.lastIdleFrameIdx, this.clipRegistry);
      }
      if (idleIdx !== this.lastIdleFrameIdx) this.lastIdleFrameIdx = idleIdx;
      return;
    }

    act.elapsedMs += simDt;
    const { script, request } = act;
    const isPortrait = this.lanePreset === 'portrait';
    const isBacklash = request.verdict === 'Backlash';
    const windupEnd = script.windupMs;
    const dashEnd = windupEnd + script.dashMs;
    const activeEnd = dashEnd + script.activeMs;
    const atkS = this.attackerRig.getSockets();
    const defS = this.defenderRig.getSockets();
    this.attackerAimRad = computeMeleeAimAngle(atkS.hand_main.x, atkS.hand_main.y, defS.hurtbox.centerX, defS.hurtbox.centerY, 1);
    this.activeGlint = null;
    const maxDashSpan = Math.max(1, Math.abs(act.dashX - this.attackerHomeX));
    const hasClip = act.clipSlot !== null && this.clipRegistry.hasClip(request.weaponId, act.clipSlot);

    if (act.elapsedMs < windupEnd) {
      const u = windupEnd > 0 ? act.elapsedMs / windupEnd : 1;
      this.camera.setLeadFromDash(0, maxDashSpan, isPortrait, isBacklash);
      if (request.weaponId === 'greatsword' && !act.windupDustFired && u >= 0.45) {
        act.windupDustFired = true; spawnGroundDustFx(this.pools, this.rng, this.attackerHomeX - 24, FLOOR_Y, 5, '#9b93a8');
      }
      this.dispatchPhase(act, 'windup', 0, idleIdx, 60, u);
      return;
    }

    if (act.elapsedMs < dashEnd && script.dashMs > 0 && !isBacklash) {
      const u = (act.elapsedMs - windupEnd) / script.dashMs;
      const nextX = this.attackerHomeX + (act.dashX - this.attackerHomeX) * (1 - (1 - u) * (1 - u));
      this.attackerRig.setRootX(nextX);
      this.camera.setLeadFromDash(nextX - this.attackerHomeX, maxDashSpan, isPortrait, false);
      if (u < 0.25 && act.lastPoseKey !== 'dash:0') spawnGroundDustFx(this.pools, this.rng, this.attackerHomeX, FLOOR_Y, 5, '#9b93a8');
      this.dispatchPhase(act, 'dash', 0, idleIdx, 45, u);
      return;
    }

    if (act.elapsedMs < activeEnd) {
      this.attackerRig.setRootX(isBacklash ? this.attackerHomeX : act.dashX);
      this.camera.setLeadFromDash(isBacklash ? 0 : act.dashX - this.attackerHomeX, maxDashSpan, isPortrait, isBacklash);
      if (hasClip) this.dispatchPhase(act, 'strike', 0, idleIdx, 0);
      this.stepActiveHits(act, act.elapsedMs - dashEnd, simDt, idleIdx, hasClip);
      return;
    }

    if (act.elapsedMs < act.totalDurationMs) {
      if (!act.returningHome) { act.returningHome = true; snapOffBladeLockedSlashEntries(this.slashArcs, this.pools, this.rng); }
      const recU = script.recoveryMs > 0 ? Math.min(1, (act.elapsedMs - activeEnd) / script.recoveryMs) : 1;
      const res = stepCoiledBackHopReturn({
        attackerRig: this.attackerRig, attackerHomeX: this.attackerHomeX, dashX: act.dashX, dashMs: script.dashMs,
        request, recU, idleIdx, aimElevationRad: this.attackerAimRad,
        pushOffDustFired: act.pushOffDustFired, landingDustFired: act.landingDustFired,
        setPhasePose: (p, hi, ii, b) => { if (!hasClip) this.dispatchPhase(act, p, hi, ii, b); },
        onGroundDust: (x, c, hex) => spawnGroundDustFx(this.pools, this.rng, x, FLOOR_Y, c, hex),
      });
      if (hasClip) this.dispatchPhase(act, 'backhop_air', 0, idleIdx, 0);
      else { this.attackerPerspective = request.weaponId === 'gauntlets' ? 'fitted_gauntlet' : 'profile'; this.attackerSwingAngleRad *= 0.85; }
      this.camera.setLeadFromDash(isBacklash ? 0 : this.attackerRig.getRootX() - this.attackerHomeX, maxDashSpan, isPortrait, isBacklash);
      act.pushOffDustFired = res.pushOffDustFired; act.landingDustFired = res.landingDustFired;
      if (res.heroReturnedHome) act.heroReturnedHome = true;
      return;
    }

    snapOffBladeLockedSlashEntries(this.slashArcs, this.pools, this.rng);
    this.attackerRig.setRootX(this.attackerHomeX); this.attackerRig.setAirborneLiftPx(0); this.attackerRig.setFacing(1);
    this.camera.setLeadFromDash(0, maxDashSpan, isPortrait, isBacklash);
    this.attackerAimRad = 0; this.clipTrailActive = false; act.heroReturnedHome = true; act.returningHome = true;
    this.liveAction = null;
    this.applyWeaponIdleStances(70);
  }

  private dispatchPhase(act: LiveActionState, phase: MeleePosePhase, hitIndex: number, idleIdx: number, blendMs: number, phaseProgress = 1): void {
    const out = dispatchAttackerPhasePlayback({
      rig: this.attackerRig, weaponId: act.request.weaponId, verdict: act.request.verdict,
      clipSlot: act.clipSlot, elapsedMs: act.elapsedMs, phase, hitIndex, idleIdx,
      aimRad: this.attackerAimRad, blendMs, phaseProgress, lastPoseKey: act.lastPoseKey, registry: this.clipRegistry,
    });
    act.lastPoseKey = out.nextPoseKey;
    this.attackerPerspective = out.perspectiveState;
    this.attackerSwingAngleRad = out.weaponAngleRad;
    this.clipTrailActive = out.trailActive;
  }

  private stepActiveHits(act: LiveActionState, activeElapsed: number, simDt: number, idleIdx: number, hasClip: boolean): void {
    const { script, request } = act;
    if (request.verdict === 'Whiff') {
      if (!hasClip) this.dispatchPhase(act, 'whiff', 0, idleIdx, 45);
      if (!act.whiffVisualFired && activeElapsed >= script.activeMs * 0.32) {
        act.whiffVisualFired = true; spawnWhiffFeedback(this.slashArcs, this.pools, this.attackerRig, request.weaponId);
      }
      return;
    }
    if (!hasClip) {
      const recoilIdx = findSpearRecoilHitIndex(request.weaponId, request.verdict, script, act.firedHitIndices, activeElapsed);
      if (recoilIdx >= 0) {
        snapOffBladeLockedSlashEntries(this.slashArcs, this.pools, this.rng);
        this.dispatchPhase(act, 'recoil_cock', recoilIdx, idleIdx, 35);
      }
    }
    if (request.verdict === 'Crit' && script.hits.length >= 2) {
      const lastIdx = script.hits.length - 1;
      const finalHit = script.hits[lastIdx];
      const glintStart = finalHit ? Math.max(0, finalHit.t - getFinisherGlintDurationMs(request.weaponId)) : 0;
      if (finalHit && activeElapsed >= glintStart && activeElapsed < finalHit.t) {
        snapOffBladeLockedSlashEntries(this.slashArcs, this.pools, this.rng);
        if (!hasClip) this.dispatchPhase(act, 'glint', lastIdx, idleIdx, 50);
        const g = resolveFinisherGlintAnchor(this.attackerRig, request.weaponId);
        this.activeGlint = { x: g.x, y: g.y, progress: (activeElapsed - glintStart) / Math.max(1, finalHit.t - glintStart) };
        act.airPullAccumMs += simDt;
        while (act.airPullAccumMs >= 42) { act.airPullAccumMs -= 42; spawnAirPullParticle(this.pools, this.rng, g.x, g.y); }
      }
    }
    for (let i = 0; i < script.hits.length; i += 1) {
      const hit = script.hits[i];
      if (!hit || act.firedHitIndices.has(i) || activeElapsed < hit.t) continue;
      act.firedHitIndices.add(i);
      this.fireImpactGate(act, i, hit, idleIdx, hasClip);
    }
    const lastFired = act.firedHitIndices.size - 1;
    const lastHit = lastFired >= 0 ? script.hits[lastFired] : undefined;
    if (!hasClip && lastHit && activeElapsed > lastHit.t + 110 && this.slashArcs.length === 0 && !this.activeGlint) {
      if (request.weaponId === 'sword' || request.weaponId === 'greatsword') this.dispatchPhase(act, 'follow_through', lastFired, idleIdx, 50);
    }
  }

  private fireImpactGate(act: LiveActionState, hitIndex: number, hit: ActionHit, idleIdx: number, hasClip: boolean): void {
    const { request, script } = act;
    const isFinalHit = hitIndex === script.hits.length - 1;
    const damage = act.hitDamages[hitIndex] ?? 1;

    if (request.verdict === 'Backlash') {
      this.camera.lockBacklash(); this.attackerRig.setRootX(this.attackerHomeX);
      this.dispatchPhase(act, 'backlash', hitIndex, idleIdx, 40);
      triggerHitFlash(this.attackerHitFlash, 'TRUE', hit.freezeMs > 0, false);
      this.clock.triggerHitstop(hit.freezeMs); this.camera.triggerShake(hit.shakePx, 150);
      spawnBacklashFeedback(this.pools, this.rng, this.attackerRig, damage);
      this.triggeredGates.push({ hitIndex, scriptHitT: hit.t, firedAtActionMs: act.elapsedMs, freezeMs: hit.freezeMs, shakePx: hit.shakePx, impactFlash: false, damage, dodged: false, lethal: false });
      return;
    }

    if (!hasClip) this.dispatchPhase(act, request.verdict === 'Graze' ? 'graze' : 'strike', hitIndex, idleIdx, request.verdict === 'Graze' ? 0 : 16);
    snapOffBladeLockedSlashEntries(this.slashArcs, this.pools, this.rng);
    this.slashArcs.push(buildBladeLockedSlashEntry(request.weaponId, request.verdict, hitIndex, isFinalHit, this.attackerRig, this.defenderRig, this.attackerAimRad, this.attackerPerspective));

    const hitDodged = request.forceDodge === true;
    if (hitDodged) {
      triggerProgressiveDodgeHit(this.defenderDodge, this.defenderRig, this.defenderHomeX, this.lanePreset, this.defenderWeapon, this.defenderDodgeGhosts, hitIndex, idleIdx);
      if (hitIndex === 0) spawnDodgeFloater(this.pools, this.defenderHomeX, this.defenderRig.getSockets().head.y);
      this.triggeredGates.push({ hitIndex, scriptHitT: hit.t, firedAtActionMs: act.elapsedMs, freezeMs: 0, shakePx: 0, impactFlash: false, damage: 0, dodged: true, lethal: false });
      return;
    }

    const nextHp = Math.max(0, this.defenderHp - damage);
    const willBeDead = request.forceLethal === true || nextHp === 0;
    const triggerLethalNow = isFinalHit && willBeDead;
    this.defenderHp = nextHp;

    const freezeMs = request.verdict === 'Graze' ? 0 : triggerLethalNow ? LETHAL_HITSTOP_MS : hit.freezeMs;
    const shakePx = Math.min(MAX_SHAKE_PX, triggerLethalNow ? Math.max(6, hit.shakePx) : hit.shakePx);
    const isHeavyImpact = (request.verdict === 'Crit' && isFinalHit && hit.impactFlash) || triggerLethalNow;
    const isRapidSetupHit = script.hits.length > 1 && !isFinalHit;

    if (freezeMs > 0) this.clock.triggerHitstop(freezeMs);
    if (shakePx > 0) this.camera.triggerShake(shakePx, triggerLethalNow ? 260 : isHeavyImpact ? 200 : 125);
    triggerHitFlash(this.defenderHitFlash, act.damageType, freezeMs > 0, isRapidSetupHit);
    emitHitFeedbackFx(this.pools, this.rng, request.weaponId, request.verdict, act.damageType, hitIndex, script.hits.length, damage, isFinalHit, triggerLethalNow, this.defenderRig, this.defenderHomeX);

    if (applyDefenderHitReaction(this.defenderRig, this.defenderHomeX, request.weaponId, request.verdict, hitIndex, isFinalHit, willBeDead, triggerLethalNow, hitDodged, idleIdx, this.defenderFlinch, this.defenderLaunch, this.pools, this.rng)) {
      this.lethalFreezePending = true;
    }
    this.triggeredGates.push({ hitIndex, scriptHitT: hit.t, firedAtActionMs: act.elapsedMs, freezeMs, shakePx, impactFlash: false, damage, dodged: false, lethal: triggerLethalNow });
  }

  private startDefenderCollapse(): void {
    const prevActive = this.defenderCollapse.active;
    this.defenderDroppedWeapon = beginTragicCollapse(this.defenderCollapse, this.defenderRig, this.defenderWeapon, this.defenderDroppedWeapon);
    if (!prevActive) spawnGroundDustFx(this.pools, this.rng, this.defenderHomeX, FLOOR_Y, 8, '#9b93a8');
  }
}
