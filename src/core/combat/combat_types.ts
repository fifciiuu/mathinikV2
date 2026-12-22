import type { ActionScript } from '../timing/action_schema.ts';
import type {
  DifficultyId,
  EdictId,
  EvalResult,
  MathProblem,
  RealmId,
  SolveVerdict,
} from '../math/math_types.ts';

export const BATTLE_FSM_STATES = [
  'INTRO',
  'CORRIDOR',
  'NAMEPLATE',
  'ENEMY_INTRO',
  'TURN_STEP',
  'DOT_TICK',
  'WEAPON_SWAP',
  'PLAYER_TURN',
  'VERDICT_HOLD',
  'ACTION_CINEMATIC',
  'DEATH_COLLAPSE',
  'VICTORY_FLOURISH',
  'REWARD_MODAL',
  'STAIRS',
  'OUTRO',
] as const;

export type BattlePhase = (typeof BATTLE_FSM_STATES)[number];

const DAMAGE_TYPES = ['PHYSICAL', 'MAGIC', 'TRUE'] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

export type CombatantRole = 'HERO' | 'PURSUER';
export type CombatantRank =
  | 'HERO'
  | 'REGULAR'
  | 'TITAN'
  | 'CHAMPION'
  | 'PINNACLE';

export const BASE_CLASS_IDS = [
  'vagrant_bladesman',
  'flagellant_reaver',
  'bastion_warden',
  'aether_lancer',
  'runefist_ascetic',
  'cinder_apostate',
  'sanguine_scribe',
  'gallows_marksman',
  'nightblade_calculist',
  'blight_astrologer',
] as const;

const HYBRID_CLASS_IDS = [
  'spellblade_heretic',
  'gilded_cutthroat',
  'bloodforged_ravager',
  'vengeful_justiciar',
  'void_architect',
] as const;

export const ALL_CLASS_IDS = [...BASE_CLASS_IDS, ...HYBRID_CLASS_IDS] as const;
export type BaseClassId = (typeof BASE_CLASS_IDS)[number];
export type HybridClassId = (typeof HYBRID_CLASS_IDS)[number];
export type ClassId = (typeof ALL_CLASS_IDS)[number];

export const WEAPON_IDS = [
  'sword',
  'axe_2h',
  'greatsword',
  'spear',
  'gauntlets',
  'wand',
  'tome',
  'bow',
  'throwing_daggers',
  'astral_orb',
] as const;
export type WeaponId = (typeof WEAPON_IDS)[number];

export const RELIC_IDS = [
  'iron_pendulum',
  'quicksilver_spur',
  'crown_of_stolen_hours',
  'voltaic_censer',
  'automatons_heart',
  'oracles_halting_seal',
] as const;
export type RelicId = (typeof RELIC_IDS)[number];

const BASE_DOT_IDS = ['blaze', 'bleed', 'poison', 'blight'] as const;
const DOT_FUSION_IDS = [
  'hellfire',
  'plagueburst',
  'cauterize',
  'brimstone',
  'gangrene',
  'venomblood',
] as const;
const HARD_CC_IDS = ['stun', 'slumber', 'torpor'] as const;
const DEBUFF_IDS = [
  'branded',
  'slow',
  'weak',
  'sunder',
  'vulnerable',
  'grievous',
] as const;
export const CRIT_BUFF_IDS = [
  'aegis',
  'haste',
  'empower',
  'fortify',
  'ward',
  'pierce',
] as const;

export const ALL_STATUS_IDS = [
  ...BASE_DOT_IDS,
  ...DOT_FUSION_IDS,
  ...HARD_CC_IDS,
  ...DEBUFF_IDS,
  ...CRIT_BUFF_IDS,
] as const;

export type BaseDotId = (typeof BASE_DOT_IDS)[number];
export type DotFusionId = (typeof DOT_FUSION_IDS)[number];
export type HardCcId = (typeof HARD_CC_IDS)[number];
export type CritBuffId = (typeof CRIT_BUFF_IDS)[number];
export type StatusId = (typeof ALL_STATUS_IDS)[number];

export interface StatusInstance {
  readonly id: StatusId;
  readonly stacks: number;
  readonly remainingTurns: number;
  readonly sourceAtk: number;
  readonly sourceRole: CombatantRole;
  readonly flatDamagePerStack: number;
  readonly hasCovenant: boolean;
}

export interface WeaponSlotConfig {
  readonly weaponId: WeaponId;
  readonly damageType: DamageType;
  readonly actionScript: ActionScript;
  readonly critActionScript?: ActionScript | undefined;
  readonly grazeActionScript?: ActionScript | undefined;
  readonly whiffActionScript?: ActionScript | undefined;
  readonly backlashActionScript?: ActionScript | undefined;
}

export interface StatusApplicationSpec {
  readonly id: StatusId;
  readonly stacks: number;
  readonly durationTurns?: number | undefined;
  readonly flatDamagePerStack?: number | undefined;
}

export interface EnemyMoveEffect {
  readonly applyToTarget?: readonly StatusApplicationSpec[] | undefined;
  readonly applyToSelf?: readonly StatusApplicationSpec[] | undefined;
  readonly selfShield?: number | undefined;
  readonly selfHeal?: number | undefined;
  readonly siphonRatio?: number | undefined;
}

export interface EnemyMove {
  readonly id: string;
  readonly name: string;
  readonly damageType: DamageType;
  readonly powerMult: number;
  readonly isUltimate?: boolean | undefined;
  readonly actionScript: ActionScript;
  readonly effects?: EnemyMoveEffect | undefined;
}

export interface Combatant {
  readonly id: string;
  readonly name: string;
  readonly role: CombatantRole;
  readonly rank: CombatantRank;
  readonly classId: ClassId | null;
  readonly hp: number;
  readonly maxHp: number;
  readonly atk: number;
  readonly def: number;
  readonly res: number;
  readonly pen: number;
  readonly spd: number;
  readonly shield: number;
  readonly tempo: number;
  readonly agility: number;
  readonly extraDodgeChance: number;
  readonly combo: number;
  readonly cleanSolveCount: number;
  readonly guard: number;
  readonly guardStacks: number;
  readonly maxGuardStacks: number;
  readonly staggered: boolean;
  readonly pendingGuardRefill: boolean;
  readonly weapons: readonly WeaponSlotConfig[];
  readonly activeWeaponSlot: 0 | 1;
  readonly consecutiveWeaponTurns: number;
  readonly switchedWeaponThisTurn: boolean;
  readonly previousWeaponSlot: 0 | 1;
  readonly statuses: readonly StatusInstance[];
  readonly hardCcCooldownTurns: number;
  readonly ownedCritBuffs: readonly CritBuffId[];
  readonly relicIds: readonly RelicId[];
  readonly ownedSigils: Readonly<Record<string, number>>;
  readonly battleStartShield: number;
  readonly battleStartAgility: number;
  readonly shieldGainPct: number;
  readonly dodgeCapBonus: number;
  readonly critLifestealRatio: number;
  readonly extraCritWindow: number;
  readonly extraHeresyChance: number;
  readonly archHeresyChance: number;
  readonly cleanSolveStreak: number;
  readonly playerTurnCount: number;
  readonly goldenWardHits: number;
  readonly cinderVesselStored: number;
  readonly quicksilverNextSolveBonus: boolean;
  readonly rerolledThisTurn: boolean;
  readonly crucibleUsed: boolean;
  readonly crucibleDmgTurns: number;
  readonly waveStartHooksApplied: boolean;
  readonly hasAsymptote: boolean;
  readonly hasGrimoireCovenant: boolean;
  readonly bonusAdditiveDmg: number;
  readonly bonusCritAdditiveDmg: number;
  readonly lifestealRatio: number;
  readonly reflectRatio: number;
  readonly lastRitesCharges: number;
  readonly lastRitesSpent: boolean;
  readonly lastRitesHealRatio: number;
  readonly crownUsed: boolean;
  readonly haltingSealUsed: boolean;
  readonly invulnerableTurns: number;
  readonly momentumStacks: number;
  readonly bulwarkPrimed: boolean;
  readonly temperedMarrowBonus: number;
  readonly axiomTriangles: number;
  readonly movePool: readonly EnemyMove[];
  readonly ultimateMove: EnemyMove | null;
  readonly lastMoveId: string | null;
  readonly ultimateCounter: number;
  readonly chargingUltimate: boolean;
}

export interface CritBuffRollResult {
  readonly attempted: boolean;
  readonly chance: number;
  readonly succeeded: boolean;
  readonly appliedBuffs: readonly CritBuffId[];
}

export interface ResolvedHitGate {
  readonly hitIndex: number;
  readonly t: number;
  readonly damage: number;
  readonly shieldAbsorbed: number;
  readonly hpDamage: number;
  readonly silverBlock: boolean;
  readonly shieldBroken: boolean;
  readonly isImmune: boolean;
  readonly triggeredLastRites: boolean;
  readonly targetHpAfter: number;
  readonly targetShieldAfter: number;
  readonly isLethalHit: boolean;
}

export type TurnResolutionKind =
  | 'PLAYER_STRIKE'
  | 'PLAYER_WHIFF'
  | 'PLAYER_BACKLASH'
  | 'ENEMY_STRIKE'
  | 'ENEMY_ULTIMATE_CHARGE'
  | 'ENEMY_BACKLASH';

export interface TurnResolution {
  readonly actorId: string;
  readonly targetId: string;
  readonly kind: TurnResolutionKind;
  readonly moveId: string | null;
  readonly actionScriptId: string;
  readonly verdict: SolveVerdict | null;
  readonly evalResult: EvalResult | null;
  readonly damageType: DamageType;
  readonly isCrit: boolean;
  readonly isUltimate: boolean;
  readonly dodged: boolean;
  readonly isImmune: boolean;
  readonly preMitDamage: number;
  readonly effectiveDefOrRes: number;
  readonly mitigationMult: number;
  readonly totalDamage: number;
  readonly bonusTrueDamage: number;
  readonly preHitShieldShred: number;
  readonly critBuffRoll: CritBuffRollResult;
  readonly hits: readonly ResolvedHitGate[];
  readonly guardDamageDealt: number;
  readonly guardBroken: boolean;
  readonly reflectedDamage: number;
  readonly actorHeal: number;
  readonly actorShieldGain: number;
  readonly actorSelfDamage: number;
  readonly grievousSelfDamage: number;
  readonly triggeredLastRitesOnTarget: boolean;
  readonly triggeredLastRitesOnActor: boolean;
  readonly triggeredCrownOfStolenHours: boolean;
  readonly statusesAppliedToTarget: readonly StatusId[];
  readonly statusesAppliedToActor: readonly StatusId[];
  readonly actorTempoAfter: number;
  readonly targetTempoAfter: number;
  readonly lethalTargetId: string | null;
}

export interface DotTickStep {
  readonly kind: 'FUSION' | 'DOT';
  readonly id: StatusId;
  readonly damageType: DamageType;
  readonly shieldShredded: number;
  readonly shieldAbsorbed: number;
  readonly silverBlock: boolean;
  readonly shieldBroken: boolean;
  readonly hpDamage: number;
  readonly totalDamage: number;
  readonly tempoDelayApplied: number;
  readonly guardDamageDealt: number;
  readonly statusesApplied: readonly StatusId[];
  readonly isImmune: boolean;
  readonly isCritTick: boolean;
  readonly wokeSlumber: boolean;
  readonly triggeredLastRites: boolean;
  readonly targetHpAfter: number;
  readonly targetShieldAfter: number;
  readonly isLethal: boolean;
}

export interface DotTickResolution {
  readonly targetId: string;
  readonly fusionsTriggered: readonly DotFusionId[];
  readonly steps: readonly DotTickStep[];
  readonly totalHpLost: number;
  readonly totalShieldLost: number;
  readonly wokeSlumber: boolean;
  readonly abortedLethal: boolean;
}

export interface PendingTurnEnvelope {
  readonly resolution: TurnResolution;
  readonly committedHitCount: number;
  readonly actorLastRitesCommitted?: boolean | undefined;
  readonly resolvedPlayer: Combatant;
  readonly resolvedEnemy: Combatant;
  readonly queuedBonusTurnActorId: string | null;
}

export type BattleOutcome = 'ONGOING' | 'VICTORY' | 'DEFEAT';

export interface ActiveVerbsState {
  readonly rerolls: number;
  readonly skips: number;
}

export interface BattleState {
  readonly phase: BattlePhase;
  readonly realm: RealmId;
  readonly difficulty: DifficultyId;
  readonly wave: number;
  readonly isEndless: boolean;
  readonly turnNumber: number;
  readonly rngState: number;
  readonly edictIds: readonly EdictId[];
  readonly player: Combatant;
  readonly enemy: Combatant;
  readonly activeActorId: string | null;
  readonly lastActorId: string | null;
  readonly consecutiveActorTurns: number;
  readonly queuedBonusTurnActorId: string | null;
  readonly activeProblem: MathProblem | null;
  readonly lockedProblemSeed: number | null;
  readonly problemHistory: readonly string[];
  readonly previousTurnWasHeresy: boolean;
  readonly activeVerbs: ActiveVerbsState;
  readonly pendingResolution: PendingTurnEnvelope | null;
  readonly lastTurnResolution: TurnResolution | null;
  readonly lastDotResolution: DotTickResolution | null;
  readonly outcome: BattleOutcome;
}

export type CombatCommand =
  | { readonly type: 'ADVANCE_INTRO' }
  | { readonly type: 'COMPLETE_CORRIDOR' }
  | { readonly type: 'COMPLETE_NAMEPLATE'; readonly skipEnemyIntro?: boolean | undefined }
  | { readonly type: 'COMPLETE_ENEMY_INTRO' }
  | { readonly type: 'STEP_TURN' }
  | { readonly type: 'RESOLVE_DOT_TICK' }
  | { readonly type: 'RESOLVE_WEAPON_SWAP' }
  | {
      readonly type: 'SUBMIT_SOLVE';
      readonly actorId?: string | undefined;
      readonly rawInput: string;
      readonly elapsedSec: number;
      readonly timedOut?: boolean | undefined;
    }
  | { readonly type: 'USE_REROLL'; readonly actorId?: string | undefined }
  | {
      readonly type: 'USE_SKIP';
      readonly actorId?: string | undefined;
      readonly autoOnTimeout?: boolean | undefined;
    }
  | { readonly type: 'COMPLETE_VERDICT_HOLD' }
  | { readonly type: 'COMMIT_HIT_GATE'; readonly hitIndex: number }
  | { readonly type: 'COMPLETE_ACTION_CINEMATIC' }
  | { readonly type: 'COMPLETE_DEATH_COLLAPSE' }
  | {
      readonly type: 'COMPLETE_VICTORY_FLOURISH';
      readonly directVictoryOutro?: boolean | undefined;
    }
  | {
      readonly type: 'COMPLETE_REWARD_MODAL';
      readonly nextEnemy?: Combatant | undefined;
      readonly useStairs?: boolean | undefined;
      readonly concludeRun?: boolean | undefined;
    }
  | {
      readonly type: 'COMPLETE_STAIRS';
      readonly nextEnemy?: Combatant | undefined;
      readonly concludeRun?: boolean | undefined;
    };

export type CombatAction = CombatCommand;

export type CombatEvent =
  | {
      readonly type: 'PHASE_CHANGED';
      readonly from: BattlePhase;
      readonly to: BattlePhase;
    }
  | {
      readonly type: 'TURN_ACTIVE';
      readonly actorId: string;
      readonly elapsedTempo: number;
      readonly bypassedSoftCap: boolean;
      readonly softCapTriggered: boolean;
    }
  | {
      readonly type: 'DOT_TICK_RESOLVED';
      readonly resolution: DotTickResolution;
    }
  | {
      readonly type: 'TURN_SKIPPED';
      readonly actorId: string;
      readonly reason: 'STUN' | 'SLUMBER' | 'TORPOR' | 'STAGGERED';
    }
  | {
      readonly type: 'GUARD_RECOVERED';
      readonly unitId: string;
      readonly guard: number;
      readonly guardStacks: number;
    }
  | {
      readonly type: 'WEAPON_SWAPPED';
      readonly actorId: string;
      readonly fromSlot: 0 | 1;
      readonly toSlot: 0 | 1;
      readonly switched: boolean;
      readonly consecutiveTurns: number;
    }
  | {
      readonly type: 'SOUL_BLEED_TICK';
      readonly actorId: string;
      readonly hpLost: number;
      readonly hpAfter: number;
    }
  | {
      readonly type: 'PROBLEM_GENERATED';
      readonly actorId: string;
      readonly problem: MathProblem;
    }
  | {
      readonly type: 'HALTING_SEAL_TRIGGERED';
      readonly actorId: string;
      readonly problem: MathProblem;
    }
  | {
      readonly type: 'REROLL_USED';
      readonly actorId: string;
      readonly remainingRerolls: number;
      readonly problem: MathProblem;
    }
  | {
      readonly type: 'SKIP_USED';
      readonly actorId: string;
      readonly remainingSkips: number;
      readonly mode: 'MANUAL_NORMAL' | 'MANUAL_GRIMOIRE_CRIT' | 'TIMEOUT_AUTO_GRAZE';
    }
  | {
      readonly type: 'TURN_PRECOMPUTED';
      readonly resolution: TurnResolution;
    }
  | {
      readonly type: 'ULTIMATE_CHARGE_STARTED';
      readonly actorId: string;
      readonly ultimateMoveId: string | null;
      readonly ultimateMoveName: string | null;
    }
  | {
      readonly type: 'HIT_GATE_COMMITTED';
      readonly targetId: string;
      readonly gate: ResolvedHitGate;
    }
  | {
      readonly type: 'LAST_RITES_TRIGGERED';
      readonly unitId: string;
      readonly revivedHp: number;
      readonly remainingCharges: number;
    }
  | {
      readonly type: 'CROWN_BONUS_TURN_GRANTED';
      readonly unitId: string;
      readonly healedAmount: number;
    }
  | {
      readonly type: 'GUARD_BROKEN';
      readonly targetId: string;
      readonly titansBurstDamage: number;
    }
  | {
      readonly type: 'COMBATANT_DEFEATED';
      readonly unitId: string;
      readonly outcome: BattleOutcome;
    };

export interface DispatchResult {
  readonly nextState: BattleState;
  readonly events: readonly CombatEvent[];
}
