import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  ActionRegistryError,
  DMG_WEIGHT_EPSILON,
  SFX_IDS,
  VFX_IDS,
  createActionRegistry,
  getActionTotalDurationMs,
  getHitAbsoluteTimeMs,
  isSfxId,
  isVfxId,
  validateActionRegistry,
  validateActionScript,
  type ActionScript,
  type SfxId,
  type VfxId,
} from '../src/core/timing/action_schema.ts';
import {
  createBattleState,
  createCombatant,
  dispatch,
} from '../src/core/combat/combat_engine.ts';
import { ENEMY_MOVE_ACTION_REGISTRY, MOVE_PRIMITIVES } from '../src/data/enemies/move_primitives.ts';
import { WEAPON_ACTION_REGISTRY } from '../src/data/weapons.ts';

function createValidScript(overrides?: Partial<ActionScript>): ActionScript {
  return {
    id: 'sword_crit_3hit',
    windupMs: 120,
    dashMs: 140,
    activeMs: 420,
    recoveryMs: 180,
    isContinuousRanged: false,
    hits: [
      {
        t: 0,
        freezeMs: 35,
        shakePx: 3,
        impactFlash: false,
        dmgWeight: 0.25,
        vfxId: 'slash_chain',
        sfxId: 'sword_slash',
      },
      {
        t: 180,
        freezeMs: 35,
        shakePx: 3,
        impactFlash: false,
        dmgWeight: 0.25,
        vfxId: 'slash_chain',
        sfxId: 'sword_slash',
      },
      {
        t: 420,
        freezeMs: 115,
        shakePx: 5,
        impactFlash: true,
        dmgWeight: 0.5,
        vfxId: 'impact_crit',
        sfxId: 'sword_crit',
      },
    ],
    ...overrides,
  };
}

describe('ActionScript (.act) schema, Stage 2 timing seams, and registry validator', () => {
  it('validates well-formed single-hit, multi-hit, continuous ranged, and non-damaging scripts', () => {
    const singleHit = createValidScript({
      id: 'wand_normal',
      dashMs: 0,
      activeMs: 180,
      isContinuousRanged: false,
      hits: [
        {
          t: 180,
          freezeMs: 45,
          shakePx: 2,
          impactFlash: false,
          dmgWeight: 1.0,
          vfxId: 'wand_bolt',
          sfxId: 'wand_cast',
        },
      ],
    });

    const multiHit = createValidScript();

    const pinnacle10Hit: ActionScript = {
      id: 'pinnacle_singularity',
      windupMs: 400,
      dashMs: 0,
      activeMs: 1800,
      recoveryMs: 320,
      isContinuousRanged: true,
      hits: [
        { t: 0, freezeMs: 20, shakePx: 2, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
        { t: 190, freezeMs: 20, shakePx: 2, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
        { t: 360, freezeMs: 20, shakePx: 2, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
        { t: 510, freezeMs: 20, shakePx: 3, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
        { t: 650, freezeMs: 20, shakePx: 3, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
        { t: 780, freezeMs: 20, shakePx: 3, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_light' },
        { t: 900, freezeMs: 20, shakePx: 4, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_heavy' },
        { t: 1010, freezeMs: 20, shakePx: 4, impactFlash: false, dmgWeight: 0.05, vfxId: 'boss_ultimate_strike', sfxId: 'impact_heavy' },
        { t: 1110, freezeMs: 25, shakePx: 4, impactFlash: false, dmgWeight: 0.05, vfxId: 'pinnacle_singularity_inhale', sfxId: 'pinnacle_inhale' },
        { t: 1390, freezeMs: 150, shakePx: 7, impactFlash: true, dmgWeight: 0.55, vfxId: 'pinnacle_singularity_detonate', sfxId: 'pinnacle_detonate' },
      ],
    };

    const whiffScript: ActionScript = {
      id: 'sword_whiff',
      windupMs: 100,
      dashMs: 90,
      activeMs: 120,
      recoveryMs: 140,
      isContinuousRanged: false,
      hits: [],
    };

    const registry = createActionRegistry([
      singleHit,
      multiHit,
      pinnacle10Hit,
      whiffScript,
    ]);

    expect(registry.size).toBe(4);
    expect(getActionTotalDurationMs(multiHit)).toBe(860);
    expect(getHitAbsoluteTimeMs(multiHit, 2)).toBe(680);
    expect(isVfxId('slash_chain')).toBe(true);
    expect(isVfxId('made_up_vfx')).toBe(false);
    expect(isSfxId('sword_crit')).toBe(true);
    expect(isSfxId('made_up_sfx')).toBe(false);

    const legacyPattern = /barefist|dud|fizzle|catatonia|backfire/i;
    for (const id of [...VFX_IDS, ...SFX_IDS]) {
      expect(legacyPattern.test(id)).toBe(false);
    }
  });

  it('locks Stage 2 timing seams: Pinnacle 280ms inhale, tome_crit 165ms finisher gap, and dedicated DoT/CC VFX/SFX IDs', () => {
    const pinnacle = ENEMY_MOVE_ACTION_REGISTRY.get('pinnacle_singularity_ten_hit');
    expect(pinnacle).toBeDefined();
    expect(pinnacle!.hits).toHaveLength(10);
    expect(pinnacle!.hits[8]!.t).toBe(1170);
    expect(pinnacle!.hits[9]!.t).toBe(1450);
    expect(pinnacle!.hits[9]!.t - pinnacle!.hits[8]!.t).toBe(280);

    const tomeCrit = WEAPON_ACTION_REGISTRY.get('tome_crit');
    expect(tomeCrit).toBeDefined();
    expect(tomeCrit!.hits).toHaveLength(3);
    const tomeFinisherGap = tomeCrit!.hits[2]!.t - tomeCrit!.hits[1]!.t;
    expect(tomeFinisherGap).toBe(165);
    expect(tomeFinisherGap).toBeGreaterThanOrEqual(140);
    expect(tomeFinisherGap).toBeLessThanOrEqual(220);

    const requiredDotAndCcIds = [
      'last_rites_revive',
      'dot_blaze_tick',
      'dot_bleed_tick',
      'dot_poison_tick',
      'dot_blight_tick',
      'cc_stun',
      'cc_slumber',
      'cc_torpor',
      'cc_slumber_wake',
    ] as const;
    for (const id of requiredDotAndCcIds) {
      expect(isVfxId(id)).toBe(true);
      expect(isSfxId(id)).toBe(true);
    }

    for (const aiScriptId of [
      'fallback_enemy_strike',
      'enemy_ultimate_charge',
      'enemy_backlash_recoil',
    ]) {
      expect(ENEMY_MOVE_ACTION_REGISTRY.has(aiScriptId)).toBe(true);
    }

    const hero = createCombatant({ id: 'h', name: 'Hero', role: 'HERO', maxHp: 200, atk: 20, def: 10, res: 10, spd: 100 });
    const fallbackEnemy = createCombatant({ id: 'e_fb', name: 'Foe', role: 'PURSUER', maxHp: 200, atk: 20, def: 10, res: 10, spd: 100 });
    const fbTurn = dispatch(
      createBattleState({ phase: 'DOT_TICK', player: hero, enemy: fallbackEnemy, activeActorId: 'e_fb', rngSeed: 1, applyWaveStartHooks: false }),
      { type: 'RESOLVE_DOT_TICK' },
    ).nextState.pendingResolution!.resolution;
    expect(fbTurn.actionScriptId).toBe('fallback_enemy_strike');
    expect(ENEMY_MOVE_ACTION_REGISTRY.has(fbTurn.actionScriptId)).toBe(true);

    const champ = createCombatant({
      id: 'e_ch',
      name: 'Champ',
      role: 'PURSUER',
      rank: 'CHAMPION',
      maxHp: 500,
      atk: 25,
      def: 15,
      res: 15,
      spd: 100,
      maxGuardStacks: 6,
      ultimateCounter: 3,
      movePool: [MOVE_PRIMITIVES.ironSlash],
      ultimateMove: MOVE_PRIMITIVES.championJudgment,
    });
    const chargeTurn = dispatch(
      createBattleState({ phase: 'DOT_TICK', player: hero, enemy: champ, activeActorId: 'e_ch', rngSeed: 2, applyWaveStartHooks: false }),
      { type: 'RESOLVE_DOT_TICK' },
    ).nextState.pendingResolution!.resolution;
    expect(chargeTurn.actionScriptId).toBe('enemy_ultimate_charge');
    expect(ENEMY_MOVE_ACTION_REGISTRY.has(chargeTurn.actionScriptId)).toBe(true);

    let sawEnemyBacklash = false;
    for (let seed = 1; seed <= 200; seed += 1) {
      const res = dispatch(
        createBattleState({ phase: 'DOT_TICK', player: hero, enemy: fallbackEnemy, activeActorId: 'e_fb', rngSeed: seed, applyWaveStartHooks: false }),
        { type: 'RESOLVE_DOT_TICK' },
      ).nextState.pendingResolution!.resolution;
      expect(ENEMY_MOVE_ACTION_REGISTRY.has(res.actionScriptId)).toBe(true);
      if (res.kind === 'ENEMY_BACKLASH') {
        expect(res.actionScriptId).toBe('enemy_backlash_recoil');
        sawEnemyBacklash = true;
        break;
      }
    }
    expect(sawEnemyBacklash).toBe(true);
  });

  it('enforces sum(dmgWeight) === 1.0 within 1e-6', () => {
    const withinEps = createValidScript({
      hits: [
        {
          t: 0,
          freezeMs: 35,
          shakePx: 3,
          impactFlash: false,
          dmgWeight: 0.3333334,
          vfxId: 'slash_chain',
          sfxId: 'sword_slash',
        },
        {
          t: 200,
          freezeMs: 35,
          shakePx: 3,
          impactFlash: false,
          dmgWeight: 0.3333333,
          vfxId: 'slash_chain',
          sfxId: 'sword_slash',
        },
        {
          t: 400,
          freezeMs: 115,
          shakePx: 5,
          impactFlash: true,
          dmgWeight: 0.3333333,
          vfxId: 'impact_crit',
          sfxId: 'sword_crit',
        },
      ],
    });
    expect(validateActionScript(withinEps).valid).toBe(true);

    const outsideEps = createValidScript({
      hits: [
        {
          t: 0,
          freezeMs: 35,
          shakePx: 3,
          impactFlash: false,
          dmgWeight: 0.5,
          vfxId: 'slash_chain',
          sfxId: 'sword_slash',
        },
        {
          t: 200,
          freezeMs: 115,
          shakePx: 5,
          impactFlash: true,
          dmgWeight: 0.5 + DMG_WEIGHT_EPSILON * 5,
          vfxId: 'impact_crit',
          sfxId: 'sword_crit',
        },
      ],
    });
    const badWeight = validateActionScript(outsideEps);
    expect(badWeight.valid).toBe(false);
    expect(badWeight.issues.some((i) => i.field === 'hits.dmgWeight')).toBe(true);

    const zeroWeightHit = createValidScript({
      hits: [
        {
          t: 0,
          freezeMs: 0,
          shakePx: 0,
          impactFlash: false,
          dmgWeight: 0,
          vfxId: 'whiff_air',
          sfxId: 'whiff_whoosh',
        },
      ],
    });
    expect(validateActionScript(zeroWeightHit).valid).toBe(false);

    const emptyNonDamaging = createValidScript({ hits: [] });
    expect(validateActionScript(emptyNonDamaging).valid).toBe(true);
  });

  it('rejects out-of-range hit.t, non-monotonic hits, invalid vfxId/sfxId, and duplicate registry ids', () => {
    const badTimeLow = createValidScript({
      id: 'bad_t_low',
      hits: [
        {
          t: -1,
          freezeMs: 45,
          shakePx: 2,
          impactFlash: false,
          dmgWeight: 1,
          vfxId: 'slash_horizontal',
          sfxId: 'sword_slash',
        },
      ],
    });
    expect(validateActionScript(badTimeLow).valid).toBe(false);

    const badTimeHigh = createValidScript({
      id: 'bad_t_high',
      activeMs: 200,
      hits: [
        {
          t: 201,
          freezeMs: 45,
          shakePx: 2,
          impactFlash: false,
          dmgWeight: 1,
          vfxId: 'slash_horizontal',
          sfxId: 'sword_slash',
        },
      ],
    });
    expect(validateActionScript(badTimeHigh).valid).toBe(false);

    const unorderedHits = createValidScript({
      id: 'unordered_hits',
      activeMs: 300,
      hits: [
        {
          t: 200,
          freezeMs: 35,
          shakePx: 2,
          impactFlash: false,
          dmgWeight: 0.5,
          vfxId: 'slash_chain',
          sfxId: 'sword_slash',
        },
        {
          t: 100,
          freezeMs: 90,
          shakePx: 4,
          impactFlash: true,
          dmgWeight: 0.5,
          vfxId: 'impact_crit',
          sfxId: 'sword_crit',
        },
      ],
    });
    expect(validateActionScript(unorderedHits).valid).toBe(false);

    const badIds = createValidScript({
      id: 'bad_asset_ids',
      hits: [
        {
          t: 50,
          freezeMs: 45,
          shakePx: 2,
          impactFlash: false,
          dmgWeight: 1,
          vfxId: 'invalid_vfx_key' as VfxId,
          sfxId: 'invalid_sfx_key' as SfxId,
        },
      ],
    });
    const badIdResult = validateActionScript(badIds);
    expect(badIdResult.valid).toBe(false);
    expect(badIdResult.issues.some((i) => i.field === 'hits[0].vfxId')).toBe(true);
    expect(badIdResult.issues.some((i) => i.field === 'hits[0].sfxId')).toBe(true);

    const dupA = createValidScript({ id: 'duplicate_move' });
    const dupB = createValidScript({ id: 'duplicate_move' });
    const dupRes = validateActionRegistry([dupA, dupB]);
    expect(dupRes.valid).toBe(false);
    expect(dupRes.issues.some((i) => i.message.includes('Duplicate'))).toBe(true);
    expect(() => createActionRegistry([dupA, dupB])).toThrow(ActionRegistryError);
  });

  it('fuzzes ActionScript weight partitions and hit.t bounds with fast-check', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 10 }),
        fc.integer({ min: 50, max: 2000 }),
        fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 10, maxLength: 10 }),
        (hitCount, activeMs, rawWeights) => {
          const slice = rawWeights.slice(0, hitCount);
          const total = slice.reduce((acc, v) => acc + v, 0);
          const hits = slice.map((w, idx) => ({
            t: (activeMs * idx) / hitCount,
            freezeMs: idx === hitCount - 1 ? 115 : 35,
            shakePx: idx === hitCount - 1 ? 5 : 2,
            impactFlash: idx === hitCount - 1,
            dmgWeight: w / total,
            vfxId: VFX_IDS[(idx + 1) % VFX_IDS.length]!,
            sfxId: SFX_IDS[(idx + 1) % SFX_IDS.length]!,
          }));

          const validScript: ActionScript = {
            id: `fuzz_${hitCount}_${activeMs}`,
            windupMs: 100,
            dashMs: 80,
            activeMs,
            recoveryMs: 140,
            isContinuousRanged: false,
            hits,
          };
          expect(validateActionScript(validScript).valid).toBe(true);

          const outOfBoundsScript: ActionScript = {
            ...validScript,
            hits: [
              ...hits.slice(0, -1),
              { ...hits[hits.length - 1]!, t: activeMs + 1 },
            ],
          };
          expect(validateActionScript(outOfBoundsScript).valid).toBe(false);
        },
      ),
      { numRuns: 100 },
    );
  });
});
