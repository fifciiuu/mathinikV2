import {
  type DualBufferCompositor,
  FLOOR_Y,
  INK_CONTOUR_HEX,
  hexToAbgr,
  snapPx,
} from './compositor.ts';
import { renderSolvedSkeleton } from './skeleton_painter.ts';
import {
  ARCHETYPE_SPECS,
  blendJointPoses,
  evaluateIdleFramePose,
  evaluateTargetPose,
  get12FpsFrameIndex,
  solveSkeletonFrame,
} from './skeleton_poses.ts';
import {
  DEFAULT_POSE_BLEND_MS,
  type FacingDirection,
  type JointPose,
  MAX_STANDARD_BLEND_MS,
  MIN_STANDARD_BLEND_MS,
  POKE_POSE_BLEND_MS,
  type SkeletonArchetypeId,
  type SkeletonPoseId,
  type SkeletonRenderOptions,
  type SkeletonSockets,
  type SocketPoint,
  type SolvedSkeletonFrame,
} from './skeleton_types.ts';

export * from './skeleton_types.ts';
export {
  ARCHETYPE_SPECS,
  blendJointPoses,
  clampJointPose,
  evaluateIdleFramePose,
  evaluateTargetPose,
  get12FpsFrameIndex,
  get12FpsTickCounter,
  solveSkeletonFrame,
} from './skeleton_poses.ts';
export { renderSolvedSkeleton } from './skeleton_painter.ts';

export interface SkeletonRigConfig {
  readonly archetypeId: SkeletonArchetypeId;
  readonly rootX: number;
  readonly floorY?: number | undefined;
  readonly facing?: FacingDirection | undefined;
  readonly initialPose?: SkeletonPoseId | undefined;
}

export interface SetPoseOptions {
  readonly blendMs?: number | undefined;
  readonly isPoke?: boolean | undefined;
}

export interface GizmoRenderOptions {
  readonly showLabels?: boolean | undefined;
  readonly showHurtbox?: boolean | undefined;
}

function resolveBlendDurationMs(
  poseId: SkeletonPoseId,
  options?: SetPoseOptions,
): number {
  if (options?.isPoke || poseId === 'poke') {
    return POKE_POSE_BLEND_MS;
  }
  if (options?.blendMs !== undefined && Number.isFinite(options.blendMs)) {
    return Math.max(0, options.blendMs);
  }
  return Math.max(
    MIN_STANDARD_BLEND_MS,
    Math.min(MAX_STANDARD_BLEND_MS, DEFAULT_POSE_BLEND_MS),
  );
}

export class SkeletonRig {
  private archetypeId: SkeletonArchetypeId;
  private rootX: number;
  private floorY: number;
  private facing: FacingDirection;

  private activePoseId: SkeletonPoseId;
  private simTimeMs = 0;
  private blendFromPose: JointPose;
  private blendElapsedMs = DEFAULT_POSE_BLEND_MS;
  private blendDurationMs = DEFAULT_POSE_BLEND_MS;
  private currentJointPose: JointPose;
  private cachedFrame: SolvedSkeletonFrame;

  constructor(config: SkeletonRigConfig) {
    this.archetypeId = config.archetypeId;
    this.rootX = config.rootX;
    this.floorY = config.floorY ?? FLOOR_Y;
    this.facing = config.facing ?? 1;
    this.activePoseId = config.initialPose ?? 'idle';

    const startPose = evaluateTargetPose(this.archetypeId, this.activePoseId, 0);
    this.blendFromPose = startPose;
    this.currentJointPose = startPose;
    this.cachedFrame = solveSkeletonFrame(
      this.archetypeId,
      this.currentJointPose,
      this.rootX,
      this.floorY,
      this.facing,
      0,
    );
  }

  getArchetypeId(): SkeletonArchetypeId {
    return this.archetypeId;
  }

  setArchetypeId(archetypeId: SkeletonArchetypeId): void {
    if (archetypeId === this.archetypeId) return;
    this.archetypeId = archetypeId;
    const idleIdx = get12FpsFrameIndex(this.simTimeMs);
    const fresh = evaluateTargetPose(this.archetypeId, this.activePoseId, idleIdx);
    this.blendFromPose = fresh;
    this.currentJointPose = fresh;
    this.blendElapsedMs = this.blendDurationMs;
    this.recomputeFrame();
  }

  getRootX(): number {
    return this.rootX;
  }

  setRootX(rootX: number): void {
    this.rootX = rootX;
    this.recomputeFrame();
  }

  getFloorY(): number {
    return this.floorY;
  }

  setFloorY(floorY: number): void {
    this.floorY = floorY;
    this.recomputeFrame();
  }

  getFacing(): FacingDirection {
    return this.facing;
  }

  setFacing(facing: FacingDirection): void {
    this.facing = facing;
    this.recomputeFrame();
  }

  getPoseId(): SkeletonPoseId {
    return this.activePoseId;
  }

  getBlendAlpha(): number {
    if (this.blendDurationMs <= 0) return 1;
    return Math.max(0, Math.min(1, this.blendElapsedMs / this.blendDurationMs));
  }

  getBlendDurationMs(): number {
    return this.blendDurationMs;
  }

  getSolvedFrame(): SolvedSkeletonFrame {
    return this.cachedFrame;
  }

  getSockets(): SkeletonSockets {
    return this.cachedFrame.sockets;
  }

  setPose(poseId: SkeletonPoseId, options?: SetPoseOptions): void {
    this.blendFromPose = this.currentJointPose;
    this.activePoseId = poseId;
    this.blendDurationMs = resolveBlendDurationMs(poseId, options);
    this.blendElapsedMs = this.blendDurationMs <= 0 ? 1 : 0;
    this.recomputeFrame();
  }

  triggerPoke(): void {
    this.setPose('poke', { isPoke: true, blendMs: POKE_POSE_BLEND_MS });
  }

  step(simDtMs: number, simTimeMs?: number): SolvedSkeletonFrame {
    const safeDt = Number.isFinite(simDtMs) && simDtMs > 0 ? simDtMs : 0;
    if (simTimeMs !== undefined && Number.isFinite(simTimeMs)) {
      this.simTimeMs = Math.max(0, simTimeMs);
    } else {
      this.simTimeMs += safeDt;
    }

    if (this.blendElapsedMs < this.blendDurationMs) {
      this.blendElapsedMs = Math.min(
        this.blendDurationMs,
        this.blendElapsedMs + safeDt,
      );
    }

    this.recomputeFrame();
    return this.cachedFrame;
  }

  scrubToTime(simTimeMs: number): SolvedSkeletonFrame {
    this.simTimeMs = Math.max(0, simTimeMs);
    const idleIdx = get12FpsFrameIndex(this.simTimeMs);
    const target =
      this.activePoseId === 'idle'
        ? evaluateIdleFramePose(this.archetypeId, idleIdx)
        : evaluateTargetPose(this.archetypeId, this.activePoseId, idleIdx);
    const alpha = this.getBlendAlpha();
    const spec = ARCHETYPE_SPECS[this.archetypeId];
    this.currentJointPose =
      alpha >= 1
        ? target
        : blendJointPoses(this.blendFromPose, target, alpha, spec);
    this.cachedFrame = solveSkeletonFrame(
      this.archetypeId,
      this.currentJointPose,
      this.rootX,
      this.floorY,
      this.facing,
      this.simTimeMs,
    );
    return this.cachedFrame;
  }

  render(
    compositor: DualBufferCompositor,
    options: SkeletonRenderOptions,
  ): void {
    renderSolvedSkeleton(compositor, this.cachedFrame, options);
  }

  renderGizmos(
    compositor: DualBufferCompositor,
    options?: GizmoRenderOptions,
  ): void {
    renderSkeletonGizmos(compositor, this.cachedFrame.sockets, options);
  }

  private recomputeFrame(): void {
    const spec = ARCHETYPE_SPECS[this.archetypeId];
    const idleIdx = get12FpsFrameIndex(this.simTimeMs);
    const targetPose = evaluateTargetPose(
      this.archetypeId,
      this.activePoseId,
      idleIdx,
    );
    const alpha = this.getBlendAlpha();
    this.currentJointPose =
      alpha >= 1
        ? targetPose
        : blendJointPoses(this.blendFromPose, targetPose, alpha, spec);
    this.cachedFrame = solveSkeletonFrame(
      this.archetypeId,
      this.currentJointPose,
      this.rootX,
      this.floorY,
      this.facing,
      this.simTimeMs,
    );
  }
}

export function renderSkeletonGizmos(
  compositor: DualBufferCompositor,
  sockets: SkeletonSockets,
  options?: GizmoRenderOptions,
): void {
  const showLabels = options?.showLabels ?? true;
  const showHurtbox = options?.showHurtbox ?? true;
  const ink = hexToAbgr(INK_CONTOUR_HEX);

  if (showHurtbox) {
    const hb = sockets.hurtbox;
    const violet = hexToAbgr('#b35cff');
    compositor.strokeRect(hb.x, hb.y, hb.width, hb.height, violet);
  }

  const socketMarkers: readonly (readonly [string, SocketPoint, string, number])[] = [
    ['HD', sockets.head, '#f2c14e', -8],
    ['TR', sockets.torso, '#e9e2d0', 0],
    ['SL', sockets.shoulder_l, '#5cd68d', -6],
    ['SR', sockets.shoulder_r, '#3fd2e8', -6],
    ['HM', sockets.hand_main, '#d93b48', 5],
    ['HO', sockets.hand_off, '#d49a52', 5],
    ['MZ', sockets.muzzle, '#3fd2e8', -7],
    ['BH', sockets.back_holster, '#b35cff', -7],
    ['FT', sockets.feet, '#5cd68d', 4],
  ];

  for (let i = 0; i < socketMarkers.length; i += 1) {
    const entry = socketMarkers[i];
    if (!entry) continue;
    const [tag, pt, colorHex, labelDy] = entry;
    const sx = snapPx(pt.x);
    const sy = snapPx(pt.y);
    const col = hexToAbgr(colorHex);

    compositor.fillRect(sx - 2, sy - 2, 5, 5, ink);
    compositor.drawLine(sx - 2, sy, sx + 2, sy, col);
    compositor.drawLine(sx, sy - 2, sx, sy + 2, col);

    const tipX = pt.x + Math.cos(pt.angleRad) * 5;
    const tipY = pt.y + Math.sin(pt.angleRad) * 5;
    compositor.drawLine(sx, sy, tipX, tipY, col);

    if (showLabels) {
      compositor.drawPixelText(tag, sx, sy + labelDy, colorHex, {
        align: 'center',
        outlineHex: INK_CONTOUR_HEX,
        scale: 1,
      });
    }
  }
}
