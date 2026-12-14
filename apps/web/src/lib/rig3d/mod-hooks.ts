import type * as THREE from 'three';
import { isAdultHooksAllowed, type RigPalette } from '@lifesim/bundled';
import type { AnatomyTelemetry } from './anatomy-physiology';
import type { EvaluatedUniversalHuman } from './universal-human-data';
import type {
  Rig3DOrificeController,
  Rig3DOrificeInput,
  Rig3DOrificeProp,
  Rig3DOrificeActionWave,
  StandardOrificeControllerConfig,
} from './orifice-system';
import type { MatchingSkinMaterialOptions } from './universal-human-material';
import type { BodyClearance } from './body-clearance';
import type { BodyAnimationId, JointWorldMap, Rig3DCameraPreset } from './rig3d-types';
import type { OralActionId } from './oral-anatomy';
import type { Rig3DPoseSignals, Rig3DSurfaceRegionHandle, Rig3DSurfaceRegionSpec } from './surface-regions';
import type { Rig3DPortHandle, Rig3DPortSpec } from './body-ports';
import type { Rig3DObjectProfile, Rig3DObjectShapeSpec } from './object-profiles';
import type { Rig3DSoftBodyHandle, Rig3DSoftBodySpec } from './soft-tissue';
import type { Rig3DSkinAppendageHandle, Rig3DSkinAppendageSpec } from './skin-appendages';
import type { Rig3DSkinContactStatus } from './skin-contacts';
import type { Rig3DStyleInfo } from './style-profile';

export interface Rig3DModFrameContext {
  dtSeconds: number;
  elapsedSeconds: number;
  telemetry: AnatomyTelemetry;
  bonesByName: Record<string, THREE.Bone>;
  palette: RigPalette;
  exertionPct: number;
  breathWave: number;
  flushStrength: number;
  hipsVelocity: THREE.Vector3;
  customAnatomy?: Record<string, string | boolean | number>;
}

export interface Rig3DAttachmentInstance {
  /** Local shape templates for this rig. Picking one copies data into the current scene. */
  sceneShapes?: readonly Rig3DObjectShapeSpec[];
  update?: (frame: Rig3DModFrameContext) => void;
  dispose?: () => void;
}

export interface Rig3DAnatomicalAnchors {
  chestL: THREE.Vector3;
  chestR: THREE.Vector3;
  chestNormalL: THREE.Vector3;
  chestNormalR: THREE.Vector3;
  sternum: THREE.Vector3;
  pelvisAnterior: THREE.Vector3;
  pelvisInferior: THREE.Vector3;
  pelvisNormal: THREE.Vector3;
  pelvisPosterior: THREE.Vector3;
  pelvisPosteriorNormal: THREE.Vector3;
  perinealBridge: THREE.Vector3;
  hipsCenter: THREE.Vector3;
  mouthCenter: THREE.Vector3;
  lHand: THREE.Vector3;
  rHand: THREE.Vector3;
}

export interface Rig3DTorsoDeformerOptions {
  /** The deformer is a pure per-point function of the rest position, so Base may sample it at any point. */
  pointwise?: boolean;
}

export interface Rig3DAttachmentContext {
  updateDynamicNormals?: (geometry: THREE.BufferGeometry) => void;
  /** Register a dedicated outer mesh against a worn/removed property owned by this hook. */
  /** Active, compatible mount for a public piece owned by this hook. */
  garmentMount?: (id: string) => { cut: string; sockets: readonly string[] } | undefined;
  fabricMotionEnabled?: () => boolean;
  registerGarment?: (mesh: THREE.Mesh, property: string, options?: import('./garment-motion').ClothOptions) => () => void;
  THREE: typeof THREE;
  root: THREE.Group;
  skeleton: THREE.Skeleton;
  bonesByName: Record<string, THREE.Bone>;
  anchors: Rig3DAnatomicalAnchors;
  ev: EvaluatedUniversalHuman;
  palette: RigPalette;
  skinMaterial: THREE.MeshStandardMaterial;
  skinHex: string;
  hairColorId?: string;
  bodyScaleXZ: number;
  customAnatomy?: Record<string, string | boolean | number>;
  createMatchingSkinMaterial: (
    opts?: Partial<Omit<MatchingSkinMaterialOptions, 'ramps' | 'render' | 'profile' | 'perfusionUniforms'>>,
  ) => THREE.MeshPhysicalMaterial;
  /**
   * Static torso deformer, run after every rebuild on the rest shape. Pass `{ pointwise: true }` when `fn` only moves
   * each point by a function of its own rest position: adaptive surface regions then refine where it bends the skin.
   */
  deformTorsoVertices: (
    id: string,
    fn: (pos: Float32Array, basePos: Float32Array, count: number) => void,
    options?: Rig3DTorsoDeformerOptions,
  ) => void;
  removeTorsoDeformation: (id: string) => void;
  /**
   * Sculpt part of torso_skin itself (T-2518): local subdivision, signed height, pigment tint and pose correctives.
   * Returns null when refused, e.g. an `adultOnly` region on a character under 18. Dispose the handle on unmount.
   * Optional so hand-built contexts stay valid; rigs always provide it.
   */
  registerSurfaceRegion?: (spec: Rig3DSurfaceRegionSpec) => Rig3DSurfaceRegionHandle | null;
  /** Hip flexion/abduction, pelvic tilt and derived cleft spread for the current frame. */
  getPoseSignals?: () => Rig3DPoseSignals;
  /** Original torso vertex index → current index. Refinement only appends, so this is the identity today. */
  torsoVertexRemap?: () => Uint32Array;
  /**
   * Cut an opening into a registered surface region and weld a canal to it inside torso_skin (T-2519). Returns null
   * when refused, e.g. an `adultOnly` port on a character under 18. Bind the handle to an orifice controller with
   * `orificeUtils.createStandardOrificeController({ port, ... })`, and dispose it on unmount.
   */
  registerPort?: (spec: Rig3DPortSpec) => Rig3DPortHandle | null;
  /**
   * Register an object profile for this add-on (global, like registerRig3DObjectProfile). Returns an unregister
   * function, or null when refused (invalid, a built-in id, or adult-only on a character under 18).
   */
  registerObjectProfile?: (profile: Rig3DObjectProfile | Rig3DObjectShapeSpec) => (() => void) | null;
  /**
   * Add a soft-tissue spring bone (T-2520): procedurally painted skin weights, GPU-skinned jiggle. Registering an
   * existing id (e.g. the core 'chestL') replaces it. Returns null when refused (an `adultOnly` body on a character
   * under 18, an unknown parent bone, or no free slot). Dispose the handle on unmount.
   */
  registerSoftBody?: (spec: Rig3DSoftBodySpec) => Rig3DSoftBodyHandle | null;
  /**
   * Weld a skinned mesh into torso_skin (T-2525): the root row snaps onto the skin; it shares the torso material,
   * texture, skin weights (including spring bones) and outline. Colour goes in its `regionTint` attribute. Returns null
   * when refused (an `adultOnly` appendage on a character under 18, or an invalid geometry). Dispose on unmount.
   */
  registerSkinAppendage?: (spec: Rig3DSkinAppendageSpec) => Rig3DSkinAppendageHandle | null;
  /** A new material identical to the torso skin (texture pack, art-style shader, shared flush), for own meshes. */
  createTorsoSkinMaterial?: () => THREE.MeshStandardMaterial;
  /** Scale a region detail channel (`detail[].channel`): 0 hides, 1 as authored, up to 3. No torso rebuild (T-2527). */
  setDetailChannel?: (id: string, value: number) => boolean;
  /** Colour (null keeps it) and 0..1 strength of a dynamic tint channel (`dynamicTint[].channel`). No rebuild. */
  setTintChannel?: (id: string, colorHex: string | null, strength: number) => boolean;
  /** Local actor's world-space joint snapshot and a read-only clearance check against another posed actor. */
  bodyPose?: () => JointWorldMap;
  bodyClearance?: (other: JointWorldMap) => BodyClearance | null;
  /** Live skin contacts (any source), with their bind-space centres, e.g. to react to touch near a region. */
  getSkinContacts?: () => Rig3DSkinContactStatus[];
  /** Bounded world-space separation in metres for an attachment sphere. */
  sceneSeparation?: (center: THREE.Vector3, radiusMm: number) => THREE.Vector3;
  /** The active art style, for scaling fine detail (`detailScale`). */
  style?: Rig3DStyleInfo;
  orificeUtils: {
    createSurfaceBinding?: typeof import('./body-ports').createSurfaceBinding;
    createParametricOrificeProp: () => Rig3DOrificeProp;
    evaluateOrificeActionWave: (input: Rig3DOrificeInput, timeSec: number) => Rig3DOrificeActionWave;
    createStandardOrificeController: (config: StandardOrificeControllerConfig) => Rig3DOrificeController;
  };
  getContactPort?: (
    id: string,
  ) => Pick<Rig3DOrificeController, 'binding' | 'definition' | 'getSocketWorld' | 'getState' | 'observeSurface'> | undefined;
  registerOrifice: (controller: Rig3DOrificeController) => () => void;
}

export type PairActionControl =
  | { id: string; label: string; kind: 'trigger'; help?: string }
  | { id: string; label: string; kind: 'range'; min: number; max: number; initial: number; unit?: string; help?: string };

export interface PairAction {
  /** Transient controls scoped to a connected action. Ranges use integer steps. */
  controls?: readonly PairActionControl[];
  id: string;
  label: string;
  /** Optional starting marks. The user must explicitly apply these through the pair document. */
  placement?: Readonly<Record<string, number | string>>;
  connect: (consent: (root: THREE.Object3D) => boolean) => null | {
    step: (dt: number) => string;
    /** Return a local status message, or null to reject the adjustment. */
    adjust?: (id: string, value?: number) => string | null;
    dispose: () => void;
    /** World-space change in B relative to A for this pose, in metres. */
    correction?: () => THREE.Vector3 | null;
  };
}
export interface Rig3DPairPresetActorSpec {
  label?: string;
  bodyFrame?: 'feminine' | 'masculine' | 'neutral';
  frameBlendPct?: string;
  chestStyle?: string;
  skin?: string;
  hairStyle?: string;
  hairColor?: string;
  heightPct?: string;
  buildPct?: string;
  customAnatomy?: Record<string, unknown>;
}

export interface Rig3DPairTestPreset {
  id: string;
  label: string;
  description?: string;
  actionId?: string;
  actorA: Rig3DPairPresetActorSpec;
  actorB: Rig3DPairPresetActorSpec;
}

export interface Rig3DAttachmentHook {
  /** A trusted attachment may expose actions supported by these two mounted actors. */
  pairActions?: (a: THREE.Object3D, b: THREE.Object3D) => readonly PairAction[];
  /** Optional 1-click two-actor staging presets registered by an edition add-on. */
  pairTestPresets?: readonly Rig3DPairTestPreset[];
  id: string;
  label?: string;
  adultOnly?: boolean;
  /**
   * customAnatomy keys this attachment's update() follows live (T-2554): when only these change, the rig passes the new
   * values on the next frame (`frame.customAnatomy`) instead of rebuilding. Leave a key out when mount reads it.
   */
  liveCustomAnatomyKeys?: readonly string[];
  /** Opt in only if mounting and updates are independent of garment ease and drape. */
  garmentFitIndependent?: boolean;
  mount: (ctx: Rig3DAttachmentContext) => Rig3DAttachmentInstance | void;
}

export interface Rig3DAnimationHook {
  id: string;
  label: string;
  category?: 'body' | 'oral' | 'prop' | 'contact';
  description?: string;
  source?: string;
  tags?: readonly string[];
  cameraPreset?: Rig3DCameraPreset;
  adultOnly?: boolean;
  propSpec?: {
    kind: string;
    diameterMm?: number;
    aspectRatio?: number;
    lengthMm?: number;
    insertionDepthMm?: number;
    pitchDeg?: number;
    yawDeg?: number;
    handHeld?: boolean;
  };
  contactSite?: string;
  /** Optional underlying kinematic body loop driven while this add-on clip is active. */
  bodyLoop?: BodyAnimationId;
  /** Optional underlying oral action driven while this add-on clip is active. */
  oralAction?: OralActionId;
  apply?: (frame: Rig3DModFrameContext) => void;
}

const ATTACHMENT_HOOKS = new Map<string, Rig3DAttachmentHook>();
const ANIMATION_HOOKS = new Map<string, Rig3DAnimationHook>();
const LISTENERS = new Set<() => void>();

function notifyListeners(): void {
  for (const fn of LISTENERS) {
    try {
      fn();
    } catch {
      // Ignore subscriber errors so mod registration never throws.
    }
  }
}

export function subscribeRig3DModHooks(listener: () => void): () => void {
  LISTENERS.add(listener);
  return () => {
    LISTENERS.delete(listener);
  };
}

export function registerRig3DAttachmentHook(hook: Rig3DAttachmentHook): void {
  if (!hook?.id) return;
  ATTACHMENT_HOOKS.set(hook.id, hook);
  notifyListeners();
}

export function unregisterRig3DAttachmentHook(id: string): boolean {
  const removed = ATTACHMENT_HOOKS.delete(id);
  if (removed) notifyListeners();
  return removed;
}

export function rig3DAttachmentHooksOf(opts?: { includeAdult?: boolean; actorAge?: number }): Rig3DAttachmentHook[] {
  const allowAdult =
    opts?.actorAge === undefined
      ? (opts?.includeAdult ?? isAdultHooksAllowed(undefined))
      : opts.includeAdult !== false && isAdultHooksAllowed(opts.actorAge);
  return [...ATTACHMENT_HOOKS.values()].filter((h) => allowAdult || !h.adultOnly);
}

export function registerRig3DAnimationHook(hook: Rig3DAnimationHook): void {
  if (!hook?.id) return;
  ANIMATION_HOOKS.set(hook.id, hook);
  notifyListeners();
}

export function unregisterRig3DAnimationHook(id: string): boolean {
  const removed = ANIMATION_HOOKS.delete(id);
  if (removed) notifyListeners();
  return removed;
}

export function rig3DAnimationHooksOf(opts?: { includeAdult?: boolean; actorAge?: number }): Rig3DAnimationHook[] {
  const allowAdult =
    opts?.actorAge === undefined
      ? (opts?.includeAdult ?? isAdultHooksAllowed(undefined))
      : opts.includeAdult !== false && isAdultHooksAllowed(opts.actorAge);
  return [...ANIMATION_HOOKS.values()].filter((h) => allowAdult || !h.adultOnly);
}
