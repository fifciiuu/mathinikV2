import type { EdictId } from '../types.ts';
import type {
  BaseDotId,
  Combatant,
  CombatantRole,
  DamageType,
  DotFusionId,
  DotTickResolution,
  DotTickStep,
  StatusId,
  StatusInstance,
} from './combat_types.ts';
import {
  BLAZE_SHIELD_MULT,
  applySingleHitDamage,
  computeEffectiveDefensiveStat,
  computeHyperbolicMitigation,
} from './damage.ts';
import {
  STATUS_DEFINITIONS,
  applyStatus,
  getStatusInstance,
  getStatusStacks,
  hasStatus,
} from './statuses.ts';

export const FUSION_PRIORITY_RECIPE: readonly {
  readonly id: DotFusionId;
  readonly primerA: BaseDotId;
  readonly primerB: BaseDotId;
}[] = [
  { id: 'hellfire', primerA: 'blaze', primerB: 'blight' },
  { id: 'plagueburst', primerA: 'poison', primerB: 'blight' },
  { id: 'cauterize', primerA: 'blaze', primerB: 'bleed' },
  { id: 'brimstone', primerA: 'blaze', primerB: 'poison' },
  { id: 'gangrene', primerA: 'bleed', primerB: 'blight' },
  { id: 'venomblood', primerA: 'bleed', primerB: 'poison' },
] as const;

export const DOT_TICK_EXECUTION_ORDER: readonly StatusId[] = [
  'blaze',
  'bleed',
  'poison',
  'blight',
  'plagueburst',
  'venomblood',
] as const;

function consumeOneStack(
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

function computeDotRawAmount(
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

function computeFusionBurstRaw(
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

function mitigateDotDamage(
  target: Combatant,
  rawDamage: number,
  damageType: DamageType,
  sourceRole: CombatantRole,
  edictIds: readonly EdictId[],
): number {
  if (target.invulnerableTurns > 0) return 0;
  if (damageType === 'TRUE') return Math.max(1, Math.round(rawDamage));
  const effStat = computeEffectiveDefensiveStat(target, damageType, edictIds, sourceRole);
  const mit = computeHyperbolicMitigation(effStat, 0, damageType, target.role);
  return Math.max(1, Math.round(rawDamage * mit));
}

function wakeSlumberIfDamaged(
  unit: Combatant,
  dealtDamage: boolean,
): { readonly unit: Combatant; readonly woke: boolean } {
  if (!dealtDamage || !hasStatus(unit, 'slumber')) return { unit, woke: false };
  return {
    unit: { ...unit, statuses: unit.statuses.filter((s) => s.id !== 'slumber') },
    woke: true,
  };
}

function buildDotStep(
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
    hpDamage: 0,
    totalDamage: 0,
    tempoDelayApplied: 0,
    statusesApplied: [],
    wokeSlumber: false,
    triggeredLastRites: false,
    targetHpAfter: targetAfter.hp,
    targetShieldAfter: targetAfter.shield,
    isLethal: targetAfter.hp <= 0,
    ...fields,
  };
}

export interface DotTickOutcome {
  readonly unit: Combatant;
  readonly resolution: DotTickResolution;
  readonly guardRecoveredOnExpiry: boolean;
}

export function resolveDotTick(
  initialUnit: Combatant,
  edictIds: readonly EdictId[] = [],
): DotTickOutcome {
  let working = initialUnit;
  const fusionsTriggered: DotFusionId[] = [];
  const steps: DotTickStep[] = [];
  let totalHpLost = 0;
  let totalShieldLost = 0;
  let wokeSlumberAny = false;
  let abortedLethal = false;

  while (working.hp > 0) {
    const match = FUSION_PRIORITY_RECIPE.find(
      (r) => getStatusStacks(working, r.primerA) >= 1 && getStatusStacks(working, r.primerB) >= 1,
    );
    if (!match) break;

    const cA = consumeOneStack(working.statuses, match.primerA);
    const cB = consumeOneStack(cA.statuses, match.primerB);
    working = { ...working, statuses: cB.statuses };

    const sourceAtk = Math.max(cA.consumed?.sourceAtk ?? 0, cB.consumed?.sourceAtk ?? 0);
    const sourceRole: CombatantRole =
      cA.consumed?.sourceRole === 'HERO' || cB.consumed?.sourceRole === 'HERO' ? 'HERO' : 'PURSUER';
    const hasCovenant = Boolean(cA.consumed?.hasCovenant || cB.consumed?.hasCovenant);
    fusionsTriggered.push(match.id);

    if (match.id === 'hellfire') {
      const shieldShredded = Math.round(working.shield * 0.5);
      working = { ...working, shield: Math.max(0, working.shield - shieldShredded) };
      totalShieldLost += shieldShredded;

      const rawBurst =
        working.invulnerableTurns > 0
          ? 0
          : computeFusionBurstRaw(working, sourceRole, sourceAtk, 0.08, 3.5, 18);
      const hit = applySingleHitDamage(working, rawBurst, 'TRUE');
      const wake = wakeSlumberIfDamaged(hit.unit, rawBurst > 0);
      working = wake.unit;
      totalHpLost += hit.hpDamage;
      if (wake.woke) wokeSlumberAny = true;

      steps.push(
        buildDotStep('FUSION', 'hellfire', 'TRUE', working, {
          shieldShredded,
          hpDamage: hit.hpDamage,
          totalDamage: rawBurst,
          wokeSlumber: wake.woke,
          triggeredLastRites: hit.triggeredLastRites,
        }),
      );
      if (working.hp <= 0) {
        abortedLethal = true;
        break;
      }
    } else if (match.id === 'plagueburst') {
      const applied: StatusId[] = [];
      const dotRes = applyStatus(working, 'plagueburst', {
        stacks: 1,
        durationTurns: 2,
        sourceAtk,
        sourceRole,
        flatDamagePerStack: 10,
        hasCovenant,
        edictIds,
      });
      if (dotRes.appliedStatus) applied.push(dotRes.appliedStatus);
      const stunRes = applyStatus(dotRes.unit, 'stun', {
        stacks: 1,
        durationTurns: 1,
        sourceAtk,
        sourceRole,
        edictIds,
      });
      working = stunRes.unit;
      if (stunRes.appliedStatus) applied.push(stunRes.appliedStatus);
      totalShieldLost += stunRes.shieldShredded;

      steps.push(
        buildDotStep('FUSION', 'plagueburst', 'TRUE', working, {
          shieldShredded: stunRes.shieldShredded,
          tempoDelayApplied: stunRes.tempoDelayApplied,
          statusesApplied: applied,
        }),
      );
    } else if (match.id === 'cauterize') {
      const rawBurst =
        working.invulnerableTurns > 0
          ? 0
          : computeFusionBurstRaw(working, sourceRole, sourceAtk, 0.06, 3.0, 14);
      const hit = applySingleHitDamage(working, rawBurst, 'TRUE');
      working = hit.unit;
      totalHpLost += hit.hpDamage;

      const applied: StatusId[] = [];
      if (working.hp > 0) {
        const sunderRes = applyStatus(working, 'sunder', {
          stacks: 2,
          durationTurns: 3,
          sourceAtk,
          sourceRole,
          edictIds,
        });
        working = sunderRes.unit;
        if (sunderRes.appliedStatus) applied.push(sunderRes.appliedStatus);
      }
      const wake = wakeSlumberIfDamaged(working, rawBurst > 0);
      working = wake.unit;
      if (wake.woke) wokeSlumberAny = true;

      steps.push(
        buildDotStep('FUSION', 'cauterize', 'TRUE', working, {
          hpDamage: hit.hpDamage,
          totalDamage: rawBurst,
          statusesApplied: applied,
          wokeSlumber: wake.woke,
          triggeredLastRites: hit.triggeredLastRites,
        }),
      );
      if (working.hp <= 0) {
        abortedLethal = true;
        break;
      }
    } else if (match.id === 'brimstone') {
      const rawBlast = computeFusionBurstRaw(working, sourceRole, sourceAtk, 0.06, 3.0, 14);
      const mitDmg = mitigateDotDamage(working, rawBlast, 'MAGIC', sourceRole, edictIds);
      const hit = applySingleHitDamage(working, mitDmg, 'MAGIC');
      const delayed: Combatant = { ...hit.unit, tempo: Math.max(0, hit.unit.tempo + 20) };
      const wake = wakeSlumberIfDamaged(delayed, mitDmg > 0);
      working = wake.unit;
      totalHpLost += hit.hpDamage;
      totalShieldLost += hit.shieldAbsorbed;
      if (wake.woke) wokeSlumberAny = true;

      steps.push(
        buildDotStep('FUSION', 'brimstone', 'MAGIC', working, {
          shieldAbsorbed: hit.shieldAbsorbed,
          hpDamage: hit.hpDamage,
          totalDamage: mitDmg,
          tempoDelayApplied: 20,
          wokeSlumber: wake.woke,
          triggeredLastRites: hit.triggeredLastRites,
        }),
      );
      if (working.hp <= 0) {
        abortedLethal = true;
        break;
      }
    } else if (match.id === 'gangrene') {
      const gRes = applyStatus(working, 'gangrene', {
        stacks: 1,
        durationTurns: 3,
        sourceAtk,
        sourceRole,
        edictIds,
      });
      working = gRes.unit;
      steps.push(
        buildDotStep('FUSION', 'gangrene', 'TRUE', working, {
          statusesApplied: gRes.appliedStatus ? [gRes.appliedStatus] : [],
        }),
      );
    } else if (match.id === 'venomblood') {
      const vbRes = applyStatus(working, 'venomblood', {
        stacks: 1,
        durationTurns: 3,
        sourceAtk,
        sourceRole,
        flatDamagePerStack: 9,
        hasCovenant,
        edictIds,
      });
      working = vbRes.unit;
      steps.push(
        buildDotStep('FUSION', 'venomblood', 'PHYSICAL', working, {
          statusesApplied: vbRes.appliedStatus ? [vbRes.appliedStatus] : [],
        }),
      );
    }
  }

  if (!abortedLethal && working.hp > 0) {
    for (const dotId of DOT_TICK_EXECUTION_ORDER) {
      const entry = getStatusInstance(working, dotId);
      if (!entry || entry.stacks <= 0) continue;

      const baseRatio = entry.hasCovenant ? 0.035 : 0.02;
      let tickDmg = 0;
      let dmgType: DamageType = 'TRUE';
      let shieldMult = 1.0;

      if (dotId === 'blaze') {
        const raw = computeDotRawAmount(working, entry, baseRatio, 3.0, 6);
        tickDmg = mitigateDotDamage(working, raw, 'MAGIC', entry.sourceRole, edictIds);
        dmgType = 'MAGIC';
        shieldMult = BLAZE_SHIELD_MULT;
      } else if (dotId === 'bleed') {
        const raw = computeDotRawAmount(working, entry, baseRatio, 3.0, 6);
        tickDmg = mitigateDotDamage(working, raw, 'PHYSICAL', entry.sourceRole, edictIds);
        dmgType = 'PHYSICAL';
      } else if (dotId === 'poison') {
        const raw = computeDotRawAmount(working, entry, baseRatio, 3.0, 6);
        tickDmg = mitigateDotDamage(working, raw, 'MAGIC', entry.sourceRole, edictIds);
        dmgType = 'MAGIC';
      } else if (dotId === 'blight') {
        const raw = computeDotRawAmount(working, entry, baseRatio, 3.0, 6);
        tickDmg = working.invulnerableTurns > 0 ? 0 : raw;
        dmgType = 'TRUE';
      } else if (dotId === 'plagueburst') {
        const raw = computeDotRawAmount(working, entry, 0.04, 3.0, 10);
        tickDmg = working.invulnerableTurns > 0 ? 0 : raw;
        dmgType = 'TRUE';
      } else if (dotId === 'venomblood') {
        const raw = computeDotRawAmount(working, entry, 0.035, 3.0, 9);
        if (working.invulnerableTurns <= 0) {
          const physHalf = Math.floor(raw * 0.5);
          const magHalf = raw - physHalf;
          const physMit =
            physHalf > 0
              ? mitigateDotDamage(working, physHalf, 'PHYSICAL', entry.sourceRole, edictIds)
              : 0;
          const magMit =
            magHalf > 0
              ? mitigateDotDamage(working, magHalf, 'MAGIC', entry.sourceRole, edictIds)
              : 0;
          tickDmg = Math.max(1, physMit + magMit);
        }
        dmgType = 'PHYSICAL';
      }

      const hit = applySingleHitDamage(working, tickDmg, dmgType, shieldMult);
      const wake = wakeSlumberIfDamaged(hit.unit, tickDmg > 0);
      working = wake.unit;
      totalHpLost += hit.hpDamage;
      totalShieldLost += hit.shieldAbsorbed;
      if (wake.woke) wokeSlumberAny = true;

      steps.push(
        buildDotStep('DOT', dotId, dmgType, working, {
          shieldAbsorbed: hit.shieldAbsorbed,
          hpDamage: hit.hpDamage,
          totalDamage: tickDmg,
          wokeSlumber: wake.woke,
          triggeredLastRites: hit.triggeredLastRites,
        }),
      );
      if (working.hp <= 0) {
        abortedLethal = true;
        break;
      }
    }
  }

  let guardRecoveredOnExpiry = false;
  if (!abortedLethal && working.hp > 0) {
    const hadGangrene = hasStatus(working, 'gangrene');
    const decayed = working.statuses
      .map((s) =>
        STATUS_DEFINITIONS[s.id].decayPhase === 'DOT_TICK'
          ? { ...s, remainingTurns: s.remainingTurns - 1 }
          : s,
      )
      .filter((s) => s.remainingTurns > 0);
    working = { ...working, statuses: decayed };

    if (
      hadGangrene &&
      !hasStatus(working, 'gangrene') &&
      working.pendingGuardRefill &&
      !working.staggered &&
      working.maxGuardStacks > 0
    ) {
      working = {
        ...working,
        guard: working.maxGuardStacks * 100,
        guardStacks: working.maxGuardStacks,
        pendingGuardRefill: false,
      };
      guardRecoveredOnExpiry = true;
    }
  }

  return {
    unit: working,
    resolution: {
      targetId: initialUnit.id,
      fusionsTriggered,
      steps,
      totalHpLost,
      totalShieldLost,
      wokeSlumber: wokeSlumberAny,
      abortedLethal,
    },
    guardRecoveredOnExpiry,
  };
}
