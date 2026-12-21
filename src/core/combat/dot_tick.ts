import type { SeededRng } from '../rng.ts';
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
  CRUCIBLE_LOW_HP_INCOMING_MULT,
  INFERNO_BLAZE_SHIELD_MULT,
  applyShieldGain,
  applySingleHitDamage,
  computeEffectiveDefensiveStat,
  computeHyperbolicMitigation,
} from './damage.ts';
import { applyMilestoneGuardDamage } from './combat_reactions.ts';
import {
  computeBaseDotPotencyMult,
  computeFusionPotencyMult,
  hasCompletedCovenant,
  hasSigil,
  recordCinderVesselIntake,
} from './sigil_hooks.ts';
import {
  STATUS_DEFINITIONS,
  applyStatus,
  getStatusInstance,
  getStatusStacks,
  hasStatus,
} from './statuses.ts';
import { applyImmediateTempoAdvance } from './tempo.ts';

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
  'blaze', 'bleed', 'poison', 'blight', 'plagueburst', 'venomblood',
] as const;

export const CRIMSON_RUPTURE_CRIT_CHANCE = 0.3;
export const CRIMSON_RUPTURE_CRIT_MULT = 1.35;
export const PLAGUEBEARER_BLIGHT_GUARD_SHRED = 12;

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

function scaleIncomingDotForDefender(target: Combatant, dmg: number): number {
  if (dmg <= 0) return 0;
  if (hasSigil(target, 'covenant_crucible_2') && target.hp < target.maxHp * 0.5) {
    return Math.max(1, Math.round(dmg * CRUCIBLE_LOW_HP_INCOMING_MULT));
  }
  return dmg;
}

function mitigateDotDamage(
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
    kind, id, damageType,
    shieldShredded: 0, shieldAbsorbed: 0, hpDamage: 0, totalDamage: 0,
    tempoDelayApplied: 0, guardDamageDealt: 0, statusesApplied: [],
    isImmune: false, isCritTick: false, wokeSlumber: false, triggeredLastRites: false,
    targetHpAfter: targetAfter.hp, targetShieldAfter: targetAfter.shield, isLethal: targetAfter.hp <= 0,
    ...fields,
  };
}

export interface DotTickContext {
  readonly opponent?: Combatant | undefined;
  readonly rng?: SeededRng | undefined;
}

export interface DotTickOutcome {
  readonly unit: Combatant;
  readonly opponent?: Combatant | undefined;
  readonly resolution: DotTickResolution;
  readonly guardRecoveredOnExpiry: boolean;
  readonly guardBrokenByBlight?: boolean | undefined;
  readonly blightGuardBreakBurst?: number | undefined;
}

export function resolveDotTick(
  initialUnit: Combatant,
  edictIds: readonly EdictId[] = [],
  context?: DotTickContext,
): DotTickOutcome {
  let working = initialUnit;
  let workingOpponent = context?.opponent;
  const fusionsTriggered: DotFusionId[] = [];
  const steps: DotTickStep[] = [];
  let totalHpLost = 0;
  let totalShieldLost = 0;
  let wokeSlumberAny = false;
  let abortedLethal = false;
  let guardBrokenByBlight = false;
  let blightGuardBreakBurst = 0;
  let lastRitesImmunityActive = working.invulnerableTurns > 0;

  const getSourceUnit = (role: CombatantRole): Combatant | undefined => {
    if (workingOpponent && workingOpponent.role === role) return workingOpponent;
    if (working.role === role) return working;
    return undefined;
  };

  const applyCataclysmicSealIfOwned = () => {
    if (workingOpponent && hasSigil(workingOpponent, 'cataclysmic_seal')) {
      workingOpponent = applyImmediateTempoAdvance(workingOpponent, 0.15);
      workingOpponent = applyShieldGain(workingOpponent, 12, edictIds).unit;
    } else if (hasSigil(working, 'cataclysmic_seal')) {
      working = applyImmediateTempoAdvance(working, 0.15);
      working = applyShieldGain(working, 12, edictIds).unit;
    }
  };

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
    const sourceUnit = getSourceUnit(sourceRole);
    const hasCovenant = Boolean(cA.consumed?.hasCovenant || cB.consumed?.hasCovenant);
    const fusionMult = computeFusionPotencyMult(sourceUnit, match.id);
    const flayerBleedMult =
      sourceUnit && hasCompletedCovenant(sourceUnit, 'flayer') && hasStatus(working, 'bleed')
        ? 1.15
        : 1.0;

    fusionsTriggered.push(match.id);
    applyCataclysmicSealIfOwned();

    if (lastRitesImmunityActive) {
      const dmgType: DamageType =
        match.id === 'brimstone' ? 'MAGIC' : match.id === 'venomblood' ? 'PHYSICAL' : 'TRUE';
      steps.push(buildDotStep('FUSION', match.id, dmgType, working, { isImmune: true }));
      continue;
    }

    if (match.id === 'hellfire') {
      if (working.goldenWardHits > 0) {
        working = { ...working, goldenWardHits: working.goldenWardHits - 1 };
        steps.push(buildDotStep('FUSION', 'hellfire', 'TRUE', working, { isImmune: true }));
        continue;
      }

      const shieldShredded = Math.round(working.shield * 0.5);
      working = { ...working, shield: Math.max(0, working.shield - shieldShredded) };
      totalShieldLost += shieldShredded;

      const baseBurst = computeFusionBurstRaw(working, sourceRole, sourceAtk, 0.08, 3.5, 18);
      const rawBurst = scaleIncomingDotForDefender(
        working,
        Math.max(1, Math.round(baseBurst * fusionMult * flayerBleedMult)),
      );
      const hit = applySingleHitDamage(working, rawBurst, 'TRUE');
      const wake = wakeSlumberIfDamaged(hit.unit, !hit.isImmune && rawBurst > 0);
      working = hit.isImmune ? hit.unit : recordCinderVesselIntake(wake.unit, rawBurst);
      totalHpLost += hit.hpDamage;
      if (wake.woke) wokeSlumberAny = true;
      if (hit.triggeredLastRites) lastRitesImmunityActive = true;

      steps.push(
        buildDotStep('FUSION', 'hellfire', 'TRUE', working, {
          shieldShredded,
          hpDamage: hit.hpDamage,
          totalDamage: hit.isImmune ? 0 : rawBurst,
          isImmune: hit.isImmune,
          wokeSlumber: wake.woke,
          triggeredLastRites: hit.triggeredLastRites,
        }),
      );
      if (working.hp <= 0) {
        abortedLethal = true;
        break;
      }
    } else if (match.id === 'plagueburst') {
      const hadTorporBefore = hasStatus(working, 'torpor');
      const applied: StatusId[] = [];
      const dotRes = applyStatus(working, 'plagueburst', {
        stacks: 1,
        durationTurns: 2,
        sourceAtk,
        sourceRole,
        sourceUnit,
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
        sourceUnit,
        edictIds,
      });
      working = stunRes.unit;
      if (stunRes.appliedStatus) applied.push(stunRes.appliedStatus);
      totalShieldLost += stunRes.shieldShredded;

      if (
        !hadTorporBefore &&
        hasStatus(working, 'torpor') &&
        workingOpponent &&
        hasCompletedCovenant(workingOpponent, 'hourglass')
      ) {
        workingOpponent = applyImmediateTempoAdvance(workingOpponent, 0.25);
      }

      steps.push(
        buildDotStep('FUSION', 'plagueburst', 'TRUE', working, {
          shieldShredded: stunRes.shieldShredded,
          tempoDelayApplied: stunRes.tempoDelayApplied,
          statusesApplied: applied,
        }),
      );
    } else if (match.id === 'cauterize') {
      const baseBurst = computeFusionBurstRaw(working, sourceRole, sourceAtk, 0.06, 3.0, 14);
      const rawBurst = scaleIncomingDotForDefender(
        working,
        Math.max(1, Math.round(baseBurst * fusionMult * flayerBleedMult)),
      );
      const hit = applySingleHitDamage(working, rawBurst, 'TRUE');
      working = hit.isImmune ? hit.unit : recordCinderVesselIntake(hit.unit, rawBurst);
      totalHpLost += hit.hpDamage;
      if (hit.triggeredLastRites) lastRitesImmunityActive = true;

      const applied: StatusId[] = [];
      if (working.hp > 0 && !hit.isImmune && !hit.triggeredLastRites) {
        const sunderRes = applyStatus(working, 'sunder', {
          stacks: 2,
          durationTurns: 3,
          sourceAtk,
          sourceRole,
          sourceUnit,
          edictIds,
        });
        working = sunderRes.unit;
        if (sunderRes.appliedStatus) applied.push(sunderRes.appliedStatus);
      }
      const wake = wakeSlumberIfDamaged(working, !hit.isImmune && rawBurst > 0);
      working = wake.unit;
      if (wake.woke) wokeSlumberAny = true;

      steps.push(
        buildDotStep('FUSION', 'cauterize', 'TRUE', working, {
          hpDamage: hit.hpDamage,
          totalDamage: hit.isImmune ? 0 : rawBurst,
          statusesApplied: applied,
          isImmune: hit.isImmune,
          wokeSlumber: wake.woke,
          triggeredLastRites: hit.triggeredLastRites,
        }),
      );
      if (working.hp <= 0) {
        abortedLethal = true;
        break;
      }
    } else if (match.id === 'brimstone') {
      const baseBlast = computeFusionBurstRaw(working, sourceRole, sourceAtk, 0.06, 3.0, 14);
      const scaledBlast = Math.max(1, Math.round(baseBlast * fusionMult));
      const mitDmg = mitigateDotDamage(working, scaledBlast, 'MAGIC', sourceRole, edictIds);
      const hit = applySingleHitDamage(working, mitDmg, 'MAGIC');
      const tempoDelay = hit.isImmune || hit.triggeredLastRites ? 0 : 20;
      const delayed: Combatant =
        tempoDelay > 0 ? { ...hit.unit, tempo: Math.max(0, hit.unit.tempo + tempoDelay) } : hit.unit;
      const wake = wakeSlumberIfDamaged(delayed, !hit.isImmune && mitDmg > 0);
      working = hit.isImmune ? wake.unit : recordCinderVesselIntake(wake.unit, mitDmg);
      totalHpLost += hit.hpDamage;
      totalShieldLost += hit.shieldAbsorbed;
      if (wake.woke) wokeSlumberAny = true;
      if (hit.triggeredLastRites) lastRitesImmunityActive = true;

      steps.push(
        buildDotStep('FUSION', 'brimstone', 'MAGIC', working, {
          shieldAbsorbed: hit.shieldAbsorbed,
          hpDamage: hit.hpDamage,
          totalDamage: hit.isImmune ? 0 : mitDmg,
          tempoDelayApplied: tempoDelay,
          isImmune: hit.isImmune,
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
        sourceUnit,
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
        sourceUnit,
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

      const dmgTypeForStep: DamageType =
        dotId === 'blaze' || dotId === 'poison'
          ? 'MAGIC'
          : dotId === 'bleed' || dotId === 'venomblood'
            ? 'PHYSICAL'
            : 'TRUE';

      if (lastRitesImmunityActive) {
        steps.push(buildDotStep('DOT', dotId, dmgTypeForStep, working, { isImmune: true }));
        continue;
      }

      const sourceUnit = getSourceUnit(entry.sourceRole);
      const hasThisDotCovenant =
        entry.hasCovenant ||
        (sourceUnit !== undefined &&
          ((dotId === 'blaze' && hasCompletedCovenant(sourceUnit, 'inferno')) ||
            (dotId === 'bleed' && hasCompletedCovenant(sourceUnit, 'flayer')) ||
            (dotId === 'poison' && hasCompletedCovenant(sourceUnit, 'apothecary')) ||
            (dotId === 'blight' && hasCompletedCovenant(sourceUnit, 'plaguebearer'))));
      const baseRatio = hasThisDotCovenant ? 0.035 : 0.02;
      const potencyMult =
        dotId === 'blaze' || dotId === 'bleed' || dotId === 'poison' || dotId === 'blight'
          ? computeBaseDotPotencyMult(sourceUnit, dotId)
          : dotId === 'plagueburst' || dotId === 'venomblood'
            ? computeFusionPotencyMult(sourceUnit, dotId)
            : 1.0;
      const flayerBleedActive = Boolean(
        sourceUnit && hasCompletedCovenant(sourceUnit, 'flayer') && hasStatus(working, 'bleed'),
      );
      const isCritTick = Boolean(
        sourceUnit &&
          hasSigil(sourceUnit, 'crimson_rupture') &&
          context?.rng !== undefined &&
          context.rng.chance(CRIMSON_RUPTURE_CRIT_CHANCE),
      );
      const critMult = isCritTick ? CRIMSON_RUPTURE_CRIT_MULT : 1.0;

      let tickDmg = 0;
      let shieldMult = 1.0;

      if (dotId === 'blaze') {
        const raw = Math.round(computeDotRawAmount(working, entry, baseRatio, 3.0, 6) * potencyMult * critMult);
        tickDmg = mitigateDotDamage(working, raw, 'MAGIC', entry.sourceRole, edictIds);
        shieldMult = hasThisDotCovenant ? INFERNO_BLAZE_SHIELD_MULT : BLAZE_SHIELD_MULT;
      } else if (dotId === 'bleed') {
        const flayerMult = flayerBleedActive ? 1.15 : 1.0;
        const raw = Math.round(
          computeDotRawAmount(working, entry, baseRatio, 3.0, 6) * potencyMult * flayerMult * critMult,
        );
        tickDmg = mitigateDotDamage(working, raw, 'PHYSICAL', entry.sourceRole, edictIds);
      } else if (dotId === 'poison') {
        const raw = Math.round(computeDotRawAmount(working, entry, baseRatio, 3.0, 6) * potencyMult * critMult);
        tickDmg = mitigateDotDamage(working, raw, 'MAGIC', entry.sourceRole, edictIds);
      } else if (dotId === 'blight') {
        const flayerMult = flayerBleedActive ? 1.15 : 1.0;
        const raw = Math.round(
          computeDotRawAmount(working, entry, baseRatio, 3.0, 6) * potencyMult * flayerMult * critMult,
        );
        tickDmg = mitigateDotDamage(working, raw, 'TRUE', entry.sourceRole, edictIds);
      } else if (dotId === 'plagueburst') {
        const flayerMult = flayerBleedActive ? 1.15 : 1.0;
        const raw = Math.round(
          computeDotRawAmount(working, entry, 0.04, 3.0, 10) * potencyMult * flayerMult * critMult,
        );
        tickDmg = mitigateDotDamage(working, raw, 'TRUE', entry.sourceRole, edictIds);
      } else if (dotId === 'venomblood') {
        const raw = Math.round(computeDotRawAmount(working, entry, 0.035, 3.0, 9) * potencyMult * critMult);
        if (working.invulnerableTurns <= 0) {
          const physHalf = Math.round(Math.floor(raw * 0.5) * (flayerBleedActive ? 1.15 : 1.0));
          const magHalf = raw - Math.floor(raw * 0.5);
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
      }

      const hit = applySingleHitDamage(working, tickDmg, dmgTypeForStep, shieldMult);
      const wake = wakeSlumberIfDamaged(hit.unit, !hit.isImmune && tickDmg > 0);
      working = hit.isImmune ? hit.unit : recordCinderVesselIntake(wake.unit, tickDmg);
      totalHpLost += hit.hpDamage;
      totalShieldLost += hit.shieldAbsorbed;
      if (wake.woke) wokeSlumberAny = true;

      let stepTriggeredLastRites = hit.triggeredLastRites;
      let stepHpDamage = hit.hpDamage;
      let stepTotalDamage = hit.isImmune ? 0 : tickDmg;
      let stepGuardDealt = 0;
      const stepStatuses: StatusId[] = [];

      if (!hit.isImmune && !stepTriggeredLastRites && working.hp > 0) {
        if (dotId === 'poison' && hasThisDotCovenant) {
          const weakRes = applyStatus(working, 'weak', {
            stacks: 1,
            durationTurns: 2,
            sourceAtk: entry.sourceAtk,
            sourceRole: entry.sourceRole,
            sourceUnit,
            edictIds,
          });
          working = weakRes.unit;
          if (weakRes.appliedStatus) stepStatuses.push(weakRes.appliedStatus);
        }

        if (dotId === 'blight' && hasThisDotCovenant) {
          const guardActor = sourceUnit ?? working;
          const hpBeforeGuard = working.hp;
          const guardRes = applyMilestoneGuardDamage(
            guardActor,
            working,
            PLAGUEBEARER_BLIGHT_GUARD_SHRED,
            edictIds,
          );
          working = guardRes.target;
          stepGuardDealt = guardRes.guardDamageDealt;
          if (guardRes.titansBurstDamage > 0) {
            const burstHpLost = Math.max(0, hpBeforeGuard - working.hp);
            stepHpDamage += burstHpLost;
            totalHpLost += burstHpLost;
            stepTotalDamage += guardRes.titansBurstDamage;
            blightGuardBreakBurst += guardRes.titansBurstDamage;
          }
          if (guardRes.guardBroken) {
            guardBrokenByBlight = true;
            if (workingOpponent && hasCompletedCovenant(workingOpponent, 'hourglass')) {
              workingOpponent = applyImmediateTempoAdvance(workingOpponent, 0.25);
            }
          }
          if (guardRes.triggeredLastRites) {
            stepTriggeredLastRites = true;
          }
        }
      }

      if (stepTriggeredLastRites) {
        lastRitesImmunityActive = true;
      }

      steps.push(
        buildDotStep('DOT', dotId, dmgTypeForStep, working, {
          shieldAbsorbed: hit.shieldAbsorbed,
          hpDamage: stepHpDamage,
          totalDamage: stepTotalDamage,
          guardDamageDealt: stepGuardDealt,
          statusesApplied: stepStatuses,
          isImmune: hit.isImmune,
          isCritTick,
          wokeSlumber: wake.woke,
          triggeredLastRites: stepTriggeredLastRites,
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
    opponent: workingOpponent,
    resolution: {
      targetId: initialUnit.id, fusionsTriggered, steps,
      totalHpLost, totalShieldLost, wokeSlumber: wokeSlumberAny, abortedLethal,
    },
    guardRecoveredOnExpiry,
    guardBrokenByBlight,
    blightGuardBreakBurst,
  };
}
