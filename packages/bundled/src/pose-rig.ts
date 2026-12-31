import { shabbinessOf, stainsOn } from '@lifesim/mod-style';
import { readCharacterOptions, type CharacterOptions } from './character-options';
import {
  resolveBiology,
  speciesCapabilitiesFor,
  statureProfileFor,
  type BiologyProfile,
  type SpeciesCapabilities,
  liquidColor,
  wetnessOf,
} from '@lifesim/mod-core-life';
export { statureProfileFor };
import { visibleMarks, type SkinMark } from './skin-marks';
// Modular 2D Articulated Skeleton & OpenPose Pose-Template Engine.
// Defines canonical 18-keypoint OpenPose/COCO skeletons for every interactive activity,
// smooth keyframe interpolation, character palette syncing, and exact OpenPose PNG/SVG
// pose-template export for ComfyUI ControlNet OpenPose / DWpose & external AI pipelines.

import { resolveUnderwearHex } from './character-model/clothing-comfort';
import { mixHex } from './character-model/shading-palette';
import { ADULT_AGE, type Character, type Game, type Id } from '@lifesim/engine';
import { armourOn } from '@lifesim/mod-combat';
import {
  dressIn,
  isGown,
  mainLayer,
  outfitOf,
  plainLayer,
  wardrobeOf,
  wearOver,
  type Garb,
  type OutfitDef,
  type SuitLookDef,
  type WornLookDef,
} from './garb';
import {
  handlingProfile,
  type HeadwearProfile,
  type ShoulderBagProfile,
  outerwearPath,
  garmentHandles,
  handleValue,
  type HandleValues,
} from './garment-actions';
import { isAdultHooksAllowed } from './edition';
import {
  airAround,
  airSupplyOf,
  carriedBagsOf,
  digestiveFill,
  bodyConditioningOf,
  bodyHairOf,
  chronicHealthReport,
  identityAnatomyOf,
  medicalStateOf,
  mindStateOf,
  physiqueStateOf,
  placeVenueKind,
  vitalsOf,
  type BodyConditioningMap,
  type BodyHairProfile,
  type PhysiqueState,
} from '@lifesim/mod-core-life';
import {
  rigDimensionKeys,
  type RigDimension,
  type NailFinishId,
  clampPct,
  resolveVisualPalette,
  effectiveCoatColor,
  speciesPigmentFor,
  type SpeciesPigment,
  visualSpecFromCharacter,
  type CharacterVisualSpec,
  resolveModularHair,
  type BoneMaterials,
  boneMaterialsOf,
  type FaceArchetypeId,
} from './procedural-art';
import { resolveDentalChart, type ResolvedDentalChart } from './dental-state';
import { resolvePhysique, type ResolvedPhysique, type RigViewAngle, type TrainingPreviewFocus } from './character-model/physique-engine';

export interface Vec2 {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export type OpenPoseJointName =
  | 'nose'
  | 'neck'
  | 'rShoulder'
  | 'rElbow'
  | 'rWrist'
  | 'lShoulder'
  | 'lElbow'
  | 'lWrist'
  | 'rHip'
  | 'rKnee'
  | 'rAnkle'
  | 'lHip'
  | 'lKnee'
  | 'lAnkle'
  | 'rEye'
  | 'lEye'
  | 'rEar'
  | 'lEar';

export type SkeletonPose = Record<OpenPoseJointName, Vec2>;

export interface PoseCatalogEntry {
  id: string;
  label: string;
  category: 'workout' | 'combat' | 'cardio' | 'mobility' | 'kitchen';
  poseKey: PoseId;
  promptSubject: string;
  backdropHint: string;
}

export type RigContext = 'workout' | 'kitchen' | 'dojo' | 'barista' | 'work' | 'study' | 'selfcare' | 'chore' | 'social' | 'casual';
export type HairStyleKind = 'short' | 'side-part' | 'bob' | 'wavy' | 'long' | 'curly' | 'bun' | 'braids' | 'buzz';
export type ActorExpression = 'happy' | 'focused' | 'tired' | 'strained' | 'calm' | 'blush';
export type RigLayerSlot = 'under-clothes' | 'over-skin' | 'over-clothes' | 'accessory';

export type RigLayerAnchor = 'torso' | 'chest' | 'hips' | 'head';

export interface RigBodyLayer {
  id: string;
  slot: RigLayerSlot;
  /** Optional relative anchor on the actor's computed rig geometry (`'chest'`, `'hips'`, `'torso'`, `'head'`). */
  anchor?: RigLayerAnchor;
  /** Raw SVG shapes/paths using Normalized Rig Coordinates (neck/shoulders/hips computed by mods). */
  svgMarkup?: string;
  /** Optional simple shape descriptors for safe declarative rendering. */
  shape?: 'path' | 'circle' | 'ellipse' | 'rect';
  attrs?: Record<string, string | number>;
  /** True when the registering add-on already paints an equivalent 2D skeletal puppet attachment hook. */
  handledByRig2D?: boolean;
}

export type RigLayerHook = {
  id: string;
  adultOnly?: boolean;
  resolveLayers(ctx: {
    game?: Game | null;
    who?: Id;
    spec: CharacterVisualSpec;
    dressState: string;
    context?: RigContext;
    actorAge?: number;
    customAnatomy?: Record<string, string | boolean | number>;
    viewAngle?: RigViewAngle;
  }): RigBodyLayer[];
};

const RIG_LAYER_HOOKS = new Map<string, RigLayerHook>();

/** Register a custom SVG layer hook for external fantasy, gear, or optional adult/anatomy mods (core ships none). */
export function registerRigBodyLayerHook(hook: RigLayerHook): void {
  if (!hook?.id) return;
  RIG_LAYER_HOOKS.set(hook.id, hook);
}

export function unregisterRigBodyLayerHook(id: string): boolean {
  return RIG_LAYER_HOOKS.delete(id);
}

export function rigBodyLayerHooksOf(opts?: { includeAdult?: boolean }): RigLayerHook[] {
  const allowAdult = !!opts?.includeAdult;
  return [...RIG_LAYER_HOOKS.values()].filter((h) => allowAdult || !h.adultOnly);
}

export type MakeupPresetId = 'none' | 'natural' | 'soft-glam' | 'liner' | 'bold-liner' | 'berry-glam' | 'peach-glow' | 'editorial';

export interface MakeupConfig {
  style?: MakeupPresetId;
  lipColor?: string;
  lipIntensity?: number;
  lipGloss?: number;
  eyeshadowColor?: string;
  eyeshadowIntensity?: number;
  eyelinerStyle?: 'none' | 'tightline' | 'winged' | 'dramatic';
  blushColor?: string;
  blushIntensity?: number;
  highlighterIntensity?: number;
}

export interface RigPalette extends CharacterOptions, BoneMaterials, Partial<Record<RigDimension, number>> {
  skin: string;
  skinShade: string;
  hair: string;
  hairHighlight?: string;
  top: string;
  topAccent: string;
  bottom: string;
  bottomShade?: string;
  shoes: string;
  aura: string;
  outfitKind: 'athletic' | 'dojo' | 'kitchen' | 'barista' | 'work' | 'casual';
  /** Unified Character Actor metadata (populated for both Player & NPCs). */
  actorId?: Id;
  displayName?: string;
  pronouns?: string;
  hairStyle?: HairStyleKind;
  eyeColor?: string;
  heightScale?: number;
  buildScale?: number;
  shoulderScale?: number;
  waistScale?: number;
  chestScale?: number;
  hipScale?: number;
  torsoLenScale?: number;
  legLenScale?: number;
  armScale?: number;
  thighScale?: number;
  headScale?: number;
  chestStyle?: string;
  frameBlendPct?: number;
  chestContourPct?: number;
  pectoralPct?: number;
  bellySoftnessPct?: number;
  abdominalPct?: number;
  ribDepthPct?: number;
  ribWidthPct?: number;
  facialHair?: string;
  glassesStyle?: string;
  earrings?: string;
  freckles?: boolean;
  handlingBag?: { profile: ShoulderBagProfile; stowed: boolean };
  wornBag?: ShoulderBagProfile;
  wornHeadwear?: HeadwearProfile;
  /** Clothes of another age and armour, layer by layer. The style fields stay the nearest plain clothes. */
  garb?: Garb;
  handlingHeadwear?: { profile: HeadwearProfile; stowed: boolean };
  garmentAdjustments?: HandleValues;
  stowedJacket?: { style: string; color: string; accent: string; handles: HandleValues };
  topLayer?: string;
  bottomLayer?: string;
  shoeLayer?: string;
  topStyle?: string;
  bottomStyle?: string;
  shoeStyle?: string;
  underwearTop?: string;
  underwearBottom?: string;
  underwearColor?: string;
  dressState?: 'clothed' | 'basewear' | string;
  customBodyLayers?: RigBodyLayer[];
  expression?: ActorExpression | string;
  headphones?: boolean;
  glasses?: boolean;
  bandage?: boolean;
  sweat?: boolean;
  /** Their clothes and hair: 0 or left out for dry, 1 for dripping. The colours here are the clean, dry ones; see `asWorn`. */
  wet?: number;
  /** How dirty what they have on is, and how much of its colour has gone: 0 to 1 each. */
  grime?: number;
  faded?: number;
  /** What has been spilled on it, as it looks by now: its colour, and how much from 0 to 1. The two that show most. */
  stains?: { color: string; much: number }[];
  flowAura?: boolean;
  /** v2 Modular Face / Hair / Body Composition / 14-Zone Physiology */
  age?: number;
  viewAngle?: RigViewAngle;
  physique?: ResolvedPhysique;
  faceArchetype?: FaceArchetypeId | string;
  speciesModel?: string;
  speciesCapabilities?: SpeciesCapabilities;
  spectralArm?: CharacterVisualSpec['spectralArm'];
  boneWardrobe?: CharacterVisualSpec['boneWardrobe'];
  ghostTouch?: CharacterVisualSpec['ghostTouch'];
  motionStyle?: CharacterVisualSpec['motionStyle'];
  gumColor?: string;
  gumChew?: CharacterVisualSpec['gumChew'];
  bubbleGum?: CharacterVisualSpec['bubbleGum'];
  skinMarks?: SkinMark[];
  tattooStyle?: CharacterVisualSpec['tattooStyle'];
  coatColor?: string;
  // The full coat palette remains available for extensions and portraits.
  // A mixed body also needs the complexion selected before the coat swatch.
  upperSkin?: { skin: string; skinShade: string };
  speciesPigment?: SpeciesPigment;
  tailStyle?: string;
  legStance?: string;
  // Adaptive BodyPlanDescriptor overrides
  lowerBody?: string;
  armPairs?: number | string;
  wingPairs?: number | string;
  wingMount?: string;
  surfaceMedium?: string;
  headMorph?: string;
  genderPresentation?: string;
  // Per-slot bionic & chassis overrides
  leftArmSlot?: string;
  rightArmSlot?: string;
  leftLegSlot?: string;
  rightLegSlot?: string;
  handsSlot?: string;
  feetSlot?: string;
  torsoChassisSlot?: string;
  spineExoskeletonSlot?: string;
  bionicAccentColor?: string;
  // Internal organ & circulatory fluid / thermoregulation overrides
  internalOrganOverride?: string;
  biology?: BiologyProfile;
  repairAbility?: string;
  lungType?: string;
  pumpType?: string;
  abdominalType?: string;
  exchangeModel?: string;
  digestiveFill?: { stomachFill01: number; bowelFill01: number; bladderFill01: number };
  circulatoryFluidId?: string;
  circulatoryFluidHex?: string;
  thermoregulationMode?: string;
  slimeOpacityPct?: number;
  geneticMods?: {
    biolumVeins?: boolean;
    veinHex?: string;
    scalePatch?: boolean;
    chitinPatch?: boolean;
    furPatch?: boolean;
    hornsStyle?: string;
    antennae?: boolean;
    gillSlits?: boolean;
    muscleHyperDef?: number;
  };
  faceShape?: string;
  eyeShape?: string;
  eyeSizePct?: number;
  jawWidthScale?: number;
  /** Animal heads: 0 is a human face and mouth, 1 the full snout. */
  snoutScale?: number;
  chinLengthScale?: number;
  browShape?: string;
  noseStyle?: string;
  lipFullness?: string;
  hairBangs?: string;
  hairBack?: string;
  hairTexture?: string;
  skinUndertone?: string;
  beautyMark?: string;
  scarStyle?: string;
  makeupStyle?: string;
  fingernails?: NailFinishId;
  toenails?: NailFinishId;
  bodyFatPct?: number;
  muscleTonePct?: number;
  /** v3 32-tooth dental tracking + live simulation facial/oral context */
  dental?: ResolvedDentalChart;
  bodyHair?: BodyHairProfile;
  hydrationPct?: number;
  hygienePct?: number;
  energyPct?: number;
  stressPct?: number;
  exertionPct?: number;
  flushPct?: number;
  arousalDilate?: number;
  speaking?: boolean;
  customAnatomy?: Record<string, string | boolean | number>;
  makeupConfig?: MakeupConfig;
  oralState?: {
    mode?: 'auto' | 'rest' | 'speaking' | 'yawn' | 'wide-open' | 'swallow';
    action?: 'auto' | 'rest' | 'speaking' | 'yawn' | 'wide-open' | 'swallow' | 'lick' | 'suck' | 'sip' | 'chew' | 'kiss' | 'blow' | 'insert-cylinder';
    actionSpeed?: number;
    actionIntensity?: number;
    lickStyle?: 'upward-sweep' | 'tip-flicks' | 'side-swirl' | 'lip-lick';
    motionDriver?: 'both' | 'head' | 'hand';
    wetness?: number;
    salivaBridge?: boolean;
    naturalRhythm?: boolean;
    jawOpen?: number;
    /** Lip aperture independent of the jaw, or -1 to follow the expression. */
    lipOpen?: number;
    lipPurse?: number;
    lipRoll?: number;
    cheekPuff?: number;
    /** Diameter of the centered drinking straw in millimeters, or zero to remove it. */
    strawDiameterMm?: number;
    popsicleMode?: 'none' | 'lick' | 'suck';
    throatExpansion?: number;
    tongueOut?: number;
    tongueLift?: number;
    tongueLateral?: number;
    tongueGroove?: number;
    tongueTipCurl?: number;
    speechText?: string;
    swallowTrigger?: number;
    prop?: {
      kind?: 'none' | 'cylinder' | 'oval' | 'straw' | 'popsicle' | 'lollipop' | 'spoon' | 'cup' | string;
      diameterMm?: number;
      aspectRatio?: number;
      lengthMm?: number;
      insertionDepthMm?: number;
      pitchDeg?: number;
      yawDeg?: number;
      animateMotion?: boolean;
      handHeld?: boolean;
    };
  };
}

/** Standard OpenPose 18-keypoint limb connections with canonical ControlNet RGB colors. */
export const OPENPOSE_BONES: readonly { from: OpenPoseJointName; to: OpenPoseJointName; color: string }[] = [
  { from: 'neck', to: 'rShoulder', color: '#ff5500' },
  { from: 'rShoulder', to: 'rElbow', color: '#ffaa00' },
  { from: 'rElbow', to: 'rWrist', color: '#ffff00' },
  { from: 'neck', to: 'lShoulder', color: '#aaff00' },
  { from: 'lShoulder', to: 'lElbow', color: '#55ff00' },
  { from: 'lElbow', to: 'lWrist', color: '#00ff00' },
  { from: 'neck', to: 'rHip', color: '#00ff55' },
  { from: 'rHip', to: 'rKnee', color: '#00ffaa' },
  { from: 'rKnee', to: 'rAnkle', color: '#00ffff' },
  { from: 'neck', to: 'lHip', color: '#00aaff' },
  { from: 'lHip', to: 'lKnee', color: '#0055ff' },
  { from: 'lKnee', to: 'lAnkle', color: '#0000ff' },
  { from: 'neck', to: 'nose', color: '#ff0000' },
  { from: 'nose', to: 'rEye', color: '#aa00ff' },
  { from: 'rEye', to: 'rEar', color: '#ff00ff' },
  { from: 'nose', to: 'lEye', color: '#ff00aa' },
  { from: 'lEye', to: 'lEar', color: '#ff0055' },
];

export const OPENPOSE_JOINT_COLORS: Record<OpenPoseJointName, string> = {
  nose: '#ff0000',
  neck: '#ff5500',
  rShoulder: '#ffaa00',
  rElbow: '#ffff00',
  rWrist: '#aaff00',
  lShoulder: '#55ff00',
  lElbow: '#00ff00',
  lWrist: '#00ff55',
  rHip: '#00ffaa',
  rKnee: '#00ffff',
  rAnkle: '#00aaff',
  lHip: '#0055ff',
  lKnee: '#0000ff',
  lAnkle: '#5500ff',
  rEye: '#aa00ff',
  lEye: '#ff00ff',
  rEar: '#ff00aa',
  lEar: '#ff0055',
};

/** Helper to construct a complete 18-keypoint pose from core body landmarks with automatic face alignment. */
function makePose(
  p: Omit<SkeletonPose, 'rEye' | 'lEye' | 'rEar' | 'lEar'> & {
    facing?: 'front' | 'right' | 'left';
  },
): SkeletonPose {
  const f = p.facing ?? 'front';
  const nx = p.nose.x;
  const ny = p.nose.y;
  const dx = f === 'right' ? 0.012 : f === 'left' ? -0.012 : 0;
  return {
    nose: p.nose,
    neck: p.neck,
    rShoulder: p.rShoulder,
    rElbow: p.rElbow,
    rWrist: p.rWrist,
    lShoulder: p.lShoulder,
    lElbow: p.lElbow,
    lWrist: p.lWrist,
    rHip: p.rHip,
    rKnee: p.rKnee,
    rAnkle: p.rAnkle,
    lHip: p.lHip,
    lKnee: p.lKnee,
    lAnkle: p.lAnkle,
    rEye: { x: nx - 0.014 + dx * 0.5, y: ny - 0.016 },
    lEye: { x: nx + 0.014 + dx * 0.5, y: ny - 0.016 },
    rEar: { x: nx - 0.028 + dx * 0.2, y: ny - 0.01 },
    lEar: { x: nx + 0.028 + dx * 0.2, y: ny - 0.01 },
  };
}

export const BUILTIN_POSES = {
  // ---- 1. Lift Drive & Lockout ----
  'lift-rack': makePose({
    nose: { x: 0.5, y: 0.29 },
    neck: { x: 0.5, y: 0.37 },
    rShoulder: { x: 0.42, y: 0.39 },
    rElbow: { x: 0.37, y: 0.53 },
    rWrist: { x: 0.39, y: 0.42 },
    lShoulder: { x: 0.58, y: 0.39 },
    lElbow: { x: 0.63, y: 0.53 },
    lWrist: { x: 0.61, y: 0.42 },
    rHip: { x: 0.45, y: 0.62 },
    rKnee: { x: 0.41, y: 0.76 },
    rAnkle: { x: 0.43, y: 0.91 },
    lHip: { x: 0.55, y: 0.62 },
    lKnee: { x: 0.59, y: 0.76 },
    lAnkle: { x: 0.57, y: 0.91 },
  }),
  'lift-lockout': makePose({
    nose: { x: 0.5, y: 0.26 },
    neck: { x: 0.5, y: 0.34 },
    rShoulder: { x: 0.42, y: 0.35 },
    rElbow: { x: 0.38, y: 0.23 },
    rWrist: { x: 0.36, y: 0.13 },
    lShoulder: { x: 0.58, y: 0.35 },
    lElbow: { x: 0.62, y: 0.23 },
    lWrist: { x: 0.64, y: 0.13 },
    rHip: { x: 0.46, y: 0.58 },
    rKnee: { x: 0.44, y: 0.74 },
    rAnkle: { x: 0.44, y: 0.91 },
    lHip: { x: 0.54, y: 0.58 },
    lKnee: { x: 0.56, y: 0.74 },
    lAnkle: { x: 0.56, y: 0.91 },
  }),

  // ---- 2. Bodyweight Tempo Pump (Push-ups, Pull-ups, Squats) ----
  'pushup-high': makePose({
    facing: 'right',
    nose: { x: 0.72, y: 0.49 },
    neck: { x: 0.65, y: 0.52 },
    rShoulder: { x: 0.64, y: 0.54 },
    rElbow: { x: 0.65, y: 0.7 },
    rWrist: { x: 0.67, y: 0.86 },
    lShoulder: { x: 0.66, y: 0.56 },
    lElbow: { x: 0.68, y: 0.71 },
    lWrist: { x: 0.7, y: 0.86 },
    rHip: { x: 0.44, y: 0.63 },
    rKnee: { x: 0.31, y: 0.74 },
    rAnkle: { x: 0.19, y: 0.85 },
    lHip: { x: 0.45, y: 0.65 },
    lKnee: { x: 0.32, y: 0.76 },
    lAnkle: { x: 0.21, y: 0.86 },
  }),
  'pushup-low': makePose({
    facing: 'right',
    nose: { x: 0.75, y: 0.71 },
    neck: { x: 0.68, y: 0.73 },
    rShoulder: { x: 0.66, y: 0.74 },
    rElbow: { x: 0.6, y: 0.69 },
    rWrist: { x: 0.67, y: 0.86 },
    lShoulder: { x: 0.68, y: 0.76 },
    lElbow: { x: 0.62, y: 0.72 },
    lWrist: { x: 0.7, y: 0.86 },
    rHip: { x: 0.45, y: 0.77 },
    rKnee: { x: 0.31, y: 0.81 },
    rAnkle: { x: 0.19, y: 0.86 },
    lHip: { x: 0.46, y: 0.79 },
    lKnee: { x: 0.32, y: 0.83 },
    lAnkle: { x: 0.21, y: 0.87 },
  }),
  'pullup-hang': makePose({
    nose: { x: 0.5, y: 0.36 },
    neck: { x: 0.5, y: 0.43 },
    rShoulder: { x: 0.43, y: 0.43 },
    rElbow: { x: 0.41, y: 0.28 },
    rWrist: { x: 0.4, y: 0.14 },
    lShoulder: { x: 0.57, y: 0.43 },
    lElbow: { x: 0.59, y: 0.28 },
    lWrist: { x: 0.6, y: 0.14 },
    rHip: { x: 0.46, y: 0.66 },
    rKnee: { x: 0.45, y: 0.8 },
    rAnkle: { x: 0.47, y: 0.93 },
    lHip: { x: 0.54, y: 0.66 },
    lKnee: { x: 0.55, y: 0.8 },
    lAnkle: { x: 0.53, y: 0.93 },
  }),
  'pullup-top': makePose({
    nose: { x: 0.5, y: 0.13 },
    neck: { x: 0.5, y: 0.21 },
    rShoulder: { x: 0.42, y: 0.23 },
    rElbow: { x: 0.35, y: 0.32 },
    rWrist: { x: 0.4, y: 0.14 },
    lShoulder: { x: 0.58, y: 0.23 },
    lElbow: { x: 0.65, y: 0.32 },
    lWrist: { x: 0.6, y: 0.14 },
    rHip: { x: 0.46, y: 0.45 },
    rKnee: { x: 0.44, y: 0.61 },
    rAnkle: { x: 0.47, y: 0.76 },
    lHip: { x: 0.54, y: 0.45 },
    lKnee: { x: 0.56, y: 0.61 },
    lAnkle: { x: 0.53, y: 0.76 },
  }),
  'studio-stand': makePose({
    nose: { x: 0.504, y: 0.148 },
    neck: { x: 0.5, y: 0.22 },
    rShoulder: { x: 0.428, y: 0.246 },
    rElbow: { x: 0.378, y: 0.398 },
    rWrist: { x: 0.365, y: 0.535 },
    lShoulder: { x: 0.572, y: 0.252 },
    lElbow: { x: 0.622, y: 0.402 },
    lWrist: { x: 0.635, y: 0.538 },
    rHip: { x: 0.458, y: 0.505 },
    rKnee: { x: 0.445, y: 0.715 },
    rAnkle: { x: 0.442, y: 0.92 },
    lHip: { x: 0.542, y: 0.512 },
    lKnee: { x: 0.558, y: 0.72 },
    lAnkle: { x: 0.564, y: 0.92 },
  }),
  'squat-stand': makePose({
    nose: { x: 0.5, y: 0.19 },
    neck: { x: 0.5, y: 0.27 },
    rShoulder: { x: 0.42, y: 0.29 },
    rElbow: { x: 0.38, y: 0.44 },
    rWrist: { x: 0.42, y: 0.55 },
    lShoulder: { x: 0.58, y: 0.29 },
    lElbow: { x: 0.62, y: 0.44 },
    lWrist: { x: 0.58, y: 0.55 },
    rHip: { x: 0.45, y: 0.53 },
    rKnee: { x: 0.43, y: 0.72 },
    rAnkle: { x: 0.43, y: 0.91 },
    lHip: { x: 0.55, y: 0.53 },
    lKnee: { x: 0.57, y: 0.72 },
    lAnkle: { x: 0.57, y: 0.91 },
  }),
  'squat-deep': makePose({
    nose: { x: 0.5, y: 0.38 },
    neck: { x: 0.5, y: 0.46 },
    rShoulder: { x: 0.42, y: 0.48 },
    rElbow: { x: 0.45, y: 0.57 },
    rWrist: { x: 0.49, y: 0.5 },
    lShoulder: { x: 0.58, y: 0.48 },
    lElbow: { x: 0.55, y: 0.57 },
    lWrist: { x: 0.51, y: 0.5 },
    rHip: { x: 0.45, y: 0.71 },
    rKnee: { x: 0.36, y: 0.73 },
    rAnkle: { x: 0.41, y: 0.91 },
    lHip: { x: 0.55, y: 0.71 },
    lKnee: { x: 0.64, y: 0.73 },
    lAnkle: { x: 0.59, y: 0.91 },
  }),

  // ---- 3. Cadence Sprint ----
  'sprint-left': makePose({
    facing: 'right',
    nose: { x: 0.55, y: 0.22 },
    neck: { x: 0.51, y: 0.3 },
    rShoulder: { x: 0.49, y: 0.32 },
    rElbow: { x: 0.4, y: 0.44 },
    rWrist: { x: 0.45, y: 0.52 },
    lShoulder: { x: 0.54, y: 0.33 },
    lElbow: { x: 0.63, y: 0.43 },
    lWrist: { x: 0.67, y: 0.34 },
    rHip: { x: 0.47, y: 0.54 },
    rKnee: { x: 0.61, y: 0.65 },
    rAnkle: { x: 0.55, y: 0.85 },
    lHip: { x: 0.45, y: 0.55 },
    lKnee: { x: 0.37, y: 0.73 },
    lAnkle: { x: 0.27, y: 0.85 },
  }),
  'sprint-right': makePose({
    facing: 'right',
    nose: { x: 0.55, y: 0.2 },
    neck: { x: 0.51, y: 0.28 },
    rShoulder: { x: 0.53, y: 0.31 },
    rElbow: { x: 0.63, y: 0.42 },
    rWrist: { x: 0.68, y: 0.33 },
    lShoulder: { x: 0.48, y: 0.31 },
    lElbow: { x: 0.39, y: 0.43 },
    lWrist: { x: 0.44, y: 0.51 },
    rHip: { x: 0.45, y: 0.53 },
    rKnee: { x: 0.36, y: 0.72 },
    rAnkle: { x: 0.26, y: 0.84 },
    lHip: { x: 0.48, y: 0.53 },
    lKnee: { x: 0.62, y: 0.64 },
    lAnkle: { x: 0.57, y: 0.84 },
  }),

  // ---- 4. Combat Target Pad Combos ----
  'combat-guard': makePose({
    facing: 'right',
    nose: { x: 0.38, y: 0.23 },
    neck: { x: 0.36, y: 0.31 },
    rShoulder: { x: 0.32, y: 0.34 },
    rElbow: { x: 0.37, y: 0.48 },
    rWrist: { x: 0.44, y: 0.36 },
    lShoulder: { x: 0.4, y: 0.34 },
    lElbow: { x: 0.46, y: 0.46 },
    lWrist: { x: 0.49, y: 0.33 },
    rHip: { x: 0.33, y: 0.56 },
    rKnee: { x: 0.29, y: 0.74 },
    rAnkle: { x: 0.27, y: 0.91 },
    lHip: { x: 0.4, y: 0.56 },
    lKnee: { x: 0.45, y: 0.73 },
    lAnkle: { x: 0.44, y: 0.91 },
  }),
  'combat-jab': makePose({
    facing: 'right',
    nose: { x: 0.42, y: 0.23 },
    neck: { x: 0.39, y: 0.31 },
    rShoulder: { x: 0.34, y: 0.34 },
    rElbow: { x: 0.38, y: 0.47 },
    rWrist: { x: 0.44, y: 0.35 },
    lShoulder: { x: 0.44, y: 0.33 },
    lElbow: { x: 0.56, y: 0.33 },
    lWrist: { x: 0.68, y: 0.32 },
    rHip: { x: 0.35, y: 0.56 },
    rKnee: { x: 0.3, y: 0.74 },
    rAnkle: { x: 0.27, y: 0.91 },
    lHip: { x: 0.43, y: 0.56 },
    lKnee: { x: 0.49, y: 0.73 },
    lAnkle: { x: 0.47, y: 0.91 },
  }),
  'combat-cross': makePose({
    facing: 'right',
    nose: { x: 0.44, y: 0.24 },
    neck: { x: 0.4, y: 0.32 },
    rShoulder: { x: 0.43, y: 0.34 },
    rElbow: { x: 0.57, y: 0.34 },
    rWrist: { x: 0.71, y: 0.33 },
    lShoulder: { x: 0.35, y: 0.35 },
    lElbow: { x: 0.39, y: 0.47 },
    lWrist: { x: 0.45, y: 0.36 },
    rHip: { x: 0.36, y: 0.56 },
    rKnee: { x: 0.32, y: 0.74 },
    rAnkle: { x: 0.28, y: 0.91 },
    lHip: { x: 0.44, y: 0.56 },
    lKnee: { x: 0.5, y: 0.73 },
    lAnkle: { x: 0.49, y: 0.91 },
  }),
  'combat-kick': makePose({
    facing: 'right',
    nose: { x: 0.34, y: 0.26 },
    neck: { x: 0.33, y: 0.34 },
    rShoulder: { x: 0.29, y: 0.37 },
    rElbow: { x: 0.26, y: 0.49 },
    rWrist: { x: 0.33, y: 0.41 },
    lShoulder: { x: 0.38, y: 0.36 },
    lElbow: { x: 0.43, y: 0.48 },
    lWrist: { x: 0.46, y: 0.37 },
    rHip: { x: 0.34, y: 0.57 },
    rKnee: { x: 0.33, y: 0.74 },
    rAnkle: { x: 0.33, y: 0.91 },
    lHip: { x: 0.4, y: 0.56 },
    lKnee: { x: 0.55, y: 0.56 },
    lAnkle: { x: 0.7, y: 0.54 },
  }),

  // ---- 5. Breath & Centering Flow (Yoga / Mobility) ----
  'flow-inhale': makePose({
    nose: { x: 0.5, y: 0.25 },
    neck: { x: 0.5, y: 0.33 },
    rShoulder: { x: 0.42, y: 0.35 },
    rElbow: { x: 0.34, y: 0.26 },
    rWrist: { x: 0.42, y: 0.14 },
    lShoulder: { x: 0.58, y: 0.35 },
    lElbow: { x: 0.66, y: 0.26 },
    lWrist: { x: 0.58, y: 0.14 },
    rHip: { x: 0.45, y: 0.62 },
    rKnee: { x: 0.34, y: 0.77 },
    rAnkle: { x: 0.46, y: 0.85 },
    lHip: { x: 0.55, y: 0.62 },
    lKnee: { x: 0.66, y: 0.77 },
    lAnkle: { x: 0.54, y: 0.85 },
  }),
  'flow-exhale': makePose({
    nose: { x: 0.5, y: 0.28 },
    neck: { x: 0.5, y: 0.36 },
    rShoulder: { x: 0.42, y: 0.38 },
    rElbow: { x: 0.35, y: 0.52 },
    rWrist: { x: 0.46, y: 0.48 },
    lShoulder: { x: 0.58, y: 0.38 },
    lElbow: { x: 0.65, y: 0.52 },
    lWrist: { x: 0.54, y: 0.48 },
    rHip: { x: 0.45, y: 0.63 },
    rKnee: { x: 0.35, y: 0.78 },
    rAnkle: { x: 0.46, y: 0.86 },
    lHip: { x: 0.55, y: 0.63 },
    lKnee: { x: 0.65, y: 0.78 },
    lAnkle: { x: 0.54, y: 0.86 },
  }),

  // ---- 6. Kitchen & Home Activities ----
  'cook-prep': makePose({
    facing: 'right',
    nose: { x: 0.46, y: 0.24 },
    neck: { x: 0.45, y: 0.33 },
    rShoulder: { x: 0.38, y: 0.36 },
    rElbow: { x: 0.37, y: 0.52 },
    rWrist: { x: 0.47, y: 0.57 },
    lShoulder: { x: 0.52, y: 0.36 },
    lElbow: { x: 0.57, y: 0.5 },
    lWrist: { x: 0.54, y: 0.58 },
    rHip: { x: 0.42, y: 0.61 },
    rKnee: { x: 0.41, y: 0.77 },
    rAnkle: { x: 0.41, y: 0.92 },
    lHip: { x: 0.51, y: 0.61 },
    lKnee: { x: 0.52, y: 0.77 },
    lAnkle: { x: 0.52, y: 0.92 },
  }),
  'cook-sear': makePose({
    facing: 'right',
    nose: { x: 0.47, y: 0.23 },
    neck: { x: 0.45, y: 0.32 },
    rShoulder: { x: 0.38, y: 0.35 },
    rElbow: { x: 0.36, y: 0.51 },
    rWrist: { x: 0.46, y: 0.47 },
    lShoulder: { x: 0.52, y: 0.35 },
    lElbow: { x: 0.59, y: 0.47 },
    lWrist: { x: 0.64, y: 0.52 },
    rHip: { x: 0.42, y: 0.6 },
    rKnee: { x: 0.41, y: 0.77 },
    rAnkle: { x: 0.41, y: 0.92 },
    lHip: { x: 0.51, y: 0.6 },
    lKnee: { x: 0.53, y: 0.77 },
    lAnkle: { x: 0.53, y: 0.92 },
  }),
  'sink-scrub': makePose({
    facing: 'right',
    nose: { x: 0.48, y: 0.26 },
    neck: { x: 0.46, y: 0.34 },
    rShoulder: { x: 0.39, y: 0.37 },
    rElbow: { x: 0.4, y: 0.53 },
    rWrist: { x: 0.5, y: 0.61 },
    lShoulder: { x: 0.53, y: 0.37 },
    lElbow: { x: 0.58, y: 0.52 },
    lWrist: { x: 0.55, y: 0.62 },
    rHip: { x: 0.42, y: 0.62 },
    rKnee: { x: 0.41, y: 0.78 },
    rAnkle: { x: 0.41, y: 0.92 },
    lHip: { x: 0.51, y: 0.62 },
    lKnee: { x: 0.52, y: 0.78 },
    lAnkle: { x: 0.52, y: 0.92 },
  }),

  // ---- 7. Everyday Life, Study, Café, Self-Care & Creative Poses ----
  'sit-cafe-idle': makePose({
    facing: 'right',
    nose: { x: 0.43, y: 0.27 },
    neck: { x: 0.42, y: 0.36 },
    rShoulder: { x: 0.36, y: 0.39 },
    rElbow: { x: 0.42, y: 0.53 },
    rWrist: { x: 0.54, y: 0.56 },
    lShoulder: { x: 0.48, y: 0.39 },
    lElbow: { x: 0.54, y: 0.52 },
    lWrist: { x: 0.61, y: 0.56 },
    rHip: { x: 0.39, y: 0.63 },
    rKnee: { x: 0.53, y: 0.65 },
    rAnkle: { x: 0.53, y: 0.87 },
    lHip: { x: 0.46, y: 0.63 },
    lKnee: { x: 0.58, y: 0.65 },
    lAnkle: { x: 0.58, y: 0.87 },
  }),
  'sit-cafe-sip': makePose({
    facing: 'right',
    nose: { x: 0.44, y: 0.27 },
    neck: { x: 0.42, y: 0.36 },
    rShoulder: { x: 0.36, y: 0.39 },
    rElbow: { x: 0.44, y: 0.52 },
    rWrist: { x: 0.56, y: 0.55 },
    lShoulder: { x: 0.48, y: 0.39 },
    lElbow: { x: 0.56, y: 0.48 },
    lWrist: { x: 0.51, y: 0.34 },
    rHip: { x: 0.39, y: 0.63 },
    rKnee: { x: 0.53, y: 0.65 },
    rAnkle: { x: 0.53, y: 0.87 },
    lHip: { x: 0.46, y: 0.63 },
    lKnee: { x: 0.58, y: 0.65 },
    lAnkle: { x: 0.58, y: 0.87 },
  }),
  'sit-desk-type': makePose({
    facing: 'right',
    nose: { x: 0.45, y: 0.28 },
    neck: { x: 0.43, y: 0.37 },
    rShoulder: { x: 0.36, y: 0.39 },
    rElbow: { x: 0.43, y: 0.53 },
    rWrist: { x: 0.57, y: 0.54 },
    lShoulder: { x: 0.49, y: 0.39 },
    lElbow: { x: 0.55, y: 0.52 },
    lWrist: { x: 0.64, y: 0.53 },
    rHip: { x: 0.39, y: 0.63 },
    rKnee: { x: 0.53, y: 0.65 },
    rAnkle: { x: 0.52, y: 0.87 },
    lHip: { x: 0.46, y: 0.63 },
    lKnee: { x: 0.58, y: 0.65 },
    lAnkle: { x: 0.57, y: 0.87 },
  }),
  'sit-desk-write': makePose({
    facing: 'right',
    nose: { x: 0.47, y: 0.3 },
    neck: { x: 0.44, y: 0.38 },
    rShoulder: { x: 0.37, y: 0.4 },
    rElbow: { x: 0.46, y: 0.53 },
    rWrist: { x: 0.58, y: 0.56 },
    lShoulder: { x: 0.5, y: 0.4 },
    lElbow: { x: 0.57, y: 0.51 },
    lWrist: { x: 0.63, y: 0.56 },
    rHip: { x: 0.39, y: 0.63 },
    rKnee: { x: 0.53, y: 0.65 },
    rAnkle: { x: 0.52, y: 0.87 },
    lHip: { x: 0.46, y: 0.63 },
    lKnee: { x: 0.58, y: 0.65 },
    lAnkle: { x: 0.57, y: 0.87 },
  }),
  'sit-couch-relax': makePose({
    facing: 'right',
    nose: { x: 0.43, y: 0.32 },
    neck: { x: 0.41, y: 0.4 },
    rShoulder: { x: 0.35, y: 0.43 },
    rElbow: { x: 0.38, y: 0.57 },
    rWrist: { x: 0.49, y: 0.6 },
    lShoulder: { x: 0.47, y: 0.43 },
    lElbow: { x: 0.53, y: 0.56 },
    lWrist: { x: 0.6, y: 0.58 },
    rHip: { x: 0.4, y: 0.65 },
    rKnee: { x: 0.55, y: 0.66 },
    rAnkle: { x: 0.58, y: 0.87 },
    lHip: { x: 0.47, y: 0.65 },
    lKnee: { x: 0.6, y: 0.66 },
    lAnkle: { x: 0.64, y: 0.87 },
  }),
  'sit-couch-lean': makePose({
    facing: 'right',
    nose: { x: 0.45, y: 0.31 },
    neck: { x: 0.42, y: 0.39 },
    rShoulder: { x: 0.36, y: 0.42 },
    rElbow: { x: 0.41, y: 0.55 },
    rWrist: { x: 0.53, y: 0.56 },
    lShoulder: { x: 0.48, y: 0.42 },
    lElbow: { x: 0.54, y: 0.52 },
    lWrist: { x: 0.59, y: 0.45 },
    rHip: { x: 0.4, y: 0.65 },
    rKnee: { x: 0.55, y: 0.66 },
    rAnkle: { x: 0.58, y: 0.87 },
    lHip: { x: 0.47, y: 0.65 },
    lKnee: { x: 0.6, y: 0.66 },
    lAnkle: { x: 0.64, y: 0.87 },
  }),
  'sit-meditate-out': makePose({
    nose: { x: 0.5, y: 0.34 },
    neck: { x: 0.5, y: 0.42 },
    rShoulder: { x: 0.42, y: 0.44 },
    rElbow: { x: 0.37, y: 0.58 },
    rWrist: { x: 0.38, y: 0.68 },
    lShoulder: { x: 0.58, y: 0.44 },
    lElbow: { x: 0.63, y: 0.58 },
    lWrist: { x: 0.62, y: 0.68 },
    rHip: { x: 0.45, y: 0.68 },
    rKnee: { x: 0.33, y: 0.76 },
    rAnkle: { x: 0.48, y: 0.8 },
    lHip: { x: 0.55, y: 0.68 },
    lKnee: { x: 0.67, y: 0.76 },
    lAnkle: { x: 0.52, y: 0.8 },
  }),
  'sit-meditate-in': makePose({
    nose: { x: 0.5, y: 0.32 },
    neck: { x: 0.5, y: 0.4 },
    rShoulder: { x: 0.42, y: 0.42 },
    rElbow: { x: 0.36, y: 0.55 },
    rWrist: { x: 0.45, y: 0.53 },
    lShoulder: { x: 0.58, y: 0.42 },
    lElbow: { x: 0.64, y: 0.55 },
    lWrist: { x: 0.55, y: 0.53 },
    rHip: { x: 0.45, y: 0.68 },
    rKnee: { x: 0.33, y: 0.76 },
    rAnkle: { x: 0.48, y: 0.8 },
    lHip: { x: 0.55, y: 0.68 },
    lKnee: { x: 0.67, y: 0.76 },
    lAnkle: { x: 0.52, y: 0.8 },
  }),
  'stand-shower-wash': makePose({
    nose: { x: 0.5, y: 0.25 },
    neck: { x: 0.5, y: 0.33 },
    rShoulder: { x: 0.42, y: 0.36 },
    rElbow: { x: 0.36, y: 0.42 },
    rWrist: { x: 0.44, y: 0.25 },
    lShoulder: { x: 0.58, y: 0.36 },
    lElbow: { x: 0.64, y: 0.42 },
    lWrist: { x: 0.56, y: 0.25 },
    rHip: { x: 0.46, y: 0.61 },
    rKnee: { x: 0.45, y: 0.76 },
    rAnkle: { x: 0.45, y: 0.91 },
    lHip: { x: 0.54, y: 0.61 },
    lKnee: { x: 0.55, y: 0.76 },
    lAnkle: { x: 0.55, y: 0.91 },
  }),
  'stand-shower-rinse': makePose({
    nose: { x: 0.5, y: 0.24 },
    neck: { x: 0.5, y: 0.32 },
    rShoulder: { x: 0.42, y: 0.35 },
    rElbow: { x: 0.38, y: 0.49 },
    rWrist: { x: 0.44, y: 0.44 },
    lShoulder: { x: 0.58, y: 0.35 },
    lElbow: { x: 0.62, y: 0.49 },
    lWrist: { x: 0.56, y: 0.44 },
    rHip: { x: 0.46, y: 0.61 },
    rKnee: { x: 0.45, y: 0.76 },
    rAnkle: { x: 0.45, y: 0.91 },
    lHip: { x: 0.54, y: 0.61 },
    lKnee: { x: 0.55, y: 0.76 },
    lAnkle: { x: 0.55, y: 0.91 },
  }),
  'stand-barista-pour': makePose({
    facing: 'right',
    nose: { x: 0.46, y: 0.24 },
    neck: { x: 0.45, y: 0.33 },
    rShoulder: { x: 0.38, y: 0.36 },
    rElbow: { x: 0.42, y: 0.49 },
    rWrist: { x: 0.56, y: 0.44 },
    lShoulder: { x: 0.52, y: 0.36 },
    lElbow: { x: 0.58, y: 0.49 },
    lWrist: { x: 0.64, y: 0.52 },
    rHip: { x: 0.42, y: 0.61 },
    rKnee: { x: 0.42, y: 0.77 },
    rAnkle: { x: 0.42, y: 0.92 },
    lHip: { x: 0.51, y: 0.61 },
    lKnee: { x: 0.52, y: 0.77 },
    lAnkle: { x: 0.52, y: 0.92 },
  }),
  'stand-fold-laundry': makePose({
    facing: 'right',
    nose: { x: 0.47, y: 0.25 },
    neck: { x: 0.46, y: 0.34 },
    rShoulder: { x: 0.39, y: 0.37 },
    rElbow: { x: 0.44, y: 0.5 },
    rWrist: { x: 0.55, y: 0.53 },
    lShoulder: { x: 0.53, y: 0.37 },
    lElbow: { x: 0.59, y: 0.49 },
    lWrist: { x: 0.63, y: 0.54 },
    rHip: { x: 0.42, y: 0.61 },
    rKnee: { x: 0.42, y: 0.77 },
    rAnkle: { x: 0.42, y: 0.92 },
    lHip: { x: 0.51, y: 0.61 },
    lKnee: { x: 0.52, y: 0.77 },
    lAnkle: { x: 0.52, y: 0.92 },
  }),
  'stand-paint-stroke': makePose({
    facing: 'right',
    nose: { x: 0.46, y: 0.24 },
    neck: { x: 0.45, y: 0.33 },
    rShoulder: { x: 0.38, y: 0.36 },
    rElbow: { x: 0.4, y: 0.5 },
    rWrist: { x: 0.48, y: 0.49 },
    lShoulder: { x: 0.52, y: 0.36 },
    lElbow: { x: 0.61, y: 0.42 },
    lWrist: { x: 0.68, y: 0.33 },
    rHip: { x: 0.42, y: 0.61 },
    rKnee: { x: 0.41, y: 0.77 },
    rAnkle: { x: 0.41, y: 0.92 },
    lHip: { x: 0.51, y: 0.61 },
    lKnee: { x: 0.53, y: 0.77 },
    lAnkle: { x: 0.54, y: 0.92 },
  }),
} as const satisfies Record<string, SkeletonPose>;

export type PoseId = keyof typeof BUILTIN_POSES;

export const POSE_CATALOG: readonly PoseCatalogEntry[] = [
  {
    id: 'pose.lift-lockout',
    label: 'Barbell Press & Lockout',
    category: 'workout',
    poseKey: 'lift-lockout',
    promptSubject: 'athletic character locking out a barbell overhead in a gym squat rack, full body action pose',
    backdropHint: 'warm gym lighting',
  },
  {
    id: 'pose.pushup-drive',
    label: 'Push-Up Drive',
    category: 'workout',
    poseKey: 'pushup-high',
    promptSubject: 'character performing a crisp push-up on an exercise mat, athletic side profile full body pose',
    backdropHint: 'clean workout mat',
  },
  {
    id: 'pose.pullup-top',
    label: 'Pull-Up Peak',
    category: 'workout',
    poseKey: 'pullup-top',
    promptSubject: 'character pulling chin above a pull-up bar with strong back and arm form, full body action pose',
    backdropHint: 'gym rig bar',
  },
  {
    id: 'pose.squat-deep',
    label: 'Deep Squat Form',
    category: 'workout',
    poseKey: 'squat-deep',
    promptSubject: 'character in a balanced deep athletic squat with steady core and knees aligned, full body pose',
    backdropHint: 'studio floor',
  },
  {
    id: 'pose.sprint-stride',
    label: 'Cadence Sprint Stride',
    category: 'cardio',
    poseKey: 'sprint-left',
    promptSubject: 'character mid-sprint stride in athletic running gear with dynamic forward momentum, full body pose',
    backdropHint: 'running lane motion',
  },
  {
    id: 'pose.combat-cross',
    label: 'Boxing Cross Strike',
    category: 'combat',
    poseKey: 'combat-cross',
    promptSubject: 'martial artist throwing a crisp straight cross punch toward a heavy bag with gloves, full body pose',
    backdropHint: 'warm wooden dojo',
  },
  {
    id: 'pose.combat-kick',
    label: 'High Martial Kick',
    category: 'combat',
    poseKey: 'combat-kick',
    promptSubject: 'martial artist executing a clean roundhouse kick in training attire, full body action pose',
    backdropHint: 'dojo tatami mat',
  },
  {
    id: 'pose.flow-yoga',
    label: 'Yoga Breath & Centering',
    category: 'mobility',
    poseKey: 'flow-inhale',
    promptSubject: 'character seated cross-legged in a serene yoga inhale pose raising arms overhead, full body pose',
    backdropHint: 'calm sunlit studio',
  },
  {
    id: 'pose.cook-sear',
    label: 'Home Chef Skillet Toss',
    category: 'kitchen',
    poseKey: 'cook-sear',
    promptSubject: 'home cook wearing an apron tossing sizzling ingredients in a skillet over a warm stove, three-quarter pose',
    backdropHint: 'cozy kitchen counter',
  },
  {
    id: 'pose.sink-scrub',
    label: 'Kitchen Dishwashing',
    category: 'kitchen',
    poseKey: 'sink-scrub',
    promptSubject: 'character with rolled sleeves washing ceramic dishes in a warm soapy kitchen sink, three-quarter pose',
    backdropHint: 'bright kitchen sink',
  },
];

/** Smoothly interpolate between two 18-keypoint skeletons (`t` clamped to 0..1). */
export function interpolatePose(a: SkeletonPose, b: SkeletonPose, t: number, ease: 'linear' | 'smooth' = 'smooth'): SkeletonPose {
  const raw = Math.max(0, Math.min(1, t));
  const k = ease === 'smooth' ? raw * raw * (3 - 2 * raw) : raw;
  const out = {} as SkeletonPose;
  for (const joint of Object.keys(a) as OpenPoseJointName[]) {
    out[joint] = {
      x: a[joint].x + (b[joint].x - a[joint].x) * k,
      y: a[joint].y + (b[joint].y - a[joint].y) * k,
    };
  }
  return out;
}

/** Build an exact OpenPose color-coded 18-keypoint skeleton SVG string on pure black (#000) background. */
export function openPoseSvgString(pose: SkeletonPose, width = 512, height = 512): string {
  const strokeW = Math.max(4, Math.round(Math.min(width, height) * 0.018));
  const dotR = Math.max(4, Math.round(Math.min(width, height) * 0.014));
  const bones = OPENPOSE_BONES.map(({ from, to, color }) => {
    const a = pose[from];
    const b = pose[to];
    return `<line x1="${(a.x * width).toFixed(1)}" y1="${(a.y * height).toFixed(1)}" x2="${(b.x * width).toFixed(1)}" y2="${(b.y * height).toFixed(1)}" stroke="${color}" stroke-width="${strokeW}" stroke-linecap="round" opacity="0.92"/>`;
  }).join('');
  const joints = (Object.keys(pose) as OpenPoseJointName[])
    .map((k) => {
      const pt = pose[k];
      return `<circle cx="${(pt.x * width).toFixed(1)}" cy="${(pt.y * height).toFixed(1)}" r="${dotR}" fill="${OPENPOSE_JOINT_COLORS[k]}"/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#000000"/>${bones}${joints}</svg>`;
}

/** Data URL of an OpenPose skeleton template SVG (works identically in Node, tests & browsers). */
export function openPoseSvgDataUrl(pose: SkeletonPose, width = 512, height = 512): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(openPoseSvgString(pose, width, height))}`;
}

/** Browser helper: rasterize any 18-keypoint OpenPose skeleton into an exact ControlNet-ready PNG data URL. */
export async function renderOpenPosePng(pose: SkeletonPose, width = 512, height = 512): Promise<string> {
  if (typeof document === 'undefined') return openPoseSvgDataUrl(pose, width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return openPoseSvgDataUrl(pose, width, height);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(4, Math.round(Math.min(width, height) * 0.018));
  for (const { from, to, color } of OPENPOSE_BONES) {
    const a = pose[from];
    const b = pose[to];
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.moveTo(a.x * width, a.y * height);
    ctx.lineTo(b.x * width, b.y * height);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const r = Math.max(4, Math.round(Math.min(width, height) * 0.014));
  for (const k of Object.keys(pose) as OpenPoseJointName[]) {
    const pt = pose[k];
    ctx.fillStyle = OPENPOSE_JOINT_COLORS[k];
    ctx.beginPath();
    ctx.arc(pt.x * width, pt.y * height, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas.toDataURL('image/png');
}

const VALID_HAIR_STYLES = new Set<HairStyleKind>(['short', 'side-part', 'bob', 'wavy', 'long', 'curly', 'bun', 'braids', 'buzz']);

function toScale(pct: string | undefined, lo: number, hi: number, fallback = 1): number {
  const n = Number(clampPct(pct, Math.round(lo * 100), Math.round(hi * 100), Math.round(fallback * 100))) / 100;
  return Math.max(lo, Math.min(hi, n));
}

function mapFacialHairToVisual(fh?: string): string {
  if (fh === 'full') return 'beard';
  if (fh === 'light') return 'stubble';
  if (fh === 'none' || !fh) return 'none';
  return fh;
}

export function profileContour(style?: string) {
  if (style === 'developed') return 100;
  if (style === 'balanced') return 58;
  if (style === 'subtle') return 38;
  if (style === 'bound') return 12;
  if (style === 'flat' || style === 'post-top') return 0;
  return 50;
}

/** Preserve old characters at first edit. Explicit frame weights never follow a profile or pronoun change. */
export function frameBlendOf(pal: Pick<RigPalette, 'frameBlendPct' | 'chestStyle' | 'pronouns'>) {
  if (Number.isFinite(pal.frameBlendPct)) return Math.max(-100, Math.min(100, pal.frameBlendPct!));
  const old = pal.chestStyle === 'developed' ? 82 : pal.chestStyle === 'flat' ? -82 : 0;
  const p = pal.pronouns?.toLowerCase();
  return p?.includes('she') ? Math.max(old, 72) : p === 'he' || p?.includes('he/') ? Math.min(old, -72) : old;
}

function mapChestToVisual(chest?: string): string {
  if (chest === 'balanced') return 'subtle';
  if (chest === 'bound-compressed') return 'bound';
  if (chest === 'post-top-surgery') return 'post-top';
  if (chest === 'flat' || chest === 'subtle' || chest === 'developed' || chest === 'bound' || chest === 'post-top') return chest;
  return 'flat';
}

// Stature profiles are defined in the canonical species registry (`species-registry.ts`).

/** Build a full-body RigPalette directly from a CharacterVisualSpec (works standalone in Character Studio or live in-game). */
export function rigPaletteFromVisualSpec(
  specInput: Partial<CharacterVisualSpec>,
  opts: {
    biologyProfile?: unknown;
    markTime?: number;
    markStarts?: unknown;
    actorId?: Id;
    displayName?: string;
    pronouns?: string;
    bodyFrame?: string;
    chestTrait?: string;
    facialHair?: string;
    dressState?: 'clothed' | 'basewear' | string;
    context?: RigContext;
    age?: number;
    customAnatomy?: Record<string, string | boolean | number>;
    strengthSkill?: number;
    expression?: ActorExpression | string;
    headphones?: boolean;
    hydrationPct?: number;
    hygienePct?: number;
    energyPct?: number;
    stressPct?: number;
    exertionPct?: number;
    flushPct?: number;
    arousalDilate?: number;
    caffeinated?: boolean;
    vitCPct?: number;
    hasToothache?: boolean;
    speaking?: boolean;
    oralState?: RigPalette['oralState'];
    makeupConfig?: MakeupConfig;
    bandage?: boolean;
    sweat?: boolean;
    flowAura?: boolean;
    game?: Game | null;
    conditioning?: BodyConditioningMap | null;
    bodyHair?: BodyHairProfile | null;
    physiqueState?: Pick<PhysiqueState, 'bodyFatPct' | 'locked'> | null;
    viewAngle?: RigViewAngle;
    trainingPreviewLevel?: number;
    trainingPreviewFocus?: TrainingPreviewFocus;
  } = {},
): RigPalette {
  const base = visualSpecFromCharacter({
    id: String(opts.actorId ?? 'player'),
    name: opts.displayName,
    pronouns: opts.pronouns,
    flags: { visualLook: specInput },
  });
  // Use validated Studio choices while preserving legacy mod fields on older looks.
  const genetics: Record<string, string | number | boolean> = {};
  if (base.horns) genetics.geneticHornStyle = base.horns;
  if (base.eyePattern) genetics.geneticEyePattern = base.eyePattern;
  if (base.gills) genetics.geneticGills = base.gills === 'neck';
  if (base.dorsalNodes) genetics.geneticDorsalNodes = base.dorsalNodes === 'spine';
  if (base.subdermalVeins) {
    const colors = { 'cyan-bio': '#38e8ff', 'violet-bio': '#b882ff', 'gold-bio': '#ffcf55' };
    genetics.bioluminescentVeinsPct = base.subdermalVeins === 'none' ? 0 : 80;
    if (base.subdermalVeins !== 'none') genetics.geneticVeinColor = colors[base.subdermalVeins];
  }
  if (Object.keys(genetics).length) opts = { ...opts, customAnatomy: { ...opts.customAnatomy, ...genetics } };
  const spec: CharacterVisualSpec = { ...base, ...specInput };
  const speciesCaps = speciesCapabilitiesFor(spec);
  const pal = resolveVisualPalette(spec);
  const complexion = speciesCaps.humanUpperSkinSplit && spec.coatColor ? resolveVisualPalette({ skin: spec.skin }) : undefined;

  const biology = resolveBiology(spec.speciesModel, opts.biologyProfile);
  const skinMarks = visibleMarks(spec, opts.markTime, opts.markStarts);
  let heightScale = toScale(spec.heightPct, 0.82, 1.18, 1);
  let buildScale = toScale(spec.buildPct, 0.76, 1.32, 1);
  let shoulderScale = toScale(spec.shoulderPct, 0.78, 1.26, 1);
  const waistScale = toScale(spec.waistPct, 0.72, 1.35, 1);
  const chestScale = toScale(spec.chestPct, 0.75, 1.35, 1);
  let hipScale = toScale(spec.hipPct, 0.78, 1.32, 1);
  const torsoLenScale = toScale(spec.torsoLenPct, 0.84, 1.16, 1);
  const legLenScale = toScale(spec.legLenPct, 0.84, 1.16, 1);
  const armScale = toScale(spec.armPct, 0.76, 1.32, 1);
  const thighScale = toScale(spec.thighPct, 0.76, 1.34, 1);
  const headScale = toScale(spec.headPct, 0.86, 1.14, 1);

  if (opts.bodyFrame === 'feminine' && specInput.hipPct === undefined) {
    hipScale = Math.max(hipScale, 1.08);
  } else if (opts.bodyFrame === 'masculine' && specInput.shoulderPct === undefined) {
    shoulderScale = Math.max(shoulderScale, 1.07);
  }
  if ((opts.strengthSkill ?? 0) >= 40) {
    shoulderScale = Math.min(1.18, shoulderScale + 0.04);
  }

  const hairStyle: HairStyleKind = VALID_HAIR_STYLES.has(spec.hairStyle as HairStyleKind) ? (spec.hairStyle as HairStyleKind) : 'short';
  const facialHair =
    specInput.facialHair && specInput.facialHair !== 'none'
      ? specInput.facialHair
      : opts.facialHair && opts.facialHair !== 'none'
        ? mapFacialHairToVisual(opts.facialHair)
        : spec.facialHair;
  const chestStyle = specInput.chestStyle
    ? mapChestToVisual(specInput.chestStyle)
    : opts.chestTrait
      ? mapChestToVisual(opts.chestTrait)
      : mapChestToVisual(spec.chestStyle);

  const suppliedAge = opts.game && opts.actorId ? opts.game.world.characters[opts.actorId]?.age : opts.age;
  const rawAge = typeof suppliedAge === 'number' && Number.isFinite(suppliedAge) ? suppliedAge : undefined;
  const isAdult = rawAge !== undefined && rawAge >= ADULT_AGE;
  const allowAdult = isAdult && isAdultHooksAllowed(rawAge);
  const requestedDress = opts.dressState || 'clothed';
  const dressState = requestedDress === 'uncensored' && !allowAdult ? 'basewear' : requestedDress;
  const glassesStyle = spec.glasses || 'none';
  const context = opts.context ?? 'casual';
  const viewAngle: RigViewAngle = opts.viewAngle ?? 'three-quarter';
  const conditioning = opts.conditioning ?? (opts.game && opts.actorId ? bodyConditioningOf(opts.game, opts.actorId) : null);
  const physState =
    opts.physiqueState ?? (opts.game && opts.actorId ? physiqueStateOf(opts.game, opts.actorId, Number(spec.bodyFatPct ?? 22)) : null);
  const physique = resolvePhysique({
    spec,
    conditioning,
    physiqueState: physState,
    bodyFrame: opts.bodyFrame,
    strengthSkill: opts.strengthSkill,
    age: rawAge ?? 26,
    trainingPreviewLevel: opts.trainingPreviewLevel,
    trainingPreviewFocus: opts.trainingPreviewFocus,
  });

  const stature = statureProfileFor(spec);
  const actorBase = {
    skin: pal.skin,
    skinShade: pal.skinShade,
    ...(complexion ? { upperSkin: { skin: complexion.skin, skinShade: complexion.skinShade } } : {}),
    hair: pal.hair,
    hairHighlight: pal.hairHighlight,
    actorId: opts.actorId,
    displayName: opts.displayName ?? 'You',
    pronouns: opts.pronouns,
    hairStyle,
    eyeColor: pal.eyeColor,
    heightScale: heightScale * (stature?.height ?? 1),
    buildScale: buildScale * (stature?.build ?? 1),
    shoulderScale: shoulderScale * (stature?.shoulder ?? 1),
    waistScale: waistScale * (stature?.waist ?? 1),
    chestScale,
    hipScale: hipScale * (stature?.hip ?? 1),
    torsoLenScale: torsoLenScale * (stature?.torso ?? 1),
    legLenScale: legLenScale * (stature?.leg ?? 1),
    armScale,
    thighScale,
    headScale: headScale * (stature?.head ?? 1),
    chestStyle,
    frameBlendPct: base.frameBlendPct !== undefined ? Number(base.frameBlendPct) : frameBlendOf({ chestStyle, pronouns: opts.pronouns }),
    ...(base.chestContourPct !== undefined ? { chestContourPct: Number(base.chestContourPct) } : {}),
    ...Object.fromEntries(rigDimensionKeys.filter((k) => base[k] !== undefined).map((k) => [k, Number(base[k])])),
    ...(stature
      ? {
          upperArmLenPct: Number(base.upperArmLenPct ?? 100) * stature.reach,
          forearmLenPct: Number(base.forearmLenPct ?? 100) * stature.reach,
          handPct: Number(base.handPct ?? 100) * Math.sqrt(stature.reach) * (stature.hand ?? 1),
          footPct: Number(base.footPct ?? 100) * Math.sqrt(stature.reach) * (stature.foot ?? 1),
          ...(stature.neckLen ? { neckLenPct: Number(base.neckLenPct ?? 100) * stature.neckLen } : {}),
          ...(stature.neckGirth ? { neckPct: Number(base.neckPct ?? 100) * stature.neckGirth } : {}),
        }
      : {}),
    ...(base.ribWidthPct !== undefined ? { ribWidthPct: Number(base.ribWidthPct) } : {}),
    ...(base.ribDepthPct !== undefined ? { ribDepthPct: Number(base.ribDepthPct) } : {}),
    ...(base.abdominalPct !== undefined ? { abdominalPct: Number(base.abdominalPct) } : {}),
    ...(base.bellySoftnessPct !== undefined ? { bellySoftnessPct: Number(base.bellySoftnessPct) } : {}),
    ...(base.pectoralPct !== undefined ? { pectoralPct: Number(base.pectoralPct) } : {}),
    facialHair,
    glassesStyle,
    glasses: glassesStyle !== 'none',
    earrings: spec.earrings || 'none',
    freckles: spec.freckles === 'light',
    topStyle: spec.topStyle || 'tee',
    bottomStyle: spec.bottomStyle || 'jeans',
    bottomShade: pal.bottomShade,
    shoeStyle: spec.shoeStyle || 'sneakers',
    ...(spec.underwearTop ? { underwearTop: spec.underwearTop } : {}),
    ...(spec.underwearBottom ? { underwearBottom: spec.underwearBottom } : {}),
    ...(spec.underwearColor ? { underwearColor: resolveUnderwearHex(spec.underwearColor) } : {}),
    dressState,
    expression: opts.expression ?? spec.expression ?? 'calm',
    headphones: !!opts.headphones,
    bandage: !!opts.bandage,
    sweat: !!opts.sweat,
    flowAura: !!opts.flowAura,
    age: rawAge,
    viewAngle,
    physique,
    faceArchetype: spec.faceArchetype,
    ...(spec.speciesModel ? { speciesModel: spec.speciesModel } : {}),
    speciesCapabilities: speciesCaps,
    ...(speciesCaps.skeletal
      ? {
          spectralArm: spec.spectralArm ?? 'attached',
          boneWardrobe: spec.boneWardrobe ?? (dressState === 'uncensored' && allowAdult ? 'bones' : 'outfit'),
        }
      : {}),
    ...(speciesCaps.spectral ? { ghostTouch: spec.ghostTouch ?? 'phase' } : {}),
    ...(spec.motionStyle ? { motionStyle: spec.motionStyle } : {}),
    ...(spec.gumColor && /^#[0-9a-f]{6}$/i.test(spec.gumColor) ? { gumColor: spec.gumColor } : {}),
    ...(spec.gumChew ? { gumChew: spec.gumChew } : {}),
    ...(spec.bubbleGum ? { bubbleGum: spec.bubbleGum } : {}),
    ...(skinMarks.length ? { skinMarks } : {}),
    ...(spec.tattooStyle ? { tattooStyle: spec.tattooStyle } : {}),
    ...(() => {
      const effectiveCoat = effectiveCoatColor(spec);
      return effectiveCoat ? { coatColor: effectiveCoat, speciesPigment: speciesPigmentFor(spec) } : {};
    })(),
    ...(spec.tailStyle ? { tailStyle: spec.tailStyle } : {}),
    ...(spec.legStance && spec.legStance !== 'auto' ? { legStance: spec.legStance } : {}),
    ...(spec.lowerBody ? { lowerBody: spec.lowerBody } : {}),
    ...(spec.armPairs ? { armPairs: spec.armPairs } : {}),
    ...(spec.wingPairs ? { wingPairs: spec.wingPairs } : {}),
    ...(spec.wingMount ? { wingMount: spec.wingMount } : {}),
    ...boneMaterialsOf(spec),
    ...(spec.surfaceMedium ? { surfaceMedium: spec.surfaceMedium } : {}),
    ...(spec.headMorph ? { headMorph: spec.headMorph } : {}),
    ...(spec.genderPresentation ? { genderPresentation: spec.genderPresentation } : {}),
    ...(spec.leftArmSlot ? { leftArmSlot: spec.leftArmSlot } : {}),
    ...(spec.rightArmSlot ? { rightArmSlot: spec.rightArmSlot } : {}),
    ...(spec.leftLegSlot ? { leftLegSlot: spec.leftLegSlot } : {}),
    ...(spec.rightLegSlot ? { rightLegSlot: spec.rightLegSlot } : {}),
    ...(spec.handsSlot ? { handsSlot: spec.handsSlot } : {}),
    ...(spec.feetSlot ? { feetSlot: spec.feetSlot } : {}),
    ...(spec.torsoChassisSlot ? { torsoChassisSlot: spec.torsoChassisSlot } : {}),
    ...(spec.spineExoskeletonSlot ? { spineExoskeletonSlot: spec.spineExoskeletonSlot } : {}),
    ...(spec.circulatoryFluidId ? { circulatoryFluidId: spec.circulatoryFluidId } : {}),
    ...(spec.thermoregulationMode ? { thermoregulationMode: spec.thermoregulationMode } : {}),
    ...(spec.internalOrganOverride ? { internalOrganOverride: spec.internalOrganOverride } : {}),
    biology,
    ...readCharacterOptions({ ...spec }),
    ...(spec.repairAbility ? { repairAbility: spec.repairAbility } : {}),
    ...(spec.lungType ? { lungType: spec.lungType } : {}),
    ...(spec.pumpType ? { pumpType: spec.pumpType } : {}),
    ...(spec.abdominalType ? { abdominalType: spec.abdominalType } : {}),
    ...(spec.exchangeModel ? { exchangeModel: spec.exchangeModel } : {}),
    faceShape: spec.faceShape,
    eyeShape: spec.eyeShape,
    eyeSizePct: Number(clampPct(spec.eyeSizePct, 85, 118)),
    jawWidthScale: toScale(spec.jawWidthPct, 0.8, 1.2, 1),
    ...(spec.snoutPct !== undefined ? { snoutScale: toScale(spec.snoutPct, 0, 1.2, 1) } : {}),
    chinLengthScale: toScale(spec.chinLengthPct, 0.8, 1.2, 1),
    browShape: spec.browShape,
    noseStyle: spec.noseStyle,
    lipFullness: spec.lipFullness,
    hairBangs: spec.hairBangs,
    hairBack: spec.hairBack,
    hairTexture: spec.hairTexture,
    skinUndertone: spec.skinUndertone,
    beautyMark: spec.beautyMark,
    scarStyle: spec.scarStyle,
    makeupStyle: spec.makeupStyle,
    ...(base.fingernails ? { fingernails: base.fingernails } : {}),
    ...(base.toenails ? { toenails: base.toenails } : {}),
    bodyFatPct: physique.bodyFatPct,
    muscleTonePct: Number(spec.muscleTonePct ?? 32),
    dental: resolveDentalChart(spec, {
      actorId: opts.actorId ? String(opts.actorId) : undefined,
      age: rawAge ?? 26,
      hygienePct: opts.hygienePct,
      hydrationPct: opts.hydrationPct,
      vitCPct: opts.vitCPct,
      caffeinated: opts.caffeinated,
      hasToothache: opts.hasToothache,
    }),
    hydrationPct: opts.hydrationPct ?? 78,
    hygienePct: opts.hygienePct ?? 80,
    energyPct: opts.energyPct ?? 75,
    stressPct: opts.stressPct ?? 15,
    exertionPct: opts.exertionPct ?? (context === 'workout' || context === 'dojo' ? 72 : 14),
    flushPct: opts.flushPct ?? physique.pumpFlush,
    arousalDilate: opts.arousalDilate ?? (spec.expression === 'excited' || spec.expression === 'surprised' ? 0.55 : 0.25),
    speaking: opts.speaking,
    oralState: opts.oralState,
    ...(opts.makeupConfig ? { makeupConfig: opts.makeupConfig } : {}),
    ...(opts.customAnatomy ? { customAnatomy: opts.customAnatomy } : {}),
    ...(opts.bodyHair ? { bodyHair: opts.bodyHair } : {}),
  };

  const activeHooks = rigBodyLayerHooksOf({ includeAdult: allowAdult });
  const customBodyLayers = activeHooks.length
    ? activeHooks.flatMap((h) =>
        h.resolveLayers({
          game: opts.game,
          who: opts.actorId,
          spec,
          dressState,
          context,
          actorAge: rawAge,
          customAnatomy: opts.customAnatomy,
          viewAngle,
        }),
      )
    : undefined;

  if (dressState === 'basewear' || dressState === 'uncensored') {
    // The skeletal rig retains fabric in figure mode. Use its actual
    // garment palette instead of tinting the fabric like tissue.
    const skinLayer = dressState === 'uncensored' && !speciesCaps.skeletal;
    return {
      ...actorBase,
      top: skinLayer ? pal.skinShade : '#334155',
      topAccent: skinLayer ? pal.skinShade : '#475569',
      topStyle: 'tank',
      bottom: skinLayer ? pal.skinShade : '#1e293b',
      bottomShade: skinLayer ? pal.skinShade : '#0f172a',
      bottomStyle: 'shorts',
      shoes: pal.skinShade,
      shoeStyle: 'sandals',
      aura: '#38bdf8',
      outfitKind: 'athletic',
      ...(customBodyLayers?.length ? { customBodyLayers } : {}),
    };
  }

  if (context === 'dojo') {
    return {
      ...actorBase,
      top: '#f1f5f9',
      topAccent: '#ef4444',
      topStyle: 'jacket',
      bottom: '#e2e8f0',
      bottomShade: '#cbd5e1',
      bottomStyle: 'jeans',
      shoes: '#cbd5e1',
      aura: '#f87171',
      outfitKind: 'dojo',
      ...(customBodyLayers?.length ? { customBodyLayers } : {}),
    };
  }
  if (context === 'kitchen') {
    return {
      ...actorBase,
      top: pal.top,
      topAccent: '#fef3c7',
      bottom: pal.bottom,
      shoes: pal.shoes,
      aura: '#fbbf24',
      outfitKind: 'kitchen',
      ...(customBodyLayers?.length ? { customBodyLayers } : {}),
    };
  }
  if (context === 'barista') {
    return {
      ...actorBase,
      top: pal.top,
      topAccent: '#f59e0b',
      bottom: pal.bottom,
      shoes: pal.shoes,
      aura: '#f59e0b',
      outfitKind: 'barista',
      ...(customBodyLayers?.length ? { customBodyLayers } : {}),
    };
  }
  const patrolGuard = opts.game?.world.characters[opts.actorId ?? '']?.flags?.patrolGuard as
    { uniformMain?: string; uniformTrim?: string } | undefined;
  if (patrolGuard?.uniformMain) {
    return {
      ...actorBase,
      top: patrolGuard.uniformMain,
      topAccent: patrolGuard.uniformTrim ?? '#f8fafc',
      topStyle: 'jacket',
      bottom: '#1e293b',
      bottomShade: '#0f172a',
      shoes: '#0f172a',
      aura: patrolGuard.uniformTrim ?? '#38bdf8',
      outfitKind: 'work',
      ...(customBodyLayers?.length ? { customBodyLayers } : {}),
    };
  }
  const industryWorker = opts.game?.world.characters[opts.actorId ?? '']?.flags?.industryWorker as
    { uniformMain?: string; uniformTrim?: string } | undefined;
  if (industryWorker?.uniformMain) {
    return {
      ...actorBase,
      top: industryWorker.uniformMain,
      topAccent: industryWorker.uniformTrim ?? '#facc15',
      topStyle: 'button-up',
      bottom: '#1f2937',
      bottomShade: '#0f172a',
      shoes: '#0f172a',
      aura: industryWorker.uniformTrim ?? '#facc15',
      outfitKind: 'work',
      ...(customBodyLayers?.length ? { customBodyLayers } : {}),
    };
  }
  if (context === 'work') {
    return {
      ...actorBase,
      top: '#334155',
      topAccent: '#38bdf8',
      topStyle: 'button-up',
      bottom: '#1e293b',
      bottomShade: '#0f172a',
      shoes: '#0f172a',
      aura: '#38bdf8',
      outfitKind: 'work',
      ...(customBodyLayers?.length ? { customBodyLayers } : {}),
    };
  }
  if (context === 'workout') {
    return {
      ...actorBase,
      top: pal.top,
      topAccent: pal.topAccent,
      topStyle: spec.topStyle === 'dress' || spec.topStyle === 'jacket' || spec.topStyle === 'button-up' ? 'tank' : spec.topStyle || 'tank',
      bottom: '#1e293b',
      bottomShade: '#0f172a',
      bottomStyle: spec.bottomStyle === 'skirt' || spec.bottomStyle === 'jeans' ? 'joggers' : spec.bottomStyle || 'shorts',
      shoes: pal.shoes,
      shoeStyle: 'sneakers',
      aura: '#4ade80',
      outfitKind: 'athletic',
      ...(customBodyLayers?.length ? { customBodyLayers } : {}),
    };
  }
  return {
    ...actorBase,
    top: pal.top,
    topAccent: pal.topAccent,
    bottom: pal.bottom,
    shoes: pal.shoes,
    aura: context === 'selfcare' ? '#c084fc' : context === 'social' ? '#f472b6' : '#38bdf8',
    outfitKind: 'casual',
    ...(spec.topLayer !== 'removed' && (outerwearPath(spec.topStyle) || garmentHandles.some(({ styles }) => styles.some((s) => s === spec.topStyle)))
      ? {
          garmentAdjustments: Object.fromEntries(garmentHandles.map(({ key }) => [key, handleValue(Number(spec[key]))])),
        }
      : {}),
    ...(spec.topLayer === 'removed' && outerwearPath(spec.topStyle)
      ? {
          stowedJacket: {
            style: spec.topStyle!,
            color: pal.top,
            accent: pal.topAccent,
            handles: Object.fromEntries(garmentHandles.map(({ key }) => [key, handleValue(Number(spec[key]))])),
          },
        }
      : {}),
    // Keep uniforms and explicit dress modes authoritative. The SVG renderer
    // uses the base layer fallback while 3D selects the exact coverage masks.
    ...(spec.topLayer === 'removed' ? { topLayer: 'removed', topStyle: 'tank', top: '#475569', topAccent: '#334155' } : {}),
    ...(spec.bottomLayer === 'removed' ? { bottomLayer: 'removed', bottomStyle: 'shorts', bottom: '#334155', bottomShade: '#1e293b' } : {}),
    ...(spec.shoeLayer === 'removed' ? { shoeLayer: 'removed', shoeStyle: 'barefoot', shoes: pal.skin } : {}),
    ...(customBodyLayers?.length ? { customBodyLayers } : {}),
  };
}

/** Derive a cohesive character skin/hair/body/outfit/expression actor model for the player OR any NPC. */
export function characterRigPaletteOf(
  game: Game | null | undefined,
  who?: Id,
  context?: RigContext,
  opts?: {
    dressState?: 'clothed' | 'basewear' | 'uncensored' | string;
    /** False leaves out what the world's wardrobe and armour add. */ garb?: boolean;
  },
): RigPalette {
  const targetId = who ?? game?.player.id;
  const c = game && targetId ? game.world.characters[targetId] : game?.player;
  const spec = visualSpecFromCharacter({
    id: String(c?.id ?? targetId ?? 'player'),
    name: c?.name,
    pronouns: c?.pronouns,
    traits: c?.traits,
    flags: c?.flags,
  });

  const idAnat = game && c ? identityAnatomyOf(game, c.id) : null;
  const strength = game && c ? (game.stat(c.id, 'skill.strength') ?? 0) : 0;

  let expression: ActorExpression = 'calm';
  let headphones = false;
  let bandage = false;
  let sweat = false;
  let flowAura = false;
  let hygienePct = 80;
  let hydrationPct = 78;
  let energyPct = 75;
  let stressPct = 15;
  let exertionPct = context === 'workout' || context === 'dojo' ? 72 : 14;
  let flushPct = 0.1;
  let arousalDilate = 0.22;
  let caffeinated = false;
  let vitCPct = 70;
  let hasToothache = false;

  if (game && c) {
    const energy = game.stat(c.id, 'need.energy') ?? 70;
    const fun = game.stat(c.id, 'need.fun') ?? 65;
    hygienePct = game.stat(c.id, 'need.hygiene') ?? 80;
    energyPct = energy;
    const vitals = vitalsOf(game, c.id);
    hydrationPct = vitals.nutrients.hydration ?? 78;
    vitCPct = vitals.nutrients.vitC ?? 70;
    const med = medicalStateOf(game, c.id);
    hasToothache = Object.values(med.ailments ?? {}).some((a) => a.defId === 'ail.dental-toothache' && a.hoursLeft > 0);
    const conds = Object.entries(c.conditions ?? {})
      .filter(([, until]) => until > game.world.time)
      .map(([id]) => id);
    const hasFlow = conds.some((id) => /flow|hyperfocus|euphoria|inspired|endorphin/.test(id));
    const hasPain = conds.some((id) => /sore|injur|sprain|ache|pain|bruise/.test(id));
    const hasStress = conds.some((id) => /stress|anxi|overstim|meltdown|burnout/.test(id));
    const neuro = mindStateOf(game, c.id);
    const chronic = chronicHealthReport(game, c.id).filter((x) => x.active);

    flowAura = hasFlow || (neuro.flowUntil !== undefined && neuro.flowUntil > game.world.time);
    bandage = hasPain;
    sweat = energy < 28 || context === 'workout' || context === 'dojo';
    headphones =
      neuro.sensoryLoad >= 65 ||
      (chronic.some((x) => x.def.id === 'autism') && (context === 'study' || context === 'work' || context === 'selfcare'));

    caffeinated = conds.includes('caffeinated');
    const isTipsy = conds.includes('tipsy');
    stressPct = hasStress ? 75 : Math.max(10, Math.round(neuro.sensoryLoad * 0.8));
    exertionPct = context === 'workout' || context === 'dojo' ? 82 : energy < 28 ? 48 : 16;
    flushPct = Math.min(1, (isTipsy ? 0.45 : 0) + (context === 'social' ? 0.35 : 0) + (exertionPct > 60 ? 0.4 : 0));
    arousalDilate = hasFlow || fun >= 75 || context === 'social' ? 0.65 : caffeinated ? 0.45 : energy < 25 ? 0.12 : 0.25;

    if (energy < 25) expression = 'tired';
    else if (hasStress) expression = 'strained';
    else if (hasFlow || fun >= 72) expression = 'happy';
    else if (context === 'study' || context === 'work' || context === 'barista' || context === 'workout') expression = 'focused';
    else if (context === 'social') expression = 'blush';
  }

  const venue = game && c ? placeVenueKind(game.world.places[c.location], c.id) : null;
  const effectiveCtx: RigContext = context === 'dojo' || venue === 'dojo' ? 'dojo' : (context ?? 'casual');

  const palette = rigPaletteFromVisualSpec(spec, {
    biologyProfile: c?.flags.biologyProfile,
    markTime: game?.world.time,
    markStarts: c?.flags.skinMarkStarts,
    actorId: c?.id,
    displayName: game && c ? game.displayName(game.player.id, c.id) : 'You',
    pronouns: idAnat?.pronounDisplay,
    bodyFrame: idAnat?.bodyFrame,
    chestTrait: idAnat?.chestTrait,
    facialHair: idAnat?.facialHair,
    dressState: opts?.dressState || (c?.flags?.dressState as string) || 'clothed',
    context: effectiveCtx,
    age: c?.age,
    customAnatomy: idAnat?.customAnatomy,
    strengthSkill: strength,
    expression,
    headphones,
    bandage,
    sweat,
    flowAura,
    hydrationPct,
    hygienePct,
    energyPct,
    stressPct,
    exertionPct,
    flushPct,
    arousalDilate,
    caffeinated,
    vitCPct,
    hasToothache,
    game,
    conditioning: game && c ? bodyConditioningOf(game, c.id) : null,
    bodyHair: game && c ? bodyHairOf(game, c.id) : null,
    physiqueState: game && c ? physiqueStateOf(game, c.id, Number(spec.bodyFatPct ?? 22)) : null,
  });

  if (game && c) {
    const fill = digestiveFill(game, c.id);
    if (fill) palette.digestiveFill = fill;
  }
  const accessory = (c?.flags.worn as Record<string, string> | undefined)?.accessory;
  const hat = accessory && handlingProfile(accessory);
  if (hat && hat.family === 'headwear' && palette.dressState === 'clothed') palette.wornHeadwear = hat;
  if (game && c && palette.dressState === 'clothed') {
    const bag = carriedBagsOf(game.content, c).chosenBag;
    const profile = bag && handlingProfile(bag.id);
    if (profile?.family === 'shoulder-bag') palette.wornBag = profile;
  }
  if (game && c && opts?.garb !== false && palette.dressState === 'clothed' && palette.topLayer !== 'removed') wearGarb(game, c, palette);
  const wet = game && c ? wetnessOf(game, c.id) : 0;
  if (wet > 0) palette.wet = Math.round(wet * 20) / 20;
  if (game && c?.isPlayer) {
    const { grime, faded } = shabbinessOf(game, c.id);
    if (grime) palette.grime = grime;
    if (faded) palette.faded = faded;
    const spilled = stainsOn(game, c.id).slice(0, 2);
    // In steps, so that a figure isn't made anew for every minute it dries.
    if (spilled.length)
      palette.stains = spilled.map((s) => ({
        color: liquidColor(s.liquid, (Math.floor((4 * (game.world.time - s.at)) / s.liquid.dries) * s.liquid.dries) / 4),
        much: Math.max(0.25, Math.round(s.much * 4) / 4),
      }));
  }
  const pallor = Number(c?.flags.pallor ?? 0);
  if (pallor > 0) goGrey(palette, Math.min(1, pallor));
  return palette;
}

/** How much of its light water takes from what it soaks into. */
export const WET_DARK = { cloth: 0.42, hair: 0.34, leather: 0.16 } as const;
/** What dirt and long wear turn cloth towards, and how far at most. */
export const GRIME = { color: '#5d4a33', most: 0.42 } as const;
export const FADED = { color: '#a9a59b', most: 0.34 } as const;
/** For figures too simple to show spots: what is spilled on their clothes as a tint of the whole. */
export function tintedBySpills(pal: RigPalette): RigPalette {
  const [most] = pal.stains ?? [];
  if (!most) return pal;
  const tint = (c: string) => mixHex(c, most.color, 0.5 * most.much);
  return {
    ...pal,
    top: tint(pal.top),
    bottom: tint(pal.bottom),
  };
}
/** The same person in their clothes as they are now, wet, dirty or faded, for views that paint with flat colours. */
export function asWorn(pal: RigPalette): RigPalette {
  const { wet = 0, grime = 0, faded = 0 } = pal;
  if (wet <= 0 && !grime && !faded) return pal;
  const to = <T extends string | undefined>(c: T, by: number): T => (c ? mixHex(c, '#05070c', by * wet) : c) as T;
  const aged = (c: string) => mixHex(mixHex(c, FADED.color, FADED.most * faded), GRIME.color, GRIME.most * grime);
  const cloth = <T extends string | undefined>(c: T) => to((c ? aged(c) : c) as T, WET_DARK.cloth);
  const dyed = <T extends { color: string; trim?: string }>(o: T): T => ({ ...o, color: cloth(o.color), ...(o.trim ? { trim: cloth(o.trim) } : {}) });
  const { garb } = pal;
  return {
    ...pal,
    top: cloth(pal.top),
    topAccent: cloth(pal.topAccent),
    bottom: cloth(pal.bottom),
    bottomShade: cloth(pal.bottomShade),
    shoes: to(pal.shoes && aged(pal.shoes), WET_DARK.leather),
    hair: to(pal.hair, WET_DARK.hair),
    hairHighlight: to(pal.hairHighlight, WET_DARK.hair * 0.5),
    ...(garb
      ? {
          garb: {
            ...garb,
            // Mail and leather only shine.
            layers: garb.layers.map((l) => (l.cloth === 'mail' || l.cloth === 'leather' ? l : dyed(l))),
            ...(garb.apron ? { apron: dyed(garb.apron) } : {}),
            legs: { ...garb.legs, color: cloth(garb.legs.color), ...(garb.legs.wraps ? { wraps: cloth(garb.legs.wraps) } : {}) },
            ...(garb.cloak ? { cloak: dyed(garb.cloak) } : {}),
            ...(garb.head && (garb.head.kind === 'hood' || garb.head.kind === 'straw-hat') ? { head: dyed(garb.head) } : {}),
          },
        }
      : {}),
  };
}

/** Illness in someone's face: their own colour, on its way to grey. */
function goGrey(palette: RigPalette, much: number): void {
  const to = (c: string, grey: string) => mixHex(c, grey, much);
  palette.skin = to(palette.skin, '#8d998a');
  palette.skinShade = to(palette.skinShade, '#5f6a68');
  if (much > 0.5) {
    // Nobody has looked after these clothes, and nobody is behind those eyes.
    for (const k of ['top', 'topAccent', 'bottom', 'bottomShade', 'shoes'] as const) if (palette[k]) palette[k] = mixHex(palette[k], '#56524a', 0.42);
    palette.hair = mixHex(palette.hair, '#5c5a54', 0.35);
    palette.eyeColor = '#cdd3c9';
    palette.expression = 'tired';
  }
  if (palette.upperSkin) palette.upperSkin = { skin: to(palette.upperSkin.skin, '#8d998a'), skinShade: to(palette.upperSkin.skinShade, '#5f6a68') };
}

const LONG_HAIR = /shoulder|mid-back|waist-long|low-ponytail|twin-braids|half-up|top-bun/;
function wearOutfit(palette: RigPalette, garb: Garb, outfit: OutfitDef): void {
  const main = mainLayer(garb);
  palette.top = main.color;
  palette.topAccent = main.trim ?? garb.belt ?? palette.topAccent;
  palette.bottom = garb.legs.color;
  palette.topStyle = isGown(garb) ? 'dress' : 'sweater';
  palette.bottomStyle = 'joggers';
  palette.outfitKind = 'casual';
  palette.shoeStyle = outfit.shoes?.style ?? 'loafers';
  palette.shoes = outfit.shoes?.color ?? garb.legs.boots ?? '#5a4230';
}
/** Dresses somebody who is only passing through, and is nobody in particular, as people here dress. */
export function dressStranger(game: Game, palette: RigPalette, id: Id): void {
  const wardrobe = wardrobeOf(game);
  const outfit = wardrobe && outfitOf(wardrobe, { id, pronouns: 'he', flags: {} });
  if (!wardrobe || !outfit) return;
  palette.garb = dressIn(wardrobe, outfit, id);
  wearOutfit(palette, palette.garb, outfit);
}
/** Puts on what the world's wardrobe has for them and whatever armour they have on. */
function wearGarb(game: Game, c: Character, palette: RigPalette): void {
  const air = airAround(game, c.id);
  const by = air && airSupplyOf(game, c.id, air);
  const suit = by && game.content.customRegistry<SuitLookDef>('suit-looks')?.get(by.id)?.suit;
  if (suit) {
    palette.garb = suit;
    const main = mainLayer(suit);
    const hair = resolveModularHair(palette as Partial<CharacterVisualSpec>);
    Object.assign(palette, {
      top: main.color,
      topAccent: main.trim ?? palette.topAccent,
      topStyle: 'sweater',
      bottom: suit.legs.color,
      bottomStyle: 'joggers',
      outfitKind: 'casual',
      shoeStyle: 'boots',
      shoes: suit.legs.boots ?? palette.shoes,
      // Long hair goes up before a globe goes on over it.
      ...(suit.head?.kind === 'bubble' && LONG_HAIR.test(hair.hairBack) ? { ...hair, hairBack: 'chin-bob', hairStyle: 'bob' } : {}),
    });
    delete palette.wornBag;
    delete palette.wornHeadwear;
    return;
  }
  const wardrobe = wardrobeOf(game);
  const looks = armourOn(game, c.id).flatMap((id) => game.content.customRegistry<WornLookDef>('worn-looks')?.get(id) ?? []);
  const crossEraCustom =
    !!game.world.flags.crossEraSandbox && !!c.isPlayer && !!(c.flags.visualLook as { customOutfit?: boolean } | undefined)?.customOutfit;
  const outfit = crossEraCustom ? undefined : wardrobe && outfitOf(wardrobe, c);
  if (!outfit && !looks.length) return;
  // A colour somebody picked stays theirs.
  const picked = (c.flags.visualLook as { outfitColor?: string } | undefined)?.outfitColor ? palette.top : undefined;
  const clothes: Garb =
    wardrobe && outfit
      ? dressIn(wardrobe, outfit, c.id, picked)
      : { layers: [plainLayer(palette.top, palette.topStyle)], legs: { color: palette.bottom } };
  const garb = wearOver(clothes, looks);
  palette.garb = garb;
  if (!outfit) return;
  wearOutfit(palette, garb, outfit);
}

export interface RigFeatureFlags {
  earrings: 'none' | 'studs' | 'hoops';
  facialHair: 'none' | 'stubble' | 'mustache' | 'goatee' | 'full-beard';
  glasses: 'none' | 'round' | 'square' | 'cat-eye' | 'sunglasses';
  /** Sunglasses draw tinted, shaded lenses rather than clear frames. */
  tintedLenses: boolean;
}

/**
 * Which accessories the rig draws. Saved looks use several spellings ('none', 'beard' vs 'full-beard', 'shades'), so the
 * renderer asks here instead of testing raw strings: 'none' never draws earrings, 'beard' draws the full beard, and
 * sunglasses get tinted lenses.
 */
export function rigFeatureFlags(pal: Pick<RigPalette, 'earrings' | 'facialHair' | 'glassesStyle' | 'glasses'>): RigFeatureFlags {
  const ear = String(pal.earrings ?? 'none').toLowerCase();
  const earrings: RigFeatureFlags['earrings'] = ear === 'hoops' ? 'hoops' : ear === 'none' || ear === '' || ear === 'false' ? 'none' : 'studs';
  const fh = String(pal.facialHair ?? 'none').toLowerCase();
  const facialHair: RigFeatureFlags['facialHair'] =
    fh === 'beard' || fh === 'full-beard' || fh === 'full'
      ? 'full-beard'
      : fh === 'stubble' || fh === 'light'
        ? 'stubble'
        : fh === 'mustache' || fh === 'goatee'
          ? fh
          : 'none';
  const gl = String(pal.glassesStyle ?? (pal.glasses ? 'square' : 'none')).toLowerCase();
  const glasses: RigFeatureFlags['glasses'] =
    gl === 'sunglasses' || gl === 'shades'
      ? 'sunglasses'
      : gl === 'round' || gl === 'cat-eye' || gl === 'square'
        ? gl
        : gl === 'none' || !gl
          ? 'none'
          : 'square';
  return { earrings, facialHair, glasses, tintedLenses: glasses === 'sunglasses' };
}
