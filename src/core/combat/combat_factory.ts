import {
  CRIT_TEMPO_ADVANCE_RATIO,
  GUARD_DMG_CRIT,
  GUARD_DMG_GRAZE,
  GUARD_DMG_HERESY_BONUS,
  GUARD_DMG_NORMAL,
  computeEffectiveCritThreshold,
  getHeresyMultiplier,
} from '../math/evaluator.ts';
import type { DifficultyId, EdictId, EvalResult, MathProblem, RealmId } from '../types.ts';
import type {
  ActiveVerbsState,
  BattlePhase,
  BattleState,
  ClassId,
  Combatant,
  CombatantRank,
  CombatantRole,
  CritBuffId,
  EnemyMove,
  RelicId,
  StatusInstance,
  WeaponSlotConfig,
} from './combat_types.ts';
import { applyShieldGain, clampShield } from './damage.ts';
import { FALLBACK_ENEMY_ACTION_SCRIPT } from './enemy_ai.ts';
import { MAX_AGILITY_PIPS, clampAgilityPips } from './enemy_resolver.ts';
import { getBaseTempoInterval } from './tempo.ts';

export interface CreateCombatantOptions {
  readonly id: string;
  readonly name: string;
  readonly role: CombatantRole;
  readonly rank?: CombatantRank | undefined;
  readonly classId?: ClassId | null | undefined;
  readonly maxHp: number;
  readonly hp?: number | undefined;
  readonly atk: number;
  readonly def: number;
  readonly res: number;
  readonly pen?: number | undefined;
  readonly spd: number;
  readonly shield?: number | undefined;
  readonly tempo?: number | undefined;
  readonly agility?: number | undefined;
  readonly extraDodgeChance?: number | undefined;
  readonly combo?: number | undefined;
  readonly cleanSolveCount?: number | undefined;
  readonly maxGuardStacks?: number | undefined;
  readonly guard?: number | undefined;
  readonly staggered?: boolean | undefined;
  readonly weapons?: readonly WeaponSlotConfig[] | undefined;
  readonly activeWeaponSlot?: 0 | 1 | undefined;
  readonly consecutiveWeaponTurns?: number | undefined;
  readonly statuses?: readonly StatusInstance[] | undefined;
  readonly hardCcCooldownTurns?: number | undefined;
  readonly ownedCritBuffs?: readonly CritBuffId[] | undefined;
  readonly relicIds?: readonly RelicId[] | undefined;
  readonly hasAsymptote?: boolean | undefined;
  readonly hasDotCovenant?: boolean | undefined;
  readonly hasGrimoireCovenant?: boolean | undefined;
  readonly bonusAdditiveDmg?: number | undefined;
  readonly bonusCritAdditiveDmg?: number | undefined;
  readonly lifestealRatio?: number | undefined;
  readonly reflectRatio?: number | undefined;
  readonly lastRitesCharges?: number | undefined;
  readonly lastRitesHealRatio?: number | undefined;
  readonly invulnerableTurns?: number | undefined;
  readonly movePool?: readonly EnemyMove[] | undefined;
  readonly ultimateMove?: EnemyMove | null | undefined;
  readonly ultimateCounter?: number | undefined;
  readonly chargingUltimate?: boolean | undefined;
}

export function createCombatant(opts: CreateCombatantOptions): Combatant {
  const maxHp = Math.max(1, Math.round(opts.maxHp));
  const hp = Math.min(maxHp, Math.max(0, Math.round(opts.hp ?? maxHp)));
  const rank: CombatantRank = opts.rank ?? (opts.role === 'HERO' ? 'HERO' : 'REGULAR');
  const isMilestone = rank === 'TITAN' || rank === 'CHAMPION' || rank === 'PINNACLE';
  const maxGuardStacks = isMilestone ? Math.max(0, Math.round(opts.maxGuardStacks ?? 0)) : 0;
  const guard =
    maxGuardStacks > 0
      ? Math.min(maxGuardStacks * 100, Math.max(0, Math.round(opts.guard ?? maxGuardStacks * 100)))
      : 0;
  const guardStacks = guard > 0 ? Math.ceil(guard / 100) : 0;
  const defaultWeapons: readonly WeaponSlotConfig[] = [
    { weaponId: 'sword', damageType: 'PHYSICAL', actionScript: FALLBACK_ENEMY_ACTION_SCRIPT },
  ];

  const base: Combatant = {
    id: opts.id,
    name: opts.name,
    role: opts.role,
    rank,
    classId: opts.classId ?? null,
    hp,
    maxHp,
    atk: Math.max(0, Math.round(opts.atk)),
    def: Math.max(0, Math.round(opts.def)),
    res: Math.max(0, Math.round(opts.res)),
    pen: Math.max(0, Math.round(opts.pen ?? 0)),
    spd: Math.max(1, Math.round(opts.spd)),
    shield: clampShield(opts.shield ?? 0, maxHp),
    tempo: 0,
    agility: clampAgilityPips(opts.agility ?? 0),
    extraDodgeChance: Math.max(0, opts.extraDodgeChance ?? 0),
    combo: Math.max(0, Math.round(opts.combo ?? 0)),
    cleanSolveCount: Math.max(0, Math.round(opts.cleanSolveCount ?? 0)),
    guard,
    guardStacks,
    maxGuardStacks,
    staggered: opts.staggered ?? false,
    pendingGuardRefill: false,
    weapons: opts.weapons && opts.weapons.length > 0 ? opts.weapons : defaultWeapons,
    activeWeaponSlot: opts.activeWeaponSlot ?? 0,
    consecutiveWeaponTurns: Math.max(0, opts.consecutiveWeaponTurns ?? 0),
    switchedWeaponThisTurn: false,
    previousWeaponSlot: opts.activeWeaponSlot ?? 0,
    statuses: opts.statuses ?? [],
    hardCcCooldownTurns: Math.max(0, opts.hardCcCooldownTurns ?? 0),
    ownedCritBuffs: opts.ownedCritBuffs ?? [],
    relicIds: opts.relicIds ?? [],
    hasAsymptote: opts.hasAsymptote ?? false,
    hasDotCovenant: opts.hasDotCovenant ?? false,
    hasGrimoireCovenant: opts.hasGrimoireCovenant ?? false,
    bonusAdditiveDmg: opts.bonusAdditiveDmg ?? 0,
    bonusCritAdditiveDmg: opts.bonusCritAdditiveDmg ?? 0,
    lifestealRatio: Math.max(0, opts.lifestealRatio ?? 0),
    reflectRatio: Math.max(0, opts.reflectRatio ?? 0),
    lastRitesCharges: Math.max(0, opts.lastRitesCharges ?? 0),
    lastRitesHealRatio: Math.max(0.05, Math.min(1, opts.lastRitesHealRatio ?? 0.3)),
    crownUsed: false,
    haltingSealUsed: false,
    invulnerableTurns: Math.max(0, opts.invulnerableTurns ?? 0),
    momentumStacks: 0,
    bulwarkPrimed: false,
    temperedMarrowBonus: 0,
    axiomTriangles: 0,
    movePool: opts.movePool ?? [],
    ultimateMove: opts.ultimateMove ?? null,
    lastMoveId: null,
    ultimateCounter: Math.max(0, opts.ultimateCounter ?? 0),
    chargingUltimate: opts.chargingUltimate ?? false,
  };

  const initialTempo = opts.tempo !== undefined ? Math.max(0, opts.tempo) : getBaseTempoInterval(base);
  return { ...base, tempo: initialTempo };
}

export function prepareCombatantsForWave(
  rawHero: Combatant,
  rawEnemy: Combatant,
  edictIds: readonly EdictId[],
  options?: { readonly resetWaveShield?: boolean | undefined },
): { readonly player: Combatant; readonly enemy: Combatant } {
  let hero: Combatant = {
    ...rawHero,
    shield: options?.resetWaveShield ? 0 : clampShield(rawHero.shield, rawHero.maxHp),
    activeWeaponSlot: 0,
    previousWeaponSlot: 0,
    consecutiveWeaponTurns: 0,
    switchedWeaponThisTurn: false,
    crownUsed: false,
    haltingSealUsed: false,
    momentumStacks: 0,
    bulwarkPrimed: false,
    temperedMarrowBonus: 0,
    axiomTriangles: 0,
    statuses: options?.resetWaveShield ? [] : rawHero.statuses,
    hardCcCooldownTurns: options?.resetWaveShield ? 0 : rawHero.hardCcCooldownTurns,
  };

  if (edictIds.includes('fleet_footwork')) hero = { ...hero, agility: MAX_AGILITY_PIPS };
  if (hero.relicIds.includes('automatons_heart')) {
    hero = applyShieldGain(hero, Math.round(hero.maxHp * 0.15), edictIds).unit;
  }
  hero = { ...hero, tempo: getBaseTempoInterval(hero) };

  let enemy = rawEnemy;
  const isMilestone =
    enemy.rank === 'TITAN' || enemy.rank === 'CHAMPION' || enemy.rank === 'PINNACLE';
  if (isMilestone && edictIds.includes('edict_of_titans')) {
    const boostedMaxHp = Math.round(enemy.maxHp * 1.25);
    const boostedStacks = enemy.maxGuardStacks + 2;
    enemy = {
      ...enemy,
      maxHp: boostedMaxHp,
      hp: Math.min(boostedMaxHp, Math.round(enemy.hp * 1.25)),
      maxGuardStacks: boostedStacks,
      guard: boostedStacks * 100,
      guardStacks: boostedStacks,
    };
  }
  enemy = { ...enemy, tempo: getBaseTempoInterval(enemy) };

  return { player: hero, enemy };
}

export interface CreateBattleStateOptions {
  readonly phase?: BattlePhase | undefined;
  readonly realm?: RealmId | undefined;
  readonly difficulty?: DifficultyId | undefined;
  readonly wave?: number | undefined;
  readonly isEndless?: boolean | undefined;
  readonly rngSeed?: number | undefined;
  readonly edictIds?: readonly EdictId[] | undefined;
  readonly player: Combatant;
  readonly enemy: Combatant;
  readonly activeVerbs?: ActiveVerbsState | undefined;
  readonly applyWaveStartHooks?: boolean | undefined;
}

export function createBattleState(opts: CreateBattleStateOptions): BattleState {
  const edictIds = opts.edictIds ?? [];
  const prepared =
    opts.applyWaveStartHooks === false
      ? { player: opts.player, enemy: opts.enemy }
      : prepareCombatantsForWave(opts.player, opts.enemy, edictIds, { resetWaveShield: false });

  return {
    phase: opts.phase ?? 'INTRO',
    realm: opts.realm ?? 'OVERWORLD',
    difficulty: opts.difficulty ?? 'MEDIUM',
    wave: Math.max(1, Math.round(opts.wave ?? 1)),
    isEndless: opts.isEndless ?? false,
    turnNumber: 0,
    rngState: (opts.rngSeed ?? 0x1a2b3c4d) >>> 0,
    edictIds,
    player: prepared.player,
    enemy: prepared.enemy,
    activeActorId: null,
    lastActorId: null,
    consecutiveActorTurns: 0,
    queuedBonusTurnActorId: null,
    activeProblem: null,
    problemHistory: [],
    previousTurnWasHeresy: false,
    activeVerbs: opts.activeVerbs ?? { rerolls: 1, skips: 1 },
    pendingResolution: null,
    lastTurnResolution: null,
    lastDotResolution: null,
    outcome: 'ONGOING',
  };
}

export type SkipResolutionMode =
  | 'MANUAL_NORMAL'
  | 'MANUAL_GRIMOIRE_CRIT'
  | 'TIMEOUT_AUTO_GRAZE';

export function buildSkipEvalResult(
  problem: MathProblem,
  mode: SkipResolutionMode,
  edictIds: readonly EdictId[],
  extraCritWindow = 0,
): EvalResult {
  const heresyMult = getHeresyMultiplier(problem.heresyTier);
  const heresyGuardBonus = problem.heresyTier !== 'NONE' ? GUARD_DMG_HERESY_BONUS : 0;
  const effectiveCritThreshold = computeEffectiveCritThreshold(edictIds, extraCritWindow);
  const sanitized = {
    cleaned: problem.expectedRaw,
    isEmpty: false,
    isValid: true,
    parsedValue: problem.expectedValue,
  };

  if (mode === 'MANUAL_GRIMOIRE_CRIT') {
    return {
      verdict: 'CRIT',
      isCorrect: true,
      isCleanSolve: true,
      inGraceWindow: false,
      inSparksWindow: false,
      inDangerZone: false,
      remainingRatio: 1,
      effectiveCritThreshold,
      solveMult: edictIds.includes('measured_tempo') ? 1.0 : 1.5,
      heresyMult,
      tempoAdvanceRatio: CRIT_TEMPO_ADVANCE_RATIO,
      guardDamage: GUARD_DMG_CRIT,
      heresyGuardBonus,
      sanitized,
    };
  }

  if (mode === 'TIMEOUT_AUTO_GRAZE') {
    return {
      verdict: 'GRAZE',
      isCorrect: true,
      isCleanSolve: true,
      inGraceWindow: true,
      inSparksWindow: false,
      inDangerZone: true,
      remainingRatio: 0,
      effectiveCritThreshold,
      solveMult: 0.1,
      heresyMult,
      tempoAdvanceRatio: 0,
      guardDamage: GUARD_DMG_GRAZE,
      heresyGuardBonus,
      sanitized,
    };
  }

  return {
    verdict: 'NORMAL',
    isCorrect: true,
    isCleanSolve: true,
    inGraceWindow: false,
    inSparksWindow: false,
    inDangerZone: false,
    remainingRatio: 0.5,
    effectiveCritThreshold,
    solveMult: 1.0,
    heresyMult,
    tempoAdvanceRatio: 0,
    guardDamage: GUARD_DMG_NORMAL,
    heresyGuardBonus,
    sanitized,
  };
}
