import type { DamageType } from '../../core/combat/combat_types.ts';
import type { ActionScript } from '../../core/timing/action_schema.ts';
import type { DefenderReactionKind, MeleeWeaponId } from '../render/melee_poses.ts';
import type {
  FacingDirection,
  SkeletonArchetypeId,
  SolvedSkeletonFrame,
} from '../render/skeleton_types.ts';
import type {
  ActiveSlashArc,
  WeaponPerspectiveState,
} from '../render/weapon_renderer.ts';
import type { BattleCameraSnapshot } from './camera.ts';

export const BATTLE_DRAW_ORDER = [
  'biomeBG',
  'contactShadows',
  'fallenBodies',
  'backHolster',
  'backCape',
  'defenderBody',
  'groundDust',
  'attackerBody',
  'mainWeapon',
  'slashArcs',
  'impacts',
  'additiveLightBuf',
  'foregroundMotes',
  'floatingNumbers',
] as const;

export type BattleDrawLayer = (typeof BATTLE_DRAW_ORDER)[number];

export type MeleeVerdict = 'Normal' | 'Crit' | 'Graze' | 'Whiff' | 'Backlash';

export type LanePreset = 'desktop' | 'portrait';

export type DeathBeat = 'none' | 'freeze' | 'reel' | 'kneel_hang' | 'flat';

export interface DodgeGhostState {
  readonly frame: SolvedSkeletonFrame;
  readonly weaponId: MeleeWeaponId | null;
  readonly ageMs: number;
  readonly maxLifeMs: number;
  readonly tintHex: string;
}

export interface DroppedWeaponState {
  readonly weaponId: MeleeWeaponId;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly angleRad: number;
  readonly facing: FacingDirection;
  readonly bounceCount: number;
  readonly settled: boolean;
}

export interface GlintEffectState {
  readonly x: number;
  readonly y: number;
  readonly progress: number;
}

export interface EquipGlintState {
  readonly x: number;
  readonly y: number;
  readonly progress: number;
  readonly isGauntletBurst: boolean;
}

export interface FighterRenderState {
  readonly role: 'attacker' | 'defender';
  readonly archetypeId: SkeletonArchetypeId;
  readonly facing: FacingDirection;
  readonly homeX: number;
  readonly x: number;
  readonly airborneLiftPx: number;
  readonly collapseProgress: number;
  readonly isFallen: boolean;
  readonly frame: SolvedSkeletonFrame;
  readonly weaponId: MeleeWeaponId | null;
  readonly holsterWeaponId: MeleeWeaponId | null;
  readonly perspectiveState: WeaponPerspectiveState;
  readonly customWeaponOrigin: { readonly x: number; readonly y: number } | null;
  readonly swingAngleOffsetRad: number;
  readonly aimElevationRad: number;
  readonly hitFlashHex: string | null;
  readonly droppedWeapon: DroppedWeaponState | null;
  readonly dodgeGhosts: readonly DodgeGhostState[];
}

export interface TriggeredHitGateLog {
  readonly hitIndex: number;
  readonly scriptHitT: number;
  readonly firedAtActionMs: number;
  readonly freezeMs: number;
  readonly shakePx: number;
  readonly impactFlash: boolean;
  readonly damage: number;
  readonly dodged: boolean;
  readonly lethal: boolean;
}

export interface MeleeActionRequest {
  readonly weaponId: MeleeWeaponId;
  readonly verdict: MeleeVerdict;
  readonly damageType?: DamageType | undefined;
  readonly totalDamage?: number | undefined;
  readonly targetHp?: number | undefined;
  readonly targetMaxHp?: number | undefined;
  readonly forceDodge?: boolean | undefined;
  readonly forceLethal?: boolean | undefined;
}

export interface BattleSceneSnapshot {
  readonly lanePreset: LanePreset;
  readonly activeScript: ActionScript | null;
  readonly activeVerdict: MeleeVerdict | null;
  readonly actionRunning: boolean;
  readonly equipSwapRunning: boolean;
  readonly victoryFlourishRunning: boolean;
  readonly actionElapsedMs: number;
  readonly actionDurationMs: number;
  readonly dashX: number;
  readonly camera: BattleCameraSnapshot;
  readonly cameraLeadX: number;
  readonly shakeOffsetX: number;
  readonly shakeOffsetY: number;
  readonly shakeAmplitudePx: number;
  readonly attacker: FighterRenderState;
  readonly defender: FighterRenderState;
  readonly slashArcs: readonly ActiveSlashArc[];
  readonly activeGlint: GlintEffectState | null;
  readonly equipGlint: EquipGlintState | null;
  readonly defenderHp: number;
  readonly defenderMaxHp: number;
  readonly defenderLaunched: boolean;
  readonly dodgeStepCount: number;
  readonly lastDodgePoseKind: DefenderReactionKind | null;
  readonly deathBeat: DeathBeat;
  readonly triggeredGates: readonly TriggeredHitGateLog[];
}
