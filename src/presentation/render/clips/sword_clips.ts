import type { WeaponAnimClip } from '../anim_clip.ts';

export const SWORD_IDLE_ANGLE_RAD = -0.8;
export const SWORD_VICTORY_DURATION_MS = 1650;

export const SWORD_IDLE_CLIP: WeaponAnimClip = {
  id: 'sword_idle',
  durationMs: 667,
  keyframes: [
    {
      tMs: 0, phase: 'land', rootOffsetX: 0, pelvisDropPx: 0.8, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.4, weaponPivotLocalY: -21.8, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
    {
      tMs: 167, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 1.35, torsoLeanRad: 0.085, headNodRad: 0.02,
      weaponPivotLocalX: 5.8, weaponPivotLocalY: -21.1, weaponAngleRad: -0.77,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.72,
    },
    {
      tMs: 333, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.35, pelvisDropPx: 1.6, torsoLeanRad: 0.095, headNodRad: 0.03,
      weaponPivotLocalX: 6.0, weaponPivotLocalY: -20.8, weaponAngleRad: -0.76,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.4,
    },
    {
      tMs: 500, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0.15, pelvisDropPx: 1.15, torsoLeanRad: 0.075, headNodRad: 0.015,
      weaponPivotLocalX: 5.6, weaponPivotLocalY: -21.4, weaponAngleRad: -0.82,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.1,
    },
    {
      tMs: 667, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: 0, pelvisDropPx: 0.8, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.4, weaponPivotLocalY: -21.8, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
  ],
};

export const SWORD_NORMAL_CLIP: WeaponAnimClip = {
  id: 'sword_normal',
  durationMs: 1340,
  keyframes: [
    {
      tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.08, headNodRad: 0.01,
      weaponPivotLocalX: 4.8, weaponPivotLocalY: -21.5, weaponAngleRad: -0.85,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.4,
    },
    {
      tMs: 160, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: -1.6, pelvisDropPx: 3.1, torsoLeanRad: 0.24, headNodRad: 0.05,
      weaponPivotLocalX: -3.2, weaponPivotLocalY: -18.6, weaponAngleRad: -2.42,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -1.4,
    },
    {
      tMs: 260, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.8, pelvisDropPx: 3.3, torsoLeanRad: 0.28, headNodRad: 0.06,
      weaponPivotLocalX: -4.2, weaponPivotLocalY: -18.2, weaponAngleRad: -2.6,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -2.2,
    },
    {
      tMs: 435, phase: 'dashCarry', easing: 'linear', rootOffsetX: 3.2, pelvisDropPx: 3.2, torsoLeanRad: 0.28, headNodRad: 0.06,
      weaponPivotLocalX: -4.2, weaponPivotLocalY: -18.4, weaponAngleRad: -2.62,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -2.4,
    },
    {
      tMs: 485, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.6, torsoLeanRad: -0.08, headNodRad: -0.02,
      weaponPivotLocalX: -8.2, weaponPivotLocalY: -30.5, weaponAngleRad: -2.38,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.9,
    },
    {
      tMs: 525, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -2.8, pelvisDropPx: 2.4, torsoLeanRad: -0.22, headNodRad: -0.06,
      weaponPivotLocalX: -9.5, weaponPivotLocalY: -36.8, weaponAngleRad: -2.18,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.85,
    },
    {
      tMs: 532, phase: 'swingArc', easing: 'linear', rootOffsetX: -2.0, pelvisDropPx: 2.3, torsoLeanRad: -0.16, headNodRad: -0.04,
      weaponPivotLocalX: -6.8, weaponPivotLocalY: -38.0, weaponAngleRad: -1.92,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.2,
    },
    {
      tMs: 562, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.03,
      weaponPivotLocalX: 6.2, weaponPivotLocalY: -34.5, weaponAngleRad: -0.68,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.6,
    },
    {
      tMs: 590, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 4.8, pelvisDropPx: 2.8, torsoLeanRad: 0.3, headNodRad: 0.08,
      weaponPivotLocalX: 12.2, weaponPivotLocalY: -20.8, weaponAngleRad: 0.42,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'horizontal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.5,
    },
    {
      tMs: 635, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 4.8, pelvisDropPx: 3.2, torsoLeanRad: 0.32, headNodRad: 0.09,
      weaponPivotLocalX: 8.6, weaponPivotLocalY: -18.2, weaponAngleRad: 0.56,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.5,
    },
    {
      tMs: 690, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.2, pelvisDropPx: 3.3, torsoLeanRad: 0.3, headNodRad: 0.08,
      weaponPivotLocalX: 6.2, weaponPivotLocalY: -18.2, weaponAngleRad: 0.58,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.1,
    },
    {
      tMs: 775, phase: 'followThrough', easing: 'linear', rootOffsetX: 3.6, pelvisDropPx: 3.2, torsoLeanRad: 0.28, headNodRad: 0.06,
      weaponPivotLocalX: 6.0, weaponPivotLocalY: -18.4, weaponAngleRad: 0.52,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -1.5,
    },
    {
      tMs: 855, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 4.0, torsoLeanRad: 0.24, headNodRad: 0.06,
      weaponPivotLocalX: 5.0, weaponPivotLocalY: -18.5, weaponAngleRad: -0.08,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.6,
    },
    {
      tMs: 1050, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -1.2, pelvisDropPx: 1.5, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponPivotLocalX: 4.6, weaponPivotLocalY: -22.5, weaponAngleRad: -0.66,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 2.7,
    },
    {
      tMs: 1240, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 2.8, torsoLeanRad: 0.16, headNodRad: 0.05,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -21.0, weaponAngleRad: -0.78,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 1.3,
    },
    {
      tMs: 1340, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 0.8, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.4, weaponPivotLocalY: -21.8, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
  ],
};

export const SWORD_CRIT_CLIP: WeaponAnimClip = {
  id: 'sword_crit',
  durationMs: 2220,
  keyframes: [
    {
      tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.08, headNodRad: 0.01,
      weaponPivotLocalX: 4.8, weaponPivotLocalY: -21.5, weaponAngleRad: -0.85,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.4,
    },
    {
      tMs: 150, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: -1.4, pelvisDropPx: 3.1, torsoLeanRad: 0.25, headNodRad: 0.05,
      weaponPivotLocalX: -3.5, weaponPivotLocalY: -18.5, weaponAngleRad: -2.45,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -1.5,
    },
    {
      tMs: 240, phase: 'dashCarry', easing: 'easeOutQuad', rootOffsetX: 1.8, pelvisDropPx: 3.3, torsoLeanRad: 0.28, headNodRad: 0.06,
      weaponPivotLocalX: -4.2, weaponPivotLocalY: -18.2, weaponAngleRad: -2.6,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -2.2,
    },
    {
      tMs: 415, phase: 'dashCarry', easing: 'linear', rootOffsetX: 3.2, pelvisDropPx: 3.2, torsoLeanRad: 0.28, headNodRad: 0.06,
      weaponPivotLocalX: -4.2, weaponPivotLocalY: -18.4, weaponAngleRad: -2.62,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -2.4,
    },
    {
      tMs: 465, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.8, pelvisDropPx: 2.6, torsoLeanRad: -0.08, headNodRad: -0.02,
      weaponPivotLocalX: -8.2, weaponPivotLocalY: -30.5, weaponAngleRad: -2.38,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.9,
    },
    {
      tMs: 505, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -2.8, pelvisDropPx: 2.4, torsoLeanRad: -0.22, headNodRad: -0.06,
      weaponPivotLocalX: -9.5, weaponPivotLocalY: -36.8, weaponAngleRad: -2.18,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.85,
    },
    {
      tMs: 512, phase: 'swingArc', easing: 'linear', rootOffsetX: -2.0, pelvisDropPx: 2.3, torsoLeanRad: -0.16, headNodRad: -0.04,
      weaponPivotLocalX: -6.8, weaponPivotLocalY: -38.0, weaponAngleRad: -1.92,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.1,
    },
    {
      tMs: 542, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.03,
      weaponPivotLocalX: 6.2, weaponPivotLocalY: -34.5, weaponAngleRad: -0.68,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.6,
    },
    {
      tMs: 570, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 4.6, pelvisDropPx: 2.8, torsoLeanRad: 0.3, headNodRad: 0.08,
      weaponPivotLocalX: 12.2, weaponPivotLocalY: -20.8, weaponAngleRad: 0.42,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'horizontal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.5,
    },
    {
      tMs: 625, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.2, pelvisDropPx: 3.4, torsoLeanRad: 0.3, headNodRad: 0.08,
      weaponPivotLocalX: 7.4, weaponPivotLocalY: -18.2, weaponAngleRad: 0.56,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.2,
    },
    {
      tMs: 745, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: 1.6, pelvisDropPx: 3.9, torsoLeanRad: 0.24, headNodRad: 0.06,
      weaponPivotLocalX: 1.6, weaponPivotLocalY: -18.6, weaponAngleRad: 0.54,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.0,
    },
    {
      tMs: 755, phase: 'swingArc', easing: 'linear', rootOffsetX: 2.0, pelvisDropPx: 3.6, torsoLeanRad: 0.22, headNodRad: 0.04,
      weaponPivotLocalX: 4.4, weaponPivotLocalY: -18.8, weaponAngleRad: 0.48,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_backhand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.3,
    },
    {
      tMs: 798, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 3.6, pelvisDropPx: 2.6, torsoLeanRad: 0.16, headNodRad: 0.0,
      weaponPivotLocalX: 11.2, weaponPivotLocalY: -22.5, weaponAngleRad: 0.1,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_backhand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.0,
    },
    {
      tMs: 840, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 4.4, pelvisDropPx: 1.5, torsoLeanRad: 0.08, headNodRad: -0.05,
      weaponPivotLocalX: 10.6, weaponPivotLocalY: -33.2, weaponAngleRad: -0.78,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'horizontal_backhand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.2,
    },
    {
      tMs: 895, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 2.0, pelvisDropPx: 1.4, torsoLeanRad: -0.08, headNodRad: -0.08,
      weaponPivotLocalX: 3.2, weaponPivotLocalY: -39.5, weaponAngleRad: -1.34,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_backhand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.6,
    },
    {
      tMs: 965, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -2.6, pelvisDropPx: 3.1, torsoLeanRad: -0.24, headNodRad: -0.07,
      weaponPivotLocalX: -8.6, weaponPivotLocalY: -37.2, weaponAngleRad: -1.78,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 2.1,
    },
    {
      tMs: 1150, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -3.4, pelvisDropPx: 3.5, torsoLeanRad: -0.28, headNodRad: -0.08,
      weaponPivotLocalX: -9.4, weaponPivotLocalY: -37.5, weaponAngleRad: -1.92,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 2.35,
    },
    {
      tMs: 1272, phase: 'anticipation', easing: 'easeInQuad', rootOffsetX: -3.8, pelvisDropPx: 3.8, torsoLeanRad: -0.3, headNodRad: -0.09,
      weaponPivotLocalX: -9.6, weaponPivotLocalY: -37.8, weaponAngleRad: -2.06,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 2.5,
    },
    {
      tMs: 1280, phase: 'swingArc', easing: 'linear', rootOffsetX: -2.8, pelvisDropPx: 3.5, torsoLeanRad: -0.2, headNodRad: -0.06,
      weaponPivotLocalX: -6.8, weaponPivotLocalY: -38.4, weaponAngleRad: -1.86,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.6,
    },
    {
      tMs: 1310, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.4, pelvisDropPx: 2.5, torsoLeanRad: 0.16, headNodRad: 0.03,
      weaponPivotLocalX: 6.8, weaponPivotLocalY: -35.2, weaponAngleRad: -0.64,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.8,
    },
    {
      tMs: 1340, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 5.8, pelvisDropPx: 3.3, torsoLeanRad: 0.36, headNodRad: 0.1,
      weaponPivotLocalX: 13.6, weaponPivotLocalY: -20.2, weaponAngleRad: 0.44,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'horizontal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.8,
    },
    {
      tMs: 1395, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 5.4, pelvisDropPx: 3.7, torsoLeanRad: 0.38, headNodRad: 0.1,
      weaponPivotLocalX: 9.2, weaponPivotLocalY: -18.0, weaponAngleRad: 0.56,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.7,
    },
    {
      tMs: 1465, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.8, pelvisDropPx: 3.8, torsoLeanRad: 0.36, headNodRad: 0.09,
      weaponPivotLocalX: 6.2, weaponPivotLocalY: -18.0, weaponAngleRad: 0.58,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.35,
    },
    {
      tMs: 1610, phase: 'followThrough', easing: 'linear', rootOffsetX: 4.2, pelvisDropPx: 3.8, torsoLeanRad: 0.34, headNodRad: 0.08,
      weaponPivotLocalX: 6.0, weaponPivotLocalY: -18.2, weaponAngleRad: 0.54,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -1.8,
    },
    {
      tMs: 1695, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.2, pelvisDropPx: 4.0, torsoLeanRad: 0.24, headNodRad: 0.06,
      weaponPivotLocalX: 5.0, weaponPivotLocalY: -18.6, weaponAngleRad: -0.08,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.65,
    },
    {
      tMs: 1910, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -1.2, pelvisDropPx: 1.4, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponPivotLocalX: 4.6, weaponPivotLocalY: -22.6, weaponAngleRad: -0.68,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 2.75,
    },
    {
      tMs: 2120, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.6, pelvisDropPx: 2.8, torsoLeanRad: 0.16, headNodRad: 0.05,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -21.0, weaponAngleRad: -0.78,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 1.3,
    },
    {
      tMs: 2220, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 0.8, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.4, weaponPivotLocalY: -21.8, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
  ],
};

export const SWORD_GRAZE_CLIP: WeaponAnimClip = {
  id: 'sword_graze',
  durationMs: 1150,
  keyframes: [
    {
      tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.08, headNodRad: 0.02,
      weaponPivotLocalX: 4.8, weaponPivotLocalY: -21.5, weaponAngleRad: -0.85,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
    {
      tMs: 170, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: -0.8, pelvisDropPx: 3.3, torsoLeanRad: 0.28, headNodRad: 0.07,
      weaponPivotLocalX: -3.2, weaponPivotLocalY: -18.4, weaponAngleRad: -2.4,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -1.6,
    },
    {
      tMs: 365, phase: 'dashCarry', easing: 'linear', rootOffsetX: 2.2, pelvisDropPx: 3.4, torsoLeanRad: 0.3, headNodRad: 0.08,
      weaponPivotLocalX: -3.4, weaponPivotLocalY: -18.5, weaponAngleRad: -2.48,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -2.0,
    },
    {
      tMs: 432, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: 0.0, pelvisDropPx: 2.8, torsoLeanRad: 0.02, headNodRad: 0.03,
      weaponPivotLocalX: -4.2, weaponPivotLocalY: -33.6, weaponAngleRad: -1.55,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.6,
    },
    {
      tMs: 440, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.5, pelvisDropPx: 2.7, torsoLeanRad: 0.08, headNodRad: 0.04,
      weaponPivotLocalX: -1.6, weaponPivotLocalY: -32.8, weaponAngleRad: -1.28,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.1,
    },
    {
      tMs: 470, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 1.9, pelvisDropPx: 2.6, torsoLeanRad: 0.22, headNodRad: 0.06,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -28.4, weaponAngleRad: -0.38,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.2,
    },
    {
      tMs: 490, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 2.6, pelvisDropPx: 3.0, torsoLeanRad: 0.3, headNodRad: 0.09,
      weaponPivotLocalX: 8.6, weaponPivotLocalY: -21.2, weaponAngleRad: 0.34,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.6,
    },
    {
      tMs: 550, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 3.0, pelvisDropPx: 3.7, torsoLeanRad: 0.35, headNodRad: 0.12,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -18.4, weaponAngleRad: 0.52,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -1.6,
    },
    {
      tMs: 630, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.4, pelvisDropPx: 3.9, torsoLeanRad: 0.26, headNodRad: 0.07,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -18.8, weaponAngleRad: -0.05,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.5,
    },
    {
      tMs: 880, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -1.0, pelvisDropPx: 1.5, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponPivotLocalX: 4.8, weaponPivotLocalY: -22.2, weaponAngleRad: -0.66,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 2.5,
    },
    {
      tMs: 1055, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.5, pelvisDropPx: 2.6, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -21.2, weaponAngleRad: -0.78,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 1.1,
    },
    {
      tMs: 1150, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 0.8, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.4, weaponPivotLocalY: -21.8, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
  ],
};

export const SWORD_WHIFF_CLIP: WeaponAnimClip = {
  id: 'sword_whiff',
  durationMs: 1140,
  keyframes: [
    {
      tMs: 0, phase: 'dashCarry', rootOffsetX: 0, pelvisDropPx: 0.9, torsoLeanRad: 0.08, headNodRad: 0.01,
      weaponPivotLocalX: 4.8, weaponPivotLocalY: -21.5, weaponAngleRad: -0.85,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
    {
      tMs: 165, phase: 'dashCarry', easing: 'easeInOutCubic', rootOffsetX: -1.0, pelvisDropPx: 3.1, torsoLeanRad: 0.25, headNodRad: 0.05,
      weaponPivotLocalX: -3.5, weaponPivotLocalY: -18.5, weaponAngleRad: -2.45,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -1.5,
    },
    {
      tMs: 340, phase: 'dashCarry', easing: 'linear', rootOffsetX: 2.6, pelvisDropPx: 3.2, torsoLeanRad: 0.28, headNodRad: 0.06,
      weaponPivotLocalX: -4.0, weaponPivotLocalY: -18.4, weaponAngleRad: -2.58,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -2.2,
    },
    {
      tMs: 412, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -2.4, pelvisDropPx: 2.4, torsoLeanRad: -0.18, headNodRad: -0.05,
      weaponPivotLocalX: -8.6, weaponPivotLocalY: -36.5, weaponAngleRad: -2.12,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 1.6,
    },
    {
      tMs: 420, phase: 'swingArc', easing: 'linear', rootOffsetX: -1.6, pelvisDropPx: 2.3, torsoLeanRad: -0.12, headNodRad: -0.03,
      weaponPivotLocalX: -5.8, weaponPivotLocalY: -37.2, weaponAngleRad: -1.82,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.9,
    },
    {
      tMs: 458, phase: 'swingArc', easing: 'easeInQuad', rootOffsetX: 2.0, pelvisDropPx: 2.2, torsoLeanRad: 0.14, headNodRad: 0.03,
      weaponPivotLocalX: 6.0, weaponPivotLocalY: -33.6, weaponAngleRad: -0.62,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.5,
    },
    {
      tMs: 495, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 4.5, pelvisDropPx: 2.9, torsoLeanRad: 0.32, headNodRad: 0.08,
      weaponPivotLocalX: 11.4, weaponPivotLocalY: -20.6, weaponAngleRad: 0.42,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'horizontal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -2.3,
    },
    {
      tMs: 550, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 4.0, pelvisDropPx: 3.4, torsoLeanRad: 0.34, headNodRad: 0.1,
      weaponPivotLocalX: 6.2, weaponPivotLocalY: -18.2, weaponAngleRad: 0.54,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: false, allowOverheadReach: false, allowFullExtension: true, clothSwayBias: -1.9,
    },
    {
      tMs: 625, phase: 'crouch', easing: 'easeInOutCubic', rootOffsetX: 1.4, pelvisDropPx: 3.9, torsoLeanRad: 0.24, headNodRad: 0.06,
      weaponPivotLocalX: 5.0, weaponPivotLocalY: -18.8, weaponAngleRad: -0.06,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.5,
    },
    {
      tMs: 870, phase: 'backHop', easing: 'easeOutQuad', rootOffsetX: -1.1, pelvisDropPx: 1.5, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponPivotLocalX: 4.8, weaponPivotLocalY: -22.2, weaponAngleRad: -0.66,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 2.5,
    },
    {
      tMs: 1045, phase: 'land', easing: 'easeInOutCubic', rootOffsetX: -0.5, pelvisDropPx: 2.6, torsoLeanRad: 0.14, headNodRad: 0.04,
      weaponPivotLocalX: 5.2, weaponPivotLocalY: -21.2, weaponAngleRad: -0.78,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 1.1,
    },
    {
      tMs: 1140, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 0.8, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.4, weaponPivotLocalY: -21.8, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
  ],
};

export const SWORD_VICTORY_FLOURISH_CLIP: WeaponAnimClip = {
  id: 'sword_victory_flourish',
  durationMs: SWORD_VICTORY_DURATION_MS,
  keyframes: [
    {
      tMs: 0, phase: 'anticipation', rootOffsetX: 0, pelvisDropPx: 0.8, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.4, weaponPivotLocalY: -21.8, weaponAngleRad: SWORD_IDLE_ANGLE_RAD,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
    {
      tMs: 190, phase: 'anticipation', easing: 'easeOutQuad', rootOffsetX: -0.6, pelvisDropPx: 1.2, torsoLeanRad: -0.05, headNodRad: -0.06,
      weaponPivotLocalX: 6.4, weaponPivotLocalY: -27.2, weaponAngleRad: -1.24,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.85,
    },
    {
      tMs: 280, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 1.0, pelvisDropPx: 1.5, torsoLeanRad: 0.1, headNodRad: -0.02,
      weaponPivotLocalX: 10.6, weaponPivotLocalY: -21.5, weaponAngleRad: 0.32,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.1,
    },
    {
      tMs: 390, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.8, pelvisDropPx: 1.4, torsoLeanRad: 0.08, headNodRad: -0.02,
      weaponPivotLocalX: 9.2, weaponPivotLocalY: -20.8, weaponAngleRad: 0.38,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.7,
    },
    {
      tMs: 520, phase: 'anticipation', easing: 'easeInOutCubic', rootOffsetX: -0.4, pelvisDropPx: 1.0, torsoLeanRad: -0.04, headNodRad: -0.07,
      weaponPivotLocalX: 6.2, weaponPivotLocalY: -28.0, weaponAngleRad: -0.98,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.75,
    },
    {
      tMs: 620, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 1.2, pelvisDropPx: 1.4, torsoLeanRad: 0.12, headNodRad: -0.03,
      weaponPivotLocalX: 11.4, weaponPivotLocalY: -22.2, weaponAngleRad: 0.36,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -1.25,
    },
    {
      tMs: 750, phase: 'followThrough', easing: 'easeOutQuad', rootOffsetX: 0.8, pelvisDropPx: 1.2, torsoLeanRad: 0.06, headNodRad: -0.05,
      weaponPivotLocalX: 8.6, weaponPivotLocalY: -23.4, weaponAngleRad: 0.24,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.5,
    },
    {
      tMs: 865, phase: 'swingArc', easing: 'easeInOutCubic', rootOffsetX: 0.4, pelvisDropPx: 0.8, torsoLeanRad: -0.04, headNodRad: -0.09,
      weaponPivotLocalX: 8.4, weaponPivotLocalY: -31.2, weaponAngleRad: -1.24,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_backhand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.4,
    },
    {
      tMs: 970, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.4, pelvisDropPx: 0.6, torsoLeanRad: -0.06, headNodRad: -0.1,
      weaponPivotLocalX: 7.4, weaponPivotLocalY: -34.2, weaponAngleRad: -2.75,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.8,
    },
    {
      tMs: 1075, phase: 'swingArc', easing: 'linear', rootOffsetX: 0.5, pelvisDropPx: 0.7, torsoLeanRad: -0.03, headNodRad: -0.08,
      weaponPivotLocalX: 7.8, weaponPivotLocalY: -33.2, weaponAngleRad: -4.45,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'diagonal_forehand',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: 0.3,
    },
    {
      tMs: 1170, phase: 'swingArc', easing: 'easeOutQuad', rootOffsetX: 0.7, pelvisDropPx: 1.0, torsoLeanRad: 0.03, headNodRad: -0.05,
      weaponPivotLocalX: 7.6, weaponPivotLocalY: -27.2, weaponAngleRad: -5.85,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: true, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.6,
    },
    {
      tMs: 1255, phase: 'contact', easing: 'easeOutQuad', rootOffsetX: 0.6, pelvisDropPx: 1.3, torsoLeanRad: 0.06, headNodRad: -0.04,
      weaponPivotLocalX: 6.8, weaponPivotLocalY: -23.0, weaponAngleRad: -6.98,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: true, allowFullExtension: true, clothSwayBias: -0.45,
    },
    {
      tMs: 1390, phase: 'followThrough', easing: 'easeInOutCubic', rootOffsetX: 0.2, pelvisDropPx: 1.2, torsoLeanRad: 0.07, headNodRad: -0.02,
      weaponPivotLocalX: 5.9, weaponPivotLocalY: -21.4, weaponAngleRad: -7.12,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.1,
    },
    {
      tMs: SWORD_VICTORY_DURATION_MS, phase: 'land', easing: 'easeOutQuad', rootOffsetX: 0, pelvisDropPx: 0.8, torsoLeanRad: 0.06, headNodRad: 0.0,
      weaponPivotLocalX: 5.4, weaponPivotLocalY: -21.8, weaponAngleRad: SWORD_IDLE_ANGLE_RAD - Math.PI * 2,
      gripMainDist: 0, gripOffDist: null, handSlide: 0, perspectiveState: 'profile',
      trailActive: false, allowOverheadReach: false, allowFullExtension: false, clothSwayBias: 0.35,
    },
  ],
};

export const SWORD_CLIP_SET = {
  idle: SWORD_IDLE_CLIP,
  normal: SWORD_NORMAL_CLIP,
  crit: SWORD_CRIT_CLIP,
  graze: SWORD_GRAZE_CLIP,
  whiff: SWORD_WHIFF_CLIP,
  victory_flourish: SWORD_VICTORY_FLOURISH_CLIP,
} as const;
