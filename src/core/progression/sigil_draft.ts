import {
  ALL_SIGILS,
  COVENANT_IDS,
  COVENANT_SETS_BY_ID,
  SIGILS_BY_ID,
  type CovenantId,
  type SigilDefinition,
  type SigilRarity,
} from '../../data/sigils.ts';
import { buildClassWeaponSlots, getClassById } from '../../data/classes.ts';
import { getEnemyRankForWave, getSubRound } from '../../data/enemies/scaling_curves.ts';
import { applyHeroWaveStartHooks, createCombatant } from '../combat/combat_factory.ts';
import type {
  ActiveVerbsState,
  ClassId,
  Combatant,
  RelicId,
} from '../combat/combat_types.ts';
import { applyHealingOrSiphon, clampShield } from '../combat/damage.ts';
import {
  aggregateOwnedSigilDeltas,
  computeSingleSigilPickupHeal,
  isCovenantCompleteInMap,
} from '../combat/sigil_hooks.ts';
import type { SeededRng } from '../rng.ts';
import type { EdictId } from '../types.ts';

export const DRAFT_CARD_COUNT = 3;
export const BASE_REDRAWS_PER_RUN = 2;
export const FATE_WEAVER_REDRAWS_PER_RUN = 3;
export const STANDARD_COVENANT_CAP = 4;
export const ENDLESS_COVENANT_CAP = 6;
export const LAST_RITES_STACK1_HP_RATIO = 0.2;
export const LAST_RITES_STACK2_HP_RATIO = 0.4;

export const REGULAR_RARITY_WEIGHTS: Readonly<
  Record<Exclude<SigilRarity, 'LEGENDARY'>, number>
> = {
  COMMON: 52,
  UNCOMMON: 28,
  RARE: 14,
  EPIC: 6,
};

export type OwnedSigilMap = Readonly<Record<string, number>>;
export type DraftMode = 'REGULAR' | 'EPIC_MILESTONE' | 'LEGENDARY_MILESTONE';

export interface SigilDraftOffer {
  readonly wave: number;
  readonly isEndless: boolean;
  readonly mode: DraftMode;
  readonly cards: readonly SigilDefinition[];
  readonly skippedEmptyPool: boolean;
  readonly remainingRedraws: number;
}

export interface RunVerbsState extends ActiveVerbsState {
  readonly maxRerolls: number;
  readonly maxSkips: number;
}

export function createInitialRunVerbs(): RunVerbsState {
  return {
    rerolls: 1,
    skips: 1,
    maxRerolls: 1,
    maxSkips: 1,
  };
}

export function getOwnedSigilCount(owned: OwnedSigilMap, sigilId: string): number {
  const count = owned[sigilId];
  return typeof count === 'number' && Number.isFinite(count) && count > 0
    ? Math.floor(count)
    : 0;
}

export function getCovenantCap(isEndless: boolean): number {
  return isEndless ? ENDLESS_COVENANT_CAP : STANDARD_COVENANT_CAP;
}

export function getMaxRedrawsPerRun(owned: OwnedSigilMap): number {
  return BASE_REDRAWS_PER_RUN + aggregateOwnedSigilDeltas(owned).extraRedraws;
}

export function getLastRitesReviveRatio(owned: OwnedSigilMap): number {
  const stacks = getOwnedSigilCount(owned, 'last_rites');
  if (stacks >= 2) return LAST_RITES_STACK2_HP_RATIO;
  if (stacks === 1) return LAST_RITES_STACK1_HP_RATIO;
  return 0;
}

export function getCovenantProgress(owned: OwnedSigilMap): {
  readonly started: readonly CovenantId[];
  readonly completed: readonly CovenantId[];
  readonly occupiedCount: number;
} {
  const started: CovenantId[] = [];
  const completed: CovenantId[] = [];

  for (const covId of COVENANT_IDS) {
    const pieces = COVENANT_SETS_BY_ID[covId].pieceIds;
    let count = 0;
    for (const pieceId of pieces) {
      if (getOwnedSigilCount(owned, pieceId) > 0) count += 1;
    }
    if (count >= 3) {
      completed.push(covId);
    } else if (count > 0) {
      started.push(covId);
    }
  }

  return {
    started,
    completed,
    occupiedCount: started.length + completed.length,
  };
}

export function isCovenantCompleted(
  owned: OwnedSigilMap,
  covenantId: CovenantId,
): boolean {
  const pieces = COVENANT_SETS_BY_ID[covenantId].pieceIds;
  return pieces.every((pieceId) => getOwnedSigilCount(owned, pieceId) > 0);
}

export function isSigilEligible(
  sigil: SigilDefinition,
  owned: OwnedSigilMap,
  isEndless: boolean,
  lastRitesSpent = false,
): boolean {
  if (sigil.id === 'last_rites' && lastRitesSpent) return false;
  const currentStacks = getOwnedSigilCount(owned, sigil.id);
  if (currentStacks >= sigil.maxStacks) return false;

  if (sigil.kind === 'COVENANT' && sigil.covenantId !== null) {
    const progress = getCovenantProgress(owned);
    const alreadyOwnedInSet =
      progress.started.includes(sigil.covenantId) ||
      progress.completed.includes(sigil.covenantId);
    if (!alreadyOwnedInSet && progress.occupiedCount >= getCovenantCap(isEndless)) {
      return false;
    }
  }

  return true;
}

export function getDraftModeForWave(wave: number): DraftMode {
  const rank = getEnemyRankForWave(wave);
  if (rank === 'CHAMPION' || rank === 'PINNACLE') return 'LEGENDARY_MILESTONE';
  if (rank === 'TITAN') return 'EPIC_MILESTONE';
  return 'REGULAR';
}

export function getEligibleSigilsForMode(
  mode: DraftMode,
  owned: OwnedSigilMap,
  isEndless: boolean,
  excludedIds?: ReadonlySet<string>,
  lastRitesSpent = false,
): readonly SigilDefinition[] {
  return ALL_SIGILS.filter((sigil) => {
    if (excludedIds?.has(sigil.id)) return false;
    if (mode === 'LEGENDARY_MILESTONE' && sigil.rarity !== 'LEGENDARY') return false;
    if (mode === 'EPIC_MILESTONE' && sigil.rarity !== 'EPIC') return false;
    if (mode === 'REGULAR' && sigil.rarity === 'LEGENDARY') return false;
    return isSigilEligible(sigil, owned, isEndless, lastRitesSpent);
  });
}

function pickWeightedRegularCard(
  candidates: readonly SigilDefinition[],
  rng: SeededRng,
): SigilDefinition {
  const byRarity: Record<Exclude<SigilRarity, 'LEGENDARY'>, SigilDefinition[]> = {
    COMMON: [],
    UNCOMMON: [],
    RARE: [],
    EPIC: [],
  };
  for (const sigil of candidates) {
    if (sigil.rarity !== 'LEGENDARY') {
      byRarity[sigil.rarity].push(sigil);
    }
  }

  const rarities: readonly Exclude<SigilRarity, 'LEGENDARY'>[] = [
    'COMMON',
    'UNCOMMON',
    'RARE',
    'EPIC',
  ];
  let totalWeight = 0;
  for (const rarity of rarities) {
    if (byRarity[rarity].length > 0) {
      totalWeight += REGULAR_RARITY_WEIGHTS[rarity];
    }
  }

  let roll = rng.next() * totalWeight;
  for (const rarity of rarities) {
    const bucket = byRarity[rarity];
    if (bucket.length === 0) continue;
    const w = REGULAR_RARITY_WEIGHTS[rarity];
    if (roll < w) {
      return rng.pick(bucket);
    }
    roll -= w;
  }

  return rng.pick(candidates);
}

export interface RollDraftInput {
  readonly wave: number;
  readonly isEndless?: boolean | undefined;
  readonly owned: OwnedSigilMap;
  readonly remainingRedraws: number;
  readonly rng: SeededRng;
  readonly preferExcludeIds?: ReadonlySet<string> | undefined;
  readonly lastRitesSpent?: boolean | undefined;
}

export function rollSigilDraft(input: RollDraftInput): SigilDraftOffer {
  const isEndless = input.isEndless ?? input.wave > 30;
  const mode = getDraftModeForWave(input.wave);
  const fullPool = getEligibleSigilsForMode(
    mode,
    input.owned,
    isEndless,
    undefined,
    input.lastRitesSpent === true,
  );

  if (fullPool.length === 0) {
    return {
      wave: input.wave,
      isEndless,
      mode,
      cards: [],
      skippedEmptyPool: true,
      remainingRedraws: Math.max(0, Math.floor(input.remainingRedraws)),
    };
  }

  const preferredPool =
    input.preferExcludeIds && input.preferExcludeIds.size > 0
      ? fullPool.filter((s) => !input.preferExcludeIds!.has(s.id))
      : fullPool;

  const picked: SigilDefinition[] = [];
  const chosenIds = new Set<string>();

  const drawFromPool = (pool: readonly SigilDefinition[]) => {
    const remaining = pool.filter((s) => !chosenIds.has(s.id));
    if (remaining.length === 0) return;
    const card =
      mode === 'REGULAR'
        ? pickWeightedRegularCard(remaining, input.rng)
        : input.rng.pick(remaining);
    picked.push(card);
    chosenIds.add(card.id);
  };

  while (picked.length < DRAFT_CARD_COUNT && chosenIds.size < preferredPool.length) {
    drawFromPool(preferredPool);
  }
  while (picked.length < DRAFT_CARD_COUNT && chosenIds.size < fullPool.length) {
    drawFromPool(fullPool);
  }

  return {
    wave: input.wave,
    isEndless,
    mode,
    cards: picked,
    skippedEmptyPool: false,
    remainingRedraws: Math.max(0, Math.floor(input.remainingRedraws)),
  };
}

export function redrawSigilDraft(
  currentOffer: SigilDraftOffer,
  owned: OwnedSigilMap,
  rng: SeededRng,
  lastRitesSpent = false,
): { readonly offer: SigilDraftOffer; readonly consumedRedraw: boolean } {
  if (currentOffer.skippedEmptyPool || currentOffer.remainingRedraws <= 0) {
    return { offer: currentOffer, consumedRedraw: false };
  }
  const previousIds = new Set(currentOffer.cards.map((c) => c.id));
  const nextOffer = rollSigilDraft({
    wave: currentOffer.wave,
    isEndless: currentOffer.isEndless,
    owned,
    remainingRedraws: currentOffer.remainingRedraws - 1,
    rng,
    preferExcludeIds: previousIds,
    lastRitesSpent,
  });
  return { offer: nextOffer, consumedRedraw: true };
}

export interface SigilPickupHeroContext {
  readonly currentHp?: number | undefined;
  readonly maxHpAfter?: number | undefined;
  readonly edictIds?: readonly EdictId[] | undefined;
}

export interface PickSigilResult {
  readonly owned: OwnedSigilMap;
  readonly picked: SigilDefinition;
  readonly completedCovenant: CovenantId | null;
  readonly remainingRedraws: number;
  readonly verbs: RunVerbsState;
  readonly pickupHeal: number;
  readonly hpAfterPickup: number | null;
}

export function applySigilPick(
  owned: OwnedSigilMap,
  sigilId: string,
  remainingRedraws: number,
  verbs: RunVerbsState,
  heroContext?: SigilPickupHeroContext,
): PickSigilResult {
  const sigil = SIGILS_BY_ID[sigilId];
  if (!sigil) {
    throw new Error(`Unknown sigilId "${sigilId}"`);
  }
  const prevCount = getOwnedSigilCount(owned, sigilId);
  if (prevCount >= sigil.maxStacks) {
    throw new Error(`Sigil "${sigilId}" is already at maxStacks (${sigil.maxStacks})`);
  }

  const nextOwned: Record<string, number> = {
    ...owned,
    [sigilId]: prevCount + 1,
  };

  let completedCovenant: CovenantId | null = null;
  if (sigil.covenantId !== null) {
    const wasCompleted = isCovenantCompleted(owned, sigil.covenantId);
    if (!wasCompleted && isCovenantCompleted(nextOwned, sigil.covenantId)) {
      completedCovenant = sigil.covenantId;
    }
  }

  const nextRedraws =
    Math.max(0, Math.floor(remainingRedraws)) + (sigil.effect.extraRedraws ?? 0);

  const maxRerolls = verbs.maxRerolls + (sigil.effect.maxRerollBonus ?? 0);
  const maxSkips = verbs.maxSkips + (sigil.effect.maxSkipBonus ?? 0);
  const rerolls = Math.min(maxRerolls, verbs.rerolls + (sigil.effect.rerollNow ?? 0));
  const skips = Math.min(maxSkips, verbs.skips + (sigil.effect.skipNow ?? 0));

  const pickupHeal = computeSingleSigilPickupHeal(sigil, heroContext?.edictIds ?? []);
  let hpAfterPickup: number | null = null;
  if (heroContext?.currentHp !== undefined) {
    const baseHp = Math.max(1, Math.round(heroContext.currentHp));
    const unclamped = baseHp + pickupHeal;
    hpAfterPickup =
      heroContext.maxHpAfter !== undefined
        ? Math.min(Math.max(1, Math.round(heroContext.maxHpAfter)), unclamped)
        : unclamped;
  }

  return {
    owned: nextOwned,
    picked: sigil,
    completedCovenant,
    remainingRedraws: nextRedraws,
    verbs: { rerolls, skips, maxRerolls, maxSkips },
    pickupHeal,
    hpAfterPickup,
  };
}

export function syncHeroWithOwnedSigils(
  hero: Combatant,
  ownedSigils: OwnedSigilMap,
  edictIds: readonly EdictId[] = [],
): Combatant {
  const agg = aggregateOwnedSigilDeltas(ownedSigils);
  const bloodTitheMult = edictIds.includes('blood_tithe') ? 0.8 : 1.0;

  let baseHp: number;
  let baseAtk: number;
  let baseDef: number;
  let baseRes: number;
  let basePen: number;
  let baseSpd: number;
  let baseCritWindow: number;

  if (hero.classId !== null) {
    const cls = getClassById(hero.classId);
    baseHp = cls.stats.hp;
    baseAtk = cls.stats.atk;
    baseDef = cls.stats.def;
    baseRes = cls.stats.res;
    basePen = cls.stats.pen;
    baseSpd = cls.stats.spd;
    baseCritWindow = cls.extraCritWindow;
  } else {
    const prevAgg = aggregateOwnedSigilDeltas(hero.ownedSigils);
    const prevDenom = Math.max(0.01, (1 + prevAgg.maxHpPct) * bloodTitheMult);
    baseHp = Math.max(1, Math.round(hero.maxHp / prevDenom) - prevAgg.maxHp);
    baseAtk = Math.max(0, hero.atk - prevAgg.atk);
    baseDef = Math.max(0, hero.def - prevAgg.def);
    baseRes = Math.max(0, hero.res - prevAgg.res);
    basePen = Math.max(0, hero.pen - prevAgg.pen);
    baseSpd = Math.max(1, hero.spd - prevAgg.spd);
    baseCritWindow = Math.max(0, hero.extraCritWindow - prevAgg.extraCritWindow);
  }

  const maxHp = Math.max(
    1,
    Math.round((baseHp + agg.maxHp) * (1 + agg.maxHpPct) * bloodTitheMult),
  );
  const hp = hero.hp > 0 ? Math.min(maxHp, Math.max(1, hero.hp)) : 0;
  const lastRitesRatio = getLastRitesReviveRatio(ownedSigils);
  const lastRitesCharges = lastRitesRatio > 0 && !hero.lastRitesSpent ? 1 : 0;

  return {
    ...hero,
    maxHp,
    hp,
    shield: clampShield(hero.shield, maxHp),
    atk: Math.max(0, baseAtk + agg.atk),
    def: Math.max(0, baseDef + agg.def),
    res: Math.max(0, baseRes + agg.res),
    pen: Math.max(0, basePen + agg.pen),
    spd: Math.max(1, baseSpd + agg.spd),
    ownedSigils,
    ownedCritBuffs: agg.ownedCritBuffs,
    battleStartShield: agg.battleStartShield,
    battleStartAgility: agg.battleStartAgility,
    shieldGainPct: agg.shieldGainPct,
    dodgeCapBonus: agg.dodgeCapBonus,
    critLifestealRatio: agg.critLifestealRatio,
    extraCritWindow: baseCritWindow + agg.extraCritWindow,
    extraHeresyChance: agg.extraHeresyChance,
    archHeresyChance: agg.archHeresyChance,
    hasAsymptote: getOwnedSigilCount(ownedSigils, 'asymptote') > 0,
    hasGrimoireCovenant: isCovenantCompleteInMap(ownedSigils, 'grimoire'),
    bonusAdditiveDmg: agg.additiveDmg,
    bonusCritAdditiveDmg: agg.critAdditiveDmg,
    lifestealRatio: agg.lifestealRatio,
    lastRitesCharges,
    lastRitesHealRatio: lastRitesRatio > 0 ? lastRitesRatio : LAST_RITES_STACK1_HP_RATIO,
  };
}

export function applySigilPickupToCombatant(
  hero: Combatant,
  sigilId: string,
  edictIds: readonly EdictId[] = [],
  nextOwnedSigils?: OwnedSigilMap,
): { readonly hero: Combatant; readonly healed: number; readonly overhealShieldGained: number } {
  const sigil = SIGILS_BY_ID[sigilId];
  if (!sigil) throw new Error(`Unknown sigilId "${sigilId}"`);
  const syncedHero = syncHeroWithOwnedSigils(
    hero,
    nextOwnedSigils ?? hero.ownedSigils,
    edictIds,
  );
  const rawPickupHeal = sigil.effect.healOnPickup ?? 0;
  if (rawPickupHeal <= 0) {
    return { hero: syncedHero, healed: 0, overhealShieldGained: 0 };
  }
  const res = applyHealingOrSiphon(syncedHero, rawPickupHeal, { edictIds });
  return {
    hero: res.unit,
    healed: res.healed,
    overhealShieldGained: res.overhealShieldGained,
  };
}

export function applyWaveClearVerbRefills(
  verbs: RunVerbsState,
  owned: OwnedSigilMap,
  completedBattles: number,
): RunVerbsState {
  if (completedBattles <= 0) return verbs;
  const agg = aggregateOwnedSigilDeltas(owned);
  let addReroll = 0;
  let addSkip = 0;

  for (const r of agg.rerollRefillCadences) {
    if (r.everyBattles > 0 && completedBattles % r.everyBattles === 0) {
      addReroll += r.stacks;
    }
  }
  for (const s of agg.skipRefillCadences) {
    if (s.everyBattles > 0 && completedBattles % s.everyBattles === 0) {
      addSkip += s.stacks;
    }
  }

  return {
    ...verbs,
    rerolls: Math.min(verbs.maxRerolls, verbs.rerolls + addReroll),
    skips: Math.min(verbs.maxSkips, verbs.skips + addSkip),
  };
}

export interface HeroBuildSnapshot {
  readonly combatant: Combatant;
  readonly battleStartShield: number;
  readonly battleStartAgility: number;
  readonly waveClearBonusHeal: number;
  readonly extraCritWindow: number;
  readonly extraHeresyChance: number;
  readonly archHeresyChance: number;
  readonly completedCovenants: readonly CovenantId[];
}

export function buildHeroFromLoadout(input: {
  readonly classId: ClassId;
  readonly ownedSigils: OwnedSigilMap;
  readonly relicIds: readonly RelicId[];
  readonly edictIds: readonly EdictId[];
  readonly currentHp?: number | undefined;
  readonly lastRitesSpent?: boolean | undefined;
}): HeroBuildSnapshot {
  const cls = getClassById(input.classId);
  const agg = aggregateOwnedSigilDeltas(input.ownedSigils);

  const flatHp = cls.stats.hp + agg.maxHp;
  const bloodTitheMult = input.edictIds.includes('blood_tithe') ? 0.8 : 1.0;
  const maxHp = Math.max(1, Math.round(flatHp * (1 + agg.maxHpPct) * bloodTitheMult));
  const hp =
    input.currentHp !== undefined
      ? Math.max(1, Math.min(maxHp, Math.round(input.currentHp)))
      : maxHp;

  const progress = getCovenantProgress(input.ownedSigils);
  const completed = progress.completed;
  const hasGrimoireCovenant = completed.includes('grimoire');
  const hasAsymptote = getOwnedSigilCount(input.ownedSigils, 'asymptote') > 0;
  const lastRitesRatio = getLastRitesReviveRatio(input.ownedSigils);
  const lastRitesCharges =
    lastRitesRatio > 0 && input.lastRitesSpent !== true ? 1 : 0;
  const extraCritWindow = cls.extraCritWindow + agg.extraCritWindow;

  const rawCombatant = createCombatant({
    id: `hero_${cls.id}`,
    name: cls.name,
    role: 'HERO',
    rank: 'HERO',
    classId: cls.id,
    maxHp,
    hp,
    atk: cls.stats.atk + agg.atk,
    def: cls.stats.def + agg.def,
    res: cls.stats.res + agg.res,
    pen: cls.stats.pen + agg.pen,
    spd: cls.stats.spd + agg.spd,
    shield: 0,
    agility: 0,
    extraDodgeChance: 0,
    weapons: buildClassWeaponSlots(cls),
    ownedCritBuffs: agg.ownedCritBuffs,
    relicIds: input.relicIds,
    ownedSigils: input.ownedSigils,
    battleStartShield: agg.battleStartShield,
    battleStartAgility: agg.battleStartAgility,
    shieldGainPct: agg.shieldGainPct,
    dodgeCapBonus: agg.dodgeCapBonus,
    critLifestealRatio: agg.critLifestealRatio,
    extraCritWindow,
    extraHeresyChance: agg.extraHeresyChance,
    archHeresyChance: agg.archHeresyChance,
    hasAsymptote,
    hasGrimoireCovenant,
    bonusAdditiveDmg: agg.additiveDmg,
    bonusCritAdditiveDmg: agg.critAdditiveDmg,
    lifestealRatio: agg.lifestealRatio,
    reflectRatio: cls.reflectRatio,
    lastRitesCharges,
    lastRitesSpent: input.lastRitesSpent === true,
    lastRitesHealRatio: lastRitesRatio > 0 ? lastRitesRatio : LAST_RITES_STACK1_HP_RATIO,
    invulnerableTurns: 0,
  });

  const combatant = applyHeroWaveStartHooks(rawCombatant, input.edictIds, {
    resetWaveShield: false,
  });

  return {
    combatant,
    battleStartShield: agg.battleStartShield,
    battleStartAgility: agg.battleStartAgility,
    waveClearBonusHeal: agg.healOnWaveClear,
    extraCritWindow,
    extraHeresyChance: agg.extraHeresyChance,
    archHeresyChance: agg.archHeresyChance,
    completedCovenants: completed,
  };
}

export function isMilestoneDraftWave(wave: number): boolean {
  const sub = getSubRound(wave);
  return sub === 5 || sub === 10 || sub === 15 || sub === 20 || sub === 25 || sub === 30;
}
