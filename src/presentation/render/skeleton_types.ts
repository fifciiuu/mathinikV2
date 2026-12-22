import type { DualBufferCompositor } from './compositor.ts';

export const SKELETON_ARCHETYPE_IDS = [
  'Humanoid',
  'HeavyBrute',
  'FloatingCaster',
  'ClockworkConstruct',
  'ColossalPinnacle',
] as const;

export type SkeletonArchetypeId = (typeof SKELETON_ARCHETYPE_IDS)[number];

export const SKELETON_POSE_IDS = [
  'idle',
  'windup',
  'strike',
  'flinch',
  'poke',
] as const;

export type SkeletonPoseId = (typeof SKELETON_POSE_IDS)[number];

export const SKELETON_DRAW_ORDER = [
  'backArm',
  'backWeapon',
  'torso',
  'head',
  'frontArm',
  'mainWeapon',
] as const;

export type SkeletonDrawLayer = (typeof SKELETON_DRAW_ORDER)[number];

export const SOCKET_KEYS = [
  'head',
  'torso',
  'shoulder_l',
  'shoulder_r',
  'hand_main',
  'hand_off',
  'muzzle',
  'back_holster',
  'hurtbox',
  'feet',
] as const;

export type SocketKey = (typeof SOCKET_KEYS)[number];

export type FacingDirection = 1 | -1;

export const IDLE_FPS = 12;
export const IDLE_FRAME_COUNT = 8;
export const IDLE_FRAME_DURATION_MS = 1000 / IDLE_FPS;

export const DEFAULT_POSE_BLEND_MS = 70;
export const MIN_STANDARD_BLEND_MS = 60;
export const MAX_STANDARD_BLEND_MS = 80;
export const POKE_POSE_BLEND_MS = 35;

export interface SocketPoint {
  readonly x: number;
  readonly y: number;
  readonly angleRad: number;
}

export interface HurtboxRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly centerY: number;
}

export interface SkeletonSockets {
  readonly head: SocketPoint;
  readonly torso: SocketPoint;
  readonly shoulder_l: SocketPoint;
  readonly shoulder_r: SocketPoint;
  readonly hand_main: SocketPoint;
  readonly hand_off: SocketPoint;
  readonly muzzle: SocketPoint;
  readonly back_holster: SocketPoint;
  readonly hurtbox: HurtboxRect;
  readonly feet: SocketPoint;
}

export interface AngleBounds {
  readonly minRad: number;
  readonly maxRad: number;
}

export interface AnatomicalClampSpec {
  readonly frontShoulder: AngleBounds;
  readonly frontElbowFlex: AngleBounds;
  readonly backShoulder: AngleBounds;
  readonly backElbowFlex: AngleBounds;
  readonly torsoLean: AngleBounds;
  readonly headNod: AngleBounds;
  readonly headClearancePx: number;
}

export interface MaterialRamp {
  readonly lit: string;
  readonly mid: string;
  readonly dark: string;
  readonly deep: string;
}

export interface ArchetypePalette {
  readonly primaryArmor: MaterialRamp;
  readonly secondaryCloth: MaterialRamp;
  readonly trimMetal: MaterialRamp;
  readonly underSuit: MaterialRamp;
  readonly eyeGlowHex: string;
  readonly coreGlowHex: string | null;
}

export interface ArchetypeProportions {
  readonly id: SkeletonArchetypeId;
  readonly label: string;
  readonly pelvisHeightPx: number;
  readonly torsoLengthPx: number;
  readonly torsoHalfWidthTopPx: number;
  readonly torsoHalfWidthWaistPx: number;
  readonly neckLengthPx: number;
  readonly headRxPx: number;
  readonly headRyPx: number;
  readonly crownExtraPx: number;
  readonly shoulderFrontOffsetX: number;
  readonly shoulderRearOffsetX: number;
  readonly shoulderOffsetY: number;
  readonly upperArmLengthPx: number;
  readonly foreArmLengthPx: number;
  readonly upperArmRadiusPx: number;
  readonly foreArmRadiusPx: number;
  readonly thighLengthPx: number;
  readonly shinLengthPx: number;
  readonly thighRadiusPx: number;
  readonly shinRadiusPx: number;
  readonly stanceSpreadPx: number;
  readonly hoverBasePx: number;
  readonly isFloating: boolean;
  readonly shadowRxPx: number;
  readonly shadowRyPx: number;
  readonly muzzleForwardPx: number;
  readonly holsterOffsetX: number;
  readonly holsterOffsetY: number;
  readonly holsterAngleRad: number;
  readonly hurtboxHalfWidthPx: number;
  readonly hurtboxHeightPx: number;
  readonly clothSegments: number;
  readonly clothSegmentLenPx: number;
  readonly clamps: AnatomicalClampSpec;
  readonly palette: ArchetypePalette;
}

export interface JointPose {
  readonly rootOffsetX: number;
  readonly pelvisDropPx: number;
  readonly hoverOffsetPx: number;
  readonly torsoLeanRad: number;
  readonly headNodRad: number;
  readonly frontShoulderRad: number;
  readonly frontElbowFlexRad: number;
  readonly backShoulderRad: number;
  readonly backElbowFlexRad: number;
  readonly frontFootOffsetX: number;
  readonly backFootOffsetX: number;
  readonly clothSwayBias: number;
}

export interface ClothNode {
  readonly x: number;
  readonly y: number;
}

export interface SolvedLimbChain {
  readonly shoulderX: number;
  readonly shoulderY: number;
  readonly elbowX: number;
  readonly elbowY: number;
  readonly handX: number;
  readonly handY: number;
  readonly upperAngleRad: number;
  readonly foreAngleRad: number;
}

export interface SolvedLegChain {
  readonly hipX: number;
  readonly hipY: number;
  readonly kneeX: number;
  readonly kneeY: number;
  readonly ankleX: number;
  readonly ankleY: number;
}

export interface ArmIKTarget {
  readonly worldX: number;
  readonly worldY: number;
  readonly allowOverheadReach?: boolean | undefined;
  readonly allowFullExtension?: boolean | undefined;
}

export interface SkeletonIKOverride {
  readonly handMain?: ArmIKTarget | null | undefined;
  readonly handOff?: ArmIKTarget | null | undefined;
}

export interface SolvedSkeletonFrame {
  readonly archetype: ArchetypeProportions;
  readonly rootX: number;
  readonly floorY: number;
  readonly facing: FacingDirection;
  readonly idleFrameIndex: number;
  readonly clothFrameIndex: number;
  readonly airborneLiftPx: number;
  readonly collapseProgress: number;
  readonly pose: JointPose;
  readonly pelvisLocalX: number;
  readonly pelvisLocalY: number;
  readonly chestLocalX: number;
  readonly chestLocalY: number;
  readonly neckLocalX: number;
  readonly neckLocalY: number;
  readonly headLocalX: number;
  readonly headLocalY: number;
  readonly frontArmLocal: SolvedLimbChain;
  readonly backArmLocal: SolvedLimbChain;
  readonly frontLegLocal: SolvedLegChain;
  readonly backLegLocal: SolvedLegChain;
  readonly backClothLocal: readonly ClothNode[];
  readonly frontStoleLocal: readonly ClothNode[];
  readonly sockets: SkeletonSockets;
}

export interface SkeletonRenderCallbacks {
  readonly onDrawBackWeapon?:
    | ((compositor: DualBufferCompositor, sockets: SkeletonSockets) => void)
    | undefined;
  readonly onDrawMainWeapon?:
    | ((compositor: DualBufferCompositor, sockets: SkeletonSockets) => void)
    | undefined;
  readonly onLayerDrawn?: ((layer: SkeletonDrawLayer) => void) | undefined;
}

export interface SkeletonRenderOptions {
  readonly biomeRimHex: string;
  readonly callbacks?: SkeletonRenderCallbacks | undefined;
  readonly emitCharacterGlow?: boolean | undefined;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
  readonly shadowScale?: number | undefined;
  readonly hitFlashHex?: string | null | undefined;
  readonly ghostTintHex?: string | null | undefined;
  readonly ghostAlpha?: number | undefined;
  readonly skipContactShadow?: boolean | undefined;
  readonly skipBackCape?: boolean | undefined;
}
