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
import { createCombatant } from '../combat/combat_factory.ts';
import type {
  ActiveVerbsState,
  ClassId,
  Combatant,
  CritBuffId,
  RelicId,
} from '../combat/combat_types.ts';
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
  return getOwnedSigilCount(owned, 'fate_weaver') > 0
    ? FATE_WEAVER_REDRAWS_PER_RUN
    : BASE_REDRAWS_PER_RUN;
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
): boolean {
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
): readonly SigilDefinition[] {
  return ALL_SIGILS.filter((sigil) => {
    if (excludedIds?.has(sigil.id)) return false;
    if (mode === 'LEGENDARY_MILESTONE' && sigil.rarity !== 'LEGENDARY') return false;
    if (mode === 'EPIC_MILESTONE' && sigil.rarity !== 'EPIC') return false;
    if (mode === 'REGULAR' && sigil.rarity === 'LEGENDARY') return false;
    return isSigilEligible(sigil, owned, isEndless);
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
}

export function rollSigilDraft(input: RollDraftInput): SigilDraftOffer {
  const isEndless = input.isEndless ?? input.wave > 30;
  const mode = getDraftModeForWave(input.wave);
  const fullPool = getEligibleSigilsForMode(mode, input.owned, isEndless);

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
  });
  return { offer: nextOffer, consumedRedraw: true };
}

export interface PickSigilResult {
  readonly owned: OwnedSigilMap;
  readonly picked: SigilDefinition;
  readonly completedCovenant: CovenantId | null;
  readonly remainingRedraws: number;
  readonly verbs: RunVerbsState;
}

export function applySigilPick(
  owned: OwnedSigilMap,
  sigilId: string,
  remainingRedraws: number,
  verbs: RunVerbsState,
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

  return {
    owned: nextOwned,
    picked: sigil,
    completedCovenant,
    remainingRedraws: nextRedraws,
    verbs: { rerolls, skips, maxRerolls, maxSkips },
  };
}

export function applyWaveClearVerbRefills(
  verbs: RunVerbsState,
  owned: OwnedSigilMap,
  completedBattles: number,
): RunVerbsState {
  if (completedBattles <= 0) return verbs;
  let addReroll = 0;
  let addSkip = 0;

  if (getOwnedSigilCount(owned, 'omni_grimoire') > 0 && completedBattles % 2 === 0) {
    addReroll += 1;
    addSkip += 1;
  }
  if (getOwnedSigilCount(owned, 'covenant_grimoire_3') > 0 && completedBattles % 3 === 0) {
    addReroll += 1;
    addSkip += 1;
  }
  if (getOwnedSigilCount(owned, 'scholars_quill') > 0 && completedBattles % 4 === 0) {
    addReroll += 1;
  }
  if (getOwnedSigilCount(owned, 'heretics_step') > 0 && completedBattles % 4 === 0) {
    addSkip += 1;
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
  let flatHp = cls.stats.hp;
  let maxHpPct = 0;
  let atk = cls.stats.atk;
  let def = cls.stats.def;
  let res = cls.stats.res;
  let pen = cls.stats.pen;
  let spd = cls.stats.spd;
  let battleStartShield = 0;
  let battleStartAgility = 0;
  let bonusAdditiveDmg = 0;
  let bonusCritAdditiveDmg = 0;
  let lifestealRatio = 0;
  let extraDodgeChance = 0;
  let waveClearBonusHeal = 0;
  let extraCritWindow = cls.extraCritWindow;
  let extraHeresyChance = 0;
  let archHeresyChance = 0;
  const ownedCritBuffs: CritBuffId[] = [];

  for (const sigil of ALL_SIGILS) {
    const stacks = getOwnedSigilCount(input.ownedSigils, sigil.id);
    if (stacks <= 0) continue;
    const eff = sigil.effect;
    if (eff.maxHp) flatHp += eff.maxHp * stacks;
    if (eff.maxHpPct) maxHpPct += eff.maxHpPct * stacks;
    if (eff.atk) atk += eff.atk * stacks;
    if (eff.def) def += eff.def * stacks;
    if (eff.res) res += eff.res * stacks;
    if (eff.pen) pen += eff.pen * stacks;
    if (eff.spd) spd += eff.spd * stacks;
    if (eff.battleStartShield) battleStartShield += eff.battleStartShield * stacks;
    if (eff.battleStartAgility) battleStartAgility += eff.battleStartAgility * stacks;
    if (eff.additiveDmg) bonusAdditiveDmg += eff.additiveDmg * stacks;
    if (eff.critAdditiveDmg) bonusCritAdditiveDmg += eff.critAdditiveDmg * stacks;
    if (eff.lifestealRatio) lifestealRatio += eff.lifestealRatio * stacks;
    if (eff.dodgeCapBonus) extraDodgeChance += eff.dodgeCapBonus * stacks;
    if (eff.healOnWaveClear) waveClearBonusHeal += eff.healOnWaveClear * stacks;
    if (eff.extraCritWindow) extraCritWindow += eff.extraCritWindow * stacks;
    if (eff.extraHeresyChance) extraHeresyChance += eff.extraHeresyChance * stacks;
    if (eff.archHeresyChance) archHeresyChance += eff.archHeresyChance * stacks;
    if (eff.critBuffUnlock && !ownedCritBuffs.includes(eff.critBuffUnlock)) {
      ownedCritBuffs.push(eff.critBuffUnlock);
    }
  }

  const bloodTitheMult = input.edictIds.includes('blood_tithe') ? 0.8 : 1.0;
  const maxHp = Math.max(1, Math.round(flatHp * (1 + maxHpPct) * bloodTitheMult));
  const hp =
    input.currentHp !== undefined
      ? Math.max(1, Math.min(maxHp, Math.round(input.currentHp)))
      : maxHp;

  const progress = getCovenantProgress(input.ownedSigils);
  const completed = progress.completed;
  const hasDotCovenant =
    completed.includes('inferno') ||
    completed.includes('flayer') ||
    completed.includes('apothecary') ||
    completed.includes('plaguebearer');
  const hasGrimoireCovenant = completed.includes('grimoire');
  const hasAsymptote = getOwnedSigilCount(input.ownedSigils, 'asymptote') > 0;
  const lastRitesRatio = getLastRitesReviveRatio(input.ownedSigils);
  const lastRitesCharges =
    lastRitesRatio > 0 && input.lastRitesSpent !== true ? 1 : 0;

  if (completed.includes('lantern')) {
    bonusAdditiveDmg += 0.15;
  }
  if (completed.includes('axiom')) {
    bonusAdditiveDmg += 0.1;
  }
  if (getOwnedSigilCount(input.ownedSigils, 'covenant_eclipse_1') > 0) {
    bonusAdditiveDmg += 0.08;
  }

  const combatant = createCombatant({
    id: `hero_${cls.id}`,
    name: cls.name,
    role: 'HERO',
    rank: 'HERO',
    classId: cls.id,
    maxHp,
    hp,
    atk,
    def,
    res,
    pen,
    spd,
    shield: battleStartShield,
    agility: battleStartAgility,
    extraDodgeChance,
    weapons: buildClassWeaponSlots(cls),
    ownedCritBuffs,
    relicIds: input.relicIds,
    hasAsymptote,
    hasDotCovenant,
    hasGrimoireCovenant,
    bonusAdditiveDmg,
    bonusCritAdditiveDmg,
    lifestealRatio,
    reflectRatio: cls.reflectRatio,
    lastRitesCharges,
    lastRitesHealRatio: lastRitesRatio > 0 ? lastRitesRatio : LAST_RITES_STACK1_HP_RATIO,
    invulnerableTurns:
      getOwnedSigilCount(input.ownedSigils, 'aegis_of_the_martyr') > 0 ? 1 : 0,
  });

  return {
    combatant,
    battleStartShield,
    battleStartAgility,
    waveClearBonusHeal,
    extraCritWindow,
    extraHeresyChance,
    archHeresyChance,
    completedCovenants: completed,
  };
}

export function isMilestoneDraftWave(wave: number): boolean {
  const sub = getSubRound(wave);
  return sub === 5 || sub === 10 || sub === 15 || sub === 20 || sub === 25 || sub === 30;
}
