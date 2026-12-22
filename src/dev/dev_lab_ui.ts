import type { DamageType } from '../core/combat/combat_types.ts';
import type { MeleeVerdict } from '../presentation/battle/battle_types.ts';
import type { MeleeWeaponId } from '../presentation/render/melee_poses.ts';
import type { SkeletonArchetypeId } from '../presentation/render/skeletons.ts';

export interface DevLabUiCallbacks {
  readonly onSelectWeapon: (weaponId: MeleeWeaponId) => void;
  readonly onSelectVerdict: (verdict: MeleeVerdict) => void;
  readonly onPlayStrike: () => void;
  readonly onPlayVictory: () => void;
  readonly onSwapEquip: () => void;
  readonly onReset: () => void;
  readonly onSelectTarget: (archetypeId: SkeletonArchetypeId) => void;
  readonly onToggleDodge: () => void;
  readonly onToggleLethal: () => void;
  readonly onToggleHolster: () => void;
  readonly onCycleDamageType: () => void;
  readonly onSetSpeed: (scale: number) => void;
  readonly onToggleSlowMo: () => void;
  readonly onTogglePause: () => void;
  readonly onStepFrame: () => void;
  readonly onScrubPercent: (pct: number) => void;
  readonly onTogglePortrait: () => void;
  readonly onToggleRail: () => void;
  readonly onToggleGizmos: () => void;
  readonly onCycleBiome: () => void;
  readonly onCycleBufferView: () => void;
  readonly onToggleBenchMode: () => void;
}

export interface DevLabUiRefs {
  readonly shell: HTMLElement;
  readonly stageWrap: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly rail: HTMLElement;
  readonly pillRestoreUi: HTMLButtonElement;
  readonly pillClock: HTMLElement;
  readonly pillAction: HTMLElement;
  readonly pillStandoff: HTMLElement;
  readonly pillPools: HTMLElement;
  readonly pillViewport: HTMLElement;
  readonly scrubInput: HTMLInputElement;
  readonly scrubLabel: HTMLElement;
  readonly weaponBtns: ReadonlyMap<MeleeWeaponId, HTMLButtonElement>;
  readonly verdictBtns: ReadonlyMap<MeleeVerdict, HTMLButtonElement>;
  readonly targetBtns: ReadonlyMap<SkeletonArchetypeId, HTMLButtonElement>;
  readonly btnDodge: HTMLButtonElement;
  readonly btnLethal: HTMLButtonElement;
  readonly btnVictory: HTMLButtonElement;
  readonly btnHolster: HTMLButtonElement;
  readonly btnSwapEquip: HTMLButtonElement;
  readonly btnDamageType: HTMLButtonElement;
  readonly btnSpeed1x: HTMLButtonElement;
  readonly btnSpeedSlow: HTMLButtonElement;
  readonly btnPause: HTMLButtonElement;
  readonly btnPortrait: HTMLButtonElement;
  readonly btnHideRail: HTMLButtonElement;
  readonly btnGizmos: HTMLButtonElement;
  readonly btnBiome: HTMLButtonElement;
  readonly btnLight: HTMLButtonElement;
  readonly btnMode: HTMLButtonElement;
}

function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeKbdBtn(
  keyHint: string | null,
  label: string,
  ariaLabel: string,
  onClick: () => void,
  primary = false,
): HTMLButtonElement {
  const btn = makeEl('button', primary ? 'devlab-btn devlab-btn-primary' : 'devlab-btn');
  btn.type = 'button';
  btn.setAttribute('aria-label', ariaLabel);
  if (keyHint !== null) {
    btn.append(makeEl('span', 'devlab-kbd numeric', keyHint));
  }
  btn.append(makeEl('span', 'devlab-btn-label', label));
  btn.addEventListener('click', () => {
    btn.blur();
    onClick();
  });
  return btn;
}

export function setButtonLabel(btn: HTMLButtonElement, text: string): void {
  const labelNode = btn.querySelector('.devlab-btn-label');
  if (labelNode) labelNode.textContent = text;
  else btn.textContent = text;
}

function makeSection(title: string, gridClass = 'devlab-grid-2'): {
  readonly box: HTMLElement;
  readonly grid: HTMLElement;
} {
  const box = makeEl('div', 'devlab-section');
  box.append(makeEl('div', 'devlab-section-title', title));
  const grid = makeEl('div', gridClass);
  box.append(grid);
  return { box, grid };
}

export function buildDevLabUi(cb: DevLabUiCallbacks): DevLabUiRefs {
  const shell = makeEl('div', 'devlab-shell');
  const topBar = makeEl('header', 'devlab-topbar');
  const brand = makeEl('div', 'devlab-brand', 'MATHINIK DEVLAB 2B-0B');
  const telemetry = makeEl('div', 'devlab-telemetry numeric');

  const pillClock = makeEl('span', 'devlab-pill', 'T 0MS 1.00X');
  const pillAction = makeEl('span', 'devlab-pill', 'SWORD NORMAL READY');
  const pillStandoff = makeEl('span', 'devlab-pill', 'CAM 0 DASHX 0 HP 180');
  const pillPools = makeEl('span', 'devlab-pill', 'FX 0 FLT 0');
  const pillViewport = makeEl('span', 'devlab-pill', '480X270 2X');
  telemetry.append(pillClock, pillAction, pillStandoff, pillPools, pillViewport);
  topBar.append(brand, telemetry);

  const stageWrap = makeEl('section', 'devlab-stage-wrap');
  stageWrap.setAttribute('aria-label', 'Live 480x270 unified battle arena canvas');
  const canvas = makeEl('canvas', 'devlab-canvas');

  const pillRestoreUi = makeKbdBtn('F', 'UI', 'Show right-side DevLab rail', cb.onToggleRail);
  pillRestoreUi.className = 'devlab-btn devlab-restore-pill';
  pillRestoreUi.dataset.control = 'restore-rail';
  stageWrap.append(canvas, pillRestoreUi);

  const rail = makeEl('aside', 'devlab-rail');
  rail.setAttribute('aria-label', 'DevLab right-side control rail');

  const secWeapons = makeSection('WEAPONS', 'devlab-grid-2');
  const weaponBtns = new Map<MeleeWeaponId, HTMLButtonElement>();
  const weaponSpecs: readonly (readonly [MeleeWeaponId, string, string])[] = [
    ['sword', '1', 'SWORD'],
    ['axe_2h', '2', '2H AXE'],
    ['greatsword', '3', 'GREATSWORD'],
    ['spear', '4', 'SPEAR'],
    ['gauntlets', '5', 'GAUNTLETS'],
  ];
  for (const [id, key, label] of weaponSpecs) {
    const btn = makeKbdBtn(key, label, `Equip ${label}`, () => cb.onSelectWeapon(id));
    btn.dataset.weapon = id;
    weaponBtns.set(id, btn);
    secWeapons.grid.append(btn);
  }
  const btnPlay = makeKbdBtn(null, 'PLAY', 'Trigger selected melee ActionScript', cb.onPlayStrike, true);
  btnPlay.dataset.control = 'play';
  secWeapons.grid.append(btnPlay);

  const secVerdicts = makeSection('VERDICTS', 'devlab-grid-2');
  const verdictBtns = new Map<MeleeVerdict, HTMLButtonElement>();
  const verdictSpecs: readonly (readonly [MeleeVerdict, string, string])[] = [
    ['Normal', 'Q', 'NORMAL'],
    ['Crit', 'W', 'CRIT'],
    ['Graze', 'E', 'GRAZE'],
    ['Whiff', 'R', 'WHIFF'],
    ['Backlash', 'T', 'BACKLASH'],
  ];
  for (const [v, key, label] of verdictSpecs) {
    const btn = makeKbdBtn(key, label, `Play ${v} verdict`, () => cb.onSelectVerdict(v));
    btn.dataset.verdict = v;
    verdictBtns.set(v, btn);
    secVerdicts.grid.append(btn);
  }
  const btnReset = makeKbdBtn(null, 'RESET', 'Reset combat rigs and pools', cb.onReset);
  btnReset.dataset.control = 'reset';
  secVerdicts.grid.append(btnReset);

  const secCombat = makeSection('COMBAT FLAGS', 'devlab-grid-2');
  const btnDodge = makeKbdBtn('D', 'DODGE', 'Toggle progressive multi-hit dodge', cb.onToggleDodge);
  btnDodge.dataset.control = 'dodge';
  const btnLethal = makeKbdBtn('L', 'LETHAL', 'Toggle lethal 3-beat tragic collapse', cb.onToggleLethal);
  btnLethal.dataset.control = 'lethal';
  const btnVictory = makeKbdBtn('V', 'VICTORY', 'Play victory flourish', cb.onPlayVictory);
  btnVictory.dataset.control = 'victory';
  const btnSwapEquip = makeKbdBtn('X', 'SWAP', 'Trigger 280ms Hybrid equip or unequip animation', cb.onSwapEquip);
  btnSwapEquip.dataset.control = 'swap-equip';
  const btnHolster = makeKbdBtn('H', 'HOLSTER', 'Toggle Hybrids-only compact back holster', cb.onToggleHolster);
  btnHolster.dataset.control = 'holster';
  const btnDamageType = makeKbdBtn(null, 'DMG PHYS', 'Cycle Physical, Magic, and True hit-flash', cb.onCycleDamageType);
  btnDamageType.dataset.control = 'dmgtype';
  secCombat.grid.append(btnDodge, btnLethal, btnVictory, btnSwapEquip, btnHolster, btnDamageType);

  const secTargets = makeSection('TARGET SKELETON', 'devlab-grid-2');
  const targetBtns = new Map<SkeletonArchetypeId, HTMLButtonElement>();
  const targets: readonly (readonly [SkeletonArchetypeId, string])[] = [
    ['Humanoid', 'HUMANOID'],
    ['HeavyBrute', 'BRUTE'],
    ['ColossalPinnacle', 'PINNACLE'],
    ['FloatingCaster', 'CASTER'],
    ['ClockworkConstruct', 'CLOCKWORK'],
  ];
  for (const [arch, label] of targets) {
    const btn = makeKbdBtn(null, label, `Set target archetype ${arch}`, () => cb.onSelectTarget(arch));
    btn.dataset.target = arch;
    targetBtns.set(arch, btn);
    secTargets.grid.append(btn);
  }
  const btnMode = makeKbdBtn(null, 'MELEE', 'Switch between Melee Bench and 5-Up Skeletons', cb.onToggleBenchMode);
  btnMode.dataset.control = 'mode';
  secTargets.grid.append(btnMode);

  const secTime = makeSection('PLAYBACK AND VIEW', 'devlab-grid-2');
  const btnPause = makeKbdBtn('SPC', 'PAUSE', 'Play or pause MasterClock', cb.onTogglePause);
  btnPause.dataset.control = 'pause';
  const btnSpeedSlow = makeKbdBtn('S', '0.25X', 'Toggle quarter slow motion', cb.onToggleSlowMo);
  btnSpeedSlow.dataset.control = 'slowmo';
  const btnStepFrame = makeKbdBtn('.', '+1F', 'Step one frame forward', cb.onStepFrame);
  btnStepFrame.dataset.control = 'step';
  const btnSpeed1x = makeKbdBtn(null, '1.0X', 'Normal playback speed', () => cb.onSetSpeed(1));
  const btnPortrait = makeKbdBtn('P', '320X210', 'Toggle 320x210 Portrait crop', cb.onTogglePortrait);
  btnPortrait.dataset.control = 'portrait';
  const btnHideRail = makeKbdBtn('F', 'HIDE UI', 'Hide control rail for full 16:9 stage view', cb.onToggleRail);
  btnHideRail.dataset.control = 'hide-rail';
  const btnGizmos = makeKbdBtn(null, 'GIZMOS', 'Toggle socket and hurtbox gizmos', cb.onToggleGizmos);
  const btnBiome = makeKbdBtn(null, 'PRISON', 'Cycle 8 biomes', cb.onCycleBiome);
  const btnLight = makeKbdBtn(null, 'COMP', 'Cycle buffer debug view', cb.onCycleBufferView);

  secTime.grid.append(
    btnPause,
    btnSpeedSlow,
    btnStepFrame,
    btnSpeed1x,
    btnPortrait,
    btnHideRail,
    btnGizmos,
    btnBiome,
    btnLight,
  );

  const scrubWrap = makeEl('label', 'devlab-scrub-wrap');
  const scrubLabel = makeEl('span', 'devlab-scrub-label numeric', 'SCRUB 0%');
  const scrubInput = makeEl('input', 'devlab-scrubber');
  scrubInput.type = 'range';
  scrubInput.min = '0';
  scrubInput.max = '100';
  scrubInput.step = '1';
  scrubInput.value = '0';
  scrubInput.setAttribute('aria-label', 'Action timeline scrubber');
  scrubInput.addEventListener('input', () => {
    const val = Number.parseInt(scrubInput.value, 10);
    cb.onScrubPercent(Number.isFinite(val) ? val : 0);
  });
  scrubWrap.append(scrubLabel, scrubInput);
  secTime.box.append(scrubWrap);

  rail.append(secWeapons.box, secVerdicts.box, secCombat.box, secTargets.box, secTime.box);
  shell.append(topBar, stageWrap, rail);

  return {
    shell,
    stageWrap,
    canvas,
    rail,
    pillRestoreUi,
    pillClock,
    pillAction,
    pillStandoff,
    pillPools,
    pillViewport,
    scrubInput,
    scrubLabel,
    weaponBtns,
    verdictBtns,
    targetBtns,
    btnDodge,
    btnLethal,
    btnVictory,
    btnHolster,
    btnSwapEquip,
    btnDamageType,
    btnSpeed1x,
    btnSpeedSlow,
    btnPause,
    btnPortrait,
    btnHideRail,
    btnGizmos,
    btnBiome,
    btnLight,
    btnMode,
  };
}

export function nextDamageType(current: DamageType): DamageType {
  if (current === 'PHYSICAL') return 'MAGIC';
  if (current === 'MAGIC') return 'TRUE';
  return 'PHYSICAL';
}
