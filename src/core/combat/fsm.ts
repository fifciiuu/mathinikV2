import { BATTLE_FSM_STATES, type BattlePhase } from './combat_types.ts';

export { BATTLE_FSM_STATES, type BattlePhase };

export interface BattleFsmTransition {
  readonly from: BattlePhase;
  readonly to: BattlePhase;
  readonly trigger: string;
}

export const BATTLE_FSM_TRANSITIONS: readonly BattleFsmTransition[] = [
  {
    from: 'INTRO',
    to: 'CORRIDOR',
    trigger: 'intro_complete',
  },
  {
    from: 'CORRIDOR',
    to: 'NAMEPLATE',
    trigger: 'corridor_arrived',
  },
  {
    from: 'NAMEPLATE',
    to: 'ENEMY_INTRO',
    trigger: 'play_enemy_intro',
  },
  {
    from: 'NAMEPLATE',
    to: 'TURN_STEP',
    trigger: 'skip_seen_intro',
  },
  {
    from: 'ENEMY_INTRO',
    to: 'TURN_STEP',
    trigger: 'enemy_intro_complete',
  },
  {
    from: 'TURN_STEP',
    to: 'DOT_TICK',
    trigger: 'actor_ready',
  },
  {
    from: 'DOT_TICK',
    to: 'WEAPON_SWAP',
    trigger: 'hero_turn_alive',
  },
  {
    from: 'DOT_TICK',
    to: 'ACTION_CINEMATIC',
    trigger: 'pursuer_turn_alive',
  },
  {
    from: 'DOT_TICK',
    to: 'TURN_STEP',
    trigger: 'cc_or_stagger_skip',
  },
  {
    from: 'DOT_TICK',
    to: 'DEATH_COLLAPSE',
    trigger: 'lethal_dot_abort',
  },
  {
    from: 'WEAPON_SWAP',
    to: 'PLAYER_TURN',
    trigger: 'stance_locked',
  },
  {
    from: 'PLAYER_TURN',
    to: 'VERDICT_HOLD',
    trigger: 'solve_or_timeout',
  },
  {
    from: 'PLAYER_TURN',
    to: 'VERDICT_HOLD',
    trigger: 'skip_verb_used',
  },
  {
    from: 'VERDICT_HOLD',
    to: 'ACTION_CINEMATIC',
    trigger: 'verdict_hold_done',
  },
  {
    from: 'ACTION_CINEMATIC',
    to: 'TURN_STEP',
    trigger: 'both_alive',
  },
  {
    from: 'ACTION_CINEMATIC',
    to: 'DEATH_COLLAPSE',
    trigger: 'lethal_impact',
  },
  {
    from: 'DEATH_COLLAPSE',
    to: 'VICTORY_FLOURISH',
    trigger: 'enemy_defeated',
  },
  {
    from: 'DEATH_COLLAPSE',
    to: 'OUTRO',
    trigger: 'hero_fallen',
  },
  {
    from: 'VICTORY_FLOURISH',
    to: 'REWARD_MODAL',
    trigger: 'wave_cleared',
  },
  {
    from: 'VICTORY_FLOURISH',
    to: 'OUTRO',
    trigger: 'victory_outro',
  },
  {
    from: 'REWARD_MODAL',
    to: 'CORRIDOR',
    trigger: 'next_wave_corridor',
  },
  {
    from: 'REWARD_MODAL',
    to: 'STAIRS',
    trigger: 'stage_stairs_transition',
  },
  {
    from: 'REWARD_MODAL',
    to: 'OUTRO',
    trigger: 'escape_chosen',
  },
  {
    from: 'STAIRS',
    to: 'CORRIDOR',
    trigger: 'stairs_descended_or_ascended',
  },
  {
    from: 'STAIRS',
    to: 'OUTRO',
    trigger: 'final_escape_stairs',
  },
] as const;

const TRANSITION_LOOKUP: ReadonlyMap<
  BattlePhase,
  ReadonlySet<BattlePhase>
> = (() => {
  const map = new Map<BattlePhase, Set<BattlePhase>>();
  for (const state of BATTLE_FSM_STATES) {
    map.set(state, new Set<BattlePhase>());
  }
  for (const edge of BATTLE_FSM_TRANSITIONS) {
    map.get(edge.from)?.add(edge.to);
  }
  return map;
})();

export function canTransition(from: BattlePhase, to: BattlePhase): boolean {
  return TRANSITION_LOOKUP.get(from)?.has(to) ?? false;
}

function getValidTargets(from: BattlePhase): readonly BattlePhase[] {
  const targets = TRANSITION_LOOKUP.get(from);
  return targets ? [...targets] : [];
}

export class InvalidFsmTransitionError extends Error {
  readonly from: BattlePhase;
  readonly to: BattlePhase;

  constructor(from: BattlePhase, to: BattlePhase) {
    super(`Illegal Battle FSM transition: ${from} -> ${to}`);
    this.name = 'InvalidFsmTransitionError';
    this.from = from;
    this.to = to;
  }
}

export function assertTransition(
  from: BattlePhase,
  to: BattlePhase,
): BattlePhase {
  if (!canTransition(from, to)) {
    throw new InvalidFsmTransitionError(from, to);
  }
  return to;
}

export interface FsmIntegrityReport {
  readonly valid: boolean;
  readonly unreachableStates: readonly BattlePhase[];
  readonly deadEndStates: readonly BattlePhase[];
  readonly brokenSpineEdges: readonly string[];
}

export function verifyFsmIntegrity(): FsmIntegrityReport {
  const reachable = new Set<BattlePhase>(['INTRO']);
  const queue: BattlePhase[] = ['INTRO'];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const next of getValidTargets(curr)) {
      if (!reachable.has(next)) {
        reachable.add(next);
        queue.push(next);
      }
    }
  }

  const canReachOutro = new Set<BattlePhase>(['OUTRO']);
  let changed = true;
  while (changed) {
    changed = false;
    for (const edge of BATTLE_FSM_TRANSITIONS) {
      if (canReachOutro.has(edge.to) && !canReachOutro.has(edge.from)) {
        canReachOutro.add(edge.from);
        changed = true;
      }
    }
  }

  const unreachableStates = BATTLE_FSM_STATES.filter(
    (s) => !reachable.has(s),
  );
  const deadEndStates = BATTLE_FSM_STATES.filter(
    (s) => s !== 'OUTRO' && !canReachOutro.has(s),
  );

  const brokenSpineEdges: string[] = [];
  for (let i = 0; i < BATTLE_FSM_STATES.length - 1; i += 1) {
    const from = BATTLE_FSM_STATES[i]!;
    const to = BATTLE_FSM_STATES[i + 1]!;
    if (!canTransition(from, to)) {
      brokenSpineEdges.push(`${from} -> ${to}`);
    }
  }

  return {
    valid:
      unreachableStates.length === 0 &&
      deadEndStates.length === 0 &&
      brokenSpineEdges.length === 0,
    unreachableStates,
    deadEndStates,
    brokenSpineEdges,
  };
}

export function renderBattleFsmMermaid(): string {
  const lines: string[] = [
    'stateDiagram-v2',
    '  [*] --> INTRO',
  ];

  for (const edge of BATTLE_FSM_TRANSITIONS) {
    lines.push(`  ${edge.from} --> ${edge.to} : ${edge.trigger}`);
  }

  lines.push('  OUTRO --> [*]');
  return `${lines.join('\n')}\n`;
}
