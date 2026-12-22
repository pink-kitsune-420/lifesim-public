import { readQuadrupedLoad } from './centaur-muscles';
import { AnimationTargets, GestureTransition } from './animation-targets';
import { buildEyewear } from './eyewear';
import { finishCentaurWaist, surfaceCode } from './surface-finish';
import { createMobility, trimResidual, hasHand, hasFoot, supportsLegEquipment, residualFraction } from './mobility';
import { auxiliaryEyes } from './auxiliary-eyes';
import { repairPlan } from '@lifesim/bundled';
import { partnerPort, registerHandEndpoint } from './pair-hands';
import { pigmentEars, mountPinnae, outerEarVertices } from './auricle';
import { fitLiner } from './lid-ink';
import { fitPiercings } from './ear-piercing';
import { fittedMark, registerMarkSurface } from './skin-pick';
import { bindFaceMarks, markVectors } from './skin-ink';
import { SCOPE_RADIUS_MM } from './interior-camera';
import { createDigestiveStudy } from './digestive-study';
import { createAnatomyLayer, createSkeletalBody, type AnatomyLayer } from './anatomy-layers';
import { createContactReader } from './contact-reader';
import { createFurnitureFit } from './furniture-support';
import { createSaliva } from './saliva';
import { SALIVA_PROFILE } from './fluid-system';
import { biteSeconds, DEFAULT_GUM_COLOR, gumMotion } from './gum-motion';
import { createBubbleFilm } from './bubble-film';
import { trunkWaist } from './centaur-waist';
import { createElbowBend } from './elbow-bend';
import { bindBendPanels, bendPanelBytes, type BendPanel } from './bend-panels';
import { attachHandLoad } from './palm-contact';
import { compressedChestSites } from './chest-compression';
import { buildFootwear } from './fitted-footwear';
import { fitStance } from './stance';
import { createFloorContacts } from './floor-contacts';
import { updateDynamicNormals } from './dynamic-normals';
import { BUILTIN_POSES, outerwearPath } from '@lifesim/bundled';
import { timed as timeStudioStage } from '../studio/profile';
import { createBagArmGuide } from './bag-arm-guide';
import { createBagDressing, fittedBag } from './shoulder-bag';
import { createHeadwearDressing, fittedHeadwear } from './headwear';
import { createJacketDressing, type JacketDressing } from './jacket-dressing';
import { createGarmentAdjustments, type GarmentAdjustments } from './garment-adjustments';
import { wardrobeFor } from '../studio/wardrobe';
import { createSpellProps } from './fantasy-effects';
import { createFabricMotion } from './fabric-motion';
import { createGarmentMotion } from './garment-motion';
import { createSwingClearance } from './swing-clearance';
import { createArmClearance } from './arm-clearance';
import { createFittedPressure, fittedPaintPoint } from './fitted-pressure';
import { measure } from '../studio/profile';
import * as THREE from 'three';
import { projectBentArm, fittedHipDepth, guideSeatedWrist } from './arm-projection';
import { legBendRegions } from './leg-bend';
import {
  anatomyExtensionsOf,
  buildCharacterRamps,
  isAdultHooksAllowed,
  mixHex,
  resolveArtStyle,
  resolvePhysique,
  rigFeatureFlags,
  type HairBackId,
  type HairBangsId,
  type HairTextureId,
  type MakeupConfig,
  type RigPalette,
  type SkeletonPose,
  type SkinUndertoneId,
} from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import { abdominalPlan, respiratoryPlan } from './respiration';
import { createAnatomyPhysiologyEngine, type AnatomyTelemetry } from './anatomy-physiology';
import { createOutlineMaterial, createOutlineMesh, linkOutline } from './anime-toon-material';
import { createBodyAnimationController, type BodyFrameResult } from './body-animation';
import { buildUniversalSkinTextures, repaintUniversalSkinTextures, resolveMakeupConfig } from './face-texture-painter';
import { muzzleByHead } from './muzzle-fit';
import { createPaintedFace, NEUTRAL_FACE, PAINTED_FACE_MIN, paintedFaceAmount, type PaintedFace } from './painted-face';
import { createBaseBodyHairController } from './body-hair-builder';
import { buildUniversalHairSlots, type UniversalHeadHairAnchors } from './hair-builder';
import { createLipPose } from './lip-pose';
import { resolveBodyPlanDescriptor, computeTopologyMetrics, appendAdaptiveExtensionBones, shouldCullBipedalLegTriangle } from './body-plan';
import { hidesHumanEarsForHead, resolveSpeciesCapabilities } from './species-registry';
import { applySpeciesMarkings, centaurCoatColor, createSpeciesModelController } from './species-model-builder';
import { createBionicLimbController } from './bionic-limb-builder';
import { createGeneticModsController } from './genetic-mods-builder';
import { createInternalOrgansController } from './internal-organs-builder';
import { inspectMeshQuality, inspectSurfaceBulge, type SurfaceBulgeOptions } from './mesh-quality';
import {
  registerPairActorBridge,
  rig3DAnimationHooksOf,
  rig3DAttachmentHooksOf,
  type Rig3DAnatomicalAnchors,
  type Rig3DAttachmentInstance,
  type Rig3DModFrameContext,
  type Rig3DTorsoDeformerOptions,
} from './mod-hooks';
import { createOralAnatomyRig, type OralAnimationInput, type OralFrameResult } from './oral-anatomy';
import { createDrawnMouthLiningMaterial } from './drawn-mouth';
import {
  createOrificeRegistry,
  createParametricOrificeProp,
  createStandardOrificeController,
  evaluateOrificeActionWave,
  type Rig3DOrificeCouplingOutput,
  type Rig3DOrificeController,
  type Rig3DOrificeInput,
  type Rig3DOrificeMetrics,
} from './orifice-system';
import { measureBodyClearance } from './body-clearance';
import { computeInteractionSockets } from './scene-interaction';
import {
  computePoseSignals,
  CORE_NAVEL_REGION_ID,
  createTorsoSurfaceRegions,
  glutealCleftRegionSpec,
  navelRegionSpec,
  REST_POSE_SIGNALS,
  rimFade,
  type Rig3DDisplacementSampler,
  type Rig3DPoseSignals,
  type Rig3DSurfaceAnchorName,
  type Rig3DSurfaceRegionHandle,
  type Rig3DSurfaceRegionSpec,
  type TorsoSurfaceRegionSystem,
} from './surface-regions';
import {
  ANATOMY_DETAIL_LEVELS,
  ANATOMY_DETAIL_PRESETS,
  detailSizingOf,
  getActiveAnatomyDetail,
  morphTextureBytes,
  reportAnatomyFrameTime,
  subscribeAnatomyDetail,
  type AnatomyDetailPreset,
} from './anatomy-detail';
import { computeGeometryBounds } from './geometry-bounds';
import {
  createOralPortAdapter,
  createSurfaceBinding,
  createTorsoPortSystem,
  setPortCanalWetness,
  type Rig3DPortBinding,
  type Rig3DPortHandle,
  type Rig3DPortSpec,
  type TorsoPortSystem,
} from './body-ports';
import { createFluidSystem, resolveCirculatoryFluid, type FluidSystemPortTelemetry, type Rig3DFluidSystem } from './fluid-system';
import { checkPortSceneAccess, advanceSceneContacts, releasePortScene, createSceneObjectRenderer } from './port-scenes';
import { samplePortLumenRadius, type Rig3DInspectionPort } from './inspection';
import { createFingerEffectorSystem } from './finger-effectors';
import { colliderBoundingRadiusMm, normalizeColliderShape, placeCollider, placedCorePoint, placedSignedDistanceMm } from './collider-shapes';
import {
  coreSoftBodyPresets,
  createSoftTissueSystem,
  type Rig3DSceneCollider,
  type Rig3DSoftBodyHandle,
  type Rig3DSoftBodySpec,
  type Rig3DWorldCollider,
  type SoftTissueSystem,
} from './soft-tissue';
import {
  createSkinContactSystem,
  SHAPE_CONTACT_SPRING_SHARE,
  shapeBulgeWidthMm,
  type Rig3DSkinContact,
  type SkinContactSystem,
  type SkinTensionPort,
} from './skin-contacts';
import { normalizeObjectShapeSpec, registerRig3DObjectProfile, rig3DObjectProfilesOf, unregisterRig3DObjectProfile } from './object-profiles';
import type {
  FullAnimationInput,
  HandPoseId,
  HumanoidJointKey,
  InteractionSocketId,
  JointWorldMap,
  Rig3DAnatomyFrameStats,
  Rig3DBuildOptions,
  Rig3DInstance,
  Rig3DSkinSite,
  RigDebugOverlayOptions,
  RigPlaybackOptions,
} from './rig3d-types';
import { garmentSupport, fitRegion } from './garment-support';
import { resolveStyleProfile, rigStyleInfo } from './style-profile';
import { STYLED_PROPORTIONS_BY_DEFAULT, styledProportions } from './anime-body-shape';
import { createSkinAppendageSystem, type SkinAppendageSystem } from './skin-appendages';
import { createSurfaceChannels, type SurfaceChannelUniforms } from './surface-channels';
import {
  applyLiveFaceExpressions,
  refreshHeadNormals,
  buildFittedGarmentGeometry,
  buildHeadGeometry,
  buildSubmeshGeometry,
  bodyMorphDirection,
  computeSmoothNormals,
  type GarmentSliceOptions,
  bodyMorphControls,
  buildTorsoSkinGeometry,
  coveredSkinFaces,
  garmentSourceIndices,
  evaluateUniversalHuman,
  resolveMorphWeights,
  type EvaluatedUniversalHuman,
  GARMENT_BITS,
} from './universal-human-data';
import {
  createClothingMaterial,
  createMouthCavityMaterial,
  createEyelashMaterial,
  createFeatheredHairStrandMaterial,
  createMatchingSkinMaterial,
  createPbrEyeMaterial,
  paintUniversalEyeCanvas,
  createSkinnedOutlineMaterial,
  createUniversalHairMaterial,
  createUniversalSkinMaterial,
  setSkinMaterialWetness,
  setSkinNailFinishes,
  type ClothingFabricKind,
  type SkinPerfusionUniforms,
} from './universal-human-material';
import { createShadeProxyManager } from './shade-proxy';
import { createInkLineManager, enableInkHull, inkHullPx, lineArtAmount } from './ink-lines';
import { baseInkMarks, createInkMarks } from './ink-marks';

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function resolveExpressionWeights(expr: string, blinkL: number, blinkR: number, baselineFatigue = 0): Record<string, number> {
  const w: Record<string, number> = {
    expr_blink_l: clamp(blinkL + baselineFatigue, 0, 1),
    expr_blink_r: clamp(blinkR + baselineFatigue, 0, 1),
    expr_wide_eyes: 0,
    expr_eye_squint: 0,
    expr_smile: 0,
    expr_mouth_open: 0,
    expr_mouth_wide: 0,
    expr_mouth_stretch: 0,
    expr_frown: 0,
    expr_pout: 0,
    expr_brows_up: 0,
    expr_brows_furrow: 0,
    expr_nostril_flare: 0,
    expr_neck_strain: 0,
  };
  switch (expr) {
    case 'happy':
    case 'excited':
      w.expr_smile = 0.68;
      w.expr_eye_squint = expr === 'excited' ? 0.42 : 0.3;
      w.expr_mouth_open = expr === 'excited' ? 0.34 : 0.18;
      w.expr_mouth_stretch = expr === 'excited' ? 0.24 : 0.1;
      w.expr_brows_up = 0.26;
      break;
    case 'warm':
      w.expr_smile = 0.22;
      w.expr_eye_squint = 0.18;
      w.expr_mouth_open = 0.0;
      w.expr_brows_up = 0.1;
      break;
    case 'smirk':
      w.expr_smile = 0.44;
      w.expr_mouth_open = 0.0;
      w.expr_brows_up = 0.12;
      break;
    case 'surprised':
      w.expr_wide_eyes = 0.72;
      w.expr_brows_up = 0.78;
      w.expr_mouth_open = 0.48;
      w.expr_mouth_wide = 0.46;
      w.expr_nostril_flare = 0.32;
      break;
    case 'angry':
    case 'strained':
      w.expr_brows_furrow = expr === 'angry' ? 0.8 : 0.5;
      w.expr_frown = expr === 'angry' ? 0.38 : 0.24;
      w.expr_eye_squint = 0.25;
      w.expr_nostril_flare = 0.25;
      break;
    case 'sad':
    case 'tired':
      w.expr_frown = 0.52;
      w.expr_brows_up = 0.18;
      w.expr_blink_l = Math.max(w.expr_blink_l!, expr === 'tired' ? 0.34 : 0.14);
      w.expr_blink_r = Math.max(w.expr_blink_r!, expr === 'tired' ? 0.34 : 0.14);
      break;
    case 'wink':
      w.expr_blink_r = Math.max(w.expr_blink_r!, 0.92);
      w.expr_smile = 0.52;
      w.expr_eye_squint = 0.22;
      break;
    case 'blush':
    case 'shy':
      w.expr_smile = 0.32;
      w.expr_mouth_open = 0.0;
      break;
    case 'pout':
      w.expr_pout = 0.72;
      break;
    case 'focused':
      w.expr_brows_furrow = 0.26;
      w.expr_eye_squint = 0.14;
      break;
    case 'flushed':
      w.expr_smile = 0.18;
      w.expr_eye_squint = 0.28;
      w.expr_mouth_open = 0.22;
      w.expr_brows_up = 0.22;
      w.expr_nostril_flare = 0.16;
      break;
    case 'breathless':
      w.expr_eye_squint = 0.36;
      w.expr_mouth_open = 0.56;
      w.expr_mouth_stretch = 0.24;
      w.expr_brows_up = 0.32;
      w.expr_nostril_flare = 0.34;
      w.expr_neck_strain = 0.35;
      break;
    case 'bliss':
      w.expr_smile = 0.42;
      w.expr_eye_squint = 0.58;
      w.expr_blink_l = Math.max(w.expr_blink_l!, 0.42);
      w.expr_blink_r = Math.max(w.expr_blink_r!, 0.42);
      w.expr_mouth_open = 0.38;
      w.expr_brows_up = 0.28;
      w.expr_neck_strain = 0.25;
      break;
    case 'gaze-up':
      w.expr_wide_eyes = 0.38;
      w.expr_brows_up = 0.44;
      w.expr_mouth_open = 0.16;
      w.expr_smile = 0.16;
      break;
    case 'lip-bite':
      w.expr_pout = 0.48;
      w.expr_eye_squint = 0.32;
      w.expr_brows_furrow = 0.22;
      w.expr_nostril_flare = 0.18;
      break;
    case 'relaxed-glow':
      w.expr_smile = 0.46;
      w.expr_eye_squint = 0.36;
      w.expr_blink_l = Math.max(w.expr_blink_l!, 0.22);
      w.expr_blink_r = Math.max(w.expr_blink_r!, 0.22);
      w.expr_mouth_open = 0.08;
      break;
    default:
      w.expr_smile = 0.08;
      w.expr_mouth_open = 0.0;
      break;
  }
  return w;
}

/** Build a smooth high-resolution eyeball sphere with centered front-polar iris UVs. */
function buildSmoothEyeballGeometry(radius: number): THREE.BufferGeometry {
  const r = Math.max(0.011, radius * 1.02);
  const geo = new THREE.SphereGeometry(r, 28, 22);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, 0.5 + x / (2 * r), 0.5 + y / (2 * r));
  }
  uv.needsUpdate = true;
  return geo;
}

/** Distance LOD (T-2531): appendages and refined regions step down a level beyond 2.5 m and come back under 2 m. */
/** Body morph target the chest-size slider drives, and the torso attribute that carries it for live previews. */
const torsoAxes = [
  ['chest_compression', 0],
  ['chest_compression', 1],
  ['chest_compression', 2],
  ['pectoral', 2],
  ['rib_width', 0],
  ['rib_depth', 2],
  ['abdominal', 2],
  ['belly_softness', 2],
] as const;
const CHEST_SIZE_MORPH = 'breast_cup';
const chestFields = [CHEST_SIZE_MORPH, 'chest_compression'];
const torsoFields = [...new Set([CHEST_SIZE_MORPH, ...torsoAxes.map(([name]) => name)])];
const CHEST_SIZE_PREVIEW_ATTR = 'previewChestSize';
/** Palette fields previewPalette() can show live: changing only these (and live customAnatomy) skips the rebuild. */
const PREVIEW_PALETTE_KEYS = new Set([
  'chestScale',
  'chestContourPct',
  'pectoralPct',
  'ribWidthPct',
  'ribDepthPct',
  'abdominalPct',
  'bellySoftnessPct',
  'customAnatomy',
  'customBodyLayers',
  'bodyHair',
]);
const CHEST_SIZE_PREVIEW_DEFORMER = 'core.chestSizePreview';

/** customAnatomy keys Base itself builds from; a change to one always rebuilds the rig (T-2554). */
const BASE_BUILT_CUSTOM_KEYS: ReadonlySet<string> = new Set(['gluteFullness']);
export const LOD_FAR_ENTER_M = 2.5;
export const LOD_FAR_LEAVE_M = 2.0;
/** Soft detail changes (focus boost, distance LOD) rebuild the torso at most this often. */
const MIN_DETAIL_REBUILD_MS = 400;

/** Build a unified skinned full-body CC0 human rig driven by universal MakeHuman morphs & style-themed materials. */
/**
 * How far candidate `i` stands above the least-squares plane z = a + b·dx + c·dy through the candidates `rMin`–`rMax`
 * away from it, or null when that ring has too few points or does not surround it (all four quadrants).
 */
function ringProminence(cand: ArrayLike<number>, i: number, rMin: number, rMax: number): number | null {
  const n = cand.length / 3;
  const x = cand[i * 3]!;
  const y = cand[i * 3 + 1]!;
  const z = cand[i * 3 + 2]!;
  let s0 = 0,
    sx = 0,
    sy = 0,
    sxx = 0,
    sxy = 0,
    syy = 0,
    sz = 0,
    sxz = 0,
    syz = 0;
  let quadrants = 0;
  for (let j = 0; j < n; j++) {
    const dx = cand[j * 3]! - x;
    const dy = cand[j * 3 + 1]! - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < rMin * rMin || d2 > rMax * rMax) continue;
    const dz = cand[j * 3 + 2]! - z;
    s0++;
    sx += dx;
    sy += dy;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
    sz += dz;
    sxz += dx * dz;
    syz += dy * dz;
    quadrants |= 1 << ((dx >= 0 ? 1 : 0) + (dy >= 0 ? 2 : 0));
  }
  if (s0 < 8 || quadrants !== 15) return null;
  const m = new THREE.Matrix3().set(s0, sx, sy, sx, sxx, sxy, sy, sxy, syy);
  if (Math.abs(m.determinant()) < 1e-18) return null;
  // The plane's height at the point, relative to it.
  return -new THREE.Vector3(sz, sxz, syz).applyMatrix3(m.invert()).x;
}

/**
 * Height of candidate `i` above a quadratic fitted through its rMin–rMax ring (x, y, z triples; z is height). Unlike
 * the plane of `ringProminence`, the quadratic takes up the curvature of the mound the point sits on, so a small modelled
 * knob on a rounded mound still stands out, and the summit of a smooth dome scores about zero. A breast folds back
 * over the skin under it in x/y, so ring points far in front of or behind the point (more than 0.6 × rMax + 4 mm in z)
 * are left out: that is other skin, not the ring.
 */
export function ringBump(cand: ArrayLike<number>, i: number, rMin: number, rMax: number): number | null {
  const n = cand.length / 3;
  const x = cand[i * 3]!;
  const y = cand[i * 3 + 1]!;
  const z = cand[i * 3 + 2]!;
  const A = new Float64Array(36);
  const b = new Float64Array(6);
  const q = new Float64Array(6);
  let count = 0;
  let quadrants = 0;
  for (let j = 0; j < n; j++) {
    const dx = cand[j * 3]! - x;
    const dy = cand[j * 3 + 1]! - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < rMin * rMin || d2 > rMax * rMax) continue;
    if (Math.abs(cand[j * 3 + 2]! - z) > 0.6 * rMax + 0.004) continue;
    // Scaled to the ring so the normal equations stay well conditioned.
    const u = dx / rMax;
    const v = dy / rMax;
    q[0] = 1;
    q[1] = u;
    q[2] = v;
    q[3] = u * u;
    q[4] = u * v;
    q[5] = v * v;
    const dz = cand[j * 3 + 2]! - z;
    for (let r = 0; r < 6; r++) {
      b[r] += q[r]! * dz;
      for (let c = 0; c < 6; c++) A[r * 6 + c] += q[r]! * q[c]!;
    }
    count++;
    quadrants |= 1 << ((dx >= 0 ? 1 : 0) + (dy >= 0 ? 2 : 0));
  }
  if (count < 12 || quadrants !== 15) return null;
  // Gaussian elimination with partial pivoting.
  for (let c = 0; c < 6; c++) {
    let piv = c;
    for (let r = c + 1; r < 6; r++) if (Math.abs(A[r * 6 + c]!) > Math.abs(A[piv * 6 + c]!)) piv = r;
    if (Math.abs(A[piv * 6 + c]!) < 1e-12) return null;
    if (piv !== c) {
      for (let k = 0; k < 6; k++) [A[c * 6 + k], A[piv * 6 + k]] = [A[piv * 6 + k]!, A[c * 6 + k]!];
      [b[c], b[piv]] = [b[piv]!, b[c]!];
    }
    for (let r = c + 1; r < 6; r++) {
      const f = A[r * 6 + c]! / A[c * 6 + c]!;
      if (!f) continue;
      for (let k = c; k < 6; k++) A[r * 6 + k] -= f * A[c * 6 + k]!;
      b[r] -= f * b[c]!;
    }
  }
  const sol = new Float64Array(6);
  for (let r = 5; r >= 0; r--) {
    let acc = b[r]!;
    for (let k = r + 1; k < 6; k++) acc -= A[r * 6 + k]! * sol[k]!;
    sol[r] = acc / A[r * 6 + r]!;
  }
  // The fitted surface's height at the point, relative to it.
  return -sol[0]!;
}

/**
 * Move `out` to the summit of the chest mound among candidate points (x, y, z triples, bind space): the point that
 * stands furthest in front of the skin 8–20 mm around it, preferring points near the front. Keeps `out` (the most
 * forward point) when nothing stands out by 0.5 mm.
 */
export function chestApex(cand: ArrayLike<number>, bestZ: number, out: THREE.Vector3): void {
  const n = cand.length / 3;
  if (n < 8 || !Number.isFinite(bestZ)) return;
  let bestScore = -Infinity;
  let at = -1;
  for (let i = 0; i < n; i++) {
    const x = cand[i * 3]!;
    const y = cand[i * 3 + 1]!;
    const z = cand[i * 3 + 2]!;
    if (z < bestZ - 0.03) continue;
    // Least-squares plane through the 8–20 mm ring; prominence is how far the point stands above it,
    // so a sloping plateau scores zero.
    const prominence = ringProminence(cand, i, 0.008, 0.02);
    if (prominence === null) continue;
    if (prominence < 0.0005) continue;
    // Depth costs 0.3 mm of prominence per mm behind the most forward point: on a small flat chest a ridge at the
    // side (the armpit fold, 25–30 mm back) otherwise outscores the mound itself.
    const score = prominence - (bestZ - z) * 0.3;
    if (score > bestScore) {
      bestScore = score;
      at = i;
    }
  }
  if (at < 0) return;
  // Then climb to the nearest local peak (steps to vertices within 12 mm, at most 35 mm): the plane-fit summit can sit on the slope of a
  // large mound, while the body's own small mound (where it was modelled to carry detail) is the peak above it. Height
  // is taken along a chest normal tilted slightly outward, so a flat chest does not slide medially toward the sternum.
  const side = Math.sign(cand[at * 3]!) || 1;
  const tilt = 0.2 / Math.hypot(0.2, 1);
  const up = 1 / Math.hypot(0.2, 1);
  const height = (i: number) => cand[i * 3]! * side * tilt + cand[i * 3 + 2]! * up;
  const sx = cand[at * 3]!;
  const sy = cand[at * 3 + 1]!;
  for (let step = 0; step < 40; step++) {
    let next = at;
    for (let i = 0; i < n; i++) {
      const dx = cand[i * 3]! - cand[at * 3]!;
      const dy = cand[i * 3 + 1]! - cand[at * 3 + 1]!;
      if (dx * dx + dy * dy > 0.012 * 0.012) continue;
      if (Math.hypot(cand[i * 3]! - sx, cand[i * 3 + 1]! - sy) > 0.035) continue;
      if (height(i) > height(next) + 1e-7) next = i;
    }
    if (next === at) break;
    at = next;
  }
  // Last, the body's own modelled detail: a small knob within 26 mm of the summit. A flat chest's broad summit can sit
  // 10 mm medial of it, and on a rounded mound the climb ends 12–15 mm from it, leaving the knob and its fold beside
  // whatever an add-on centres on the anchor (and set the two sides 3–4 cm too far apart). Measured against a quadratic through the 5–13 mm ring (`ringBump`), the
  // knob stands 1 mm or more proud however curved the mound under it is (T-2546).
  let lumpAt = -1;
  let lumpProm = 0.001;
  const ax = cand[at * 3]!;
  const ay = cand[at * 3 + 1]!;
  for (let i = 0; i < n; i++) {
    if (Math.hypot(cand[i * 3]! - ax, cand[i * 3 + 1]! - ay) > 0.026) continue;
    const prom = ringBump(cand, i, 0.005, 0.013);
    if (prom !== null && prom > lumpProm) {
      lumpProm = prom;
      lumpAt = i;
    }
  }
  if (lumpAt >= 0) at = lumpAt;
  out.set(cand[at * 3]!, cand[at * 3 + 1]!, cand[at * 3 + 2]!);
}

export function buildProceduralAnimeRig(pal: RigPalette, styleRender?: ArtStyleRender, buildOptions: Rig3DBuildOptions = {}): Rig3DInstance {
  if (pal.skinMarks?.length) {
    const repair = repairPlan(pal);
    pal = { ...pal, skinMarks: pal.skinMarks.map((m) => ({ ...m, repair })) };
  }
  const bodyPlan = resolveBodyPlanDescriptor(pal);
  const speciesCaps = resolveSpeciesCapabilities(pal, bodyPlan);
  const coatPalette = pal;
  const humanUpper =
    speciesCaps.humanUpperSkinSplit &&
    bodyPlan.lowerBody === 'quadruped' &&
    bodyPlan.headMorph === 'human' &&
    (!pal.surfaceMedium || pal.surfaceMedium === 'auto' || pal.surfaceMedium === 'skin');
  const skinMedium = humanUpper ? 'skin' : bodyPlan.surfaceMedium;
  if (humanUpper && pal.upperSkin) {
    pal = { ...pal, ...pal.upperSkin, speciesPigment: pal.coatColor === 'species-markings' ? pal.speciesPigment : undefined };
  }
  const render = styleRender ?? resolveArtStyle().render;
  // Anatomy Detail this rig starts at: the device setting, or a per-rig preset (a slider-drag draft, T-2554).
  const startDetail = buildOptions.detailPreset ?? getActiveAnatomyDetail();
  // A rig with its own preset (a slider-drag draft) ignores the setting until setDetailPreset(null).
  let detailOverride = !!buildOptions.detailPreset;
  /** A pointwise deformer changed during a draft: re-plan the refinement once the draft ends. */
  let deformReplanPending = false;
  /** The draft just ended: this frame plans the skin after the attachments have updated (T-2554). */
  let settlingDraft = false;
  const profile = resolveStyleProfile(render);
  // The art style's body proportions (anime styles: larger head, longer legs); every consumer below sees them.
  const shapeProportions = buildOptions.styledProportions ?? STYLED_PROPORTIONS_BY_DEFAULT;
  if (shapeProportions) pal = styledProportions(pal, profile);
  const phys = pal.physique ?? resolvePhysique({ spec: {}, age: pal.age ?? 26 });
  const ramps = buildCharacterRamps(
    { ...pal, top: pal.stowedJacket?.color ?? pal.top, eyeColor: pal.eyeColor ?? '#4f6d9a' },
    (pal.skinUndertone as SkinUndertoneId | undefined) ?? 'neutral',
    render,
    phys.pumpFlush,
  );

  const endEvaluation = measure('geometry evaluation');
  const ev = evaluateUniversalHuman(pal, render, profile);
  const builtWeights = resolveMorphWeights(pal, render, profile);
  const { asset, joints } = ev;

  const root = new THREE.Group();
  root.name = 'lifesim_universal_human_rig';
  // Designed shading (Phase 2): proxy normals and the shadow-bias channel on every rig surface.
  const shadeProxies = createShadeProxyManager(root, profile);
  if (speciesCaps.spectral) root.userData.ghostTouch = pal.ghostTouch ?? 'phase';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // Always pre-attach shared-geometry outlines so 2D Flat-Anime mode toggles instantaneously without rebuilding;
  // in 3D mode, visibleIn3D mirrors each art style's outlineWeight setting (0 extra 3D draw calls when disabled).
  const outlineWeight = profile.outlineWeight;
  const outlineColor = render.lineColor || '#231928';
  const outlineThick = 0.0012 + Math.max(0.35, outlineWeight) * 0.0014;
  // Line art (Phase 3): hulls with a width in screen pixels and a per-vertex taper, part-ID lines in the line pass.
  // The anime styles show every hull in 3D (hair, garments, species parts); editorial realism keeps the old hull.
  const inkAmount = lineArtAmount(profile);
  const inkFull = inkAmount >= 0.5;
  const inkPx = inkHullPx(profile);
  const inkMats: THREE.ShaderMaterial[] = [];
  // Hull lines thin on parts behind the hips and thicken a touch in front (the bone exists once the skeleton does).
  let inkDepthBone: THREE.Object3D | null = null;
  const inkHull = <T extends THREE.Material | THREE.Material[]>(m: T): T => {
    if (inkAmount > 0)
      for (const x of Array.isArray(m) ? m : [m]) {
        enableInkHull(x as THREE.ShaderMaterial, { amount: inkAmount, px: inkPx, depthRef: inkDepthBone });
        inkMats.push(x as THREE.ShaderMaterial);
      }
    return m;
  };
  const skinnedOutlineMat = trackMat(inkHull(createSkinnedOutlineMaterial(outlineColor, outlineThick, false)));
  const headOutlineMat = trackMat(inkHull(createSkinnedOutlineMaterial(outlineColor, outlineThick, true)));

  const addTrackedMesh = (mesh: THREE.Mesh, withOutline = false): THREE.Mesh => {
    const visibleIn3D = (withOutline && outlineWeight > 0.2) || inkFull;
    const thick = 0.0011 + Math.max(0.35, outlineWeight) * 0.0012;
    if (mesh instanceof THREE.SkinnedMesh) {
      const ol = new THREE.SkinnedMesh(mesh.geometry, skinnedOutlineMat);
      ol.name = `${mesh.name || 'hair'}_outline`;
      ol.frustumCulled = false;
      ol.userData.isOutline = true;
      ol.userData.visibleIn3D = visibleIn3D;
      linkOutline(ol, mesh);
      ol.visible = visibleIn3D;
      ol.bind(skeleton, mesh.bindMatrix.clone());
      Object.defineProperty(mesh.userData, 'siblingOutline', { value: ol, configurable: true });
    } else {
      const outline = createOutlineMesh(mesh, outlineColor, thick);
      inkHull(outline.material);
      outline.userData.visibleIn3D = visibleIn3D;
      outline.visible = visibleIn3D;
      if (Array.isArray(outline.material)) materials.push(...outline.material);
      else materials.push(outline.material);
      mesh.add(outline);
    }
    return mesh;
  };
  // Meshes without a hull (species parts, the add-on's own meshes) get the same one once they are on the rig.
  const rigidHullMat = trackMat(inkHull(createOutlineMaterial(outlineColor, 0.0011 + Math.max(0.35, outlineWeight) * 0.0012)));
  const inkLines = createInkLineManager(root, profile, {
    headCenter: () => (bonesByName.head ? bonesByName.head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.06, 0)) : null),
    attachHull: (mesh) => {
      const skinned = mesh as THREE.SkinnedMesh;
      const sol = skinned.isSkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry, skinnedOutlineMat) : null;
      const ol: THREE.Mesh = sol ?? new THREE.Mesh(mesh.geometry, rigidHullMat);
      // Named apart from the part so name lookups (`species_tail_*`, `bionic_*`) never pick up the hull.
      ol.name = `ink_hull:${mesh.name || 'mesh'}`;
      ol.frustumCulled = false;
      ol.userData.isOutline = true;
      ol.userData.visibleIn3D = inkFull;
      ol.visible = inkFull;
      linkOutline(ol, mesh);
      mesh.add(ol);
      if (sol) {
        sol.bindMode = skinned.bindMode;
        sol.bind(skinned.skeleton, skinned.bindMatrix.clone());
      }
      return ol;
    },
  });

  endEvaluation();
  const endSkeleton = measure('skeleton');
  // 1. Build 41-bone Skeleton from morphed joints (0..18 core + 20 distal finger bones + 2 toe bones)
  const bones: THREE.Bone[] = [];
  const bonesByName: Record<string, THREE.Bone> = {};
  const restWorldPositions: THREE.Vector3[] = [];
  const restWorldDirs: (THREE.Vector3 | null)[] = [];
  for (let i = 0; i < asset.meta.boneNames.length; i++) {
    const b = new THREE.Bone();
    b.name = asset.meta.boneNames[i]!;
    bones.push(b);
    bonesByName[b.name] = b;
    restWorldPositions.push(new THREE.Vector3(joints[i * 3]!, joints[i * 3 + 1]!, joints[i * 3 + 2]!));
  }
  const parents = asset.meta.parentIndices;
  for (let i = 0; i < bones.length; i++) {
    const p = parents[i]!;
    if (p < 0) {
      bones[i]!.position.copy(restWorldPositions[i]!);
      root.add(bones[i]!);
    } else {
      bones[i]!.position.copy(restWorldPositions[i]!).sub(restWorldPositions[p]!);
      bones[p]!.add(bones[i]!);
    }
  }
  // Spare bones for soft-tissue spring bones (T-2520): soft bodies claim them and reparent them under their parent
  // bone. Unclaimed slots carry no skin weight, so they cost nothing but a bone matrix.
  const SOFT_BODY_SLOTS = 12;
  const softSlots: THREE.Bone[] = [];
  for (let i = 0; i < SOFT_BODY_SLOTS; i++) {
    const b = new THREE.Bone();
    b.name = 'soft_slot';
    bones[0]!.add(b);
    softSlots.push(b);
  }
  const topologyMetrics = computeTopologyMetrics(bodyPlan, ev.scaleY ?? 1);
  // A slime can retain its nucleus and locomotion under an opaque shell.
  // Keep automatic surfaces on legacy custom gelatinous bodies translucent.
  const gelSurface =
    bodyPlan.surfaceMedium === 'translucent-gel' || (topologyMetrics.isGelatinous && (!pal.surfaceMedium || pal.surfaceMedium === 'auto'));
  const circulatoryFluid = resolveCirculatoryFluid(
    ((pal.circulatoryFluidId ?? pal.biology?.circulatoryFluidId) as Parameters<typeof resolveCirculatoryFluid>[0]) ?? undefined,
    pal.circulatoryFluidHex,
  );
  const extensionBones: THREE.Bone[] = [];
  appendAdaptiveExtensionBones(extensionBones, bonesByName, bodyPlan, ev.scaleXZ, ev.scaleY);
  const activeHand = pal.handlingBag?.profile.hand === 'left' ? 'l' : 'r';
  const pad = pal.handlingBag ? attachHandLoad(activeHand, bonesByName) : undefined;
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([...bones, ...softSlots, ...(pad ? [pad.bone] : []), ...extensionBones]);
  inkDepthBone = bonesByName.hips ?? null;
  for (const m of inkMats) m.userData.inkDepthRef = inkDepthBone;
  skeleton.calculateInverses();

  const childTargetMap: Record<number, number> = {
    1: 2,
    2: 3,
    3: 4,
    5: 6,
    6: 7,
    7: 8,
    9: 10,
    10: 11,
    11: 12,
    13: 14,
    14: 15,
    16: 17,
    17: 18,
  };
  for (let i = 0; i < bones.length; i++) {
    const childIdx = childTargetMap[i];
    if (childIdx !== undefined) {
      restWorldDirs[i] = restWorldPositions[childIdx]!.clone().sub(restWorldPositions[i]!).normalize();
    } else {
      restWorldDirs[i] = null;
    }
  }

  endSkeleton();
  const endMaterials = measure('materials and textures');
  // 2. Materials & 1024x1024 Skin Albedo + 512x512 Per-Zone Roughness Map
  // Phase 4: the anime styles paint the puppet's face onto the head (eyes, brows, nose tick, mouth, blush).
  // Keep the mesh renderer when there is no canvas, or the character needs optics the puppet cannot draw.
  const customOptic = (design?: string, shape?: string) => {
    const pattern = design && design !== 'inherit' ? design : pal.customAnatomy?.geneticEyePattern;
    return (pattern && pattern !== 'natural') || (shape && shape !== 'auto');
  };
  const paintsFace =
    typeof document !== 'undefined' &&
    !speciesCaps.skeletal &&
    (!pal.eyeLayout || pal.eyeLayout === 'paired') &&
    !customOptic(pal.leftOptic, pal.leftIrisShape) &&
    !customOptic(pal.rightOptic, pal.rightIrisShape) &&
    paintedFaceAmount(profile) >= PAINTED_FACE_MIN;
  const skinTexPack = buildUniversalSkinTextures(
    { fittedLiner: true, pal, ramps, render, exprOverride: pal.expression ?? 'calm', paintedFace: paintsFace },
    asset.landmarks,
    profile,
  );
  trackTex(skinTexPack.albedoMap);
  trackTex(skinTexPack.roughnessMap);
  trackTex(skinTexPack.bumpMap);
  const skinMat = trackMat(createUniversalSkinMaterial(skinTexPack.albedoMap, skinTexPack.roughnessMap, ramps, render, profile, skinTexPack.bumpMap));
  if (pal.speciesPigment) {
    const motifs = ['flecks', 'leaf', 'stripe', 'patch', 'countershade', 'scale', 'circuit', 'plume', 'marble'];
    skinMat.userData.bodyPattern = new THREE.Vector4(
      1 + motifs.indexOf(pal.speciesPigment.motif),
      1 / Math.max(0.1, ev.scaleY),
      restWorldPositions[3]!.y,
      0,
    );
    skinMat.userData.bodyPigment = new THREE.Color(pal.speciesPigment.accent);
  }
  // A feathered body with a human-featured face (Harpy) keeps the face skin:
  // w flags it and z carries the shoulder line the body pattern already uses.
  if (bodyPlan.headMorph === 'avian-face') {
    skinMat.userData.bodyPattern ??= new THREE.Vector4(0, 1 / Math.max(0.1, ev.scaleY), restWorldPositions[3]!.y, 0);
    (skinMat.userData.bodyPattern as THREE.Vector4).w = 1;
  }
  // Heritage signatures show on the skin whatever its tone: decay for the
  // undead, bark for plant people, cap spots for mushroom folk, pallor for vampires.
  const heritage = speciesCaps.heritageSignature;
  if (heritage) {
    skinMat.userData.heritage = new THREE.Vector4(heritage[0], heritage[1], restWorldPositions[3]!.y, 1 / Math.max(0.1, ev.scaleY));
  }
  if (gelSurface) {
    skinMat.transparent = true;
    skinMat.opacity = speciesCaps.gelOpacity;
    skinMat.depthWrite = false;
    skinMat.userData.isGelatinous = true;
  }
  // Animated detail/tint channels (T-2527), shared by the torso material and every material made from it.
  if (pal.tattooStyle && pal.tattooStyle !== 'none') {
    const origin = ev.eyeCenterL.clone().lerp(ev.eyeCenterR, 0.5);
    skinMat.userData.cheekFrame = new THREE.Vector4(origin.x, origin.y, origin.z, 1000 / ev.headSize);
    skinMat.userData.cheekInk = { crescent: 1, thorn: 2, rune: 3 }[pal.tattooStyle];
  }
  skinMat.userData.markSurface = true;
  const skinMarks = pal.skinMarks?.filter((m) => m.anchor?.part !== 'plate' && m.anchor?.part !== 'extension').map((m) => fittedMark(m, ev));
  if (skinMarks?.length) {
    const data = markVectors(skinMarks, skinMedium);
    skinMat.userData.skinMarks = data;
    skinMat.defines = { ...skinMat.defines, SKIN_MARK_ROWS: data.length };
  }
  setSkinNailFinishes(skinMat, pal);
  const surfaceChannels = createSurfaceChannels(skinMat.userData.perfusionUniforms as SurfaceChannelUniforms);

  const eyePattern = typeof pal.customAnatomy?.geneticEyePattern === 'string' ? pal.customAnatomy.geneticEyePattern : undefined;
  const pupilScale = 0.92 + clamp(pal.arousalDilate ?? 0.25, 0, 1) * 0.24;
  function makeEye(design?: string, tint?: string, shape?: string) {
    const pattern = design && design !== 'inherit' ? design : eyePattern;
    const colors =
      tint && /^#[a-f0-9]{6}$/i.test(tint)
        ? buildCharacterRamps({ ...pal, eyeColor: tint }, (pal.skinUndertone as SkinUndertoneId | undefined) ?? 'neutral', render, phys.pumpFlush)
        : ramps;
    const pack = createPbrEyeMaterial(colors, render, profile, pupilScale, pal.faceArchetype, pattern, shape);
    trackMat(pack.material);
    trackTex(pack.map);
    return { ...pack, colors, pattern, shape };
  }
  const eyePack = makeEye(pal.leftOptic, pal.leftIrisTint, pal.leftIrisShape);
  const rightPack =
    pal.leftOptic === pal.rightOptic && pal.leftIrisTint === pal.rightIrisTint && pal.leftIrisShape === pal.rightIrisShape
      ? eyePack
      : makeEye(pal.rightOptic, pal.rightIrisTint, pal.rightIrisShape);
  const eyePacks = rightPack === eyePack ? [eyePack] : [eyePack, rightPack];

  const lashPack = createEyelashMaterial(ramps.hair.deepShade, render);
  trackMat(lashPack.material);
  trackTex(lashPack.map);

  const hairCapPack = createUniversalHairMaterial(ramps, render, profile);
  trackMat(hairCapPack.material);
  trackTex(hairCapPack.map);

  const hairStrandPack = createFeatheredHairStrandMaterial(ramps, render, profile);
  trackMat(hairStrandPack.material);
  trackTex(hairStrandPack.map);

  const hairAccentPack = createClothingMaterial(ramps.topAccent.base, 'silk', render, profile);
  trackMat(hairAccentPack.material);
  trackTex(hairAccentPack.map);

  // A painted face draws the mouth flat, its lining included (drawn-mouth.ts).
  const mouthCavityMat = trackMat(paintsFace ? createDrawnMouthLiningMaterial(!muzzleByHead[bodyPlan.headMorph]) : createMouthCavityMaterial());
  let inspectingMouth = false;
  let digestiveStudy: ReturnType<typeof createDigestiveStudy> | undefined;
  let tractPreview: ReturnType<typeof createDigestiveStudy> | undefined;
  const abdominalType = abdominalPlan(pal);
  mouthCavityMat.visible = !gelSurface;

  const attachSkinnedOutline = (
    name: string,
    geo: THREE.BufferGeometry,
    masked = false,
    visibleIn3D = outlineWeight > 0.2,
    sourceMesh?: THREE.Object3D,
  ): THREE.SkinnedMesh | null => {
    let material: THREE.Material | THREE.Material[] = masked ? headOutlineMat : skinnedOutlineMat;
    if (name === 'head_skin') {
      const cavityOutlineMat = trackMat(inkHull(headOutlineMat.clone()));
      cavityOutlineMat.visible = false;
      const contour = trackMat(inkHull(createSkinnedOutlineMaterial(outlineColor, outlineThick, true)));
      contour.defines = { ...contour.defines, HEAD_CONTOUR: 1 };
      material = [contour, cavityOutlineMat];
    }
    const ol = new THREE.SkinnedMesh(geo, material);
    ol.name = `${name}_outline`;
    ol.userData.isOutline = true;
    ol.userData.visibleIn3D = visibleIn3D;
    linkOutline(ol, sourceMesh);
    ol.visible = visibleIn3D;
    ol.frustumCulled = false;
    // An explicit bind matrix keeps the skeleton's inverses. A bare bind() recomputes them from the current pose, which
    // overwrites the soft-tissue spring slots placed by then (appendage outlines attach after the soft bodies register).
    ol.updateMatrixWorld(true);
    ol.bind(skeleton, ol.matrixWorld);
    root.add(ol);
    return ol;
  };

  endMaterials();
  const endMeshes = measure('core meshes');
  // 3. Core Skinned Body Meshes (head_skin + torso_skin + eyelashes)
  const headGeo = trackGeo(buildHeadGeometry(ev));
  applySpeciesMarkings(headGeo, ev, bodyPlan, pal);
  pigmentEars(headGeo, bodyPlan.headMorph, pal, paintsFace);
  const liner = fitLiner(headGeo, pal, ramps, profile);
  skinMat.defines = { ...skinMat.defines, FITTED_LINER: 1 };
  skinMat.userData.liner = liner.uniforms;
  if (humanUpper) finishCentaurWaist(skinMat, centaurCoatColor(coatPalette), restWorldPositions[0]!, ev.scaleY, ev.scaleXZ);
  const headMarks = skinMarks?.some((m) => m.anchor?.part === 'head' || !m.anchor);
  // The painted lip seam and skin marks share the same expression-free head coordinates.
  if (paintsFace || headMarks) bindFaceMarks(headGeo);
  if (headMarks) skinMat.defines.HEAD_MARK_REST = 1;
  const syncPiercings = skinMarks?.length ? fitPiercings(headGeo, ev, skinMarks, skinMedium) : undefined;
  const faceMaterials = [skinMat, mouthCavityMat];
  if (syncPiercings) {
    const wall = trackMat(new THREE.MeshStandardMaterial({ color: ramps.skin.base, vertexColors: true, roughness: 0.77 }));
    wall.name = 'piercing_wall';
    faceMaterials.push(wall);
  }
  const headMesh = new THREE.SkinnedMesh(headGeo, faceMaterials);
  headMesh.name = 'head_skin';
  registerMarkSurface(headMesh, 'head', ev.asset.headTris);
  headMesh.frustumCulled = false;
  if (gelSurface) headMesh.renderOrder = 2;
  headMesh.bind(skeleton);
  root.add(headMesh);
  const headOutline = attachSkinnedOutline('head_skin', headGeo, true, outlineWeight > 0.2, headMesh);
  let headVisible = true;

  const dressState = pal.dressState ?? 'clothed';
  // An actorless edition query may describe settings. A rig always needs a known actor.
  const actorAge = Number.isFinite(pal.age) ? pal.age! : 0;
  const skeletal = speciesCaps.skeletal;
  const allowAdultContent = isAdultHooksAllowed(actorAge);
  const adultAccess = () => allowAdultContent && isAdultHooksAllowed(actorAge);
  const isUncensoredAdult = !skeletal && dressState === 'uncensored' && allowAdultContent;
  const isBasewear = !isUncensoredAdult && (dressState === 'basewear' || dressState === 'uncensored' || pal.topStyle === 'none');
  const topOff = !isBasewear && pal.topLayer === 'removed';
  const isDress = !isBasewear && !topOff && pal.topStyle === 'dress';
  const bottomOff = !isBasewear && (!topologyMetrics.clothingBottomSupported || (!isDress && pal.bottomLayer === 'removed'));
  const shoesOn = topologyMetrics.clothingFootwearSupported && pal.shoeLayer !== 'removed' && pal.shoeStyle !== 'barefoot';
  const stowed = topOff && !!pal.stowedJacket && !isUncensoredAdult && pal.outfitKind === 'casual';
  const topStyle = stowed ? pal.stowedJacket!.style : (pal.topStyle ?? 'tee');
  const isHoodieOrBlazer = topStyle === 'hoodie' || !!outerwearPath(topStyle);
  const isTank = topStyle === 'tank' || topStyle === 'sleeveless';
  const isLongSleeve = topStyle === 'longsleeve' || topStyle === 'sweater' || isHoodieOrBlazer;
  const adjustable = isLongSleeve && (!topOff || stowed) && !isBasewear && !isUncensoredAdult && pal.outfitKind === 'casual';
  const path = adjustable ? outerwearPath(topStyle) : undefined;
  const zipper = path?.closure === 'zip';
  const topBit = isTank ? GARMENT_BITS.TANK : isLongSleeve ? GARMENT_BITS.LONGSLEEVE : GARMENT_BITS.TEE;
  const bottomStyle = pal.bottomStyle ?? 'trousers';
  const isSkirt = isDress || bottomStyle === 'skirt' || bottomStyle === 'pleated-skirt';
  const isShorts = bottomStyle === 'shorts';
  const needsTop = (p: RigPalette) => p.chestStyle === 'developed' || p.chestStyle === 'bound' || (p.chestContourPct ?? 0) > 0;
  const wearTop = needsTop(pal);
  const occludedGarmentMask = isUncensoredAdult
    ? 0
    : isBasewear
      ? (wearTop ? GARMENT_BITS.UNDERWEAR_TOP : 0) | GARMENT_BITS.UNDERWEAR_BOTTOM
      : (topOff && !stowed ? GARMENT_BITS.UNDERWEAR_TOP : adjustable ? GARMENT_BITS.TEE : topBit) |
        (bottomOff || isSkirt ? GARMENT_BITS.UNDERWEAR_BOTTOM : isShorts ? GARMENT_BITS.SHORTS : GARMENT_BITS.TROUSERS) |
        (shoesOn && pal.shoeStyle !== 'sandals' ? GARMENT_BITS.SHOES : 0);

  const torsoGeo = trackGeo(buildTorsoSkinGeometry(ev, occludedGarmentMask, topologyMetrics.hideBipedalLegs));
  const equipmentLegs = supportsLegEquipment(bodyPlan.lowerBody);
  const leftFoot = hasFoot(pal, 'left', bodyPlan.lowerBody);
  const rightFoot = hasFoot(pal, 'right', bodyPlan.lowerBody);
  const hasResidual = [pal.leftForearm, pal.rightForearm, ...(equipmentLegs ? [pal.leftLowerLeg, pal.rightLowerLeg] : [])].includes('residual');
  if (hasResidual) trimResidual(torsoGeo, pal, bones, restWorldPositions, equipmentLegs);
  if (topologyMetrics.hideBipedalLegs) {
    const idx = torsoGeo.getIndex();
    const sIdx = torsoGeo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sWt = torsoGeo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    const posAttr = torsoGeo.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (idx && sIdx && sWt && posAttr) {
      const legIndices = new Set<number>();
      for (const bn of ['lThigh', 'rThigh', 'lShin', 'rShin', 'lFoot', 'rFoot', 'lToe', 'rToe']) {
        const b = bonesByName[bn];
        const bi = b ? bones.indexOf(b) : -1;
        if (bi >= 0) legIndices.add(bi);
      }
      const pelvisCutoffY = Math.min((joints[1] ?? 0.92) - 0.13, 0.8 * (ev.scaleY ?? 1));
      // On a clothed replacement trunk the entire leg patch below the shared
      // waist is replaced. Its proximal faces can carry mostly hip weight
      // and otherwise survive the weighted leg cut as isolated triangles.
      const trunk = !isUncensoredAdult;
      const belowWaist = (i: number) => posAttr.getY(i) < joints[1]! && (sIdx.getX(i) === 0 || legIndices.has(sIdx.getX(i)));
      const oldArr = idx.array;
      const kept: number[] = [];
      for (let tIdx = 0; tIdx + 2 < oldArr.length; tIdx += 3) {
        const a = oldArr[tIdx]!;
        const b = oldArr[tIdx + 1]!;
        const c = oldArr[tIdx + 2]!;
        if (trunk && belowWaist(a) && belowWaist(b) && belowWaist(c)) continue;
        if (!shouldCullBipedalLegTriangle(sIdx.array, sWt.array, [a, b, c], legIndices, posAttr.array, pelvisCutoffY)) {
          kept.push(a, b, c);
        }
      }
      // The retained waist can share weights with removed thighs. Transfer
      // those influences after face selection so invisible legs cannot drag
      // the abdominal skin away from its replacement trunk.
      const hip = bones.indexOf(bonesByName.hips!);
      if (hip >= 0) {
        for (let i = 0; i < sIdx.array.length; i++) {
          if (legIndices.has(sIdx.array[i]!)) sIdx.array[i] = hip;
        }
      }
      torsoGeo.setIndex(kept);
    }
  }
  // Chest-size morph per unit weight on each torso vertex, for the live slider preview (T-2554). Refinement
  // interpolates it onto the vertices it adds, like every other attribute.
  {
    const dir = bodyMorphDirection(ev, CHEST_SIZE_MORPH);
    if (dir) {
      const src = ev.asset.torsoSrc;
      const a = new Float32Array(src.length * 3);
      for (let i = 0; i < src.length; i++) {
        a[i * 3] = dir[src[i]! * 3]!;
        a[i * 3 + 1] = dir[src[i]! * 3 + 1]!;
        a[i * 3 + 2] = dir[src[i]! * 3 + 2]!;
      }
      torsoGeo.setAttribute(CHEST_SIZE_PREVIEW_ATTR, new THREE.BufferAttribute(a, 3));
    }
  }
  const torsoMesh = new THREE.SkinnedMesh(torsoGeo, skinMat);
  torsoMesh.name = 'torso_skin';
  registerMarkSurface(torsoMesh, 'torso', ev.asset.torsoTris);
  torsoMesh.frustumCulled = false;
  if (gelSurface) torsoMesh.renderOrder = 2;
  torsoMesh.bind(skeleton);
  pad?.bind(torsoMesh);
  root.add(torsoMesh);
  // Drawn-in marks (Phase 3): short ink strokes on the skin for the anime styles; mods add theirs (registerInkMark).
  const inkMarks = inkAmount > 0 ? createInkMarks({ torso: torsoMesh, color: outlineColor, amount: inkAmount, allowAdult: allowAdultContent }) : null;
  let inkMarkVolumes: unknown;
  const baseMarksOff: Array<() => void> = [];
  const syncInkMarks = () => {
    if (!inkMarks) return;
    // Base marks follow the body: re-placed whenever the shade volumes are refitted.
    const vols = (root.userData as { shadeVolumes?: { chest: Array<{ c: THREE.Vector3; r: number; prot: number }> } | null }).shadeVolumes;
    if (vols !== inkMarkVolumes) {
      inkMarkVolumes = vols;
      for (const off of baseMarksOff.splice(0)) off();
      for (const [id, spec] of baseInkMarks(torsoMesh, vols?.chest ?? [])) baseMarksOff.push(inkMarks.add(id, spec));
    }
    inkMarks.refresh();
  };
  // Surface regions (T-2518) rewrite torso_skin in place: refinement appends vertices (original indices never move),
  // heights are baked into the rest shape and pose correctives become GPU morph targets. Deformers always start from
  // the latest rest shape and only the vertices they move (plus a one-ring) get new normals.
  let surfaceRegions: TorsoSurfaceRegionSystem | null = null;
  let torsoPosition = torsoGeo.getAttribute('position') as THREE.BufferAttribute;
  let torsoBasePos = new Float32Array(torsoPosition.array as Float32Array);
  let torsoBaseNrm = new Float32Array(torsoGeo.getAttribute('normal').array as Float32Array);
  // Rest shape after static deformers: what skin contacts displace and restore to (T-2520).
  let torsoStaticPos = torsoBasePos;
  let torsoStaticNrm = torsoBaseNrm;
  let skinContacts: SkinContactSystem | null = null;
  let softTissue: SoftTissueSystem | null = null;
  let skinAppendages: SkinAppendageSystem | null = null;
  const torsoDeformers = new Map<string, (pos: Float32Array, basePos: Float32Array, count: number) => void>();
  let disposed = false;
  let restoreElbows: () => void = () => {};
  const applyTorsoDeformers = () => {
    if (disposed) return;
    restoreElbows();
    const pos = torsoPosition.array as Float32Array;
    const nrmAttr = torsoGeo.getAttribute('normal') as THREE.BufferAttribute;
    const nrm = nrmAttr.array as Float32Array;
    portSystem?.invalidateRims();
    pos.set(torsoBasePos);
    nrm.set(torsoBaseNrm);
    for (const deform of torsoDeformers.values()) deform(pos, torsoBasePos, torsoPosition.count);
    // A full rewrite: drop any partial (port) upload ranges so the whole buffer goes up.
    torsoPosition.clearUpdateRanges();
    nrmAttr.clearUpdateRanges();
    torsoPosition.needsUpdate = true;
    if (surfaceRegions) surfaceRegions.recomputeMovedNormals(pos, nrm);
    else if (torsoDeformers.size) torsoGeo.computeVertexNormals();
    nrmAttr.needsUpdate = true;
    computeGeometryBounds(torsoGeo);
    if (torsoStaticPos === torsoBasePos || torsoStaticPos.length !== pos.length) {
      torsoStaticPos = new Float32Array(pos.length);
      torsoStaticNrm = new Float32Array(nrm.length);
    }
    torsoStaticPos.set(pos);
    torsoStaticNrm.set(nrm);
    skinContacts?.staticChanged();
    skinAppendages?.resnapAll();
  };
  // Deformers declared pointwise (pure per-point functions of the rest position) can be sampled anywhere, so adaptive
  // surface regions refine where they bend the skin (T-2546).
  const pointwiseDeformers = new Set<string>();
  const deformTorsoVertices = (
    id: string,
    fn: (pos: Float32Array, basePos: Float32Array, count: number) => void,
    options?: Rig3DTorsoDeformerOptions,
  ) => {
    const wasPointwise = pointwiseDeformers.has(id);
    torsoDeformers.set(id, fn);
    if (options?.pointwise) pointwiseDeformers.add(id);
    else pointwiseDeformers.delete(id);
    applyTorsoDeformers();
    // The refinement depends on the deformed shape: re-plan it (throttled like other soft changes). A draft has no
    // refinement to re-plan, so a sculpt dragged live only re-applies; the re-plan waits for the draft to end.
    if (options?.pointwise || wasPointwise) replanForDeformers();
  };
  const removeTorsoDeformation = (id: string) => {
    const wasPointwise = pointwiseDeformers.delete(id);
    if (torsoDeformers.delete(id)) applyTorsoDeformers();
    if (wasPointwise) replanForDeformers();
  };
  const replanForDeformers = () => {
    if (disposed) return;
    if (detailOverride) deformReplanPending = true;
    else surfaceRegions?.invalidate(!attachmentsMounting);
  };
  const samplePos = new Float32Array(3);
  const sampleBase = new Float32Array(3);
  const staticDisplacement = (): Rig3DDisplacementSampler | null => {
    if (!pointwiseDeformers.size) return null;
    const fns = [...torsoDeformers].filter(([id]) => pointwiseDeformers.has(id)).map(([, fn]) => fn);
    return (x, y, z, out, o) => {
      samplePos[0] = sampleBase[0] = x;
      samplePos[1] = sampleBase[1] = y;
      samplePos[2] = sampleBase[2] = z;
      for (const fn of fns) fn(samplePos, sampleBase, 1);
      out[o] = samplePos[0]! - x;
      out[o + 1] = samplePos[1]! - y;
      out[o + 2] = samplePos[2]! - z;
    };
  };
  // Masked (T-2546): the ink thins out around skin appendage roots and body-port openings/canals, where the inverted
  // hull would otherwise poke through folds or interior cavities as dark flecks in soft-anime-cel.
  const torsoOutline = attachSkinnedOutline('torso_skin', torsoGeo, true, outlineWeight >= 0.7 || inkFull, torsoMesh);
  const torsoCavityOutlineMat = torsoOutline ? trackMat(headOutlineMat.clone()) : null;
  if (torsoCavityOutlineMat) torsoCavityOutlineMat.visible = false;
  let portSystem: TorsoPortSystem | null = null;
  const updateTorsoOutlineMask = () => {
    if (!torsoOutline) return;
    const count = torsoGeo.getAttribute('position').count;
    const existing = torsoGeo.getAttribute('aOutlineMask') as THREE.BufferAttribute | undefined;
    const attr = existing && existing.count === count ? existing : new THREE.BufferAttribute(new Float32Array(count), 1);
    const mask = attr.array as Float32Array;
    mask.fill(1);
    // Roots sit on the rest shape (before deformers), like the refine hints they come from; radius = root + 3 mm.
    const base = torsoBasePos.length === count * 3 ? torsoBasePos : (torsoGeo.getAttribute('position').array as Float32Array);
    for (const h of skinAppendages?.refineHints(true) ?? []) {
      const r = Math.max(0, h.radiusMm - 3) * 0.001;
      if (r <= 0) continue;
      // Scaled with the root, with a floor for small roots (the dip around a root does not shrink with it).
      const inner = Math.max(1.3 * r, r + 0.005);
      const outer = Math.max(2.4 * r, r + 0.014);
      for (let i = 0; i < count; i++) {
        const dx = base[i * 3]! - h.point.x;
        if (dx > outer || dx < -outer) continue;
        const d = Math.hypot(dx, base[i * 3 + 1]! - h.point.y, base[i * 3 + 2]! - h.point.z);
        if (d >= outer) continue;
        const t = Math.max(0, (d - inner) / (outer - inner));
        mask[i] = Math.min(mask[i]!, t * t * (3 - 2 * t));
      }
    }
    // Zero ink outline on all body-port canal/rim/skirt vertices and smoothly feather across surrounding perineal skin.
    const portDepthAttr = torsoGeo.getAttribute('portDepth') as THREE.BufferAttribute | undefined;
    if (portDepthAttr && portDepthAttr.count === count) {
      for (let i = 0; i < count; i++) {
        if (portDepthAttr.getX(i) > 0) mask[i] = 0;
      }
    }
    if (portSystem) {
      const portCenter = new THREE.Vector3();
      const maskedRegions = new Set<string>();
      for (const port of portSystem.list()) {
        if (port.status !== 'ready') continue;
        const range = port.vertexRange();
        const end = Math.min(count, range.start + range.count);
        for (let i = Math.max(0, range.start); i < end; i++) mask[i] = 0;
        const regionVerts = surfaceRegions?.regionVertices(port.spec.regionId);
        if (regionVerts) {
          for (let k = 0; k < regionVerts.length; k++) {
            const vi = regionVerts[k]!;
            if (vi < count) mask[vi] = 0;
          }
        }
        port.centerAt(0, portCenter);
        const regFrame = surfaceRegions?.regionFrame(port.spec.regionId);
        const regSpec = surfaceRegions?.regionSpec(port.spec.regionId);
        const regRadM = regSpec ? Math.max(regSpec.radiusMm.u, regSpec.radiusMm.v) * 0.001 : 0;
        const rimR =
          Math.max(port.spec.rim.restWidthMm, port.spec.rim.restHeightMm, (port.spec.skirtRadiusMm ?? 0) * 2, (port.spec.skirtRadiusUMm ?? 0) * 2) *
          0.0005;
        const inner = Math.max(0.022, rimR + 0.01, regRadM * 0.68);
        const outer = inner + 0.022;
        const centers = [portCenter];
        if (regFrame && !maskedRegions.has(port.spec.regionId)) {
          maskedRegions.add(port.spec.regionId);
          centers.push(regFrame.origin);
        }
        for (const cPt of centers) {
          for (let i = 0; i < count; i++) {
            if (mask[i]! <= 0) continue;
            const dx = base[i * 3]! - cPt.x;
            if (dx > outer || dx < -outer) continue;
            const d = Math.hypot(dx, base[i * 3 + 1]! - cPt.y, base[i * 3 + 2]! - cPt.z);
            if (d >= outer) continue;
            const t = Math.max(0, (d - inner) / (outer - inner));
            mask[i] = Math.min(mask[i]!, t * t * (3 - 2 * t));
          }
        }
      }
    }
    if (attr !== existing) torsoGeo.setAttribute('aOutlineMask', attr);
    else attr.needsUpdate = true;
  };
  updateTorsoOutlineMask();

  const lashGeo = trackGeo(new THREE.BufferGeometry());
  lashGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ev.lashPos), 3));
  lashGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(asset.eyelashes.uv), 2));
  const lashSIdx = new Uint8Array(asset.eyelashes.skinIdx);
  const lashSW = new Float32Array(asset.eyelashes.skinW.length);
  for (let i = 0; i < asset.eyelashes.skinW.length; i++) lashSW[i] = asset.eyelashes.skinW[i]! / 255;
  lashGeo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(lashSIdx, 4));
  lashGeo.setAttribute('skinWeight', new THREE.BufferAttribute(lashSW, 4));
  lashGeo.setIndex(new THREE.BufferAttribute(new Uint16Array(asset.eyelashes.tris), 1));
  lashGeo.computeVertexNormals();
  const lashMesh = new THREE.SkinnedMesh(lashGeo, lashPack.material);
  lashMesh.name = 'eyelashes';
  lashMesh.frustumCulled = false;
  lashMesh.bind(skeleton);
  root.add(lashMesh);

  endMeshes();
  const endHead = measure('head and hair');
  // 4. Rigid Head Bone Children (facial_rig, smooth spherical lEyeBall/rEyeBall, painted teeth, tongue, hair_group)
  const headBone = bones[4]!;
  const headJoint = restWorldPositions[4]!;

  const facialGroup = new THREE.Group();
  facialGroup.name = 'facial_rig';
  headBone.add(facialGroup);

  const lEyeGeo = trackGeo(buildSmoothEyeballGeometry(asset.eyeL.radius));
  const rEyeGeo = trackGeo(buildSmoothEyeballGeometry(asset.eyeR.radius));
  const lEyeMesh = new THREE.Mesh(lEyeGeo, eyePack.material);
  lEyeMesh.name = 'lEyeBall';
  lEyeMesh.position.copy(ev.eyeCenterL).sub(headJoint);
  lEyeMesh.scale.setScalar(ev.eyeScale);
  const rEyeMesh = new THREE.Mesh(rEyeGeo, rightPack.material);
  rEyeMesh.name = 'rEyeBall';
  rEyeMesh.position.copy(ev.eyeCenterR).sub(headJoint);
  rEyeMesh.scale.setScalar(ev.eyeScale);
  facialGroup.add(lEyeMesh, rEyeMesh);
  const optics =
    !skeletal && ['central', 'third', 'four'].includes(pal.eyeLayout ?? '')
      ? auxiliaryEyes(pal.eyeLayout, headGeo, headJoint, lEyeMesh, rEyeMesh)
      : undefined;
  if (optics) facialGroup.add(optics.group);
  if (optics?.central) lEyeMesh.visible = rEyeMesh.visible = lashMesh.visible = false;
  // Painted eyes replace the eyeballs and lashes. The face's corrective shapes follow the head's angle to the camera.
  const paintedFace: PaintedFace | null = paintsFace
    ? createPaintedFace({
        human: ev,
        pal: { ...pal, makeupConfig: resolveMakeupConfig(pal, ramps) },
        render,
        profile,
        headGeo,
        eyeL: ev.eyeCenterL,
        eyeR: ev.eyeCenterR,
        eyeRadius: asset.eyeL.radius * ev.eyeScale,
        landmarks: asset.landmarks,
        // The lips' contact edge at rest: the drawn lip line goes on it.
        lipRim: asset.lipRings[0]?.map((s) => new THREE.Vector3().fromArray(ev.bodyPos, s * 3)),
      })
    : null;
  const hideEyeMeshes = !!optics?.central || !!paintedFace;
  if (paintedFace) {
    paintedFace.patchMaterial(skinMat);
    const faceMeshes: THREE.Mesh[] = headOutline ? [headMesh, headOutline] : [headMesh];
    paintedFace.attachMorphs(faceMeshes);
    const headIdx = skeleton.bones.indexOf(headBone);
    const bindToWorld = new THREE.Matrix4();
    const onView = (_r: THREE.WebGLRenderer, _s: THREE.Scene, camera: THREE.Camera) => {
      bindToWorld.multiplyMatrices(headBone.matrixWorld, skeleton.boneInverses[headIdx]!).multiply(headMesh.bindMatrix);
      paintedFace.view(camera, bindToWorld, faceMeshes);
    };
    for (const m of faceMeshes) m.onBeforeRender = onView;
    headMesh.userData.inkFaceWindows = paintedFace.inkWindows;
    lEyeMesh.visible = rEyeMesh.visible = lashMesh.visible = false;
    liner.uniforms.uLidInk.value.w = 0;
    paintedFace.paint({ ...NEUTRAL_FACE });
  }

  const oralRig = createOralAnatomyRig({
    ev,
    headJoint,
    pal,
    ramps,
    render,
    profile,
    head: headBone,
    neck: bonesByName.neck!,
    chest: bonesByName.chest!,
    drawn: !!paintedFace,
  });
  facialGroup.add(oralRig.group);
  if (paintedFace?.mouthOffset) oralRig.drawnMouth?.alignToLips(facialGroup, paintedFace.mouthOffset, paintedFace.sculpt);
  // The visible lip opening carries the line. Avoid drawing each tooth as a separate contour inside it.
  if (paintedFace) oralRig.group.userData.skipInteriorInk = true;
  const poseLips = createLipPose(ev, headGeo);
  const contactCenter = new THREE.Vector3();
  const strawLength = 0.058;
  const straw = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.01, 0.01, strawLength, 32, 1, true)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#4a9b98', roughness: 0.48, side: THREE.DoubleSide })),
  );
  straw.name = 'drinking_straw';
  straw.rotation.x = Math.PI / 2;
  straw.scale.set(0.003, 1, 0.003);
  straw.visible = false;
  facialGroup.add(straw);

  const popsicle = new THREE.Group();
  popsicle.name = 'popsicle';
  const popsicleBar = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.0075, 0.027, 6, 16)),
    trackMat(new THREE.MeshPhysicalMaterial({ color: '#ef7c8e', roughness: 0.38, clearcoat: 0.25 })),
  );
  popsicleBar.name = 'popsicle_bar';
  popsicleBar.scale.z = 0.48;
  const popsicleStick = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.006, 0.024, 0.002)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#d9ae76', roughness: 0.82 })),
  );
  popsicleStick.name = 'popsicle_stick';
  popsicleStick.position.y = -0.033;
  popsicle.add(popsicleBar, popsicleStick);
  popsicle.visible = false;
  facialGroup.add(popsicle);

  // Unified parametric cylinder/oval prop rig (cylinders, ovals, lollipops, spoons, cups)
  const parametricProp = new THREE.Group();
  parametricProp.name = 'parametric_prop';
  const paramBodyMat = trackMat(new THREE.MeshPhysicalMaterial({ color: '#7ab8c4', roughness: 0.32, clearcoat: 0.35 }));
  const paramBodyMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.01, 32, 1, false)), paramBodyMat);
  paramBodyMesh.name = 'parametric_prop_body';
  paramBodyMesh.rotation.x = Math.PI / 2;
  const paramTipMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.01, 24, 16)), paramBodyMat);
  paramTipMesh.name = 'parametric_prop_tip';
  const paramHandleMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0032, 0.0032, 0.045, 16)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#d9ae76', roughness: 0.72 })),
  );
  paramHandleMesh.name = 'parametric_prop_handle';
  paramHandleMesh.rotation.x = Math.PI / 2;
  parametricProp.add(paramBodyMesh, paramTipMesh, paramHandleMesh);
  parametricProp.visible = false;
  facialGroup.add(parametricProp);
  const propHandleAnchorLocal = new THREE.Vector3();
  const propHandleTargetWorld = new THREE.Vector3();

  // 4a. Optional 3D Earrings anchored directly to MakeHuman earlobe landmarks
  const earringKind = rigFeatureFlags(pal).earrings;
  if (earringKind !== 'none') {
    const earGroup = new THREE.Group();
    earGroup.name = 'earrings_group';
    const goldMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#ebc366'),
        metalness: 0.88,
        roughness: 0.22,
        envMapIntensity: 0.8,
      }),
    );
    const lobes = [ev.oralLandmarks.earLobeL.clone().sub(headJoint), ev.oralLandmarks.earLobeR.clone().sub(headJoint)];
    for (let sIdx = 0; sIdx < lobes.length; sIdx++) {
      const lp = lobes[sIdx]!;
      const side = sIdx === 0 ? 1 : -1;
      if (earringKind === 'hoops') {
        const hoopGeo = trackGeo(new THREE.TorusGeometry(0.0072, 0.0011, 10, 22));
        const hoop = new THREE.Mesh(hoopGeo, goldMat);
        hoop.rotation.y = Math.PI * 0.5;
        hoop.position.set(lp.x + side * 0.0012, lp.y - 0.0055, lp.z);
        earGroup.add(hoop);
      } else {
        const studGeo = trackGeo(new THREE.SphereGeometry(0.0022, 12, 10));
        const stud = new THREE.Mesh(studGeo, goldMat);
        stud.position.set(lp.x + side * 0.0015, lp.y + 0.001, lp.z + 0.001);
        earGroup.add(stud);
      }
    }
    facialGroup.add(earGroup);
  }

  // Compute head-bone-local CRANIUM bounds strictly above eyes/nose + nose-free skull samples for collision-free hair fitting
  const craniumMinY = ev.eyeCenterL.y - headJoint.y + 0.016;
  let minHx = Infinity,
    maxHx = -Infinity;
  let minHz = Infinity,
    maxHz = -Infinity;
  let maxHy = -Infinity,
    minChinHy = Infinity;
  const skullPts: number[] = [];
  const headPosAttr = headGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < asset.headSrc.length; i++) {
    const source = asset.headSrc[i]! * 3;
    if (ev.cranium && source >= ev.cranium.length) continue;
    const lx = (ev.cranium?.[source] ?? headPosAttr.getX(i)) - headJoint.x;
    const ly = (ev.cranium?.[source + 1] ?? headPosAttr.getY(i)) - headJoint.y;
    const lz = (ev.cranium?.[source + 2] ?? headPosAttr.getZ(i)) - headJoint.z;
    if (ly > maxHy) maxHy = ly;
    if (lz > 0.045 && ly < minChinHy) minChinHy = ly;
    if (ly > craniumMinY) {
      if (lx < minHx) minHx = lx;
      if (lx > maxHx) maxHx = lx;
      if (lz < minHz) minHz = lz;
      if (lz > maxHz) maxHz = lz;
    }
    const isNoseCone = ly < craniumMinY && lz > 0.072 && Math.abs(lx) < 0.036;
    if ((ly > -0.015 || (lz < -0.01 && ly > -0.068)) && !isNoseCone) {
      skullPts.push(lx, ly, lz);
    }
  }
  const headRx = Math.max(0.068, (maxHx - minHx) * 0.5);
  const headRz = Math.max(0.088, (maxHz - minHz) * 0.5);
  const minBaseY = Number.isFinite(minChinHy) ? minChinHy : -0.055;
  const headH = Math.max(0.18, maxHy - minBaseY);
  const skullCenterZ = (minHz + maxHz) * 0.5;
  const shoulderFall = headJoint.y - restWorldPositions[6]!.y;
  const backDepth = new Float32Array(12);
  const frontDepth = new Float32Array(12);
  if (pal.hairBack !== 'buzz' && pal.hairBack !== 'cropped') {
    for (let j = 0; j < ev.bodyPos.length; j += 3) {
      if (Math.abs(ev.bodyPos[j]! - headJoint.x) > 0.15) continue;
      const i = Math.floor(((headJoint.y - ev.bodyPos[j + 1]!) / shoulderFall) * 4);
      if (i < 0 || i >= backDepth.length) continue;
      backDepth[i] = Math.max(backDepth[i]!, headJoint.z - ev.bodyPos[j + 2]!);
      if (Math.abs(ev.bodyPos[j]! - headJoint.x) > 0.058) frontDepth[i] = Math.max(frontDepth[i]!, ev.bodyPos[j + 2]! - headJoint.z);
    }
  }
  const hairAnchors: UniversalHeadHairAnchors = {
    shoulderFall,
    backDepth,
    frontDepth,
    headRx,
    headRz,
    headH,
    origin: new THREE.Vector3(0, minBaseY, skullCenterZ),
    skullCenterZ,
    skullSamples: new Float32Array(skullPts),
  };

  const bangs: HairBangsId = (pal.hairBangs as HairBangsId | undefined) ?? 'curtain';
  const back: HairBackId =
    (pal.hairBack as HairBackId | undefined) ??
    (pal.hairStyle === 'long' ? 'mid-back' : pal.hairStyle === 'wavy' ? 'shoulder' : pal.hairStyle === 'short' ? 'cropped' : 'chin-bob');
  const hairTex: HairTextureId = (pal.hairTexture as HairTextureId | undefined) ?? 'straight';

  // 4b. Optional 3D Glasses Accessory
  const glassesStyle = pal.glassesStyle ?? (pal.glasses ? 'square' : 'none');
  if (glassesStyle !== 'none') {
    headBone.add(buildEyewear(glassesStyle, lEyeMesh.position, rEyeMesh.position, headRx, optics?.shieldFront, trackGeo, trackMat));
  }

  let maxBodyY = 0;
  for (let i = 1; i < ev.bodyPos.length; i += 3) {
    if (ev.bodyPos[i]! > maxBodyY) maxBodyY = ev.bodyPos[i]!;
  }
  root.userData.baseHeight = maxBodyY / ev.scaleY;
  root.userData.headH = headH;

  endHead();
  const endClothing = measure('clothing');
  // 5. Fitted Skinned Wardrobe (or clean anatomical basewear when dressState === 'basewear' / 'none')
  const hipY = restWorldPositions[13]!.y;
  const kneeY = restWorldPositions[14]!.y;
  const ankleY = restWorldPositions[15]!.y;

  let currentEase = pal.garmentEasePct ?? 0;
  let currentDrape = pal.garmentDrapePct ?? 0;
  const easeScale = () => 1 + currentEase * 0.005;
  const previewRefitters: Array<(shape?: EvaluatedUniversalHuman) => void> = [];
  const refitters: Array<(easeChanged: boolean) => void> = [];
  const fitted = (opts: GarmentSliceOptions) => {
    const tension = () => (opts.drapeStrength === undefined ? 0 : clamp(opts.drapeStrength + currentDrape * 0.003, 0, 1));
    const geo = buildFittedGarmentGeometry(ev, opts, {
      ease: easeScale(),
      drapeStrength: tension(),
      register(fit) {
        if (opts.drapeStrength !== undefined) {
          previewRefitters.push((shape) => {
            fit(easeScale(), tension(), shape);
            geo.computeBoundingBox();
          });
        }
        refitters.push((easeChanged) => {
          if (!easeChanged && opts.drapeStrength === undefined) return;
          fit(easeScale(), tension());
          geo.computeBoundingBox();
          softTissue?.refit(geo);
        });
      },
    });
    return geo;
  };
  let trunkPanel: ReturnType<typeof trunkWaist> | undefined;
  let panelPaint: ReturnType<typeof fittedPaintPoint>;
  const baseBottom = () => {
    const panel = fitted({ bitMask: GARMENT_BITS.UNDERWEAR_BOTTOM, offsetM: 0.0028 });
    if (!topologyMetrics.hideBipedalLegs) return panel;
    const waist = trunkWaist(panel, restWorldPositions[0]!, ev.scaleXZ, bodyPlan.lowerBody);
    trunkPanel = waist;
    panelPaint = fittedPaintPoint(panel, ev.bodyPos);
    refitters.push((easeChanged) => {
      if (easeChanged) {
        waist.refit();
        softTissue?.refit(waist.geometry);
      }
    });
    return waist.geometry;
  };
  const fabric = createFabricMotion(
    bones,
    ev.scaleXZ ?? 1,
    () => {
      if (garments.heldPanel) garments.cancel();
    },
    torsoMesh,
  );
  const pressure = createFittedPressure(torsoGeo, asset.torsoSrc);
  const garments = createGarmentMotion(fabric, pressure, () => restoreElbows());
  let footwear: THREE.SkinnedMesh | undefined;
  // During recovery the heel or cuff can touch down before the toes.
  // The static shadow uses the same foot band in world coordinates.
  const soleIndices = new WeakMap<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, number[]>();
  const solePoint = new THREE.Vector3();
  const soleVertices = createContactReader();
  let thighs: THREE.SkinnedMesh | undefined;
  let cuffs: THREE.SkinnedMesh | undefined;
  const footTransform = new THREE.Matrix4();
  function getPosedSoleY(toFloor?: THREE.Matrix4) {
    let lowest = Infinity;
    const measureFoot = (mesh: THREE.SkinnedMesh) => {
      const positions = mesh.geometry.getAttribute('position');
      let indices = soleIndices.get(positions);
      if (!indices) {
        const limit = ankleY + (mesh === cuffs ? 0.11 : 0.042) * ev.scaleY;
        // Only visible triangles can touch the floor. Covered toes can
        // still be present in the underlying skin buffers.
        const index = mesh.geometry.index;
        const used = new Set<number>();
        for (let j = 0; j < (index?.count ?? positions.count); j++) {
          const i = index ? index.getX(j) : j;
          if (positions.getY(i) <= limit) used.add(i);
        }
        indices = [...used];
        soleIndices.set(positions, indices);
      }
      const transform = toFloor ? footTransform.multiplyMatrices(toFloor, mesh.matrixWorld) : mesh.matrixWorld;
      const read = soleVertices(mesh);
      for (const i of indices) {
        read(i, solePoint).applyMatrix4(transform);
        lowest = Math.min(lowest, solePoint.y);
      }
    };
    measureFoot(torsoMesh);
    if (footwear?.visible) measureFoot(footwear);
    if (toFloor && cuffs?.visible) measureFoot(cuffs);
    return Number.isFinite(lowest) ? lowest : undefined;
  }
  let dressing: JacketDressing | undefined;
  let palmContact: (() => number) | undefined;
  let updateBagGrip: (() => void) | undefined;
  let updateBagContact: (() => void) | undefined;
  let adjustments: GarmentAdjustments | undefined;
  let resumeElbows: (() => void) | undefined;
  const bendPanels: BendPanel[] = [];
  let panelTargets: ReturnType<typeof bindBendPanels> | undefined;
  const armPanels: THREE.SkinnedMesh[] = [];
  const garmentGeometries: THREE.BufferGeometry[] = [];
  const garmentMeshes = new Set<THREE.Object3D>();
  let skirtPanel: THREE.SkinnedMesh | undefined;
  const bindGarment = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, addOutline = false) => {
    geo.computeBoundingBox();
    trackGeo(geo);
    if (hasResidual) trimResidual(geo, pal, bones, restWorldPositions, equipmentLegs);
    garmentGeometries.push(geo);
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.bind(skeleton);
    root.add(mesh);
    garmentMeshes.add(mesh);
    mesh.updateMatrixWorld(true);
    if (garmentSourceIndices(geo)) {
      pressure.register(mesh);
      // The jacket can return from storage under a different mesh name.
      if (name === 'torso_clothing' || name === 'stowed_jacket' || name === 'jacket_lining' || name === 'underwear_top') armPanels.push(mesh);
    }
    // Do not tag coverage pieces or the liner under a skirt.
    if (!isBasewear && !isUncensoredAdult) {
      if (name === 'torso_clothing' || name === 'stowed_jacket')
        garments.register(mesh, 'lifesim.look.topLayer', {
          grip: new THREE.Vector3(restWorldPositions[9]!.x * 0.75, hipY + (restWorldPositions[2]!.y - hipY) * 0.42, 0.15),
        });
      if (name === 'shoes') garments.register(mesh, 'lifesim.look.shoeLayer', { rigid: true });
      if (name === 'skirt' || name === 'thigh' || name === 'shin' || (name === 'pelvis_bottoms' && !isSkirt))
        garments.register(mesh, isDress ? 'lifesim.look.topLayer' : 'lifesim.look.bottomLayer', {
          travel: name === 'skirt' ? 0.07 : 0.035,
          secondary: name === 'skirt' ? 'tube' : undefined,
        });
    }
    const outline = attachSkinnedOutline(name, geo, false, (addOutline && outlineWeight >= 0.45) || inkFull, mesh);
    if (outline) garmentMeshes.add(outline);
    if (name === 'thigh' || name === 'shin' || name === 'pelvis_bottoms') {
      // Splitting trousers for bending must not draw seams at the hip and knee.
      mesh.userData.inkGroup = 'pelvis_bottoms';
      bendPanels.push({ mesh, outline });
    }
    return mesh;
  };

  if (isUncensoredAdult) {
    // Clean unoccluded MakeHuman mannequin torso/pelvis for external 18+ mod attachments.
  } else if (isBasewear) {
    const bwColor = pal.topAccent || '#2d3342';
    const bwPack = createClothingMaterial(bwColor, 'knit', render, profile);
    trackMat(bwPack.material);
    trackTex(bwPack.map);

    if (wearTop) {
      bindGarment('underwear_top', fitted({ bitMask: GARMENT_BITS.UNDERWEAR_TOP, offsetM: 0.0028, drapeStrength: 0.45 }), bwPack.material);
    }
    bindGarment('underwear_bottom', baseBottom(), bwPack.material);
  } else {
    // Two separate shells over the same waist faces intersect when each hem
    // is smoothed. Share a single loop with the same position and skin weights.
    const waist = isShorts ? { bitMask: GARMENT_BITS.SHORTS, offsetM: 0.0056 } : { bitMask: GARMENT_BITS.TROUSERS, offsetM: 0.0064 };
    const join = bottomOff || isSkirt ? { bitMask: GARMENT_BITS.UNDERWEAR_BOTTOM, offsetM: 0.0028 } : waist;
    if (topOff && !stowed) {
      const base = createClothingMaterial('#475569', 'knit', render, profile);
      trackMat(base.material);
      trackTex(base.map);
      bindGarment('underwear_top', fitted({ bitMask: GARMENT_BITS.UNDERWEAR_TOP, offsetM: 0.0028, drapeStrength: 0.45, join }), base.material);
    } else {
      const topFabric: ClothingFabricKind = isHoodieOrBlazer ? 'fleece' : 'cotton';
      const topPack = createClothingMaterial(ramps.top.base, topFabric, render, profile);
      trackMat(topPack.material);
      trackTex(topPack.map);

      if (path) {
        const tee = createClothingMaterial('#e2e8f0', 'cotton', render, profile);
        trackMat(tee.material);
        trackTex(tee.map);
        bindGarment(
          'jacket_lining',
          fitted({ bitMask: GARMENT_BITS.TEE, lining: true, offsetM: 0.0029, drapeStrength: 0.6, join: isSkirt && !bottomOff ? undefined : join }),
          tee.material,
        );
      }
      const shell = bindGarment(
        stowed ? 'stowed_jacket' : 'torso_clothing',
        fitted({
          bitMask: topBit,
          splitFront: !!path,
          join: isSkirt && !bottomOff ? undefined : join,
          offsetM: isHoodieOrBlazer ? 0.0072 : 0.0056,
          drapeStrength: isHoodieOrBlazer ? 0.88 : 0.68,
        }),
        topPack.material,
        true,
      );
      if (adjustable) {
        topPack.material.vertexColors = true;
        const tab = zipper
          ? new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(0.017, 0.032, 0.009)),
              trackMat(new THREE.MeshStandardMaterial({ color: 0xf0b352, metalness: 0.45, roughness: 0.33 })),
            )
          : undefined;
        if (tab) {
          tab.name = 'zipper_tab';
          root.add(tab);
          garmentMeshes.add(tab);
          garments.register(tab, 'lifesim.look.topLayer', { rigid: true });
        }
        adjustments = createGarmentAdjustments(shell, topStyle, restWorldPositions, tab, garments, () => resumeElbows?.());
        adjustments.set(stowed ? pal.stowedJacket!.handles : (pal.garmentAdjustments ?? {}));
        if (path && !pal.handlingHeadwear && !pal.handlingBag)
          dressing = createJacketDressing(root, shell, tab, adjustments, restWorldPositions, stowed, garments.cancel, path);
      }
    }
    if (bottomOff) {
      const base = createClothingMaterial(topologyMetrics.hideBipedalLegs ? ramps.bottom.base : '#334155', 'knit', render, profile);
      trackMat(base.material);
      trackTex(base.map);
      bindGarment('underwear_bottom', baseBottom(), base.material);
    } else {
      const botFabric: ClothingFabricKind = bottomStyle === 'denim' || bottomStyle === 'jeans' || bottomStyle === 'chinos' ? 'denim' : 'knit';
      const botPack = createClothingMaterial(isDress ? ramps.top.base : ramps.bottom.base, isDress ? 'cotton' : botFabric, render, profile);
      trackMat(botPack.material);
      trackTex(botPack.map);

      if (isSkirt) {
        const skGeo = trackGeo(new THREE.BufferGeometry());
        const skPos = new Float32Array(ev.skirtPos.length);
        skPos.set(ev.skirtPos);
        const skirtCutY = kneeY - 0.04;
        const trimmedTris: number[] = [];
        for (let i = 0; i < asset.skirt.tris.length; i += 3) {
          const a = asset.skirt.tris[i]!;
          const b = asset.skirt.tris[i + 1]!;
          const c = asset.skirt.tris[i + 2]!;
          const cy = (skPos[a * 3 + 1]! + skPos[b * 3 + 1]! + skPos[c * 3 + 1]!) / 3;
          if (cy >= skirtCutY) trimmedTris.push(a, b, c);
        }
        skGeo.setAttribute('position', new THREE.BufferAttribute(skPos, 3));
        skGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(asset.skirt.uv), 2));
        const skIdx = new Uint8Array(asset.skirt.skinIdx);
        const skW = new Float32Array(asset.skirt.skinW.length);
        for (let i = 0; i < asset.skirt.skinW.length; i++) skW[i] = asset.skirt.skinW[i]! / 255;
        skGeo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skIdx, 4));
        skGeo.setAttribute('skinWeight', new THREE.BufferAttribute(skW, 4));
        skGeo.setIndex(trimmedTris);
        skGeo.computeVertexNormals();
        skirtPanel = bindGarment('skirt', skGeo, botPack.material, true);

        bindGarment('pelvis_bottoms', fitted({ bitMask: GARMENT_BITS.UNDERWEAR_BOTTOM, offsetM: 0.0028 }), botPack.material);
      } else if (isShorts) {
        bindGarment('pelvis_bottoms', fitted(waist), botPack.material, true);
      } else {
        const splitPelvisY = hipY - 0.04;
        const splitKneeY = kneeY + 0.02;
        bindGarment(
          'pelvis_bottoms',
          fitted({
            ...waist,
            minY: splitPelvisY,
            freezeMinYEdge: true,
          }),
          botPack.material,
        );
        thighs = bindGarment(
          'thigh',
          fitted({
            bitMask: GARMENT_BITS.TROUSERS,
            offsetM: 0.0064,
            minY: splitKneeY,
            maxY: splitPelvisY,
            freezeMinYEdge: true,
            freezeMaxYEdge: true,
          }),
          botPack.material,
        );
        cuffs = bindGarment(
          'shin',
          fitted({
            digitigrade: bodyPlan.lowerBody === 'digitigrade',
            bitMask: GARMENT_BITS.TROUSERS,
            offsetM: 0.0064,
            maxY: splitKneeY,
            freezeMaxYEdge: true,
          }),
          botPack.material,
        );
      }
    }
    if (shoesOn) {
      const shoeColor = mixHex(ramps.shoes.base, ramps.shoes.deepShade, 0.35);
      const shoePack = createClothingMaterial('#ffffff', 'leather', render, profile);
      shoePack.material.vertexColors = true;
      shoePack.material.roughness = pal.shoeStyle === 'sneakers' ? 0.65 : 0.5;
      trackMat(shoePack.material);
      trackTex(shoePack.map);
      footwear = bindGarment('shoes', buildFootwear(ev, pal.shoeStyle, shoeColor), shoePack.material);
    }
  }

  endClothing();
  // Hair below the shoulders rests on what is worn there, not on the skin:
  // a blazer lapel stands ~4 cm proud of the bust. Fold the dressed front
  // into the same quarter-shoulder rows; the hair cache compares them.
  if (pal.hairBack !== 'buzz' && pal.hairBack !== 'cropped') {
    const front = hairAnchors.frontDepth!;
    for (const geo of garmentGeometries) {
      const pos = geo.getAttribute('position');
      for (let j = 0; j < pos.count; j++) {
        const dx = Math.abs(pos.getX(j) - headJoint.x);
        if (dx > 0.15 || dx <= 0.058) continue;
        const i = Math.floor(((headJoint.y - pos.getY(j)) / shoulderFall) * 4);
        if (i >= 0 && i < front.length) front[i] = Math.max(front[i]!, pos.getZ(j) - headJoint.z);
      }
    }
  }
  const endHair = measure('hair fitting');
  const hairSlots = buildUniversalHairSlots({
    skeleton,
    fitScope: buildOptions.fitScope,
    pal,
    anchors: hairAnchors,
    profile,
    bangs,
    back,
    texture: hairTex,
    hairMat: hairCapPack.material,
    strandMat: hairStrandPack.material,
    accentMat: hairAccentPack.material,
    addTrackedMesh,
  });
  for (const g of hairSlots.geometries) trackGeo(g);
  headBone.add(hairSlots.root);
  endHair();
  // 6. Live Facial Expression, Oral/Throat/Tongue, Physiology, Body & Mod Controller
  let activeExpr: string = pal.expression ?? 'calm';
  let activeMakeup: MakeupConfig | undefined = pal.makeupConfig;
  const baselineFatigue = pal.energyPct !== undefined && pal.energyPct < 35 ? clamp((35 - pal.energyPct) / 140, 0, 0.2) : 0;
  let lastStateSig = '';
  let lastOralVisible = false;
  let lastBlinkL = 0;
  let lastBlinkR = 0;
  let lastPupilScale = pupilScale;
  let lastPose: SkeletonPose | null = null;
  let explicitBodyLoopSet = false;
  let playbackPaused = false;
  let playbackSpeed = 1;
  let simTime = 0;
  let lastCallerElapsed = 0;

  const exchangePlan = respiratoryPlan(pal);
  const physioEngine = createAnatomyPhysiologyEngine(exchangePlan, buildOptions.previousCirculation);
  if (pal.handlingHeadwear) {
    const { profile, stowed } = pal.handlingHeadwear;
    dressing = createHeadwearDressing(root, bones, restWorldPositions, hairAnchors, profile, stowed);
  } else if (pal.wornHeadwear) {
    const hat = fittedHeadwear(headBone, hairAnchors, pal.wornHeadwear);
    trackGeo(hat.geometry);
    trackMat(hat.material);
  }
  const bagProfile = pal.handlingBag?.profile ?? pal.wornBag;
  let wornBagMesh: THREE.Mesh | undefined;
  const bendArms = createElbowBend(torsoMesh, ev.asset.torsoSrc, armPanels, !!path);
  restoreElbows = bendArms.restore;
  resumeElbows = () => {
    if (lastBodyFrame) bendArms.step();
  };
  const guideBagArm = bagProfile && createBagArmGuide(bones, bagProfile);
  if (pal.handlingBag) {
    const { profile, stowed } = pal.handlingBag;
    const bag = createBagDressing(
      root,
      bones,
      restWorldPositions,
      profile,
      stowed,
      ev.handAxes?.[activeHand],
      () => {
        bendArms.restore();
        bendArms.step();
      },
      (weight) => clearance.aroundWrist(profile.hand === 'left', weight),
    );
    palmContact = bag.palmContact;
    dressing = bag.handling;
    wornBagMesh = bag.mesh;
    updateBagContact = bag.updateContact;
    updateBagGrip = bag.updateGrip;
  } else if (pal.wornBag) {
    const { mesh, contact } = fittedBag(root, bones, restWorldPositions, pal.wornBag);
    updateBagContact = contact;
    wornBagMesh = mesh;
    trackGeo(mesh.geometry);
    trackMat(mesh.material);
  }
  let lastBodyFrame: BodyFrameResult | null = null;
  let lastOralRes: OralFrameResult | null = null;
  let lastTelemetry: AnatomyTelemetry | null = null;
  let activeModAnimId: string | null = null;
  let liveMotionRhythm = 1;
  let liveMotionIntensity = 1;
  let liveMotionPhaseOffsetRad = 0;
  let lastPropActive = false;
  let lastPropHandHeld = true;
  let lastPropDiameterMm = 14;
  let lookAtTargetWorld: THREE.Vector3 | null = null;
  let leftHandIkTargetWorld: THREE.Vector3 | null = null;
  let rightHandIkTargetWorld: THREE.Vector3 | null = null;
  let leftHandIkPose: HandPoseId | undefined;
  let rightHandIkPose: HandPoseId | undefined;

  // Exact surface-fitted anatomical anchor sockets sampled from evaluated bodyPos
  const chestRefY = restWorldPositions[2]!.y;
  const hipBase = restWorldPositions[0]!;
  const bpArr = ev.bodyPos;
  let bestChestLZ = -Infinity;
  const chestLSurf = new THREE.Vector3(0.078 * (ev.scaleXZ ?? 1), chestRefY - 0.03, 0.14 * (ev.scaleXZ ?? 1));
  let bestChestRZ = -Infinity;
  const chestRSurf = new THREE.Vector3(-0.078 * (ev.scaleXZ ?? 1), chestRefY - 0.03, 0.14 * (ev.scaleXZ ?? 1));
  let bestPelvisZ = -Infinity;
  const pelvisAntSurf = new THREE.Vector3(0, hipBase.y - 0.072 * ev.scaleY, 0.088 * (ev.scaleXZ ?? 1));
  let bestInferiorScore = Infinity;
  const pelvisInfSurf = new THREE.Vector3(0, hipBase.y - 0.092 * ev.scaleY, 0.028 * ev.scaleXZ);
  let bestPosteriorScore = Infinity;
  const pelvisPostSurf = new THREE.Vector3(0, hipBase.y - 0.075 * ev.scaleY, -0.025 * ev.scaleXZ);
  let bestPerinealScore = Infinity;
  const perinealSurf = new THREE.Vector3(0, hipBase.y - 0.09 * ev.scaleY, 0.008 * ev.scaleXZ);
  let bestAbdomenScore = Infinity;
  const abdomenMidSurf = new THREE.Vector3(0, hipBase.y + 0.068 * ev.scaleY, 0.095 * (ev.scaleXZ ?? 1));
  let bestPelvisUpperScore = Infinity;
  const pelvisUpperSurf = new THREE.Vector3(0, hipBase.y - 0.032 * ev.scaleY, 0.09 * (ev.scaleXZ ?? 1));
  const chestCandL: number[] = [];
  const chestCandR: number[] = [];
  for (let vi = 0; vi < bpArr.length; vi += 3) {
    const bx = bpArr[vi]!;
    const by = bpArr[vi + 1]!;
    const bz = bpArr[vi + 2]!;
    if (bx > 0.045 && bx < 0.145 && by > chestRefY - 0.13 && by < chestRefY + 0.04 && bz > 0) {
      chestCandL.push(bx, by, bz);
      if (bz > bestChestLZ) {
        bestChestLZ = bz;
        chestLSurf.set(bx, by, bz);
      }
    }
    if (bx < -0.045 && bx > -0.145 && by > chestRefY - 0.13 && by < chestRefY + 0.04 && bz > 0) {
      chestCandR.push(bx, by, bz);
      if (bz > bestChestRZ) {
        bestChestRZ = bz;
        chestRSurf.set(bx, by, bz);
      }
    }
    // Sample pelvic landmarks strictly on the true sagittal midline (|x| < 5 mm scaled):
    // wider windows grab inner-thigh or inner-glute overhang vertices 18–35 mm below the
    // real midline skin, floating anchors in mid-air once x is zeroed.
    const drop = (hipBase.y - by) / ev.scaleY;
    const depth = bz / ev.scaleXZ;
    const onMidline = Math.abs(bx) < 0.005 * ev.scaleXZ;
    if (onMidline && drop < 0.115 && drop > 0.05 && depth < -0.012 && depth > -0.048) {
      const score = Math.abs(drop - 0.075) + Math.abs(depth + 0.0254) * 1.1;
      if (score < bestPosteriorScore) {
        bestPosteriorScore = score;
        pelvisPostSurf.set(0, by, bz);
      }
    }
    // Inferior pelvic floor (anterior/mid crotch vestibule, true midline skin).
    if (onMidline && drop > 0.065 && drop < 0.12 && depth > 0.012 && depth < 0.055) {
      const score = Math.abs(drop - 0.0915) + Math.abs(depth - 0.028) * 1.1;
      if (score < bestInferiorScore) {
        bestInferiorScore = score;
        pelvisInfSurf.set(0, by, bz);
      }
    }
    if (onMidline && drop > 0.065 && drop < 0.12 && depth > -0.008 && depth < 0.022) {
      const perinealScore = Math.abs(drop - 0.0895) + Math.abs(depth - 0.0086) * 1.1;
      if (perinealScore < bestPerinealScore) {
        bestPerinealScore = perinealScore;
        perinealSurf.set(0, by, bz);
      }
    }
    if (Math.abs(bx) < 0.018 * ev.scaleXZ) {
      if (drop > 0.042 && drop < 0.098 && depth > 0.04 && bz > bestPelvisZ) {
        bestPelvisZ = bz;
        pelvisAntSurf.set(0, by, bz);
      }
      const abdDy = Math.abs((by - hipBase.y) / ev.scaleY - 0.068);
      if (abdDy < 0.025 && depth > 0.045) {
        const abdScore = abdDy * 2.0 + Math.abs(bx) - depth * 0.25;
        if (abdScore < bestAbdomenScore) {
          bestAbdomenScore = abdScore;
          abdomenMidSurf.set(0, by, bz);
        }
      }
      if (drop >= 0.015 && drop <= 0.048 && depth > 0.045) {
        const puScore = Math.abs(drop - 0.032) * 2.0 + Math.abs(bx) - depth * 0.25;
        if (puScore < bestPelvisUpperScore) {
          bestPelvisUpperScore = puScore;
          pelvisUpperSurf.set(0, by, bz);
        }
      }
    }
  }
  // The chest apex is the local summit of the breast or pectoral mound, not the most forward vertex: on a flat or
  // forward-leaning chest that sits on the sternal plateau, centimetres medial of the mound.
  // Near a flat surface a moving ridge can outscore the mound and pull
  // the anchor away from the dense rings. Follow the source landmark as
  // the contour compresses, keeping the usual peak fit for fuller forms.
  const sites = compressedChestSites(ev.asset);
  const follow = sites ? THREE.MathUtils.smoothstep(-(builtWeights[CHEST_SIZE_MORPH] ?? 0), 0.1, 0.42) : 0;
  if (follow < 1) {
    chestApex(chestCandL, bestChestLZ, chestLSurf);
    chestApex(chestCandR, bestChestRZ, chestRSurf);
  }
  if (sites && follow) {
    chestLSurf.lerp(new THREE.Vector3().fromArray(ev.bodyPos, sites.left), follow);
    chestRSurf.lerp(new THREE.Vector3().fromArray(ev.bodyPos, sites.right), follow);
  }
  const swingClearance = createSwingClearance(ev, restWorldPositions, garmentGeometries, bones, torsoMesh, skirtPanel);
  const clearance = createArmClearance(ev, restWorldPositions, garmentGeometries, bones);
  const furnitureFit = bodyPlan.lowerBody === 'biped' || bodyPlan.lowerBody === 'digitigrade' ? createFurnitureFit(root, bones) : undefined;
  const equipment = createMobility(pal, root, bones, restWorldPositions, equipmentLegs);
  let rolling = false;
  const bodyController = createBodyAnimationController({
    wheelchair: equipment?.wheelchair,
    footrestHeight: equipment?.footrestHeight,
    rimTarget: equipment?.rimTarget,
    passiveExchange: exchangePlan.exchange === 'none' || exchangePlan.exchange === 'diffuse',
    motionStyle: pal.motionStyle,
    furnitureFit,
    clearance,
    swingClearance,
    // Contact bands must see this pose's knee morph, including on the
    // first frozen frame and after each shin pitch adjustment.
    floorContacts: () =>
      createFloorContacts(torsoMesh, [thighs, cuffs], kneeY, ankleY, () => {
        const weights = torsoMesh.morphTargetInfluences;
        if (!weights?.length || !surfaceRegions) return;
        surfaceRegions.influencesFor(computePoseSignals(bonesByName, { gluteFullness01 }), weights);
        panelTargets?.sync();
      }),
    handAxes: ev.handAxes,
    bones,
    restWorldPositions,
    parents,
    chestDepth: Math.max(chestLSurf.z, chestRSurf.z) - restWorldPositions[2]!.z,
    armScale: pal.armScale,
    shoulderScale: pal.shoulderScale,
  });

  const anatomicalAnchors: Rig3DAnatomicalAnchors = {
    chestL: chestLSurf,
    chestR: chestRSurf,
    chestNormalL: new THREE.Vector3(0.22, -0.06, 0.97).normalize(),
    chestNormalR: new THREE.Vector3(-0.22, -0.06, 0.97).normalize(),
    sternum: new THREE.Vector3(0, (chestLSurf.y + chestRSurf.y) * 0.5 + 0.01, Math.min(chestLSurf.z, chestRSurf.z) - 0.018),
    pelvisAnterior: pelvisAntSurf,
    pelvisInferior: pelvisInfSurf,
    pelvisNormal: new THREE.Vector3(0, -0.32, 0.94).normalize(),
    pelvisPosterior: pelvisPostSurf,
    pelvisPosteriorNormal: new THREE.Vector3(0, -0.78, -0.62).normalize(),
    perinealBridge: perinealSurf,
    pelvisUpper: pelvisUpperSurf,
    abdomenMid: abdomenMidSurf,
    hipsCenter: hipBase.clone(),
    mouthCenter: new THREE.Vector3(0, ev.eyeCenterL.y - 0.056, 0.105),
    lHand: restWorldPositions[8]!.clone(),
    rHand: restWorldPositions[12]!.clone(),
  };

  // Surface regions: anchors resolve to rest-pose skin points with outward normals.
  const surfaceAnchorFrames: Record<Rig3DSurfaceAnchorName, { origin: THREE.Vector3; normal: THREE.Vector3 }> = {
    pelvisAnterior: { origin: anatomicalAnchors.pelvisAnterior, normal: anatomicalAnchors.pelvisNormal },
    pelvisInferior: { origin: anatomicalAnchors.pelvisInferior, normal: new THREE.Vector3(0, -0.97, 0.24).normalize() },
    pelvisPosterior: { origin: anatomicalAnchors.pelvisPosterior, normal: anatomicalAnchors.pelvisPosteriorNormal },
    perinealBridge: { origin: anatomicalAnchors.perinealBridge, normal: new THREE.Vector3(0, -0.96, -0.28).normalize() },
    pelvisUpper: { origin: anatomicalAnchors.pelvisUpper!, normal: new THREE.Vector3(0, 0.12, 0.99).normalize() },
    abdomenMid: { origin: anatomicalAnchors.abdomenMid!, normal: new THREE.Vector3(0, 0.04, 1.0).normalize() },
    chestL: { origin: anatomicalAnchors.chestL, normal: anatomicalAnchors.chestNormalL },
    chestR: { origin: anatomicalAnchors.chestR, normal: anatomicalAnchors.chestNormalR },
  };
  const pelvisPosteriorLocal = anatomicalAnchors.pelvisPosterior.clone().sub(restWorldPositions[0]!);
  const spellProps = createSpellProps(root, bonesByName.rHand!, bonesByName.chest!);
  const speciesController = createSpeciesModelController({
    skeleton,
    pal: coatPalette,
    render,
    ev,
    bonesByName,
    restWorldPositions,
    pelvisPosteriorLocal,
    shoesOn,
    bodyPlan,
    torsoGeometry: torsoGeo,
  });
  // Residual endpoints are collision-only. Keep them out of the grip and
  // sole maps used by interaction eligibility and pose retargeting.
  const cores = [...(speciesController.contactCores ?? [])];
  const omitted = new Set<string>();
  function residualCore(segment: string, parent: number, radius: number) {
    omitted.add(segment);
    cores.push({
      id: segment,
      bone: bones[parent]!,
      end: bones[parent + 1]!.position.clone().multiplyScalar(residualFraction),
      radius: radius * ev.scaleXZ,
    });
  }
  if (!hasHand(pal, 'left')) residualCore('lWrist-lElbow', 7, 0.035);
  if (!hasHand(pal, 'right')) residualCore('rWrist-rElbow', 11, 0.035);
  if (topologyMetrics.hideBipedalLegs) {
    for (const id of ['lHip-lKnee', 'rHip-rKnee', 'lKnee-lAnkle', 'rKnee-rAnkle']) omitted.add(id);
  } else {
    if (!leftFoot) residualCore('lKnee-lAnkle', 14, 0.05);
    if (!rightFoot) residualCore('rKnee-rAnkle', 17, 0.05);
  }
  const contactLayout = cores.length ? { cores, omitted } : undefined;
  if (ev.cranium) {
    const features = headBone.getObjectByName('species_head_' + bodyPlan.headMorph)!;
    mountPinnae(headMesh, features, headJoint, skeleton, trackGeo, (mesh, ids) => registerMarkSurface(mesh, 'head', asset.headTris, ids));
    // A species pinna is all outer ear to the line art.
    for (const o of features.children) if (/^species_pinna_/.test(o.name)) o.userData.inkEar = true;
  }
  // The head's own ears: the anime styles draw them simply (ink-lines.ts INK_PART_EAR).
  if (inkAmount > 0 && !hidesHumanEarsForHead(bodyPlan.headMorph))
    headMesh.geometry.userData.inkEarVerts = outerEarVertices(headMesh.geometry, [ev.oralLandmarks.earLobeL, ev.oralLandmarks.earLobeR]);
  const bionicController = createBionicLimbController({ pal, ev, skeleton, body: torsoMesh, hideLegs: topologyMetrics.hideBipedalLegs });
  const geneticController = createGeneticModsController({ pal, bonesByName, ev });
  const internalOrgansController = createInternalOrgansController({
    pal,
    bonesByName,
    ev,
    pelvicDrop: hipBase.y - pelvisInfSurf.y,
    circulatoryFluid,
    isGelatinous: topologyMetrics.isGelatinous,
    gelSurface,
  });
  const layerOptions = equipmentLegs ? pal : { ...pal, leftLowerLeg: undefined, rightLowerLeg: undefined };
  const boneBody = skeletal
    ? createSkeletalBody(root, bonesByName, ev.scaleXZ, ev.scaleY, pal.spectralArm ?? 'attached', layerOptions, !topologyMetrics.hideBipedalLegs)
    : undefined;
  let layerSelection: AnatomyLayer | 'organs' = 'organs';
  let layerView = false;
  let layerCut = false;
  let activeLayer: ReturnType<typeof createAnatomyLayer> | undefined;
  function syncAnatomyLayer() {
    if (boneBody) return;
    activeLayer?.dispose();
    activeLayer = undefined;
    const useLayer = layerView && layerSelection !== 'organs';
    if (layerView && layerSelection !== 'organs') {
      activeLayer = createAnatomyLayer(
        layerSelection,
        root,
        bonesByName,
        ev.scaleXZ,
        ev.scaleY,
        !topologyMetrics.hideBipedalLegs,
        'attached',
        layerOptions,
      );
      activeLayer.update(0);
    }
    // The X-ray uses the same posed wall, without an outlet or any contact.
    const showTract = layerView && !useLayer && abdominalType !== 'none' && !digestiveStudy?.mesh.visible;
    if (showTract && !tractPreview) {
      tractPreview = createDigestiveStudy(
        oralRig,
        hipsBone,
        bonesByName.spine!,
        bonesByName.chest!,
        ev.scaleXZ,
        ev.scaleY,
        abdominalType === 'processor',
        hipBase.y - pelvisPostSurf.y,
      );
      const mesh = tractPreview.mesh;
      mesh.name = 'organ_digestive_tract';
      mesh.material.userData.inspectionRole = 'organ';
      if (abdominalType === 'alchemical') mesh.material.emissive.setHex(0x117887);
      mesh.renderOrder = 112;
      // The oral group culls its children behind closed lips.
      facialGroup.add(mesh);
    }
    if (tractPreview) {
      tractPreview.mesh.visible = showTract;
      if (showTract) tractPreview.update(sampleMouthCenter(), internalOrgansController.getOrganFillState());
    }
    internalOrgansController.setVisibilityState({
      xray: layerView && !useLayer,
      cutaway: layerCut && !useLayer,
      connectedTract: showTract || digestiveStudy?.mesh.visible,
      isolatedLayer: useLayer,
    });
  }
  let lastSweatBeadAt = -1;
  const gluteFullnessRaw = pal.customAnatomy?.gluteFullness;
  const gluteFullness01 = typeof gluteFullnessRaw === 'number' ? Math.min(1, Math.max(0, gluteFullnessRaw / 100)) : 0.5;
  surfaceRegions = createTorsoSurfaceRegions({
    geometry: torsoGeo,
    resolveAnchor: (name) => surfaceAnchorFrames[name] ?? null,
    maxSubdivision: startDetail.regionSubdivision,
    triangleBudget: startDetail.regionTriangleBudget,
    totalTriangleBudget: startDetail.anatomyTriangleBudget,
    morphBudget: { maxTargets: startDetail.maxMorphCorrectives, maxBytes: startDetail.morphMemoryBytes },
    // Every visible appendage vertex copies every torso morph target (positions only).
    extraMorphVertices: () => skinAppendages?.cost().vertices ?? 0,
    extraMorphBytes: (id) => bendPanelBytes(bendPanels, id),
    channels: surfaceChannels,
    staticDisplacement,
    previewAttribute: CHEST_SIZE_PREVIEW_ATTR,
  });
  const previewScalars = new Map<(typeof torsoAxes)[number], Float32Array>();
  const onTorsoRebuilt = () => {
    restoreElbows();
    previewScalars.clear();
    if (!surfaceRegions) return;
    torsoPosition = torsoGeo.getAttribute('position') as THREE.BufferAttribute;
    torsoBasePos = new Float32Array(surfaceRegions.basePositions());
    torsoBaseNrm = new Float32Array(surfaceRegions.baseNormals());
    torsoMesh.updateMorphTargets();
    torsoOutline?.updateMorphTargets();
    if (bendPanels.length) panelTargets = bindBendPanels(torsoMesh, ev.asset.torsoSrc, bendPanels, skeletal ? kneeY : undefined);
    // Ports add geometry groups 1..N (canal mucosa or custom per-port material styles); without ports the skin keeps one material.
    const portKeys = surfaceRegions.portMaterialKeys();
    const canalMats = portKeys.map(resolvePortCanalMaterial);
    (torsoMesh as THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>).material = torsoGeo.groups.length
      ? [skinMat, ...canalMats]
      : skinMat;
    if (torsoOutline && headOutlineMat && torsoCavityOutlineMat) {
      (torsoOutline as THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>).material = torsoGeo.groups.length
        ? [headOutlineMat, ...portKeys.map(() => torsoCavityOutlineMat)]
        : headOutlineMat;
    }
    if (torsoDeformers.size) applyTorsoDeformers();
    else {
      torsoStaticPos = torsoBasePos;
      torsoStaticNrm = torsoBaseNrm;
    }
    // Soft-body weights are painted on top of the fresh weights; contacts re-index the new mesh.
    softTissue?.repaint(torsoGeo);
    // Appendages weld to the new topology and its fresh weights.
    skinAppendages?.rebindAll();
    updateTorsoOutlineMask();
    regionHeights.clear();
    skinContacts?.rebuild();
    fluidSystem?.rebuildMeshLUT(torsoGeo, skeleton);
  };
  // Canal mucosa: the character's own skin shader (same art-style lighting), coloured by the port's per-vertex tint.
  const portCanalMat = trackMat(
    createMatchingSkinMaterial({ ramps, render, profile, perfusionUniforms: skinMat.userData.perfusionUniforms, roughness: 0.5, clearcoat: 0.05 }),
  );
  portCanalMat.defines = { ...portCanalMat.defines, STUDIO_CAVITY: 1 };
  portCanalMat.name = 'port_canal_mucosa';
  portCanalMat.userData.inspectionRole = 'canal';
  if (gelSurface) {
    portCanalMat.transparent = true;
    portCanalMat.opacity = speciesCaps.gelOpacity;
    portCanalMat.depthWrite = false;
    portCanalMat.userData.isGelatinous = true;
  }
  const extraPortCanalMats = new Map<string, THREE.MeshPhysicalMaterial>();
  const resolvePortCanalMaterial = (key: string): THREE.MeshPhysicalMaterial => {
    if (!key || key === 'default') return portCanalMat;
    const cached = extraPortCanalMats.get(key);
    if (cached) return cached;
    const [, style = 'default', emissiveHex = '', emissiveStr = '', metalStr = '', roughStr = '', pigmentMask = ''] = key.split(':');
    const roughness =
      Number.isFinite(Number(roughStr)) && roughStr !== ''
        ? clamp(Number(roughStr), 0.08, 0.92)
        : style === 'metallic'
          ? 0.24
          : style === 'silicone'
            ? 0.42
            : style === 'elastomer'
              ? 0.56
              : style === 'bio-gel'
                ? 0.14
                : style === 'gloss'
                  ? 0.16
                  : style === 'luminous'
                    ? 0.28
                    : 0.34;
    const metalness =
      Number.isFinite(Number(metalStr)) && metalStr !== ''
        ? clamp(Number(metalStr), 0, 1)
        : style === 'metallic'
          ? 0.78
          : style === 'synthetic'
            ? 0.18
            : style === 'elastomer'
              ? 0.08
              : style === 'silicone'
                ? 0.02
                : 0;
    const clearcoat =
      style === 'bio-gel'
        ? 0.92
        : style === 'gloss'
          ? 0.85
          : style === 'synthetic'
            ? 0.55
            : style === 'metallic'
              ? 0.42
              : style === 'silicone'
                ? 0.32
                : 0.22;
    const m = trackMat(
      createMatchingSkinMaterial({
        ramps,
        render,
        profile,
        perfusionUniforms: skinMat.userData.perfusionUniforms,
        roughness,
        clearcoat,
      }),
    );
    m.metalness = metalness;
    m.defines = { ...m.defines, STUDIO_CAVITY: 1 };
    m.name = `port_canal_${style}`;
    m.userData.inspectionRole = 'canal';
    m.customProgramCacheKey = () => 'port_canal_pooled_v1';
    if (gelSurface) {
      m.transparent = true;
      m.opacity = speciesCaps.gelOpacity;
      m.depthWrite = false;
      m.userData.isGelatinous = true;
    }
    const setMod = m.userData.setModStyle as
      ((o: { style?: string; emissiveHex?: string; emissiveStrength?: number; metallic?: number }) => void) | undefined;
    if (setMod) {
      if (style === 'metallic') setMod({ style: 'bionic-chrome', metallic: metalness });
      else if (style === 'synthetic' || style === 'silicone' || style === 'elastomer') setMod({ style: 'bionic-synth', metallic: metalness });
      else if (style === 'luminous' || style === 'bio-gel') {
        const es =
          Number.isFinite(Number(emissiveStr)) && emissiveStr !== '' ? clamp(Number(emissiveStr), 0, 0.45) : style === 'bio-gel' ? 0.34 : 0.32;
        setMod({ style: 'bioluminescent', emissiveHex: emissiveHex || '#38e8ff', emissiveStrength: es });
      }
    }
    if (pigmentMask) {
      const mask = Number(pigmentMask);
      m.userData.setModStyle?.({ pigment: [!!(mask & 1), !!(mask & 2)] });
    }
    extraPortCanalMats.set(key, m);
    return m;
  };
  // External mucosa: moist clearcoat response WITHOUT internal cavity darkening, for welded outer mucosa appendages.
  const externalMucosaMat = trackMat(
    createMatchingSkinMaterial({
      ramps,
      render,
      profile,
      perfusionUniforms: skinMat.userData.perfusionUniforms,
      roughness: 0.24,
      clearcoat: 0.68,
      materialWetness: 0.35,
    }),
  );
  externalMucosaMat.name = 'external_mucosa';
  if (gelSurface) {
    externalMucosaMat.transparent = true;
    externalMucosaMat.opacity = speciesCaps.gelOpacity;
    externalMucosaMat.depthWrite = false;
    externalMucosaMat.userData.isGelatinous = true;
  }
  const offTorsoRebuilt = surfaceRegions.onRebuild(onTorsoRebuilt);
  // Fluid simulation (UV gravity advection, meniscus strands, droplets, and port reservoirs; anatomy-neutral).
  const initialDetail = startDetail;
  const fluidSystem: Rig3DFluidSystem = createFluidSystem({
    root,
    resolution: initialDetail.level === 'high' ? 512 : 256,
    profile,
  });
  root.add(fluidSystem.meshGroup);
  const perfUniforms = skinMat.userData.perfusionUniforms as SkinPerfusionUniforms;
  perfUniforms.uFluidMap = { value: fluidSystem.texture };
  perfUniforms.uFluidEnabled = fluidSystem.enabledUniform;
  perfUniforms.uFluidPalette = { value: fluidSystem.paletteUniform };
  perfUniforms.uFlushColor.value.set(circulatoryFluid.flushHex);
  const mediumCode = surfaceCode(skinMedium);
  if (perfUniforms.uSurfaceMedium) perfUniforms.uSurfaceMedium.value = mediumCode;
  if (perfUniforms.uSlimeParams) {
    const gelAlpha = gelSurface ? speciesCaps.gelShaderAlpha : 1.0;
    perfUniforms.uSlimeParams.value.set(gelAlpha, 0.85, gelSurface ? 0.45 : 0.2, speciesCaps.gelTint === 'jelly' ? 1.0 : 0.5);
  }
  if (perfUniforms.uScaleChitinParams) {
    const scaleOverridePct = Number(pal.customAnatomy?.scaleReliefPct ?? 0);
    const scaleRelief =
      Number.isFinite(scaleOverridePct) && scaleOverridePct > 0
        ? clamp(scaleOverridePct / 100, 0, 1)
        : mediumCode === 2 || mediumCode === 3
          ? 0.85
          : 0;
    perfUniforms.uScaleChitinParams.value.set(scaleRelief, mediumCode === 2 ? 7.0 : 9.0, 0.85, 0);
  }
  if (perfUniforms.uBioVeinParams) {
    perfUniforms.uBioVeinParams.value.set(
      geneticController.veinIntensity01,
      geneticController.veinColor.r,
      geneticController.veinColor.g,
      geneticController.veinColor.b,
    );
  }
  fluidSystem.rebuildMeshLUT(torsoGeo, skeleton);
  // Body ports (T-2519): openings + canals welded into torso_skin, solved per frame.
  portSystem = createTorsoPortSystem({
    regions: surfaceRegions,
    geometry: torsoGeo,
    hipsBoneIndex: Math.max(0, bones.indexOf(bonesByName.hips!)),
    thighs: {
      left: bones.indexOf(bonesByName.lThigh!),
      right: bones.indexOf(bonesByName.rThigh!),
      springSide(index) {
        const parent = softSlots[index - bones.length]?.parent;
        if (!parent) return undefined;
        return parent === bonesByName.lThigh ? 0 : parent === bonesByName.rThigh ? 1 : undefined;
      },
    },
    tessellation: { rings: initialDetail.canalRings, radial: initialDetail.canalRadial },
    allowAdult: allowAdultContent,
    cavityUniforms: {
      uCavityLight: perfUniforms.uCavityLight!,
      uCavityAperture: perfUniforms.uCavityAperture!,
    },
    plugTarget: { parent: root, skeleton },
  });
  // Refresh outline mask AFTER portSystem writes portDepth & vertex ranges on each rebuild.
  const offPortOutlineMask = surfaceRegions.onRebuild(updateTorsoOutlineMask);
  // Ordinary body shape every character needs: the gluteal cleft opens with hip flexion and abduction.
  // Regions by id, for port tension (T-2520): which skin a stretched rim pulls taut, and its folds to flatten.
  const regionsById = new Map<string, { spec: Rig3DSurfaceRegionSpec; handle: Rig3DSurfaceRegionHandle }>();
  const regionHeights = new Map<string, Float32Array>();
  const trackRegion = (spec: Rig3DSurfaceRegionSpec, handle: Rig3DSurfaceRegionHandle) => {
    regionsById.set(spec.id, { spec, handle });
    const dispose = handle.dispose;
    return {
      ...handle,
      frame: handle.frame,
      regionVerts: () => handle.regionVerts(),
      regionLocal: () => handle.regionLocal(),
      dispose: () => {
        if (regionsById.get(spec.id)?.handle === handle) regionsById.delete(spec.id);
        dispose();
      },
    } satisfies Rig3DSurfaceRegionHandle;
  };
  const cleftSpec = glutealCleftRegionSpec({ gluteFullness01, scaleXZ: ev.scaleXZ ?? 1 });
  trackRegion(cleftSpec, surfaceRegions.register(cleftSpec));
  // Natural midline navel dimple when anterior abdominal skin is exposed (skipped when covered by clothing).
  if (pal.dressState !== 'clothed') {
    const torsoPosAttr = torsoGeo.getAttribute('position') as THREE.BufferAttribute;
    const torsoNrmAttr = torsoGeo.getAttribute('normal') as THREE.BufferAttribute;
    const targetNavelY = hipBase.y + 0.068 * ev.scaleY;
    let bestNavelIdx = -1;
    let bestScore = Infinity;
    for (let i = 0; i < torsoPosAttr.count; i++) {
      const vx = torsoPosAttr.getX(i);
      if (Math.abs(vx) > 0.018) continue;
      const vy = torsoPosAttr.getY(i);
      const dy = Math.abs(vy - targetNavelY);
      if (dy > 0.025) continue;
      const nz = torsoNrmAttr.getZ(i);
      if (nz < 0.65) continue;
      const score = dy * 2.2 + Math.abs(vx) * 1.4 - torsoPosAttr.getZ(i) * 0.25;
      if (score < bestScore) {
        bestScore = score;
        bestNavelIdx = i;
      }
    }
    if (bestNavelIdx >= 0) {
      const navelAnchor = new THREE.Vector3(0, torsoPosAttr.getY(bestNavelIdx), torsoPosAttr.getZ(bestNavelIdx));
      const navelNormal = new THREE.Vector3(0, torsoNrmAttr.getY(bestNavelIdx), torsoNrmAttr.getZ(bestNavelIdx)).normalize();
      const navelShadeHex = `#${new THREE.Color(ramps.skin.shadowCore).lerp(new THREE.Color('#3a1917'), 0.55).getHexString()}`;
      const navelSpec = navelRegionSpec({
        anchor: navelAnchor,
        normal: navelNormal,
        shadeHex: navelShadeHex,
        scaleXZ: ev.scaleXZ ?? 1,
        scaleY: ev.scaleY ?? 1,
      });
      trackRegion(navelSpec, surfaceRegions.register(navelSpec));
    }
  }
  for (const region of legBendRegions(pal, restWorldPositions, ev.scaleXZ, ev.scaleY, bpArr)) {
    trackRegion(region, surfaceRegions.register(region));
  }
  // Planned with the attachments' regions after they mount (one re-plan per build, T-2554); anything that reads the
  // region before then plans it on demand.
  let poseSignals: Rig3DPoseSignals = { ...REST_POSE_SIGNALS };
  const registerSurfaceRegion = (spec: Rig3DSurfaceRegionSpec): Rig3DSurfaceRegionHandle | null => {
    if (!surfaceRegions || !spec?.id) return null;
    if (spec.adultOnly && !allowAdultContent) return null;
    try {
      return trackRegion(spec, surfaceRegions.register(spec));
    } catch {
      return null;
    }
  };

  // Soft tissue (T-2520): spring bones painted into the torso and every garment, GPU-skinned.
  const isMinor = actorAge < 18;
  softTissue = createSoftTissueSystem({
    bonesByName,
    skeleton,
    slots: softSlots,
    allowAdult: allowAdultContent,
    detail: initialDetail,
    root,
  });
  softTissue.addPaintTarget(torsoGeo);
  for (const g of garmentGeometries) {
    if (g === trunkPanel?.geometry && panelPaint) {
      // The fitted strip follows the original hip skin samples.
      const { ring } = trunkPanel;
      const sample = panelPaint;
      const point = new THREE.Vector3();
      softTissue.addPaintTarget(g, (i, x, y, z) => (i < ring.length ? sample(ring[i]!, x, y, z) : point.set(x, y, z)));
    } else softTissue.addPaintTarget(g, fittedPaintPoint(g, ev.bodyPos, !!path && armPanels.some((panel) => panel.geometry === g)));
  }
  // Skin-welded appendages (T-2525): share the torso's material, texture, weights and outline.
  // While attachments mount, appendage binds wait for the single torso rebuild after the last mount (T-2554): a bind
  // reads the refined region, and reading it mid-mount rebuilt the whole torso once per registration.
  let attachmentsMounting = false;
  // Appendages an attachment registers in its frame update bind after that frame's one flush (T-2554).
  let attachmentsUpdating = false;
  skinAppendages = createSkinAppendageSystem({
    torsoMesh,
    skeleton,
    bonesByName,
    parent: torsoMesh.parent ?? root,
    skinMaterial: skinMat,
    mucosaMaterial: externalMucosaMat,
    staticPositions: () => torsoStaticPos,
    staticNormals: () => torsoStaticNrm,
    basePositions: () => torsoBasePos,
    regionVerts: (id) => regionsById.get(id)?.handle.regionVerts() ?? null,
    softTissue,
    // Appendage outlines read the per-vertex aOutlineMask (thin where they lie on the skin).
    attachOutline: (name, geo) => attachSkinnedOutline(name, geo, true, outlineWeight >= 0.7 || inkFull),
    allowAdult: allowAdultContent,
    deferBind: () => attachmentsMounting || attachmentsUpdating,
  });
  // Appendages spend from the whole-body triangle budget first, and adaptive regions stay dense at their roots.
  surfaceRegions.addTriangleReserve(() => skinAppendages?.cost().triangles ?? 0);
  surfaceRegions.addRefineHint(() => skinAppendages?.refineHints() ?? []);
  const styleInfo = rigStyleInfo(profile);
  // Rest skin sites for the core presets, sampled from the torso like the anatomical anchors.
  const skinSites = new Map<string, { point: THREE.Vector3; normal: THREE.Vector3 }>();
  {
    const P = torsoGeo.getAttribute('position').array as Float32Array;
    const Nrm = torsoGeo.getAttribute('normal').array as Float32Array;
    const pick = (score: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => number) => {
      let best = -1;
      let bs = Infinity;
      for (let i = 0; i < P.length / 3; i++) {
        const sc = score(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!, Nrm[i * 3]!, Nrm[i * 3 + 1]!, Nrm[i * 3 + 2]!);
        if (sc < bs) {
          bs = sc;
          best = i;
        }
      }
      return best < 0 || !Number.isFinite(bs)
        ? null
        : {
            point: new THREE.Vector3(P[best * 3]!, P[best * 3 + 1]!, P[best * 3 + 2]!),
            normal: new THREE.Vector3(Nrm[best * 3]!, Nrm[best * 3 + 1]!, Nrm[best * 3 + 2]!).normalize(),
          };
    };
    for (const [side, ti] of [
      ['L', 13],
      ['R', 16],
    ] as const) {
      const T = restWorldPositions[ti]!;
      const sgn = Math.sign(T.x) || (side === 'L' ? 1 : -1);
      const glute = pick((x, y, z, nx, _ny, nz) =>
        Math.abs(x - T.x * 0.85) < 0.045 && y > T.y - 0.11 && y < T.y + 0.05 && z < 0 && nz < -0.3 && nx * sgn > -0.4 ? z : Infinity,
      );
      if (glute) skinSites.set(`glute${side}`, glute);
      const target = T.y - 0.18;
      const thigh = pick((x, y, _z, nx) =>
        x * sgn > 0.008 && Math.abs(y - target) < 0.05 && nx * sgn < -0.35 ? Math.abs(x) + Math.abs(y - target) * 0.5 : Infinity,
      );
      if (thigh) skinSites.set(`innerThigh${side}`, thigh);
    }
    const belly = pick((x, y, z, _nx, _ny, nz) => (Math.abs(x) < 0.02 && y > hipBase.y - 0.03 && y < hipBase.y + 0.08 && nz > 0.5 ? -z : Infinity));
    if (belly) skinSites.set('belly', belly);
    skinSites.set('chestL', { point: anatomicalAnchors.chestL.clone(), normal: anatomicalAnchors.chestNormalL.clone() });
    skinSites.set('chestR', { point: anatomicalAnchors.chestR.clone(), normal: anatomicalAnchors.chestNormalR.clone() });
    for (const name of ['pelvisAnterior', 'pelvisInferior', 'pelvisPosterior', 'perinealBridge'] as const) {
      const f = surfaceAnchorFrames[name];
      skinSites.set(name, { point: f.origin.clone(), normal: f.normal.clone().normalize() });
    }
    skinSites.set('sternum', { point: anatomicalAnchors.sternum.clone(), normal: new THREE.Vector3(0, 0, 1) });
  }
  {
    // Chest mass follows chest size (the same breast morph the body uses). Characters under 18 get the flat-chest
    // mass and lighter glutes: Base keeps their secondary motion minimal.
    const breastMorph = builtWeights[CHEST_SIZE_MORPH] ?? 0;
    const presets = coreSoftBodyPresets({
      chestL: skinSites.get('chestL'),
      chestR: skinSites.get('chestR'),
      gluteL: skinSites.get('gluteL'),
      gluteR: skinSites.get('gluteR'),
      belly: skinSites.get('belly'),
      innerThighL: skinSites.get('innerThighL'),
      innerThighR: skinSites.get('innerThighR'),
      chestSize01: isMinor || pal.chestStyle === 'bound' ? 0 : clamp((breastMorph + 0.15) / 1.3, 0, 1),
      bodyFat01: clamp(((pal.bodyFatPct ?? 24) - 8) / 40, 0, 1),
      gluteFullness01,
      scale: ev.scaleXZ ?? 1,
    });
    const st = softTissue;
    st.batch(() => {
      for (const spec of presets) {
        if (isMinor && spec.region === 'glutes') spec.massKg *= 0.35;
        st.register(spec);
      }
    });
  }
  const ownedSoftBodies = new Set<Rig3DSoftBodyHandle>();
  const registerSoftBody = (spec: Rig3DSoftBodySpec): Rig3DSoftBodyHandle | null => {
    if (!softTissue || !spec?.id) return null;
    if (spec.adultOnly && !allowAdultContent) return null;
    try {
      const h = softTissue.register(spec);
      if (h) ownedSoftBodies.add(h);
      return h;
    } catch {
      return null;
    }
  };

  // Skin contacts (T-2520): press/grab/pinch/pull fields and port rim tension on torso_skin.
  const restrictedForMinor = (point: THREE.Vector3): boolean => {
    if (!isMinor) return false;
    for (const [name, r] of [
      ['chestL', 0.09],
      ['chestR', 0.09],
      ['gluteL', 0.1],
      ['gluteR', 0.1],
      ['innerThighL', 0.09],
      ['innerThighR', 0.09],
      ['pelvisAnterior', 0.1],
      ['pelvisInferior', 0.1],
      ['pelvisPosterior', 0.1],
      ['perinealBridge', 0.1],
    ] as const) {
      const site = skinSites.get(name);
      if (site && site.point.distanceTo(point) < r * (ev.scaleXZ ?? 1)) return true;
    }
    return false;
  };
  const coreSearchBones = [0, 1, 2, 3, 5, 6, 9, 10, 13, 14, 16, 17].filter((i) => i < bones.length);
  const tensionPorts = (): SkinTensionPort[] => {
    const out: SkinTensionPort[] = [];
    for (const h of portSystem?.list() ?? []) {
      if (h.status !== 'ready') continue;
      const range = h.vertexRange();
      const rim = h.getRings()[0];
      if (!range.count || !rim) continue;
      const sock = h.socketLocal();
      const N = sock.axis.clone().normalize();
      const V = sock.up.clone().addScaledVector(N, -sock.up.dot(N)).normalize();
      const U = new THREE.Vector3().crossVectors(V, N).normalize();
      const reg = regionsById.get(h.spec.regionId);
      let heights = regionHeights.get(h.spec.regionId);
      const verts = reg?.handle.regionVerts() ?? new Uint32Array(0);
      if (reg?.spec.height && !heights) {
        const local = reg.handle.regionLocal();
        heights = new Float32Array(verts.length);
        for (let k = 0; k < verts.length; k++) {
          let hv = 0;
          try {
            hv = reg.spec.height(local[k * 4]!, local[k * 4 + 1]!, REST_POSE_SIGNALS) * rimFade(local[k * 4 + 3]!);
          } catch {
            hv = 0;
          }
          heights[k] = Number.isFinite(hv) ? clamp(hv, -40, 40) : 0;
        }
        regionHeights.set(h.spec.regionId, heights);
      }
      const metrics = h.getMetrics();
      out.push({
        id: h.id,
        origin: sock.position,
        U,
        V,
        N,
        range,
        rim: { radius: rim.radius, rest: rim.rest, base: rim.base, stretch: rim.stretch },
        recoverySec: h.spec.tissue?.recoverySec ?? 1,
        balanceBoundaryNormals: !!h.spec.projectedClearanceMm,
        projectedClearanceMm: h.spec.projectedClearanceMm,
        regionVerts: verts,
        regionHeightMm: heights,
        atRest: h.getContacts().length === 0 && metrics.stretch01 < 0.01 && metrics.contacts.length === 0,
      });
    }
    return out;
  };
  skinContacts = createSkinContactSystem({
    coveredTriangles: coveredSkinFaces(torsoGeo),
    rigidDiscs: () => skinAppendages?.rootDiscs() ?? [],
    geometry: torsoGeo,
    staticPositions: () => torsoStaticPos,
    staticNormals: () => torsoStaticNrm,
    weldIds: () => surfaceRegions?.weldIds() ?? new Uint32Array(0),
    skinning: { mesh: torsoMesh, bones: () => skeleton.bones, boneInverses: () => skeleton.boneInverses, searchBones: coreSearchBones },
    ports: tensionPorts,
    softWeightAt: (point) => {
      let w = 0;
      for (const b of softTissue?.list() ?? []) w = Math.max(w, softTissue?.weightAt(b.id, point) ?? 0);
      return w;
    },
    pushSoftBodies: (pushes) => softTissue?.setContactPushes(pushes),
    refuse: (_c, point) => (restrictedForMinor(point) ? 'restricted area' : null),
    allowAdult: allowAdultContent,
    maxContacts: initialDetail.maxSkinContacts,
  });
  // Scene colliders (T-2548): solids the scene places in the world (props, furniture, another body's limb). They push
  // the soft-tissue springs, and where they meet the skin they shape it ('shape' skin contacts); two soft bodies that
  // press on each other flatten against the plane between them.
  // Attachments may query colliders during their initial mount.
  const sceneObjects = createSceneObjectRenderer(root);
  const sceneColliders = new Map<string, Rig3DSceneCollider[]>();
  const _cm = new THREE.Matrix4();
  const _cp = new THREE.Vector3();
  const _cq = new THREE.Quaternion();
  const _cs = new THREE.Vector3();
  const _propScale = new THREE.Vector3();
  /** The held prop (the Lab's cylinder / oval / food) is a capsule collider while it shows. */
  const heldPropColliders = (): Rig3DSceneCollider[] => {
    if (!parametricProp.visible || !paramBodyMesh.visible) return [];
    paramBodyMesh.updateWorldMatrix(true, false);
    // The body mesh is a unit cylinder scaled to the prop (0.01 m → scale·10 mm), its axis along local +Y.
    const radiusMm = Math.max(paramBodyMesh.scale.x, paramBodyMesh.scale.z) * 10;
    const halfLengthMm = paramBodyMesh.scale.y * 5;
    const m = new THREE.Matrix4();
    paramBodyMesh.matrixWorld.decompose(_cp, _cq, _propScale);
    m.compose(_cp, _cq, new THREE.Vector3(1, 1, 1));
    return [{ id: 'held-prop', shape: { kind: 'capsule', radiusMm, halfLengthMm }, matrixWorld: m }];
  };
  const exportedColliderProviders = new Map<string, () => Rig3DSceneCollider | Rig3DSceneCollider[] | null>();
  const normalizeProviderCollider = (raw: unknown): Rig3DSceneCollider | null => {
    if (!raw || typeof raw !== 'object') return null;
    const c = raw as Partial<Rig3DSceneCollider> & { center?: THREE.Vector3; radius?: number };
    if (c.adultOnly && !allowAdultContent) return null;
    if (c.matrixWorld && c.shape && c.id) return c as Rig3DSceneCollider;
    if (c.center && Number.isFinite(c.radius) && c.id) {
      return {
        id: c.id,
        shape: { kind: 'sphere', radiusMm: Math.max(2, c.radius! * 1000) },
        matrixWorld: new THREE.Matrix4().makeTranslation(c.center.x, c.center.y, c.center.z),
        ...(c.adultOnly ? { adultOnly: true } : {}),
      };
    }
    return null;
  };
  const getExportedColliders = (): Rig3DSceneCollider[] => {
    const out: Rig3DSceneCollider[] = softTissue ? softTissue.exportColliders() : [];
    for (const provider of exportedColliderProviders.values()) {
      try {
        const res = provider();
        if (!res) continue;
        if (Array.isArray(res)) {
          for (const item of res) {
            const norm = normalizeProviderCollider(item);
            if (norm) out.push(norm);
          }
        } else {
          const norm = normalizeProviderCollider(res);
          if (norm) out.push(norm);
        }
      } catch {
        // Isolate attachment collider errors
      }
    }
    return out;
  };
  const activeSceneColliders = (): Rig3DSceneCollider[] =>
    [...sceneColliders.values()].flat().concat(heldPropColliders(), orificeRegistry.getPropColliders(), sceneObjects.colliders);
  const skinningMatrix = (bi: number, out: THREE.Matrix4) =>
    out.multiplyMatrices(skeleton.bones[bi]!.matrixWorld, skeleton.boneInverses[bi]!).multiply(torsoMesh.bindMatrix);
  /** A world matrix into torso bind space through one bone's skinning, kept rigid. */
  const toBindSpace = (bi: number, world: THREE.Matrix4) => {
    const m = skinningMatrix(bi, _cm).invert().multiply(world);
    m.decompose(_cp, _cq, _cs);
    return { position: _cp.clone(), rotation: _cq.clone() };
  };
  /** Core skeleton bones by distance from a world point. */
  const coreBonesByDistance = (p: THREE.Vector3) =>
    coreSearchBones
      .filter((bi) => skeleton.bones[bi])
      .map((bi) => ({ bi, d: p.distanceTo(skeleton.bones[bi]!.getWorldPosition(_cs)) }))
      .sort((a, b) => a.d - b.d)
      .map((e) => e.bi);
  /** The skeleton bone (not a soft-tissue spring) that carries most of a torso vertex. */
  const dominantCoreBone = (vertex: number, fallback: number) => {
    const si = torsoGeo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sw = torsoGeo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!si || !sw || vertex < 0 || vertex >= si.count) return fallback;
    let best = fallback;
    let bestW = 0;
    for (let k = 0; k < 4; k++) {
      const bi = si.getComponent(vertex, k);
      const w = sw.getComponent(vertex, k);
      if (bi < bones.length && w > bestW) ((bestW = w), (best = bi));
    }
    return best;
  };
  const updateColliderSkinContacts = () => {
    if (!skinContacts) return;
    const list: Rig3DSkinContact[] = [];
    for (const c of activeSceneColliders()) {
      if (c.skin === false || c.shape.kind === 'plane') continue;
      const center = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld);
      const bound = colliderBoundingRadiusMm(c.shape);
      // Into bind space through the skeleton bone that carries the skin under the solid (not a soft-tissue spring, so
      // the press is measured against the skin at rest and the spring's share moves the tissue without feedback). A
      // nearby limb posed far from its bind pose maps the solid nowhere useful, so a few near bones are tried.
      const allowMultiBone = c.id.startsWith('orifice:');
      const pushedBones = new Set<number>();
      for (const cand of coreBonesByDistance(center).slice(0, 4)) {
        let bi = cand;
        let mapped: {
          position: THREE.Vector3;
          rotation: THREE.Quaternion;
          snap: { point: THREE.Vector3; normal: THREE.Vector3; index: number };
        } | null = null;
        for (let pass = 0; pass < 3; pass++) {
          const m = toBindSpace(bi, c.matrixWorld);
          const placedHere = placeCollider(c.shape, new THREE.Matrix4().compose(m.position, m.rotation, new THREE.Vector3(1, 1, 1)));
          // Nearest skin to the solid's core, refined once from the first skin point found.
          let snap = skinContacts.snapToSkin(m.position, (bound + 30) / 1000);
          if (snap) snap = skinContacts.snapToSkin(placedCorePoint(placedHere, snap.point), (bound + 30) / 1000) ?? snap;
          if (!snap) break;
          const dom = dominantCoreBone(snap.index, bi);
          if (dom === bi) {
            mapped = { ...m, snap };
            break;
          }
          bi = dom;
        }
        if (!mapped || pushedBones.has(bi)) continue;
        pushedBones.add(bi);
        const { position, rotation, snap } = mapped;
        const placed = placeCollider(c.shape, new THREE.Matrix4().compose(position, rotation, new THREE.Vector3(1, 1, 1)));
        // Not touching yet: the solid is farther from the nearest skin than its bulge ring reaches.
        if (placedSignedDistanceMm(placed, snap.point) > 3 * shapeBulgeWidthMm(c.shape)) continue;
        list.push({
          id: allowMultiBone ? `${c.id}:${bi}` : c.id,
          mode: 'shape',
          worldPoint: snap.point,
          normal: snap.normal,
          space: 'model',
          radiusMm: Math.min(150, bound + 4 * shapeBulgeWidthMm(c.shape)),
          shape: c.shape,
          shapeCenter: position,
          shapeRotation: rotation,
          springShare: SHAPE_CONTACT_SPRING_SHARE,
          recoverySec: 0.2,
          adultOnly: c.adultOnly,
        });
        if (!allowMultiBone) break;
      }
    }
    // Soft bodies pressing on each other: each one's skin flattens against the plane between them.
    for (const p of softTissue?.pairContacts() ?? []) {
      for (const [id, dir] of [
        [p.a, -1],
        [p.b, 1],
      ] as const) {
        const body = softTissue?.list().find((b) => b.id === id);
        if (!body) continue;
        // Plane through the meeting point facing this body (its local +Y towards the body).
        const n = p.normal.clone().multiplyScalar(-dir);
        const rot = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
        const world = new THREE.Matrix4().compose(p.point, rot, new THREE.Vector3(1, 1, 1));
        const { position, rotation } = toBindSpace(body.boneIndex, world);
        const snap = skinContacts.snapToSkin(position, 0.06);
        if (!snap) continue;
        list.push({
          id: `pair:${p.a}:${p.b}:${id}`,
          mode: 'shape',
          worldPoint: snap.point,
          normal: snap.normal,
          space: 'model',
          radiusMm: Math.min(150, body.tissueRadiusMm * 1.6),
          shape: { kind: 'plane', radiusMm: 1 },
          shapeCenter: position,
          shapeRotation: rotation,
          // The springs were already pushed apart; the skin flattens on what is left.
          springShare: 0,
          recoverySec: 0.2,
        });
      }
    }
    skinContacts.setSourceContacts('scene-colliders', list);
  };

  // Detail sizing for attachments (T-2531): one live object shared through ctx.style.detail, updated in place when the
  // preset or the distance LOD changes, so an add-on re-sizes its parts on its next update.
  let detailPreset: AnatomyDetailPreset = initialDetail;
  const detailSizing = detailSizingOf(initialDetail, detailOverride);
  const reliefUniforms = skinMat.userData.perfusionUniforms as Partial<SurfaceChannelUniforms> | undefined;
  /** Distance LOD with hysteresis: far beyond LOD_FAR_ENTER_M, near again under LOD_FAR_LEAVE_M. */
  let lodFar = buildOptions.distanceLod?.far === true;
  let lodSwitchedAt = -Infinity;
  let viewDistanceM = Math.max(0, buildOptions.distanceLod?.viewDistanceM ?? 0) || 0;
  const applyDetailSizing = () => {
    const idx = ANATOMY_DETAIL_LEVELS.indexOf(detailPreset.level);
    const lower = ANATOMY_DETAIL_PRESETS[ANATOMY_DETAIL_LEVELS[Math.max(0, idx - 1)]!].appendageSegments;
    const own = detailPreset.appendageSegments;
    detailSizing.appendageSegments.rings = lodFar ? Math.min(own.rings, lower.rings) : own.rings;
    detailSizing.appendageSegments.radial = lodFar ? Math.min(own.radial, lower.radial) : own.radial;
    detailSizing.reliefSlots = detailPreset.reliefSlots;
    detailSizing.level = detailPreset.level;
    detailSizing.bodyHairTier = detailPreset.bodyHairTier;
    if (reliefUniforms?.uReliefSlots) reliefUniforms.uReliefSlots.value = detailPreset.reliefSlots;
    if (reliefUniforms?.uReliefAA) reliefUniforms.uReliefAA.value = detailPreset.reliefAA ? 1 : 0;
    surfaceRegions?.setLodBias(lodFar ? -1 : 0);
    bodyHairController?.update({
      bodyHair: pal.bodyHair,
      hairHex: ramps.hair.deepShade,
      dressState,
      topStyle: pal.topStyle,
      bottomStyle: pal.bottomStyle,
      tier: detailPreset.bodyHairTier,
    });
  };
  let bodyHairController: ReturnType<typeof createBaseBodyHairController> | null = null;
  applyDetailSizing();
  let warnedAppendageBudget = false;
  const syncAppendageCosts = (immediate = false) => {
    if (!surfaceRegions || !skinAppendages) return;
    const cost = skinAppendages.cost();
    if (!warnedAppendageBudget && cost.triangles > detailPreset.anatomyTriangleBudget) {
      warnedAppendageBudget = true;
      console.warn(
        `Anatomy Detail: skin appendages alone exceed the whole-body triangle budget (${cost.triangles} > ${detailPreset.anatomyTriangleBudget}).`,
      );
    }
    const stats = surfaceRegions.stats();
    if (cost.triangles === stats.reservedTriangles && cost.vertices === stats.reservedMorphVertices) return;
    // A lazy appendage bind may have rebuilt the torso before later appendages existed. Mount reconciliation is hard;
    // visibility or readiness changes at runtime are soft so they share the 400 ms rebuild throttle.
    surfaceRegions.invalidate(!immediate);
    if (immediate) surfaceRegions.flush();
  };
  const updateDistanceLod = () => {
    const far = lodFar ? viewDistanceM > LOD_FAR_LEAVE_M : viewDistanceM > LOD_FAR_ENTER_M;
    if (far === lodFar || nowMs() - lodSwitchedAt < MIN_DETAIL_REBUILD_MS) return;
    lodFar = far;
    lodSwitchedAt = nowMs();
    applyDetailSizing();
  };
  const applyDetailPreset = (preset: AnatomyDetailPreset) => {
    detailPreset = preset;
    applyDetailSizing();
    surfaceRegions?.setMaxSubdivision(preset.regionSubdivision);
    surfaceRegions?.setTriangleBudget(preset.regionTriangleBudget);
    surfaceRegions?.setTotalTriangleBudget(preset.anatomyTriangleBudget);
    surfaceRegions?.setMorphBudget({ maxTargets: preset.maxMorphCorrectives, maxBytes: preset.morphMemoryBytes });
    portSystem?.setTessellation(preset.canalRings, preset.canalRadial);
    softTissue?.setDetail(preset);
    skinContacts?.setMaxContacts(preset.maxSkinContacts);
  };
  const offAnatomyDetail = subscribeAnatomyDetail((preset) => {
    if (!detailOverride) applyDetailPreset(preset);
  });
  const registerPort = (spec: Rig3DPortSpec): Rig3DPortHandle | null => {
    if (!portSystem || !spec?.id || !spec.regionId) return null;
    if (spec.adultOnly && !allowAdultContent) return null;
    try {
      return portSystem.register(spec);
    } catch {
      return null;
    }
  };
  const ownedObjectProfiles = new Set<string>();
  const registerObjectProfile = (profile: Parameters<typeof registerRig3DObjectProfile>[0]): (() => void) | null => {
    if (!profile || (profile.adultOnly && !allowAdultContent)) return null;
    if (!registerRig3DObjectProfile(profile)) return null;
    ownedObjectProfiles.add(profile.id);
    return () => {
      if (ownedObjectProfiles.delete(profile.id)) unregisterRig3DObjectProfile(profile.id);
    };
  };

  let lastAbdomenSig = '';
  const setAbdomenDistension = (spec: { active: boolean; depthMm: number; radiusMm: number; lateralMm?: number; elevationMm?: number }) => {
    if (disposed) return;
    if (!spec?.active || !(spec.depthMm > 0) || !(spec.radiusMm > 0)) {
      if (lastAbdomenSig) {
        lastAbdomenSig = '';
        removeTorsoDeformation('abdomen-distension');
      }
      return;
    }
    const dMm = clamp(spec.depthMm, 0, 260);
    const rMm = clamp(spec.radiusMm, 12, 160);
    const latMm = clamp(spec.lateralMm ?? 0, -90, 90);
    const elevMm = clamp(spec.elevationMm ?? 0, -60, 120);
    const sig = `${Math.round(dMm * 2)}:${Math.round(rMm * 2)}:${Math.round(latMm * 2)}:${Math.round(elevMm * 2)}`;
    if (sig === lastAbdomenSig) return;
    lastAbdomenSig = sig;
    const pelvisAnchor = anatomicalAnchors.pelvisAnterior.clone();
    const bellyAnchor = pelvisAnchor.clone().lerp(anatomicalAnchors.sternum, 0.36);
    const center = pelvisAnchor.lerp(bellyAnchor, clamp(0.32 + (dMm / 180) * 0.45 + elevMm * 0.004, 0.15, 0.92));
    center.x += latMm * 0.001;
    const sigmaX = Math.max(0.032, rMm * 0.0015);
    const sigmaY = Math.max(0.035, rMm * 0.0018);
    const sigmaZ = Math.max(0.04, rMm * 0.0022);
    const pushM = Math.min(0.036, Math.max(0, (rMm - 14) * 0.00055) + Math.max(0, dMm - 80) * 0.00014);
    deformTorsoVertices('abdomen-distension', (positions, basePos, count) => {
      if (pushM <= 0.0002) return;
      for (let i = 0; i < count; i++) {
        const idx = i * 3;
        const bx = basePos[idx]!;
        const by = basePos[idx + 1]!;
        const bz = basePos[idx + 2]!;
        if (bz < center.z - sigmaZ * 0.4) continue;
        const dx = (bx - center.x) / sigmaX;
        const dy = (by - center.y) / sigmaY;
        const dz = (bz - center.z) / sigmaZ;
        const r2 = dx * dx + dy * dy + dz * dz * 0.45;
        if (r2 > 5.5) continue;
        const w = Math.exp(-r2);
        positions[idx + 2] = bz + pushM * w;
        positions[idx + 1] = by + pushM * 0.14 * w;
      }
    });
  };
  let manualNeckBulge: { active: boolean; depthMm: number; radiusMm: number; lateralMm?: number } | null = null;
  let lastNeckSig = '';
  const evalNeckThroatBulge = (positions: Float32Array, count: number, depthMm: number, radiusMm: number, lateralMm: number) => {
    const sy = ev.scaleY ?? 1;
    const xz = ev.scaleXZ ?? 1;
    const dMm = clamp(depthMm, 0, 260);
    const rMm = clamp(radiusMm, 6, 48);
    const pushM = Math.min(0.016, Math.max(0, (rMm - 8) * 0.00055) * clamp((dMm - 32) / 90, 0.15, 1.35));
    if (pushM <= 0.0001) return;
    const nl = ev.oralLandmarks.neckLumen;
    // Continuous bind-space center spanning neck seam (y ~ 1.3701 * sy) across both head_skin & torso_skin
    const progress = clamp((dMm - 40) / 170, 0, 1);
    const centerY = THREE.MathUtils.lerp(Math.max(nl.yTop - 0.02, 1.385 * sy), 1.31 * sy, progress);
    const centerZ = nl.zCenter + 0.026 * xz;
    const latM = clamp(lateralMm, -25, 25) * 0.001;
    const sigX = Math.max(0.022, rMm * 0.0012);
    const sigY = Math.max(0.048, 0.062 * sy);
    const sigZ = 0.032 * xz;
    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      const bx = positions[idx]!;
      const by = positions[idx + 1]!;
      const bz = positions[idx + 2]!;
      if (by < centerY - sigY * 2.2 || by > centerY + sigY * 2.2 || bz < centerZ - 0.025 * xz) continue;
      const dx = (bx - latM) / sigX;
      const dy = (by - centerY) / sigY;
      const dz = Math.max(0, centerZ - bz) / sigZ;
      const r2 = dx * dx + dy * dy + dz * dz;
      if (r2 > 5.0) continue;
      const w = Math.exp(-r2);
      positions[idx + 2] = bz + pushM * w;
      positions[idx] = bx + clamp(bx - latM, -0.02, 0.02) * 0.14 * w;
    }
  };
  const applySynchronizedNeckBulge = (depthMm: number, radiusMm: number, lateralMm: number, active: boolean) => {
    if (disposed) return;
    const sig = active && depthMm > 35 && radiusMm > 6 ? `${Math.round(depthMm)}:${Math.round(radiusMm)}:${Math.round(lateralMm)}` : '';
    if (sig !== lastNeckSig) {
      lastNeckSig = sig;
      if (!sig) {
        removeTorsoDeformation('neck-throat-bulge');
      } else {
        deformTorsoVertices('neck-throat-bulge', (pos, basePos, count) => {
          evalNeckThroatBulge(pos, count, depthMm, radiusMm, lateralMm);
        });
      }
    }
    if (sig) {
      const hPosAttr = headGeo.getAttribute('position') as THREE.BufferAttribute;
      evalNeckThroatBulge(hPosAttr.array as Float32Array, hPosAttr.count, depthMm, radiusMm, lateralMm);
      refreshHeadNormals(ev, headGeo);
      hPosAttr.needsUpdate = true;
    }
  };
  const setNeckThroatDistension = (spec: { active: boolean; depthMm: number; radiusMm: number; lateralMm?: number }) => {
    manualNeckBulge = spec?.active ? { ...spec } : null;
    lastStateSig = '';
    if (!spec?.active) applySynchronizedNeckBulge(0, 0, 0, false);
    else applySynchronizedNeckBulge(spec.depthMm, spec.radiusMm, spec.lateralMm ?? 0, true);
  };
  let elasticStretchMode: 'realistic' | 'extended' = 'realistic';
  const setElasticStretchMode = (mode: 'realistic' | 'extended') => {
    elasticStretchMode = mode === 'extended' ? 'extended' : 'realistic';
    for (const def of orificeRegistry.getDefinitions()) {
      const binding = orificeRegistry.get(def.id)?.binding;
      binding?.setTone?.({ elasticStretchMode });
    }
    oralPort.setTone({ elasticStretchMode });
  };

  const orificeRegistry = createOrificeRegistry();
  let lastOrificeCoupling: Rig3DOrificeCouplingOutput = {};
  let mouthPropOverrideActive = false;
  let mouthControllerActive = false;
  // An aperture slider can take control without a prop. Remember the
  // independently authored oral pose while the controller drives the jaw.
  const oralPoseInput: Partial<OralAnimationInput> = {
    action: pal.oralState?.mode ?? (pal.speaking ? 'speaking' : 'auto'),
    actionSpeed: 1,
    actionIntensity: 0.85,
    jawOpen: -1,
    lipOpen: -1,
    lipPurse: 0,
    wetness: -1,
    prop: { kind: 'none' },
    ...pal.oralState,
  };
  const rememberOralPose = (next: Partial<OralAnimationInput>) => {
    const { prop, ...inputs } = next;
    if (prop) oralPoseInput.prop = { ...oralPoseInput.prop, ...prop };
    if (next.mode && !next.action) oralPoseInput.action = next.mode;
    Object.assign(oralPoseInput, inputs);
    // One-shot events belong to their authored frame.
    delete oralPoseInput.swallowTrigger;
    if (oralPoseInput.action === 'swallow') oralPoseInput.action = 'auto';
    if (oralPoseInput.mode === 'swallow') oralPoseInput.mode = 'auto';
  };
  const mouthActionMap: Record<string, OralAnimationInput['action']> = {
    rest: 'rest',
    breathe: 'auto',
    'dilate-hold': 'wide-open',
    'clench-pulse': 'kiss',
    'stroke-slow': 'insert-cylinder',
    'stroke-fast': 'insert-cylinder',
    'deep-insert': 'insert-cylinder',
    'wave-ripple': 'auto',
  };
  // Sample the same upper and lower center vertices used by createLipPose.
  // The head buffer is in model space, while the controller follows the head joint.
  const lipLoop = ev.asset.lipRings[0]!;
  const lipIndices = ev.asset.lipRings.map((loop) => loop.map((source) => ev.asset.headSrc.indexOf(source)));
  const sampleLipLoop = (ring: number, into: THREE.Vector3[]) => {
    const indices = lipIndices[ring];
    if (!indices || indices.some((index) => index < 0)) return false;
    into.length = indices.length;
    indices.forEach((index, i) => (into[i] ??= new THREE.Vector3()).fromBufferAttribute(headPosAttr, index).sub(headJoint));
    return true;
  };
  const topLipIndex = ev.asset.headSrc.indexOf(lipLoop[0]!);
  const bottomLipIndex = ev.asset.headSrc.indexOf(lipLoop[19]!);
  const mouthLocalPos = new THREE.Vector3();
  const lowerLipPoint = new THREE.Vector3();
  const sampleMouthCenter = () => {
    const center = anatomicalAnchors.mouthCenter;
    if (topLipIndex >= 0 && bottomLipIndex >= 0) {
      center.fromBufferAttribute(headPosAttr, topLipIndex);
      lowerLipPoint.fromBufferAttribute(headPosAttr, bottomLipIndex);
      const front = Math.max(center.z, lowerLipPoint.z);
      center.lerp(lowerLipPoint, 0.5);
      center.z = front;
    }
    return mouthLocalPos.copy(center).sub(headJoint);
  };
  sampleMouthCenter();
  const largeBubble = pal.bubbleGum === 'large' || pal.bubbleGum === 'large-return';
  let chewingSeconds = 0;
  const onlyChew = pal.bubbleGum === 'chew';
  const bubbleFilm =
    pal.bubbleGum && pal.bubbleGum !== 'off' && !onlyChew
      ? createBubbleFilm({
          root,
          head: headBone,
          face: headMesh,
          lip: sampleMouthCenter,
          chest: () => {
            const top = root.getObjectByName('torso_clothing') ?? root.getObjectByName('underwear_top');
            return top instanceof THREE.Mesh && top.visible ? top : torsoMesh;
          },
          radius: (largeBubble ? 0.082 : 0.055) * ev.headSize,
          drawBack: pal.bubbleGum === 'return' || pal.bubbleGum === 'large-return',
          large: largeBubble,
          style: pal.motionStyle,
          color: pal.gumColor ?? DEFAULT_GUM_COLOR,
          preparation: pal.gumChew && pal.gumChew !== 'off' ? biteSeconds(pal.gumChew) * 3 : 0,
        })
      : undefined;
  const exaggeratedSpit = pal.motionStyle === 'exaggerated';
  const saliva = createSaliva(abdominalType === 'none' ? 'none' : abdominalType === 'processor' ? 'synthetic' : 'saliva', exaggeratedSpit);
  const spitBusy = () => {
    if (!headMesh.visible) return 'Restore the head to use this action.';
    if (fluidSystem.getQualityMode() !== 'dynamic') return 'Select dynamic fluids to spit.';
    if (bubbleFilm || onlyChew) return 'Finish chewing or turn off bubble gum.';
    if (lastPropActive || oralPort.oralPose().engaged || mouthControllerActive) return 'Release the mouth controller or prop.';
    if ((oralPoseInput.jawOpen ?? -1) >= 0 || (oralPoseInput.lipOpen ?? -1) >= 0) return 'Release the manual lip and jaw controls.';
    return '';
  };
  const mouthLocalAxis = new THREE.Vector3(0, 0, 1);
  const mouthLocalUp = new THREE.Vector3(0, 1, 0);
  // The mouth joins the port API as an adapter over the continuous oral cavity: same contacts, no mesh rebuild.
  const oralPort = createOralPortAdapter({
    id: 'mouth',
    depthMm: 145,
    maxLengthMm: 260,
    rings: 12,
    socket: () => ({ position: anatomicalAnchors.mouthCenter.clone(), axis: mouthLocalAxis.clone(), up: mouthLocalUp.clone() }),
    allowAdult: allowAdultContent,
  });
  const mouthController = createStandardOrificeController(THREE, {
    definition: {
      id: 'mouth',
      label: 'Mouth',
      category: 'oral',
      defaultCameraPreset: 'mouth',
      defaultPoseId: 'idle',
      biomechanics: {
        restDiameterMm: 6,
        maxDiameterMm: 58,
        canalDepthMm: 145,
        elasticity: 0.82,
        restingTone: 0.2,
        rimDragFactor: 0.35,
      },
      couplingProfile: {
        jawPartScale: 0.2,
        flushScale: 0.08,
        breathExertionScale: 0.1,
      },
    },
    initialState: { openPct: 0, clenchPct: 0, wetness: 45, action: 'rest' },
    parentGroup: headBone,
    mountBone: headBone,
    getSocketLocal: () => ({ position: sampleMouthCenter(), axis: mouthLocalAxis, up: mouthLocalUp }),
    port: oralPort,
    allowAdult: allowAdultContent,
    onEvaluate: (evalState) => {
      const st = mouthController.getState();
      const prop = st.prop;
      const wasActive = mouthControllerActive;
      const oralPose = oralPort.oralPose();
      mouthPropOverrideActive = evalState.enabled && ((prop?.kind ?? 'none') !== 'none' || oralPose.engaged);
      const isControllerEngaged =
        evalState.enabled && ((st.openPct ?? 0) > 0 || (st.clenchPct ?? 0) > 0 || (st.action ?? 'rest') !== 'rest' || mouthPropOverrideActive);
      mouthControllerActive = isControllerEngaged;
      if (!isControllerEngaged) {
        if (wasActive) {
          oralRig.setOralState(oralPoseInput);
          lastStateSig = '';
        }
        return;
      }
      oralRig.setOralState({
        action: mouthActionMap[st.action ?? 'rest'] ?? 'auto',
        jawOpen: oralPose.engaged ? Math.max(evalState.stretch01, oralPose.jawOpen) : evalState.stretch01,
        ...(oralPose.engaged ? { lipOpen: oralPose.lipOpen } : {}),
        lipPurse: evalState.clench01,
        wetness: evalState.wetness01,
        actionSpeed: st.actionSpeed,
        actionIntensity: st.actionIntensity,
        prop: {
          kind: prop?.kind ?? 'none',
          diameterMm: prop?.diameterMm,
          aspectRatio: prop?.aspectRatio,
          lengthMm: prop?.lengthMm,
          insertionDepthMm: evalState.depthMm,
          pitchDeg: prop?.pitchDeg,
          yawDeg: prop?.yawDeg,
          animateMotion: false,
          handHeld: false,
        },
      });
      lastStateSig = '';
    },
  });
  if (!skeletal) orificeRegistry.register(mouthController);

  const mountedAttachments: Rig3DAttachmentInstance[] = [];
  // customAnatomy the attachments see each frame; keys they follow live change it without a rebuild (T-2554).
  let liveCustomAnatomy = pal.customAnatomy;
  const liveCustomKeys = new Set<string>();
  let supportsRefit = true;
  attachmentsMounting = true;
  const endMount = measure('attachment mount');
  const worn = wardrobeFor(anatomyExtensionsOf(), Object.keys(bonesByName)).resolve((id) =>
    id.startsWith('lifesim.look.') ? pal[id.slice(13) as keyof RigPalette] : pal.customAnatomy?.[id],
  );
  // Hooks can inspect skinStretch while mounting. Otherwise the initial
  // region flush will index the finished skin, so skip indexing it twice.
  if (!skeletal) {
    bodyHairController = createBaseBodyHairController({ bonesByName, registerSurfaceRegion });
    bodyHairController.update({
      bodyHair: pal.bodyHair,
      hairHex: ramps.hair.deepShade,
      dressState,
      topStyle: pal.topStyle,
      bottomStyle: pal.bottomStyle,
      tier: detailPreset.bodyHairTier,
    });
  }
  const skeletalOverride = Object.entries(pal.customAnatomy ?? {}).some(
    ([k, v]) => (k === 'allowSkeletalAnatomyOverride' || k.endsWith(':allowSkeletalAnatomyOverride')) && v === true,
  );
  const mountHooks = rig3DAttachmentHooksOf({ actorAge });
  if (mountHooks.length) skinContacts.rebuild();
  for (const hook of mountHooks) {
    if (skeletal && hook.adultOnly && !skeletalOverride) continue;
    const garmentMount = (id: string) => {
      if (!id.startsWith(hook.id + ':') || isBasewear || isUncensoredAdult || dressState !== 'clothed') return;
      const piece = worn.get(id);
      return piece?.worn && !piece.problem && !piece.stowed ? piece.mount : undefined;
    };
    if (!hook.garmentFitIndependent) supportsRefit = false;
    try {
      // Publish the finished skin weights once per hook. Appendages bind
      // after mounting, and the next hook sees the completed paint.
      const inst = softTissue.batch(() =>
        hook.mount({
          THREE,
          garmentMount,
          fabricMotionEnabled: () => fabric.enabled,
          registerGarment: (mesh, id, options) => {
            if (!garmentMount(id)) return () => {};
            return garments.register(mesh, id, { ...options, rigid: worn.get(id)?.material === 'rigid' || options?.rigid });
          },
          root,
          skeleton,
          bonesByName,
          anchors: anatomicalAnchors,
          ev,
          palette: pal,
          skinMaterial: skinMat,
          skinHex: ramps.skin.base ?? pal.skin ?? '#f4cab5',
          hairColorId: pal.hair,
          bodyScaleXZ: ev.scaleXZ ?? 1,
          bodyPlan,
          speciesCapabilities: speciesCaps,
          topologyMetrics,
          customAnatomy: pal.customAnatomy,
          updateDynamicNormals,
          createMatchingSkinMaterial: (options = {}) => {
            const m = createMatchingSkinMaterial({
              ramps,
              render,
              profile,
              perfusionUniforms: skinMat.userData.perfusionUniforms,
              ...options,
            });
            if (gelSurface) {
              m.transparent = true;
              m.opacity = speciesCaps.gelOpacity;
              m.depthWrite = false;
              m.userData.isGelatinous = true;
            }
            return m;
          },
          deformTorsoVertices,
          removeTorsoDeformation,
          registerSurfaceRegion,
          getPoseSignals: () => poseSignals,
          torsoVertexRemap: () => surfaceRegions?.remap() ?? new Uint32Array(0),
          registerPort,
          registerObjectProfile,
          registerSoftBody,
          registerShadowBias: (id, painter) => shadeProxies.registerShadowBias(id, painter),
          registerInkMark: (id, spec) => inkMarks?.add(id, spec) ?? (() => {}),
          registerSkinAppendage: (spec) => {
            const handle = skinAppendages?.register(spec) ?? null;
            if (!handle) return null;
            updateTorsoOutlineMask();
            // The ink comes back where a removed appendage was.
            const dispose = handle.dispose.bind(handle);
            handle.dispose = () => {
              dispose();
              updateTorsoOutlineMask();
            };
            return handle;
          },
          setDetailChannel: (id, value) => surfaceChannels.setDetail(id, value),
          setTintChannel: (id, colorHex, strength) => surfaceChannels.setTint(id, colorHex, strength),
          setWetnessChannel: (id, value01) => surfaceChannels.setWetness(id, value01),
          fluidSystem,
          bubbleFilm,
          takeSaliva: saliva.withdraw,
          registerCollider: (id, provider) => {
            exportedColliderProviders.set(id, provider);
            return () => exportedColliderProviders.delete(id);
          },
          onSoftBodyImpact: (cb) => (softTissue ? softTissue.onImpact(cb) : () => {}),
          addSkinContact: (contact) => skinContacts?.add(contact) ?? false,
          removeSkinContact: (id) => skinContacts?.remove(id) ?? false,
          getOralEffector: () => oralRig.getEffectorWorld(),
          getOralMount: () => ({
            group: oralRig.group,
            headBone,
            getEffectorWorld: () => oralRig.getEffectorWorld(),
            jawOpen: lastOralRes?.effectiveJawOpen ?? 0,
            throatExpansion: lastOralRes?.throatExpansion ?? 0,
            deepInsertionMm: lastOralRes?.effectiveProp.insertionDepthMm ?? 0,
            sampleLipLoop,
            lowerOralPivot: oralRig.lowerOralPivot,
            setHideBaseTongue: oralRig.setHideBaseTongue,
          }),
          externalMucosaMaterial: externalMucosaMat,
          bodyPose: getJointWorldPositions,
          bodyClearance: (other) => measureBodyClearance(getJointWorldPositions(), other),
          getSkinContacts: () => skinContacts?.list() ?? [],
          sceneSeparation: (center, radiusMm) => {
            const separation = new THREE.Vector3();
            if (!Number.isFinite(radiusMm) || radiusMm <= 0) return separation;
            const n = new THREE.Vector3();
            for (const collider of activeSceneColliders()) {
              const placed = placeCollider(collider.shape, collider.matrixWorld);
              const d = placedSignedDistanceMm(placed, center, n);
              if (Number.isFinite(d) && d < radiusMm) separation.addScaledVector(n, Math.min(radiusMm, radiusMm - d) * 0.001);
            }
            return separation.clampLength(0, radiusMm * 0.001);
          },
          createTorsoSkinMaterial: () => {
            const m = trackMat(
              createUniversalSkinMaterial(
                skinTexPack.albedoMap,
                skinTexPack.roughnessMap,
                ramps,
                render,
                profile,
                skinTexPack.bumpMap,
                skinMat.userData.perfusionUniforms,
              ),
            );
            if (gelSurface) {
              m.transparent = true;
              m.opacity = speciesCaps.gelOpacity;
              m.depthWrite = false;
              m.userData.isGelatinous = true;
            }
            return m;
          },
          style: { ...styleInfo, detail: detailSizing },
          orificeUtils: {
            createSurfaceBinding: (options) => createSurfaceBinding({ ...options, allowAdult: allowAdultContent }),
            createParametricOrificeProp: () => createParametricOrificeProp(THREE, { allowAdult: allowAdultContent }),
            evaluateOrificeActionWave,
            // The rig's age gate always wins over whatever the add-on passes.
            createStandardOrificeController: (config) =>
              createStandardOrificeController(THREE, { ...config, allowAdult: allowAdultContent && config.allowAdult !== false }),
          },
          getContactPort: (id) => {
            const port = orificeRegistry.get(id);
            if (!port || (port.definition.adultOnly && !isAdultHooksAllowed(actorAge))) return;
            const { binding, definition, getSocketWorld, getState, observeSurface } = port;
            return { binding, definition, getSocketWorld, getState, observeSurface };
          },
          registerOrifice: (controller) => orificeRegistry.register(controller),
          setAbdomenDistension,
          setNeckThroatDistension,
          setElasticStretchMode,
          getCirculatoryFluid: () => circulatoryFluid,
          setOrganFillState: (patch) => internalOrgansController.setOrganFillState(patch),
          getOrganFillState: () => internalOrgansController.getOrganFillState(),
        }),
      );
      if (inst) {
        mountedAttachments.push(inst);
        for (const k of hook.liveCustomAnatomyKeys ?? []) if (typeof k === 'string') liveCustomKeys.add(k);
      }
    } catch (err) {
      // Never fail rig creation because of an external attachment hook.
      console.warn('[rig3d] attachment mount error:', err);
    }
  }
  const unregisterActorBridge = registerPairActorBridge(root, {
    root,
    fluidSystem,
    getContactPort: (id) => {
      const port = orificeRegistry.get(id);
      if (!port || (port.definition.adultOnly && !isAdultHooksAllowed(actorAge))) return;
      const { binding, definition, getSocketWorld, getState, observeSurface } = port;
      return { binding, definition, getSocketWorld, getState, observeSurface };
    },
    addSkinContact: (contact) => skinContacts?.add(contact) ?? false,
    removeSkinContact: (id) => skinContacts?.remove(id) ?? false,
    getExportedColliders,
    getOralEffector: () => oralRig.getEffectorWorld(),
    getOralMount: () => ({
      group: oralRig.group,
      headBone,
      getEffectorWorld: () => oralRig.getEffectorWorld(),
      jawOpen: lastOralRes?.effectiveJawOpen ?? 0,
      throatExpansion: lastOralRes?.throatExpansion ?? 0,
      deepInsertionMm: lastOralRes?.effectiveProp.insertionDepthMm ?? 0,
      sampleLipLoop,
      lowerOralPivot: oralRig.lowerOralPivot,
      setHideBaseTongue: oralRig.setHideBaseTongue,
    }),
  });
  // Morph controls rebuild the shared skeleton, even if another hook lists the key as live.
  for (const key of bodyMorphControls(pal).keys()) liveCustomKeys.delete(key);
  attachmentsMounting = false;
  // Include every appendage in the final reserve and morph-memory plan, then rebuild all attachment regions and ports
  // once; that rebuild binds the pending appendages (or bind them here when nothing needed a rebuild).
  endMount();
  const rebuildsBeforeMountFlush = surfaceRegions.stats().rebuilds;
  syncAppendageCosts(true);
  surfaceRegions.flush();
  if (surfaceRegions.stats().rebuilds === rebuildsBeforeMountFlush) skinAppendages?.rebindAll();
  if (!torsoGeo.hasAttribute('skinStretch')) skinContacts.rebuild();

  // Hands on ports (T-2519): self hands via arm IK + finger bones, examiner hands as light meshes on the hips.
  const hipsBone = bonesByName.hips!;
  const hipsInverseBind = skeleton.boneInverses[Math.max(0, bones.indexOf(hipsBone))]!.clone();
  const getPortBinding = (id: string): Rig3DPortBinding | undefined => portSystem?.get(id) ?? orificeRegistry.get(id)?.binding;
  const getInspectionPort = (id: string): Rig3DInspectionPort | null => {
    if (digestiveStudy?.mesh.visible && id === (digestiveStudy.outlet ? 'digestive-outlet-study' : 'digestive-study')) {
      const mouth = getInspectionPort('mouth');
      return mouth ? digestiveStudy.port(mouth) : null;
    }
    const binding = getPortBinding(id);
    const handle = id === 'mouth' ? null : portSystem?.get(id);
    if (!binding || (handle && handle.status !== 'ready')) return null;
    const worldObject = id === 'mouth' ? headBone : torsoMesh;
    const frameAt = (s: number) => {
      worldObject.updateWorldMatrix(true, false);
      if (handle) {
        const local = handle.frameAt(s);
        const joint = handle.spec.interiorBoneIndex;
        const bone = joint !== undefined && Number.isInteger(joint) ? skeleton.bones[joint] : undefined;
        const inverse = bone && joint !== undefined ? skeleton.boneInverses[joint] : undefined;
        const parent = bone ?? hipsBone;
        parent.updateWorldMatrix(true, false);
        const transform = new THREE.Matrix4().multiplyMatrices(parent.matrixWorld, inverse ?? hipsInverseBind);
        return {
          position: local.position.clone().applyMatrix4(transform),
          axis: local.axis.clone().transformDirection(transform).normalize(),
          up: local.up.clone().transformDirection(transform).normalize(),
          right: local.right.clone().transformDirection(transform).normalize(),
        };
      }
      if (id === 'mouth') return oralRig.path.sample(sampleMouthCenter(), s);
      const socket = orificeRegistry.get(id)!.getSocketWorld();
      const depth = THREE.MathUtils.clamp(s, 0, 1);
      const axis = socket.axis.clone().normalize();
      const up = socket.up.clone().addScaledVector(axis, -socket.up.dot(axis)).normalize();
      const right = new THREE.Vector3().crossVectors(up, axis).normalize();
      const position = socket.position.clone().addScaledVector(axis, -binding.getMetrics().lengthMm * depth * 0.001);
      if (binding.pathOffsetMm) {
        const offset = binding.pathOffsetMm(depth);
        const a = Math.max(0, depth - 0.005),
          b = Math.min(1, depth + 0.005);
        const u = binding.pathOffsetMm(a),
          v = binding.pathOffsetMm(b);
        const span = (b - a) * Math.max(1, binding.getMetrics().lengthMm);
        position.addScaledVector(right, offset.u * 0.001).addScaledVector(up, offset.v * 0.001);
        axis
          .addScaledVector(right, (u.u - v.u) / span)
          .addScaledVector(up, (u.v - v.v) / span)
          .normalize();
        right.crossVectors(up, axis).normalize();
        up.crossVectors(axis, right).normalize();
      }
      return { position, axis, up, right };
    };
    return {
      id,
      adultOnly: binding.adultOnly,
      frameAt,
      centerAt: (s, out = new THREE.Vector3()) => out.copy(frameAt(s).position),
      radiusAtMm: (s, angle) => {
        const scale = worldObject.getWorldScale(new THREE.Vector3());
        const worldScale = (Math.abs(scale.x) + Math.abs(scale.y) + Math.abs(scale.z)) / 3;
        if (id === 'mouth') return oralRig.path.sample(sampleMouthCenter(), s).clearance * worldScale * 1000;
        return samplePortLumenRadius(binding.getRings(), s, angle) * worldScale;
      },
      canalLengthMm: () => (id === 'mouth' ? oralRig.path.prepare(sampleMouthCenter()) * 1000 : Math.max(1, binding.getMetrics().lengthMm)),
      getMetrics: () => binding.getMetrics(),
      getContacts: () => binding.getContacts(),
      setContacts: (contacts, channel) => binding.setContacts(contacts, channel),
      solve: (dt) => binding.solve(dt),
    };
  };
  const fingerEffectors = createFingerEffectorSystem({
    hasHand: (side) => hasHand(pal, side),
    handSurface: boneBody?.handSurface,
    skin: torsoMesh,
    bonesByName,
    examinerParent: hipsBone,
    examinerParentInverseBind: hipsInverseBind,
    getPort: (id) => partnerPort(root, id)?.binding ?? getPortBinding(id),
    getSocketWorld: (id) => partnerPort(root, id)?.socket() ?? orificeRegistry.get(id)?.getSocketWorld(),
    setHandIkTarget: (side, worldPos, handPose) => setHandIkTarget(side, worldPos, handPose),
    createSkinMaterial: () => createMatchingSkinMaterial({ ramps, render, profile, perfusionUniforms: skinMat.userData.perfusionUniforms }),
    root,
    allowAdult: adultAccess,
    // Fingers resting beside an opening dent the skin there (model space, like the port frame).
    setSkinContacts: (source, list) => skinContacts?.setSourceContacts(`fingers:${source}`, list),
  });
  const releaseEndpoint =
    allowAdultContent && dressState === 'uncensored'
      ? registerHandEndpoint({
          root,
          hands: fingerEffectors,
          sites: () => orificeRegistry.getDefinitions().flatMap((def) => orificeRegistry.get(def.id) ?? []),
          allowed: () => isAdultHooksAllowed(actorAge) && !disposed,
        })
      : undefined;

  // Toggleable Anatomy Debug Overlay (41 bones + 12 muscle groups + wireframe)
  const debugOverlayGroup = new THREE.Group();
  debugOverlayGroup.name = 'anatomy_debug_overlay';
  debugOverlayGroup.userData.isDebugOverlay = true;
  debugOverlayGroup.visible = false;
  root.add(debugOverlayGroup);

  const bonesOverlayGroup = new THREE.Group();
  bonesOverlayGroup.name = 'bones_overlay';
  bonesOverlayGroup.visible = false;
  debugOverlayGroup.add(bonesOverlayGroup);

  const jointDotGeo = trackGeo(new THREE.SphereGeometry(0.0075, 10, 8));
  const jointDotMat = trackMat(new THREE.MeshBasicMaterial({ color: '#38bdf8', depthTest: false, transparent: true, opacity: 0.9 }));
  const jointDots: THREE.Mesh[] = [];
  for (let i = 0; i < bones.length; i++) {
    const dot = new THREE.Mesh(jointDotGeo, jointDotMat);
    dot.renderOrder = 999;
    bonesOverlayGroup.add(dot);
    jointDots.push(dot);
  }
  const boneLinkPairs: [number, number][] = [];
  for (let i = 0; i < parents.length; i++) {
    if (parents[i]! >= 0) boneLinkPairs.push([parents[i]!, i]);
  }
  const boneLinePos = new Float32Array(boneLinkPairs.length * 6);
  const boneLineGeo = trackGeo(new THREE.BufferGeometry());
  boneLineGeo.setAttribute('position', new THREE.BufferAttribute(boneLinePos, 3));
  const boneLineMat = trackMat(new THREE.LineBasicMaterial({ color: '#7dd3fc', depthTest: false, transparent: true, opacity: 0.9 }));
  const boneLines = new THREE.LineSegments(boneLineGeo, boneLineMat);
  boneLines.renderOrder = 998;
  bonesOverlayGroup.add(boneLines);

  const musclesOverlayGroup = new THREE.Group();
  musclesOverlayGroup.name = 'muscles_overlay';
  musclesOverlayGroup.visible = false;
  debugOverlayGroup.add(musclesOverlayGroup);

  const muscleSphereGeo = trackGeo(new THREE.SphereGeometry(0.022, 12, 10));
  const muscleSpecs: {
    key: keyof AnatomyTelemetry['muscles'];
    boneIdx: number;
    offset: [number, number, number];
    scale: [number, number, number];
  }[] = [
    { key: 'orbicularisOris', boneIdx: 4, offset: [0, ev.eyeCenterL.y - headJoint.y - 0.056, 0.11], scale: [1.1, 0.65, 0.65] },
    { key: 'buccinator', boneIdx: 4, offset: [0.036, ev.eyeCenterL.y - headJoint.y - 0.048, 0.088], scale: [0.65, 0.75, 0.75] },
    { key: 'masseter', boneIdx: 4, offset: [-0.042, ev.eyeCenterL.y - headJoint.y - 0.055, 0.06], scale: [0.65, 0.95, 0.75] },
    { key: 'sternocleidomastoid', boneIdx: 3, offset: [0.024, 0.04, 0.022], scale: [0.5, 1.8, 0.55] },
    { key: 'diaphragm', boneIdx: 2, offset: [0, -0.02, 0.095], scale: [3.2, 1.35, 1.2] },
    { key: 'deltoidL', boneIdx: 6, offset: [0.02, 0.01, 0], scale: [1.4, 1.5, 1.4] },
    { key: 'deltoidR', boneIdx: 10, offset: [-0.02, 0.01, 0], scale: [1.4, 1.5, 1.4] },
    { key: 'bicepsL', boneIdx: 6, offset: [0.075, -0.075, 0.015], scale: [1.1, 1.9, 1.1] },
    { key: 'bicepsR', boneIdx: 10, offset: [-0.075, -0.075, 0.015], scale: [1.1, 1.9, 1.1] },
    { key: 'forearmFlexorsL', boneIdx: 7, offset: [0.065, -0.06, 0.05], scale: [0.95, 1.8, 0.95] },
    { key: 'forearmFlexorsR', boneIdx: 11, offset: [-0.065, -0.06, 0.05], scale: [0.95, 1.8, 0.95] },
    { key: 'quadricepsL', boneIdx: 13, offset: [0, -0.18, 0.03], scale: [1.6, 3.6, 1.5] },
    { key: 'quadricepsR', boneIdx: 16, offset: [0, -0.18, 0.03], scale: [1.6, 3.6, 1.5] },
  ];
  const muscleIndicators = muscleSpecs.map((ms) => {
    const mat = trackMat(new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.45, depthTest: false }));
    const mesh = new THREE.Mesh(muscleSphereGeo, mat);
    mesh.scale.set(...ms.scale);
    mesh.renderOrder = 997;
    musclesOverlayGroup.add(mesh);
    return { ...ms, mesh, mat };
  });

  const gesture = new GestureTransition(bones, extensionBones);
  const animationTargets = new AnimationTargets(root, (side) => hasHand(pal, side));
  let modPhysiologyOverride: {
    heartRateBpm?: number;
    flushOverride?: number;
    breathDepthScale?: number;
    expression?: string;
    contractionPulse?: number;
  } | null = null;

  const syncExpressions = (dtSeconds = 0, elapsedSeconds = 0, bodyFrame?: BodyFrameResult | null) => {
    const blinkL = bodyFrame ? bodyFrame.eyes.blinkL : 0;
    const blinkR = bodyFrame ? bodyFrame.eyes.blinkR : 0;
    const effectiveExpr = (animationTargets.physiology ?? modPhysiologyOverride)?.expression || activeExpr;
    // A blink or wink can be unilateral. Keep the two authored curves
    // separate through the morphs, visibility and paused-frame cache.
    const baseWeights = resolveExpressionWeights(effectiveExpr, blinkL, blinkR, baselineFatigue);
    lastBlinkL = baseWeights.expr_blink_l!;
    lastBlinkR = baseWeights.expr_blink_r!;

    if (bodyFrame) {
      const f = bodyFrame.faceOverrides;
      const e = bodyFrame.eyes;
      if (f.smile > 0) baseWeights.expr_smile = Math.max(baseWeights.expr_smile ?? 0, f.smile);
      if (f.frown > 0) baseWeights.expr_frown = Math.max(baseWeights.expr_frown ?? 0, f.frown);
      if (f.pout > 0) baseWeights.expr_pout = Math.max(baseWeights.expr_pout ?? 0, f.pout);
      if (f.browsUp > 0) baseWeights.expr_brows_up = Math.max(baseWeights.expr_brows_up ?? 0, f.browsUp);
      if (f.browsFurrow > 0) baseWeights.expr_brows_furrow = Math.max(baseWeights.expr_brows_furrow ?? 0, f.browsFurrow);
      if (e.wideEyes > 0) baseWeights.expr_wide_eyes = Math.max(baseWeights.expr_wide_eyes ?? 0, e.wideEyes);
      if (e.eyeSquint > 0) baseWeights.expr_eye_squint = Math.max(baseWeights.expr_eye_squint ?? 0, e.eyeSquint);
    }

    const chewTime = onlyChew ? chewingSeconds : bubbleFilm?.preparationTime(dtSeconds);
    const oralRes: OralFrameResult = oralRig.update(dtSeconds, elapsedSeconds, {
      spit: saliva.gesture,
      gum: chewTime !== undefined && headMesh.visible ? gumMotion(chewTime, pal.gumChew, pal.motionStyle, onlyChew) : undefined,
      inspectingMouth,
      skinnedLiningVisible: headMesh.visible,
      baseJawOpen: baseWeights.expr_mouth_open ?? 0,
      expression: effectiveExpr,
      exertionPct: pal.exertionPct ?? 15,
      hydrationPct: pal.hydrationPct ?? 78,
      speaking: !!pal.speaking,
      breathPhase: bodyFrame?.breathWave,
      nostrilFlareOverride: bodyFrame?.faceOverrides.nostrilFlare,
      cheekPuffOverride: bodyFrame?.faceOverrides.cheekPuff,
      portRings: oralPort.getRings(),
      portEngaged: oralPort.oralPose().engaged,
    });
    if (bubbleFilm && oralRes.effectiveProp.kind === 'none' && !oralPort.oralPose().engaged) {
      const { purse, cheek, open } = bubbleFilm.expression();
      oralRes.lipPurse = Math.max(oralRes.lipPurse, Math.round(24 * purse) / 30);
      if (purse > 0) {
        oralRes.cheekPuff = clamp(cheek, -0.7, 0.85);
        oralRes.lipOpen = Math.max(oralRes.lipOpen, Math.round(50 * open) / 50);
        oralRes.effectiveJawOpen = Math.max(oralRes.effectiveJawOpen, open * 0.55);
      }
    }
    lastOralRes = oralRes;
    lastOralVisible = oralRig.group.visible;
    if (speciesController.externalJaw) {
      speciesController.externalJaw.position.copy(oralRig.lowerOralPivot.position);
      speciesController.externalJaw.quaternion.copy(oralRig.lowerOralPivot.quaternion);
    }

    baseWeights.expr_mouth_open = clamp(oralRes.effectiveJawOpen, 0, 1);
    baseWeights.expr_mouth_wide = clamp(
      Math.max(baseWeights.expr_mouth_wide ?? 0, clamp((oralRes.effectiveJawOpen - 0.32) / 0.68, 0, 0.85), oralRes.mouthWide),
      0,
      1,
    );
    baseWeights.expr_nostril_flare = clamp(
      Math.max(baseWeights.expr_nostril_flare ?? 0, oralRes.nostrilFlare, bodyFrame?.faceOverrides.nostrilFlare ?? 0),
      0,
      1,
    );
    baseWeights.expr_neck_strain = clamp(
      Math.max(baseWeights.expr_neck_strain ?? 0, oralRes.neckStrain, bodyFrame?.faceOverrides.neckStrain ?? 0),
      0,
      1,
    );
    baseWeights.expr_pout = clamp(Math.max(baseWeights.expr_pout ?? 0, oralRes.lipPurse * 0.72), 0, 1);
    baseWeights.expr_cheek_puff = clamp(Math.max(0, oralRes.cheekPuff), 0, 1);
    baseWeights.expr_cheek_suck = clamp(Math.max(0, -oralRes.cheekPuff), 0, 1);

    if (paintedFace) {
      // The painted face draws the eyes and brows (blink, wide, squint, lift, furrow); the head geometry keeps still
      // under them. The mouth still opens in 3D so the teeth and tongue show.
      const w = baseWeights;
      const blushy = effectiveExpr === 'blush';
      paintedFace.paint({
        pupilDilation: bodyFrame?.eyes.pupilDilation,
        convergence: bodyFrame?.eyes.convergence,
        blinkL: lastBlinkL,
        blinkR: lastBlinkR,
        gazeX: clamp(THREE.MathUtils.radToDeg(bodyFrame?.eyes.gazeYaw ?? 0) / 35, -1, 1),
        gazeY: clamp(THREE.MathUtils.radToDeg(bodyFrame?.eyes.gazePitch ?? 0) / 25, -1, 1),
        smile: w.expr_smile ?? 0,
        frown: w.expr_frown ?? 0,
        pout: w.expr_pout ?? 0,
        browsUp: w.expr_brows_up ?? 0,
        browsFurrow: w.expr_brows_furrow ?? 0,
        jawOpen: w.expr_mouth_open ?? 0,
        lipPart: oralRes.lipOpen,
        tongueOut: 0,
        tongueLift: 0,
        flush: blushy ? 0.62 : effectiveExpr === 'strained' ? 0.45 : 0,
        blush: blushy ? 0.78 : effectiveExpr === 'happy' ? 0.25 : 0,
        wideEyes: w.expr_wide_eyes ?? 0,
        eyeSquint: w.expr_eye_squint ?? 0,
      });
      w.expr_blink_l = w.expr_blink_r = 0;
      w.expr_wide_eyes = w.expr_eye_squint = 0;
      w.expr_brows_up = w.expr_brows_furrow = 0;
    }

    const ep = oralRes.effectiveProp;
    lastPropActive = ep.kind !== 'none';
    lastPropHandHeld = ep.handHeld;
    lastPropDiameterMm = ep.diameterMm || 14;

    const qJaw = Math.round(baseWeights.expr_mouth_open * 40);
    const qHyoid = Math.round(oralRes.hyoidLift * 20);
    const qFlare = Math.round((baseWeights.expr_nostril_flare ?? 0) * 20);
    const qCheek = Math.round(oralRes.cheekPuff * 25);
    const qRoll = Math.round(oralRes.lipRoll * 20);
    // Include live sliders even when time, speech and the preset are
    // unchanged. Do not round one eye into the previous blink sample.
    const eyeKey = `${lastBlinkL}|${lastBlinkR}|${baseWeights.expr_wide_eyes}|${baseWeights.expr_eye_squint}`;
    const browKey = `${baseWeights.expr_brows_up}|${baseWeights.expr_brows_furrow}`;
    const faceKey = `${baseWeights.expr_smile}|${baseWeights.expr_frown}|${baseWeights.expr_pout}|${baseWeights.expr_neck_strain}`;
    const sig = `${activeExpr}|${eyeKey}|${browKey}|${faceKey}|${qJaw}|${qHyoid}|${qFlare}|${qCheek}|${qRoll}|${oralRes.lipOpen}|${oralRes.lipPurse}|${ep.kind}|${ep.diameterMm}|${ep.aspectRatio}|${ep.insertionDepthMm.toFixed(1)}|${ep.pitchDeg}|${ep.yawDeg}|${oralRes.popsicleMode}|${manualNeckBulge?.active ? manualNeckBulge.depthMm : ''}`;
    if (sig === lastStateSig) return;
    lastStateSig = sig;

    applyLiveFaceExpressions(ev, headGeo, lashGeo, baseWeights, undefined, undefined, headJoint, oralRes.hyoidLift, oralRes.lipOpen);
    liner.update();
    const autoNeckDepth = ep.kind !== 'none' && ep.insertionDepthMm > 45 ? ep.insertionDepthMm : 0;
    const useNeckSpec = manualNeckBulge?.active
      ? manualNeckBulge
      : autoNeckDepth > 0
        ? { active: true, depthMm: autoNeckDepth, radiusMm: ep.kind !== 'none' ? ep.diameterMm * 0.55 : 14, lateralMm: 0 }
        : null;
    applySynchronizedNeckBulge(useNeckSpec?.depthMm ?? 0, useNeckSpec?.radiusMm ?? 0, useNeckSpec?.lateralMm ?? 0, !!useNeckSpec);

    const propActive = ep.kind !== 'none';
    const isStraw = ep.kind === 'straw';
    const isPopsicle = ep.kind === 'popsicle';
    const isParametric = propActive && !isStraw && !isPopsicle;
    straw.visible = isStraw;
    popsicle.visible = isPopsicle;
    parametricProp.visible = isParametric && !mouthPropOverrideActive;

    const hasSealingContact = propActive && (ep.insertionDepthMm > 0 || isStraw || oralRes.popsicleMode === 'suck');
    const rx = hasSealingContact ? ep.diameterMm * 0.0005 : 0;
    const ry = hasSealingContact ? rx * ep.aspectRatio : 0;
    const lipOpen = oralRes.lipOpen >= 0 ? oralRes.lipOpen : isPopsicle && oralRes.popsicleMode === 'lick' ? 0.2 : hasSealingContact ? 0 : -1;

    if (lipOpen >= 0 || propActive) {
      poseLips({
        lipOpen: Math.max(0, lipOpen),
        jawOpen: oralRes.effectiveJawOpen,
        lipPurse: oralRes.lipPurse,
        lipRoll: oralRes.lipRoll,
        contactRx: rx,
        contactRy: ry,
        insertionDepthM: ep.insertionDepthMm * 0.001,
        contactPitchRad: (ep.pitchDeg * Math.PI) / 180,
        contactYawRad: (ep.yawDeg * Math.PI) / 180,
        sealTightness: 1,
        contactCenter,
      });

      sampleMouthCenter();
      const strokeZ = oralRes.propStrokeOffsetM ?? 0;
      if (isStraw) {
        straw.scale.set(rx / 0.01, 1, rx / 0.01);
        straw.position.copy(contactCenter).sub(headJoint);
        straw.position.z += strawLength / 2 - 0.005 + strokeZ;
        propHandleAnchorLocal.copy(straw.position).add(new THREE.Vector3(0, 0, strawLength * 0.35));
      } else if (isPopsicle) {
        popsicle.position.copy(contactCenter).sub(headJoint);
        popsicle.rotation.set(0, 0, oralRes.popsicleMode === 'lick' ? Math.PI / 2 - 0.16 : 0.04);
        if (oralRes.popsicleMode === 'lick') {
          popsicle.position.x += 0.012;
          popsicle.position.y -= 0.008;
          popsicle.position.z += 0.022 + strokeZ;
        } else {
          popsicle.position.y -= 0.003;
          popsicle.position.z += 0.002 + strokeZ;
        }
        propHandleAnchorLocal.copy(popsicle.position).add(new THREE.Vector3(0, -0.032, 0.005));
      } else if (isParametric) {
        const lenM = clamp(ep.lengthMm * 0.001, 0.035, 0.22);
        const bodyRx = Math.max(0.0015, ep.diameterMm * 0.0005);
        const bodyRy = Math.max(0.0015, bodyRx * ep.aspectRatio);
        const insertM = ep.insertionDepthMm * 0.001;
        const pRad = (ep.pitchDeg * Math.PI) / 180;
        const yRad = (ep.yawDeg * Math.PI) / 180;

        parametricProp.position.copy(contactCenter).sub(headJoint);
        parametricProp.rotation.set(pRad, yRad, 0);

        const bodyZ = lenM * 0.5 - insertM + strokeZ;
        paramBodyMesh.position.set(0, 0, bodyZ);
        paramBodyMesh.scale.set(bodyRx / 0.01, lenM / 0.01, bodyRy / 0.01);
        paramTipMesh.position.set(0, 0, bodyZ - lenM * 0.5);
        paramTipMesh.scale.set(bodyRx / 0.01, bodyRy / 0.01, Math.min(bodyRx, bodyRy) / 0.01);

        const showHandle = ep.kind === 'lollipop' || ep.kind === 'spoon' || ep.kind === 'cup';
        paramHandleMesh.visible = showHandle;
        paramHandleMesh.position.set(0, 0, bodyZ + lenM * 0.5 + 0.02);
        if (ep.kind === 'lollipop') paramBodyMat.color.set('#e86f93');
        else if (ep.kind === 'spoon') paramBodyMat.color.set('#c4cdd8');
        else if (ep.kind === 'cup') paramBodyMat.color.set('#5c9ec4');
        else if (ep.kind === 'oval') paramBodyMat.color.set('#d68876');
        else paramBodyMat.color.set('#6cb3be');

        const localGrip = new THREE.Vector3(-0.028, -0.026, Math.max(0.022, bodyZ + lenM * 0.38)).applyEuler(parametricProp.rotation);
        propHandleAnchorLocal.copy(parametricProp.position).add(localGrip);
      }
    }
  };
  syncExpressions(0, 0, null);

  // 7. A-Pose-Aware Skeleton Pose Retargeting
  const tmpParentQ = new THREE.Quaternion();
  const tmpTargetDir = new THREE.Vector3();
  const tmpLocalDir = new THREE.Vector3();
  const tmpRotQ = new THREE.Quaternion();

  const aimBoneToward = (boneIdx: number, worldDir: THREE.Vector3, slerpAlpha = 1.0) => {
    const restDir = restWorldDirs[boneIdx];
    const bone = bones[boneIdx];
    const parentIdx = parents[boneIdx]!;
    if (!restDir || !bone || parentIdx < 0) return;

    bones[parentIdx]!.getWorldQuaternion(tmpParentQ);
    tmpLocalDir.copy(worldDir).normalize().applyQuaternion(tmpParentQ.invert());
    tmpRotQ.setFromUnitVectors(restDir, tmpLocalDir);
    if (slerpAlpha < 0.999) bone.quaternion.slerp(tmpRotQ, slerpAlpha);
    else bone.quaternion.copy(tmpRotQ);
    bone.updateMatrixWorld(true);
  };

  let matrixWorldTick = 0;
  let syncedMatrixWorldTick = -1;
  const ensureMatrixWorld = (force = false) => {
    if (force || syncedMatrixWorldTick !== matrixWorldTick) {
      root.updateMatrixWorld(true);
      syncedMatrixWorldTick = matrixWorldTick;
    }
  };
  let prevSkinTouched = 0;

  const hipDepth = fittedHipDepth(ev, restWorldPositions);
  const applyPose = (pose: SkeletonPose) => {
    matrixWorldTick++;
    lastPose = pose;
    if (!explicitBodyLoopSet) bodyController.setAnimationState({ bodyLoop: 'pose-static' });
    for (const b of bones) b.quaternion.identity();
    bones[0]!.position.copy(restWorldPositions[0]!);
    ensureMatrixWorld(true);

    const midHipY = (pose.rHip.y + pose.lHip.y) * 0.5;
    const midHipX = (pose.rHip.x + pose.lHip.x) * 0.5;
    const midShX = (pose.rShoulder.x + pose.lShoulder.x) * 0.5;

    // Side-view source poses encode travel in screen X. Sending that directly
    // to world X twists one shoulder across the torso. Recover heading from
    // the eye/nose offset used by the pose library, fading with foreshortening.
    const facing = clamp(((pose.lEye.x + pose.rEye.x) * 0.5 - pose.nose.x) / 0.006, -1, 1);
    const side = facing * clamp((0.16 - Math.abs(pose.lShoulder.x - pose.rShoulder.x)) / 0.1, 0, 1);
    const lateral = 1 - Math.abs(side);
    const spineLeanX = lateral * clamp((midShX - midHipX) * 1.6, -0.35, 0.35);
    const torsoPitch = side * Math.atan2(midShX - midHipX, Math.max(0.01, midHipY - (pose.lShoulder.y + pose.rShoulder.y) * 0.5));
    const hipDrop = clamp((midHipY - 0.508) * 1.4, -0.1, 0.45);
    bones[0]!.position.y = restWorldPositions[0]!.y - hipDrop * 0.45;
    // A horizontal trunk moves as a unit. Flex the spine only on the
    // approach to horizontal, keeping the pelvis and ribs aligned at full reach.
    const flex = 0.2 * torsoPitch * Math.cos(torsoPitch) ** 2;
    bones[0]!.rotation.x = torsoPitch - flex;
    bones[1]!.rotation.x = flex + (hipDrop > 0.04 ? lateral * hipDrop * 0.35 : 0);
    bones[1]!.rotation.z = -spineLeanX;
    root.updateMatrixWorld(true);

    const headYaw = clamp((pose.nose.x - pose.neck.x) * 2.2, -0.42, 0.42);
    const headPitch = clamp((pose.nose.y - (pose.neck.y - 0.072)) * 1.8, -0.28, 0.32);
    bones[4]!.rotation.set(headPitch, headYaw, clamp(-spineLeanX * 0.25, -0.2, 0.2));

    const dir2d = (a: { x: number; y: number }, b: { x: number; y: number }, zBias: number, spread = 0, frontSpread = 0) =>
      tmpTargetDir.set(lateral * (b.x - a.x + frontSpread) + Math.abs(side) * spread, a.y - b.y, lateral * zBias + side * (b.x - a.x)).normalize();

    // Common forward travel of both knees on a lowered pelvis depicts a
    // seat in profile. Use that travel for depth and leave the knees apart.
    // A front squat or a single lifted knee retains its drawn separation.
    const forward = Math.min((pose.lKnee.x - pose.lHip.x) * facing, (pose.rKnee.x - pose.rHip.x) * facing);
    const seat = THREE.MathUtils.smoothstep(forward, 0.045, 0.11) * THREE.MathUtils.smoothstep(hipDrop, 0.06, 0.145);
    const bendZ = clamp(hipDrop * 1.15, 0, 0.95);
    const lower = (a: SkeletonPose['lHip'], b: SkeletonPose['lKnee'], bias: number, width: number) =>
      dir2d(a, b, bias, 0, seat * (width - (b.x - a.x)));
    aimBoneToward(13, lower(pose.lHip, pose.lKnee, bendZ, 0.04), 0.95);
    aimBoneToward(14, lower(pose.lKnee, pose.lAnkle, -bendZ * 0.72, 0.01), 0.95);
    aimBoneToward(16, lower(pose.rHip, pose.rKnee, bendZ, -0.04), 0.95);
    aimBoneToward(17, lower(pose.rKnee, pose.rAnkle, -bendZ * 0.72, -0.01), 0.95);

    const guide = (left: boolean, goal: THREE.Vector3) => guideSeatedWrist(goal, pose, left, seat, facing, hipDepth, restWorldPositions, root, bones);
    const left = projectBentArm(pose, true, lateral, restWorldPositions, pal.armScale ?? 1, hipDepth);
    const right = projectBentArm(pose, false, lateral, restWorldPositions, pal.armScale ?? 1, hipDepth);
    aimBoneToward(6, dir2d(pose.lShoulder, pose.lElbow, left.upperZ, 0.052, left.outward), 0.92);
    aimBoneToward(7, guide(true, dir2d(pose.lElbow, pose.lWrist, left.lowerZ, 0, left.returnX)), 0.95);
    aimBoneToward(10, dir2d(pose.rShoulder, pose.rElbow, right.upperZ, -0.052, right.outward), 0.92);
    aimBoneToward(11, guide(false, dir2d(pose.rElbow, pose.rWrist, right.lowerZ, 0, right.returnX)), 0.95);

    // Cross-legged seats have tucked ankles rather than level feet on a
    // chair baseline. Read the drawn landmarks for replacement trunks.
    const tucked =
      topologyMetrics.hideBipedalLegs &&
      hipDrop > 0.15 &&
      pose.lKnee.x > pose.lHip.x &&
      pose.rKnee.x < pose.rHip.x &&
      Math.abs(pose.lAnkle.x - pose.rAnkle.x) < 0.08 &&
      Math.max(pose.lAnkle.y, pose.rAnkle.y) < 0.86;
    const support = fitStance(pose, lateral, root, bones, seat);
    bodyController.capturePose(support, seat, tucked);
    // A caller can draw immediately after applyPose, before the first tick.
    // Fit that frame too, after capturing the uncorrected animation source.
    if (pose !== BUILTIN_POSES['pushup-low'])
      clearance.apply(leftHandIkTargetWorld || animationTargets.left ? 0 : 1, rightHandIkTargetWorld || animationTargets.right ? 0 : 1);
    ensureMatrixWorld(true);
  };

  let stateBreathExertion = pal.exertionPct ?? 15;
  let stateHeartRateOverride: number | undefined;
  let stateFlushOverride: number | undefined;

  const updateOverlayVisuals = (telemetry: AnatomyTelemetry) => {
    if (bonesOverlayGroup.visible) {
      for (let i = 0; i < bones.length; i++) {
        bones[i]!.getWorldPosition(jointDots[i]!.position);
      }
      for (let k = 0; k < boneLinkPairs.length; k++) {
        const [pa, ch] = boneLinkPairs[k]!;
        const pA = jointDots[pa]!.position;
        const pB = jointDots[ch]!.position;
        boneLinePos[k * 6] = pA.x;
        boneLinePos[k * 6 + 1] = pA.y;
        boneLinePos[k * 6 + 2] = pA.z;
        boneLinePos[k * 6 + 3] = pB.x;
        boneLinePos[k * 6 + 4] = pB.y;
        boneLinePos[k * 6 + 5] = pB.z;
      }
      (boneLineGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }
    if (musclesOverlayGroup.visible) {
      const tmpW = new THREE.Vector3();
      const tmpQ = new THREE.Quaternion();
      const coolCol = new THREE.Color('#38bdf8');
      const warmCol = new THREE.Color('#f59e0b');
      const hotCol = new THREE.Color('#ef4444');
      for (const mi of muscleIndicators) {
        bones[mi.boneIdx]!.getWorldPosition(tmpW);
        bones[mi.boneIdx]!.getWorldQuaternion(tmpQ);
        mi.mesh.position.copy(tmpW).add(new THREE.Vector3(...mi.offset).applyQuaternion(tmpQ));
        mi.mesh.quaternion.copy(tmpQ);
        const load = clamp(telemetry.muscles[mi.key], 0, 1);
        if (load < 0.5) mi.mat.color.copy(coolCol).lerp(warmCol, load * 2);
        else mi.mat.color.copy(warmCol).lerp(hotCol, (load - 0.5) * 2);
        mi.mat.opacity = 0.25 + load * 0.6;
      }
    }
  };

  const baseChestScaleY = 1.0;
  const _wTmpA = new THREE.Vector3();
  const _wTmpB = new THREE.Vector3();
  const _wTmpC = new THREE.Vector3();
  const _wTmpD = new THREE.Vector3();
  const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const frameStats: Rig3DAnatomyFrameStats = {
    softTissueMs: 0,
    skinContactsMs: 0,
    portsMs: 0,
    anatomyTriangles: 0,
    drawCalls: 0,
    morphTargets: 0,
    morphBytes: 0,
  };
  /** Cost of the body systems right now (T-2531): hidden appendages and unmounted anatomy count nothing. */
  const anatomyCost = () => {
    const rs = surfaceRegions?.stats();
    const ac = skinAppendages?.cost() ?? { triangles: 0, morphVertices: 0 };
    const targets = (torsoGeo.morphAttributes.position as THREE.BufferAttribute[] | undefined)?.length ?? 0;
    return {
      anatomyTriangles: Math.max(0, rs?.addedTriangles ?? 0) + ac.triangles,
      morphTargets: targets,
      morphBytes: (rs?.morphBytes ?? 0) + morphTextureBytes(ac.morphVertices, targets, false) + (panelTargets?.bytes ?? 0),
    };
  };
  const prevHipWorld = restWorldPositions[0]!.clone();
  const hipsVelocity = new THREE.Vector3();
  const propAxisWorld = new THREE.Vector3(0, 0, 1);

  const blockedGrip = (point: THREE.Vector3) =>
    activeSceneColliders().some((c) => {
      const distance = placedSignedDistanceMm(placeCollider(c.shape, c.matrixWorld), point, new THREE.Vector3());
      return Number.isFinite(distance) && distance < 22;
    });
  const occupiedHands = () => {
    const busy: ('left' | 'right')[] = [];
    if ((hasResidual && pal.leftForearm === 'residual') || leftHandIkTargetWorld || lastOrificeCoupling.leftHandIkTargetWorld) busy.push('left');
    if (
      (hasResidual && pal.rightForearm === 'residual') ||
      rightHandIkTargetWorld ||
      lastOrificeCoupling.rightHandIkTargetWorld ||
      (lastPropActive && lastPropHandHeld)
    )
      busy.push('right');
    return busy;
  };
  function fitChest(wave: number) {
    const chestExp = wave * 0.015;
    bones[2]!.scale.set(1 + chestExp * 0.45, baseChestScaleY, 1 + chestExp * 0.58);
    bones[5]!.position.y = restWorldPositions[5]!.y - restWorldPositions[2]!.y + chestExp * 0.25;
    bones[9]!.position.y = restWorldPositions[9]!.y - restWorldPositions[2]!.y + chestExp * 0.25;
  }
  let lastFabricTime: number | undefined;
  const update: Rig3DInstance['update'] = (dtSeconds, elapsedSeconds, deferSurfaces, snapBody = false, stride) => {
    matrixWorldTick++;
    const animation = animationTargets.select(
      activeModAnimId ? rig3DAnimationHooksOf({ actorAge }).find((h) => h.id === activeModAnimId) : undefined,
      pal,
      liveCustomAnatomy,
    );
    const discontinuity =
      fabric.count > 0 &&
      (dtSeconds < 0 || (lastFabricTime !== undefined && (elapsedSeconds < lastFabricTime || elapsedSeconds - lastFabricTime > 0.25)));
    lastFabricTime = elapsedSeconds;
    if (discontinuity) fabric.reset();
    const stepDt = playbackPaused ? 0 : (dtSeconds > 0 ? dtSeconds : 1 / 60) * playbackSpeed;

    if (!playbackPaused) {
      const callerJump = elapsedSeconds - lastCallerElapsed;
      lastCallerElapsed = elapsedSeconds;
      if (Math.abs(playbackSpeed - 1) < 0.001 && callerJump > stepDt + 0.05) {
        simTime = elapsedSeconds;
      } else {
        simTime = dtSeconds > 0 ? simTime + stepDt : elapsedSeconds * playbackSpeed;
      }
    }

    headBone.updateWorldMatrix(true, false);
    if (lastPropActive) {
      propHandleTargetWorld.copy(propHandleAnchorLocal).applyMatrix4(headBone.matrixWorld);
      propAxisWorld.set(0, 0, 1).transformDirection(headBone.matrixWorld);
    }

    bendArms.restore();
    pressure.restore();
    // Direct manipulation follows real time even on a frozen pose. Occupied
    // hands keep their existing target. Never overwrite a scene IK request.
    const groundShoes = dressing?.placing ? footwear : undefined;
    const hands = dressing?.active
      ? dressing.step(dtSeconds, occupiedHands(), blockedGrip)
      : adjustments?.active
        ? adjustments.step(dtSeconds, occupiedHands(), blockedGrip)
        : undefined;
    const grip = garments.update(dtSeconds);
    const clothSide = garments.hand;
    const canReach = grip && clothSide && !hands && !occupiedHands().includes(clothSide) && !blockedGrip(grip);
    const clothLeft = canReach && clothSide === 'left' ? grip : undefined;
    const clothRight = canReach && clothSide === 'right' ? grip : undefined;
    // A bag closes each digit against the fitted band after the pose filter.
    const grasp = dressing?.active && dressing.hand ? (pal.handlingBag ? 'relaxed' : 'cylinder-grip') : 'pinch';
    const frameExpr = (animationTargets.physiology ?? modPhysiologyOverride)?.expression || activeExpr;
    boneBody?.move(simTime);
    checkPortSceneAccess(root);
    fingerEffectors.prepare(simTime);
    const unavailable = equipment ? occupiedHands() : [];
    if (hands?.left || clothLeft) unavailable.push('left');
    if (hands?.right || clothRight) unavailable.push('right');
    const aidL = equipment?.owns('left') && !unavailable.includes('left') ? equipment.target('left') : undefined;
    const aidR = equipment?.owns('right') && !unavailable.includes('right') ? equipment.target('right') : undefined;
    const freeGesture =
      !hands &&
      !grip &&
      !aidL &&
      !aidR &&
      !lastPropActive &&
      !furnitureFit?.anchor &&
      !leftHandIkTargetWorld &&
      !rightHandIkTargetWorld &&
      !lastOrificeCoupling.leftHandIkTargetWorld &&
      !lastOrificeCoupling.rightHandIkTargetWorld &&
      !deferSurfaces &&
      !discontinuity;
    gesture.begin(animation, stepDt, freeGesture, (source) => {
      if (source === animation) return true;
      try {
        return rig3DAnimationHooksOf({ actorAge }).includes(source) && (!source.available || source.available(pal, liveCustomAnatomy) === true);
      } catch {
        return false;
      }
    });
    const bodyFrame = bodyController.update(snapBody ? 0 : stepDt, simTime, {
      root,
      restWorldDirs,
      hasStaticPose: lastPose !== null,
      fitChest: (wave) => fitChest(wave + (lastOrificeCoupling.breathExertionBoost ?? 0)),
      lowPushup: lastPose === BUILTIN_POSES['pushup-low'],
      expression: frameExpr,
      oralAction: lastOralRes?.visemeId.toLowerCase() ?? 'auto',
      oralFrame: lastOralRes,
      groundShoes,
      lowerBody: bodyPlan.lowerBody,
      poseLower: speciesController.poseLower,
      plantExtensions: speciesController.plantExtensions,
      soleHeight: speciesController.soleHeight,
      mantleHeight: speciesController.mantleHeight,
      restFootHeight: bodyPlan.lowerBody === 'biped' || bodyPlan.lowerBody === 'digitigrade' ? getPosedSoleY : undefined,
      roomStride: dressing?.stride ?? stride,
      garmentBend: dressing?.bend,
      pelvisPitchOffset: lastOrificeCoupling.pelvisPitchOffset,
      pelvisThrustZ: lastOrificeCoupling.pelvisThrustZ,
      speaking: !!pal.speaking,
      propActive: lastPropActive,
      propHandHeld: lastPropHandHeld,
      propDiameterMm: lastPropDiameterMm,
      propHandTargetWorld: lastPropActive ? propHandleTargetWorld : undefined,
      propAxisWorld: lastPropActive ? propAxisWorld : undefined,
      fitAidGrip: aidL || aidR ? equipment?.fitGrip : undefined,
      leftHandIkTargetWorld:
        lastOrificeCoupling.leftHandIkTargetWorld ?? leftHandIkTargetWorld ?? hands?.left ?? clothLeft ?? aidL ?? animationTargets.left,
      leftHandIkWeight: hands?.left ? hands.leftWeight : undefined,
      rightHandIkWeight: hands?.right ? hands.rightWeight : undefined,
      rightHandIkTargetWorld:
        lastOrificeCoupling.rightHandIkTargetWorld ?? rightHandIkTargetWorld ?? hands?.right ?? clothRight ?? aidR ?? animationTargets.right,
      leftHandIkPose: hands?.left || clothLeft ? grasp : aidL ? 'cylinder-grip' : leftHandIkPose,
      rightHandIkPose: hands?.right || clothRight ? grasp : aidR ? 'cylinder-grip' : rightHandIkPose,
      lookAtTargetWorld: lookAtTargetWorld ?? animationTargets.gaze,
      digitigrade: bodyPlan.lowerBody === 'digitigrade',
    });
    bodyFrame.breathWave += lastOrificeCoupling.breathExertionBoost ?? 0;
    bodyFrame.flushBoost = clamp(bodyFrame.flushBoost + (lastOrificeCoupling.flushBoost ?? 0), 0, 1);
    bodyFrame.eyes.eyeSquint = Math.max(bodyFrame.eyes.eyeSquint, lastOrificeCoupling.reactiveEyeDroop ?? 0);
    bodyFrame.faceOverrides.browsUp = Math.max(bodyFrame.faceOverrides.browsUp, lastOrificeCoupling.reactiveBrowLift ?? 0);
    if (lastOralRes && lastOrificeCoupling.jawPartBoost) {
      lastOralRes.effectiveJawOpen = clamp(lastOralRes.effectiveJawOpen + lastOrificeCoupling.jawPartBoost, 0, 1);
    }

    // Measure live pelvis linear velocity for soft-tissue attachment dynamics
    bones[0]!.getWorldPosition(_wTmpD);
    if (stepDt > 0.0005) {
      hipsVelocity.copy(_wTmpD).sub(prevHipWorld).divideScalar(stepDt);
    } else {
      hipsVelocity.set(0, 0, 0);
    }
    prevHipWorld.copy(_wTmpD);
    lastBodyFrame = bodyFrame;
    adjustments?.positionPull();
    dressing?.draw();
    pad?.load(palmContact?.() ?? 0);
    // Leave an authored pose, another interaction or an explicit IK
    // owner in control. The bag's own reaching hand can ease into its grip.
    if (guideBagArm && bagProfile && wornBagMesh?.visible && bodyFrame.bodyLoop !== 'pose-static') {
      const left = bagProfile.hand === 'left';
      const targeted = left ? bodyFrame.armIkActiveL : bodyFrame.armIkActiveR;
      const ownReach = pal.handlingBag && hands && dressing?.active;
      if (!targeted || ownReach)
        guideBagArm((left ? hands?.leftWeight : hands?.rightWeight) ?? 0, root.matrixWorld.getMaxScaleOnAxis(), clearance.sleeveSpan(left));
    }

    // Anatomical ribcage & clavicle breathing synced to bodyController
    if (!bodyFrame.braceFit) fitChest(bodyFrame.breathWave);
    spellProps.update(bodyFrame.bodyLoop, bodyFrame.motionTime, bodyFrame.motionAmplitude);
    speciesController.update(stepDt, bodyFrame.motionTime, hipsVelocity, bodyFrame.bodyLoop, bodyFrame.motionAmplitude);
    geneticController.update(simTime);

    // The preview clock can jump when resuming. Only consume played ticks.
    if (onlyChew && dtSeconds > 0 && !oralPort.oralPose().engaged && !lastPropActive && headMesh.visible) {
      chewingSeconds = (chewingSeconds + stepDt) % (2 * biteSeconds(pal.gumChew));
    }
    const playedDt = dtSeconds > 0 ? stepDt : 0;
    const spitMl = saliva.advance(
      playedDt,
      pal.hydrationPct ?? 78,
      onlyChew || !!bubbleFilm || oralPoseInput.action === 'chew',
      lastOralRes?.visemeId === 'SWALLOW',
      spitBusy(),
    );
    syncExpressions(stepDt, simTime, bodyFrame);

    // Coordinated eyeball gaze, convergence, and live pupil dilation
    const conv = bodyFrame.eyes.convergence * 0.085;
    lEyeMesh.rotation.set(bodyFrame.eyes.gazePitch, bodyFrame.eyes.gazeYaw - conv, 0);
    rEyeMesh.rotation.set(bodyFrame.eyes.gazePitch, bodyFrame.eyes.gazeYaw + conv, 0);
    optics?.sync(lastBlinkL, lastBlinkR);
    const desiredPupil = 0.78 + bodyFrame.eyes.pupilDilation * 0.52;
    if (!paintedFace && Math.abs(desiredPupil - lastPupilScale) > 0.06 && typeof document !== 'undefined') {
      lastPupilScale = desiredPupil;
      for (const pack of eyePacks) {
        const eyeImg = (pack.map as THREE.CanvasTexture).image as HTMLCanvasElement | undefined;
        if (eyeImg && typeof eyeImg.getContext === 'function') {
          paintUniversalEyeCanvas(eyeImg, pack.colors, render, profile, desiredPupil, pal.faceArchetype, pack.pattern, pack.shape);
          pack.map.needsUpdate = true;
        }
      }
    }

    // Update circulatory / blood perfusion, muscles & cavity telemetry
    const oral = lastOralRes!;
    headBone.updateWorldMatrix(true, false);
    const tmjW = restWorldPositions[4]!.clone().add(ev.oralLandmarks.tmjPivot.clone().sub(headJoint));
    const hyoidW = bones[3]!.getWorldPosition(_wTmpA).clone();
    const palW = ev.oralLandmarks.palateApex.clone();
    const uvulaW = _wTmpB.set(0, ev.oralLandmarks.palateApex.y - 0.01, ev.oralLandmarks.oralRearCenter.z + 0.008);
    const phxW = _wTmpC.set(0, ev.oralLandmarks.neckLumen.yTop, ev.oralLandmarks.neckLumen.zCenter);
    const ep = oral.effectiveProp;
    const telemetry = physioEngine.step(stepDt, simTime, {
      boneNames: asset.meta.boneNames,
      exertionPct: stateBreathExertion,
      stressPct: pal.stressPct ?? 15,
      flushOverride: (animationTargets.physiology ?? modPhysiologyOverride)?.flushOverride ?? stateFlushOverride,
      heartRateOverrideBpm: (animationTargets.physiology ?? modPhysiologyOverride)?.heartRateBpm ?? stateHeartRateOverride,
      breathRateBpm: bodyFrame.breathRateBpm,
      breathPhase: bodyFrame.breathPhase,
      breathDepthScale: bodyFrame.breathDepth * ((animationTargets.physiology ?? modPhysiologyOverride)?.breathDepthScale ?? 1),
      expression: frameExpr,
      bodyAction: bodyFrame.bodyLoop,
      jawOpen: oral.effectiveJawOpen,
      lipOpen: oral.lipOpen,
      lipPurse: oral.lipPurse,
      cheekPuff: oral.cheekPuff,
      tongueOut: pal.oralState?.tongueOut ?? 0,
      throatExpansion: oral.throatExpansion,
      swallowActive: oral.hyoidLift > 0.35,
      blinkAmt: Math.max(bodyFrame.eyes.blinkL, bodyFrame.eyes.blinkR),
      browsUp: bodyFrame.faceOverrides.browsUp,
      armIkActiveR: bodyFrame.armIkActiveR,
      armIkActiveL: bodyFrame.armIkActiveL,
      gripLoadL: bodyFrame.gripLoadL,
      gripLoadR: bodyFrame.gripLoadR,
      propWidthMm: ep.kind !== 'none' ? ep.diameterMm : 0,
      propHeightMm: ep.kind !== 'none' ? ep.diameterMm * ep.aspectRatio : 0,
      propInsertionMm: ep.kind !== 'none' ? ep.insertionDepthMm : 0,
      visemeId: oral.visemeId,
      landmarks: {
        jawTmj: [tmjW.x, tmjW.y, tmjW.z],
        hyoid: [hyoidW.x, hyoidW.y, hyoidW.z],
        palateSoft: [palW.x, palW.y, palW.z],
        uvula: [uvulaW.x, uvulaW.y, uvulaW.z],
        pharynxLumen: [phxW.x, phxW.y, phxW.z],
      },
    });
    lastTelemetry = telemetry;

    // Live GPU blood perfusion, sweat/thermoregulation & arterial pulse shader modulation
    const flushLevel =
      exchangePlan.medium !== 'blood' || exchangePlan.pump === 'none'
        ? 0
        : Math.min(1, telemetry.circulatory.cheekFlush + (bodyFrame.flushBoost ?? 0));
    const perfUniformsNow = skinMat.userData.perfusionUniforms as SkinPerfusionUniforms | undefined;
    if (perfUniformsNow) {
      perfUniformsNow.uFlushStrength.value = flushLevel;
      perfUniformsNow.uPulseMod.value = exchangePlan.medium === 'blood' ? telemetry.circulatory.pulseWave : 0;
      const thermMode =
        (pal.thermoregulationMode as string | undefined) ||
        (pal.biology?.presetId !== 'biological-human' && pal.biology?.thermoregulationMode) ||
        (speciesCaps.synthetic
          ? 'synth-vent-mist'
          : bodyPlan.surfaceMedium === 'scales'
            ? 'ectothermic-basking'
            : bodyPlan.surfaceMedium === 'translucent-gel'
              ? 'slime-gel-sheen'
              : 'endothermic-sweat');
      const exertion01 = clamp(stateBreathExertion / 100, 0, 1);
      const customSweatPct = Number(pal.customAnatomy?.sweatPct ?? -1);
      const rawSweat01 =
        customSweatPct >= 0 && Number.isFinite(customSweatPct)
          ? clamp(customSweatPct / 100, 0, 1)
          : pal.sweat
            ? clamp(0.48 + exertion01 * 0.45, 0, 1)
            : clamp((exertion01 - 0.32) * 1.15 + flushLevel * 0.35, 0, 1);
      const sweat01 =
        thermMode === 'ectothermic-basking' ? rawSweat01 * 0.25 : thermMode === 'slime-gel-sheen' ? Math.max(0.55, rawSweat01) : rawSweat01;
      const modeFloat = thermMode === 'ectothermic-basking' ? 1 : thermMode === 'synth-vent-mist' ? 2 : thermMode === 'slime-gel-sheen' ? 3 : 0;
      if (perfUniformsNow.uSweatParams) {
        perfUniformsNow.uSweatParams.value.set(
          sweat01,
          thermMode === 'slime-gel-sheen' ? 1.45 : 1.0,
          clamp(0.18 + sweat01 * 0.65, 0.18, 0.85),
          modeFloat,
        );
      }
      if (sweat01 > 0.55 && thermMode !== 'ectothermic-basking' && simTime - lastSweatBeadAt > 1.8 && anatomicalAnchors.sternum) {
        lastSweatBeadAt = simTime;
        fluidSystem.depositSurfaceFluid({
          point: anatomicalAnchors.sternum,
          space: 'world',
          radiusMm: 16,
          wetness: clamp(sweat01 * 0.55, 0.15, 0.72),
          thickness: clamp((sweat01 - 0.45) * 0.5, 0, 0.45),
          profile: {
            id: thermMode === 'synth-vent-mist' ? 'coolant-mist' : 'sweat',
            colorHex: thermMode === 'synth-vent-mist' ? '#bdefff' : '#f4f8fc',
            opacity: thermMode === 'synth-vent-mist' ? 0.24 : 0.18,
            viscosity: thermMode === 'slime-gel-sheen' ? 0.65 : 0.22,
          },
        });
      }
    }
    internalOrgansController.update(simTime, telemetry.circulatory.pulseWave, bodyFrame.breathWave);

    // Distance LOD first, so its rebuild and any appendage re-sizing land in this frame's single flush.
    updateDistanceLod();
    syncAppendageCosts();
    // Surface regions: apply pending rebuilds (new regions, Anatomy Detail changes), then drive pose correctives.
    if (surfaceRegions) {
      // Leaving a draft: attachments apply the region changes they held back in this frame's update, so the skin is
      // planned once, after them (T-2554).
      if (surfaceRegions.dirty && !settlingDraft) surfaceRegions.flush();
      poseSignals = computePoseSignals(bonesByName, { gluteFullness01 });
      const infl = torsoMesh.morphTargetInfluences;
      if (infl && infl.length) {
        surfaceRegions.influencesFor(poseSignals, infl);
        panelTargets?.sync();
        const olInfl = torsoOutline?.morphTargetInfluences;
        if (olInfl) for (let i = 0; i < olInfl.length; i++) olInfl[i] = infl[i] ?? 0;
      }
    }
    reportAnatomyFrameTime(dtSeconds, elapsedSeconds);

    // Run attachments and every registered orifice independently on the same frame context.
    const modCtx = {
      dtSeconds: stepDt,
      elapsedSeconds: simTime,
      telemetry,
      bonesByName,
      palette: pal,
      exertionPct: stateBreathExertion,
      breathWave: bodyFrame.breathWave,
      flushStrength: flushLevel,
      hipsVelocity,
      poseSignals,
      bodyPlan,
      customAnatomy: liveCustomAnatomy,
      motionRhythm: liveMotionRhythm,
      motionIntensity: liveMotionIntensity,
      motionPhaseOffsetRad: liveMotionPhaseOffsetRad,
      setHandIkTarget: (side: 'left' | 'right', worldPos: THREE.Vector3 | null, handPose?: HandPoseId) => setHandIkTarget(side, worldPos, handPose),
      setLookAtTarget: (worldPos: THREE.Vector3 | null) => setLookAtTarget(worldPos),
      setPhysiologyOverride: (patch: Parameters<NonNullable<Rig3DModFrameContext['setPhysiologyOverride']>>[0]) => {
        modPhysiologyOverride = patch ? { ...patch } : null;
      },
    };
    attachmentsUpdating = true;
    for (const att of mountedAttachments) {
      try {
        att.update?.(modCtx);
      } catch (err) {
        // Isolate external mod runtime errors
        console.warn('[rig3d] attachment update error:', err);
      }
    }
    attachmentsUpdating = false;
    gesture.beforeSample();
    if (animation) {
      try {
        if (animation.frameScopedTargets) animationTargets.sample(animation, modCtx);
        else animation.apply?.(modCtx);
        root.updateMatrixWorld(true);
      } catch {
        // Isolate external mod animation errors
      }
    }
    gesture.apply();
    const modPulse = (animationTargets.physiology ?? modPhysiologyOverride)?.contractionPulse;
    if (modPulse !== undefined && portSystem) {
      const pVal = clamp(modPulse, 0, 1);
      for (const h of portSystem.list()) h.setTone({ contractionPulse01: pVal });
    }
    advanceSceneContacts(root, modCtx.elapsedSeconds);
    // Bound controllers solve inside the registry. Publish the posed
    // contacts first, so both registered and standalone ports see this frame.
    fingerEffectors.update(stepDt);
    // The pair coordinator commits staged contacts after checking both poses.
    // Keep the solver, mesh writes, springs and fluid clock in a single pass.
    if (deferSurfaces) deferSurfaces(finishSurfaces);
    else finishSurfaces();

    function finishSurfaces() {
      lastOrificeCoupling = orificeRegistry.update(modCtx);
      // Attachments and the auto Anatomy Detail step-down can dirty the regions after the flush at the top of the frame.
      // Rebuild now: otherwise a lazy regionVerts() would rebuild the torso in the middle of the skin contacts update,
      // after it has read the vertex count and port ranges.
      // Appendages registered this frame: plan for them (cost, refine hints) in the same flush, then bind them.
      if (skinAppendages?.list().some((h) => h.status === 'pending')) syncAppendageCosts(true);
      if (surfaceRegions?.dirty) surfaceRegions.flush();
      skinAppendages?.bindPending();
      settlingDraft = false;
      const tPorts = nowMs();
      portSystem?.update(stepDt);
      sceneObjects.update();
      // Soft tissue after the body is posed; skin contacts and rim tension after the ports wrote this frame.
      const tSoft = nowMs();
      // Solids that shape the skin push the springs through their skin contacts; the rest (and all of them when skin
      // contacts are off at this detail level) push the springs directly.
      const skinOn = !!skinContacts && detailPreset.maxSkinContacts > 0;
      softTissue?.setWorldColliders(activeSceneColliders().filter((c) => !skinOn || c.skin === false || c.shape.kind === 'plane'));
      softTissue?.update(stepDt);
      const tContacts = nowMs();
      updateColliderSkinContacts();
      skinContacts?.update(stepDt);
      const curSkinTouched = skinContacts?.touchedCount() ?? 0;
      portSystem?.afterContacts(poseSignals, curSkinTouched > 0 || prevSkinTouched > 0);
      prevSkinTouched = curSkinTouched;
      // Appendages welded to the skin (nipples, folds) ride the contacts and stay out of the solids.
      skinAppendages?.followContacts(skinOn ? skinContacts : null);
      pressure.follow(skinOn ? skinContacts : null);
      // Live wetness & dynamic fluid advection + port reservoir leak simulation.
      let maxWet01 = 0.28;
      const portTel: FluidSystemPortTelemetry[] = [];
      for (const def of orificeRegistry.getDefinitions()) {
        const ctrl = orificeRegistry.get(def.id);
        if (!ctrl) continue;
        const st = ctrl.getState();
        const w = clamp((st.wetness ?? 40) / 100, 0, 1);
        if (w > maxWet01) maxWet01 = w;
        const pm = ctrl.binding?.getMetrics?.() ?? ctrl.getMetrics();
        const sock = ctrl.getSocketWorld();
        // Gravity-lowest rim point: project world -Y onto tangent plane perpendicular to port axis.
        const lowDir = new THREE.Vector3(0, -1, 0).addScaledVector(sock.axis, sock.axis.y).normalize();
        if (lowDir.lengthSq() < 1e-4) lowDir.copy(sock.up).negate();
        const rimRadM = Math.max(0.002, pm.diameterMm * 0.5 * 0.001);
        const lowRim = sock.position.clone().addScaledVector(lowDir, rimRadM);
        portTel.push({
          id: ctrl.definition.id,
          openAreaMm2: (pm as { openAreaMm2?: number }).openAreaMm2 ?? Math.PI * (pm.diameterMm * 0.5) ** 2,
          diameterMm: pm.diameterMm,
          gapeResidualMm: (pm as { gapeResidualMm?: number }).gapeResidualMm ?? 0,
          contractionPulse01: Math.max(
            st.action === 'clench-pulse' ? 0.65 : 0,
            (animationTargets.physiology ?? modPhysiologyOverride)?.contractionPulse ?? 0,
          ),
          displacedVolumeMl: pm.depthMm > 1 ? Math.min(8, pm.depthMm * 0.06) : 0,
          rimWorld: sock.position,
          axisWorld: sock.axis,
          gravityLowestRimWorld: lowRim,
        });
      }
      setPortCanalWetness(portCanalMat, maxWet01);
      setSkinMaterialWetness(portCanalMat, maxWet01);
      setSkinMaterialWetness(externalMucosaMat, Math.max(0.25, maxWet01));
      if (bubbleFilm) {
        if (lastPropActive || oralPort.oralPose().engaged || !headMesh.visible) bubbleFilm.reset();
        else bubbleFilm.update(dtSeconds > 0 ? stepDt : 0);
      }
      if (spitMl > 0) {
        headBone.updateWorldMatrix(true, false);
        const axis = new THREE.Vector3(0, 0, 1).transformDirection(headBone.matrixWorld);
        const from = sampleMouthCenter().clone().applyMatrix4(headBone.matrixWorld).addScaledVector(axis, 0.004);
        const count = exaggeratedSpit ? 7 : 4;
        const radiusMm = Math.cbrt((spitMl * 1000 * 3) / (4 * Math.PI * count));
        fluidSystem.emitBallisticStream({
          originWorld: from,
          velocityWorld: axis.multiplyScalar(exaggeratedSpit ? 1.65 : 1.15),
          count,
          radiusMm: radiusMm * (exaggeratedSpit ? 1.4 : 1),
          firstStepSeconds: saliva.flightTime,
          profile: SALIVA_PROFILE,
        });
      }
      fluidSystem.step(playedDt, portTel);
      const tEnd = nowMs();
      frameStats.portsMs = tSoft - tPorts;
      frameStats.softTissueMs = tContacts - tSoft;
      frameStats.skinContactsMs = tEnd - tContacts;
      if (fabric.count && !discontinuity)
        fabric.update(dtSeconds > 0 ? stepDt : 0, garments.heldPanel, skirtPanel ? furnitureFit?.seatPlane : undefined);

      syncPiercings?.();
      timeStudioStage('elbow contour', bendArms.step);
      bionicController.update(simTime);
      equipment?.update(simTime, rolling, unavailable, bodyFrame.riding, bodyFrame.gaitPhase);
      if (updateBagContact) timeStudioStage('strap contact', updateBagContact);
      if (updateBagGrip && dressing?.active) timeStudioStage('band grip', updateBagGrip);
      // Read the final hand and arm pose for both the inspection layer
      // and the visible skeletal body, including contact and grip overrides.
      if (boneBody || activeLayer) ensureMatrixWorld(true);
      activeLayer?.update(telemetry.circulatory.pulseWave);
      if (boneBody) {
        oralRig.group.visible = false;
        boneBody.update(telemetry.circulatory.pulseWave);
      }
      if (tractPreview?.mesh.visible) tractPreview.update(sampleMouthCenter(), internalOrgansController.getOrganFillState());
      if (digestiveStudy?.mesh.visible) {
        ensureMatrixWorld();
        const current = digestiveStudy.outlet?.handle;
        if (current && (current.status !== 'ready' || current.vertexRange().radial !== digestiveStudy.extra)) {
          rigInspection({ interiorPortId: 'digestive-outlet-study' });
        }
        digestiveStudy?.update(sampleMouthCenter(), internalOrgansController.getOrganFillState());
      }
      if (debugOverlayGroup.visible) updateOverlayVisuals(telemetry);
      void _wTmpD;
    }
    shadeProxies.refresh();
    inkLines.refresh();
    syncInkMarks();
  };

  // Named skin sites (soft-body ids, chest/pelvis anchors, belly, sternum) plus a tangent offset, snapped to the skin.
  const resolveSkinSite = (site: string, offsetMm: { u?: number; v?: number } = {}): Rig3DSkinSite | null => {
    const base = skinSites.get(site);
    if (!base || !skinContacts) return null;
    const n = base.normal.clone().normalize();
    const up = Math.abs(n.y) > 0.92 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(up, n).normalize();
    const v = new THREE.Vector3().crossVectors(n, u).normalize();
    const target = base.point
      .clone()
      .addScaledVector(u, clamp(offsetMm.u ?? 0, -120, 120) * 0.001)
      .addScaledVector(v, clamp(offsetMm.v ?? 0, -120, 120) * 0.001);
    const snap = skinContacts.snapToSkin(target, 0.05);
    if (!snap) return null;
    // World position through the vertex's own skinning at the current pose.
    ensureMatrixWorld();
    const worldPoint = snap.point.clone();
    torsoMesh.applyBoneTransform(snap.index, worldPoint);
    worldPoint.applyMatrix4(torsoMesh.matrixWorld);
    const tip = snap.point.clone().addScaledVector(snap.normal, 0.01).applyMatrix4(torsoMesh.bindMatrix);
    const si = torsoGeo.getAttribute('skinIndex') as THREE.BufferAttribute;
    const sw = torsoGeo.getAttribute('skinWeight') as THREE.BufferAttribute;
    const m = new THREE.Matrix4();
    const acc = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(snap.index, k);
      if (w <= 0) continue;
      const bi = si.getComponent(snap.index, k);
      const bone = skeleton.bones[bi];
      if (!bone) continue;
      m.multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[bi]!);
      acc.addScaledVector(tmp.copy(tip).applyMatrix4(m), w);
    }
    const worldNormal = acc.sub(worldPoint).normalize();
    return { modelPoint: snap.point, modelNormal: snap.normal, worldPoint, worldNormal };
  };

  function getJointWorldPositions(): JointWorldMap {
    ensureMatrixWorld();
    const out: JointWorldMap = {};
    const wp = (boneIdx: number) => bones[boneIdx]!.getWorldPosition(new THREE.Vector3());

    out.neck = wp(3);
    out.head = wp(4);
    out.rShoulder = wp(10);
    out.rElbow = wp(11);
    out.rWrist = wp(12);
    out.lShoulder = wp(6);
    out.lElbow = wp(7);
    out.lWrist = wp(8);
    out.lHip = wp(13);
    out.rHip = wp(16);
    if (!topologyMetrics.hideBipedalLegs) {
      out.lKnee = wp(14);
      out.rKnee = wp(17);
    }
    if (leftFoot) out.lAnkle = wp(15);
    if (rightFoot) out.rAnkle = wp(18);
    if (hasResidual) {
      if (pal.leftForearm === 'residual') delete out.lWrist;
      if (pal.rightForearm === 'residual') delete out.rWrist;
    }

    const wHeadQ = bones[4]!.getWorldQuaternion(new THREE.Quaternion());
    const noseLocal = new THREE.Vector3(0, ev.eyeCenterL.y - headJoint.y - 0.025, 0.112).applyQuaternion(wHeadQ);
    out.nose = out.head.clone().add(noseLocal);
    out.lEye = lEyeMesh.getWorldPosition(new THREE.Vector3());
    out.rEye = rEyeMesh.getWorldPosition(new THREE.Vector3());
    const earOffset = headRx * 0.96;
    out.lEar = out.head.clone().add(new THREE.Vector3(earOffset, ev.eyeCenterL.y - headJoint.y - 0.005, -0.01).applyQuaternion(wHeadQ));
    out.rEar = out.head.clone().add(new THREE.Vector3(-earOffset, ev.eyeCenterR.y - headJoint.y - 0.005, -0.01).applyQuaternion(wHeadQ));

    return out as Partial<Record<HumanoidJointKey, THREE.Vector3>>;
  }

  // Camera framing reads this every frame: a mesh's box is recomputed only when its positions changed (T-2554).
  const boxVersion = new WeakMap<THREE.BufferGeometry, { attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute; version: number }>();
  const worldBox = new THREE.Box3();
  const getBoundingMetrics = () => {
    ensureMatrixWorld();
    const minY = 0;
    const crownWorld = new THREE.Vector3(0, maxHy + 0.02, 0).applyMatrix4(headBone.matrixWorld);
    let maxY = Math.max(crownWorld.y, 0.5);
    headBone.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.visible && obj.geometry && !obj.userData.isNonStructural) {
        const g = obj.geometry as THREE.BufferGeometry;
        const attr = g.getAttribute('position');
        const seen = boxVersion.get(g);
        if (!g.boundingBox || !attr || !seen || seen.attr !== attr || seen.version !== (attr as THREE.BufferAttribute).version) {
          g.computeBoundingBox();
          if (attr) boxVersion.set(g, { attr, version: (attr as THREE.BufferAttribute).version });
        }
        if (g.boundingBox) {
          const b = worldBox.copy(g.boundingBox).applyMatrix4(obj.matrixWorld);
          if (b.max.y > maxY) maxY = b.max.y;
        }
      }
    });
    const height = Math.max(0.4, maxY - minY);
    return {
      minY,
      maxY,
      centerY: minY + height * 0.5,
      height,
    };
  };

  const setExpression = (expr: string) => {
    activeExpr = expr;
    lastStateSig = '';
    syncExpressions(0, simTime, lastBodyFrame);
    if (lastPose && !explicitBodyLoopSet) applyPose(lastPose);
  };

  const setOralState = (state: Partial<OralAnimationInput>) => {
    if (state.action && state.action !== 'rest' && state.action !== 'auto' && state.action !== 'insert-cylinder') {
      mouthController.setState({ enabled: false });
      mouthPropOverrideActive = false;
      if (mouthControllerActive) oralRig.setOralState(oralPoseInput);
      mouthControllerActive = false;
    }
    rememberOralPose(state);
    oralRig.setOralState(state);
    lastStateSig = '';
    syncExpressions(0.05, simTime, lastBodyFrame);
  };

  const setAnimationState = (next: Partial<FullAnimationInput>) => {
    if (next.bodyLoop !== undefined) {
      explicitBodyLoopSet = true;
      rolling = next.bodyLoop === 'walk' || next.bodyLoop === 'run' || next.bodyLoop === 'jog';
    }
    if (next.breathing?.exertionPct !== undefined) stateBreathExertion = next.breathing.exertionPct;
    if (next.physiology?.heartRateBpm !== undefined) stateHeartRateOverride = next.physiology.heartRateBpm;
    if (next.physiology?.flushOverride !== undefined) stateFlushOverride = next.physiology.flushOverride;
    if (next.activeModAnimationId !== undefined) activeModAnimId = next.activeModAnimationId ?? null;
    if (next.motionRhythm !== undefined) liveMotionRhythm = clamp(next.motionRhythm, 0.25, 3.0);
    if (next.motionIntensity !== undefined) liveMotionIntensity = clamp(next.motionIntensity, 0.25, 2.0);
    if (next.motionPhaseOffsetRad !== undefined && Number.isFinite(next.motionPhaseOffsetRad)) {
      liveMotionPhaseOffsetRad = next.motionPhaseOffsetRad;
    }
    bodyController.setAnimationState(next);
    if (next.oral) {
      rememberOralPose(next.oral);
      oralRig.setOralState(next.oral);
      lastStateSig = '';
    }
  };

  const repaintSkin = (nextPal: RigPalette) => {
    repaintUniversalSkinTextures(
      { albedoMap: skinTexPack.albedoMap, roughnessMap: skinTexPack.roughnessMap },
      { fittedLiner: true, pal: nextPal, ramps, render, exprOverride: activeExpr, paintedFace: paintsFace, inspectingMouth },
      asset.landmarks,
      profile,
    );
  };

  const setMakeup = (config: MakeupConfig) => {
    activeMakeup = config;
    const nextPal: RigPalette = { ...pal, makeupStyle: config.style ?? pal.makeupStyle, makeupConfig: activeMakeup };
    liner.repaint(nextPal);
    if (paintedFace) {
      liner.uniforms.uLidInk.value.w = 0;
      paintedFace.setPalette({ ...nextPal, makeupConfig: resolveMakeupConfig(nextPal, ramps) });
    }
    repaintSkin(nextPal);
  };

  const setPlayback = (opts: RigPlaybackOptions) => {
    if (opts.paused !== undefined) playbackPaused = opts.paused;
    if (opts.speed !== undefined) playbackSpeed = clamp(opts.speed, 0.1, 4);
  };

  const setDebugOverlay = (opts: RigDebugOverlayOptions) => {
    if (opts.anatomyLayer && layerSelection !== opts.anatomyLayer) {
      layerSelection = opts.anatomyLayer;
      syncAnatomyLayer();
    }
    if (opts.showBones !== undefined) bonesOverlayGroup.visible = opts.showBones;
    if (opts.showMuscles !== undefined) musclesOverlayGroup.visible = opts.showMuscles;
    if (opts.wireframe !== undefined) skinMat.wireframe = opts.wireframe;
    debugOverlayGroup.visible = bonesOverlayGroup.visible || musclesOverlayGroup.visible;
    if (debugOverlayGroup.visible && lastTelemetry) updateOverlayVisuals(lastTelemetry);
  };

  const getOralDebugMetrics = () => oralRig.getDebugMetrics();
  const getAnatomyTelemetry = () => lastTelemetry;
  const getOrifices = () => orificeRegistry.getDefinitions();
  const setOrificeState = (id: string, state: Partial<Rig3DOrificeInput>) => orificeRegistry.setState(id, state);
  const setAllOrifices = (map: Record<string, Partial<Rig3DOrificeInput>>) => orificeRegistry.setAll(map);
  const resetAllOrifices = () => {
    saliva.cancel();
    releasePortScene(root);
    orificeRegistry.resetAll();
    mouthPropOverrideActive = false;
    mouthControllerActive = false;
    Object.assign(oralPoseInput, { action: 'auto', jawOpen: -1, lipOpen: -1, lipPurse: 0, prop: { kind: 'none' } });
    oralRig.setOralState(oralPoseInput);
    lastStateSig = '';
  };
  const getOrificeState = (id: string) => orificeRegistry.getState(id);
  const getOrificeMetrics = (id?: string) => orificeRegistry.getMetrics(id);
  const getInteractionSockets = () => {
    const sockets = computeInteractionSockets(bonesByName, anatomicalAnchors, root, headJoint);
    if (hasResidual) {
      if (pal.leftForearm === 'residual') sockets.lHandGrip.available = sockets.lFingerTipIndex.available = false;
      if (pal.rightForearm === 'residual') sockets.rHandGrip.available = sockets.rFingerTipIndex.available = false;
    }
    if (!leftFoot) sockets.lFootSole.available = false;
    if (!rightFoot) sockets.rFootSole.available = false;
    return sockets;
  };
  const setLookAtTarget = (worldPos: THREE.Vector3 | null) => {
    lookAtTargetWorld = worldPos ? worldPos.clone() : null;
  };
  const setHandIkTarget = (side: 'left' | 'right', worldPos: THREE.Vector3 | null, handPose?: HandPoseId) => {
    if (worldPos && !hasHand(pal, side)) return;
    if (side === 'left') {
      leftHandIkTargetWorld = worldPos ? worldPos.clone() : null;
      leftHandIkPose = handPose;
    } else {
      rightHandIkTargetWorld = worldPos ? worldPos.clone() : null;
      rightHandIkPose = handPose;
    }
  };
  const attachPropToSocket = (socket: InteractionSocketId, object: THREE.Object3D) => {
    const parentBone =
      socket === 'lHandGrip' || socket === 'lFingerTipIndex'
        ? bonesByName.lHand
        : socket === 'rHandGrip' || socket === 'rFingerTipIndex'
          ? bonesByName.rHand
          : socket === 'headCenter' ||
              socket === 'eyesCenter' ||
              socket === 'mouthContact' ||
              socket === 'forehead' ||
              socket === 'cheekL' ||
              socket === 'cheekR'
            ? bonesByName.head
            : socket === 'neck'
              ? bonesByName.neck
              : socket === 'chestCenter' || socket === 'sternum' || socket === 'backCenter'
                ? bonesByName.chest
                : socket === 'hipsRoot' || socket === 'seatContact' || socket === 'pelvisAnterior'
                  ? bonesByName.hips
                  : root;
    const targetParent = parentBone ?? root;
    const sockets = getInteractionSockets();
    const sock = sockets[socket];
    if (sock?.available === false) return () => {};
    targetParent.updateMatrixWorld(true);
    const localPos = sock ? targetParent.worldToLocal(sock.position.clone()) : new THREE.Vector3();
    object.position.copy(localPos);
    targetParent.add(object);
    return () => {
      targetParent.remove(object);
    };
  };

  const _visHeadPos = new THREE.Vector3();
  const _visCamPos = new THREE.Vector3();
  const _visHeadQuat = new THREE.Quaternion();
  const _visHeadFwd = new THREE.Vector3();
  const _visToCam = new THREE.Vector3();

  const _lodChest = new THREE.Vector3();
  const _lodCam = new THREE.Vector3();
  const updateVisibility = (camera?: THREE.Camera) => {
    if (camera) {
      // Distance LOD reads the camera's distance to the chest (applied at the start of the next update).
      torsoMesh.updateWorldMatrix(true, false);
      _lodChest.copy(anatomicalAnchors.chestL).add(anatomicalAnchors.chestR).multiplyScalar(0.5).applyMatrix4(torsoMesh.matrixWorld);
      viewDistanceM = camera.getWorldPosition(_lodCam).distanceTo(_lodChest);
    }
    if (optics) optics.group.visible = headVisible && headMesh.visible;
    if (!headVisible || !headMesh.visible) {
      lEyeMesh.visible = rEyeMesh.visible = lashMesh.visible = oralRig.group.visible = false;
      return;
    }
    if (!camera) {
      lEyeMesh.visible = rEyeMesh.visible = lashMesh.visible = !hideEyeMeshes;
      oralRig.group.visible = lastOralVisible;
      return;
    }
    headBone.updateWorldMatrix(true, false);
    headBone.getWorldPosition(_visHeadPos);
    headBone.getWorldQuaternion(_visHeadQuat);
    camera.getWorldPosition(_visCamPos);
    _visHeadFwd.set(0, 0, 1).applyQuaternion(_visHeadQuat).normalize();
    _visToCam.subVectors(_visCamPos, _visHeadPos).normalize();
    const isBackFacing = _visHeadFwd.dot(_visToCam) < -0.65;
    oralRig.group.visible = (inspectingMouth || !isBackFacing) && lastOralVisible;
    if (optics) optics.group.visible = !isBackFacing;
    lEyeMesh.visible = !hideEyeMeshes && !isBackFacing && lastBlinkL < 0.94;
    rEyeMesh.visible = !hideEyeMeshes && !isBackFacing && lastBlinkR < 0.94;
    lashMesh.visible = !hideEyeMeshes && !isBackFacing;
  };

  const releaseAttachments = () => {
    for (const att of mountedAttachments) {
      try {
        att.dispose?.();
      } catch {
        // Ignore mod cleanup errors
      }
    }
    releasePortScene(root, true);
    exportedColliderProviders.clear();
    sceneObjects.dispose();
    orificeRegistry.dispose();
    releaseEndpoint?.();
    fingerEffectors.dispose();
    skinContacts?.dispose();
    skinContacts = null;
    for (const h of ownedSoftBodies) h.dispose();
    ownedSoftBodies.clear();
    skinAppendages?.dispose();
    skinAppendages = null;
    sceneColliders.clear();
    softTissue?.dispose();
    softTissue = null;
  };
  const dispose = () => {
    if (disposed) return;
    restoreElbows();
    disposed = true;
    inkMarks?.dispose();
    paintedFace?.dispose();
    // Release the exact attributes the renderer uploaded before contact
    // cleanup removes skinStretch or the region planner restores pristine data.
    torsoGeo.dispose();
    dressing?.dispose();
    adjustments?.dispose();
    garments.dispose();
    pressure.dispose();
    fabric.dispose();
    // Shutdown restores the original weights. Avoid repainting every target
    // as each attachment unregisters its bodies on the way out.
    if (softTissue) softTissue.batch(releaseAttachments);
    else releaseAttachments();
    bodyHairController?.dispose();
    bodyHairController = null;
    portSystem?.dispose();
    portSystem = null;
    for (const id of ownedObjectProfiles) unregisterRig3DObjectProfile(id);
    ownedObjectProfiles.clear();
    offAnatomyDetail();
    offTorsoRebuilt();
    offPortOutlineMask();
    unregisterActorBridge();
    bubbleFilm?.dispose();
    fluidSystem.dispose();
    torsoDeformers.clear();
    // Consumers may retain the attributes after disposal. Restore the
    // undeformed buffers once, without re-running solvers on a retired rig.
    torsoPosition.array.set(torsoBasePos);
    torsoGeo.getAttribute('normal').array.set(torsoBaseNrm);
    computeGeometryBounds(torsoGeo);
    surfaceRegions?.dispose();
    surfaceRegions = null;
    tractPreview?.dispose();
    digestiveStudy?.dispose();
    optics?.dispose();
    oralRig.dispose();
    spellProps.dispose();
    speciesController.dispose();
    equipment?.dispose();
    bionicController.dispose();
    geneticController.dispose();
    activeLayer?.dispose();
    boneBody?.dispose();
    internalOrgansController.dispose();
    skeleton.dispose();
    for (const g of new Set(geometries)) if (g !== torsoGeo) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  // Fit audit: whether a region's centre disc rises above, follows or caves below the skin round it, as drawn (T-2547).
  const bulgeOf = (regionId: string, options: SurfaceBulgeOptions) => {
    const frame = surfaceRegions?.regionFrame(regionId);
    const verts = surfaceRegions?.regionVertices(regionId);
    const posAttr = torsoGeo.getAttribute('position');
    const nrmAttr = torsoGeo.getAttribute('normal');
    if (!frame || !verts?.length || !posAttr) return null;
    const pos = posAttr.array as ArrayLike<number>;
    // The frame is on the rest shape: its centre is the region vertex nearest it there, wherever deformers moved it.
    const rest = torsoBasePos.length === pos.length ? torsoBasePos : pos;
    const o = frame.origin;
    let best = -1;
    let bestD = Infinity;
    for (const k of verts) {
      const d = (rest[k * 3]! - o.x) ** 2 + (rest[k * 3 + 1]! - o.y) ** 2 + (rest[k * 3 + 2]! - o.z) ** 2;
      if (d < bestD) ((bestD = d), (best = k));
    }
    const center = { x: pos[best * 3]!, y: pos[best * 3 + 1]!, z: pos[best * 3 + 2]! };
    // Normal: the mean skin normal within 6 mm of that centre (falls back to the frame's).
    const normal = { x: 0, y: 0, z: 0 };
    if (nrmAttr) {
      const nrm = nrmAttr.array as ArrayLike<number>;
      for (const k of verts) {
        const d = (pos[k * 3]! - center.x) ** 2 + (pos[k * 3 + 1]! - center.y) ** 2 + (pos[k * 3 + 2]! - center.z) ** 2;
        if (d > 0.006 ** 2) continue;
        normal.x += nrm[k * 3]!;
        normal.y += nrm[k * 3 + 1]!;
        normal.z += nrm[k * 3 + 2]!;
      }
    }
    if (Math.hypot(normal.x, normal.y, normal.z) < 1e-9) Object.assign(normal, { x: frame.normal.x, y: frame.normal.y, z: frame.normal.z });
    return inspectSurfaceBulge(pos, nrmAttr ? (nrmAttr.array as ArrayLike<number>) : null, center, normal, options);
  };

  const applyLiveCustomAnatomy = (next: Record<string, string | boolean | number> | undefined): boolean => {
    const a = liveCustomAnatomy ?? {};
    const b = next ?? {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (a[k] === b[k]) continue;
      // Base builds the body from these (glute fullness shapes the hips and the cleft region).
      if (BASE_BUILT_CUSTOM_KEYS.has(k) || !liveCustomKeys.has(k)) return false;
    }
    liveCustomAnatomy = next;
    return true;
  };
  // Live chest-size preview (T-2554): the torso takes Δweight × the chest-size morph, as a plain (not pointwise)
  // deformer, so nothing re-plans while the slider moves. The stage rebuilds the rig once the slider is let go.
  let previewBody: EvaluatedUniversalHuman | undefined;
  let normalScratch: Float32Array | undefined;
  const directions = new Map<string, Float32Array>();
  const direction = (name: string) => {
    if (!directions.has(name)) directions.set(name, bodyMorphDirection(ev, name)!);
    return directions.get(name)!;
  };
  const previewPalette = (next: RigPalette): boolean => {
    // Compare like with like: the rig was built from the style-shaped palette.
    if (shapeProportions) next = styledProportions(next, profile);
    if ((next.garmentEasePct ?? 0) !== currentEase || (next.garmentDrapePct ?? 0) !== currentDrape) return false;
    const a = pal as unknown as Record<string, unknown>;
    const b = next as unknown as Record<string, unknown>;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (k === 'garmentEasePct' || k === 'garmentDrapePct' || PREVIEW_PALETTE_KEYS.has(k) || a[k] === b[k]) continue;
      if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return false;
    }
    if (isBasewear && needsTop(next) !== wearTop) return false;
    if (!applyLiveCustomAnatomy(next.customAnatomy)) return false;
    if (next.bodyHair) {
      pal.bodyHair = next.bodyHair;
      bodyHairController?.update({
        bodyHair: next.bodyHair,
        hairHex: ramps.hair.deepShade,
        dressState,
        topStyle: next.topStyle,
        bottomStyle: next.bottomStyle,
        tier: detailPreset.bodyHairTier,
      });
    }
    const weights = resolveMorphWeights(next, render, profile);
    const change = (name: string) => (weights[name] ?? 0) - (builtWeights[name] ?? 0);
    const dw = change(CHEST_SIZE_MORPH);
    const shifts = torsoAxes.filter(([name]) => change(name) !== 0);
    const restoring = dw === 0 && !shifts.length;
    garments.cancel();
    if (fabric.count) fabric.reset();
    dressing?.cancel();
    adjustments?.beforeFit();
    // The skin delta alone misses the change in the support normal and
    // bridge. Refit from the previewed welded surface with the original
    // cut and binding. Scratch buffers are private to this rig and reused.
    if (!restoring && previewRefitters.length) {
      previewBody ??= { ...ev, bodyPos: ev.bodyPos.slice(), bodyNormals: ev.bodyNormals.slice() };
      const arr = previewBody.bodyPos;
      arr.set(ev.bodyPos);
      if (dw) {
        const cup = direction(CHEST_SIZE_MORPH);
        for (let i = 0; i < arr.length; i++) arr[i]! += dw * cup[i]!;
      }
      for (const [name, axis] of shifts) {
        const delta = direction(name),
          scale = change(name);
        for (let i: number = axis; i < arr.length; i += 3) arr[i]! += scale * delta[i]!;
      }
      const region = fitRegion(ev.asset, shifts.every(([name]) => name === 'chest_compression') ? chestFields : torsoFields);
      normalScratch ??= new Float32Array(arr.length);
      computeSmoothNormals(arr, region.skinFaces, previewBody.bodyNormals, {
        rows: region.skinRows,
        baseline: ev.bodyNormals,
        scratch: normalScratch,
      });
      garmentSupport(previewBody, { region, rest: ev });
    }
    for (const refit of previewRefitters) refit(restoring ? undefined : previewBody);
    adjustments?.afterFit();
    if (restoring) {
      if (torsoDeformers.has(CHEST_SIZE_PREVIEW_DEFORMER)) removeTorsoDeformation(CHEST_SIZE_PREVIEW_DEFORMER);
      return true;
    }
    deformTorsoVertices(CHEST_SIZE_PREVIEW_DEFORMER, (pos, _base, count) => {
      const dir = torsoGeo.getAttribute(CHEST_SIZE_PREVIEW_ATTR) as THREE.BufferAttribute | undefined;
      if (!dir || dir.count < count) return;
      const d = dir.array as Float32Array;
      if (dw) for (let i = 0; i < count * 3; i++) pos[i] = pos[i]! + dw * d[i]!;
      for (const field of shifts) {
        const [name, axis] = field;
        // A slider only needs its own delta. Interpolate once per topology
        // instead of uploading five unused attributes on every rig.
        let attr = previewScalars.get(field);
        if (!attr && surfaceRegions) {
          const delta = direction(name);
          attr = surfaceRegions.refineScalar(Float32Array.from(ev.asset.torsoSrc, (i) => delta[i * 3 + axis]!));
          previewScalars.set(field, attr);
        }
        const scale = change(name);
        if (attr) for (let i = 0; i < count; i++) pos[3 * i + axis]! += scale * attr[i]!;
      }
    });
    return true;
  };
  if (boneBody) {
    headMesh.visible = torsoMesh.visible = lashMesh.visible = lEyeMesh.visible = rEyeMesh.visible = oralRig.group.visible = false;
    hairSlots.root.visible = false;
    if (headOutline) headOutline.visible = false;
    if (torsoOutline) torsoOutline.visible = false;
    // Bare bones applies to the skeletal rig's wardrobe in every view.
    // These garments are mounted on the same hidden body as the outfit.
    if (pal.boneWardrobe === 'bones') {
      for (const gObj of garmentMeshes) gObj.visible = false;
    }
    boneBody.move(0);
    root.updateMatrixWorld(true);
    boneBody.update(0);
  }
  const rigInspection: NonNullable<Rig3DInstance['setInspectionVisibility']> = (opts) => {
    const id = opts.interiorPortId;
    const visible = !!digestiveStudy?.mesh.visible;
    const through = id === 'digestive-outlet-study';
    const handle =
      through && isUncensoredAdult && allowAdultContent
        ? portSystem?.list().find((h) => h.spec.digestiveOutlet && h.adultOnly && h.spec.canal.closedEnd && h.status === 'ready')
        : undefined;
    const port = handle && getInspectionPort(handle.id);
    const outlet = handle && port?.adultOnly ? { handle, port, skin: torsoMesh } : undefined;
    if (id !== undefined) {
      const study = (id === 'digestive-study' || !!outlet) && !skeletal && !!getPortBinding('mouth');
      const wasInspecting = inspectingMouth;
      inspectingMouth = id === 'mouth' || study;
      if (paintedFace?.mouthOffset && wasInspecting !== inspectingMouth) {
        paintedFace.setInspection(inspectingMouth);
        repaintSkin(activeMakeup ? { ...pal, makeupStyle: activeMakeup.style ?? pal.makeupStyle, makeupConfig: activeMakeup } : pal);
      }
      if (paintedFace) oralRig.group.userData.skipInteriorInk = !inspectingMouth;
      // Inspection shows the anatomical mouth at once, not from the next frame.
      oralRig.drawnMouth?.update(!inspectingMouth);
      // Give the return path the same radial clearance as a camera entering
      // from the other end. The mouth and digestive study are passive.
      const channel = 'inspection:distal-scope';
      const old = digestiveStudy?.outlet?.handle;
      if (old && old !== outlet?.handle && old.status === 'ready') old.setContacts([], channel);
      if (study && outlet) {
        outlet.handle.setContacts(
          [
            {
              id: channel,
              kind: 'finger',
              depthMm: outlet.port.canalLengthMm(),
              radiusMm: SCOPE_RADIUS_MM,
              radialOnly: true,
              adultOnly: true,
            },
          ],
          channel,
        );
      }
      if (study && (old !== outlet?.handle || digestiveStudy?.extra !== (outlet?.handle.vertexRange().radial ?? 1))) {
        digestiveStudy?.dispose();
        digestiveStudy = createDigestiveStudy(
          oralRig,
          hipsBone,
          bonesByName.spine!,
          bonesByName.chest!,
          ev.scaleXZ,
          ev.scaleY,
          abdominalType === 'processor',
          hipBase.y - pelvisPostSurf.y,
          outlet,
        );
      }
      if (digestiveStudy) {
        digestiveStudy.mesh.visible = study;
        if (study) digestiveStudy.update(sampleMouthCenter(), internalOrgansController.getOrganFillState());
      }
      mouthCavityMat.visible = !inspectingMouth && !gelSurface;
    }
    portSystem?.setInspectionState({
      ...opts,
      interiorPortId: outlet?.handle.id ?? id,
      continuationId: id === undefined ? undefined : (outlet?.handle.id ?? null),
    });
    const view = !!opts.xray && !id;
    if (view !== layerView || layerCut !== !!opts.cutaway || visible !== !!digestiveStudy?.mesh.visible) {
      layerView = view;
      layerCut = !!opts.cutaway;
      syncAnatomyLayer();
    }
  };
  shadeProxies.refresh();
  inkLines.refresh();
  syncInkMarks();
  return {
    kind: 'procedural',
    paintedFace,
    garments,
    fabricPaused: () => playbackPaused,
    fabric,
    get adjustments() {
      return dressing?.stowed ? undefined : adjustments;
    },
    syncJacket(next, values) {
      // A provider can depend on the resolved layer graph at mount time.
      if (disposed || !dressing || !adjustments || rig3DAttachmentHooksOf({ actorAge }).length || rig3DAnimationHooksOf({ actorAge }).length)
        return false;
      dressing.setStowed(next);
      return adjustments.set(values);
    },
    dressing,
    beginDressing(fromFloor, finish) {
      if (!dressing || disposed) throw Error('Select a fitted jacket.');
      dressing.start(occupiedHands(), fromFloor, finish);
    },
    beginGarmentAction(key, to, finish) {
      if (dressing?.stowed) throw Error('Put the jacket on first.');
      dressing?.cancel();
      if (!adjustments || disposed) throw Error('Select a compatible top.');
      adjustments.start(key, to, occupiedHands(), finish);
    },
    get adultContactsAllowed() {
      return adultAccess();
    },
    root,
    applyPose,
    setExpression,
    setOralState,
    setAnimationState,
    setMakeup,
    setPlayback,
    setDebugOverlay,
    setLookAtTarget,
    tentacleRadius: speciesController.tentacleRadius,
    greetWithTentacle: speciesController.greet,
    setHandIkTarget,
    attachPropToSocket,
    getPosedSoleY,
    setFurnitureSupport: furnitureFit
      ? (next, immediate, changeOfFrame) => {
          if (changeOfFrame) bodyController.rebasePose(changeOfFrame);
          if (
            !immediate &&
            furnitureFit.anchor?.bodyLoop === 'seated' &&
            (furnitureFit.anchor.handTarget ? !next?.handTarget : furnitureFit.anchor.seatHeightM !== next?.seatHeightM)
          )
            bodyController.rememberArms();
          furnitureFit.set(next, immediate);
        }
      : undefined,
    getStageContacts: speciesController.stageContacts,
    getSolePlane: () => (footwear?.visible ? (footwear.geometry.boundingBox?.min.y ?? 0) : 0),
    getBraceFit: () => lastBodyFrame?.braceFit,
    getInteractionSockets,
    getOralDebugMetrics,
    getSaliva: () => saliva.read(spitBusy()),
    requestSpit: () => saliva.request(spitBusy()),
    getAnatomyTelemetry,
    getOrifices,
    setOrificeState,
    setAllOrifices,
    resetAllOrifices,
    getOrificeState,
    getOrificeMetrics,
    getPoseSignals: () => ({ ...poseSignals }),
    registerSurfaceRegion,
    registerPort,
    getPorts: () => portSystem?.list() ?? [],
    getInspectionPort,
    getPortMetrics: (id: string) => {
      const p = getPortBinding(id);
      return p ? { ...p.getMetrics() } : null;
    },
    setPortFingers: (source, spec, owner) => fingerEffectors.set(source, spec, owner),
    getPortFingers: () => fingerEffectors.status(),
    getSceneShapes: () => {
      const shapes = new Map<string, NonNullable<ReturnType<typeof normalizeObjectShapeSpec>>>();
      for (const attachment of mountedAttachments)
        for (const input of attachment.sceneShapes ?? []) {
          const shape = normalizeObjectShapeSpec(input);
          if (!shape || shapes.has(shape.id) || (shape.adultOnly && (!isUncensoredAdult || !isAdultHooksAllowed(actorAge)))) continue;
          shapes.set(shape.id, shape);
        }
      return [...shapes.values()];
    },
    getObjectProfiles: () => rig3DObjectProfilesOf({ includeAdult: allowAdultContent }),
    getSoftBodies: () => softTissue?.list() ?? [],
    inspectMeshQuality: (regionId?: string) => {
      if (!torsoGeo.getAttribute('position')) return null;
      const vertices = regionId ? (surfaceRegions?.regionVertices(regionId) ?? null) : null;
      if (regionId && !vertices) return null;
      // Skin only: stage triangles (port canals) follow the skin triangles and are drawn inside the body.
      const skin = surfaceRegions?.skinTriangleCount ?? (torsoGeo.index ? torsoGeo.index.count / 3 : 0);
      const triangleRange = { start: 0, count: skin };
      // Skin under an appendage's root is hidden by it: counted apart, not as a fault (hint radius = root + 3 mm). The
      // roots are placed on the rest shape, before the torso deformers.
      const covered = (skinAppendages?.refineHints(true) ?? []).map((h) => ({ point: h.point, radiusMm: Math.max(0, h.radiusMm - 3) }));
      const coverPositions = torsoBasePos.length === (torsoGeo.getAttribute('position')?.count ?? 0) * 3 ? torsoBasePos : undefined;
      const report = inspectMeshQuality(torsoGeo, { vertices, triangleRange, covered, coverPositions });
      if (!regionId && surfaceRegions) {
        report.regions = {};
        for (const id of surfaceRegions.regionIds()) {
          const verts = surfaceRegions.regionVertices(id);
          if (!verts?.length) continue;
          const r = inspectMeshQuality(torsoGeo, { vertices: verts, triangleRange, covered, coverPositions });
          const audit = surfaceRegions.regionSpec(id)?.auditBulge;
          if (audit) r.bulgeOptions = { ...audit };
          if (audit) r.bulge = bulgeOf(id, { ...audit, profileStepMm: 1.5, profileToMm: 3 * audit.innerMm });
          report.regions[id] = r;
        }
      }
      return report;
    },
    inspectSurfaceBulge: (regionId: string, options: SurfaceBulgeOptions) => bulgeOf(regionId, options),
    setSoftTissueSettings: (patch) => softTissue?.setSettings(patch),
    getSoftTissueSettings: () =>
      softTissue?.getSettings() ?? {
        secondaryMotion: false,
        jigglePct: { chest: 0, glutes: 0, belly: 0, thighs: 0, other: 0 },
        firmness: { chest: 1, glutes: 1, belly: 1, thighs: 1, other: 1 },
      },
    setInspectionVisibility: rigInspection,
    getPortCullingStats: () => portSystem?.getCullingStats() ?? { totalPorts: 0, activeCanals: 0, culledCanals: 0, savedTriangles: 0 },
    addSkinContact: (contact) => skinContacts?.add(contact) ?? false,
    setSceneColliders: (source: string, colliders: readonly Rig3DSceneCollider[]) => {
      const key = String(source).slice(0, 60);
      const valid: Rig3DSceneCollider[] = [];
      for (const c of colliders ?? []) {
        const shape = normalizeColliderShape(c?.shape);
        // Any 16-number matrix (an add-on may bundle its own three.js, so no instanceof).
        const el = (c?.matrixWorld as { elements?: ArrayLike<number> } | undefined)?.elements;
        if (!shape || !el || el.length !== 16 || !Array.from(el).every(Number.isFinite) || typeof c.id !== 'string') continue;
        if (c.adultOnly && !allowAdultContent) continue;
        valid.push({ ...c, id: `${key}:${c.id.slice(0, 60)}`, shape, matrixWorld: new THREE.Matrix4().fromArray(Array.from(el)) });
      }
      if (valid.length) sceneColliders.set(key, valid);
      else sceneColliders.delete(key);
    },
    getSceneColliders: () => activeSceneColliders().map((c) => ({ ...c, matrixWorld: c.matrixWorld.clone() })),
    removeSkinContact: (id) => skinContacts?.remove(id) ?? false,
    clearSkinContacts: (source) => skinContacts?.clear(source),
    getSkinContacts: () => skinContacts?.list() ?? [],
    setDetailChannel: (id: string, value: number) => surfaceChannels.setDetail(id, value),
    setTintChannel: (id: string, colorHex: string | null, strength: number) => surfaceChannels.setTint(id, colorHex, strength),
    setWetnessChannel: (id: string, value01: number) => surfaceChannels.setWetness(id, value01),
    getSurfaceChannel: (id: string) => ({
      detail: surfaceChannels.detailValue(id),
      tint: surfaceChannels.tintValue(id),
      wetness: surfaceChannels.wetnessValue(id),
    }),
    getExportedColliders,
    fluidSystem,
    getOralEffector: () => oralRig.getEffectorWorld(),
    getOralMount: () => ({
      group: oralRig.group,
      headBone,
      getEffectorWorld: () => oralRig.getEffectorWorld(),
      jawOpen: lastOralRes?.effectiveJawOpen ?? 0,
      throatExpansion: lastOralRes?.throatExpansion ?? 0,
      deepInsertionMm: lastOralRes?.effectiveProp.insertionDepthMm ?? 0,
      sampleLipLoop,
      lowerOralPivot: oralRig.lowerOralPivot,
      setHideBaseTongue: oralRig.setHideBaseTongue,
    }),
    contactLayout,
    getBodyPlan: () => bodyPlan,
    getTopologyMetrics: () => topologyMetrics,
    getCirculatoryFluid: () => circulatoryFluid,
    setOrganFillState: (patch) => internalOrgansController.setOrganFillState(patch),
    getOrganFillState: () => internalOrgansController.getOrganFillState(),
    resolveSkinSite,
    getAnatomyFrameStats: () => ({ ...frameStats, ...anatomyCost() }),
    setDetailFocus: (point, radiusMm = 20) => {
      if (!surfaceRegions) return null;
      if (!point) return surfaceRegions.setFocus(null);
      // The focus point is on the posed skin; bind space is close enough to pick the region under it.
      torsoMesh.updateWorldMatrix(true, false);
      return surfaceRegions.setFocus(torsoMesh.worldToLocal(point.clone()), radiusMm);
    },
    setDetailViewDistance: (metres) => {
      viewDistanceM = Number.isFinite(metres) ? Math.max(0, metres) : 0;
    },
    setAbdomenDistension,
    setNeckThroatDistension,
    setElasticStretchMode,
    getDetailState: () => ({
      level: detailPreset.level,
      far: lodFar,
      focusedRegion: surfaceRegions?.focusedRegion ?? null,
      appendageSegments: { ...detailSizing.appendageSegments },
      rebuilds: surfaceRegions?.stats().rebuilds ?? 0,
      droppedCorrectives: surfaceRegions?.stats().droppedCorrectives ?? [],
      override: detailOverride,
      viewDistanceM,
    }),
    setCustomAnatomy: (next) => applyLiveCustomAnatomy(next),
    setHeadVisible: (visible: boolean) => {
      headVisible = !!visible;
      headMesh.visible = headVisible && !skeletal;
      if (headOutline) headOutline.visible = headVisible && !skeletal;
      headBone.visible = headVisible;
      if (optics) optics.group.visible = headVisible;
      lEyeMesh.visible = rEyeMesh.visible = lashMesh.visible = headVisible && !hideEyeMeshes;
      oralRig.group.visible = headVisible && lastOralVisible;
    },
    refitGarments(ease, drape) {
      if (!supportsRefit || disposed || torsoDeformers.has(CHEST_SIZE_PREVIEW_DEFORMER)) return false;
      if (![ease, drape].every((v) => Number.isFinite(v) && Math.abs(v) <= 100)) return false;
      if (currentEase === ease && currentDrape === drape) return true;
      garments.cancel();
      if (fabric.count) fabric.reset();
      dressing?.cancel();
      adjustments?.beforeFit();
      const finish = measure('garment refit');
      const easeChanged = currentEase !== ease;
      currentEase = ease;
      currentDrape = drape;
      for (const refit of refitters) refit(easeChanged);
      clearance.refit();
      swingClearance.refit();
      adjustments?.afterFit();
      shadeProxies.invalidate();
      shadeProxies.refresh();
      inkLines.invalidate();
      inkLines.refresh();
      inkMarks?.invalidate();
      syncInkMarks();
      finish();
      return true;
    },
    setNailFinishes: (next) => setSkinNailFinishes(skinMat, next),
    previewPalette: (next) => {
      if (!previewPalette(next)) return false;
      // Volumes barely move per drag step; refit once the drag pauses (a refit costs ~10 ms on a desktop).
      shadeProxies.invalidateWhenSettled();
      return true;
    },
    setDetailPreset: (preset) => {
      detailOverride = !!preset;
      detailSizing.draft = detailOverride;
      applyDetailPreset(preset ?? getActiveAnatomyDetail());
      if (!detailOverride) settlingDraft = true;
      if (!detailOverride && deformReplanPending) {
        deformReplanPending = false;
        surfaceRegions?.invalidate();
      }
    },
    getSurfaceCorrectives: () => {
      const ids = surfaceRegions?.correctiveIds() ?? [];
      const infl = torsoMesh.morphTargetInfluences ?? [];
      return ids.map((id, i) => ({ id, influence: infl[i] ?? 0 }));
    },
    update,
    updateVisibility,
    getJointWorldPositions,
    getAnatomyLandmarks: () => {
      const out: import('./mod-hooks').Rig3DAnatomyLandmark[] = [];
      for (const inst of mountedAttachments) {
        const list = inst.getLandmarks?.();
        if (list?.length) out.push(...list);
      }
      return out;
    },
    getQuadrupedLoad: bodyPlan.lowerBody === 'quadruped' ? () => readQuadrupedLoad(bonesByName) : undefined,
    getBoundingMetrics,
    dispose,
  };
}
