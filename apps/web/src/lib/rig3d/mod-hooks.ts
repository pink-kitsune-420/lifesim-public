import type * as THREE from 'three';
import { isAdultHooksAllowed, type RigPalette, type SpeciesCapabilities } from '@lifesim/bundled';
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
import type { BodyAnimationId, HandPoseId, JointWorldMap, Rig3DCameraPreset } from './rig3d-types';
import type { OralActionId } from './oral-anatomy';
import type { Rig3DPoseSignals, Rig3DSurfaceRegionHandle, Rig3DSurfaceRegionSpec } from './surface-regions';
import type { Rig3DPortHandle, Rig3DPortSpec } from './body-ports';
import type { Rig3DObjectProfile, Rig3DObjectShapeSpec } from './object-profiles';
import type { Rig3DSoftBodyHandle, Rig3DSoftBodySpec } from './soft-tissue';
import type { Rig3DSkinAppendageHandle, Rig3DSkinAppendageSpec } from './skin-appendages';
import type { Rig3DSkinContact, Rig3DSkinContactStatus } from './skin-contacts';
import type { Rig3DSceneCollider, Rig3DSoftBodyImpactEvent } from './soft-tissue';
import type { Rig3DFluidSystem } from './fluid-system';
import type { OralEffectorState } from './oral-anatomy';
import type { Rig3DStyleInfo } from './style-profile';
import type { BodyPlanDescriptor, TopologyMetrics } from './body-plan';
import type { InkMarkSpec } from './ink-marks';

export interface Rig3DModFrameContext {
  /** True when the host defers surface/port solving until after peer link steps (e.g. pair preview). */
  deferredSurfaces?: boolean;
  /** Convert a rig-local point for a frame-scoped animation target. */
  rigLocalToWorld?: (point: { x: number; y: number; z: number }) => THREE.Vector3;
  dtSeconds: number;
  elapsedSeconds: number;
  telemetry: AnatomyTelemetry;
  bonesByName: Record<string, THREE.Bone>;
  palette: RigPalette;
  exertionPct: number;
  breathWave: number;
  flushStrength: number;
  hipsVelocity: THREE.Vector3;
  poseSignals?: Rig3DPoseSignals;
  bodyPlan?: BodyPlanDescriptor;
  motionRhythm?: number;
  motionIntensity?: number;
  motionPhaseOffsetRad?: number;
  setHandIkTarget?: (side: 'left' | 'right', worldPos: THREE.Vector3 | null, handPose?: HandPoseId) => void;
  setLookAtTarget?: (worldPos: THREE.Vector3 | null) => void;
  customAnatomy?: Record<string, string | boolean | number>;
  /** Clear or set per-frame physiological overrides from an active attachment/animation hook (zero geometry attrs). */
  setPhysiologyOverride?: (
    patch: {
      heartRateBpm?: number;
      flushOverride?: number;
      breathDepthScale?: number;
      expression?: string;
      contractionPulse?: number;
    } | null,
  ) => void;
}

export interface Rig3DAnatomyLandmark {
  id: string;
  label: string;
  latin?: string;
  summary: string;
  worldPos: THREE.Vector3;
  worldNormal?: THREE.Vector3;
  region?: 'chest' | 'lower' | 'rear' | 'face';
}

export interface Rig3DAttachmentInstance {
  prepareExport?: (context: import('./rig-export').ExportPreparation) => void;
  /** Local shape templates for this rig. Picking one copies data into the current scene. */
  sceneShapes?: readonly Rig3DObjectShapeSpec[];
  getLandmarks?: () => readonly Rig3DAnatomyLandmark[];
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
  pelvisUpper?: THREE.Vector3;
  abdomenMid?: THREE.Vector3;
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
  /** Optional active film emitter. Targets must remain eligible for every frame. */
  /** Consume available oral fluid on an accepted contact. Returns the actual amount. */
  takeSaliva?: (ml: number) => number;
  bubbleFilm?: import('./bubble-film').BubbleFilm;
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
  bodyPlan?: BodyPlanDescriptor;
  speciesCapabilities?: SpeciesCapabilities;
  topologyMetrics?: TopologyMetrics;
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
  /**
   * Designed shading (Phase 2): paint the shadow-bias channel on the rig's surfaces. `painter` gets a rest position in
   * the rig's bind space and the mesh, and returns a bias to add (+1 keeps the spot in shadow, −1 keeps it lit).
   * Applied to every skinned rig surface (skin, appendages, garments). Returns an unregister function.
   */
  registerShadowBias?: (id: string, painter: (x: number, y: number, z: number, mesh: THREE.Mesh) => number) => () => void;
  /**
   * Line art (Phase 3): add a drawn-in ink mark, a short stroke on the skin that fades by view angle. `points` are rest
   * positions in the rig's bind space; they snap to the front of the skin. Only the anime styles draw marks; an
   * `adultOnly` mark is refused on a character under 18. Returns a function that removes it.
   */
  registerInkMark?: (id: string, spec: InkMarkSpec) => () => void;
  /** A new material identical to the torso skin (texture pack, art-style shader, shared flush), for own meshes. */
  createTorsoSkinMaterial?: () => THREE.MeshStandardMaterial;
  /** Scale a region detail channel (`detail[].channel`): 0 hides, 1 as authored, up to 3. No torso rebuild (T-2527). */
  setDetailChannel?: (id: string, value: number) => boolean;
  /** Colour (null keeps it) and 0..1 strength of a dynamic tint channel (`dynamicTint[].channel`). No rebuild. */
  setTintChannel?: (id: string, colorHex: string | null, strength: number) => boolean;
  /** Wetness/gloss (0..1) of a wetness channel (`setWetnessChannel`). */
  setWetnessChannel?: (id: string, value01: number) => boolean;
  /** Shared UV fluid simulation & orifice reservoir system (anatomy-neutral). */
  fluidSystem?: Rig3DFluidSystem;
  /** Register dynamic collision volumes exported to scene & paired actors. */
  registerCollider?: (id: string, provider: () => Rig3DSceneCollider | Rig3DSceneCollider[] | null) => () => void;
  /** Subscribe to rapid soft-body collision impacts (e.g. rebound/slap events). */
  onSoftBodyImpact?: (cb: (ev: Rig3DSoftBodyImpactEvent) => void) => () => void;
  /** Direct skin-contact press/grab/shape hook for interactive organs & effectors. */
  addSkinContact?: (contact: Rig3DSkinContact) => boolean;
  removeSkinContact?: (id: string) => boolean;
  /** Live oral/tongue world effector state. */
  getOralEffector?: () => OralEffectorState;
  getOralMount?: () => {
    group: THREE.Group;
    headBone: THREE.Bone;
    getEffectorWorld: () => OralEffectorState;
    jawOpen?: number;
    throatExpansion?: number;
    deepInsertionMm?: number;
    /** Current lip contours in head-local metres, ordered from upper center. */
    sampleLipLoop?: (ring: number, into: THREE.Vector3[]) => boolean;
    lowerOralPivot?: THREE.Object3D;
    setHideBaseTongue?: (hide: boolean) => void;
  };
  /** External mucosa material (clearcoat/wetness without cavity darkening). */
  externalMucosaMaterial?: THREE.MeshPhysicalMaterial;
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
  /** Subtle lower-torso distension deformer for extended elastic modes (anatomy-neutral). */
  setAbdomenDistension?: (spec: { active: boolean; depthMm: number; radiusMm: number; lateralMm?: number; elevationMm?: number }) => void;
  /** Continuous anterior cervical/esophageal bulge synchronized across head_skin & torso_skin seam. */
  setNeckThroatDistension?: (spec: { active: boolean; depthMm: number; radiusMm: number; lateralMm?: number }) => void;
  getCirculatoryFluid?: () => import('./fluid-system').CirculatoryFluidProfile;
  setOrganFillState?: (patch: { stomachFill01?: number; bladderFill01?: number; bowelFill01?: number }) => void;
  getOrganFillState?: () => { stomachFill01: number; bladderFill01: number; bowelFill01: number };
  /** Toggle port solver elastic ceiling mode ('realistic' default vs 'extended'). */
  setElasticStretchMode?: (mode: 'realistic' | 'extended') => void;
}

export type PairActionControl =
  | { id: string; label: string; kind: 'trigger'; help?: string }
  | { id: string; label: string; kind: 'range'; min: number; max: number; initial: number; unit?: string; help?: string }
  | { id: string; label: string; kind: 'choice'; options: readonly string[]; initial: string; help?: string };

export interface PairAction {
  /** Direction of a temporary depth cycle, expressed in the placement coordinate system. */
  cycleDirection?: 1 | -1;
  /** Transient controls scoped to a connected action. Ranges use integer steps. */
  controls?: readonly PairActionControl[];
  id: string;
  label: string;
  /** Optional activity grouping for UI organization ('foreplay' | 'activity' | 'aftercare'). */
  category?: 'foreplay' | 'activity' | 'aftercare';
  /** Optional starting marks. The user must explicitly apply these through the pair document. */
  placement?: Readonly<Record<string, number | string>>;
  connect: (consent: (root: THREE.Object3D) => boolean) => null | {
    step: (dt: number) => string;
    /** Return a local status message, or null to reject the adjustment. */
    adjust?: (id: string, value?: number | string) => string | null;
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
  actorCount?: number;
  actorA: Rig3DPairPresetActorSpec;
  actorB: Rig3DPairPresetActorSpec;
  extraActors?: Partial<
    Record<string, Rig3DPairPresetActorSpec & { x?: number; y?: number; z?: number; turn?: number; scale?: number; motion?: string }>
  >;
  targetLinks?: readonly { from: string; to: string; actionId: string }[];
}

export interface Rig3DAttachmentHook {
  /** A trusted attachment may expose actions supported by these two mounted actors. */
  pairActions?: (a: THREE.Object3D, b: THREE.Object3D, tools?: { hands: () => PairAction[] }) => readonly PairAction[];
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
  /** Opt into temporary hand, gaze and physiology requests for this clip only. */
  frameScopedTargets?: boolean;
  available?: (palette: RigPalette, customAnatomy: Rig3DModFrameContext['customAnatomy']) => boolean;
  id: string;
  label: string;
  category?: 'body' | 'oral' | 'prop' | 'contact' | 'foreplay' | 'activity' | 'aftercare';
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

export interface HudOverlayAction {
  id: string;
  label: string;
  onClick: () => void;
}

export interface HudOverlayWidget {
  id: string;
  label: string;
  valuePct?: number;
  valueText?: string;
  subtitle?: string;
  tone?: 'accent' | 'warm' | 'cool' | 'peak';
  badges?: readonly string[];
  actions?: readonly HudOverlayAction[];
}

export interface HudOverlayHook {
  id: string;
  surface: 'studio' | 'world' | 'both';
  adultOnly?: boolean;
  sample: (ctx: { actorId?: string; mode: 'studio' | 'world'; age?: number }) => HudOverlayWidget | null;
}

export interface RoomPropBuildContext {
  THREE: typeof THREE;
  roomId: string;
  roomKind: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  anchorPoint?: { x: number; y: number; z: number };
  slot?: { x: number; z: number; yaw: number; w: number; d: number; wall: string };
}

export interface RoomPropInstance {
  root: THREE.Object3D;
  update?: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

export interface RoomPropHook {
  id: string;
  label: string;
  roomKinds: readonly string[];
  /** Optional physical footprint in metres (width × depth) used by RoomSlotSolver to avoid clipping. */
  footprint?: { w: number; d: number };
  adultOnly?: boolean;
  build: (ctx: RoomPropBuildContext) => RoomPropInstance | null;
}

const ATTACHMENT_HOOKS = new Map<string, Rig3DAttachmentHook>();
const ANIMATION_HOOKS = new Map<string, Rig3DAnimationHook>();
const HUD_OVERLAY_HOOKS = new Map<string, HudOverlayHook>();
const ROOM_PROP_HOOKS = new Map<string, RoomPropHook>();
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

export interface Rig3DModularPartSpec {
  slot: string;
  variantId: string;
  label: string;
  description?: string;
  adultOnly?: boolean;
  /** Optional custom builder or theme metadata consumed by attachment hooks. */
  metadata?: Record<string, unknown>;
}

export interface Rig3DPairActorBridge {
  readonly root: THREE.Object3D;
  fluidSystem?: Rig3DFluidSystem;
  getContactPort?: Rig3DAttachmentContext['getContactPort'];
  addSkinContact?: (contact: Rig3DSkinContact) => boolean;
  removeSkinContact?: (id: string) => boolean;
  getExportedColliders?: () => Rig3DSceneCollider[];
  getOralEffector?: () => OralEffectorState;
  getOralMount?: () => {
    group: THREE.Group;
    headBone: THREE.Bone;
    getEffectorWorld: () => OralEffectorState;
    jawOpen?: number;
    throatExpansion?: number;
    deepInsertionMm?: number;
    /** Current lip contours in head-local metres, ordered from upper center. */
    sampleLipLoop?: (ring: number, into: THREE.Vector3[]) => boolean;
    lowerOralPivot?: THREE.Object3D;
    setHideBaseTongue?: (hide: boolean) => void;
  };
}

const MODULAR_PARTS = new Map<string, Rig3DModularPartSpec>();
const ACTOR_BRIDGES = new WeakMap<THREE.Object3D, Rig3DPairActorBridge>();

export function registerRig3DModularPart(spec: Rig3DModularPartSpec): void {
  if (!spec?.slot || !spec?.variantId) return;
  MODULAR_PARTS.set(`${spec.slot}:${spec.variantId}`, spec);
  notifyListeners();
}

export function unregisterRig3DModularPart(slot: string, variantId: string): boolean {
  const removed = MODULAR_PARTS.delete(`${slot}:${variantId}`);
  if (removed) notifyListeners();
  return removed;
}

export function rig3DModularPartsOf(slot?: string, opts?: { includeAdult?: boolean; actorAge?: number }): Rig3DModularPartSpec[] {
  const allowAdult =
    opts?.actorAge === undefined
      ? (opts?.includeAdult ?? isAdultHooksAllowed(undefined))
      : opts.includeAdult !== false && isAdultHooksAllowed(opts.actorAge);
  return [...MODULAR_PARTS.values()].filter((p) => (allowAdult || !p.adultOnly) && (!slot || p.slot === slot));
}

export function registerPairActorBridge(root: THREE.Object3D, bridge: Rig3DPairActorBridge): () => void {
  ACTOR_BRIDGES.set(root, bridge);
  return () => {
    if (ACTOR_BRIDGES.get(root) === bridge) ACTOR_BRIDGES.delete(root);
  };
}

export function getPairActorBridge(root: THREE.Object3D | null | undefined): Rig3DPairActorBridge | undefined {
  return root ? ACTOR_BRIDGES.get(root) : undefined;
}

export function rig3DAnimationHooksOf(opts?: { includeAdult?: boolean; actorAge?: number }): Rig3DAnimationHook[] {
  const allowAdult =
    opts?.actorAge === undefined
      ? (opts?.includeAdult ?? isAdultHooksAllowed(undefined))
      : opts.includeAdult !== false && isAdultHooksAllowed(opts.actorAge);
  return [...ANIMATION_HOOKS.values()].filter((h) => allowAdult || !h.adultOnly);
}

export function subscribeHudOverlayHooks(listener: () => void): () => void {
  return subscribeRig3DModHooks(listener);
}

export function registerHudOverlayHook(hook: HudOverlayHook): void {
  if (!hook?.id || typeof hook.sample !== 'function') return;
  HUD_OVERLAY_HOOKS.set(hook.id, hook);
  notifyListeners();
}

export function unregisterHudOverlayHook(id: string): boolean {
  const removed = HUD_OVERLAY_HOOKS.delete(id);
  if (removed) notifyListeners();
  return removed;
}

export function hudOverlayHooksOf(opts?: { surface?: 'studio' | 'world'; includeAdult?: boolean; actorAge?: number }): HudOverlayHook[] {
  const allowAdult =
    opts?.actorAge === undefined
      ? (opts?.includeAdult ?? isAdultHooksAllowed(undefined))
      : opts.includeAdult !== false && isAdultHooksAllowed(opts.actorAge);
  return [...HUD_OVERLAY_HOOKS.values()].filter(
    (h) => (allowAdult || !h.adultOnly) && (!opts?.surface || h.surface === 'both' || h.surface === opts.surface),
  );
}

export function subscribeRoomPropHooks(listener: () => void): () => void {
  return subscribeRig3DModHooks(listener);
}

export function registerRoomPropHook(hook: RoomPropHook): void {
  if (!hook?.id || typeof hook.build !== 'function') return;
  ROOM_PROP_HOOKS.set(hook.id, hook);
  notifyListeners();
}

export function unregisterRoomPropHook(id: string): boolean {
  const removed = ROOM_PROP_HOOKS.delete(id);
  if (removed) notifyListeners();
  return removed;
}

export function roomPropHooksOf(opts?: { roomKind?: string; includeAdult?: boolean; actorAge?: number }): RoomPropHook[] {
  const allowAdult =
    opts?.actorAge === undefined
      ? (opts?.includeAdult ?? isAdultHooksAllowed(undefined))
      : opts.includeAdult !== false && isAdultHooksAllowed(opts.actorAge);
  const kind = opts?.roomKind?.toLowerCase();
  return [...ROOM_PROP_HOOKS.values()].filter(
    (h) => (allowAdult || !h.adultOnly) && (!kind || h.roomKinds.some((k) => k.toLowerCase() === kind || k === '*')),
  );
}
