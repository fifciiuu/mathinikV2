import { describe, expect, it } from 'vitest';
import {
  createBattleState,
  createCombatant,
  dispatch,
} from '../src/core/combat/combat_engine.ts';
import {
  BLAZE_SHIELD_MULT,
  applyHealingOrSiphon,
  computeEffectiveDefensiveStat,
} from '../src/core/combat/damage.ts';
import { resolveDotTick } from '../src/core/combat/dot_tick.ts';
import {
  STATUS_DEFINITIONS,
  applyStatus,
  computeCritBuffProcChance,
  getAllRegisteredStatusIds,
  getStatusStacks,
  hasStatus,
  rollPreHitCritBuffs,
} from '../src/core/combat/statuses.ts';
import { SeededRng } from '../src/core/rng.ts';
import { ALL_STATUS_IDS, CRIT_BUFF_IDS } from '../src/core/types.ts';

describe('25 Statuses, unified DOT_TICK 6-fusion priority loop, Hard CC cooldown, Grievous, and Crit Buffs', () => {
  it('registers all 25 statuses and executes the 6-fusion priority loop + Blaze 1.75x Shield + lethal abort', () => {
    expect(getAllRegisteredStatusIds()).toHaveLength(25);
    for (const id of ALL_STATUS_IDS) {
      expect(STATUS_DEFINITIONS[id]).toBeDefined();
    }

    let boss = createCombatant({
      id: 'boss',
      name: 'Warden',
      role: 'PURSUER',
      rank: 'TITAN',
      maxHp: 500,
      atk: 25,
      def: 10,
      res: 10,
      spd: 100,
      shield: 100,
      maxGuardStacks: 3,
    });
    boss = applyStatus(boss, 'blaze', { stacks: 2, sourceAtk: 40, sourceRole: 'HERO' }).unit;
    boss = applyStatus(boss, 'blight', { stacks: 1, sourceAtk: 40, sourceRole: 'HERO' }).unit;
    boss = applyStatus(boss, 'poison', { stacks: 1, sourceAtk: 40, sourceRole: 'HERO' }).unit;

    const tick = resolveDotTick(boss);
    expect(tick.resolution.fusionsTriggered).toEqual(['hellfire', 'brimstone']);
    expect(tick.resolution.steps[0]?.id).toBe('hellfire');
    expect(tick.resolution.steps[0]?.shieldShredded).toBe(50);
    expect(getStatusStacks(tick.unit, 'blaze')).toBe(0);
    expect(getStatusStacks(tick.unit, 'blight')).toBe(0);
    expect(getStatusStacks(tick.unit, 'poison')).toBe(0);

    let shielded = createCombatant({
      id: 'shielded',
      name: 'Knight',
      role: 'PURSUER',
      maxHp: 500,
      atk: 20,
      def: 0,
      res: 0,
      spd: 100,
      shield: 100,
    });
    shielded = applyStatus(shielded, 'blaze', { stacks: 1, sourceAtk: 30, sourceRole: 'HERO' }).unit;
    const blazeOut = resolveDotTick(shielded);
    const baseBlaze = Math.round(500 * 0.02);
    expect(blazeOut.resolution.steps[0]?.shieldAbsorbed).toBe(
      Math.round(baseBlaze * BLAZE_SHIELD_MULT),
    );
    expect(blazeOut.resolution.steps[0]?.silverBlock).toBe(true);
    expect(blazeOut.resolution.steps[0]?.shieldBroken).toBe(false);
    expect(blazeOut.unit.hp).toBe(500);

    let exactBreak = createCombatant({
      id: 'exact_break',
      name: 'Exact Break',
      role: 'PURSUER',
      maxHp: 500,
      atk: 20,
      def: 0,
      res: 0,
      spd: 100,
      shield: 10,
    });
    exactBreak = applyStatus(exactBreak, 'bleed', { stacks: 1, sourceAtk: 30, sourceRole: 'HERO' }).unit;
    const exactBreakOut = resolveDotTick(exactBreak);
    expect(exactBreakOut.resolution.steps[0]?.hpDamage).toBe(0);
    expect(exactBreakOut.resolution.steps[0]?.targetShieldAfter).toBe(0);
    expect(exactBreakOut.resolution.steps[0]?.shieldBroken).toBe(true);
    expect(exactBreakOut.resolution.steps[0]?.silverBlock).toBe(false);

    let dyingPureDots = createCombatant({
      id: 'dying2',
      name: 'Dying2',
      role: 'PURSUER',
      maxHp: 500,
      hp: 5,
      atk: 20,
      def: 0,
      res: 0,
      spd: 100,
    });
    dyingPureDots = applyStatus(dyingPureDots, 'blaze', { stacks: 2, sourceAtk: 30, sourceRole: 'HERO' }).unit;
    const lethalTick = resolveDotTick(dyingPureDots);
    expect(lethalTick.resolution.abortedLethal).toBe(true);
    expect(lethalTick.unit.hp).toBe(0);
  });

  it('executes multi-fusion chains Blaze(2)+Blight(1)+Bleed(1) -> Hellfire then Cauterize', () => {
    let fusedBoss = createCombatant({
      id: 'fboss',
      name: 'Fused Boss',
      role: 'PURSUER',
      rank: 'TITAN',
      maxHp: 500,
      atk: 25,
      def: 20,
      res: 20,
      spd: 100,
      shield: 100,
      maxGuardStacks: 3,
    });
    fusedBoss = applyStatus(fusedBoss, 'blaze', { stacks: 2, sourceAtk: 40, sourceRole: 'HERO' }).unit;
    fusedBoss = applyStatus(fusedBoss, 'blight', { stacks: 1, sourceAtk: 40, sourceRole: 'HERO' }).unit;
    fusedBoss = applyStatus(fusedBoss, 'bleed', { stacks: 1, sourceAtk: 40, sourceRole: 'HERO' }).unit;
    const multiOut = resolveDotTick(fusedBoss);
    expect(multiOut.resolution.fusionsTriggered).toEqual(['hellfire', 'cauterize']);
    expect(multiOut.resolution.steps[0]?.shieldShredded).toBe(50);
    expect(multiOut.unit.shield).toBe(50);
    expect(getStatusStacks(multiOut.unit, 'sunder')).toBe(2);
    expect(getStatusStacks(multiOut.unit, 'blaze')).toBe(0);
    expect(getStatusStacks(multiOut.unit, 'blight')).toBe(0);
    expect(getStatusStacks(multiOut.unit, 'bleed')).toBe(0);
  });

  it('enforces Torpor synthesis, 3-turn unified player Hard CC cooldown, Grievous asymmetry, and pre-hit Crit Buff rolls', () => {
    let enemy = createCombatant({
      id: 'e1',
      name: 'Mage',
      role: 'PURSUER',
      maxHp: 300,
      atk: 20,
      def: 10,
      res: 10,
      spd: 100,
      shield: 45,
    });
    enemy = applyStatus(enemy, 'haste').unit;
    enemy = applyStatus(enemy, 'stun').unit;
    const tempoBefore = enemy.tempo;
    const torporRes = applyStatus(enemy, 'slumber');
    expect(torporRes.appliedStatus).toBe('torpor');
    expect(torporRes.unit.shield).toBe(0);
    expect(hasStatus(torporRes.unit, 'haste')).toBe(false);
    expect(torporRes.unit.tempo).toBe(tempoBefore + 30);

    const hero = createCombatant({
      id: 'h1',
      name: 'Hero',
      role: 'HERO',
      maxHp: 120,
      atk: 22,
      def: 10,
      res: 10,
      spd: 100,
    });
    const firstCc = applyStatus(hero, 'stun', { sourceRole: 'PURSUER' });
    expect(firstCc.appliedStatus).toBe('stun');
    expect(firstCc.unit.hardCcCooldownTurns).toBe(3);
    const blockedCc = applyStatus(firstCc.unit, 'slumber', { sourceRole: 'PURSUER' });
    expect(blockedCc.blockedByCooldown).toBe(true);
    expect(blockedCc.appliedStatus).toBeNull();

    const grievousHero = applyStatus({ ...hero, hp: 50 }, 'grievous').unit;
    expect(applyHealingOrSiphon(grievousHero, 20).healed).toBe(10);

    const grievousEnemy = applyStatus({ ...enemy, hp: 150 }, 'grievous').unit;
    expect(applyHealingOrSiphon(grievousEnemy, 40, { isSiphon: false }).healed).toBe(0);
    const invertedSiphon = applyHealingOrSiphon(grievousEnemy, 40, { isSiphon: true });
    expect(invertedSiphon.healed).toBe(0);
    expect(invertedSiphon.grievousSelfDamage).toBe(20);
    expect(invertedSiphon.unit.hp).toBe(130);

    expect(computeCritBuffProcChance(1)).toBeCloseTo(0.5, 6);
    expect(computeCritBuffProcChance(6)).toBeCloseTo(0.25, 6);

    const heroAllSix = createCombatant({
      id: 'h6',
      name: 'Ascendant',
      role: 'HERO',
      maxHp: 120,
      atk: 22,
      def: 10,
      res: 10,
      spd: 100,
      ownedCritBuffs: [...CRIT_BUFF_IDS],
    });
    const rng = new SeededRng(42);
    for (let i = 0; i < 40; i += 1) {
      const roll = rollPreHitCritBuffs(heroAllSix, rng);
      if (roll.result.succeeded) {
        expect(roll.result.appliedBuffs).toHaveLength(6);
        expect(roll.shieldGained).toBe(10);
      } else {
        expect(roll.result.appliedBuffs).toHaveLength(0);
      }
    }
  });

  it('verifies Gangrene Guard-freeze & unfreeze and Slumber wake on damaging DoT tick', () => {
    let titan = createCombatant({
      id: 't_gang',
      name: 'Titan',
      role: 'PURSUER',
      rank: 'TITAN',
      maxHp: 600,
      atk: 20,
      def: 30,
      res: 30,
      spd: 100,
      maxGuardStacks: 3,
      guard: 0,
      staggered: true,
    });
    titan = applyStatus(titan, 'bleed', { stacks: 1, sourceAtk: 20, sourceRole: 'HERO' }).unit;
    titan = applyStatus(titan, 'blight', { stacks: 1, sourceAtk: 20, sourceRole: 'HERO' }).unit;
    const hero = createCombatant({
      id: 'h_seal',
      name: 'Oracle Hero',
      role: 'HERO',
      maxHp: 120,
      atk: 22,
      def: 12,
      res: 12,
      spd: 100,
    });

    let st = createBattleState({
      phase: 'DOT_TICK',
      player: hero,
      enemy: titan,
      applyWaveStartHooks: false,
    });
    st = { ...st, activeActorId: 't_gang' };
    const skippedGangrene = dispatch(st, { type: 'RESOLVE_DOT_TICK' });
    st = skippedGangrene.nextState;
    expect(hasStatus(st.enemy, 'gangrene')).toBe(true);
    expect(st.enemy.guard).toBe(0);
    expect(st.enemy.pendingGuardRefill).toBe(true);
    expect(computeEffectiveDefensiveStat(st.enemy, 'PHYSICAL')).toBe(20);

    let tickUnit = st.enemy;
    tickUnit = resolveDotTick(tickUnit).unit;
    const unfreezeOut = resolveDotTick(tickUnit);
    expect(unfreezeOut.guardRecoveredOnExpiry).toBe(true);
    expect(unfreezeOut.unit.guard).toBe(300);
    expect(computeEffectiveDefensiveStat(unfreezeOut.unit, 'PHYSICAL')).toBe(30);

    let sleeper = applyStatus(hero, 'slumber', { sourceRole: 'PURSUER' }).unit;
    sleeper = applyStatus(sleeper, 'bleed', { stacks: 1, flatDamagePerStack: 5, sourceRole: 'PURSUER' }).unit;
    const woke = resolveDotTick(sleeper);
    expect(woke.resolution.wokeSlumber).toBe(true);
    expect(hasStatus(woke.unit, 'slumber')).toBe(false);
  });
});
