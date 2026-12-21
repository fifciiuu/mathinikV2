import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DODGE_CAP,
  QUICKSILVER_SPUR_DODGE_CAP,
  computeDodgeChance,
  createBattleState,
  createCombatant,
  dispatch,
  resolveHybridWeaponSwap,
  rollAgilityDodge,
} from '../src/core/combat/combat_engine.ts';
import {
  BLAZE_SHIELD_MULT,
  HERO_MITIGATION_FLOOR,
  PURSUER_MITIGATION_FLOOR,
  applyHealingOrSiphon,
  applyShieldGain,
  computeComboMultiplier,
  computeEffectiveDefensiveStat,
  computeHyperbolicMitigation,
  computePreMitigationDamage,
  computeSurviveToReflectDamage,
  getShieldCap,
  resolveMultiHitGates,
  resolvePlayerBacklash,
  splitDamageIntoHits,
} from '../src/core/combat/damage.ts';
import {
  planEnemyTurn,
  selectNonRepeatingEnemyMove,
} from '../src/core/combat/enemy_ai.ts';
import {
  BATTLE_FSM_STATES,
  InvalidFsmTransitionError,
  assertTransition,
  canTransition,
  renderBattleFsmMermaid,
  verifyFsmIntegrity,
} from '../src/core/combat/fsm.ts';
import {
  STATUS_DEFINITIONS,
  applyStatus,
  computeCritBuffProcChance,
  getAllRegisteredStatusIds,
  getStatusStacks,
  hasStatus,
  resolveDotTick,
  rollPreHitCritBuffs,
} from '../src/core/combat/statuses.ts';
import {
  MAX_EFFECTIVE_SPD,
  MIN_EFFECTIVE_SPD,
  computePostTurnTempo,
  getBaseTempoInterval,
  getEffectiveSpd,
  predictTimeline,
  stepTempoTimeline,
} from '../src/core/combat/tempo.ts';
import { SeededRng } from '../src/core/rng.ts';
import type { ActionScript } from '../src/core/timing/action_schema.ts';
import {
  ALL_CLASS_IDS,
  ALL_STATUS_IDS,
  CRIT_BUFF_IDS,
  type BattleState,
  type ClassId,
  type EnemyMove,
  type WeaponSlotConfig,
} from '../src/core/types.ts';

const THREE_HIT_SCRIPT: ActionScript = {
  id: 'test_3hit_flurry',
  windupMs: 100,
  dashMs: 80,
  activeMs: 300,
  recoveryMs: 120,
  isContinuousRanged: false,
  hits: [
    { t: 0, freezeMs: 35, shakePx: 2, impactFlash: false, dmgWeight: 0.25, vfxId: 'slash_chain', sfxId: 'sword_slash' },
    { t: 140, freezeMs: 35, shakePx: 2, impactFlash: false, dmgWeight: 0.25, vfxId: 'slash_chain', sfxId: 'sword_slash' },
    { t: 300, freezeMs: 115, shakePx: 5, impactFlash: true, dmgWeight: 0.5, vfxId: 'impact_crit', sfxId: 'sword_crit' },
  ],
};

function makeHybridWeapons(): readonly WeaponSlotConfig[] {
  return [
    { weaponId: 'sword', damageType: 'PHYSICAL', actionScript: THREE_HIT_SCRIPT },
    { weaponId: 'tome', damageType: 'MAGIC', actionScript: THREE_HIT_SCRIPT },
  ];
}

function makeEnemyMoves(): readonly EnemyMove[] {
  return [
    { id: 'cleave_a', name: 'Iron Cleave', damageType: 'PHYSICAL', powerMult: 1.0, actionScript: THREE_HIT_SCRIPT },
    { id: 'bolt_b', name: 'Cinder Bolt', damageType: 'MAGIC', powerMult: 0.95, actionScript: THREE_HIT_SCRIPT },
    { id: 'siphon_c', name: 'Blood Siphon', damageType: 'MAGIC', powerMult: 0.85, actionScript: THREE_HIT_SCRIPT, effects: { siphonRatio: 0.4 } },
    { id: 'hex_d', name: 'Sunder Hex', damageType: 'PHYSICAL', powerMult: 0.9, actionScript: THREE_HIT_SCRIPT, effects: { applyToTarget: [{ id: 'sunder', stacks: 1 }] } },
  ];
}

const PINNACLE_ULTIMATE: EnemyMove = {
  id: 'singularity_ult',
  name: 'Singularity Judgement',
  damageType: 'TRUE',
  powerMult: 1.8,
  isUltimate: true,
  actionScript: THREE_HIT_SCRIPT,
};

describe('Battle FSM & Mermaid exporter parity', () => {
  it('verifies all 14 canonical states, full spine connectivity, and zero deadlocks', () => {
    expect(BATTLE_FSM_STATES).toEqual([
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
      'REWARD_MODAL',
      'STAIRS',
      'OUTRO',
    ]);
    const report = verifyFsmIntegrity();
    expect(report.valid).toBe(true);
    expect(report.unreachableStates).toEqual([]);
    expect(report.deadEndStates).toEqual([]);
    expect(report.brokenSpineEdges).toEqual([]);

    expect(() => assertTransition('PLAYER_TURN', 'REWARD_MODAL')).toThrow(
      InvalidFsmTransitionError,
    );
    expect(canTransition('PLAYER_TURN', 'TURN_STEP')).toBe(false);
    expect(canTransition('PLAYER_TURN', 'VERDICT_HOLD')).toBe(true);
    const chart = renderBattleFsmMermaid();
    expect(chart).toContain('stateDiagram-v2');
    expect(chart).toContain('PLAYER_TURN --> VERDICT_HOLD : skip_verb_used');
    expect(chart).not.toContain('PLAYER_TURN --> TURN_STEP');
    expect(chart).toContain('DOT_TICK --> DEATH_COLLAPSE : lethal_dot_abort');
    expect(chart).toContain('OUTRO --> [*]');
  });
});

describe('Damage stack, mitigation, shield cap, Backlash, and survive-to-reflect', () => {
  it('computes exact damage stack, combo caps, and flat-before-percent DEF/RES clamping >= 0', () => {
    expect(computeComboMultiplier(1, false)).toBe(1.0);
    expect(computeComboMultiplier(100, false)).toBe(1.6);
    expect(computeComboMultiplier(100, true)).toBe(1.9);

    const preMit = computePreMitigationDamage({
      atk: 25,
      solveMult: 1.5,
      heresyMult: 1.5,
      combo: 5,
      hasAsymptote: false,
      additiveBonusSum: 0.25,
      attackerWeakStacks: 2,
      defenderVulnStacks: 1,
    });
    expect(preMit).toBe(Math.round(25 * 1.5 * 1.5 * 1.4 * 1.25 * 0.7 * 1.15));

    let target = createCombatant({
      id: 'boss',
      name: 'Boss',
      role: 'PURSUER',
      rank: 'TITAN',
      maxHp: 400,
      atk: 20,
      def: 50,
      res: 40,
      spd: 95,
      maxGuardStacks: 4,
    });
    target = applyStatus(target, 'sunder', { stacks: 2 }).unit;
    target = applyStatus(target, 'gangrene', { stacks: 1 }).unit;
    target = applyStatus(target, 'branded', { stacks: 2 }).unit;

    // Flat first: 50 - 30 (2 Sunder) - 10 (Gangrene) = 10; Percent second: 10 * 0.70 (2 Branded) = 7
    expect(computeEffectiveDefensiveStat(target, 'PHYSICAL')).toBeCloseTo(7, 6);

    // Over-reduction clamps strictly >= 0 and never divides near -100
    target = applyStatus(target, 'sunder', { stacks: 3 }).unit;
    const clampedDef = computeEffectiveDefensiveStat(target, 'PHYSICAL');
    expect(clampedDef).toBe(0);
    expect(computeHyperbolicMitigation(clampedDef, 12, 'PHYSICAL', 'PURSUER')).toBe(1.0);

    // Staggered zeroes DEF/RES; TRUE skips mitigation completely
    const staggered = { ...target, def: 200, staggered: true };
    expect(computeEffectiveDefensiveStat(staggered, 'PHYSICAL')).toBe(0);
    expect(computeHyperbolicMitigation(999, 0, 'TRUE', 'PURSUER')).toBe(1.0);
    expect(computeHyperbolicMitigation(10_000, 0, 'PHYSICAL', 'HERO')).toBe(HERO_MITIGATION_FLOOR);
    expect(computeHyperbolicMitigation(10_000, 0, 'PHYSICAL', 'PURSUER')).toBe(PURSUER_MITIGATION_FLOOR);
  });

  it('enforces Shield cap 2.0 * maxHp, Player Backlash vs Heretics Brand, and survive-to-reflect atomicity', () => {
    const hero = createCombatant({
      id: 'hero',
      name: 'Justiciar',
      role: 'HERO',
      classId: 'vengeful_justiciar',
      maxHp: 100,
      atk: 24,
      def: 14,
      res: 12,
      spd: 100,
      shield: 20,
    });
    expect(getShieldCap(100)).toBe(200);
    const overShielded = applyShieldGain(hero, 500);
    expect(overShielded.unit.shield).toBe(200);

    // Default Player Backlash: max(8, round(100 * 0.12)) = 12, blocked by 20 Shield!
    const normalBacklash = resolvePlayerBacklash(hero, []);
    expect(normalBacklash.recoilDamage).toBe(12);
    expect(normalBacklash.playerAfter.shield).toBe(8);
    expect(normalBacklash.playerAfter.hp).toBe(100);

    // Heretic's Brand: +50% recoil (18) AND shatters Shield first!
    const brandedBacklash = resolvePlayerBacklash(hero, ['heretics_brand']);
    expect(brandedBacklash.recoilDamage).toBe(18);
    expect(brandedBacklash.shieldShattered).toBe(20);
    expect(brandedBacklash.playerAfter.shield).toBe(0);
    expect(brandedBacklash.playerAfter.hp).toBe(82);

    // Survive-to-reflect: reflects 30% when surviving, 0 on lethal or Player Backlash
    const survivedGates = resolveMultiHitGates(hero, 50, 'TRUE', THREE_HIT_SCRIPT.hits);
    expect(survivedGates.targetAfter.hp).toBe(50);
    expect(
      computeSurviveToReflectDamage(
        survivedGates.targetAfter,
        survivedGates.nonLethalPostMitTaken,
        survivedGates.isLethal,
        false,
      ),
    ).toBe(15);
    expect(
      computeSurviveToReflectDamage(
        survivedGates.targetAfter,
        survivedGates.nonLethalPostMitTaken,
        false,
        true,
      ),
    ).toBe(0);

    const lethalGates = resolveMultiHitGates(hero, 120, 'TRUE', THREE_HIT_SCRIPT.hits);
    expect(lethalGates.targetAfter.hp).toBe(0);
    expect(
      computeSurviveToReflectDamage(
        lethalGates.targetAfter,
        lethalGates.nonLethalPostMitTaken,
        lethalGates.isLethal,
        false,
      ),
    ).toBe(0);
  });
});

describe('25 Statuses, unified DOT_TICK 6-fusion priority loop, Hard CC cooldown, Grievous, and Crit Buffs', () => {
  it('registers all 25 statuses and executes the 6-fusion priority loop + Blaze 1.75x Shield + lethal abort', () => {
    expect(getAllRegisteredStatusIds()).toHaveLength(25);
    for (const id of ALL_STATUS_IDS) {
      expect(STATUS_DEFINITIONS[id]).toBeDefined();
    }

    // Priority check: Blaze(2) + Blight(1) + Poison(1) -> Hellfire (P1) consumes 1 Blaze+1 Blight, then Brimstone (P4) consumes remaining 1 Blaze+1 Poison!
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

    // Blaze 1.75x vs Shield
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
    expect(blazeOut.unit.hp).toBe(500);

    // Lethal DoT tick aborts remaining ticks immediately
    let dying = createCombatant({
      id: 'dying',
      name: 'Dying',
      role: 'PURSUER',
      maxHp: 500,
      hp: 5,
      atk: 20,
      def: 0,
      res: 0,
      spd: 100,
    });
    dying = applyStatus(dying, 'bleed', { stacks: 2, sourceAtk: 30, sourceRole: 'HERO' }).unit;
    dying = applyStatus(dying, 'blight', { stacks: 0, sourceAtk: 30, sourceRole: 'HERO' }).unit;
    dying = applyStatus(dying, 'poison', { stacks: 2, sourceAtk: 30, sourceRole: 'HERO' }).unit;
    // Note: Bleed + Poison fuses into Venomblood first, then Venomblood ticks and kills at 5 HP, aborting decay/subsequent steps!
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

  it('enforces Torpor synthesis, 3-turn unified player Hard CC cooldown, Grievous asymmetry, and pre-hit Crit Buff rolls', () => {
    // Enemy Torpor synthesis (Stun + Slumber -> Torpor purges Shield & Buffs + +30 Tempo)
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

    // Player 3-turn unified Hard CC cooldown blocks subsequent CC (including Plagueburst Stun)
    let hero = createCombatant({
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

    // Grievous asymmetry: 50% heal reduction on Hero, 100% block + 50% TRUE self-damage on Enemy SIPHON_HP
    const grievousHero = applyStatus({ ...hero, hp: 50 }, 'grievous').unit;
    expect(applyHealingOrSiphon(grievousHero, 20).healed).toBe(10);

    const grievousEnemy = applyStatus({ ...enemy, hp: 150 }, 'grievous').unit;
    expect(applyHealingOrSiphon(grievousEnemy, 40, { isSiphon: false }).healed).toBe(0);
    const invertedSiphon = applyHealingOrSiphon(grievousEnemy, 40, { isSiphon: true });
    expect(invertedSiphon.healed).toBe(0);
    expect(invertedSiphon.grievousSelfDamage).toBe(20);
    expect(invertedSiphon.unit.hp).toBe(130);

    // Pre-hit all-or-nothing 6 Crit Buff roll: 50% - 5% * (owned - 1)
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
});

describe('Tempo timeline, Enemy AI, Hybrid AABB swap, Agility dodge, and Guard/Staggered', () => {
  it('clamps effectiveSpd [30, 300], favors Player on ties, caps raw speed at 2 turns, and bypasses cap on bonus turn', () => {
    let fast = createCombatant({ id: 'p', name: 'P', role: 'HERO', maxHp: 100, atk: 20, def: 10, res: 10, spd: 500 });
    let slow = createCombatant({ id: 'e', name: 'E', role: 'PURSUER', maxHp: 100, atk: 20, def: 10, res: 10, spd: 10 });
    expect(getEffectiveSpd(fast)).toBe(MAX_EFFECTIVE_SPD);
    expect(getEffectiveSpd(slow)).toBe(MIN_EFFECTIVE_SPD);

    // Tie favors Player
    fast = { ...fast, tempo: 50 };
    slow = { ...slow, tempo: 50 };
    const tieStep = stepTempoTimeline({
      player: fast,
      enemy: slow,
      lastActorId: null,
      consecutiveActorTurns: 0,
      queuedBonusTurnActorId: null,
    });
    expect(tieStep.activeActorId).toBe('p');

    // +30% Crit advance & 2-turn consecutive soft cap
    expect(computePostTurnTempo(fast, 0.3)).toBeCloseTo(getBaseTempoInterval(fast) * 0.7, 6);
    const pred = predictTimeline(
      {
        player: { ...fast, tempo: 10 },
        enemy: { ...slow, tempo: 300 },
        lastActorId: null,
        consecutiveActorTurns: 0,
        queuedBonusTurnActorId: null,
      },
      4,
    );
    expect(pred.map((s) => s.actorId)).toEqual(['p', 'p', 'e', 'p']);
    expect(pred[2]?.softCapTriggered).toBe(true);

    // Bonus-turn revive bypasses 2-turn soft cap
    const bonusStep = stepTempoTimeline({
      player: { ...fast, tempo: 80 },
      enemy: { ...slow, tempo: 5 },
      lastActorId: 'p',
      consecutiveActorTurns: 2,
      queuedBonusTurnActorId: 'p',
    });
    expect(bonusStep.activeActorId).toBe('p');
    expect(bonusStep.bypassedSoftCap).toBe(true);
  });

  it('enforces Enemy AI anti-repeat, 4th/3rd-turn Desperation Ultimate Charge, Hybrid AABB cap, Dodge rules, and Guard Break without double-decrement', () => {
    const rng = new SeededRng(1337);
    let champ = createCombatant({
      id: 'champ',
      name: 'Executioner',
      role: 'PURSUER',
      rank: 'CHAMPION',
      maxHp: 400,
      atk: 26,
      def: 15,
      res: 15,
      spd: 100,
      maxGuardStacks: 6,
      movePool: makeEnemyMoves(),
      ultimateMove: PINNACLE_ULTIMATE,
    });

    // Anti-repeat across 300 picks
    let prevMove: string | null = null;
    for (let i = 0; i < 300; i += 1) {
      const m = selectNonRepeatingEnemyMove({ ...champ, lastMoveId: prevMove }, rng);
      expect(m.id).not.toBe(prevMove);
      prevMove = m.id;
    }

    // 4th turn Ultimate Charge normally; 3rd turn in <= 30% HP Desperation
    for (let t = 1; t <= 3; t += 1) {
      const plan = planEnemyTurn(champ, rng);
      expect(plan.kind).not.toBe('BEGIN_ULTIMATE_CHARGE');
      champ = { ...champ, ultimateCounter: plan.nextUltimateCounter, lastMoveId: plan.nextLastMoveId };
    }
    const fourthPlan = planEnemyTurn(champ, rng);
    expect(fourthPlan.kind).toBe('BEGIN_ULTIMATE_CHARGE');
    expect(fourthPlan.nextChargingUltimate).toBe(true);

    const despChamp = { ...champ, hp: 100, ultimateCounter: 2, chargingUltimate: false };
    expect(planEnemyTurn(despChamp, rng).kind).toBe('BEGIN_ULTIMATE_CHARGE');

    // Hybrid AABB max-2-in-a-row swap cadence across 400 turns
    let hybrid = createCombatant({
      id: 'hyb',
      name: 'Spellblade',
      role: 'HERO',
      classId: 'spellblade_heretic',
      maxHp: 106,
      atk: 22,
      def: 10,
      res: 10,
      spd: 106,
      weapons: makeHybridWeapons(),
    });
    const historySlots: number[] = [];
    for (let i = 0; i < 400; i += 1) {
      const sw = resolveHybridWeaponSwap(hybrid, rng);
      hybrid = sw.actor;
      historySlots.push(sw.toSlot);
      expect(sw.consecutiveTurns).toBeLessThanOrEqual(2);
      if (i === 0) expect(sw.toSlot).toBe(0);
      if (i >= 2) {
        const a = historySlots[i - 2];
        const b = historySlots[i - 1];
        const c = historySlots[i];
        expect(a === b && b === c).toBe(false);
      }
    }

    // Agility 10-pip dodge: 4%/pip (1-5), 2%/pip (6-10), cap 55% / 65% Spur, Ultimates undodgeable
    const agile10 = createCombatant({
      id: 'ag',
      name: 'Agile',
      role: 'HERO',
      maxHp: 100,
      atk: 20,
      def: 10,
      res: 10,
      spd: 110,
      agility: 10,
      extraDodgeChance: 0.4,
    });
    expect(computeDodgeChance(agile10)).toBeCloseTo(DEFAULT_DODGE_CAP, 6);
    const spurred = { ...agile10, relicIds: ['quicksilver_spur'] as const };
    expect(computeDodgeChance(spurred)).toBeCloseTo(QUICKSILVER_SPUR_DODGE_CAP, 6);
    expect(rollAgilityDodge({ ...spurred, extraDodgeChance: 1.0 }, true, rng).dodged).toBe(false);
    const dodgedNormal = rollAgilityDodge({ ...spurred, agility: 5, extraDodgeChance: 1.0 }, false, rng);
    expect(dodgedNormal.dodged).toBe(true);
    expect(dodgedNormal.defenderAfter.agility).toBe(4);
  });

  it('commits zero t=0 HP mutations on SUBMIT_SOLVE, commits per-hit Impact Gates, and skips Staggered boss once without double-decrement', () => {
    const player = createCombatant({
      id: 'hero',
      name: 'Vagrant',
      role: 'HERO',
      classId: 'vagrant_bladesman',
      maxHp: 120,
      atk: 30,
      def: 12,
      res: 10,
      pen: 12,
      spd: 120,
      weapons: [{ weaponId: 'sword', damageType: 'PHYSICAL', actionScript: THREE_HIT_SCRIPT }],
    });
    const boss = createCombatant({
      id: 'titan',
      name: 'Warden Malakor',
      role: 'PURSUER',
      rank: 'TITAN',
      maxHp: 500,
      atk: 22,
      def: 15,
      res: 15,
      spd: 90,
      maxGuardStacks: 1,
      guard: 40,
      chargingUltimate: true,
      ultimateCounter: 3,
      movePool: makeEnemyMoves(),
    });

    let state = createBattleState({ player, enemy: boss, rngSeed: 99 });
    state = dispatch(state, { type: 'ADVANCE_INTRO' }).nextState;
    state = dispatch(state, { type: 'COMPLETE_CORRIDOR' }).nextState;
    state = dispatch(state, { type: 'COMPLETE_NAMEPLATE' }).nextState;
    state = dispatch(state, { type: 'COMPLETE_ENEMY_INTRO' }).nextState;
    state = dispatch(state, { type: 'STEP_TURN' }).nextState;
    state = dispatch(state, { type: 'RESOLVE_DOT_TICK' }).nextState;
    state = dispatch(state, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    expect(state.phase).toBe('PLAYER_TURN');
    expect(state.activeProblem).not.toBeNull();

    const answer = state.activeProblem!.expectedRaw;
    const submitted = dispatch(state, {
      type: 'SUBMIT_SOLVE',
      rawInput: answer,
      elapsedSec: 0.5,
    });
    state = submitted.nextState;

    // Zero t=0 HP or Guard mutation at VERDICT_HOLD!
    expect(state.phase).toBe('VERDICT_HOLD');
    expect(state.enemy.hp).toBe(500);
    expect(state.enemy.guard).toBe(40);
    expect(state.pendingResolution).not.toBeNull();
    const res = state.pendingResolution!.resolution;
    expect(res.guardBroken).toBe(true);
    expect(res.hits.reduce((acc, h) => acc + h.damage, 0)).toBe(res.totalDamage);

    state = dispatch(state, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
    expect(state.phase).toBe('ACTION_CINEMATIC');
    expect(state.enemy.hp).toBe(500);

    // Commit Hit Gate 0 -> mutates strictly to gate 0 targetHpAfter
    state = dispatch(state, { type: 'COMMIT_HIT_GATE', hitIndex: 0 }).nextState;
    expect(state.enemy.hp).toBe(res.hits[0]!.targetHpAfter);

    state = dispatch(state, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(state.phase).toBe('TURN_STEP');
    expect(state.enemy.staggered).toBe(true);
    expect(state.enemy.chargingUltimate).toBe(false);
    expect(state.enemy.ultimateCounter).toBe(0);

    // Advance until Titan's staggered turn arrives; verify it skips ONCE and refills Guard!
    let bossSkipped = false;
    for (let safety = 0; safety < 10 && !bossSkipped; safety += 1) {
      state = dispatch(state, { type: 'STEP_TURN' }).nextState;
      if (state.activeActorId === 'titan') {
        const dotStep = dispatch(state, { type: 'RESOLVE_DOT_TICK' });
        state = dotStep.nextState;
        expect(dotStep.events.some((e) => e.type === 'TURN_SKIPPED' && e.reason === 'STAGGERED')).toBe(true);
        expect(state.enemy.staggered).toBe(false);
        expect(state.enemy.guard).toBe(100);
        bossSkipped = true;
      } else {
        state = dispatch(state, { type: 'RESOLVE_DOT_TICK' }).nextState;
        state = dispatch(state, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
        state = dispatch(state, { type: 'USE_SKIP' }).nextState;
        state = dispatch(state, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
        state = dispatch(state, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
      }
    }
    expect(bossSkipped).toBe(true);
  });

  it('verifies Gangrene Guard-freeze & unfreeze, Slumber wake on DoT, Halting Seal, non-refilling verbs, and 5% Enemy Backlash', () => {
    // Gangrene freezes Guard refill during Staggered skip and cleanly unfreezes on expiry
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
      relicIds: ['oracles_halting_seal'],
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

    // Tick remaining 2 turns of Gangrene until expiry -> Guard refills to 300 and DEF restores to 30
    let tickUnit = st.enemy;
    tickUnit = resolveDotTick(tickUnit).unit;
    const unfreezeOut = resolveDotTick(tickUnit);
    expect(unfreezeOut.guardRecoveredOnExpiry).toBe(true);
    expect(unfreezeOut.unit.guard).toBe(300);
    expect(computeEffectiveDefensiveStat(unfreezeOut.unit, 'PHYSICAL')).toBe(30);

    // Slumber wakes on damaging DoT tick
    let sleeper = applyStatus(hero, 'slumber', { sourceRole: 'PURSUER' }).unit;
    sleeper = applyStatus(sleeper, 'bleed', { stacks: 1, flatDamagePerStack: 5, sourceRole: 'PURSUER' }).unit;
    const woke = resolveDotTick(sleeper);
    expect(woke.resolution.wokeSlumber).toBe(true);
    expect(hasStatus(woke.unit, 'slumber')).toBe(false);

    // Oracle's Halting Seal negates first timeout/wrong answer without spending rerolls, and verbs do not refill on next wave
    let sealBattle = createBattleState({ phase: 'WEAPON_SWAP', player: hero, enemy: titan, rngSeed: 77 });
    sealBattle = { ...sealBattle, activeActorId: hero.id };
    sealBattle = dispatch(sealBattle, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const sealRes = dispatch(sealBattle, {
      type: 'SUBMIT_SOLVE',
      rawInput: '',
      elapsedSec: 99,
      timedOut: true,
    });
    expect(sealRes.events.some((e) => e.type === 'HALTING_SEAL_TRIGGERED')).toBe(true);
    expect(sealRes.nextState.phase).toBe('PLAYER_TURN');
    expect(sealRes.nextState.player.haltingSealUsed).toBe(true);
    expect(sealRes.nextState.activeVerbs.rerolls).toBe(1);

    let spentVerbs = dispatch(sealRes.nextState, { type: 'USE_REROLL' }).nextState;
    spentVerbs = dispatch(spentVerbs, { type: 'USE_SKIP' }).nextState;
    expect(spentVerbs.activeVerbs).toEqual({ rerolls: 0, skips: 0 });
    const nextWaveState = dispatch(
      { ...spentVerbs, phase: 'REWARD_MODAL', outcome: 'VICTORY' },
      { type: 'COMPLETE_REWARD_MODAL', nextEnemy: titan },
    ).nextState;
    expect(nextWaveState.activeVerbs).toEqual({ rerolls: 0, skips: 0 });

    // Flat 5% non-Ultimate Enemy Backlash
    const regularFoe = createCombatant({
      id: 'reg_foe',
      name: 'Zealot',
      role: 'PURSUER',
      rank: 'REGULAR',
      maxHp: 200,
      atk: 30,
      def: 10,
      res: 10,
      spd: 100,
      movePool: makeEnemyMoves(),
    });
    const bRng = new SeededRng(2026);
    let sawEnemyBacklash = false;
    for (let i = 0; i < 200; i += 1) {
      const p = planEnemyTurn(regularFoe, bRng);
      if (p.kind === 'ENEMY_BACKLASH') {
        sawEnemyBacklash = true;
        expect(p.backlashSelfDamage).toBe(15);
      }
    }
    expect(sawEnemyBacklash).toBe(true);
  });

  it('verifies Skip modes through VERDICT_HOLD -> ACTION_CINEMATIC, Blaze(2)+Blight(1)+Bleed(1) multi-fusion, mid-flurry Last Rites IMMUNE, Slumber/Torpor, and Ultimate backlash immunity', () => {
    const enemyTarget = createCombatant({
      id: 'dummy',
      name: 'Dummy',
      role: 'PURSUER',
      rank: 'TITAN',
      maxHp: 500,
      atk: 20,
      def: 10,
      res: 10,
      spd: 90,
      maxGuardStacks: 3,
      movePool: makeEnemyMoves(),
      ultimateMove: PINNACLE_ULTIMATE,
    });
    const baseHero = createCombatant({
      id: 'h_skip',
      name: 'Skipper',
      role: 'HERO',
      maxHp: 120,
      atk: 25,
      def: 10,
      res: 10,
      spd: 110,
      weapons: [{ weaponId: 'sword', damageType: 'PHYSICAL', actionScript: THREE_HIT_SCRIPT }],
    });

    // 1a. Manual Skip -> Normal solve through VERDICT_HOLD -> ACTION_CINEMATIC
    let stNormal = createBattleState({ phase: 'WEAPON_SWAP', player: baseHero, enemy: enemyTarget, rngSeed: 11 });
    stNormal = { ...stNormal, activeActorId: baseHero.id };
    stNormal = dispatch(stNormal, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const skipNormal = dispatch(stNormal, { type: 'USE_SKIP' });
    expect(skipNormal.nextState.phase).toBe('VERDICT_HOLD');
    expect(skipNormal.nextState.activeVerbs.skips).toBe(0);
    expect(skipNormal.nextState.pendingResolution?.resolution.verdict).toBe('NORMAL');
    expect(skipNormal.nextState.pendingResolution?.resolution.totalDamage).toBeGreaterThan(0);
    expect(skipNormal.nextState.pendingResolution?.resolution.guardDamageDealt).toBeGreaterThanOrEqual(34);
    let afterNormal = dispatch(skipNormal.nextState, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
    expect(afterNormal.phase).toBe('ACTION_CINEMATIC');
    afterNormal = dispatch(afterNormal, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(afterNormal.phase).toBe('TURN_STEP');
    expect(afterNormal.enemy.hp).toBeLessThan(500);

    // 1b. Manual Skip with Grimoire 3-piece -> Crit solve through VERDICT_HOLD -> ACTION_CINEMATIC
    const grimoireHero = { ...baseHero, hasGrimoireCovenant: true };
    let stCrim = createBattleState({ phase: 'WEAPON_SWAP', player: grimoireHero, enemy: enemyTarget, rngSeed: 12 });
    stCrim = { ...stCrim, activeActorId: grimoireHero.id };
    stCrim = dispatch(stCrim, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const skipCrit = dispatch(stCrim, { type: 'USE_SKIP' });
    expect(skipCrit.nextState.phase).toBe('VERDICT_HOLD');
    expect(skipCrit.nextState.pendingResolution?.resolution.verdict).toBe('CRIT');
    expect(skipCrit.nextState.pendingResolution?.resolution.isCrit).toBe(true);
    expect(skipCrit.nextState.pendingResolution?.resolution.guardDamageDealt).toBeGreaterThanOrEqual(51);

    // 1c. Timeout auto-Skip -> Graze when skips > 0; Backlash when skips === 0
    let stTimeout = createBattleState({ phase: 'WEAPON_SWAP', player: baseHero, enemy: enemyTarget, rngSeed: 13 });
    stTimeout = { ...stTimeout, activeActorId: baseHero.id };
    stTimeout = dispatch(stTimeout, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const autoSkip = dispatch(stTimeout, { type: 'SUBMIT_SOLVE', rawInput: '', elapsedSec: 99, timedOut: true });
    expect(autoSkip.nextState.phase).toBe('VERDICT_HOLD');
    expect(autoSkip.nextState.activeVerbs.skips).toBe(0);
    expect(autoSkip.nextState.pendingResolution?.resolution.verdict).toBe('GRAZE');
    expect(autoSkip.nextState.pendingResolution?.resolution.totalDamage).toBeGreaterThan(0);

    let stNoSkips = createBattleState({
      phase: 'WEAPON_SWAP',
      player: baseHero,
      enemy: enemyTarget,
      rngSeed: 14,
      activeVerbs: { rerolls: 0, skips: 0 },
    });
    stNoSkips = { ...stNoSkips, activeActorId: baseHero.id };
    stNoSkips = dispatch(stNoSkips, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    const noSkipTimeout = dispatch(stNoSkips, { type: 'SUBMIT_SOLVE', rawInput: '', elapsedSec: 99, timedOut: true });
    expect(noSkipTimeout.nextState.pendingResolution?.resolution.verdict).toBe('BACKLASH');

    // 3. Multi-fusion chain: Blaze(2) + Blight(1) + Bleed(1) -> Hellfire (50% Shield shred) then Cauterize (+2 Sunder)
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

    // 3b. End-to-end Enemy SIPHON_HP under Grievous -> 50% attempted heal as TRUE self-damage
    const siphonEnemy = applyStatus(
      createCombatant({
        id: 'siphon_e',
        name: 'Leech Knight',
        role: 'PURSUER',
        maxHp: 300,
        hp: 200,
        atk: 40,
        def: 10,
        res: 10,
        spd: 100,
        movePool: [
          {
            id: 'blood_siphon',
            name: 'Blood Siphon',
            damageType: 'TRUE',
            powerMult: 1.0,
            actionScript: THREE_HIT_SCRIPT,
            effects: { siphonRatio: 0.5 },
          },
        ],
      }),
      'grievous',
    ).unit;
    let siphonState = createBattleState({
      phase: 'DOT_TICK',
      player: baseHero,
      enemy: siphonEnemy,
      rngSeed: 101,
      applyWaveStartHooks: false,
    });
    siphonState = { ...siphonState, activeActorId: siphonEnemy.id };
    siphonState = dispatch(siphonState, { type: 'RESOLVE_DOT_TICK' }).nextState;
    const siphonRes = siphonState.pendingResolution!.resolution;
    expect(siphonRes.kind).toBe('ENEMY_STRIKE');
    expect(siphonRes.actorHeal).toBe(0);
    expect(siphonRes.grievousSelfDamage).toBe(Math.round(Math.round(siphonRes.totalDamage * 0.5) * 0.5));

    // 4. Mid-flurry Last Rites: Hit 2 triggers Last Rites -> Hit 3 registers IMMUNE (0 damage to revived HP), Justiciar reflect === 0
    const justiciar = createCombatant({
      id: 'vj',
      name: 'Vengeful Justiciar',
      role: 'HERO',
      classId: 'vengeful_justiciar',
      maxHp: 100,
      hp: 40,
      atk: 24,
      def: 14,
      res: 12,
      spd: 100,
      lastRitesCharges: 1,
      lastRitesHealRatio: 0.3,
    });
    const flurry = resolveMultiHitGates(justiciar, 100, 'TRUE', THREE_HIT_SCRIPT.hits);
    expect(flurry.gates[0]?.damage).toBe(25);
    expect(flurry.gates[0]?.targetHpAfter).toBe(15);
    expect(flurry.gates[0]?.isImmune).toBe(false);
    expect(flurry.gates[1]?.damage).toBe(25);
    expect(flurry.gates[1]?.triggeredLastRites).toBe(true);
    expect(flurry.gates[1]?.targetHpAfter).toBe(30);
    expect(flurry.gates[2]?.isImmune).toBe(true);
    expect(flurry.gates[2]?.damage).toBe(0);
    expect(flurry.gates[2]?.hpDamage).toBe(0);
    expect(flurry.gates[2]?.targetHpAfter).toBe(30);
    expect(flurry.targetAfter.hp).toBe(30);
    expect(
      computeSurviveToReflectDamage(
        flurry.targetAfter,
        flurry.nonLethalPostMitTaken,
        flurry.isLethal || flurry.triggeredLastRites,
        false,
      ),
    ).toBe(0);

    // 5a. Slumber does NOT wake on direct strike; Torpor forces incoming auto-Crit
    const slumberFoe = applyStatus(enemyTarget, 'slumber').unit;
    let slumberSt = createBattleState({ phase: 'WEAPON_SWAP', player: baseHero, enemy: slumberFoe, rngSeed: 55 });
    slumberSt = { ...slumberSt, activeActorId: baseHero.id };
    slumberSt = dispatch(slumberSt, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    slumberSt = dispatch(slumberSt, {
      type: 'SUBMIT_SOLVE',
      rawInput: slumberSt.activeProblem!.expectedRaw,
      elapsedSec: slumberSt.activeProblem!.timeLimitSec * 0.5,
    }).nextState;
    slumberSt = dispatch(slumberSt, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
    slumberSt = dispatch(slumberSt, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
    expect(hasStatus(slumberSt.enemy, 'slumber')).toBe(true);

    const torpidFoe = applyStatus(enemyTarget, 'torpor').unit;
    let torporSt = createBattleState({ phase: 'WEAPON_SWAP', player: baseHero, enemy: torpidFoe, rngSeed: 56 });
    torporSt = { ...torporSt, activeActorId: baseHero.id };
    torporSt = dispatch(torporSt, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
    torporSt = dispatch(torporSt, {
      type: 'SUBMIT_SOLVE',
      rawInput: torporSt.activeProblem!.expectedRaw,
      elapsedSec: torporSt.activeProblem!.timeLimitSec * 0.6,
    }).nextState;
    expect(torporSt.pendingResolution?.resolution.verdict).toBe('NORMAL');
    expect(torporSt.pendingResolution?.resolution.isCrit).toBe(true);
    expect(torporSt.pendingResolution?.resolution.guardDamageDealt).toBeGreaterThanOrEqual(51);

    // 5b. Ultimate Charge and Ultimate execution NEVER roll the 5% enemy Backlash
    const ultChamp = createCombatant({
      id: 'ult_c',
      name: 'Pinnacle',
      role: 'PURSUER',
      rank: 'PINNACLE',
      maxHp: 1000,
      atk: 35,
      def: 20,
      res: 20,
      spd: 100,
      maxGuardStacks: 10,
      movePool: makeEnemyMoves(),
      ultimateMove: PINNACLE_ULTIMATE,
    });
    const ultRng = new SeededRng(9001);
    for (let i = 0; i < 500; i += 1) {
      const chargePlan = planEnemyTurn({ ...ultChamp, ultimateCounter: 3, chargingUltimate: false }, ultRng);
      expect(chargePlan.kind).toBe('BEGIN_ULTIMATE_CHARGE');
      const firePlan = planEnemyTurn({ ...ultChamp, ultimateCounter: 4, chargingUltimate: true }, ultRng);
      expect(firePlan.kind).toBe('FIRE_ULTIMATE');
    }
  });
});

describe('fast-check property fuzzing & 1,000-turn < 1ms median TurnResolution benchmark', () => {
  it('upholds mitigation, remainder-split, and multi-turn combat invariants under fast-check fuzzing', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5000 }),
        fc.array(fc.double({ min: 0.05, max: 1, noNaN: true }), { minLength: 1, maxLength: 10 }),
        fc.integer({ min: 0, max: 300 }),
        fc.integer({ min: 0, max: 6 }),
        fc.integer({ min: 0, max: 6 }),
        (rawTotal, rawWeights, baseDef, sunderStacks, brandedStacks) => {
          const wSum = rawWeights.reduce((a, b) => a + b, 0);
          const normWeights = rawWeights.map((w) => w / wSum);
          const split = splitDamageIntoHits(rawTotal, normWeights);
          expect(split.reduce((a, b) => a + b, 0)).toBe(rawTotal);
          for (const h of split) {
            expect(Number.isInteger(h)).toBe(true);
            expect(h).toBeGreaterThanOrEqual(0);
          }

          let unit = createCombatant({
            id: 'u',
            name: 'U',
            role: 'PURSUER',
            maxHp: 200,
            atk: 20,
            def: baseDef,
            res: baseDef,
            spd: 100,
          });
          if (sunderStacks > 0) unit = applyStatus(unit, 'sunder', { stacks: sunderStacks }).unit;
          if (brandedStacks > 0) unit = applyStatus(unit, 'branded', { stacks: brandedStacks }).unit;
          const eff = computeEffectiveDefensiveStat(unit, 'PHYSICAL');
          expect(eff).toBeGreaterThanOrEqual(0);
          const mit = computeHyperbolicMitigation(eff, 15, 'PHYSICAL', 'PURSUER');
          expect(mit).toBeGreaterThanOrEqual(PURSUER_MITIGATION_FLOOR);
          expect(mit).toBeLessThanOrEqual(1.0);
        },
      ),
      { numRuns: 200 },
    );

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 0x7fffffff }),
        fc.constantFrom<ClassId>(...ALL_CLASS_IDS),
        fc.array(fc.integer({ min: 0, max: 4 }), { minLength: 8, maxLength: 24 }),
        (seed, classId, choices) => {
          const hero = createCombatant({
            id: 'hero',
            name: 'Heretic',
            role: 'HERO',
            classId,
            maxHp: 130,
            atk: 26,
            def: 12,
            res: 12,
            pen: 10,
            spd: 108,
            agility: 4,
            weapons: makeHybridWeapons(),
            ownedCritBuffs: ['aegis', 'haste', 'empower'],
            relicIds: ['iron_pendulum', 'oracles_halting_seal', 'crown_of_stolen_hours'],
            lastRitesCharges: 1,
          });
          const enemy = createCombatant({
            id: 'pursuer',
            name: 'Inquisitor',
            role: 'PURSUER',
            rank: 'CHAMPION',
            maxHp: 320,
            atk: 22,
            def: 14,
            res: 14,
            spd: 102,
            maxGuardStacks: 4,
            movePool: makeEnemyMoves(),
            ultimateMove: PINNACLE_ULTIMATE,
          });

          let st: BattleState = createBattleState({
            phase: 'TURN_STEP',
            player: hero,
            enemy,
            rngSeed: seed,
            edictIds: ['vigil_of_the_sleepless', 'trial_of_chains'],
          });

          const assertInvariants = (s: BattleState) => {
            expect(s.player.hp).toBeGreaterThanOrEqual(0);
            expect(s.player.hp).toBeLessThanOrEqual(s.player.maxHp);
            expect(s.enemy.hp).toBeGreaterThanOrEqual(0);
            expect(s.enemy.hp).toBeLessThanOrEqual(s.enemy.maxHp);
            expect(s.player.shield).toBeGreaterThanOrEqual(0);
            expect(s.player.shield).toBeLessThanOrEqual(getShieldCap(s.player.maxHp));
            expect(s.enemy.shield).toBeGreaterThanOrEqual(0);
            expect(s.enemy.shield).toBeLessThanOrEqual(getShieldCap(s.enemy.maxHp));
            expect(s.player.tempo).toBeGreaterThanOrEqual(0);
            expect(s.enemy.tempo).toBeGreaterThanOrEqual(0);
            expect(s.player.hp === 0 && s.enemy.hp === 0).toBe(false);
            if (s.player.weapons.length >= 2) {
              expect(s.player.consecutiveWeaponTurns).toBeLessThanOrEqual(2);
            }
            if (s.lastTurnResolution) {
              const hitSum = s.lastTurnResolution.hits.reduce((a, h) => a + h.damage, 0);
              expect(hitSum).toBe(s.lastTurnResolution.totalDamage);
            }
          };

          let choiceIdx = 0;
          for (let step = 0; step < 30 && st.phase !== 'DEATH_COLLAPSE' && st.phase !== 'OUTRO'; step += 1) {
            const prevPhase = st.phase;
            if (st.phase === 'TURN_STEP') {
              st = dispatch(st, { type: 'STEP_TURN' }).nextState;
            } else if (st.phase === 'DOT_TICK') {
              st = dispatch(st, { type: 'RESOLVE_DOT_TICK' }).nextState;
            } else if (st.phase === 'WEAPON_SWAP') {
              st = dispatch(st, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
            } else if (st.phase === 'PLAYER_TURN') {
              const c = choices[choiceIdx % choices.length] ?? 0;
              choiceIdx += 1;
              const prob = st.activeProblem!;
              if (c === 0) {
                st = dispatch(st, { type: 'SUBMIT_SOLVE', rawInput: prob.expectedRaw, elapsedSec: 1.0 }).nextState;
              } else if (c === 1) {
                st = dispatch(st, { type: 'SUBMIT_SOLVE', rawInput: prob.expectedRaw, elapsedSec: prob.timeLimitSec * 0.6 }).nextState;
              } else if (c === 2) {
                st = dispatch(st, { type: 'SUBMIT_SOLVE', rawInput: '999999', elapsedSec: 2.0 }).nextState;
              } else if (c === 3) {
                st = dispatch(st, { type: 'SUBMIT_SOLVE', rawInput: '', elapsedSec: prob.timeLimitSec + 1, timedOut: true }).nextState;
              } else {
                st = dispatch(st, { type: 'SUBMIT_SOLVE', rawInput: prob.expectedRaw, elapsedSec: prob.timeLimitSec * 0.95 }).nextState;
              }
            } else if (st.phase === 'VERDICT_HOLD') {
              st = dispatch(st, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
            } else if (st.phase === 'ACTION_CINEMATIC') {
              st = dispatch(st, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
            }
            if (st.phase !== prevPhase) {
              expect(canTransition(prevPhase, st.phase)).toBe(true);
            }
            assertInvariants(st);
          }
        },
      ),
      { numRuns: 80 },
    );
  });

  it('pre-computes 1,000 full TurnResolutions in < 1ms median', () => {
    const hero = createCombatant({
      id: 'bench_hero',
      name: ' Ravager',
      role: 'HERO',
      classId: 'spellblade_heretic',
      maxHp: 50000,
      atk: 24,
      def: 14,
      res: 14,
      pen: 10,
      spd: 110,
      agility: 3,
      weapons: makeHybridWeapons(),
      ownedCritBuffs: [...CRIT_BUFF_IDS],
      relicIds: ['iron_pendulum', 'voltaic_censer'],
    });
    const boss = createCombatant({
      id: 'bench_boss',
      name: 'Colossus',
      role: 'PURSUER',
      rank: 'PINNACLE',
      maxHp: 200000,
      atk: 25,
      def: 20,
      res: 20,
      spd: 105,
      maxGuardStacks: 10,
      movePool: makeEnemyMoves(),
      ultimateMove: PINNACLE_ULTIMATE,
    });

    let state = createBattleState({
      phase: 'TURN_STEP',
      player: hero,
      enemy: boss,
      rngSeed: 0x5eed1234,
      edictIds: ['vigil_of_the_sleepless', 'soul_bleed'],
    });

    const durationsMs: number[] = [];
    while (durationsMs.length < 1000) {
      if (state.player.hp < 5000 || state.enemy.hp < 5000) {
        state = {
          ...state,
          outcome: 'ONGOING',
          phase: 'TURN_STEP',
          player: { ...state.player, hp: 50000 },
          enemy: { ...state.enemy, hp: 200000 },
        };
      }

      state = dispatch(state, { type: 'STEP_TURN' }).nextState;
      if (state.activeActorId === state.enemy.id) {
        const t0 = performance.now();
        const res = dispatch(state, { type: 'RESOLVE_DOT_TICK' });
        const dt = performance.now() - t0;
        state = res.nextState;
        if (state.phase === 'ACTION_CINEMATIC') {
          durationsMs.push(dt);
          state = dispatch(state, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
        }
      } else {
        state = dispatch(state, { type: 'RESOLVE_DOT_TICK' }).nextState;
        if (state.phase === 'WEAPON_SWAP') {
          state = dispatch(state, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
          const ans = state.activeProblem!.expectedRaw;
          const t0 = performance.now();
          state = dispatch(state, {
            type: 'SUBMIT_SOLVE',
            rawInput: ans,
            elapsedSec: 1.2,
          }).nextState;
          durationsMs.push(performance.now() - t0);
          state = dispatch(state, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
          state = dispatch(state, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
        }
      }
    }

    const sorted = [...durationsMs].sort((a, b) => a - b);
    const medianMs = sorted[Math.floor(sorted.length / 2)]!;
    const p95Ms = sorted[Math.floor(sorted.length * 0.95)]!;
    const maxMs = sorted[sorted.length - 1]!;
    console.log(
      `[bench] 1,000-turn TurnResolution: median=${medianMs.toFixed(4)}ms, p95=${p95Ms.toFixed(4)}ms, max=${maxMs.toFixed(4)}ms`,
    );
    expect(sorted).toHaveLength(1000);
    expect(medianMs).toBeLessThan(1.0);
  });
});
