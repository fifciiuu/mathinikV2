import type { EdictId } from '../types.ts';
import type {
  BattleState,
  CombatEvent,
  Combatant,
  DamageType,
  PendingTurnEnvelope,
  ResolvedHitGate,
} from './combat_types.ts';
import {
  cleanseDebuffsOnUnit,
  hasCompletedCovenant,
} from './sigil_hooks.ts';

export const PLAYER_BACKLASH_MIN = 8;
export const PLAYER_BACKLASH_HP_RATIO = 0.12;
export const HERETICS_BRAND_RECOIL_MULT = 1.5;

export function splitDamageIntoHits(totalDamage: number, weights: readonly number[]): number[] {
  const cleanTotal = Math.max(0, Math.round(totalDamage));
  const n = weights.length;
  if (n === 0) return cleanTotal > 0 ? [cleanTotal] : [];
  if (n === 1) return [cleanTotal];
  if (cleanTotal === 0) return weights.map(() => 0);
  if (cleanTotal < n) return weights.map((_, idx) => (idx >= n - cleanTotal ? 1 : 0));

  const hits: number[] = [];
  let allocated = 0;
  for (let i = 0; i < n - 1; i += 1) {
    const maxAllowed = cleanTotal - allocated - (n - 1 - i);
    const weighted = Math.max(1, Math.floor(cleanTotal * (weights[i] ?? 0)));
    const hitDmg = Math.max(1, Math.min(maxAllowed, weighted));
    hits.push(hitDmg);
    allocated += hitDmg;
  }
  hits.push(cleanTotal - allocated);
  return hits;
}

export interface SingleHitOutcome {
  readonly unit: Combatant;
  readonly shieldAbsorbed: number;
  readonly hpDamage: number;
  readonly silverBlock: boolean;
  readonly shieldBroken: boolean;
  readonly isImmune: boolean;
  readonly triggeredLastRites: boolean;
  readonly isLethalHit: boolean;
}

export function applySingleHitDamage(
  target: Combatant,
  hitDamage: number,
  damageType: DamageType,
  shieldDamageMultiplier = 1.0,
  options?: { readonly ignoreGoldenWard?: boolean | undefined },
): SingleHitOutcome {
  const cleanDmg = Math.max(0, Math.round(hitDamage));
  if (cleanDmg === 0 || target.hp <= 0) {
    return {
      unit: target,
      shieldAbsorbed: 0,
      hpDamage: 0,
      silverBlock: false,
      shieldBroken: false,
      isImmune: false,
      triggeredLastRites: false,
      isLethalHit: false,
    };
  }

  if (target.invulnerableTurns > 0) {
    return {
      unit: target,
      shieldAbsorbed: 0,
      hpDamage: 0,
      silverBlock: false,
      shieldBroken: false,
      isImmune: true,
      triggeredLastRites: false,
      isLethalHit: false,
    };
  }

  if (options?.ignoreGoldenWard !== true && target.goldenWardHits > 0) {
    return {
      unit: { ...target, goldenWardHits: target.goldenWardHits - 1 },
      shieldAbsorbed: 0,
      hpDamage: 0,
      silverBlock: false,
      shieldBroken: false,
      isImmune: true,
      triggeredLastRites: false,
      isLethalHit: false,
    };
  }

  let shieldAbsorbed = 0;
  let hpDamage = cleanDmg;
  let nextShield = target.shield;

  if (damageType !== 'TRUE' && target.shield > 0) {
    if (shieldDamageMultiplier === 1.0) {
      shieldAbsorbed = Math.min(target.shield, cleanDmg);
      hpDamage = cleanDmg - shieldAbsorbed;
      nextShield = target.shield - shieldAbsorbed;
    } else {
      const scaledShieldDmg = Math.round(cleanDmg * shieldDamageMultiplier);
      if (scaledShieldDmg <= target.shield) {
        shieldAbsorbed = scaledShieldDmg;
        hpDamage = 0;
        nextShield = target.shield - shieldAbsorbed;
      } else {
        shieldAbsorbed = target.shield;
        hpDamage = Math.max(0, Math.round(cleanDmg - target.shield / shieldDamageMultiplier));
        nextShield = 0;
      }
    }
  }

  const fullShieldAbsorb = cleanDmg > 0 && hpDamage === 0 && shieldAbsorbed > 0;
  const shieldBroken = target.shield > 0 && nextShield === 0;
  const silverBlock = fullShieldAbsorb && !shieldBroken;
  const rawNextHp = Math.max(0, target.hp - hpDamage);
  const droppedToZero = target.hp > 0 && rawNextHp === 0;

  if (droppedToZero && target.lastRitesCharges > 0) {
    const revivedHp = Math.min(
      target.maxHp,
      Math.max(1, Math.round(target.maxHp * target.lastRitesHealRatio)),
    );
    return {
      unit: {
        ...target,
        hp: revivedHp,
        shield: nextShield,
        lastRitesCharges: target.lastRitesCharges - 1,
        lastRitesSpent: true,
      },
      shieldAbsorbed,
      hpDamage,
      silverBlock,
      shieldBroken,
      isImmune: false,
      triggeredLastRites: true,
      isLethalHit: false,
    };
  }

  let nextUnit: Combatant = { ...target, hp: rawNextHp, shield: nextShield };
  if (fullShieldAbsorb && hasCompletedCovenant(nextUnit, 'lantern')) {
    nextUnit = cleanseDebuffsOnUnit(nextUnit, 1).unit;
  }

  return {
    unit: nextUnit,
    shieldAbsorbed,
    hpDamage,
    silverBlock,
    shieldBroken,
    isImmune: false,
    triggeredLastRites: false,
    isLethalHit: droppedToZero,
  };
}

export interface HitGatesResolution {
  readonly targetAfter: Combatant;
  readonly gates: readonly ResolvedHitGate[];
  readonly totalHpDamage: number;
  readonly totalShieldAbsorbed: number;
  readonly nonLethalPostMitTaken: number;
  readonly triggeredLastRites: boolean;
  readonly isLethal: boolean;
}

export function resolveMultiHitGates(
  target: Combatant,
  totalDamage: number,
  damageType: DamageType,
  hitSpecs: readonly { readonly t: number; readonly dmgWeight: number }[],
  preExistingImmune = false,
): HitGatesResolution {
  const specs = hitSpecs.length > 0 ? hitSpecs : [{ t: 0, dmgWeight: 1.0 }];
  const splitDamages = splitDamageIntoHits(totalDamage, specs.map((h) => h.dmgWeight));

  let working = target;
  const gates: ResolvedHitGate[] = [];
  let totalHpDamage = 0;
  let totalShieldAbsorbed = 0;
  let nonLethalPostMitTaken = 0;
  let anyLastRites = false;
  let lastRitesImmunityActive = preExistingImmune;

  for (let i = 0; i < specs.length; i += 1) {
    if (lastRitesImmunityActive) {
      gates.push({
        hitIndex: i,
        t: specs[i]?.t ?? 0,
        damage: 0,
        shieldAbsorbed: 0,
        hpDamage: 0,
        silverBlock: false,
        shieldBroken: false,
        isImmune: true,
        triggeredLastRites: false,
        targetHpAfter: working.hp,
        targetShieldAfter: working.shield,
        isLethalHit: false,
      });
      continue;
    }

    const dmg = splitDamages[i] ?? 0;
    const wasAlive = working.hp > 0;
    const step = applySingleHitDamage(working, dmg, damageType);
    working = step.unit;

    if (step.isImmune) {
      gates.push({
        hitIndex: i,
        t: specs[i]?.t ?? 0,
        damage: 0,
        shieldAbsorbed: 0,
        hpDamage: 0,
        silverBlock: false,
        shieldBroken: false,
        isImmune: true,
        triggeredLastRites: false,
        targetHpAfter: working.hp,
        targetShieldAfter: working.shield,
        isLethalHit: false,
      });
      continue;
    }

    totalHpDamage += step.hpDamage;
    totalShieldAbsorbed += step.shieldAbsorbed;
    if (step.triggeredLastRites) {
      anyLastRites = true;
      lastRitesImmunityActive = true;
    }
    if (wasAlive && !step.isLethalHit && !step.triggeredLastRites) {
      nonLethalPostMitTaken += dmg;
    }

    gates.push({
      hitIndex: i,
      t: specs[i]?.t ?? 0,
      damage: dmg,
      shieldAbsorbed: step.shieldAbsorbed,
      hpDamage: step.hpDamage,
      silverBlock: step.silverBlock,
      shieldBroken: step.shieldBroken,
      isImmune: false,
      triggeredLastRites: step.triggeredLastRites,
      targetHpAfter: working.hp,
      targetShieldAfter: working.shield,
      isLethalHit: step.isLethalHit,
    });
  }

  return {
    targetAfter: working,
    gates,
    totalHpDamage,
    totalShieldAbsorbed,
    nonLethalPostMitTaken,
    triggeredLastRites: anyLastRites,
    isLethal: working.hp <= 0,
  };
}

export function foldExtraHitIntoLastGate(
  gates: readonly ResolvedHitGate[],
  extraDamage: number,
  hit: SingleHitOutcome,
): ResolvedHitGate[] {
  if (gates.length === 0) return [];
  const copy = [...gates];
  const last = copy[copy.length - 1]!;
  const addedDmg = hit.isImmune ? 0 : Math.max(0, Math.round(extraDamage));
  const totalDmg = last.damage + addedDmg;
  const totalShield = last.shieldAbsorbed + hit.shieldAbsorbed;
  const totalHp = last.hpDamage + hit.hpDamage;
  const nextShieldBroken = last.shieldBroken || hit.shieldBroken;
  copy[copy.length - 1] = {
    ...last,
    damage: totalDmg,
    shieldAbsorbed: totalShield,
    hpDamage: totalHp,
    silverBlock: totalDmg > 0 && totalHp === 0 && totalShield > 0 && !nextShieldBroken,
    shieldBroken: nextShieldBroken,
    isImmune: last.isImmune && hit.isImmune,
    triggeredLastRites: last.triggeredLastRites || hit.triggeredLastRites,
    targetHpAfter: hit.unit.hp,
    targetShieldAfter: hit.unit.shield,
    isLethalHit: hit.unit.hp <= 0,
  };
  return copy;
}

export function computeSurviveToReflectDamage(
  defenderAfterHits: Combatant,
  nonLethalPostMitTaken: number,
  hadAnyLethalOrRevive: boolean,
  isPlayerBacklash: boolean,
): number {
  if (
    isPlayerBacklash ||
    defenderAfterHits.hp <= 0 ||
    hadAnyLethalOrRevive ||
    nonLethalPostMitTaken <= 0
  ) {
    return 0;
  }
  const ratio =
    defenderAfterHits.classId === 'vengeful_justiciar'
      ? Math.max(0.3, defenderAfterHits.reflectRatio)
      : defenderAfterHits.reflectRatio;
  return ratio > 0 ? Math.max(1, Math.round(nonLethalPostMitTaken * ratio)) : 0;
}

export interface PlayerBacklashResult {
  readonly playerAfter: Combatant;
  readonly recoilDamage: number;
  readonly shieldShattered: number;
  readonly shieldAbsorbed: number;
  readonly hpDamage: number;
  readonly triggeredLastRites: boolean;
  readonly isLethal: boolean;
}

export function computeBasePlayerBacklash(maxHp: number): number {
  return Math.max(PLAYER_BACKLASH_MIN, Math.round(Math.max(1, maxHp) * PLAYER_BACKLASH_HP_RATIO));
}

export function resolvePlayerBacklash(
  player: Combatant,
  edictIds: readonly EdictId[] = [],
): PlayerBacklashResult {
  const baseRecoil = computeBasePlayerBacklash(player.maxHp);
  if (edictIds.includes('heretics_brand')) {
    const recoilDamage = Math.round(baseRecoil * HERETICS_BRAND_RECOIL_MULT);
    const shieldShattered = player.shield;
    const hit = applySingleHitDamage({ ...player, shield: 0 }, recoilDamage, 'TRUE', 1.0, {
      ignoreGoldenWard: true,
    });
    return {
      playerAfter: hit.unit,
      recoilDamage,
      shieldShattered,
      shieldAbsorbed: 0,
      hpDamage: hit.hpDamage,
      triggeredLastRites: hit.triggeredLastRites,
      isLethal: hit.unit.hp <= 0,
    };
  }

  const hit = applySingleHitDamage(player, baseRecoil, 'PHYSICAL', 1.0, {
    ignoreGoldenWard: true,
  });
  return {
    playerAfter: hit.unit,
    recoilDamage: baseRecoil,
    shieldShattered: 0,
    shieldAbsorbed: hit.shieldAbsorbed,
    hpDamage: hit.hpDamage,
    triggeredLastRites: hit.triggeredLastRites,
    isLethal: hit.unit.hp <= 0,
  };
}

export function commitHitGateOnState(
  state: BattleState,
  pending: PendingTurnEnvelope,
  hitIndex: number,
  events: CombatEvent[],
): BattleState {
  const gate = pending.resolution.hits[hitIndex];
  if (!gate || hitIndex < pending.committedHitCount) return state;

  const { resolution, resolvedPlayer, resolvedEnemy } = pending;
  const isFinalGate = hitIndex === resolution.hits.length - 1;
  const hitsPlayer = resolution.targetId === state.player.id;
  const targetBefore = hitsPlayer ? state.player : state.enemy;
  const actorBefore = hitsPlayer ? state.enemy : state.player;
  const resolvedTarget = hitsPlayer ? resolvedPlayer : resolvedEnemy;
  const resolvedActor = hitsPlayer ? resolvedEnemy : resolvedPlayer;

  const updatedTarget: Combatant = isFinalGate
    ? {
        ...targetBefore,
        hp: resolvedTarget.hp,
        shield: resolvedTarget.shield,
        guard: resolvedTarget.guard,
        guardStacks: resolvedTarget.guardStacks,
        staggered: resolvedTarget.staggered,
        chargingUltimate: resolvedTarget.chargingUltimate,
        ultimateCounter: resolvedTarget.ultimateCounter,
        bulwarkPrimed: resolvedTarget.bulwarkPrimed,
        lastRitesCharges: resolvedTarget.lastRitesCharges,
        lastRitesSpent: resolvedTarget.lastRitesSpent,
        goldenWardHits: resolvedTarget.goldenWardHits,
        cinderVesselStored: resolvedTarget.cinderVesselStored,
        crucibleUsed: resolvedTarget.crucibleUsed,
        crucibleDmgTurns: resolvedTarget.crucibleDmgTurns,
      }
    : {
        ...targetBefore,
        hp: gate.targetHpAfter,
        shield: gate.targetShieldAfter,
        lastRitesCharges: gate.triggeredLastRites
          ? Math.max(0, targetBefore.lastRitesCharges - 1)
          : targetBefore.lastRitesCharges,
        lastRitesSpent: gate.triggeredLastRites ? true : targetBefore.lastRitesSpent,
        goldenWardHits:
          gate.isImmune && targetBefore.invulnerableTurns <= 0
            ? Math.max(0, targetBefore.goldenWardHits - 1)
            : targetBefore.goldenWardHits,
      };

  const updatedActor: Combatant =
    isFinalGate && resolution.actorId !== resolution.targetId
      ? {
          ...actorBefore,
          hp: resolvedActor.hp,
          shield: resolvedActor.shield,
          lastRitesCharges: resolvedActor.lastRitesCharges,
          lastRitesSpent: resolvedActor.lastRitesSpent,
          goldenWardHits: resolvedActor.goldenWardHits,
          cinderVesselStored: resolvedActor.cinderVesselStored,
          crucibleUsed: resolvedActor.crucibleUsed,
          crucibleDmgTurns: resolvedActor.crucibleDmgTurns,
        }
      : actorBefore;

  events.push({ type: 'HIT_GATE_COMMITTED', targetId: resolution.targetId, gate });
  if (gate.triggeredLastRites) {
    events.push({
      type: 'LAST_RITES_TRIGGERED',
      unitId: resolution.targetId,
      revivedHp: gate.targetHpAfter,
      remainingCharges: updatedTarget.lastRitesCharges,
    });
  }

  let actorLastRitesCommitted = pending.actorLastRitesCommitted ?? false;
  if (
    isFinalGate &&
    resolution.triggeredLastRitesOnActor &&
    resolution.actorId !== resolution.targetId &&
    !actorLastRitesCommitted
  ) {
    actorLastRitesCommitted = true;
    events.push({
      type: 'LAST_RITES_TRIGGERED',
      unitId: resolution.actorId,
      revivedHp: resolvedActor.hp,
      remainingCharges: resolvedActor.lastRitesCharges,
    });
  }

  return {
    ...state,
    player: hitsPlayer ? updatedTarget : updatedActor,
    enemy: hitsPlayer ? updatedActor : updatedTarget,
    pendingResolution: {
      ...pending,
      committedHitCount: hitIndex + 1,
      actorLastRitesCommitted,
    },
  };
}

export function emitRemainingCinematicEvents(
  pending: PendingTurnEnvelope,
  events: CombatEvent[],
): void {
  const { resolution, resolvedPlayer, resolvedEnemy } = pending;
  for (let i = pending.committedHitCount; i < resolution.hits.length; i += 1) {
    const gate = resolution.hits[i]!;
    events.push({ type: 'HIT_GATE_COMMITTED', targetId: resolution.targetId, gate });
    if (gate.triggeredLastRites) {
      const revivedUnit = resolution.targetId === resolvedPlayer.id ? resolvedPlayer : resolvedEnemy;
      events.push({
        type: 'LAST_RITES_TRIGGERED',
        unitId: resolution.targetId,
        revivedHp: gate.targetHpAfter,
        remainingCharges: revivedUnit.lastRitesCharges,
      });
    }
  }
  if (
    resolution.triggeredLastRitesOnActor &&
    resolution.actorId !== resolution.targetId &&
    !pending.actorLastRitesCommitted
  ) {
    const revivedActor = resolution.actorId === resolvedPlayer.id ? resolvedPlayer : resolvedEnemy;
    events.push({
      type: 'LAST_RITES_TRIGGERED',
      unitId: resolution.actorId,
      revivedHp: revivedActor.hp,
      remainingCharges: revivedActor.lastRitesCharges,
    });
  }
  if (resolution.guardBroken) {
    events.push({
      type: 'GUARD_BROKEN',
      targetId: resolution.targetId,
      titansBurstDamage: resolution.bonusTrueDamage,
    });
  }
  if (resolution.triggeredCrownOfStolenHours && pending.queuedBonusTurnActorId !== null) {
    events.push({
      type: 'CROWN_BONUS_TURN_GRANTED',
      unitId: pending.queuedBonusTurnActorId,
      healedAmount: resolution.actorHeal,
    });
  }
}
