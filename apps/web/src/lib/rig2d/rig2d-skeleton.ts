// Unified 3D→2D Skeletal Pose & Animation Driver.
// Evaluates the exact same BodyAnimationId catalog, Rig3DAnimationHook clips,
// oral/facial expression inputs, and 3D JointWorldMap snapshots into a 21-joint
// depth-sorted 2D skeletal frame for front, three-quarter, side, and back views.

import type { RigPalette, RigViewAngle, SkeletonPose } from '@lifesim/bundled';
import { body2DOf, CHIBI_SHAPE, hairReach, headRise } from './body-2d';
import type { BodyAnimationId, BodyPartRotationOffsets, FullAnimationInput, JointWorldMap } from '../rig3d/rig3d-types';
import type { OralAnimationInput } from '../rig3d/oral-anatomy';
import type { Rig3DAnimationHook } from '../rig3d/mod-hooks';
import { computeTopologyMetrics, resolveBodyPlanDescriptor } from '../rig3d/body-plan';

export type Rig2DViewAngle = RigViewAngle | 'side' | 'three-quarter-back';

export type Rig2DRepresentationMode = 'anime' | 'vn-portrait' | 'chibi' | 'hybrid-3d';

export type Rig2DPosePresetId = 'auto' | 'contrapposto' | 'look-back' | 'lounge' | 'kneel-poise';

export interface Rig2DVitalsState {
  bodyFatPct: number;
  softness: number;
  muscleTonePct: number;
  definitionVisibility: number;
  absDef: number;
  deltScale: number;
  pecDef: number;
  gluteScale: number;
  quadScale: number;
  postureLift: number;
  energyPct: number;
  tiredness: number;
  stressPct: number;
  stressCue: number;
  hygienePct: number;
  unkempt: number;
  hydrationPct: number;
  lipGloss: number;
  exertionPct: number;
  sweatStrength: number;
  flushStrength: number;
  pupilDilation: number;
  bandage: boolean;
  flowAura: boolean;
  ageMaturity: number;
}

export type Rig2DJointName =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'nose'
  | 'lEye'
  | 'rEye'
  | 'lEar'
  | 'rEar'
  | 'lShoulder'
  | 'lElbow'
  | 'lWrist'
  | 'rShoulder'
  | 'rElbow'
  | 'rWrist'
  | 'lHip'
  | 'lKnee'
  | 'lAnkle'
  | 'rHip'
  | 'rKnee'
  | 'rAnkle';

export interface Rig2DPoint {
  x: number;
  y: number;
  /** Relative depth: positive is closer to the camera, negative is farther away. */
  z: number;
}

export interface Rig2DBoneSegment {
  id: string;
  from: Rig2DJointName;
  to: Rig2DJointName;
  start: Rig2DPoint;
  end: Rig2DPoint;
  angleRad: number;
  lengthPx: number;
  depthZ: number;
  radiusStart: number;
  radiusEnd: number;
}

export interface Rig2DAnchorTransform {
  x: number;
  y: number;
  z: number;
  /** Unit vector pointing anteriorly (front of body) in 2D canvas space. */
  forwardX: number;
  forwardY: number;
  /** Unit vector pointing superiorly (up along the bone) in 2D canvas space. */
  upX: number;
  upY: number;
  /** Local bone orientation in radians. */
  angleRad: number;
  /** Projected width scale (1.0 in front/back, ~0.42 in side view). */
  widthFactor: number;
  /** +1 when front-facing, -1 when rear-facing, 0 in pure profile. */
  frontFacing: number;
}

export interface Rig2DAnchors {
  head: Rig2DAnchorTransform;
  mouth: Rig2DAnchorTransform;
  chest: Rig2DAnchorTransform;
  chestL: Rig2DAnchorTransform;
  chestR: Rig2DAnchorTransform;
  torso: Rig2DAnchorTransform;
  pelvis: Rig2DAnchorTransform;
  lowerCenter: Rig2DAnchorTransform;
  rearCenter: Rig2DAnchorTransform;
  lHand: Rig2DAnchorTransform;
  rHand: Rig2DAnchorTransform;
}

export interface Rig2DFaceState {
  blinkL: number;
  blinkR: number;
  gazeX: number;
  gazeY: number;
  smile: number;
  frown: number;
  pout: number;
  browsUp: number;
  browsFurrow: number;
  jawOpen: number;
  lipPart: number;
  tongueOut: number;
  tongueLift: number;
  flush: number;
  blush: number;
  wideEyes: number;
  eyeSquint: number;
}

export interface Rig2DDynamicsState {
  breathWave: number;
  chestBounceY: number;
  pelvisOffsetX: number;
  pelvisOffsetY: number;
  pelvisVelocityX: number;
  pelvisVelocityY: number;
  swingAngleRad: number;
  exertionPct: number;
  hipSpreadRad: number;
  torsoLeanRad: number;
}

export type Rig2DDrawPartId = 'back-hair' | 'back-arm' | 'back-leg' | 'torso' | 'pelvis' | 'front-leg' | 'head' | 'front-arm';

export interface Rig2DActorFrame {
  tailoredWaist?: number;
  chibiRig?: import('./chibi-rig').ChibiRig;
  actorId: string;
  stageWidth: number;
  stageHeight: number;
  /** Pixels per logical human height unit (~1.68 m). */
  scalePx: number;
  /** With live 3D joints: maps any world point (metres) to this frame, exactly as the joints. */
  projectWorld?: Rig2DWorldProjector;
  /** Stage pixels per body metre (live: the projector's scale; otherwise the 1.68 m figure). */
  pxPerMetre: number;
  /** Projects a point given in the pelvis frame (metres from the hip-socket centre). */
  projectPelvis: (x: number, y: number, z: number) => Rig2DPoint;
  /** The body's measured midline round the pelvis (set by the puppet when it has a model sheet). */
  pelvisMidline?: Rig2DPelvisMidline;
  /**
   * Pixel-accurate 3D depth mask over the pelvis region (buttock cheeks + posed thighs/shins):
   * erases parts of an offscreen layer sitting behind the cheeks or legs in camera space.
   */
  maskPelvisOcclusion?: (layerCtx: CanvasRenderingContext2D, surfaceZAt: (frameX: number, frameY: number) => number, biasM?: number) => void;
  /** Fast 3D depth-buffer test at a pelvis-local point (lx, ly, lz) in metres. */
  isPelvisPointOccluded?: (lx: number, ly: number, lz: number, biasM?: number) => boolean;
  viewAngle: Rig2DViewAngle;
  /**
   * The turn the body is drawn at. For a standing biped this is the camera yaw with the drawn 3/4
   * turn added (drawnBodyYawRad); body drawers, the model sheet and the pelvis use it.
   */
  viewYawRad: number;
  /** The camera yaw itself, which the head, face and hair are drawn at. Missing means viewYawRad. */
  headYawRad?: number;
  viewPitchRad: number;
  representationMode: Rig2DRepresentationMode;
  posePreset: Rig2DPosePresetId;
  lookBackActive: boolean;
  showVitalsFx: boolean;
  elapsedSeconds: number;
  flipX: boolean;
  isBackView: boolean;
  isSideView: boolean;
  facingSign: 1 | -1;
  headRadiusPx: number;
  /** How thick the neck is beside an ordinary one. Only with a chosen body type; otherwise it goes by the head. */
  neckGirth?: number;
  /** How far long hair hangs beside an ordinary figure's, in head sizes. */
  hairReach?: number;
  shoulderWidthPx: number;
  hipWidthPx: number;
  waistWidthPx: number;
  pelvisCrotchY: number;
  bodyLoop: BodyAnimationId;
  activeModAnimationId: string | null;
  joints: Record<Rig2DJointName, Rig2DPoint>;
  bones: Record<string, Rig2DBoneSegment>;
  anchors: Rig2DAnchors;
  face: Rig2DFaceState;
  vitals: Rig2DVitalsState;
  dynamics: Rig2DDynamicsState;
  drawOrder: Rig2DDrawPartId[];
}

/** Midline round the pelvis in the pelvis frame; arc length s runs front → crotch → back (metres). */
export interface Rig2DPelvisMidline {
  /** Arc length of the crotch (lowest point) and of the whole sampled midline. */
  sLow: number;
  length: number;
  /** Point (y, z) and unit tangent toward the back at arc length s. */
  at(s: number): { y: number; z: number; ty: number; tz: number };
}

export interface Rig2DDriverInput {
  /** Project authored limb directions instead of adding a small pose bias to a motion loop. */
  keyframed?: boolean;
  actorId?: string;
  pose: SkeletonPose;
  palette: RigPalette;
  stageWidth: number;
  stageHeight: number;
  /** Horizontal center of the actor in pixels (defaults to stageWidth / 2). */
  centerX?: number;
  /** Baseline foot/ground Y in pixels (defaults to stageHeight * 0.90). */
  groundY?: number;
  /** Vertical fit height for the character in pixels (defaults to stageHeight * 0.80). */
  figureHeightPx?: number;
  viewAngle?: Rig2DViewAngle;
  /** Continuous camera yaw in degrees (0 = front, +90 = right profile, 180 = back). */
  yawDeg?: number;
  /** Continuous camera pitch/elevation in degrees (-70 = underneath looking up, 0 = level, +35 = overhead). */
  pitchDeg?: number;
  representationMode?: Rig2DRepresentationMode;
  posePreset?: Rig2DPosePresetId;
  showVitalsFx?: boolean;
  flipX?: boolean;
  elapsedSeconds?: number;
  animationState?: Partial<FullAnimationInput>;
  oralState?: Partial<OralAnimationInput>;
  expressionOverride?: string;
  modAnimations?: readonly Rig3DAnimationHook[];
  /** Optional live 3D joint positions to project directly into 2D. */
  liveJoints3D?: JointWorldMap | null;
  /** Optional live 3D animation/eye/jaw state for single-source-of-truth 2D puppet sync. */
  liveMotion?: import('../rig3d/rig3d-types').Rig3DLiveMotionState | null;
  stageMetres?: boolean;
  /**
   * A chosen body type's numbers (`style.render.body?.shape`). Live joints must have its proportions already:
   * they do off a 3D rig, and `reshapeJoints` gives them to a pose in ordinary measurements.
   */
  body?: Readonly<Record<string, number>>;
  /** Optional precomputed Body2D proportions (e.g. ChibiRig.body). */
  body2D?: import('./body-2d').Body2D | null;
}

const FRONT_PITCH = (4 * Math.PI) / 180;

/** Keep the subtle perspective of the original Front drawing and ease into the
 * full camera projection at either end of the cutscene move. */
export function drawnPitchRad(pitch: number): number {
  const t = Math.min(1, Math.abs(pitch - FRONT_PITCH) / (6 * FRONT_PITCH));
  return pitch * (0.72 + 0.28 * t * t * (3 - 2 * t));
}

/** Depth projected onto screen Y relative to the authored Front view. */
export function drawingTilt(pitch: number): number {
  return Math.sin(clamp(pitch - FRONT_PITCH, -0.42, 0.55));
}

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function finiteOr(v: number | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** How far the drawn body turn leads the camera at the 3/4 (radians, at 45°). */
export const DRAWN_TURN_LEAD = 0.25;

/**
 * The turn a flat 2D body is drawn at for a camera yaw. A real body at the 3/4 view barely
 * narrows, while the drawn face already reads as a full 3/4, so the trunk, hips and legs are drawn
 * further round, the way an illustrator turns a 3/4 body: yaw + lead · sin 2·yaw. It is exactly the
 * camera yaw at front, side and back, smooth and always increasing in between (lead < 0.5), so a
 * turn never pops. The cutscene 3/4 (28°) draws the body at about 40°.
 */
export function drawnBodyYawRad(yawRad: number, lead = DRAWN_TURN_LEAD): number {
  return yawRad + lead * Math.sin(2 * yawRad);
}

export function viewAngleToYawDeg(viewAngle: Rig2DViewAngle | undefined, flipX = false): number {
  const sign = flipX ? -1 : 1;
  switch (viewAngle) {
    case 'side':
      return 84 * sign;
    case 'three-quarter-back':
      return 142 * sign;
    case 'back':
      return 180;
    case 'three-quarter':
      return 28 * sign;
    case 'front':
    default:
      return 0;
  }
}

export function yawDegToViewAngle(yawDeg: number): Rig2DViewAngle {
  const norm = Math.abs((((yawDeg % 360) + 540) % 360) - 180);
  if (norm >= 162) return 'back';
  if (norm >= 118) return 'three-quarter-back';
  if (norm >= 58) return 'side';
  if (norm >= 14) return 'three-quarter';
  return 'front';
}

export function resolveRig2DVitals(palette: RigPalette, animationState?: Partial<FullAnimationInput>): Rig2DVitalsState {
  const phys = palette.physique;
  const bodyFatPct = clamp(finiteOr(phys?.bodyFatPct ?? palette.bodyFatPct, 21), 8, 45);
  const softness = clamp(phys?.softness ?? (bodyFatPct - 14) / 22, 0, 1);
  const muscleTonePct = clamp(finiteOr(palette.muscleTonePct, 32), 0, 100);
  const definitionVisibility = clamp(phys?.definitionVisibility ?? (1 - softness * 0.85) * (muscleTonePct / 100), 0, 1);

  const energyPct = clamp(finiteOr(palette.energyPct, 75), 0, 100);
  const tiredness = clamp((42 - energyPct) / 42, 0, 1);
  const stressPct = clamp(finiteOr(palette.stressPct, 15), 0, 100);
  const stressCue = clamp((stressPct - 45) / 55, 0, 1);
  const hygienePct = clamp(finiteOr(palette.hygienePct, 82), 0, 100);
  const unkempt = clamp((45 - hygienePct) / 45, 0, 1);
  const hydrationPct = clamp(finiteOr(palette.hydrationPct, 78), 0, 100);
  const lipGloss = clamp((hydrationPct - 35) / 65, 0, 1);

  const exertionPct = clamp(finiteOr(animationState?.breathing?.exertionPct ?? palette.exertionPct, 15), 0, 100);
  const sweatStrength = clamp(Math.max(palette.sweat ? 0.68 : 0, (exertionPct - 42) / 58, phys?.pumpFlush ? phys.pumpFlush * 0.55 : 0), 0, 1);
  const arousalRaw = Number((palette.customAnatomy as Record<string, unknown> | undefined)?.arousalLevel ?? 0);
  const arousalNorm = Number.isFinite(arousalRaw) ? clamp(arousalRaw / 100, 0, 1) : 0;
  const flushOverride = animationState?.physiology?.flushOverride;
  const flushStrength = clamp(
    typeof flushOverride === 'number' && flushOverride >= 0
      ? flushOverride / 100
      : Math.max(finiteOr(palette.flushPct, 0.1), arousalNorm * 0.78, (exertionPct / 100) * 0.52, phys?.pumpFlush ?? 0),
    0,
    1,
  );
  const pupilDilation = clamp(Math.max(finiteOr(palette.arousalDilate, 0.2), arousalNorm * 0.88), 0, 1);

  return {
    bodyFatPct,
    softness,
    muscleTonePct,
    definitionVisibility,
    absDef: clamp(phys?.regions.absDef ?? (muscleTonePct / 100) * (1 - softness * 0.6), 0, 1),
    deltScale: clamp(phys?.regions.delts ?? muscleTonePct / 120, 0, 1),
    pecDef: clamp(phys?.regions.pecDef ?? muscleTonePct / 120, 0, 1),
    gluteScale: clamp(phys?.regions.glutes ?? 0.35 + softness * 0.25, 0, 1),
    quadScale: clamp(phys?.regions.quads ?? muscleTonePct / 110, 0, 1),
    postureLift: clamp(phys?.postureLift ?? 0.5, 0, 1),
    energyPct,
    tiredness,
    stressPct,
    stressCue,
    hygienePct,
    unkempt,
    hydrationPct,
    lipGloss,
    exertionPct,
    sweatStrength,
    flushStrength,
    pupilDilation,
    bandage: !!palette.bandage,
    flowAura: !!palette.flowAura,
    ageMaturity: clamp(phys?.ageMaturity ?? Math.max(0, ((palette.age ?? 24) - 38) / 30), 0, 1),
  };
}

function resolveBodyScale(palette: RigPalette): {
  heightFactor: number;
  shoulderFactor: number;
  hipFactor: number;
  waistFactor: number;
  limbFactor: number;
  headFactor: number;
} {
  const frameBlend = finiteOr(palette.frameBlendPct, 50);
  // 0 = feminine, 50 = neutral, 100 = masculine
  const frameSign = clamp((frameBlend - 50) / 50, -1, 1);
  const buildScale = finiteOr(palette.buildScale, 1);

  return {
    heightFactor: clamp(finiteOr(palette.heightScale, 1), 0.82, 1.18),
    shoulderFactor: clamp(finiteOr(palette.shoulderScale, 1) * (1 + frameSign * 0.08) * (0.92 + buildScale * 0.08), 0.72, 1.38),
    hipFactor: clamp(finiteOr(palette.hipScale, 1) * (1 - frameSign * 0.07) * (0.92 + buildScale * 0.08), 0.72, 1.38),
    waistFactor: clamp(finiteOr(palette.waistScale, 1) * (0.88 + buildScale * 0.12), 0.65, 1.38),
    limbFactor: clamp((finiteOr(palette.armScale, 1) + finiteOr(palette.thighScale, 1)) * 0.5 * (0.9 + buildScale * 0.1), 0.72, 1.35),
    headFactor: clamp(finiteOr(palette.headScale, 1), 0.82, 1.18),
  };
}

interface ProceduralOffsets3D {
  hipsDx: number;
  hipsDy: number;
  hipsDz: number;
  torsoPitch: number;
  torsoRoll: number;
  torsoYaw: number;
  headPitch: number;
  headYaw: number;
  lArmPitch: number;
  lArmSpread: number;
  lElbowBend: number;
  rArmPitch: number;
  rArmSpread: number;
  rElbowBend: number;
  lHipPitch: number;
  lHipSpread: number;
  lKneeBend: number;
  rHipPitch: number;
  rHipSpread: number;
  rKneeBend: number;
  pelvisVelX: number;
  pelvisVelY: number;
  swingAngleRad: number;
}

function evaluateBodyLoopOffsets(
  bodyLoop: BodyAnimationId,
  t: number,
  breathWave: number,
  exertion: number,
  bodyParts: BodyPartRotationOffsets | undefined,
  modHook: Rig3DAnimationHook | undefined,
  seatLegs: 'relaxed' | 'crossed' | 'tucked' = 'relaxed',
): ProceduralOffsets3D {
  const out: ProceduralOffsets3D = {
    hipsDx: 0,
    hipsDy: 0,
    hipsDz: 0,
    torsoPitch: 0,
    torsoRoll: 0,
    torsoYaw: 0,
    headPitch: 0,
    headYaw: 0,
    lArmPitch: 0,
    lArmSpread: 0.12,
    lElbowBend: 0.14,
    rArmPitch: 0,
    rArmSpread: 0.12,
    rElbowBend: 0.14,
    lHipPitch: 0,
    lHipSpread: -0.025,
    lKneeBend: 0.04,
    rHipPitch: 0,
    rHipSpread: -0.025,
    rKneeBend: 0.04,
    pelvisVelX: 0,
    pelvisVelY: 0,
    swingAngleRad: 0,
  };

  const wWalk = t * 4.4;
  const wDance = t * 5.2;
  const wEx = t * 6.2;

  switch (bodyLoop) {
    case 'walk': {
      const s = Math.sin(wWalk);
      const c = Math.cos(wWalk);
      out.hipsDy = Math.abs(c) * 0.025;
      out.hipsDx = s * 0.018;
      out.pelvisVelX = c * 0.08;
      out.pelvisVelY = -Math.sin(wWalk * 2) * 0.09;
      out.swingAngleRad = s * 0.14;
      out.torsoYaw = -s * 0.14;
      out.torsoRoll = s * 0.04;
      out.lHipPitch = s * 0.52;
      out.rHipPitch = -s * 0.52;
      out.lKneeBend = Math.max(0.05, -c * 0.65);
      out.rKneeBend = Math.max(0.05, c * 0.65);
      out.lArmPitch = -s * 0.44;
      out.rArmPitch = s * 0.44;
      out.lElbowBend = 0.28 + Math.max(0, -s) * 0.25;
      out.rElbowBend = 0.28 + Math.max(0, s) * 0.25;
      break;
    }
    case 'dance': {
      const s = Math.sin(wDance);
      const s2 = Math.sin(wDance * 2);
      out.hipsDx = s * 0.045;
      out.hipsDy = -Math.abs(s2) * 0.032;
      out.pelvisVelX = Math.cos(wDance) * 0.22;
      out.pelvisVelY = Math.cos(wDance * 2) * 0.16;
      out.swingAngleRad = s * 0.24;
      out.torsoRoll = -s * 0.12;
      out.torsoYaw = s * 0.18;
      out.headYaw = -s * 0.12;
      out.lArmSpread = 0.45 + s * 0.28;
      out.rArmSpread = 0.45 - s * 0.28;
      out.lArmPitch = 0.35 + s2 * 0.24;
      out.rArmPitch = 0.35 - s2 * 0.24;
      out.lElbowBend = 0.72 + s * 0.24;
      out.rElbowBend = 0.72 - s * 0.24;
      out.lKneeBend = 0.18 + Math.max(0, s) * 0.24;
      out.rKneeBend = 0.18 + Math.max(0, -s) * 0.24;
      break;
    }
    case 'seated': {
      out.hipsDy = -0.18;
      out.torsoPitch = 0.04 + breathWave * 0.025;
      out.lHipPitch = 1.38;
      out.rHipPitch = 1.38;
      out.lHipSpread = 0.12;
      out.rHipSpread = 0.12;
      out.lKneeBend = 1.56;
      out.rKneeBend = 1.56;
      out.lArmSpread = 0.03;
      out.rArmSpread = 0.03;
      out.lArmPitch = 0.08;
      out.rArmPitch = 0.08;
      out.lElbowBend = 0.68;
      out.rElbowBend = 0.68;
      break;
    }
    case 'seated-lean': {
      out.hipsDy = -0.18;
      out.hipsDz = 0.04;
      out.torsoPitch = 0.36 + breathWave * 0.02;
      out.headPitch = -0.18;
      out.lHipPitch = 1.44;
      out.rHipPitch = 1.44;
      out.lHipSpread = 0.12;
      out.rHipSpread = 0.12;
      out.lKneeBend = 1.48;
      out.rKneeBend = 1.48;
      out.lArmSpread = 0.02;
      out.rArmSpread = 0.02;
      out.lArmPitch = 0.24;
      out.rArmPitch = 0.24;
      out.lElbowBend = 0.76;
      out.rElbowBend = 0.76;
      break;
    }
    case 'leaning': {
      out.hipsDx = 0.035;
      out.torsoPitch = 0.34 + breathWave * 0.03;
      out.torsoRoll = -0.08;
      out.headPitch = -0.18;
      out.lArmPitch = 0.42;
      out.rArmPitch = 0.36;
      out.lElbowBend = 0.32;
      out.rElbowBend = 0.4;
      out.lHipSpread = 0.16;
      out.rHipSpread = 0.12;
      out.lKneeBend = 0.12;
      out.rKneeBend = 0.18;
      break;
    }
    case 'cross-legged': {
      out.hipsDy = -0.2;
      out.torsoPitch = 0.06 + breathWave * 0.02;
      out.lHipPitch = 1.36;
      out.rHipPitch = 1.36;
      out.lHipSpread = 0.46;
      out.rHipSpread = 0.46;
      out.lKneeBend = 2.05;
      out.rKneeBend = 2.05;
      out.lArmSpread = 0.08;
      out.rArmSpread = 0.08;
      out.lArmPitch = 0.16;
      out.rArmPitch = 0.16;
      out.lElbowBend = 0.6;
      out.rElbowBend = 0.6;
      break;
    }
    case 'couch-side': {
      out.hipsDy = 0;
      out.torsoPitch = 0.04;
      out.torsoRoll = 0.08;
      out.headPitch = 0.06;
      out.lHipPitch = 0.42;
      out.rHipPitch = 0.52;
      out.lHipSpread = 0.04;
      out.rHipSpread = 0.04;
      out.lKneeBend = 0.58;
      out.rKneeBend = 0.72;
      out.lArmSpread = 0.08;
      out.rArmSpread = 0.08;
      out.lArmPitch = 0.34;
      out.rArmPitch = 0.56;
      out.lElbowBend = 0.85;
      out.rElbowBend = 1.02;
      break;
    }
    case 'couch-sprawl': {
      out.hipsDy = 0;
      out.torsoPitch = -0.04;
      out.headPitch = 0.08;
      out.lHipPitch = 0.1;
      out.rHipPitch = 0.16;
      out.lHipSpread = 0.03;
      out.rHipSpread = -0.04;
      out.lKneeBend = 0.14;
      out.rKneeBend = 0.24;
      out.lArmSpread = 0.14;
      out.rArmSpread = 0.08;
      out.lArmPitch = 0.82;
      out.rArmPitch = 0.18;
      out.lElbowBend = 1.05;
      out.rElbowBend = 0.72;
      break;
    }
    case 'lying':
    case 'lying-reclined': {
      const reclined = bodyLoop === 'lying-reclined';
      out.hipsDy = -0.28;
      out.torsoPitch = reclined ? -0.58 : -0.95;
      out.headPitch = reclined ? 0.28 : 0.16;
      out.lHipPitch = reclined ? 0.45 : 0.18;
      out.rHipPitch = reclined ? 0.45 : 0.18;
      out.lHipSpread = reclined ? 0.48 : 0.24;
      out.rHipSpread = reclined ? 0.48 : 0.24;
      out.lKneeBend = reclined ? 0.72 : 0.24;
      out.rKneeBend = reclined ? 0.72 : 0.24;
      out.lArmSpread = 0.38;
      out.rArmSpread = 0.38;
      out.lElbowBend = 0.45;
      out.rElbowBend = 0.45;
      break;
    }
    case 'kneeling':
    case 'kneel-back':
    case 'kneeling-spread': {
      const spread = bodyLoop === 'kneeling-spread';
      const back = bodyLoop === 'kneel-back';
      out.hipsDy = -0.34;
      out.torsoPitch = (back ? 0.14 : 0.08) + breathWave * 0.025;
      out.lHipPitch = 0.62;
      out.rHipPitch = 0.62;
      out.lHipSpread = spread ? 0.46 : 0.1;
      out.rHipSpread = spread ? 0.46 : 0.1;
      out.lKneeBend = 2.28;
      out.rKneeBend = 2.28;
      out.lArmSpread = 0.08;
      out.rArmSpread = 0.08;
      out.lArmPitch = back ? 0.62 : 0.16;
      out.rArmPitch = back ? 0.62 : 0.16;
      out.lElbowBend = back ? 0.88 : 0.56;
      out.rElbowBend = back ? 0.88 : 0.56;
      break;
    }
    case 'standing-wide': {
      out.hipsDy = -0.05;
      out.lHipSpread = 0.36;
      out.rHipSpread = 0.36;
      out.lKneeBend = 0.12;
      out.rKneeBend = 0.12;
      out.lArmSpread = 0.24;
      out.rArmSpread = 0.24;
      break;
    }
    case 'all-fours': {
      const sway = Math.sin(t * 2.2) * 0.03;
      out.hipsDy = -0.26;
      out.torsoPitch = 1.12;
      out.headPitch = -0.45;
      out.lHipPitch = 1.25;
      out.rHipPitch = 1.25;
      out.lHipSpread = 0.26;
      out.rHipSpread = 0.26;
      out.lKneeBend = 1.72;
      out.rKneeBend = 1.72;
      out.lArmPitch = 1.28;
      out.rArmPitch = 1.28;
      out.lElbowBend = 0.14;
      out.rElbowBend = 0.14;
      out.hipsDx = sway;
      out.pelvisVelX = Math.cos(t * 2.2) * 0.07;
      break;
    }
    case 'talking': {
      const g = Math.sin(t * 2.9);
      const g2 = Math.cos(t * 1.8);
      out.headYaw = g2 * 0.12;
      out.headPitch = Math.sin(t * 2.1) * 0.07;
      out.torsoYaw = g2 * 0.06;
      out.lArmPitch = 0.34 + g * 0.18;
      out.rArmPitch = 0.42 - g * 0.2;
      out.lElbowBend = 0.85 + g * 0.18;
      out.rElbowBend = 0.92 - g * 0.18;
      out.lArmSpread = 0.2;
      out.rArmSpread = 0.24;
      break;
    }
    case 'eating-drinking': {
      const sip = Math.sin(t * 1.9) * 0.5 + 0.5;
      out.rArmPitch = 0.72 + sip * 0.48;
      out.rElbowBend = 1.15 + sip * 0.42;
      out.lArmPitch = 0.18;
      out.lElbowBend = 0.48;
      out.headPitch = -0.06 + sip * 0.08;
      break;
    }
    case 'reaching': {
      const r = Math.sin(t * 1.7) * 0.5 + 0.5;
      out.torsoPitch = 0.12 + r * 0.12;
      out.rArmPitch = 0.95 + r * 0.42;
      out.rArmSpread = 0.22;
      out.rElbowBend = 0.14;
      out.lArmPitch = -0.1;
      break;
    }
    case 'stretching': {
      const st = Math.sin(t * 1.3) * 0.5 + 0.5;
      out.torsoPitch = -0.14 * st;
      out.lArmSpread = 0.32 + st * 0.85;
      out.rArmSpread = 0.32 + st * 0.85;
      out.lArmPitch = 0.4 + st * 1.15;
      out.rArmPitch = 0.4 + st * 1.15;
      out.lElbowBend = 0.22 * (1 - st);
      out.rElbowBend = 0.22 * (1 - st);
      out.hipsDy = st * 0.025;
      break;
    }
    case 'exercise': {
      const sq = Math.sin(wEx * 0.55) * 0.5 + 0.5;
      out.hipsDy = -sq * 0.14;
      out.pelvisVelY = -Math.cos(wEx * 0.55) * 0.24;
      out.swingAngleRad = Math.sin(wEx * 0.55) * 0.18;
      out.torsoPitch = sq * 0.24;
      out.lHipPitch = sq * 0.82;
      out.rHipPitch = sq * 0.82;
      out.lKneeBend = sq * 1.05;
      out.rKneeBend = sq * 1.05;
      out.lHipSpread = 0.22;
      out.rHipSpread = 0.22;
      out.lArmPitch = 0.35 + sq * 0.65;
      out.rArmPitch = 0.35 + sq * 0.65;
      out.lElbowBend = 0.48;
      out.rElbowBend = 0.48;
      break;
    }
    case 'jog': {
      const cy = t * 5.4;
      const stride = Math.sin(cy);
      out.hipsDy = Math.abs(Math.cos(cy)) * 0.025;
      out.torsoPitch = 0.1;
      out.lHipPitch = stride * 0.48;
      out.rHipPitch = -stride * 0.48;
      out.lKneeBend = Math.max(0.08, -stride * 0.72 + 0.25);
      out.rKneeBend = Math.max(0.08, stride * 0.72 + 0.25);
      out.lArmPitch = -stride * 0.42;
      out.rArmPitch = stride * 0.42;
      out.lElbowBend = 1.05;
      out.rElbowBend = 1.05;
      break;
    }
    case 'turn': {
      const tw = Math.sin(t * 2.0);
      out.swingAngleRad = tw * 0.28;
      out.torsoRoll = tw * 0.04;
      out.headYaw = -tw * 0.12;
      out.lHipPitch = Math.max(0, tw) * 0.14;
      out.rHipPitch = Math.max(0, -tw) * 0.14;
      out.lArmSpread = 0.2;
      out.rArmSpread = 0.2;
      break;
    }
    case 'lounging': {
      out.torsoPitch = -0.22;
      out.hipsDy = -0.22;
      out.hipsDz = -0.08;
      out.lHipPitch = 1.18;
      out.rHipPitch = 1.12;
      out.lKneeBend = 1.08;
      out.rKneeBend = 1.16;
      out.lArmSpread = 0.07;
      out.rArmSpread = 0.1;
      out.lArmPitch = 0.05;
      out.rArmPitch = 0.02;
      out.lElbowBend = 0.6;
      out.rElbowBend = 0.56;
      break;
    }
    case 'sleeping': {
      out.torsoPitch = -1.48;
      out.hipsDy = -0.78;
      out.headPitch = 0.08;
      out.lArmSpread = 0.24;
      out.rArmSpread = 0.24;
      break;
    }
    case 'cooking': {
      const stir = Math.sin(t * 3.1);
      out.torsoPitch = 0.06;
      out.rArmPitch = 0.55 + stir * 0.16;
      out.rArmSpread = 0.22 + Math.cos(t * 3.1) * 0.12;
      out.rElbowBend = 1.15;
      out.lArmPitch = 0.25;
      out.lElbowBend = 0.55;
      break;
    }
    case 'flirting': {
      const sway = Math.sin(t * 1.1);
      out.hipsDx = sway * 0.025;
      out.swingAngleRad = sway * 0.1;
      out.torsoRoll = -sway * 0.06;
      out.headYaw = 0.12 + sway * 0.08;
      out.rArmPitch = 0.52;
      out.rElbowBend = 1.35;
      out.lArmSpread = 0.18;
      break;
    }
    case 'hugging': {
      out.torsoPitch = 0.08;
      out.lArmPitch = 0.92;
      out.rArmPitch = 0.92;
      out.lArmSpread = -0.18;
      out.rArmSpread = -0.18;
      out.lElbowBend = 1.15;
      out.rElbowBend = 1.15;
      break;
    }
    case 'pose-static':
      break;
    case 'idle':
    default: {
      const sway = Math.sin(t * 0.85);
      out.hipsDx = sway * 0.01;
      out.hipsDy = breathWave * 0.006;
      out.pelvisVelX = Math.cos(t * 0.85) * 0.012;
      out.swingAngleRad = sway * 0.035;
      out.torsoRoll = sway * 0.022;
      out.headYaw = Math.sin(t * 0.47) * 0.05;
      out.headPitch = breathWave * 0.025;
      out.lArmSpread = 0.16 + breathWave * 0.018;
      out.rArmSpread = 0.16 + breathWave * 0.018;
      out.lElbowBend = 0.2;
      out.rElbowBend = 0.2;
      out.lArmPitch = 0.04;
      out.rArmPitch = 0.04;
      break;
    }
  }

  if (bodyLoop === 'seated' || bodyLoop === 'lounging' || bodyLoop === 'seated-lean') {
    if (seatLegs === 'crossed') {
      out.rHipPitch += 0.34;
      out.rHipSpread -= 0.2;
      out.rKneeBend += 0.38;
      out.lHipSpread -= 0.05;
    } else if (seatLegs === 'tucked') {
      out.lHipPitch += 0.52;
      out.rHipPitch += 0.52;
      out.lHipSpread += 0.14;
      out.rHipSpread -= 0.06;
      out.lKneeBend += 0.92;
      out.rKneeBend += 0.92;
    }
  }

  // Optional add-on animation clip rhythm modulation (neutral kinematic motion driven by hook metadata).
  if (modHook) {
    const rate = 2.4 + exertion * 2.2;
    const wave = Math.sin(t * rate);
    const vel = Math.cos(t * rate);
    if (modHook.category === 'contact' || modHook.contactSite) {
      out.hipsDy += wave * 0.024;
      out.hipsDz += wave * 0.038;
      out.pelvisVelY += vel * 0.22;
      out.swingAngleRad += wave * 0.22;
      out.torsoPitch += wave * 0.07;
      out.headPitch -= wave * 0.05;
    } else if (modHook.category === 'oral') {
      out.headPitch += 0.14 + wave * 0.14;
      out.torsoPitch += 0.1 + wave * 0.04;
      out.pelvisVelY += vel * 0.08;
    } else if (modHook.category === 'prop') {
      out.rArmPitch += 0.45 + wave * 0.16;
      out.rElbowBend += 0.55 + wave * 0.2;
      out.hipsDy += wave * 0.014;
    }
  }

  // Apply explicit manual body-part rotation overrides (degrees -> radians) matching 3D Lab sliders.
  if (bodyParts) {
    const d2r = Math.PI / 180;
    out.torsoPitch += finiteOr(bodyParts.spinePitch, 0) * d2r + finiteOr(bodyParts.chestPitch, 0) * d2r * 0.65;
    out.torsoYaw += finiteOr(bodyParts.spineYaw, 0) * d2r + finiteOr(bodyParts.chestYaw, 0) * d2r * 0.65 + finiteOr(bodyParts.hipsYaw, 0) * d2r;
    out.torsoRoll += finiteOr(bodyParts.spineRoll, 0) * d2r;
    out.headPitch += (finiteOr(bodyParts.headPitch, 0) + finiteOr(bodyParts.neckPitch, 0) * 0.6) * d2r;
    out.headYaw += (finiteOr(bodyParts.headYaw, 0) + finiteOr(bodyParts.neckYaw, 0) * 0.6) * d2r;
    out.lArmPitch += finiteOr(bodyParts.lArmPitch, 0) * d2r;
    out.lArmSpread += finiteOr(bodyParts.lArmSpread, 0) * d2r;
    out.lElbowBend += finiteOr(bodyParts.lElbowBend, 0) * d2r;
    out.rArmPitch += finiteOr(bodyParts.rArmPitch, 0) * d2r;
    out.rArmSpread += finiteOr(bodyParts.rArmSpread, 0) * d2r;
    out.rElbowBend += finiteOr(bodyParts.rElbowBend, 0) * d2r;
    out.lHipPitch += finiteOr(bodyParts.lHipPitch, 0) * d2r;
    out.lHipSpread += finiteOr(bodyParts.lHipSpread, 0) * d2r;
    out.lKneeBend += finiteOr(bodyParts.lKneeBend, 0) * d2r;
    out.rHipPitch += finiteOr(bodyParts.rHipPitch, 0) * d2r;
    out.rHipSpread += finiteOr(bodyParts.rHipSpread, 0) * d2r;
    out.rKneeBend += finiteOr(bodyParts.rKneeBend, 0) * d2r;
  }

  return out;
}

function evaluateFaceState(
  palette: RigPalette,
  expressionOverride: string | undefined,
  animationState: Partial<FullAnimationInput> | undefined,
  oralState: Partial<OralAnimationInput> | undefined,
  elapsedSeconds: number,
  exertion: number,
  liveMotion?: import('../rig3d/rig3d-types').Rig3DLiveMotionState | null,
): Rig2DFaceState {
  const expr = (expressionOverride ?? palette.expression ?? 'calm').toLowerCase();
  const faceIn = animationState?.face;
  const eyesIn = animationState?.eyes;

  // Natural periodic blink when not manually overridden (or driven directly by live 3D motion).
  const blinkCycle = elapsedSeconds % 4.3;
  const autoBlink = liveMotion ? clamp(liveMotion.blinkL, 0, 1) : blinkCycle > 4.12 ? Math.sin(((blinkCycle - 4.12) / 0.18) * Math.PI) : 0;
  const autoBlinkR = liveMotion ? clamp(liveMotion.blinkR, 0, 1) : autoBlink;
  const blinkL = eyesIn?.blinkL !== undefined && eyesIn.blinkL >= 0 ? clamp(eyesIn.blinkL, 0, 1) : autoBlink;
  const blinkR = eyesIn?.blinkR !== undefined && eyesIn.blinkR >= 0 ? clamp(eyesIn.blinkR, 0, 1) : autoBlinkR;

  let smile = expr === 'happy' ? 0.72 : expr === 'blush' ? 0.35 : expr === 'calm' ? 0.16 : 0;
  let frown = expr === 'strained' ? 0.45 : expr === 'tired' ? 0.22 : 0;
  let pout = 0;
  let browsUp = expr === 'happy' ? 0.18 : 0;
  let browsFurrow = expr === 'focused' ? 0.35 : expr === 'strained' ? 0.55 : 0;
  let flush = expr === 'blush' ? 0.62 : expr === 'strained' ? 0.45 : exertion * 0.4;
  let blush = expr === 'blush' ? 0.78 : expr === 'happy' ? 0.25 : exertion * 0.25;

  if (faceIn) {
    if (faceIn.smile !== undefined) smile = clamp(faceIn.smile, 0, 1);
    if (faceIn.frown !== undefined) frown = clamp(faceIn.frown, 0, 1);
    if (faceIn.pout !== undefined) pout = clamp(faceIn.pout, 0, 1);
    if (faceIn.browsUp !== undefined) browsUp = clamp(faceIn.browsUp, 0, 1);
    if (faceIn.browsFurrow !== undefined) browsFurrow = clamp(faceIn.browsFurrow, 0, 1);
  }

  const physFlush = animationState?.physiology?.flushOverride;
  if (typeof physFlush === 'number' && physFlush >= 0) {
    flush = clamp(physFlush / 100, 0, 1);
  }
  const arousalRaw = Number((palette.customAnatomy as Record<string, unknown> | undefined)?.arousalLevel ?? 0);
  if (Number.isFinite(arousalRaw) && arousalRaw > 0) {
    flush = clamp(Math.max(flush, (arousalRaw / 100) * 0.72), 0, 1);
    blush = clamp(Math.max(blush, (arousalRaw / 100) * 0.65), 0, 1);
  }

  // Oral / jaw / tongue state synced with OralAnimationInput (or live 3D jaw when unoverridden).
  let jawOpen = clamp(oralState?.jawOpen !== undefined && oralState.jawOpen >= 0 ? oralState.jawOpen : (liveMotion?.jawOpen ?? 0), 0, 1);
  let lipPart = clamp(oralState?.lipOpen !== undefined && oralState.lipOpen >= 0 ? oralState.lipOpen : jawOpen * 0.7, 0, 1);
  let tongueOut = clamp(finiteOr(oralState?.tongueOut, 0), 0, 1);
  let tongueLift = clamp(finiteOr(oralState?.tongueLift, 0), -1, 1);
  if (oralState?.lipPurse !== undefined) {
    pout = Math.max(pout, clamp(oralState.lipPurse, 0, 1));
  }

  const oralMode = oralState?.mode ?? 'auto';
  const oralAction = oralState?.action;
  if (oralMode === 'wide-open') {
    jawOpen = Math.max(jawOpen, 0.82);
    lipPart = Math.max(lipPart, 0.85);
  } else if (oralMode === 'yawn') {
    const y = Math.sin(elapsedSeconds * 1.4) * 0.5 + 0.5;
    jawOpen = Math.max(jawOpen, 0.25 + y * 0.68);
    lipPart = Math.max(lipPart, 0.3 + y * 0.65);
  } else if (oralMode === 'speaking') {
    const sp = Math.abs(Math.sin(elapsedSeconds * 7.2) * Math.cos(elapsedSeconds * 3.1));
    jawOpen = Math.max(jawOpen, 0.1 + sp * 0.42);
    lipPart = Math.max(lipPart, 0.15 + sp * 0.45);
  }
  if (oralAction === 'kiss' || oralAction === 'blow' || oralAction === 'suck') {
    pout = Math.max(pout, 0.68);
    lipPart = Math.max(lipPart, oralAction === 'suck' ? 0.38 : 0.18);
  } else if (oralAction === 'sip' || oralAction === 'chew') {
    const ch = Math.sin(elapsedSeconds * 4.5) * 0.5 + 0.5;
    jawOpen = Math.max(jawOpen, 0.12 + ch * 0.25);
  }
  if (oralAction === 'lick' || oralState?.popsicleMode === 'lick') {
    const lk = Math.sin(elapsedSeconds * 4.2) * 0.5 + 0.5;
    jawOpen = Math.max(jawOpen, 0.46);
    lipPart = Math.max(lipPart, 0.52);
    tongueOut = Math.max(tongueOut, 0.45 + lk * 0.45);
    tongueLift = Math.sin(elapsedSeconds * 4.2) * 0.6;
  }

  return {
    blinkL,
    blinkR,
    gazeX: clamp(eyesIn?.gazeYaw !== undefined ? finiteOr(eyesIn.gazeYaw, 0) / 35 : (liveMotion?.gazeYaw ?? 0) * 2, -1, 1),
    gazeY: clamp(eyesIn?.gazePitch !== undefined ? finiteOr(eyesIn.gazePitch, 0) / 25 : (liveMotion?.gazePitch ?? 0) * 2, -1, 1),
    smile,
    frown,
    pout,
    browsUp,
    browsFurrow,
    jawOpen,
    lipPart,
    tongueOut,
    tongueLift,
    flush,
    blush,
    wideEyes: clamp(finiteOr(eyesIn?.wideEyes, 0), 0, 1),
    eyeSquint: clamp(finiteOr(eyesIn?.eyeSquint, expr === 'happy' ? 0.22 : 0), 0, 1),
  };
}

function makeBone(
  id: string,
  from: Rig2DJointName,
  to: Rig2DJointName,
  joints: Record<Rig2DJointName, Rig2DPoint>,
  radiusStart: number,
  radiusEnd: number,
): Rig2DBoneSegment {
  const start = joints[from];
  const end = joints[to];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthPx = Math.max(0.5, Math.hypot(dx, dy));
  return {
    id,
    from,
    to,
    start,
    end,
    angleRad: Math.atan2(dy, dx),
    lengthPx,
    depthZ: (start.z + end.z) * 0.5,
    radiusStart,
    radiusEnd,
  };
}

/**
 * Head roll angle in radians. Standing upright preserves the subtle damped tilt used by each
 * painter; as the trunk tilts into reclining/lying, follows the trunk axis seamlessly so the
 * head never twists ~70° off the neck.
 */
export function headRollAngle(frame: Rig2DActorFrame, uprightDamp = 0.35, uprightClamp = 0.35): number {
  const { hips, neck, head } = frame.joints;
  const trunkAngle = Math.atan2(neck.x - hips.x, hips.y - neck.y);
  const rawHead = Math.atan2(head.x - neck.x, neck.y - head.y);
  const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const uprightRoll = clamp(rawHead * uprightDamp, -uprightClamp, uprightClamp);
  const lieBlend = clamp((Math.abs(trunkAngle) - 0.35) / 0.45, 0, 1);
  if (lieBlend <= 0) return uprightRoll;
  const rel = wrapPi(rawHead - trunkAngle);
  const lyingRoll = trunkAngle + clamp(rel * 0.55, -0.42, 0.42);
  return uprightRoll + wrapPi(lyingRoll - uprightRoll) * lieBlend;
}

/**
 * Foot roll angle matching the shin direction when reclined/lying; returns 0 when standing
 * upright so planted shoes stay completely flat on the floor.
 */
export function footAngleForShin(knee: Rig2DPoint, ankle: Rig2DPoint, trunkAngle: number): number {
  const lieBlend = clamp((Math.abs(trunkAngle) - 0.45) / 0.45, 0, 1);
  if (lieBlend <= 0) return 0;
  const dx = ankle.x - knee.x;
  const dy = ankle.y - knee.y;
  if (Math.hypot(dx, dy) < 2) return 0;
  const shinTilt = Math.atan2(-dx, dy);
  return clamp(shinTilt, -1.35, 1.35) * lieBlend * 0.85;
}

function makeAnchor(pt: Rig2DPoint, upTarget: Rig2DPoint, sinYaw: number, cosYaw: number, frontFacing: number): Rig2DAnchorTransform {
  const uxRaw = upTarget.x - pt.x;
  const uyRaw = upTarget.y - pt.y;
  const uLen = Math.hypot(uxRaw, uyRaw);
  const upX = uLen > 1e-4 ? uxRaw / uLen : 0;
  const upY = uLen > 1e-4 ? uyRaw / uLen : -1;
  // Perpendicular screen-projected anterior direction rotates smoothly with camera yaw.
  const sidePerpX = -upY;
  const sidePerpY = upX;
  const fRawX = sidePerpX * sinYaw;
  const fRawY = sidePerpY * sinYaw + Math.max(0, cosYaw) * 0.12;
  const fLen = Math.hypot(fRawX, fRawY);
  const forwardX = fLen > 1e-4 ? fRawX / fLen : sinYaw >= 0 ? 1 : -1;
  const forwardY = fLen > 1e-4 ? fRawY / fLen : 0;
  return {
    x: pt.x,
    y: pt.y,
    z: pt.z,
    forwardX,
    forwardY,
    upX,
    upY,
    angleRad: Math.atan2(upY, upX) + Math.PI / 2,
    widthFactor: clamp(0.42 + Math.abs(cosYaw) * 0.58, 0.38, 1),
    frontFacing,
  };
}

export type Rig2DWorldProjector = ((v: { x: number; y: number; z: number }) => Rig2DPoint) & {
  /** Stage pixels per world metre at the pivot (before pitch perspective). */
  pxPerM: number;
};

/**
 * The live 3D → 2D stage projection: any world point (metres, Y-up) lands where the joints of the
 * same frame do. Null when the joint map lacks the neck or hips it is anchored to.
 */
export function makeRig2DWorldProjector(
  liveJoints3D: JointWorldMap,
  centerX: number,
  groundY: number,
  figureHeightPx: number,
  yawRad: number,
  flipX: boolean,
  stageMetres = false,
  pitchRad = 0,
): Rig2DWorldProjector | null {
  const neck = liveJoints3D.neck;
  const lHip = liveJoints3D.lHip;
  const rHip = liveJoints3D.rHip;
  if (!neck || !lHip || !rHip) return null;

  const ys: number[] = [];
  for (const v of Object.values(liveJoints3D)) {
    if (v && Number.isFinite(v.y)) ys.push(v.y);
  }
  const minY = stageMetres || (!liveJoints3D.lAnkle && !liveJoints3D.rAnkle) ? 0 : ys.length ? Math.min(...ys) : 0;
  const maxY = ys.length ? Math.max(...ys) + 0.14 : 1.68;
  const spanY = stageMetres ? 1.68 : Math.max(0.45, maxY - minY);
  const pxPerM = figureHeightPx / spanY;
  const hips3 = {
    x: (lHip.x + rHip.x) * 0.5,
    y: (lHip.y + rHip.y) * 0.5,
    z: (lHip.z + rHip.z) * 0.5,
  };
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const camPitchRad = drawnPitchRad(pitchRad);
  const cosP = Math.cos(camPitchRad);
  const sinP = Math.sin(camPitchRad);
  const pitchMix = stageMetres ? 0 : Math.abs(sinP);
  const pivotY = stageMetres ? 0 : hips3.y;
  const flipSign = flipX ? -1 : 1;

  const proj = ((v: { x: number; y: number; z: number }): Rig2DPoint => {
    const rx = v.x - (stageMetres ? 0 : hips3.x);
    const rz = v.z - (stageMetres ? 0 : hips3.z);
    const px = (rx * cosY + rz * sinY) * flipSign;
    const pz = -rx * sinY + rz * cosY;
    const dy = v.y - pivotY;
    const py = dy * cosP - pz * sinP;
    const az = dy * sinP + pz * cosP;
    const persp = lerp(1, clamp(3.8 / Math.max(1.4, 3.8 - az), 0.78, 1.2), pitchMix);
    return {
      x: centerX + px * persp * pxPerM,
      y: groundY - (pivotY - minY + py * persp) * pxPerM,
      z: az,
    };
  }) as Rig2DWorldProjector;
  proj.pxPerM = pxPerM;
  return proj;
}

type Vec3 = { x: number; y: number; z: number };
/** Pelvis axes of a posed body: origin between the hip sockets, right toward the left socket, up toward the neck. */
function pelvisAxes(lHip: Vec3, rHip: Vec3, neck: Vec3) {
  const o = { x: (lHip.x + rHip.x) * 0.5, y: (lHip.y + rHip.y) * 0.5, z: (lHip.z + rHip.z) * 0.5 };
  const norm = (v: Vec3) => {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  };
  const r = norm({ x: lHip.x - rHip.x, y: lHip.y - rHip.y, z: lHip.z - rHip.z });
  const n = { x: neck.x - o.x, y: neck.y - o.y, z: neck.z - o.z };
  const d = n.x * r.x + n.y * r.y + n.z * r.z;
  const u = norm({ x: n.x - d * r.x, y: n.y - d * r.y, z: n.z - d * r.z });
  const f = { x: r.y * u.z - r.z * u.y, y: r.z * u.x - r.x * u.z, z: r.x * u.y - r.y * u.x };
  return { o, r, u, f };
}

/**
 * Project a live 3D JointWorldMap (metres, Y-up) into 2D stage coordinates at any camera yaw.
 */
function project3DJointsTo2D(
  liveJoints3D: JointWorldMap,
  centerX: number,
  groundY: number,
  figureHeightPx: number,
  yawRad: number,
  flipX: boolean,
  stageMetres = false,
  pitchRad = 0,
): Record<Rig2DJointName, Rig2DPoint> | null {
  const proj = makeRig2DWorldProjector(liveJoints3D, centerX, groundY, figureHeightPx, yawRad, flipX, stageMetres, pitchRad);
  if (!proj) return null;
  const neck = liveJoints3D.neck!;
  const lHip = liveJoints3D.lHip!;
  const rHip = liveJoints3D.rHip!;
  // Same floor the projector uses for joints with no live position.
  let minY = 0;
  if (!stageMetres && (liveJoints3D.lAnkle || liveJoints3D.rAnkle)) {
    const ys = Object.values(liveJoints3D).flatMap((v) => (v && Number.isFinite(v.y) ? [v.y] : []));
    if (ys.length) minY = Math.min(...ys);
  }
  const hips3 = {
    x: (lHip.x + rHip.x) * 0.5,
    y: (lHip.y + rHip.y) * 0.5,
    z: (lHip.z + rHip.z) * 0.5,
  };

  const get = (key: keyof JointWorldMap, fallback: { x: number; y: number; z: number }): Rig2DPoint => {
    const v = liveJoints3D[key];
    return proj(v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z) ? v : fallback);
  };

  const hipsPt = proj(hips3);
  const shMid3 =
    liveJoints3D.lShoulder && liveJoints3D.rShoulder
      ? {
          x: (liveJoints3D.lShoulder.x + liveJoints3D.rShoulder.x) * 0.5,
          y: (liveJoints3D.lShoulder.y + liveJoints3D.rShoulder.y) * 0.5 + 0.036,
          z: (liveJoints3D.lShoulder.z + liveJoints3D.rShoulder.z) * 0.5,
        }
      : neck;
  const uprightLive = Math.abs(neck.y - hips3.y) >= Math.abs(neck.z - hips3.z);
  const neckPt = proj({
    x: lerp(neck.x, shMid3.x, uprightLive ? 0.5 : 0.25),
    y: uprightLive ? Math.min(neck.y, lerp(neck.y, shMid3.y, 0.65)) : lerp(neck.y, shMid3.y, 0.25),
    z: lerp(neck.z, shMid3.z, uprightLive ? 0.5 : 0.25),
  });
  const eyeMidY = liveJoints3D.lEye && liveJoints3D.rEye ? (liveJoints3D.lEye.y + liveJoints3D.rEye.y) * 0.5 : null;
  const rawHead = liveJoints3D.head ?? { x: neck.x, y: neck.y + 0.14, z: neck.z };
  const headBase = eyeMidY !== null ? { x: rawHead.x, y: lerp(rawHead.y, eyeMidY, 0.35), z: rawHead.z } : rawHead;
  const headPt = proj(headBase);
  const spinePt: Rig2DPoint = {
    x: lerp(hipsPt.x, neckPt.x, 0.42),
    y: lerp(hipsPt.y, neckPt.y, 0.42),
    z: lerp(hipsPt.z, neckPt.z, 0.42),
  };
  const chestPt: Rig2DPoint = {
    x: lerp(hipsPt.x, neckPt.x, 0.72),
    y: lerp(hipsPt.y, neckPt.y, 0.72),
    z: lerp(hipsPt.z, neckPt.z, 0.72),
  };

  return {
    hips: hipsPt,
    spine: spinePt,
    chest: chestPt,
    neck: neckPt,
    head: headPt,
    nose: get('nose', { x: headBase.x, y: headBase.y - 0.02, z: headBase.z + 0.09 }),
    lEye: get('lEye', { x: headBase.x + 0.035, y: headBase.y + 0.015, z: headBase.z + 0.08 }),
    rEye: get('rEye', { x: headBase.x - 0.035, y: headBase.y + 0.015, z: headBase.z + 0.08 }),
    lEar: get('lEar', { x: headBase.x + 0.075, y: headBase.y, z: headBase.z }),
    rEar: get('rEar', { x: headBase.x - 0.075, y: headBase.y, z: headBase.z }),
    lShoulder: get('lShoulder', { x: neck.x + 0.18, y: neck.y - 0.04, z: neck.z }),
    lElbow: get('lElbow', { x: neck.x + 0.24, y: neck.y - 0.3, z: neck.z }),
    lWrist: get('lWrist', { x: neck.x + 0.25, y: neck.y - 0.55, z: neck.z + 0.04 }),
    rShoulder: get('rShoulder', { x: neck.x - 0.18, y: neck.y - 0.04, z: neck.z }),
    rElbow: get('rElbow', { x: neck.x - 0.24, y: neck.y - 0.3, z: neck.z }),
    rWrist: get('rWrist', { x: neck.x - 0.25, y: neck.y - 0.55, z: neck.z + 0.04 }),
    lHip: proj(lHip),
    lKnee: get('lKnee', { x: lHip.x, y: lHip.y - 0.42, z: lHip.z + 0.02 }),
    lAnkle: get('lAnkle', { x: lHip.x, y: minY + 0.06, z: lHip.z }),
    rHip: proj(rHip),
    rKnee: get('rKnee', { x: rHip.x, y: rHip.y - 0.42, z: rHip.z + 0.02 }),
    rAnkle: get('rAnkle', { x: rHip.x, y: minY + 0.06, z: rHip.z }),
  };
}

const HEAD_JOINTS = ['head', 'nose', 'lEye', 'rEye', 'lEar', 'rEar'] as const;

/**
 * The head is drawn at the camera yaw while the body takes the drawn turn: take the head joints
 * from a camera-yaw projection and move them so its neck lands on the body's neck.
 */
function headAtCamera(
  joints: Record<Rig2DJointName, Rig2DPoint>,
  cam: Pick<Record<Rig2DJointName, Rig2DPoint>, 'neck' | (typeof HEAD_JOINTS)[number]>,
): Record<Rig2DJointName, Rig2DPoint> {
  const dx = joints.neck.x - cam.neck.x,
    dy = joints.neck.y - cam.neck.y,
    dz = joints.neck.z - cam.neck.z;
  const out = { ...joints };
  for (const k of HEAD_JOINTS) out[k] = { x: cam[k].x + dx, y: cam[k].y + dy, z: cam[k].z + dz };
  return out;
}

/**
 * Evaluate a complete 21-joint depth-sorted 2D skeletal frame from a 3D animation state,
 * static OpenPose skeleton, and/or live 3D joint positions.
 */
export function evaluateRig2DFrame(input: Rig2DDriverInput): Rig2DActorFrame {
  const {
    actorId = 'player',
    pose,
    palette,
    stageWidth,
    stageHeight,
    representationMode = 'anime',
    posePreset = 'auto',
    showVitalsFx = true,
    flipX = false,
    elapsedSeconds = 0,
    animationState,
    oralState,
    expressionOverride,
    modAnimations,
    liveJoints3D,
    liveMotion,
  } = input;

  const scales = resolveBodyScale(palette);
  const vitals = resolveRig2DVitals(palette, animationState);
  const isChibi = representationMode === 'chibi';
  // A chibi 3D rig brings its own short joints. Everyone else gets the proportions here.
  const body = input.body2D ?? body2DOf(input.body ?? (isChibi && !liveJoints3D ? CHIBI_SHAPE : undefined));
  const centerX = input.centerX ?? stageWidth * 0.5;
  const groundY = input.groundY ?? stageHeight * 0.91;
  const figureHeightPx = (input.figureHeightPx ?? stageHeight * 0.8) * scales.heightFactor * (isChibi && !input.stageMetres && !body ? 0.78 : 1);

  const yawDeg = input.yawDeg !== undefined ? input.yawDeg : viewAngleToYawDeg(input.viewAngle ?? palette.viewAngle, flipX);
  const viewAngle = input.viewAngle ?? yawDegToViewAngle(yawDeg);
  const camYawRad = (yawDeg * Math.PI) / 180;
  // Standing bipeds draw the body at the drawn 3/4 turn; the head keeps the camera yaw. Taur,
  // serpent and other non-biped lower bodies keep the camera yaw throughout.
  const bipedTurn = !computeTopologyMetrics(resolveBodyPlanDescriptor(palette)).hideBipedalLegs;
  const yawRad = bipedTurn ? drawnBodyYawRad(camYawRad) : camYawRad;
  const cosYaw = Math.cos(yawRad);
  const sinYaw = Math.sin(yawRad);
  const cosCamYaw = Math.cos(camYawRad);
  const sinCamYaw = Math.sin(camYawRad);
  const pitchDeg = clamp(finiteOr(input.pitchDeg, 0), -75, 65);
  const pitchRad = (pitchDeg * Math.PI) / 180;
  const sinPitch = Math.sin(pitchRad);
  const camPitchRad = drawnPitchRad(pitchRad);
  const cosCamPitch = Math.cos(camPitchRad);
  const sinCamPitch = Math.sin(camPitchRad);
  // View flags follow the camera, so the head switches exactly where it always has.
  const isBackView = cosCamYaw < -0.22;
  const isSideView = Math.abs(cosCamYaw) < 0.44;
  const lookBackActive = posePreset === 'look-back' && (isBackView || Math.abs(cosCamYaw) < 0.45);
  const facingSign: 1 | -1 = flipX ? -1 : sinCamYaw >= -0.05 ? 1 : -1;

  // Breathing & exertion
  const breathRate = clamp(finiteOr(animationState?.breathing?.rateBpm, 14), 6, 48);
  const breathDepth = clamp(finiteOr(animationState?.breathing?.depth, 1), 0.2, 2.5);
  const exertionPct = clamp(finiteOr(animationState?.breathing?.exertionPct, 15), 0, 100);
  const exertion = exertionPct / 100;
  const breathWave = liveMotion ? liveMotion.breathWave : Math.sin(elapsedSeconds * ((breathRate / 60) * Math.PI * 2)) * breathDepth;

  // Resolve active mod animation hook (if any) so 2D rig mirrors add-on body loops & oral actions.
  const activeModId = animationState?.activeModAnimationId ?? null;
  const activeModHook = activeModId ? modAnimations?.find((h) => h.id === activeModId) : undefined;
  const bodyLoop: BodyAnimationId = animationState?.bodyLoop ?? activeModHook?.bodyLoop ?? 'idle';

  const effectiveOral: Partial<OralAnimationInput> | undefined =
    activeModHook?.oralAction && !oralState?.action ? { ...oralState, action: activeModHook.oralAction } : oralState;

  const offsets = evaluateBodyLoopOffsets(
    bodyLoop,
    elapsedSeconds,
    breathWave,
    exertion,
    animationState?.bodyParts,
    activeModHook,
    animationState?.seatLegs ?? 'relaxed',
  );
  // Subtle posture modulation from live energy/fatigue & pose presets (contrapposto, look-back, lounge, kneel-poise)
  if (vitals.tiredness > 0.25 && bodyLoop === 'idle') {
    offsets.torsoPitch += vitals.tiredness * 0.1;
    offsets.headPitch += vitals.tiredness * 0.08;
  }
  if (posePreset === 'contrapposto') {
    offsets.hipsDx += 0.036;
    offsets.torsoRoll -= 0.09;
    offsets.lHipSpread += 0.12;
    offsets.lKneeBend += 0.18;
    offsets.rArmSpread += 0.28;
    offsets.rElbowBend += 0.85;
  } else if (posePreset === 'look-back') {
    offsets.torsoYaw += 0.24;
    offsets.headYaw += 0.58;
    offsets.hipsDx += 0.025;
  } else if (posePreset === 'lounge') {
    offsets.hipsDy -= 0.22;
    offsets.torsoPitch = -0.45;
    offsets.lHipPitch = 0.65;
    offsets.rHipPitch = 0.48;
    offsets.lKneeBend = 0.85;
    offsets.rKneeBend = 0.62;
  } else if (posePreset === 'kneel-poise') {
    offsets.hipsDy -= 0.24;
    offsets.lKneeBend = 2.02;
    offsets.rKneeBend = 2.02;
    offsets.lHipSpread = 0.28;
    offsets.rHipSpread = 0.28;
    offsets.torsoRoll += 0.04;
  }
  const face = evaluateFaceState(palette, expressionOverride, animationState, effectiveOral, elapsedSeconds, exertion, liveMotion);

  // Build 3D-space articulated skeleton (metres, Y-up, ~1.68m tall), blending base SkeletonPose with bodyLoop offsets.
  let joints: Record<Rig2DJointName, Rig2DPoint>;
  const projectedLive = liveJoints3D
    ? project3DJointsTo2D(liveJoints3D, centerX, groundY, figureHeightPx, yawRad, flipX, input.stageMetres, pitchRad)
    : null;
  // The head joints as the camera sees them, moved onto the body's neck (see headAtCamera).
  const liveHeadAtCamera =
    projectedLive && liveJoints3D && yawRad !== camYawRad
      ? project3DJointsTo2D(liveJoints3D, centerX, groundY, figureHeightPx, camYawRad, flipX, input.stageMetres, pitchRad)
      : null;
  const projectWorld =
    projectedLive && liveJoints3D
      ? (makeRig2DWorldProjector(liveJoints3D, centerX, groundY, figureHeightPx, yawRad, flipX, input.stageMetres, pitchRad) ?? undefined)
      : undefined;

  const livePelvis =
    projectWorld && liveJoints3D?.lHip && liveJoints3D.rHip && liveJoints3D.neck
      ? pelvisAxes(liveJoints3D.lHip, liveJoints3D.rHip, liveJoints3D.neck)
      : null;

  if (projectedLive) {
    joints = projectedLive;
  } else {
    // Derive subtle stance bias from static SkeletonPose when in pose-static or cutscene beats.
    const poseBias = bodyLoop === 'pose-static' ? 0.92 : 0.35;
    const poseHipCenterX = ((pose?.lHip?.x ?? 0.45) + (pose?.rHip?.x ?? 0.55)) * 0.5;
    const poseHipCenterY = ((pose?.lHip?.y ?? 0.52) + (pose?.rHip?.y ?? 0.52)) * 0.5;
    const pxPerM = figureHeightPx / 1.68;

    const shHalf = 0.148 * scales.shoulderFactor * (body?.shoulder ?? 1);
    const hipHalf = 0.094 * scales.hipFactor * (body?.hip ?? 1);
    const torsoLen = 0.46 * (body?.torso ?? 1);
    const headScale = scales.headFactor * (body?.head ?? 1);
    const headUp = (0.078 + 0.14 * scales.headFactor * 0.52) * (body ? headRise(body) : 1);
    const upperArmLen = 0.275 * (body?.upperArm ?? 1);
    const foreArmLen = 0.245 * (body?.foreArm ?? 1);
    const legScale = body?.leg ?? 1;
    const thighLen = 0.43 * legScale;
    const shinLen = 0.42 * legScale;

    const hips3 = {
      x: offsets.hipsDx + (poseHipCenterX - 0.5) * 0.24 * poseBias,
      y: 0.91 + 0.85 * (legScale - 1) + offsets.hipsDy * legScale - (poseHipCenterY - 0.52) * 0.35 * poseBias,
      z: offsets.hipsDz,
    };

    const sinTP = Math.sin(offsets.torsoPitch);
    const cosTP = Math.cos(offsets.torsoPitch);
    const sinTR = Math.sin(offsets.torsoRoll);
    const cosTR = Math.cos(offsets.torsoRoll);
    const sinTY = Math.sin(offsets.torsoYaw);
    const cosTY = Math.cos(offsets.torsoYaw);

    const spine3 = {
      x: hips3.x + sinTR * torsoLen * 0.42,
      y: hips3.y + cosTP * cosTR * torsoLen * 0.42,
      z: hips3.z + sinTP * torsoLen * 0.42,
    };
    const chest3 = {
      x: hips3.x + sinTR * torsoLen * 0.74,
      y: hips3.y + cosTP * cosTR * torsoLen * 0.74 + breathWave * 0.008,
      z: hips3.z + sinTP * torsoLen * 0.74 + breathWave * 0.006,
    };
    const neck3 = {
      x: hips3.x + sinTR * torsoLen,
      y: hips3.y + cosTP * cosTR * torsoLen + breathWave * 0.01,
      z: hips3.z + sinTP * torsoLen,
    };

    const headPitch = offsets.torsoPitch * 0.35 + offsets.headPitch;
    const headYaw = offsets.torsoYaw * 0.5 + offsets.headYaw;
    const head3 = {
      x: neck3.x + Math.sin(offsets.torsoRoll * 0.6) * headUp,
      y: neck3.y + Math.cos(headPitch) * headUp,
      z: neck3.z + Math.sin(headPitch) * headUp,
    };
    const headFwdX = Math.sin(headYaw);
    const headFwdZ = Math.cos(headYaw);
    const nose3 = {
      x: head3.x + headFwdX * 0.095 * headScale,
      y: head3.y - 0.015 * headScale - Math.sin(headPitch) * 0.04,
      z: head3.z + headFwdZ * 0.095 * headScale,
    };
    const eyeOffSide = 0.036 * headScale;
    const earOffSide = 0.075 * headScale;
    const lEye3 = {
      x: head3.x + headFwdX * 0.08 + headFwdZ * eyeOffSide,
      y: head3.y + 0.018 * headScale,
      z: head3.z + headFwdZ * 0.08 - headFwdX * eyeOffSide,
    };
    const rEye3 = {
      x: head3.x + headFwdX * 0.08 - headFwdZ * eyeOffSide,
      y: head3.y + 0.018 * headScale,
      z: head3.z + headFwdZ * 0.08 + headFwdX * eyeOffSide,
    };
    const lEar3 = {
      x: head3.x + headFwdZ * earOffSide,
      y: head3.y + 0.004,
      z: head3.z - headFwdX * earOffSide,
    };
    const rEar3 = {
      x: head3.x - headFwdZ * earOffSide,
      y: head3.y + 0.004,
      z: head3.z + headFwdX * earOffSide,
    };

    // Shoulders sit naturally along the sloped trapezius below the neck base
    const lShoulder3 = {
      x: neck3.x + shHalf * cosTY,
      y: neck3.y - 0.036 + breathWave * 0.005,
      z: neck3.z - shHalf * sinTY,
    };
    const rShoulder3 = {
      x: neck3.x - shHalf * cosTY,
      y: neck3.y - 0.036 + breathWave * 0.005,
      z: neck3.z + shHalf * sinTY,
    };

    const solveArm3 = (
      sh: { x: number; y: number; z: number },
      side: 1 | -1,
      pitch: number,
      spread: number,
      elbowBend: number,
      poseElbowKey: 'lElbow' | 'rElbow',
      poseWristKey: 'lWrist' | 'rWrist',
    ) => {
      const pEl = pose?.[poseElbowKey];
      const pWr = pose?.[poseWristKey];
      const pSh = pose?.[side === 1 ? 'lShoulder' : 'rShoulder'];
      const poseSpreadAdd = pEl && pSh ? ((pEl.x - pSh.x) * side - 0.04) * 1.4 * poseBias : 0;
      const poseLiftAdd = pWr && pSh ? (0.28 - (pWr.y - pSh.y)) * 1.35 * poseBias : 0;
      const effSpread = clamp(spread + poseSpreadAdd, -0.35, 2.2);
      const effPitch = clamp(pitch + poseLiftAdd, -1.2, 2.4);

      const uDirX = Math.sin(effSpread) * side;
      const uDirY = -Math.cos(effSpread) * Math.cos(effPitch);
      const uDirZ = Math.sin(effPitch);
      const elbow = {
        x: sh.x + uDirX * upperArmLen,
        y: sh.y + uDirY * upperArmLen,
        z: sh.z + uDirZ * upperArmLen,
      };
      const fPitch = effPitch + elbowBend;
      const fDirX = Math.sin(effSpread * 0.65) * side * Math.cos(elbowBend * 0.4);
      const fDirY = -Math.cos(fPitch);
      const fDirZ = Math.sin(fPitch);
      const wrist = {
        x: elbow.x + fDirX * foreArmLen,
        y: elbow.y + fDirY * foreArmLen,
        z: elbow.z + fDirZ * foreArmLen,
      };
      return { elbow, wrist };
    };

    const lArm = solveArm3(lShoulder3, 1, offsets.lArmPitch, offsets.lArmSpread, offsets.lElbowBend, 'lElbow', 'lWrist');
    const rArm = solveArm3(rShoulder3, -1, offsets.rArmPitch, offsets.rArmSpread, offsets.rElbowBend, 'rElbow', 'rWrist');

    const lHip3 = { x: hips3.x + hipHalf, y: hips3.y - 0.02, z: hips3.z };
    const rHip3 = { x: hips3.x - hipHalf, y: hips3.y - 0.02, z: hips3.z };

    const solveLeg3 = (hip: { x: number; y: number; z: number }, side: 1 | -1, pitch: number, spread: number, kneeBend: number) => {
      const tDirX = Math.sin(spread) * side;
      const tDirY = -Math.cos(spread) * Math.cos(pitch);
      const tDirZ = Math.sin(pitch);
      const knee = {
        x: hip.x + tDirX * thighLen,
        y: hip.y + tDirY * thighLen,
        z: hip.z + tDirZ * thighLen,
      };
      const sPitch = pitch - kneeBend;
      const sDirX = Math.sin(spread * 0.55) * side;
      const sDirY = -Math.cos(sPitch);
      const sDirZ = Math.sin(sPitch);
      const ankle = {
        x: knee.x + sDirX * shinLen,
        y: knee.y + sDirY * shinLen,
        z: knee.z + sDirZ * shinLen,
      };
      return { knee, ankle };
    };

    const lLeg = solveLeg3(lHip3, 1, offsets.lHipPitch, offsets.lHipSpread, offsets.lKneeBend);
    const rLeg = solveLeg3(rHip3, -1, offsets.rHipPitch, offsets.rHipSpread, offsets.rKneeBend);

    if (input.keyframed && pose && !activeModHook) {
      // Keep the rig's segment lengths. Compressed 2D segments bend toward the camera
      // while the keyframes cross, avoiding a sudden flip at coincident joints.
      function orient(start: typeof hips3, end: typeof hips3, a: SkeletonPose['neck'], b: SkeletonPose['neck'], length: number) {
        const x = (b.x - a.x) * 2,
          y = (a.y - b.y) * 2;
        const projected = Math.hypot(x, y);
        const depth = Math.max(0, length * 0.8 - projected);
        const k = length / Math.hypot(x, y, depth);
        end.x = start.x + x * k;
        end.y = start.y + y * k;
        end.z = start.z + depth * k;
      }
      for (const side of ['l', 'r'] as const) {
        const arm = side === 'l' ? lArm : rArm,
          leg = side === 'l' ? lLeg : rLeg;
        const shoulder = side === 'l' ? lShoulder3 : rShoulder3,
          hip = side === 'l' ? lHip3 : rHip3;
        orient(shoulder, arm.elbow, pose[`${side}Shoulder`], pose[`${side}Elbow`], upperArmLen);
        orient(arm.elbow, arm.wrist, pose[`${side}Elbow`], pose[`${side}Wrist`], foreArmLen);
        orient(hip, leg.knee, pose[`${side}Hip`], pose[`${side}Knee`], thighLen);
        orient(leg.knee, leg.ankle, pose[`${side}Knee`], pose[`${side}Ankle`], shinLen);
      }
    }

    // Ground the lowest foot/knee cleanly to groundY so kneeling/standing/walk never float off the floor.
    const min3Y = Math.min(lLeg.ankle.y, rLeg.ankle.y, lLeg.knee.y, rLeg.knee.y, hips3.y - 0.14);
    const floorShiftY = Math.max(0, 0.05 - min3Y) - Math.max(0, min3Y - 0.05) * (bodyLoop === 'lying' || bodyLoop === 'lying-reclined' ? 0.5 : 0.85);

    const pivotY = hips3.y;
    const pitchMix = clamp(Math.abs(sinCamPitch), 0, 1);
    const flipSign = flipX ? -1 : 1;
    const projAt =
      (cy: number, sy: number) =>
      (v: { x: number; y: number; z: number }): Rig2DPoint => {
        const rx = v.x;
        const rz = v.z;
        const px = (rx * cy + rz * sy) * flipSign;
        const pz = -rx * sy + rz * cy;
        const dy = v.y - pivotY;
        const py = dy * cosCamPitch - pz * sinCamPitch;
        const az = dy * sinCamPitch + pz * cosCamPitch;
        const persp = lerp(1, clamp(3.8 / Math.max(1.4, 3.8 - az), 0.78, 1.2), pitchMix);
        return {
          x: centerX + px * persp * pxPerM,
          y: groundY - (pivotY + floorShiftY + py * persp) * pxPerM,
          z: az,
        };
      };
    const proj = projAt(cosYaw, sinYaw);
    const projCam = projAt(cosCamYaw, sinCamYaw);

    joints = {
      hips: proj(hips3),
      spine: proj(spine3),
      chest: proj(chest3),
      neck: proj(neck3),
      head: proj(head3),
      nose: proj(nose3),
      lEye: proj(lEye3),
      rEye: proj(rEye3),
      lEar: proj(lEar3),
      rEar: proj(rEar3),
      lShoulder: proj(lShoulder3),
      lElbow: proj(lArm.elbow),
      lWrist: proj(lArm.wrist),
      rShoulder: proj(rShoulder3),
      rElbow: proj(rArm.elbow),
      rWrist: proj(rArm.wrist),
      lHip: proj(lHip3),
      lKnee: proj(lLeg.knee),
      lAnkle: proj(lLeg.ankle),
      rHip: proj(rHip3),
      rKnee: proj(rLeg.knee),
      rAnkle: proj(rLeg.ankle),
    };
    if (yawRad !== camYawRad) {
      joints = headAtCamera(joints, {
        neck: projCam(neck3),
        head: projCam(head3),
        nose: projCam(nose3),
        lEye: projCam(lEye3),
        rEye: projCam(rEye3),
        lEar: projCam(lEar3),
        rEar: projCam(rEar3),
      });
    }
  }
  if (projectedLive && liveHeadAtCamera) joints = headAtCamera(joints, liveHeadAtCamera);

  // Shoulder weld for steep pitch near profile: a rigid camera tilt lifts the near shoulder above the
  // neck, but the flat 2D trunk keeps its shoulder line level there (anime-anatomy-2d sidePitchBlend).
  // Move each shoulder to the trunk's line and carry its elbow and wrist with it, so the arm stays on
  // the body. Identical at pitch 0 and at frontal yaw.
  {
    const absSinYaw = Math.abs(sinYaw);
    const sideT = clamp((absSinYaw - 0.28) / (0.86 - 0.28), 0, 1);
    const weld = sideT * sideT * (3 - 2 * sideT) * clamp(Math.abs(sinCamPitch), 0, 1);
    if (weld > 0 && bodyLoop !== 'couch-side' && bodyLoop !== 'couch-sprawl') {
      const shY = (joints.lShoulder.y + joints.rShoulder.y) * 0.5;
      const shift = (s: 'lShoulder' | 'rShoulder', e: 'lElbow' | 'rElbow', w: 'lWrist' | 'rWrist') => {
        const dy = (shY - joints[s].y) * weld;
        joints[s] = { ...joints[s], y: joints[s].y + dy };
        joints[e] = { ...joints[e], y: joints[e].y + dy };
        joints[w] = { ...joints[w], y: joints[w].y + dy };
      };
      shift('lShoulder', 'lElbow', 'lWrist');
      shift('rShoulder', 'rElbow', 'rWrist');
    }
  }

  // ~1 px per cm at standard height. A live figure is fitted to the frame, so a body type's centimetres come off its joints.
  const unit = body && projectWorld ? projectWorld.pxPerM / 100 : figureHeightPx / 168;
  const pitchMix = clamp(Math.abs(sinCamPitch), 0, 1);
  const perspAt = (z: number) => lerp(1, clamp(3.8 / Math.max(1.4, 3.8 - z), 0.78, 1.2), pitchMix);
  // Match 3D anime rig (~7.2 heads tall); Chibi scales head up to ~3.2 heads tall for playful stylized charm!
  const headPersp = perspAt(joints.head.z);
  const headRadiusPx = clamp((body ? 11.5 * body.head : isChibi ? 21 : 11.5) * unit * scales.headFactor * headPersp, 6, 82 * (body?.head ?? 1));
  // The joint span has already been projected once. Add the transverse
  // depth of an elliptical section so profiles keep a ribcage and pelvis.
  const span = (a: Rig2DPoint, b: Rig2DPoint, breadth: number, depth: number, factor: number) => {
    const p = perspAt((a.z + b.z) * 0.5);
    return Math.hypot(Math.max(Math.hypot(a.x - b.x, a.y - b.y), breadth * unit * factor * p * Math.abs(cosYaw)), depth * unit * factor * p * sinYaw);
  };
  const shoulderWidthPx = span(joints.lShoulder, joints.rShoulder, 33, 22, scales.shoulderFactor * (body?.shoulder ?? 1));
  const hipWidthPx = span(joints.lHip, joints.rHip, 32, 22, scales.hipFactor * (body?.hip ?? 1));
  const waistWidthPx = Math.min(shoulderWidthPx, hipWidthPx) * (0.78 * scales.waistFactor * (body?.waist ?? 1));

  const armUnit = unit * scales.limbFactor * (body?.arm ?? 1);
  const legUnit = unit * scales.limbFactor;
  const uArmR = 3.85 * armUnit;
  const elbowR = 2.95 * armUnit;
  const wristR = 2.1 * armUnit;
  const thighR = 8.45 * legUnit * (body?.thigh ?? 1);
  const kneeR = 4.65 * legUnit * (body?.calf ?? 1);
  const ankleR = 2.85 * legUnit * (body?.calf ?? 1);

  const bones: Record<string, Rig2DBoneSegment> = {
    lowerSpine: makeBone('lowerSpine', 'hips', 'spine', joints, hipWidthPx * 0.44, waistWidthPx * 0.45),
    upperSpine: makeBone('upperSpine', 'spine', 'chest', joints, waistWidthPx * 0.45, shoulderWidthPx * 0.48),
    neck: makeBone('neck', 'chest', 'neck', joints, 5.2 * unit * perspAt(joints.chest.z), 4.4 * unit * perspAt(joints.neck.z)),
    head: makeBone('head', 'neck', 'head', joints, 4.6 * unit * perspAt(joints.neck.z), headRadiusPx),
    lUpperArm: makeBone('lUpperArm', 'lShoulder', 'lElbow', joints, uArmR * perspAt(joints.lShoulder.z), elbowR * perspAt(joints.lElbow.z)),
    lForeArm: makeBone('lForeArm', 'lElbow', 'lWrist', joints, elbowR * perspAt(joints.lElbow.z), wristR * perspAt(joints.lWrist.z)),
    rUpperArm: makeBone('rUpperArm', 'rShoulder', 'rElbow', joints, uArmR * perspAt(joints.rShoulder.z), elbowR * perspAt(joints.rElbow.z)),
    rForeArm: makeBone('rForeArm', 'rElbow', 'rWrist', joints, elbowR * perspAt(joints.rElbow.z), wristR * perspAt(joints.rWrist.z)),
    lThigh: makeBone('lThigh', 'lHip', 'lKnee', joints, thighR * perspAt(joints.lHip.z), kneeR * perspAt(joints.lKnee.z)),
    lShin: makeBone('lShin', 'lKnee', 'lAnkle', joints, kneeR * perspAt(joints.lKnee.z), ankleR * perspAt(joints.lAnkle.z)),
    rThigh: makeBone('rThigh', 'rHip', 'rKnee', joints, thighR * perspAt(joints.rHip.z), kneeR * perspAt(joints.rKnee.z)),
    rShin: makeBone('rShin', 'rKnee', 'rAnkle', joints, kneeR * perspAt(joints.rKnee.z), ankleR * perspAt(joints.rAnkle.z)),
  };

  // Compute anatomical anchors with local orientation & front/side projection basis.
  const effSinYaw = sinYaw * (flipX ? -1 : 1);
  const effSinCamYaw = sinCamYaw * (flipX ? -1 : 1);
  const chestPersp = perspAt(joints.chest.z);
  const chestBounceY = breathWave * 1.15 * unit + offsets.pelvisVelY * 1.8 * unit;
  const shMidY = (joints.lShoulder.y + joints.rShoulder.y) * 0.5;
  const chestPitchY = (3.4 * cosCamPitch + 6.5 * cosYaw * sinCamPitch) * unit * chestPersp;
  const chestLPos: Rig2DPoint = {
    x: lerp(joints.chest.x, joints.lShoulder.x, 0.36) + effSinYaw * 4.2 * unit * chestPersp,
    y: joints.chest.y + chestPitchY + (joints.lShoulder.y - shMidY) * 0.45 + chestBounceY,
    z: joints.chest.z + 0.08 * cosYaw * cosCamPitch,
  };
  const chestRPos: Rig2DPoint = {
    x: lerp(joints.chest.x, joints.rShoulder.x, 0.36) + effSinYaw * 4.2 * unit * chestPersp,
    y: joints.chest.y + chestPitchY + (joints.rShoulder.y - shMidY) * 0.45 + chestBounceY,
    z: joints.chest.z + 0.08 * cosYaw * cosCamPitch,
  };
  const underPitch = clamp(-sinPitch / 0.86, 0, 1);
  const overPitch = clamp(sinPitch / 0.65, 0, 1);
  const sideBlendT = clamp((Math.abs(effSinYaw) - 0.28) / (0.86 - 0.28), 0, 1);
  const pelvisSideBlend = sideBlendT * sideBlendT * (3 - 2 * sideBlendT);
  const pelvisHipHalf = hipWidthPx * 0.54 * (1 + vitals.softness * 0.1 + vitals.gluteScale * 0.06);
  const crotchBaseY =
    joints.hips.y +
    Math.max(pelvisHipHalf * lerp(0.62, 0.72, underPitch) * lerp(1.0, 0.88, overPitch), 8.8 * unit) * lerp(1.0, 1.05, pelvisSideBlend);
  const pelvisCrotchY = crotchBaseY + lerp(0.9, 1.15, underPitch) * unit;
  const lowerCenterPos: Rig2DPoint = {
    x: joints.hips.x + effSinYaw * 4.8 * unit,
    y: joints.hips.y + lerp(6.6, 5.1, underPitch) * unit,
    z: joints.hips.z + 0.07 * cosYaw,
  };
  const rearCenterPos: Rig2DPoint = {
    x: joints.hips.x - effSinYaw * (isSideView ? 6.5 : 2.0) * unit,
    y: joints.hips.y + lerp(4.8, 7.6, underPitch) * unit,
    z: joints.hips.z - 0.09 * cosYaw,
  };
  const faceTilt = drawingTilt(pitchRad) * cosCamYaw;
  const mouthPos: Rig2DPoint = {
    x: lerp(joints.head.x, joints.nose.x, 0.65),
    y: joints.head.y + headRadiusPx * (0.46 * Math.sqrt(1 - faceTilt ** 2) + 0.84 * faceTilt),
    z: joints.nose.z,
  };

  const anchors: Rig2DAnchors = {
    head: makeAnchor(joints.head, { x: joints.head.x, y: joints.head.y - headRadiusPx, z: joints.head.z }, effSinCamYaw, cosCamYaw, cosCamYaw),
    mouth: makeAnchor(mouthPos, joints.head, effSinCamYaw, cosCamYaw, cosCamYaw),
    chest: makeAnchor(joints.chest, joints.neck, effSinYaw, cosYaw, cosYaw),
    chestL: makeAnchor(chestLPos, joints.neck, effSinYaw, cosYaw, cosYaw),
    chestR: makeAnchor(chestRPos, joints.neck, effSinYaw, cosYaw, cosYaw),
    torso: makeAnchor(joints.spine, joints.chest, effSinYaw, cosYaw, cosYaw),
    pelvis: makeAnchor(joints.hips, joints.spine, effSinYaw, cosYaw, cosYaw),
    lowerCenter: makeAnchor(lowerCenterPos, joints.spine, effSinYaw, cosYaw, cosYaw),
    rearCenter: makeAnchor(rearCenterPos, joints.spine, -effSinYaw, -cosYaw, -cosYaw),
    lHand: makeAnchor(joints.lWrist, joints.lElbow, effSinYaw, cosYaw, cosYaw),
    rHand: makeAnchor(joints.rWrist, joints.rElbow, effSinYaw, cosYaw, cosYaw),
  };

  const thighRaised = Math.max(offsets.lHipPitch, offsets.rHipPitch) > 0.55;
  const frontLegBeforeTorso = !thighRaised || Math.abs(cosYaw) > 0.86;
  const armRaisedForward = Math.max(offsets.lArmPitch, offsets.rArmPitch) > 0.35 || offsets.lArmSpread < -0.1 || offsets.rArmSpread < -0.1;
  const frontArmBeforeTorso = Math.abs(cosYaw) > 0.78 && !armRaisedForward && representationMode !== 'chibi';
  const drawOrder: Rig2DDrawPartId[] = isBackView
    ? frontLegBeforeTorso
      ? frontArmBeforeTorso
        ? ['back-arm', 'front-arm', 'back-leg', 'front-leg', 'torso', 'pelvis', 'head', 'back-hair']
        : ['back-arm', 'back-leg', 'front-leg', 'torso', 'pelvis', 'front-arm', 'head', 'back-hair']
      : ['back-arm', 'back-leg', 'torso', 'front-leg', 'pelvis', 'front-arm', 'head', 'back-hair']
    : frontLegBeforeTorso
      ? frontArmBeforeTorso
        ? ['back-hair', 'back-arm', 'front-arm', 'back-leg', 'front-leg', 'torso', 'pelvis', 'head']
        : ['back-hair', 'back-arm', 'back-leg', 'front-leg', 'torso', 'pelvis', 'head', 'front-arm']
      : ['back-hair', 'back-arm', 'back-leg', 'torso', 'front-leg', 'pelvis', 'head', 'front-arm'];

  // A key can bring both wrists across the chest without a procedural arm-pitch offset.
  if (input.keyframed && !activeModHook && cosYaw > 0.78) {
    for (const part of ['back-arm', 'front-arm'] as const) {
      drawOrder.splice(drawOrder.indexOf(part), 1);
      drawOrder.splice(drawOrder.indexOf('head'), 0, part);
    }
  }
  const pxPerMetre = projectWorld?.pxPerM ?? figureHeightPx / 1.68;
  const pelvisFlip = flipX ? -1 : 1;
  const pelvisOx = (joints.lHip.x + joints.rHip.x) * 0.5,
    pelvisOy = (joints.lHip.y + joints.rHip.y) * 0.5;
  const projectPelvis = livePelvis
    ? (x: number, y: number, z: number): Rig2DPoint => {
        const { o, r, u, f } = livePelvis;
        return projectWorld!({
          x: o.x + x * r.x + y * u.x + z * f.x,
          y: o.y + x * r.y + y * u.y + z * f.y,
          z: o.z + x * r.z + y * u.z + z * f.z,
        });
      }
    : (x: number, y: number, z: number): Rig2DPoint => {
        // Same rotation as the live projector, about the 2D hips.
        const px = (x * cosYaw + z * sinYaw) * pelvisFlip;
        const pz = -x * sinYaw + z * cosYaw;
        const py = y * cosCamPitch - pz * sinCamPitch;
        return {
          x: pelvisOx + px * pxPerMetre,
          y: pelvisOy - py * pxPerMetre,
          z: (joints.lHip.z + joints.rHip.z) * 0.5 + y * sinCamPitch + pz * cosCamPitch,
        };
      };

  return {
    actorId,
    stageWidth,
    stageHeight,
    scalePx: body ? unit * 168 : figureHeightPx,
    projectWorld,
    pxPerMetre,
    projectPelvis,
    viewAngle,
    viewYawRad: yawRad,
    headYawRad: camYawRad,
    viewPitchRad: pitchRad,
    representationMode,
    posePreset,
    lookBackActive,
    showVitalsFx,
    elapsedSeconds,
    flipX,
    isBackView,
    isSideView,
    facingSign,
    headRadiusPx,
    ...(body ? { neckGirth: body.neck, hairReach: hairReach(body) } : {}),
    shoulderWidthPx,
    hipWidthPx,
    waistWidthPx,
    pelvisCrotchY,
    bodyLoop,
    activeModAnimationId: activeModId,
    joints,
    bones,
    anchors,
    face,
    vitals,
    dynamics: {
      breathWave,
      chestBounceY,
      pelvisOffsetX: offsets.hipsDx * (figureHeightPx / 1.68),
      pelvisOffsetY: offsets.hipsDy * (figureHeightPx / 1.68),
      pelvisVelocityX: offsets.pelvisVelX,
      pelvisVelocityY: offsets.pelvisVelY,
      swingAngleRad: offsets.swingAngleRad,
      exertionPct,
      hipSpreadRad: (offsets.lHipSpread + offsets.rHipSpread) * 0.5,
      torsoLeanRad: offsets.torsoPitch,
    },
    drawOrder,
  };
}
