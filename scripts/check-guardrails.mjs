import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { API } from 'typescript/unstable/sync';
import {
  checkSourceFileAst,
  checkTextSurface,
  toPosixRel,
} from './guardrail_rules.mjs';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const ALLOWED_ROOT_MD = new Set([
  'MATHINIK_V2_SPEC.md',
  'PRODUCT.md',
  'DESIGN.md',
  'README.md',
]);

const violations = [];

function report(rule, relFile, line, col, detail, fix) {
  violations.push({ rule, relFile, line, col, detail, fix });
}

function collectFiles(dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, results);
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function checkUnsolicitedMarkdown() {
  for (const entry of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      if (!ALLOWED_ROOT_MD.has(entry.name)) {
        report(
          'NO_UNSOLICITED_MARKDOWN',
          entry.name,
          1,
          1,
          `Unsolicited root markdown file "${entry.name}".`,
          'Move design/reference notes into docs/ or remove the file. Allowed root docs: MATHINIK_V2_SPEC.md, PRODUCT.md, DESIGN.md, README.md.',
        );
      }
    }
  }

  for (const sub of ['src', 'scripts', 'public', 'tests']) {
    const dir = path.join(ROOT, sub);
    for (const file of collectFiles(dir)) {
      if (file.toLowerCase().endsWith('.md')) {
        report(
          'NO_UNSOLICITED_MARKDOWN',
          toPosixRel(ROOT, file),
          1,
          1,
          `Unsolicited markdown file inside ${sub}/.`,
          'Never create unsolicited .md files outside docs/.',
        );
      }
    }
  }
}

function checkFsmChartParity() {
  const fsmFile = path.join(ROOT, 'src', 'core', 'combat', 'fsm.ts');
  if (!fs.existsSync(fsmFile)) {
    return 'skipped (src/core/combat/fsm.ts not yet implemented)';
  }
  const exporter = path.join(ROOT, 'scripts', 'export-fsm-chart.mjs');
  if (!fs.existsSync(exporter)) {
    report(
      'FSM_CHART_PARITY',
      'scripts/export-fsm-chart.mjs',
      1,
      1,
      'src/core/combat/fsm.ts exists, but scripts/export-fsm-chart.mjs is missing.',
      'Implement scripts/export-fsm-chart.mjs and generate docs/battle_fsm.mmd from BATTLE_FSM_TRANSITIONS.',
    );
    return 'failed';
  }
  const result = spawnSync(process.execPath, [exporter, '--check'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    report(
      'FSM_CHART_PARITY',
      'docs/battle_fsm.mmd',
      1,
      1,
      (result.stderr || result.stdout || 'docs/battle_fsm.mmd is out of sync with BATTLE_FSM_TRANSITIONS.').trim(),
      'Run `node scripts/export-fsm-chart.mjs` to regenerate docs/battle_fsm.mmd.',
    );
    return 'failed';
  }
  return 'ok';
}

function main() {
  checkUnsolicitedMarkdown();

  const indexHtml = path.join(ROOT, 'index.html');
  if (fs.existsSync(indexHtml)) {
    checkTextSurface(indexHtml, 'index.html', report);
  }

  const allSrcFiles = collectFiles(SRC_DIR);
  const tsFiles = [];
  for (const absFile of allSrcFiles) {
    const relPath = toPosixRel(ROOT, absFile);
    checkTextSurface(absFile, relPath, report);
    if (absFile.endsWith('.ts') || absFile.endsWith('.tsx')) {
      tsFiles.push(absFile);
    }
  }

  let parsedCount = 0;
  if (tsFiles.length > 0) {
    const api = new API({ cwd: ROOT });
    try {
      const snapshot = api.updateSnapshot({ openProject: 'tsconfig.json' });
      const project = snapshot.getProjects()[0];
      if (!project) {
        throw new Error('Failed to open tsconfig.json project via TypeScript compiler API.');
      }
      for (const absFile of tsFiles) {
        const sf = project.program.getSourceFile(absFile);
        if (!sf) {
          report(
            'TS_PROGRAM_COVERAGE',
            toPosixRel(ROOT, absFile),
            1,
            1,
            'TypeScript file under src/ is not included in tsconfig.json program.',
            'Ensure tsconfig.json includes all files under src/.',
          );
          continue;
        }
        parsedCount += 1;
        checkSourceFileAst(ROOT, sf, absFile, report);
      }
    } finally {
      api.close();
    }
  }

  const fsmStatus = checkFsmChartParity();

  if (violations.length > 0) {
    console.error(`\n[guardrails] FAILED with ${violations.length} violation(s):\n`);
    for (const v of violations) {
      console.error(`  [${v.rule}] ${v.relFile}:${v.line}:${v.col}`);
      console.error(`    Problem: ${v.detail}`);
      console.error(`    Fix:     ${v.fix}\n`);
    }
    process.exit(1);
  }

  console.log(
    `[guardrails] OK — inspected ${parsedCount} TypeScript AST file(s), ${allSrcFiles.length} src file(s), FSM chart: ${fsmStatus}.`,
  );
}

main();
