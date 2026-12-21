export const DMG_WEIGHT_EPSILON = 1e-6;

export const VFX_IDS = [
  'none',
  'slash_horizontal',
  'slash_chain',
  'axe_chop',
  'axe_cleave',
  'greatsword_sweep',
  'greatsword_overhead',
  'spear_lunge',
  'spear_triple',
  'gauntlet_punch',
  'gauntlet_uppercut',
  'gauntlet_palm',
  'whiff_air',
  'graze_clip',
  'wand_bolt',
  'wand_beam',
  'tome_seal',
  'tome_volley',
  'bow_arrow',
  'bow_heavy_arrow',
  'dagger_throw',
  'dagger_fan',
  'dagger_heavy_blade',
  'orb_sphere',
  'orb_starburst',
  'ranged_sputter',
  'bow_snap',
  'dagger_jolt',
  'impact_physical',
  'impact_magic',
  'impact_true',
  'impact_crit',
  'shield_silver_block',
  'shield_shatter',
  'golden_ward_ping',
  'last_rites_revive',
  'guard_break_shatter',
  'backlash_recoil',
  'halting_seal_rewind',
  'buff_ascension',
  'fusion_hellfire',
  'fusion_plagueburst',
  'fusion_cauterize',
  'fusion_brimstone',
  'fusion_gangrene',
  'fusion_venomblood',
  'boss_ultimate_charge',
  'boss_ultimate_strike',
  'pinnacle_singularity_inhale',
  'pinnacle_singularity_detonate',
  'dot_blaze_tick',
  'dot_bleed_tick',
  'dot_poison_tick',
  'dot_blight_tick',
  'cc_stun',
  'cc_slumber',
  'cc_torpor',
  'cc_slumber_wake',
] as const;

export const SFX_IDS = [
  'none',
  'sword_slash',
  'sword_crit',
  'axe_chop',
  'axe_cleave',
  'greatsword_sweep',
  'greatsword_slam',
  'spear_thrust',
  'gauntlet_punch',
  'gauntlet_heavy',
  'whiff_whoosh',
  'graze_scrape',
  'wand_cast',
  'wand_beam',
  'tome_chime',
  'tome_volley',
  'bow_loose',
  'bow_heavy_loose',
  'bow_snap',
  'dagger_throw',
  'dagger_heavy',
  'orb_pulse',
  'orb_detonate',
  'ranged_sputter',
  'impact_light',
  'impact_heavy',
  'impact_crit',
  'impact_lethal',
  'shield_clang',
  'shield_shatter',
  'golden_bell_immune',
  'last_rites_revive',
  'guard_break',
  'backlash_crack',
  'halting_seal_chime',
  'buff_ascend',
  'fusion_burst',
  'boss_charge_horn',
  'boss_ultimate_blast',
  'pinnacle_inhale',
  'pinnacle_detonate',
  'dot_blaze_tick',
  'dot_bleed_tick',
  'dot_poison_tick',
  'dot_blight_tick',
  'cc_stun',
  'cc_slumber',
  'cc_torpor',
  'cc_slumber_wake',
] as const;

export type VfxId = (typeof VFX_IDS)[number];
export type SfxId = (typeof SFX_IDS)[number];

const VALID_VFX_IDS: ReadonlySet<string> = new Set<string>(VFX_IDS);
const VALID_SFX_IDS: ReadonlySet<string> = new Set<string>(SFX_IDS);

export function isVfxId(value: string): value is VfxId {
  return VALID_VFX_IDS.has(value);
}

export function isSfxId(value: string): value is SfxId {
  return VALID_SFX_IDS.has(value);
}

export interface ActionHit {
  readonly t: number;
  readonly freezeMs: number;
  readonly shakePx: number;
  readonly impactFlash: boolean;
  readonly dmgWeight: number;
  readonly vfxId: VfxId;
  readonly sfxId: SfxId;
}

export interface ActionScript {
  readonly id: string;
  readonly windupMs: number;
  readonly dashMs: number;
  readonly activeMs: number;
  readonly recoveryMs: number;
  readonly isContinuousRanged: boolean;
  readonly hits: readonly ActionHit[];
}

export interface ActionValidationIssue {
  readonly scriptId: string;
  readonly field: string;
  readonly message: string;
}

export interface ActionValidationResult {
  readonly valid: boolean;
  readonly issues: readonly ActionValidationIssue[];
}

export class ActionRegistryError extends Error {
  readonly issues: readonly ActionValidationIssue[];

  constructor(issues: readonly ActionValidationIssue[]) {
    const summary = issues
      .map((issue) => `[${issue.scriptId}] ${issue.field}: ${issue.message}`)
      .join('\n');
    super(`Invalid ActionScript registry (${issues.length} issue(s)):\n${summary}`);
    this.name = 'ActionRegistryError';
    this.issues = issues;
  }
}

export function getActionTotalDurationMs(script: ActionScript): number {
  return script.windupMs + script.dashMs + script.activeMs + script.recoveryMs;
}

export function getHitAbsoluteTimeMs(
  script: ActionScript,
  hitIndex: number,
): number {
  const hit = script.hits[hitIndex];
  if (!hit) {
    throw new RangeError(
      `Hit index ${hitIndex} out of bounds for ActionScript "${script.id}"`,
    );
  }
  return script.windupMs + script.dashMs + hit.t;
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function validateActionScript(
  script: ActionScript,
): ActionValidationResult {
  const issues: ActionValidationIssue[] = [];
  const rawId = typeof script.id === 'string' ? script.id : '';
  const scriptId = rawId.trim().length > 0 ? rawId : '<missing-id>';

  if (rawId.trim().length === 0) {
    issues.push({
      scriptId,
      field: 'id',
      message: 'ActionScript id must be a non-empty string.',
    });
  }

  const timingFields: readonly (readonly [
    'windupMs' | 'dashMs' | 'activeMs' | 'recoveryMs',
    unknown,
  ])[] = [
    ['windupMs', script.windupMs],
    ['dashMs', script.dashMs],
    ['activeMs', script.activeMs],
    ['recoveryMs', script.recoveryMs],
  ];

  for (const [field, value] of timingFields) {
    if (!isNonNegativeFinite(value)) {
      issues.push({
        scriptId,
        field,
        message: `${field} must be a finite number >= 0 (got ${String(value)}).`,
      });
    }
  }

  if (typeof script.isContinuousRanged !== 'boolean') {
    issues.push({
      scriptId,
      field: 'isContinuousRanged',
      message: 'isContinuousRanged must be a boolean.',
    });
  }

  if (!Array.isArray(script.hits)) {
    issues.push({
      scriptId,
      field: 'hits',
      message: 'hits must be an array.',
    });
    return { valid: false, issues };
  }

  let dmgWeightSum = 0;
  let prevHitTime = -Infinity;
  const activeMsValid = isNonNegativeFinite(script.activeMs);

  for (let i = 0; i < script.hits.length; i += 1) {
    const hit = script.hits[i];
    const prefix = `hits[${i}]`;
    if (!hit) {
      issues.push({
        scriptId,
        field: prefix,
        message: 'Hit entry is undefined.',
      });
      continue;
    }

    if (typeof hit.t !== 'number' || !Number.isFinite(hit.t)) {
      issues.push({
        scriptId,
        field: `${prefix}.t`,
        message: `hit.t must be a finite number (got ${String(hit.t)}).`,
      });
    } else {
      if (hit.t < 0 || (activeMsValid && hit.t > script.activeMs)) {
        issues.push({
          scriptId,
          field: `${prefix}.t`,
          message: `hit.t (${hit.t}) must satisfy 0 <= hit.t <= activeMs (${script.activeMs}).`,
        });
      }
      if (hit.t < prevHitTime) {
        issues.push({
          scriptId,
          field: `${prefix}.t`,
          message: `hit.t (${hit.t}) must be chronologically >= previous hit.t (${prevHitTime}).`,
        });
      }
      prevHitTime = hit.t;
    }

    if (!isNonNegativeFinite(hit.freezeMs)) {
      issues.push({
        scriptId,
        field: `${prefix}.freezeMs`,
        message: `freezeMs must be a finite number >= 0 (got ${String(hit.freezeMs)}).`,
      });
    }

    if (!isNonNegativeFinite(hit.shakePx)) {
      issues.push({
        scriptId,
        field: `${prefix}.shakePx`,
        message: `shakePx must be a finite number >= 0 (got ${String(hit.shakePx)}).`,
      });
    }

    if (typeof hit.impactFlash !== 'boolean') {
      issues.push({
        scriptId,
        field: `${prefix}.impactFlash`,
        message: 'impactFlash must be a boolean.',
      });
    }

    if (typeof hit.dmgWeight !== 'number' || !Number.isFinite(hit.dmgWeight)) {
      issues.push({
        scriptId,
        field: `${prefix}.dmgWeight`,
        message: `dmgWeight must be a finite number (got ${String(hit.dmgWeight)}).`,
      });
    } else if (hit.dmgWeight <= 0) {
      issues.push({
        scriptId,
        field: `${prefix}.dmgWeight`,
        message: `Damaging hit dmgWeight must be > 0 (got ${hit.dmgWeight}).`,
      });
    } else {
      dmgWeightSum += hit.dmgWeight;
    }

    if (typeof hit.vfxId !== 'string' || !isVfxId(hit.vfxId)) {
      issues.push({
        scriptId,
        field: `${prefix}.vfxId`,
        message: `Unknown vfxId "${String(hit.vfxId)}".`,
      });
    }

    if (typeof hit.sfxId !== 'string' || !isSfxId(hit.sfxId)) {
      issues.push({
        scriptId,
        field: `${prefix}.sfxId`,
        message: `Unknown sfxId "${String(hit.sfxId)}".`,
      });
    }
  }

  if (
    script.hits.length > 0 &&
    Math.abs(dmgWeightSum - 1.0) > DMG_WEIGHT_EPSILON
  ) {
    issues.push({
      scriptId,
      field: 'hits.dmgWeight',
      message: `sum(dmgWeight) must equal 1.0 within ${DMG_WEIGHT_EPSILON} (got ${dmgWeightSum}).`,
    });
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

export function validateActionRegistry(
  scripts: readonly ActionScript[],
): ActionValidationResult {
  const issues: ActionValidationIssue[] = [];
  const seenIds = new Set<string>();

  for (const script of scripts) {
    const result = validateActionScript(script);
    issues.push(...result.issues);

    if (typeof script.id === 'string' && script.id.trim().length > 0) {
      if (seenIds.has(script.id)) {
        issues.push({
          scriptId: script.id,
          field: 'id',
          message: `Duplicate ActionScript id "${script.id}".`,
        });
      } else {
        seenIds.add(script.id);
      }
    }
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

export function createActionRegistry(
  scripts: readonly ActionScript[],
): ReadonlyMap<string, ActionScript> {
  const validation = validateActionRegistry(scripts);
  if (!validation.valid) {
    throw new ActionRegistryError(validation.issues);
  }
  const map = new Map<string, ActionScript>();
  for (const script of scripts) {
    map.set(script.id, script);
  }
  return map;
}
