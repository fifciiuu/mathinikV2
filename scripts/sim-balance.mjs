import { createBattleState, dispatch } from '../src/core/combat/combat_engine.ts';
import {
  aggregateOwnedSigilDeltas,
  hasCompletedCovenant,
  isCovenantCompleteInMap,
} from '../src/core/combat/sigil_hooks.ts';
import { SeededRng } from '../src/core/rng.ts';
import {
  computeRoundClearHeal,
  resolveMilestoneRelicDrop,
} from '../src/core/progression/economy.ts';
import {
  BASE_REDRAWS_PER_RUN,
  LAST_RITES_STACK1_HP_RATIO,
  applySigilPick,
  applySigilPickupToCombatant,
  applyWaveClearVerbRefills,
  buildHeroFromLoadout,
  createInitialRunVerbs,
  getCovenantProgress,
  getLastRitesReviveRatio,
  redrawSigilDraft,
  rollSigilDraft,
} from '../src/core/progression/sigil_draft.ts';
import { ALL_CLASSES } from '../src/data/classes.ts';
import {
  createWaveEnemyStub,
  getEnemyRankForWave,
} from '../src/data/enemies/scaling_curves.ts';
import { COVENANT_SETS_BY_ID } from '../src/data/sigils.ts';

const DEFAULT_RUNS_PER_CLASS = 30;
const MAX_TURNS_PER_WAVE = 160;
const REALM = 'OVERWORLD';
const DIFFICULTY = 'MEDIUM';

// Calibrated Logit-Normal(mu, sigma) over elapsedRatio in (0, 1): 35% <= 0.30 (Crit), 55% Normal, 10% >= 0.90 (Graze)
const SOLVE_LOGIT_MU = -0.1436;
const SOLVE_LOGIT_SIGMA = 1.8264;

function parseRunsArg() {
  const arg = process.argv.find((a) => a.startsWith('--runs='));
  if (!arg) return DEFAULT_RUNS_PER_CLASS;
  const parsed = Number.parseInt(arg.slice('--runs='.length), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_RUNS_PER_CLASS;
}

function sampleStandardNormal(rng) {
  const u1 = Math.max(1e-7, rng.next());
  const u2 = rng.next();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function scoreSigilCard(card, ownedSigils) {
  let score = 0;
  const eff = card.effect;

  if (eff.atk) score += eff.atk * 5.5;
  if (eff.pen) score += eff.pen * 2.4;
  if (eff.def) score += eff.def * 2.2;
  if (eff.res) score += eff.res * 2.0;
  if (eff.maxHp) score += eff.maxHp * 1.4;
  if (eff.maxHpPct) score += eff.maxHpPct * 240;
  if (eff.healOnPickup) score += eff.healOnPickup * 0.9;
  if (eff.healOnWaveClear) score += eff.healOnWaveClear * 3.5;
  if (eff.spd) score += eff.spd * 2.1;
  if (eff.battleStartShield) score += eff.battleStartShield * 2.2;
  if (eff.battleStartAgility) score += eff.battleStartAgility * 9;
  if (eff.lifestealRatio) score += eff.lifestealRatio * 480;
  if (eff.critLifestealRatio) score += eff.critLifestealRatio * 300;
  if (eff.shieldGainPct) score += eff.shieldGainPct * 150;
  if (eff.dodgeCapBonus) score += eff.dodgeCapBonus * 220;
  if (eff.critAdditiveDmg) score += eff.critAdditiveDmg * 210;
  if (eff.additiveDmg) score += eff.additiveDmg * 260;
  if (eff.regularAdditiveDmg) score += eff.regularAdditiveDmg * 120;
  if (eff.extraCritWindow) score += eff.extraCritWindow * 650;
  if (eff.extraHeresyChance) score += eff.extraHeresyChance * 260;
  if (eff.critGuardBonus) score += eff.critGuardBonus * 1.6;
  if (eff.critTempoDelay) score += eff.critTempoDelay * 2.4;
  if (eff.maxRerollBonus) score += eff.maxRerollBonus * 26;
  if (eff.maxSkipBonus) score += eff.maxSkipBonus * 30;
  if (eff.rerollNow) score += eff.rerollNow * 14;
  if (eff.skipNow) score += eff.skipNow * 18;
  if (eff.rerollRefillEveryBattles) score += 64 / eff.rerollRefillEveryBattles;
  if (eff.skipRefillEveryBattles) score += 76 / eff.skipRefillEveryBattles;
  if (eff.onSolveStatus) score += eff.onSolveStatus.chance * 70;
  if (eff.onCritStatus) score += eff.onCritStatus.chance * 42;
  if (eff.onHeresyStatus) score += eff.onHeresyStatus.chance * 55;
  if (eff.critBuffUnlock) score += 42;

  if (card.id === 'covenant_lantern_2') score += 34;
  if (card.id === 'covenant_crucible_2') score += 28;
  if (card.id === 'covenant_quicksilver_2') score += 26;
  if (card.id === 'covenant_eclipse_1') score += 26;
  if (card.id === 'covenant_eclipse_3') score += 22;
  if (card.id === 'covenant_inferno_2') score += 20;
  if (card.id === 'covenant_flayer_2') score += 20;
  if (card.id === 'covenant_apothecary_2') score += 20;
  if (card.id === 'covenant_plaguebearer_2') score += 20;
  if (card.id === 'silver_reflex') score += 26;
  if (card.id === 'phantom_stride') score += 22;

  if (card.id === 'last_rites') score += 95;
  if (card.id === 'asymptote') score += 88;
  if (card.id === 'iron_scrutiny') score += 105;
  if (card.id === 'axiom_sight') score += 86;
  if (card.id === 'masters_cadence') score += 74;
  if (card.id === 'aegis_of_the_martyr') score += 78;
  if (card.id === 'omni_grimoire') score += 72;
  if (card.id === 'sanctum_of_gold') score += 70;
  if (card.id === 'ascendant_heresy') score += 68;
  if (card.id === 'crimson_rupture') score += 64;
  if (card.id === 'cataclysmic_seal') score += 62;
  if (card.id === 'breakers_maul') score += 62;
  if (card.id === 'bloodrush') score += 58;
  if (card.id === 'cinder_vessel') score += 52;
  if (card.id === 'chain_shatter') score += 70;

  if (card.kind === 'COVENANT' && card.covenantId) {
    const progress = getCovenantProgress(ownedSigils);
    const setPieces = COVENANT_SETS_BY_ID[card.covenantId].pieceIds;
    let ownedInSet = 0;
    for (const pid of setPieces) {
      if ((ownedSigils[pid] ?? 0) > 0) ownedInSet += 1;
    }
    if (ownedInSet === 2) score += 85;
    else if (ownedInSet === 1) score += 40;
    else if (progress.occupiedCount < 4) score += 12;
  }

  return score;
}

function pickBestDraftCard(cards, ownedSigils) {
  let bestCard = cards[0];
  let bestScore = scoreSigilCard(bestCard, ownedSigils);
  for (const card of cards.slice(1)) {
    const s = scoreSigilCard(card, ownedSigils);
    if (s > bestScore) {
      bestScore = s;
      bestCard = card;
    }
  }
  return { bestCard, bestScore };
}

function syncHeroWithOwnedSigils(hero, classDef, ownedSigils, edictIds) {
  const agg = aggregateOwnedSigilDeltas(ownedSigils);
  const bloodTitheMult = edictIds.includes('blood_tithe') ? 0.8 : 1.0;
  const maxHp = Math.max(
    1,
    Math.round((classDef.stats.hp + agg.maxHp) * (1 + agg.maxHpPct) * bloodTitheMult),
  );
  const lastRitesRatio = getLastRitesReviveRatio(ownedSigils);
  const lastRitesCharges = lastRitesRatio > 0 && !hero.lastRitesSpent ? 1 : 0;

  return {
    ...hero,
    maxHp,
    hp: Math.min(maxHp, Math.max(1, hero.hp)),
    atk: classDef.stats.atk + agg.atk,
    def: classDef.stats.def + agg.def,
    res: classDef.stats.res + agg.res,
    pen: classDef.stats.pen + agg.pen,
    spd: classDef.stats.spd + agg.spd,
    ownedSigils,
    ownedCritBuffs: agg.ownedCritBuffs,
    battleStartShield: agg.battleStartShield,
    battleStartAgility: agg.battleStartAgility,
    shieldGainPct: agg.shieldGainPct,
    dodgeCapBonus: agg.dodgeCapBonus,
    critLifestealRatio: agg.critLifestealRatio,
    extraCritWindow: classDef.extraCritWindow + agg.extraCritWindow,
    extraHeresyChance: agg.extraHeresyChance,
    archHeresyChance: agg.archHeresyChance,
    hasAsymptote: (ownedSigils.asymptote ?? 0) > 0,
    hasGrimoireCovenant: isCovenantCompleteInMap(ownedSigils, 'grimoire'),
    bonusAdditiveDmg: agg.additiveDmg,
    bonusCritAdditiveDmg: agg.critAdditiveDmg,
    lifestealRatio: agg.lifestealRatio,
    lastRitesCharges,
    lastRitesHealRatio: lastRitesRatio > 0 ? lastRitesRatio : LAST_RITES_STACK1_HP_RATIO,
  };
}

function hasRerollRefillSigil(ownedSigils) {
  return (
    (ownedSigils.scholars_quill ?? 0) > 0 ||
    (ownedSigils.covenant_grimoire_3 ?? 0) > 0 ||
    (ownedSigils.omni_grimoire ?? 0) > 0
  );
}

function hasSkipRefillSigil(ownedSigils) {
  return (
    (ownedSigils.heretics_step ?? 0) > 0 ||
    (ownedSigils.covenant_grimoire_3 ?? 0) > 0 ||
    (ownedSigils.omni_grimoire ?? 0) > 0
  );
}

function shouldBotUseReroll(state, verbs, ownedSigils) {
  if (state.player.rerolledThisTurn || state.activeVerbs.rerolls <= 0) return false;
  const problem = state.activeProblem;
  const isHeresy = problem !== null && problem.heresyTier !== 'NONE';
  const isMilestone = state.enemy.rank !== 'REGULAR';
  const isAtCap = state.activeVerbs.rerolls >= verbs.maxRerolls;

  if (hasCompletedCovenant(state.player, 'grimoire')) {
    return isMilestone || isHeresy || isAtCap;
  }
  if (isAtCap && hasRerollRefillSigil(ownedSigils) && (isMilestone || isHeresy || state.wave >= 8)) {
    return true;
  }
  return isMilestone && (state.enemy.chargingUltimate || isHeresy);
}

function shouldBotUseSkip(state, verbs, ownedSigils) {
  if (state.activeVerbs.skips <= 0) return false;
  const problem = state.activeProblem;
  const isHeresy = problem !== null && problem.heresyTier !== 'NONE';
  const isMilestone = state.enemy.rank !== 'REGULAR';
  const isAtCap = state.activeVerbs.skips >= verbs.maxSkips;
  const hpRatio = state.player.hp / Math.max(1, state.player.maxHp);

  if (hasCompletedCovenant(state.player, 'grimoire')) {
    return isMilestone || isHeresy || isAtCap;
  }
  if (state.enemy.chargingUltimate) return true;
  if (isMilestone && hpRatio <= 0.45) return true;
  if (isAtCap && hasSkipRefillSigil(ownedSigils) && (isMilestone || state.wave >= 11)) {
    return true;
  }
  return false;
}

function chooseBotSolve(problem, botRng) {
  const isCorrect = botRng.next() < 0.85;
  if (isCorrect) {
    const z = sampleStandardNormal(botRng);
    const ratio = 1 / (1 + Math.exp(-(SOLVE_LOGIT_MU + SOLVE_LOGIT_SIGMA * z)));
    const elapsedRatio = Math.max(0.02, Math.min(0.995, ratio));
    return {
      rawInput: problem.expectedRaw,
      elapsedSec: problem.timeLimitSec * elapsedRatio,
      timedOut: false,
    };
  }

  const isBacklash = botRng.next() < 0.2;
  const wrongInput = problem.expectedRaw === '9999' ? '9998' : '9999';
  const elapsedRatio = isBacklash
    ? 0.905 + botRng.next() * 0.085
    : 0.22 + botRng.next() * 0.64;
  return {
    rawInput: wrongInput,
    elapsedSec: problem.timeLimitSec * elapsedRatio,
    timedOut: false,
  };
}

function getStageBucket(wave) {
  if (wave <= 10) return 's1';
  if (wave <= 20) return 's2';
  return 's3';
}

function simulateRunForClass(classDef, seed, telemetry) {
  const runRng = new SeededRng(seed);
  let ownedSigils = {};
  let remainingRedraws = BASE_REDRAWS_PER_RUN;
  let verbs = createInitialRunVerbs();

  const initialHero = buildHeroFromLoadout({
    classId: classDef.id,
    ownedSigils: {},
    relicIds: [],
    edictIds: [],
  }).combatant;

  let state = createBattleState({
    phase: 'INTRO',
    realm: REALM,
    difficulty: DIFFICULTY,
    wave: 1,
    isEndless: false,
    rngSeed: runRng.nextInt(1, 0x7fffffff),
    edictIds: [],
    player: initialHero,
    enemy: createWaveEnemyStub(1, REALM, runRng),
    activeVerbs: { rerolls: verbs.rerolls, skips: verbs.skips },
  });
  state = dispatch(state, { type: 'ADVANCE_INTRO' }).nextState;

  const turnsByRank = {
    REGULAR: [],
    TITAN: [],
    CHAMPION: [],
    PINNACLE: [],
  };
  const stageRegularTotal = { s1: [], s2: [], s3: [] };
  const stageRegularPlayer = { s1: [], s2: [], s3: [] };
  let highestWaveCleared = 0;

  for (let wave = 1; wave <= 30; wave += 1) {
    const rank = getEnemyRankForWave(wave);
    const botRng = new SeededRng((seed ^ (wave * 0x9e3779b1)) >>> 0);
    let safetySteps = 0;
    let waveTotalTurns = 0;
    let wavePlayerTurns = 0;

    while (
      state.phase !== 'REWARD_MODAL' &&
      state.phase !== 'OUTRO' &&
      waveTotalTurns < MAX_TURNS_PER_WAVE &&
      safetySteps < 2400
    ) {
      safetySteps += 1;
      switch (state.phase) {
        case 'CORRIDOR':
          state = dispatch(state, { type: 'COMPLETE_CORRIDOR' }).nextState;
          break;
        case 'NAMEPLATE':
          state = dispatch(state, { type: 'COMPLETE_NAMEPLATE', skipEnemyIntro: true }).nextState;
          break;
        case 'ENEMY_INTRO':
          state = dispatch(state, { type: 'COMPLETE_ENEMY_INTRO' }).nextState;
          break;
        case 'TURN_STEP':
          waveTotalTurns += 1;
          state = dispatch(state, { type: 'STEP_TURN' }).nextState;
          break;
        case 'DOT_TICK':
          state = dispatch(state, { type: 'RESOLVE_DOT_TICK' }).nextState;
          break;
        case 'WEAPON_SWAP':
          state = dispatch(state, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
          break;
        case 'PLAYER_TURN': {
          if (shouldBotUseReroll(state, verbs, ownedSigils)) {
            telemetry.rerollsUsed += 1;
            state = dispatch(state, { type: 'USE_REROLL' }).nextState;
            break;
          }
          wavePlayerTurns += 1;
          if (shouldBotUseSkip(state, verbs, ownedSigils)) {
            telemetry.skipsUsed += 1;
            state = dispatch(state, { type: 'USE_SKIP' }).nextState;
            break;
          }
          const solve = chooseBotSolve(state.activeProblem, botRng);
          const out = dispatch(state, {
            type: 'SUBMIT_SOLVE',
            rawInput: solve.rawInput,
            elapsedSec: solve.elapsedSec,
            timedOut: solve.timedOut,
          });
          state = out.nextState;
          const verdict = state.pendingResolution?.resolution.verdict;
          if (verdict) {
            telemetry.verdicts[verdict] = (telemetry.verdicts[verdict] ?? 0) + 1;
          }
          break;
        }
        case 'VERDICT_HOLD':
          state = dispatch(state, { type: 'COMPLETE_VERDICT_HOLD' }).nextState;
          break;
        case 'ACTION_CINEMATIC':
          state = dispatch(state, { type: 'COMPLETE_ACTION_CINEMATIC' }).nextState;
          break;
        case 'DEATH_COLLAPSE':
          state = dispatch(state, { type: 'COMPLETE_DEATH_COLLAPSE' }).nextState;
          break;
        default:
          safetySteps = 2400;
          break;
      }
    }

    turnsByRank[rank].push(waveTotalTurns);
    if (rank === 'REGULAR') {
      const bucket = getStageBucket(wave);
      stageRegularTotal[bucket].push(waveTotalTurns);
      stageRegularPlayer[bucket].push(wavePlayerTurns);
    }

    if (state.outcome !== 'VICTORY' || state.phase !== 'REWARD_MODAL') {
      return {
        wonRun: false,
        highestWaveCleared,
        turnsByRank,
        stageRegularTotal,
        stageRegularPlayer,
      };
    }

    highestWaveCleared = wave;
    if (wave === 30) {
      state = dispatch(state, { type: 'COMPLETE_REWARD_MODAL', concludeRun: true }).nextState;
      return {
        wonRun: true,
        highestWaveCleared,
        turnsByRank,
        stageRegularTotal,
        stageRegularPlayer,
      };
    }

    verbs = {
      ...verbs,
      rerolls: state.activeVerbs.rerolls,
      skips: state.activeVerbs.skips,
    };

    const heal = computeRoundClearHeal({
      currentHp: state.player.hp,
      maxHp: state.player.maxHp,
      clearedRank: rank,
      edictIds: state.edictIds,
    });
    let updatedPlayer = { ...state.player, hp: heal.hpAfter };

    const relicDrop = resolveMilestoneRelicDrop({
      realm: REALM,
      wave,
      ownedRelicIds: updatedPlayer.relicIds,
      keepRunningEndless: false,
    });
    if (relicDrop.grantedRelic) {
      updatedPlayer = {
        ...updatedPlayer,
        relicIds: [...updatedPlayer.relicIds, relicDrop.grantedRelic.id],
      };
    }

    let offer = rollSigilDraft({
      wave,
      isEndless: false,
      owned: ownedSigils,
      remainingRedraws,
      rng: runRng,
    });
    if (!offer.skippedEmptyPool && offer.cards.length > 0) {
      let choice = pickBestDraftCard(offer.cards, ownedSigils);
      if (choice.bestScore < 32 && offer.remainingRedraws > 0) {
        const redrawn = redrawSigilDraft(offer, ownedSigils, runRng);
        offer = redrawn.offer;
        remainingRedraws = offer.remainingRedraws;
        choice = pickBestDraftCard(offer.cards, ownedSigils);
      }

      const picked = applySigilPick(ownedSigils, choice.bestCard.id, remainingRedraws, verbs);
      ownedSigils = picked.owned;
      remainingRedraws = picked.remainingRedraws;
      verbs = picked.verbs;

      updatedPlayer = syncHeroWithOwnedSigils(updatedPlayer, classDef, ownedSigils, state.edictIds);
      updatedPlayer = applySigilPickupToCombatant(
        updatedPlayer,
        choice.bestCard.id,
        state.edictIds,
      ).hero;
    }

    verbs = applyWaveClearVerbRefills(verbs, ownedSigils, wave);
    state = {
      ...state,
      player: updatedPlayer,
      activeVerbs: { rerolls: verbs.rerolls, skips: verbs.skips },
    };

    const nextEnemy = createWaveEnemyStub(wave + 1, REALM, runRng);
    const useStairs = wave === 10 || wave === 20;
    if (useStairs) {
      state = dispatch(state, { type: 'COMPLETE_REWARD_MODAL', useStairs: true }).nextState;
      state = dispatch(state, { type: 'COMPLETE_STAIRS', nextEnemy }).nextState;
    } else {
      state = dispatch(state, { type: 'COMPLETE_REWARD_MODAL', nextEnemy }).nextState;
    }
  }

  return {
    wonRun: true,
    highestWaveCleared,
    turnsByRank,
    stageRegularTotal,
    stageRegularPlayer,
  };
}

function mean(values) {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function fmt(num, digits = 1) {
  return num.toFixed(digits);
}

function fmtPair(totalValues, playerValues) {
  if (totalValues.length === 0) return '-';
  return `${fmt(mean(totalValues), 1)}/${fmt(mean(playerValues), 1)}`;
}

function pad(str, width, right = false) {
  const s = String(str);
  return right ? s.padStart(width, ' ') : s.padEnd(width, ' ');
}

function main() {
  const runsPerClass = parseRunsArg();
  const rows = [];
  const allRegular = [];
  const allS1Tot = [];
  const allS1Ply = [];
  const allS2Tot = [];
  const allS2Ply = [];
  const allS3Tot = [];
  const allS3Ply = [];
  const allTitan = [];
  const allChampion = [];
  const allPinnacle = [];
  const telemetry = {
    rerollsUsed: 0,
    skipsUsed: 0,
    verdicts: { CRIT: 0, NORMAL: 0, GRAZE: 0, WHIFF: 0, BACKLASH: 0 },
  };

  for (let cIdx = 0; cIdx < ALL_CLASSES.length; cIdx += 1) {
    const cls = ALL_CLASSES[cIdx];
    let wins = 0;
    const waves = [];
    const reg = [];
    const s1Tot = [];
    const s1Ply = [];
    const s2Tot = [];
    const s2Ply = [];
    const s3Tot = [];
    const s3Ply = [];
    const tit = [];
    const cha = [];
    const pin = [];

    for (let r = 0; r < runsPerClass; r += 1) {
      const seed = (0x20260001 + cIdx * 9973 + r * 7919) >>> 0;
      const result = simulateRunForClass(cls, seed, telemetry);
      if (result.wonRun) wins += 1;
      waves.push(result.highestWaveCleared);
      reg.push(...result.turnsByRank.REGULAR);
      s1Tot.push(...result.stageRegularTotal.s1);
      s1Ply.push(...result.stageRegularPlayer.s1);
      s2Tot.push(...result.stageRegularTotal.s2);
      s2Ply.push(...result.stageRegularPlayer.s2);
      s3Tot.push(...result.stageRegularTotal.s3);
      s3Ply.push(...result.stageRegularPlayer.s3);
      tit.push(...result.turnsByRank.TITAN);
      cha.push(...result.turnsByRank.CHAMPION);
      pin.push(...result.turnsByRank.PINNACLE);
    }

    allRegular.push(...reg);
    allS1Tot.push(...s1Tot);
    allS1Ply.push(...s1Ply);
    allS2Tot.push(...s2Tot);
    allS2Ply.push(...s2Ply);
    allS3Tot.push(...s3Tot);
    allS3Ply.push(...s3Ply);
    allTitan.push(...tit);
    allChampion.push(...cha);
    allPinnacle.push(...pin);

    const milestoneTurns = [...tit, ...cha, ...pin];
    rows.push({
      name: cls.name,
      tier: cls.tier,
      winRate: (wins / runsPerClass) * 100,
      avgWave: mean(waves),
      s1Pair: fmtPair(s1Tot, s1Ply),
      s2Pair: fmtPair(s2Tot, s2Ply),
      s3Pair: fmtPair(s3Tot, s3Ply),
      regAvg: mean(reg),
      titanAvg: mean(tit),
      champAvg: mean(cha),
      pinnacleAvg: mean(pin),
      milestoneAvg: mean(milestoneTurns),
    });
  }

  const totalCorrect =
    telemetry.verdicts.CRIT + telemetry.verdicts.NORMAL + telemetry.verdicts.GRAZE;
  const totalSolves =
    totalCorrect + telemetry.verdicts.WHIFF + telemetry.verdicts.BACKLASH;
  const accPct = totalSolves > 0 ? (totalCorrect / totalSolves) * 100 : 0;
  const critShare = totalCorrect > 0 ? (telemetry.verdicts.CRIT / totalCorrect) * 100 : 0;
  const normShare = totalCorrect > 0 ? (telemetry.verdicts.NORMAL / totalCorrect) * 100 : 0;
  const grazeShare = totalCorrect > 0 ? (telemetry.verdicts.GRAZE / totalCorrect) * 100 : 0;

  const sep =
    '----------------------------------------------------------------------------------------------------------------------------------';
  console.log(
    `\n[sim:balance] Honest Continuous Medium Bot (obs ${fmt(accPct, 1)}% acc: ${fmt(critShare, 1)}% Crit / ${fmt(normShare, 1)}% Normal / ${fmt(grazeShare, 1)}% Graze) | ${runsPerClass} runs/class | 15 classes | Rerolls: ${telemetry.rerollsUsed}, Skips: ${telemetry.skipsUsed}`,
  );
  console.log(sep);
  console.log(
    `${pad('Class', 22)} | ${pad('Tier', 6)} | ${pad('Win%', 6, true)} | ${pad('Wave', 5, true)} | ${pad('S1(T/P)', 9, true)} | ${pad('S2(T/P)', 9, true)} | ${pad('S3(T/P)', 9, true)} | ${pad('Reg', 5, true)} | ${pad('Titan', 6, true)} | ${pad('Champ', 6, true)} | ${pad('Pinn', 6, true)} | ${pad('Mile', 6, true)}`,
  );
  console.log(sep);

  for (const row of rows) {
    console.log(
      `${pad(row.name, 22)} | ${pad(row.tier, 6)} | ${pad(`${fmt(row.winRate, 0)}%`, 6, true)} | ${pad(fmt(row.avgWave, 1), 5, true)} | ${pad(row.s1Pair, 9, true)} | ${pad(row.s2Pair, 9, true)} | ${pad(row.s3Pair, 9, true)} | ${pad(fmt(row.regAvg, 1), 5, true)} | ${pad(row.titanAvg > 0 ? fmt(row.titanAvg, 1) : '-', 6, true)} | ${pad(row.champAvg > 0 ? fmt(row.champAvg, 1) : '-', 6, true)} | ${pad(row.pinnacleAvg > 0 ? fmt(row.pinnacleAvg, 1) : '-', 6, true)} | ${pad(row.milestoneAvg > 0 ? fmt(row.milestoneAvg, 1) : '-', 6, true)}`,
    );
  }

  const aggReg = mean(allRegular);
  const aggTitan = mean(allTitan);
  const aggChamp = mean(allChampion);
  const aggPinn = mean(allPinnacle);
  const aggMile = mean([...allTitan, ...allChampion, ...allPinnacle]);
  const aggWin = mean(rows.map((r) => r.winRate));

  console.log(sep);
  console.log(
    `${pad('OVERALL AVERAGE', 22)} | ${pad('ALL', 6)} | ${pad(`${fmt(aggWin, 1)}%`, 6, true)} | ${pad(fmt(mean(rows.map((r) => r.avgWave)), 1), 5, true)} | ${pad(fmtPair(allS1Tot, allS1Ply), 9, true)} | ${pad(fmtPair(allS2Tot, allS2Ply), 9, true)} | ${pad(fmtPair(allS3Tot, allS3Ply), 9, true)} | ${pad(fmt(aggReg, 1), 5, true)} | ${pad(fmt(aggTitan, 1), 6, true)} | ${pad(fmt(aggChamp, 1), 6, true)} | ${pad(fmt(aggPinn, 1), 6, true)} | ${pad(fmt(aggMile, 1), 6, true)}`,
  );
  console.log(sep);

  const regularOk = aggReg >= 5.0;
  const milestoneOk = aggMile >= 20.0 && aggMile <= 50.0;
  const titanOk = aggTitan >= 20.0 && aggTitan <= 30.0;
  const champOk = aggChamp >= 28.0 && aggChamp <= 42.0;
  const pinnOk = aggPinn === 0 || (aggPinn >= 38.0 && aggPinn <= 50.0);

  console.log(
    `[sim:balance] Gates: Regular >= 5 (${fmt(aggReg, 1)} -> ${regularOk ? 'PASS' : 'FAIL'}), Titan 20-30 (${fmt(aggTitan, 1)} -> ${titanOk ? 'PASS' : 'FAIL'}), Champ 28-42 (${fmt(aggChamp, 1)} -> ${champOk ? 'PASS' : 'FAIL'}), Pinn 38-50 (${fmt(aggPinn, 1)} -> ${pinnOk ? 'PASS' : 'FAIL'}), Mile 20-50 (${fmt(aggMile, 1)} -> ${milestoneOk ? 'PASS' : 'FAIL'})\n`,
  );

  if (!regularOk || !milestoneOk || !titanOk || !champOk || !pinnOk) {
    process.exitCode = 1;
  }
}

main();
