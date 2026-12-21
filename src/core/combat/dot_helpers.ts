import type { EdictId } from '../types.ts';
import type {
  Combatant,
  CombatantRole,
  DamageType,
  DotTickStep,
  StatusId,
  StatusInstance,
} from './combat_types.ts';
import {
  CRUCIBLE_LOW_HP_INCOMING_MULT,
  computeEffectiveDefensiveStat,
  computeHyperbolicMitigation,
} from './damage.ts';
import { hasSigil } from './sigil_hooks.ts';
import { hasStatus } from './statuses.ts';

export function consumeOneStack(
  statuses: readonly StatusInstance[],
  id: StatusId,
): { readonly statuses: StatusInstance[]; readonly consumed: StatusInstance | null } {
  const idx = statuses.findIndex((s) => s.id === id);
  if (idx === -1) return { statuses: [...statuses], consumed: null };
  const target = statuses[idx]!;
  if (target.stacks <= 1) {
    return { statuses: statuses.filter((_, i) => i !== idx), consumed: target };
  }
  const copy = [...statuses];
  copy[idx] = { ...target, stacks: target.stacks - 1 };
  return { statuses: copy, consumed: target };
}

export function computeDotRawAmount(
  target: Combatant,
  entry: StatusInstance,
  enemyMaxHpRatioPerStack: number,
  atkCapMultiplier: number,
  fallbackFlatPerStack: number,
): number {
  if (entry.sourceRole === 'HERO' && target.role === 'PURSUER') {
    const rawPct = Math.max(1, Math.round(target.maxHp * enemyMaxHpRatioPerStack * entry.stacks));
    return entry.sourceAtk > 0
      ? Math.min(Math.max(1, Math.round(entry.sourceAtk * atkCapMultiplier)), rawPct)
      : rawPct;
  }
  const perStack = entry.flatDamagePerStack > 0 ? entry.flatDamagePerStack : fallbackFlatPerStack;
  return Math.max(1, Math.round(perStack * entry.stacks));
}

export function computeFusionBurstRaw(
  target: Combatant,
  sourceRole: CombatantRole,
  sourceAtk: number,
  enemyMaxHpRatio: number,
  atkCapMultiplier: number,
  playerFlatAmount: number,
): number {
  if (sourceRole === 'HERO' && target.role === 'PURSUER') {
    const rawPct = Math.max(1, Math.round(target.maxHp * enemyMaxHpRatio));
    return sourceAtk > 0
      ? Math.min(Math.max(1, Math.round(sourceAtk * atkCapMultiplier)), rawPct)
      : rawPct;
  }
  return playerFlatAmount;
}

export function scaleIncomingDotForDefender(target: Combatant, dmg: number): number {
  if (dmg <= 0) return 0;
  if (hasSigil(target, 'covenant_crucible_2') && target.hp < target.maxHp * 0.5) {
    return Math.max(1, Math.round(dmg * CRUCIBLE_LOW_HP_INCOMING_MULT));
  }
  return dmg;
}

export function mitigateDotDamage(
  target: Combatant,
  rawDamage: number,
  damageType: DamageType,
  sourceRole: CombatantRole,
  edictIds: readonly EdictId[],
): number {
  if (target.invulnerableTurns > 0 || rawDamage <= 0) return 0;
  if (damageType === 'TRUE') {
    return scaleIncomingDotForDefender(target, Math.max(1, Math.round(rawDamage)));
  }
  const effStat = computeEffectiveDefensiveStat(target, damageType, edictIds, sourceRole);
  const mit = computeHyperbolicMitigation(effStat, 0, damageType, target.role);
  return scaleIncomingDotForDefender(target, Math.max(1, Math.round(rawDamage * mit)));
}

export function wakeSlumberIfDamaged(
  unit: Combatant,
  dealtDamage: boolean,
): { readonly unit: Combatant; readonly woke: boolean } {
  if (!dealtDamage || !hasStatus(unit, 'slumber')) return { unit, woke: false };
  return {
    unit: { ...unit, statuses: unit.statuses.filter((s) => s.id !== 'slumber') },
    woke: true,
  };
}

export function buildDotStep(
  kind: 'FUSION' | 'DOT',
  id: StatusId,
  damageType: DamageType,
  targetAfter: Combatant,
  fields?: Partial<DotTickStep>,
): DotTickStep {
  return {
    kind,
    id,
    damageType,
    shieldShredded: 0,
    shieldAbsorbed: 0,
    silverBlock: false,
    shieldBroken: false,
    hpDamage: 0,
    totalDamage: 0,
    tempoDelayApplied: 0,
    guardDamageDealt: 0,
    statusesApplied: [],
    isImmune: false,
    isCritTick: false,
    wokeSlumber: false,
    triggeredLastRites: false,
    targetHpAfter: targetAfter.hp,
    targetShieldAfter: targetAfter.shield,
    isLethal: targetAfter.hp <= 0,
    ...fields,
  };
}
