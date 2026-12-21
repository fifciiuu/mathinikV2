import fs from 'node:fs';
import path from 'node:path';
import {
  renderBattleFsmMermaid,
  verifyFsmIntegrity,
} from '../src/core/combat/fsm.ts';

const ROOT = process.cwd();
const OUTPUT_PATH = path.join(ROOT, 'docs', 'battle_fsm.mmd');

function normalizeNewlines(text) {
  return text.replace(/\r\n/g, '\n');
}

function main() {
  const checkOnly = process.argv.includes('--check');
  const integrity = verifyFsmIntegrity();

  if (!integrity.valid) {
    console.error('[fsm-chart] Battle FSM integrity check FAILED:');
    if (integrity.unreachableStates.length > 0) {
      console.error(
        `  Unreachable states: ${integrity.unreachableStates.join(', ')}`,
      );
    }
    if (integrity.deadEndStates.length > 0) {
      console.error(
        `  Dead-end states (cannot reach OUTRO): ${integrity.deadEndStates.join(', ')}`,
      );
    }
    if (integrity.brokenSpineEdges.length > 0) {
      console.error(
        `  Broken canonical spine edges: ${integrity.brokenSpineEdges.join(', ')}`,
      );
    }
    process.exit(1);
  }

  const expected = normalizeNewlines(renderBattleFsmMermaid());

  if (checkOnly) {
    if (!fs.existsSync(OUTPUT_PATH)) {
      console.error(
        '[fsm-chart] Missing docs/battle_fsm.mmd. Run `node scripts/export-fsm-chart.mjs` to generate it.',
      );
      process.exit(1);
    }
    const current = normalizeNewlines(fs.readFileSync(OUTPUT_PATH, 'utf8'));
    if (current !== expected) {
      console.error(
        '[fsm-chart] docs/battle_fsm.mmd is out of sync with BATTLE_FSM_TRANSITIONS.',
      );
      process.exit(1);
    }
    console.log('[fsm-chart] OK — docs/battle_fsm.mmd matches BATTLE_FSM_TRANSITIONS.');
    return;
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, expected, 'utf8');
  console.log('[fsm-chart] Generated docs/battle_fsm.mmd.');
}

main();
