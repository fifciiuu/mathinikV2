import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { API } from 'typescript/unstable/sync';
import {
  SyntaxKind,
  LanguageVariant,
  computeLineStarts,
  createScanner,
} from 'typescript/unstable/ast';
import * as is from 'typescript/unstable/ast/is';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const ALLOWED_ROOT_MD = new Set([
  'MATHINIK_V2_SPEC.md',
  'PRODUCT.md',
  'DESIGN.md',
  'README.md',
]);

const BANNED_CORE_IMPORT_PREFIXES = [
  'src/presentation/',
  'src/ui/',
  'src/storage/',
];
const BANNED_CORE_GLOBALS = new Set([
  'window',
  'document',
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
]);
const BANNED_TIMERS = new Set(['setTimeout', 'setInterval']);
const BANNED_HTML_PROPS = new Set([
  'innerHTML',
  'outerHTML',
  'insertAdjacentHTML',
]);
const BANNED_STORAGE = new Set(['localStorage', 'sessionStorage']);
const BANNED_AUDIO_GLOBALS = new Set(['AudioContext', 'webkitAudioContext']);
const BANNED_AUDIO_METHODS = new Set(['createOscillator', 'createBuffer']);
const GLOBAL_CONTAINERS = new Set(['window', 'globalThis', 'self']);

const EXCUSE_COMMENT_RE =
  /\b(TODO|FIXME|HACK|workaround|fine for now|previously used)\b/i;
const EMOJI_RE = /\p{Extended_Pictographic}/gu;
const HTML_TITLE_ATTR_RE = /<[a-zA-Z][^>]*\btitle\s*=/gi;
const FONT_CDN_RE = /fonts\.(googleapis|gstatic)\.com/gi;

const violations = [];

function toPosixRel(absPath) {
  return path.relative(ROOT, absPath).split(path.sep).join('/');
}

function posToLineCol(lineStarts, pos) {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lineStarts[mid] <= pos) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  const lineIdx = Math.max(0, low - 1);
  return {
    line: lineIdx + 1,
    col: pos - lineStarts[lineIdx] + 1,
  };
}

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
          toPosixRel(file),
          1,
          1,
          `Unsolicited markdown file inside ${sub}/.`,
          'Never create unsolicited .md files outside docs/.',
        );
      }
    }
  }
}

function checkTextSurface(absPath, relPath) {
  const text = fs.readFileSync(absPath, 'utf8');
  const lineStarts = computeLineStarts(text);

  EMOJI_RE.lastIndex = 0;
  let match;
  while ((match = EMOJI_RE.exec(text)) !== null) {
    const { line, col } = posToLineCol(lineStarts, match.index);
    report(
      'NO_RAW_EMOJI',
      relPath,
      line,
      col,
      `Raw Unicode emoji "${match[0]}" found.`,
      'Replace raw Unicode emojis with 32-bit pixel/SVG icons.',
    );
  }

  FONT_CDN_RE.lastIndex = 0;
  while ((match = FONT_CDN_RE.exec(text)) !== null) {
    const { line, col } = posToLineCol(lineStarts, match.index);
    report(
      'NO_EXTERNAL_FONT_CDN',
      relPath,
      line,
      col,
      `External font CDN URL "${match[0]}" found.`,
      'Bundle offline .woff2 fonts in public/fonts/ and load via local @font-face.',
    );
  }

  if (relPath === 'index.html' || relPath.endsWith('.html')) {
    HTML_TITLE_ATTR_RE.lastIndex = 0;
    while ((match = HTML_TITLE_ATTR_RE.exec(text)) !== null) {
      const { line, col } = posToLineCol(lineStarts, match.index);
      report(
        'NO_NATIVE_TITLE_ATTR',
        relPath,
        line,
        col,
        'Native HTML title="..." attribute found.',
        'Ban native title="..." tooltips; use aria-label and inline pills instead.',
      );
    }
  }
}

function isIdentifierValueReference(node) {
  const parent = node.parent;
  if (!parent) return true;

  if (is.isPropertyAccessExpression(parent) && parent.name === node) {
    return false;
  }
  if (is.isPropertyAssignment(parent) && parent.name === node) {
    return false;
  }
  if (is.isMethodDeclaration(parent) && parent.name === node) {
    return false;
  }
  if (is.isPropertyDeclaration(parent) && parent.name === node) {
    return false;
  }
  if (parent.kind === SyntaxKind.PropertySignature && parent.name === node) {
    return false;
  }
  if (is.isMethodSignatureDeclaration(parent) && parent.name === node) {
    return false;
  }
  if (is.isGetAccessorDeclaration(parent) && parent.name === node) {
    return false;
  }
  if (is.isSetAccessorDeclaration(parent) && parent.name === node) {
    return false;
  }
  if (is.isParameterDeclaration(parent) && parent.name === node) {
    return false;
  }
  if (is.isVariableDeclaration(parent) && parent.name === node) {
    return false;
  }
  if (is.isFunctionDeclaration(parent) && parent.name === node) {
    return false;
  }
  if (is.isClassDeclaration(parent) && parent.name === node) {
    return false;
  }
  if (is.isInterfaceDeclaration(parent) && parent.name === node) {
    return false;
  }
  if (is.isTypeAliasDeclaration(parent) && parent.name === node) {
    return false;
  }
  if (is.isTypeParameterDeclaration(parent) && parent.name === node) {
    return false;
  }
  if (is.isEnumDeclaration(parent) && parent.name === node) {
    return false;
  }
  if (is.isEnumMember(parent) && parent.name === node) {
    return false;
  }
  if (is.isTypeReferenceNode(parent) && parent.typeName === node) {
    return false;
  }
  if (is.isQualifiedName(parent)) {
    return false;
  }
  if (is.isImportClause(parent) || is.isImportSpecifier(parent) || is.isNamespaceImport(parent)) {
    return false;
  }
  if (is.isExportSpecifier(parent)) {
    return false;
  }
  if (is.isBindingElement(parent) && (parent.name === node || parent.propertyName === node)) {
    return false;
  }
  if (is.isLabeledStatement(parent) && parent.label === node) {
    return false;
  }
  if ((is.isBreakStatement(parent) || is.isContinueStatement(parent)) && parent.label === node) {
    return false;
  }
  return true;
}

function getMemberName(node) {
  if (is.isPropertyAccessExpression(node)) {
    return node.name.text;
  }
  if (
    is.isElementAccessExpression(node) &&
    node.argumentExpression &&
    (is.isStringLiteral(node.argumentExpression) ||
      is.isNoSubstitutionTemplateLiteral(node.argumentExpression))
  ) {
    return node.argumentExpression.text;
  }
  return null;
}

function getStaticStringLiteral(node) {
  if (
    is.isStringLiteral(node) ||
    is.isNoSubstitutionTemplateLiteral(node)
  ) {
    return node.text;
  }
  return null;
}

function findEnclosingPlayMethodName(node) {
  let curr = node.parent;
  while (curr) {
    if (
      (is.isMethodDeclaration(curr) || is.isFunctionDeclaration(curr)) &&
      curr.name &&
      is.isIdentifier(curr.name) &&
      /^play/i.test(curr.name.text)
    ) {
      return curr.name.text;
    }
    if (is.isArrowFunction(curr) || is.isFunctionExpression(curr)) {
      const p = curr.parent;
      if (
        p &&
        (is.isVariableDeclaration(p) ||
          is.isPropertyAssignment(p) ||
          is.isPropertyDeclaration(p)) &&
        p.name &&
        is.isIdentifier(p.name) &&
        /^play/i.test(p.name.text)
      ) {
        return p.name.text;
      }
    }
    curr = curr.parent;
  }
  return null;
}

function checkCoreImportSpecifier(specifierText, absFile, relPath, lineStarts, pos) {
  let resolvedRel = null;
  if (specifierText.startsWith('.')) {
    const absTarget = path.resolve(path.dirname(absFile), specifierText);
    resolvedRel = toPosixRel(absTarget);
  } else if (specifierText.startsWith('src/')) {
    resolvedRel = specifierText;
  } else if (specifierText.startsWith('/src/')) {
    resolvedRel = specifierText.slice(1);
  }

  if (!resolvedRel) return;

  for (const bannedPrefix of BANNED_CORE_IMPORT_PREFIXES) {
    if (
      resolvedRel === bannedPrefix.slice(0, -1) ||
      resolvedRel.startsWith(bannedPrefix)
    ) {
      const { line, col } = posToLineCol(lineStarts, pos);
      report(
        'CORE_LAYER_IMPORT',
        relPath,
        line,
        col,
        `Core module imports forbidden layer "${specifierText}" (${resolvedRel}).`,
        'Keep src/core/ 100% pure TypeScript. Emit a CombatEvent or pass a pure interface instead of importing presentation, ui, or storage.',
      );
    }
  }
}

function checkCommentsViaScanner(text, relPath, lineStarts) {
  const scanner = createScanner(false, LanguageVariant.Standard, text);
  while (scanner.scan() !== SyntaxKind.EndOfFile) {
    const token = scanner.getToken();
    if (
      token === SyntaxKind.SingleLineCommentTrivia ||
      token === SyntaxKind.MultiLineCommentTrivia
    ) {
      const commentText = scanner.getTokenText();
      const match = EXCUSE_COMMENT_RE.exec(commentText);
      if (match) {
        const { line, col } = posToLineCol(
          lineStarts,
          scanner.getTokenStart() + match.index,
        );
        report(
          'NO_EXCUSE_COMMENTS',
          relPath,
          line,
          col,
          `Banned excuse/changelog marker "${match[0]}" in comment.`,
          'Remove excuse/changelog comments (99% comment ban); fix the root cause or encode invariants as Vitest/fast-check tests.',
        );
      }
    }
  }
}

function checkSourceFileAst(sf, absFile) {
  const relPath = toPosixRel(absFile);
  const text = sf.text;
  const lineStarts = computeLineStarts(text);
  const isCore = relPath.startsWith('src/core/');
  const isPresentation = relPath.startsWith('src/presentation/');
  const isAudioDir = relPath.startsWith('src/presentation/audio/');
  const isUiDir = relPath.startsWith('src/ui/');

  checkCommentsViaScanner(text, relPath, lineStarts);

  function visit(node) {
    const nodeStart = node.pos;

    if (isCore) {
      if (
        (is.isImportDeclaration(node) || is.isExportDeclaration(node)) &&
        node.moduleSpecifier
      ) {
        const spec = getStaticStringLiteral(node.moduleSpecifier);
        if (spec) {
          checkCoreImportSpecifier(
            spec,
            absFile,
            relPath,
            lineStarts,
            node.moduleSpecifier.pos,
          );
        }
      }
      if (
        is.isCallExpression(node) &&
        node.expression.kind === SyntaxKind.ImportKeyword &&
        node.arguments.length > 0
      ) {
        const spec = getStaticStringLiteral(node.arguments[0]);
        if (spec) {
          checkCoreImportSpecifier(
            spec,
            absFile,
            relPath,
            lineStarts,
            node.arguments[0].pos,
          );
        }
      }
    }

    if (is.isIdentifier(node) && isIdentifierValueReference(node)) {
      const name = node.text;
      if (isCore && BANNED_CORE_GLOBALS.has(name)) {
        const { line, col } = posToLineCol(lineStarts, nodeStart);
        report(
          'CORE_IMPURE_GLOBAL',
          relPath,
          line,
          col,
          `Impure global "${name}" referenced inside src/core/.`,
          'Use SeededRng, pure clock.step(nowMs), or emit a CombatEvent.',
        );
      } else if (BANNED_TIMERS.has(name)) {
        const { line, col } = posToLineCol(lineStarts, nodeStart);
        report(
          'NO_RAW_TIMERS',
          relPath,
          line,
          col,
          `Raw timer "${name}" referenced in product code.`,
          'Schedule through MasterClock or ActionScript.',
        );
      }

      if (BANNED_STORAGE.has(name)) {
        const { line, col } = posToLineCol(lineStarts, nodeStart);
        report(
          'NO_WEB_STORAGE',
          relPath,
          line,
          col,
          `Direct Web Storage "${name}" referenced.`,
          'Persist exclusively through SaveService.',
        );
      }

      if (!isAudioDir && BANNED_AUDIO_GLOBALS.has(name)) {
        const { line, col } = posToLineCol(lineStarts, nodeStart);
        report(
          'AUDIO_API_CONFINEMENT',
          relPath,
          line,
          col,
          `Direct "${name}" referenced outside src/presentation/audio/.`,
          'Route SFX through AudioDirector or plinkfx.',
        );
      }
    }

    const memberName = getMemberName(node);
    if (memberName !== null) {
      const targetExpr = node.expression;
      const targetId = is.isIdentifier(targetExpr) ? targetExpr.text : null;

      if (isCore && targetId === 'Math' && memberName === 'random') {
        const { line, col } = posToLineCol(lineStarts, nodeStart);
        report(
          'CORE_IMPURE_GLOBAL',
          relPath,
          line,
          col,
          'Math.random() is banned inside src/core/.',
          'Use SeededRng, pure clock.step(nowMs), or emit a CombatEvent.',
        );
      }

      if (isCore && targetId && GLOBAL_CONTAINERS.has(targetId) && BANNED_CORE_GLOBALS.has(memberName)) {
        const { line, col } = posToLineCol(lineStarts, nodeStart);
        report(
          'CORE_IMPURE_GLOBAL',
          relPath,
          line,
          col,
          `Impure global "${targetId}.${memberName}" referenced inside src/core/.`,
          'Use SeededRng, pure clock.step(nowMs), or emit a CombatEvent.',
        );
      }

      if (targetId && GLOBAL_CONTAINERS.has(targetId) && BANNED_TIMERS.has(memberName)) {
        const { line, col } = posToLineCol(lineStarts, nodeStart);
        report(
          'NO_RAW_TIMERS',
          relPath,
          line,
          col,
          `Raw timer "${targetId}.${memberName}" referenced in product code.`,
          'Schedule through MasterClock or ActionScript.',
        );
      }

      if (targetId && GLOBAL_CONTAINERS.has(targetId) && BANNED_STORAGE.has(memberName)) {
        const { line, col } = posToLineCol(lineStarts, nodeStart);
        report(
          'NO_WEB_STORAGE',
          relPath,
          line,
          col,
          `Direct Web Storage "${targetId}.${memberName}" referenced.`,
          'Persist exclusively through SaveService.',
        );
      }

      if (isPresentation && targetId === 'Math' && memberName === 'round') {
        const { line, col } = posToLineCol(lineStarts, nodeStart);
        report(
          'NO_MATH_ROUND_IN_PRESENTATION',
          relPath,
          line,
          col,
          'Math.round() is banned in src/presentation/.',
          'Keep floats in simulation; use snapPx(pos) from compositor.ts strictly at final draw calls.',
        );
      }

      if (BANNED_HTML_PROPS.has(memberName)) {
        const { line, col } = posToLineCol(lineStarts, nodeStart);
        report(
          'NO_UNSAFE_HTML',
          relPath,
          line,
          col,
          `Unsafe HTML API ".${memberName}" used.`,
          'Build DOM via document.createElement + textContent.',
        );
      }

      if (!isAudioDir) {
        if (BANNED_AUDIO_METHODS.has(memberName)) {
          const { line, col } = posToLineCol(lineStarts, nodeStart);
          report(
            'AUDIO_API_CONFINEMENT',
            relPath,
            line,
            col,
            `Direct Web Audio method ".${memberName}()" used outside src/presentation/audio/.`,
            'Route SFX through AudioDirector or plinkfx.',
          );
        }
        if (targetId && GLOBAL_CONTAINERS.has(targetId) && BANNED_AUDIO_GLOBALS.has(memberName)) {
          const { line, col } = posToLineCol(lineStarts, nodeStart);
          report(
            'AUDIO_API_CONFINEMENT',
            relPath,
            line,
            col,
            `Direct "${targetId}.${memberName}" used outside src/presentation/audio/.`,
            'Route SFX through AudioDirector or plinkfx.',
          );
        }
      }
    }

    if (is.isCallExpression(node)) {
      const calleeMember = getMemberName(node.expression);
      if (calleeMember === 'createBuffer') {
        const playFn = findEnclosingPlayMethodName(node);
        if (playFn) {
          const { line, col } = posToLineCol(lineStarts, nodeStart);
          report(
            'NO_CREATE_BUFFER_IN_PLAY',
            relPath,
            line,
            col,
            `createBuffer() called inside "${playFn}()".`,
            'Pre-allocate shared noise buffers at init.',
          );
        }
      }

      if (calleeMember === 'setAttribute' && node.arguments.length >= 1) {
        const attrName = getStaticStringLiteral(node.arguments[0]);
        if (attrName && attrName.toLowerCase() === 'title') {
          const { line, col } = posToLineCol(lineStarts, nodeStart);
          report(
            'NO_NATIVE_TITLE_ATTR',
            relPath,
            line,
            col,
            'setAttribute("title", ...) creates a banned native browser tooltip.',
            'Ban native title="..." tooltips; use aria-label and inline pills instead.',
          );
        }
      }
    }

    if (
      isUiDir &&
      is.isBinaryExpression(node) &&
      node.operatorToken.kind === SyntaxKind.EqualsToken
    ) {
      const lhsMember = getMemberName(node.left);
      if (lhsMember === 'title') {
        const lhsTarget = is.isPropertyAccessExpression(node.left) || is.isElementAccessExpression(node.left)
          ? node.left.expression
          : null;
        const isDocTitle = lhsTarget && is.isIdentifier(lhsTarget) && lhsTarget.text === 'document';
        if (!isDocTitle) {
          const { line, col } = posToLineCol(lineStarts, nodeStart);
          report(
            'NO_NATIVE_TITLE_ATTR',
            relPath,
            line,
            col,
            'Assigning ".title = ..." in src/ui/ creates a banned native tooltip.',
            'Ban native title="..." tooltips; use aria-label and inline pills instead.',
          );
        }
      }
    }

    const strVal = getStaticStringLiteral(node);
    if (strVal !== null) {
      HTML_TITLE_ATTR_RE.lastIndex = 0;
      if (HTML_TITLE_ATTR_RE.test(strVal)) {
        const { line, col } = posToLineCol(lineStarts, nodeStart);
        report(
          'NO_NATIVE_TITLE_ATTR',
          relPath,
          line,
          col,
          'Native HTML title="..." attribute found in string literal.',
          'Ban native title="..." tooltips; use aria-label and inline pills instead.',
        );
      }
    }

    node.forEachChild(visit);
  }

  visit(sf);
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
    checkTextSurface(indexHtml, 'index.html');
  }

  const allSrcFiles = collectFiles(SRC_DIR);
  const tsFiles = [];
  for (const absFile of allSrcFiles) {
    const relPath = toPosixRel(absFile);
    checkTextSurface(absFile, relPath);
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
            toPosixRel(absFile),
            1,
            1,
            'TypeScript file under src/ is not included in tsconfig.json program.',
            'Ensure tsconfig.json includes all files under src/.',
          );
          continue;
        }
        parsedCount += 1;
        checkSourceFileAst(sf, absFile);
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
