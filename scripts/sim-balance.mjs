import { createBattleState, dispatch } from '../src/core/combat/combat_engine.ts';
import { SeededRng } from '../src/core/rng.ts';
import {
  computeRoundClearHeal,
  resolveMilestoneRelicDrop,
} from '../src/core/progression/economy.ts';
import {
  BASE_REDRAWS_PER_RUN,
  applySigilPick,
  applyWaveClearVerbRefills,
  buildHeroFromLoadout,
  createInitialRunVerbs,
  getCovenantProgress,
  redrawSigilDraft,
  rollSigilDraft,
} from '../src/core/progression/sigil_draft.ts';
import { ALL_CLASSES } from '../src/data/classes.ts';
import {
  createWaveEnemyStub,
  getEnemyRankForWave,
} from '../src/data/enemies/scaling_curves.ts';
import { COVENANT_SETS_BY_ID } from '../src/data/sigils.ts';

const DEFAULT_RUNS_PER_CLASS = 10;
const MAX_TURNS_PER_WAVE = 160;
const REALM = 'OVERWORLD';
const DIFFICULTY = 'MEDIUM';

function parseRunsArg() {
  const arg = process.argv.find((a) => a.startsWith('--runs='));
  if (!arg) return DEFAULT_RUNS_PER_CLASS;
  const parsed = Number.parseInt(arg.slice('--runs='.length), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_RUNS_PER_CLASS;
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
  if (eff.spd) score += eff.spd * 2.1;
  if (eff.battleStartShield) score += eff.battleStartShield * 2.2;
  if (eff.battleStartAgility) score += eff.battleStartAgility * 9;
  if (eff.lifestealRatio) score += eff.lifestealRatio * 360;
  if (eff.critAdditiveDmg) score += eff.critAdditiveDmg * 210;
  if (eff.additiveDmg) score += eff.additiveDmg * 260;
  if (eff.regularAdditiveDmg) score += eff.regularAdditiveDmg * 120;
  if (eff.critBuffUnlock) score += 42;

  if (card.id === 'last_rites') score += 95;
  if (card.id === 'asymptote') score += 88;
  if (card.id === 'iron_scrutiny') score += 105;
  if (card.id === 'axiom_sight') score += 82;
  if (card.id === 'masters_cadence') score += 72;
  if (card.id === 'aegis_of_the_martyr') score += 78;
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

function chooseBotSolve(problem, botRng) {
  const isCorrect = botRng.next() < 0.85;
  if (isCorrect) {
    const qualityRoll = botRng.next();
    if (qualityRoll < 0.35) {
      return {
        rawInput: problem.expectedRaw,
        elapsedSec: problem.timeLimitSec * 0.18,
        timedOut: false,
      };
    }
    if (qualityRoll < 0.90) {
      return {
        rawInput: problem.expectedRaw,
        elapsedSec: problem.timeLimitSec * 0.52,
        timedOut: false,
      };
    }
    return {
      rawInput: problem.expectedRaw,
      elapsedSec: problem.timeLimitSec * 0.94,
      timedOut: false,
    };
  }

  const isBacklash = botRng.next() < 0.2;
  const wrongInput = problem.expectedRaw === '9999' ? '9998' : '9999';
  return {
    rawInput: wrongInput,
    elapsedSec: problem.timeLimitSec * (isBacklash ? 0.95 : 0.45),
    timedOut: false,
  };
}

function simulateSingleWave(hero, enemy, wave, verbs, waveSeed) {
  let state = createBattleState({
    phase: 'TURN_STEP',
    realm: REALM,
    difficulty: DIFFICULTY,
    wave,
    isEndless: wave > 30,
    rngSeed: waveSeed,
    edictIds: [],
    player: hero,
    enemy,
    activeVerbs: { rerolls: verbs.rerolls, skips: verbs.skips },
  });

  const botRng = new SeededRng((waveSeed ^ 0x51a7c3) >>> 0);
  let safetySteps = 0;
  let playerTurns = 0;

  while (state.outcome === 'ONGOING' && state.turnNumber < MAX_TURNS_PER_WAVE && safetySteps < 2000) {
    safetySteps += 1;
    switch (state.phase) {
      case 'TURN_STEP':
        state = dispatch(state, { type: 'STEP_TURN' }).nextState;
        break;
      case 'DOT_TICK':
        state = dispatch(state, { type: 'RESOLVE_DOT_TICK' }).nextState;
        break;
      case 'WEAPON_SWAP':
        state = dispatch(state, { type: 'RESOLVE_WEAPON_SWAP' }).nextState;
        break;
      case 'PLAYER_TURN': {
        playerTurns += 1;
        const solve = chooseBotSolve(state.activeProblem, botRng);
        state = dispatch(state, {
          type: 'SUBMIT_SOLVE',
          rawInput: solve.rawInput,
          elapsedSec: solve.elapsedSec,
          timedOut: solve.timedOut,
        }).nextState;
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
        safetySteps = 2000;
        break;
    }
  }

  return {
    won: state.outcome === 'VICTORY',
    turns: state.turnNumber,
    playerTurns,
    hpAfter: state.player.hp,
    lastRitesSpent:
      hero.lastRitesCharges > 0 && state.player.lastRitesCharges === 0,
    verbsAfter: state.activeVerbs,
  };
}

function simulateRunForClass(classDef, seed) {
  const runRng = new SeededRng(seed);
  let ownedSigils = {};
  let relicIds = [];
  let remainingRedraws = BASE_REDRAWS_PER_RUN;
  let verbs = createInitialRunVerbs();
  let lastRitesSpent = false;
  let currentHp = classDef.stats.hp;

  const turnsByRank = {
    REGULAR: [],
    TITAN: [],
    CHAMPION: [],
    PINNACLE: [],
  };
  let highestWaveCleared = 0;

  for (let wave = 1; wave <= 30; wave += 1) {
    const rank = getEnemyRankForWave(wave);
    const build = buildHeroFromLoadout({
      classId: classDef.id,
      ownedSigils,
      relicIds,
      edictIds: [],
      currentHp,
      lastRitesSpent,
    });
    const enemy = createWaveEnemyStub(wave, REALM, runRng);
    const waveResult = simulateSingleWave(
      build.combatant,
      enemy,
      wave,
      verbs,
      runRng.nextInt(1, 0x7fffffff),
    );

    if (waveResult.lastRitesSpent) lastRitesSpent = true;
    turnsByRank[rank].push(waveResult.turns);

    if (!waveResult.won) {
      return {
        wonRun: false,
        highestWaveCleared,
        turnsByRank,
      };
    }

    highestWaveCleared = wave;
    verbs = {
      ...verbs,
      rerolls: waveResult.verbsAfter.rerolls,
      skips: waveResult.verbsAfter.skips,
    };

    const heal = computeRoundClearHeal({
      currentHp: waveResult.hpAfter,
      maxHp: build.combatant.maxHp,
      clearedRank: rank,
      edictIds: [],
      flatBonusHeal: build.waveClearBonusHeal,
    });
    currentHp = heal.hpAfter;

    const relicDrop = resolveMilestoneRelicDrop({
      realm: REALM,
      wave,
      ownedRelicIds: relicIds,
      keepRunningEndless: false,
    });
    if (relicDrop.grantedRelic) {
      relicIds = [...relicIds, relicDrop.grantedRelic.id];
    }

    if (wave < 30) {
      let offer = rollSigilDraft({
        wave,
        isEndless: false,
        owned: ownedSigils,
        remainingRedraws,
        rng: runRng,
      });

      if (!offer.skippedEmptyPool && offer.cards.length > 0) {
        let bestCard = offer.cards[0];
        let bestScore = scoreSigilCard(bestCard, ownedSigils);
        for (const card of offer.cards.slice(1)) {
          const s = scoreSigilCard(card, ownedSigils);
          if (s > bestScore) {
            bestScore = s;
            bestCard = card;
          }
        }

        if (bestScore < 32 && offer.remainingRedraws > 0) {
          const redrawn = redrawSigilDraft(offer, ownedSigils, runRng);
          offer = redrawn.offer;
          remainingRedraws = offer.remainingRedraws;
          bestCard = offer.cards[0];
          bestScore = scoreSigilCard(bestCard, ownedSigils);
          for (const card of offer.cards.slice(1)) {
            const s = scoreSigilCard(card, ownedSigils);
            if (s > bestScore) {
              bestScore = s;
              bestCard = card;
            }
          }
        }

        const picked = applySigilPick(ownedSigils, bestCard.id, remainingRedraws, verbs);
        ownedSigils = picked.owned;
        remainingRedraws = picked.remainingRedraws;
        verbs = picked.verbs;
        if (picked.picked.effect.healOnPickup) {
          currentHp += picked.picked.effect.healOnPickup;
        }
        if (picked.picked.effect.maxHp) {
          currentHp += picked.picked.effect.maxHp;
        }
      }

      verbs = applyWaveClearVerbRefills(verbs, ownedSigils, wave);
    }
  }

  return {
    wonRun: true,
    highestWaveCleared,
    turnsByRank,
  };
}

function mean(values) {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function fmt(num, digits = 1) {
  return num.toFixed(digits);
}

function pad(str, width, right = false) {
  const s = String(str);
  return right ? s.padStart(width, ' ') : s.padEnd(width, ' ');
}

function main() {
  const runsPerClass = parseRunsArg();
  const rows = [];
  const allRegular = [];
  const allTitan = [];
  const allChampion = [];
  const allPinnacle = [];

  for (let cIdx = 0; cIdx < ALL_CLASSES.length; cIdx += 1) {
    const cls = ALL_CLASSES[cIdx];
    let wins = 0;
    const waves = [];
    const reg = [];
    const tit = [];
    const cha = [];
    const pin = [];

    for (let r = 0; r < runsPerClass; r += 1) {
      const seed = (0x20260001 + cIdx * 9973 + r * 7919) >>> 0;
      const result = simulateRunForClass(cls, seed);
      if (result.wonRun) wins += 1;
      waves.push(result.highestWaveCleared);
      reg.push(...result.turnsByRank.REGULAR);
      tit.push(...result.turnsByRank.TITAN);
      cha.push(...result.turnsByRank.CHAMPION);
      pin.push(...result.turnsByRank.PINNACLE);
    }

    allRegular.push(...reg);
    allTitan.push(...tit);
    allChampion.push(...cha);
    allPinnacle.push(...pin);

    const milestoneTurns = [...tit, ...cha, ...pin];
    rows.push({
      name: cls.name,
      tier: cls.tier,
      winRate: (wins / runsPerClass) * 100,
      avgWave: mean(waves),
      regAvg: mean(reg),
      titanAvg: mean(tit),
      champAvg: mean(cha),
      pinnacleAvg: mean(pin),
      milestoneAvg: mean(milestoneTurns),
    });
  }

  console.log(
    `\n[sim:balance] Medium Bot (85% acc: 35% Crit / 55% Normal / 10% Graze) | ${runsPerClass} runs/class | 15 classes`,
  );
  console.log(
    '----------------------------------------------------------------------------------------------------',
  );
  console.log(
    `${pad('Class', 22)} | ${pad('Tier', 6)} | ${pad('Win%', 6, true)} | ${pad('Wave', 5, true)} | ${pad('Reg', 5, true)} | ${pad('Titan', 6, true)} | ${pad('Champ', 6, true)} | ${pad('Pinn', 6, true)} | ${pad('Mile', 6, true)}`,
  );
  console.log(
    '----------------------------------------------------------------------------------------------------',
  );

  for (const row of rows) {
    console.log(
      `${pad(row.name, 22)} | ${pad(row.tier, 6)} | ${pad(`${fmt(row.winRate, 0)}%`, 6, true)} | ${pad(fmt(row.avgWave, 1), 5, true)} | ${pad(fmt(row.regAvg, 1), 5, true)} | ${pad(row.titanAvg > 0 ? fmt(row.titanAvg, 1) : '-', 6, true)} | ${pad(row.champAvg > 0 ? fmt(row.champAvg, 1) : '-', 6, true)} | ${pad(row.pinnacleAvg > 0 ? fmt(row.pinnacleAvg, 1) : '-', 6, true)} | ${pad(row.milestoneAvg > 0 ? fmt(row.milestoneAvg, 1) : '-', 6, true)}`,
    );
  }

  const aggReg = mean(allRegular);
  const aggTitan = mean(allTitan);
  const aggChamp = mean(allChampion);
  const aggPinn = mean(allPinnacle);
  const aggMile = mean([...allTitan, ...allChampion, ...allPinnacle]);
  const aggWin = mean(rows.map((r) => r.winRate));

  console.log(
    '----------------------------------------------------------------------------------------------------',
  );
  console.log(
    `${pad('OVERALL AVERAGE', 22)} | ${pad('ALL', 6)} | ${pad(`${fmt(aggWin, 1)}%`, 6, true)} | ${pad(fmt(mean(rows.map((r) => r.avgWave)), 1), 5, true)} | ${pad(fmt(aggReg, 1), 5, true)} | ${pad(fmt(aggTitan, 1), 6, true)} | ${pad(fmt(aggChamp, 1), 6, true)} | ${pad(fmt(aggPinn, 1), 6, true)} | ${pad(fmt(aggMile, 1), 6, true)}`,
  );
  console.log(
    '----------------------------------------------------------------------------------------------------',
  );

  const regularOk = aggReg >= 5.0;
  const milestoneOk = aggMile >= 20.0 && aggMile <= 50.0;
  const titanOk = aggTitan >= 20.0 && aggTitan <= 50.0;
  const champOk = aggChamp >= 20.0 && aggChamp <= 50.0;
  const pinnOk = aggPinn === 0 || (aggPinn >= 20.0 && aggPinn <= 50.0);

  console.log(
    `[sim:balance] Gates: Regular >= 5 (${fmt(aggReg, 1)} -> ${regularOk ? 'PASS' : 'FAIL'}), Milestones 20-50 (Overall ${fmt(aggMile, 1)}, Titan ${fmt(aggTitan, 1)}, Champ ${fmt(aggChamp, 1)}, Pinn ${fmt(aggPinn, 1)} -> ${milestoneOk && titanOk && champOk && pinnOk ? 'PASS' : 'FAIL'})\n`,
  );

  if (!regularOk || !milestoneOk || !titanOk || !champOk || !pinnOk) {
    process.exitCode = 1;
  }
}

main();
