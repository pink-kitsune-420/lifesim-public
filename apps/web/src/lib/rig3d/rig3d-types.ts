import type { MeshQualityReport, SurfaceBulgeOptions, SurfaceBulgeReport } from './mesh-quality';
import type * as THREE from 'three';
import type { MakeupConfig, RigPalette, SkeletonPose } from '@lifesim/bundled';
import type { AnatomyTelemetry } from './anatomy-physiology';
import type { AnatomyDetailLevel, AnatomyDetailPreset } from './anatomy-detail';
import type { OralAnimationInput, OralDebugMetrics } from './oral-anatomy';
import type { Rig3DOrificeDefinition, Rig3DOrificeInput, Rig3DOrificeMetrics } from './orifice-system';
import type { Rig3DPoseSignals, Rig3DSurfaceRegionHandle, Rig3DSurfaceRegionSpec } from './surface-regions';
import type { Rig3DPortHandle, Rig3DPortSpec } from './body-ports';
import type { Rig3DPortMetrics } from './contact-solver';
import type { Rig3DFingerEffectorSpec, Rig3DFingerEffectorStatus, Rig3DHandSource } from './finger-effectors';
import type { Rig3DObjectProfile, Rig3DObjectShapeSpec } from './object-profiles';
import type { Rig3DSceneCollider, Rig3DSoftBodyStatus, Rig3DSoftTissueSettings, Rig3DSoftTissueSettingsPatch } from './soft-tissue';
import type { Rig3DSkinContact, Rig3DSkinContactStatus } from './skin-contacts';
import type { Rig3DInspectionPort, Rig3DPortCameraPreset } from './inspection';

/** A named skin site resolved on a rig (soft-body ids, chest/pelvis anchors, 'belly' ...). */
export interface Rig3DSkinSite {
  /** Torso bind (model) space. */
  modelPoint: THREE.Vector3;
  modelNormal: THREE.Vector3;
  /** World space, at the current pose. */
  worldPoint: THREE.Vector3;
  worldNormal: THREE.Vector3;
}

/** Per-frame cost of the body systems (ms, last frame). */
export interface Rig3DAnatomyFrameStats {
  softTissueMs: number;
  skinContactsMs: number;
  portsMs: number;
  /** Extra anatomy triangles now: region refinement + port openings and canals + shown skin appendages (T-2531). */
  anatomyTriangles: number;
  /** Renderer draw calls on the last frame; the rig cannot see the renderer, so the stage fills this in (0 here). */
  drawCalls: number;
  /** Morph targets on the torso (appendages share them). */
  morphTargets: number;
  /** Morph texture memory: torso positions + normals, plus appendage positions. */
  morphBytes: number;
}

/** Anatomy Detail state of one rig (T-2531). */
export interface Rig3DDetailState {
  level: AnatomyDetailLevel;
  /** Distance LOD stepped everything down a level. */
  far: boolean;
  /** Surface region refined one level deeper for the focus point. */
  focusedRegion: string | null;
  appendageSegments: { rings: number; radial: number };
  rebuilds: number;
  droppedCorrectives: string[];
  /** The rig runs its own preset (setDetailPreset), not the device's Anatomy Detail setting. */
  override?: boolean;
  /** Camera distance the distance LOD last used (m); hand it to the next build with `far` (T-2554). */
  viewDistanceM?: number;
}

/** Per-rig build options (T-2554). Every field is optional; a plain build follows the Anatomy Detail setting. */
export interface Rig3DBuildOptions {
  /** Transient Studio state when a slider rebuilds the same actor. */
  previousCirculation?: AnatomyTelemetry['circulatory'];
  /** Optional lifetime for one view's last fitted hair shape. Each rig still
   * owns fresh materials, transforms and geometry. Drop the key with the view. */
  fitScope?: object;
  /**
   * Start the distance LOD where the previous rig of this view left it (its getDetailState()), so the first frame does
   * not swap the appendages to another tessellation and plan the skin again.
   */
  distanceLod?: { viewDistanceM: number; far: boolean };
  /** Build at this preset instead of the setting, e.g. a draft without region refinement while a slider drags; see setDetailPreset. */
  detailPreset?: AnatomyDetailPreset;
  /**
   * Fold the art style's body proportions into the rest pose (anime styles: larger head, longer legs; see
   * anime-body-shape.ts). Unset follows STYLED_PROPORTIONS_BY_DEFAULT.
   */
  styledProportions?: boolean;
  /**
   * Open-world clothed fast path: skips hidden internal organs, torso surface-region subdivision/morphs,
   * soft-tissue springs, skin contacts, and idle fluid/physiology work when the actor is fully clothed.
   * Never enabled in Look Studio or for non-clothed/exposed/nude/inspection states.
   */
  worldClothed?: boolean;
}

export type RenderPassMode = 'color' | 'depth' | 'normal' | 'openpose' | 'lineart';
export type Rig3DCameraPreset =
  | 'full'
  | 'upper'
  | 'lower'
  | 'bust'
  | 'hands'
  | 'face'
  | 'mouth'
  | 'profile'
  | 'side-body'
  | 'feet'
  | 'perineal'
  | 'rear'
  | Rig3DPortCameraPreset
  | 'interior';

export type LickStyleId = 'upward-sweep' | 'tip-flicks' | 'side-swirl' | 'lip-lick';
export type OralMotionDriver = 'both' | 'head' | 'hand';

export type BodyAnimationId =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'run'
  | 'turn'
  | 'dance'
  | 'seated'
  | 'seated-lean'
  | 'cross-legged'
  | 'lounging'
  | 'leaning'
  | 'lying'
  | 'couch-side'
  | 'couch-sprawl'
  | 'sleeping'
  | 'kneeling'
  | 'kneel-back'
  | 'standing-wide'
  | 'kneeling-spread'
  | 'lying-reclined'
  | 'all-fours'
  | 'talking'
  | 'cooking'
  | 'eating-drinking'
  | 'flirting'
  | 'hugging'
  | 'reaching'
  | 'stretching'
  | 'exercise'
  | 'pose-static'
  | 'quadruped-trot'
  | 'serpentine-slither'
  | 'serpentine-coil'
  | 'arachnid-skitter'
  | 'avian-wing-flap'
  | 'slime-bounce'
  | 'aquatic-swim'
  | 'tentacle-sway'
  | 'cast-ward'
  | 'grimoire'
  | 'mimic-surprise'
  | 'tentacle-wave'
  | 'tentacle-fan'
  | 'multi-arm-gesture';

export type HandPoseId = 'relaxed' | 'open' | 'fist' | 'point' | 'pinch' | 'cylinder-grip' | 'popsicle-hold' | 'cup-hold' | 'wave' | 'peace';

export type GazeMode = 'auto' | 'camera' | 'prop' | 'manual' | 'wander';

export type InteractionSocketId =
  | 'lHandGrip'
  | 'rHandGrip'
  | 'lFingerTipIndex'
  | 'rFingerTipIndex'
  | 'headCenter'
  | 'eyesCenter'
  | 'mouthContact'
  | 'forehead'
  | 'cheekL'
  | 'cheekR'
  | 'neck'
  | 'chestCenter'
  | 'sternum'
  | 'shoulderL'
  | 'shoulderR'
  | 'backCenter'
  | 'hipsRoot'
  | 'seatContact'
  | 'pelvisAnterior'
  | 'lFootSole'
  | 'rFootSole'
  | 'groundCenter';

export interface SocketTransform {
  /** False when the anatomical endpoint is absent. Coordinates remain available to legacy editors. */
  available?: boolean;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  forward: THREE.Vector3;
}

export interface BodyPartRotationOffsets {
  hipsYaw?: number;
  hipsPitch?: number;
  spinePitch?: number;
  spineYaw?: number;
  spineRoll?: number;
  chestPitch?: number;
  chestYaw?: number;
  neckPitch?: number;
  neckYaw?: number;
  headPitch?: number;
  headYaw?: number;
  headRoll?: number;
  lShoulderLift?: number;
  rShoulderLift?: number;
  lArmPitch?: number;
  lArmSpread?: number;
  lElbowBend?: number;
  rArmPitch?: number;
  rArmSpread?: number;
  rElbowBend?: number;
  lWristPitch?: number;
  rWristPitch?: number;
  lHipPitch?: number;
  lHipSpread?: number;
  lKneeBend?: number;
  lAnklePitch?: number;
  lToeCurl?: number;
  rHipPitch?: number;
  rHipSpread?: number;
  rKneeBend?: number;
  rAnklePitch?: number;
  rToeCurl?: number;
}

export interface LocomotionAnimState {
  /** Instantaneous ground speed (m/s). */
  speedMps?: number;
  /** Signed forward/backward velocity in character frame (m/s, negative = backpedal). */
  forwardSpeedMps?: number;
  /** Signed lateral strafe velocity in character frame (m/s, + = right, - = left). */
  strafeSpeedMps?: number;
  /** Angular turn rate (rad/s, + = turning left). */
  angularVelRadPerSec?: number;
  /** Ground distance moved this frame (m) for zero-skate phase locking. */
  distanceDeltaM?: number;
  /** Normalized mood (0..1, 0.5 neutral). */
  mood01?: number;
  /** Normalized energy (0..1, 0.7 rested). */
  energy01?: number;
  /** Whether first-person POV footwork (strafe/backpedal/turn-in-place) is active. */
  isFirstPerson?: boolean;
  /** True when feet are grounded. */
  grounded?: boolean;
}

export interface FullAnimationInput {
  /** Hold the fitted standing stance through small root shifts. */
  /** Keep the floor relative to the actor's authored vertical placement. */
  localFloor?: boolean;
  /** Raised pose relative to the shared floor, in metres. Zero disables the support. */
  supportLift?: number;
  /** Difference between the two actors' fitted sole planes, in metres. */
  supportSoleDelta?: number;
  /** Plant the standing partner during a supported preview. */
  supportStanding?: boolean;
  /** Transient world-space step offsets for the two feet, relative to the moving root. */
  retreatFeet?: readonly [THREE.Vector3Like, THREE.Vector3Like] | null;
  plantFeet?: boolean;
  fitHandReach?: boolean;
  /** World-space inward normal for the active hand when walking abreast. */
  pairPalm?: { side: 'left' | 'right'; inward: THREE.Vector3Like; raised: boolean } | null;
  bodyLoop?: BodyAnimationId;
  seatLegs?: 'relaxed' | 'crossed' | 'tucked';
  leftHandPose?: HandPoseId;
  rightHandPose?: HandPoseId;
  leftFingerCurl?: number;
  leftFingerSpread?: number;
  rightFingerCurl?: number;
  rightFingerSpread?: number;
  bodyParts?: BodyPartRotationOffsets;
  breathing?: {
    rateBpm?: number;
    depth?: number;
    exertionPct?: number;
    sighTrigger?: number;
  };
  eyes?: {
    gazeMode?: GazeMode;
    gazeYaw?: number;
    gazePitch?: number;
    convergence?: number;
    blinkL?: number;
    blinkR?: number;
    wideEyes?: number;
    eyeSquint?: number;
    pupilDilation?: number;
  };
  face?: {
    smile?: number;
    frown?: number;
    pout?: number;
    browsUp?: number;
    browsFurrow?: number;
    nostrilFlare?: number;
    cheekPuff?: number;
    neckStrain?: number;
  };
  physiology?: {
    heartRateBpm?: number;
    flushOverride?: number;
  };
  reactiveExpressions?: boolean;
  naturalRhythm?: boolean;
  oral?: Partial<OralAnimationInput>;
  activeModAnimationId?: string | null;
  motionIntensity?: number;
  motionRhythm?: number;
  motionPhaseOffsetRad?: number;
  locomotion?: LocomotionAnimState;
}

export interface RigPlaybackOptions {
  paused?: boolean;
  speed?: number;
}

export interface RigDebugOverlayOptions {
  anatomyLayer?: 'organs' | 'skeleton' | 'musculature' | 'circulation';
  showBones?: boolean;
  showMuscles?: boolean;
  wireframe?: boolean;
}

export type HumanoidJointKey =
  | 'nose'
  | 'neck'
  | 'head'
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

export interface Rig3DLiveMotionState {
  bodyLoop: BodyAnimationId;
  motionTime: number;
  breathWave: number;
  blinkL: number;
  blinkR: number;
  gazeYaw: number;
  gazePitch: number;
  eyeSquint: number;
  jawOpen: number;
  tailEnergy: number;
  wingEnergy: number;
}

export type JointWorldMap = Partial<Record<HumanoidJointKey, THREE.Vector3>>;

export interface Rig3DInstance {
  /** The painted anime face (Phase 4), when the style paints one: repaint stats, face frame and probe switches. */
  paintedFace?: import('./painted-face').PaintedFace | null;
  fabricPaused?: () => boolean;
  fabric?: import('./fabric-motion').FabricMotion;
  garments?: import('./garment-motion').GarmentMotion;
  adjustments?: import('./garment-adjustments').GarmentAdjustments;
  dressing?: import('./jacket-dressing').JacketDressing;
  syncJacket?: (stowed: boolean, values: import('@lifesim/bundled').HandleValues) => boolean;
  beginDressing?: (fromFloor: boolean, finish: import('./jacket-dressing').DressingFinish) => void;
  beginGarmentAction?: (key: import('@lifesim/bundled').HandleKey, to: number, finish: (success: boolean, message: string) => void) => void;
  readonly adultContactsAllowed?: boolean;
  kind: 'procedural' | 'vrm';
  root: THREE.Group;
  applyPose: (pose: SkeletonPose) => void;
  /**
   * Pose the body from joints in space: ahead is +Z, its own left +X, in metres. `quick` follows at once, for joints that
   * already move smoothly. False if this body can't be posed that way, and nothing was changed.
   */
  applyJoints?: (joints: import('./joint-pose').BodyJoints, options?: import('./joint-pose').JointPoseOptions & { quick?: boolean }) => boolean;
  setExpression?: (expr: string) => void;
  setOralState?: (state: Partial<OralAnimationInput>) => void;
  setAnimationState?: (state: Partial<FullAnimationInput>) => void;
  setMakeup?: (config: MakeupConfig) => void;
  setPlayback?: (opts: RigPlaybackOptions) => void;
  setDebugOverlay?: (opts: RigDebugOverlayOptions) => void;
  setLookAtTarget?: (worldPos: THREE.Vector3 | null) => void;
  tentacleRadius?: number;
  greetWithTentacle?: (goal: THREE.Vector3, weight: number) => number;
  setHandIkTarget?: (
    side: 'left' | 'right',
    worldPos: THREE.Vector3 | null,
    handPose?: HandPoseId,
    opts?: { wrapPole?: boolean; elbowPoleWorld?: THREE.Vector3 | null },
  ) => void;
  attachPropToSocket?: (socket: InteractionSocketId, object: THREE.Object3D) => () => void;
  getSolePlane?: () => number;
  /** Lowest visible foot and shoe vertex in world space, for static stage shadows. */
  setFurnitureSupport?: (support?: import('./furniture-support').FurnitureSupport, immediate?: boolean, changeOfFrame?: THREE.Matrix4) => void;
  getPosedSoleY?: () => number | undefined;
  /** Current lower support points in world space, reused on subsequent frames. */
  getStageContacts?: () => readonly THREE.Vector3[];
  getBraceFit?: () => Readonly<{ top: number; step: number }> | undefined;
  getInteractionSockets?: () => Record<InteractionSocketId, SocketTransform>;
  getSaliva?: () => import('./saliva').SalivaReading;
  requestSpit?: () => boolean;
  getOralDebugMetrics?: () => OralDebugMetrics | null;
  getAnatomyTelemetry?: () => AnatomyTelemetry | null;
  getOrifices?: () => Rig3DOrificeDefinition[];
  setOrificeState?: (id: string, state: Partial<Rig3DOrificeInput>) => void;
  setAllOrifices?: (map: Record<string, Partial<Rig3DOrificeInput>>) => void;
  resetAllOrifices?: () => void;
  getOrificeState?: (id: string) => Rig3DOrificeInput | null;
  getOrificeMetrics?: (id?: string) => Record<string, Rig3DOrificeMetrics>;
  /** A pair preview can queue the receiving rig's surface pass until clearance is known. Drain within this frame. */
  update: (
    dtSeconds: number,
    elapsedSeconds: number,
    deferSurfaces?: (finish: () => void) => void,
    snapBody?: boolean,
    stride?: import('../garment-stride').RoomStride,
  ) => void;
  updateVisibility?: (camera?: THREE.Camera) => void;
  getJointWorldPositions: () => JointWorldMap;
  /** Optional live 3D animation/eye/jaw state for single-source-of-truth 2D puppet sync. */
  getLiveMotionState?: () => Rig3DLiveMotionState | null;
  getQuadrupedLoad?: () => import('./hindquarter-profile').QuadrupedLoad;
  /** Optional posed geometry for the Studio collision inspector. */
  readonly contactLayout?: import('./body-clearance').ContactLayout;
  getBoundingMetrics: () => { minY: number; maxY: number; centerY: number; height: number };
  /** Pose signals (hip flexion/abduction, cleft spread) from the last update (T-2518). */
  getPoseSignals?: () => Rig3DPoseSignals;
  /** Optional projected 3D anatomy landmarks returned by active mods/attachments. */
  getAnatomyLandmarks?: () => import('./mod-hooks').Rig3DAnatomyLandmark[];
  /** Register a torso surface region; null when refused (e.g. adult-only on a character under 18). */
  registerSurfaceRegion?: (spec: Rig3DSurfaceRegionSpec) => Rig3DSurfaceRegionHandle | null;
  /** Pose correctives on torso_skin and their current influences. */
  getSurfaceCorrectives?: () => Array<{ id: string; influence: number }>;
  /** Register a body port (T-2519); null when refused (adult-only on a character under 18, bad spec). */
  registerPort?: (spec: Rig3DPortSpec) => Rig3DPortHandle | null;
  /** Ports on this rig (the mouth adapter is not listed; it is the 'mouth' orifice). */
  getPorts?: () => Rig3DPortHandle[];
  getPortMetrics?: (id: string) => Rig3DPortMetrics | null;
  /** Live world-space inspection path for the mouth or a registered body port (T-2521). */
  getInspectionPort?: (id: string) => Rig3DInspectionPort | null;
  /** Put a hand on a port, or take it away with null. Several hands may work one port at once. False when refused. */
  setPortFingers?: (source: Rig3DHandSource, spec: Rig3DFingerEffectorSpec | null, owner?: symbol) => boolean;
  getPortFingers?: () => Rig3DFingerEffectorStatus[];
  /** Object profiles this character may use (adult-only ones only for adults with an enabled 18+ edition). */
  getSceneShapes?: () => Rig3DObjectShapeSpec[];
  getObjectProfiles?: () => Rig3DObjectProfile[];
  /** Soft-tissue spring bones on this rig (T-2520). */
  getSoftBodies?: () => Rig3DSoftBodyStatus[];
  /** Per-character jiggle (0–150 % per region), firmness and the secondary-motion toggle; partial updates merge. */
  setSoftTissueSettings?: (settings: Rig3DSoftTissueSettingsPatch) => void;
  getSoftTissueSettings?: () => Rig3DSoftTissueSettings;
  /** Synchronize X-Ray, Cutaway, Interior Scope, and Probe Light visibility & cavity lighting uniforms. */
  setInspectionVisibility?: (opts: { xray?: boolean; cutaway?: boolean; interiorPortId?: string | null; probeLight?: boolean }) => void;
  /** Inspect dynamic port canal culling telemetry. */
  getPortCullingStats?: () => { totalPorts: number; activeCanals: number; culledCanals: number; savedTriangles: number };
  /** Press, grab, pinch or pull the skin. Replaces a contact with the same id. False when refused. */
  addSkinContact?: (contact: Rig3DSkinContact) => boolean;
  /**
   * Solids the scene places in the world (T-2548), by source: each replaces that source's list and stays until
   * replaced (pass [] to clear). They push soft tissue, and where they meet the torso skin they shape it; soft bodies
   * listed in each other's `collidesWith` flatten against each other. Adult-only colliders are refused under 18.
   */
  setSceneColliders?: (source: string, colliders: readonly Rig3DSceneCollider[]) => void;
  getSceneColliders?: () => Rig3DSceneCollider[];
  /** Release one contact; it relaxes back over its recoverySec. */
  removeSkinContact?: (id: string) => boolean;
  /** Release every contact, or only those from one source. */
  clearSkinContacts?: (source?: string) => void;
  getSkinContacts?: () => Rig3DSkinContactStatus[];
  /** Animated surface channels (T-2527): see the attachment context's `setDetailChannel` / `setTintChannel`. */
  setDetailChannel?: (id: string, value: number) => boolean;
  setTintChannel?: (id: string, colorHex: string | null, strength: number) => boolean;
  setWetnessChannel?: (id: string, value01: number) => boolean;
  getSurfaceChannel?: (id: string) => { detail: number | null; tint: { color: string; strength: number } | null; wetness: number | null };
  /** Exported attachment & soft-body colliders for pair interactions. */
  getExportedColliders?: () => Rig3DSceneCollider[];
  /** Shared UV fluid simulation & orifice reservoir system. */
  fluidSystem?: import('./fluid-system').Rig3DFluidSystem;
  /** Live oral/tongue world effector. */
  getOralEffector?: () => import('./oral-anatomy').OralEffectorState;
  /** Mount group, head bone, and effector accessor for modular oral attachments. */
  getOralMount?: () => {
    group: THREE.Group;
    headBone: THREE.Bone;
    getEffectorWorld: () => import('./oral-anatomy').OralEffectorState;
    jawOpen?: number;
    throatExpansion?: number;
    deepInsertionMm?: number;
    lowerOralPivot?: THREE.Object3D;
    setHideBaseTongue?: (hide: boolean) => void;
  };
  /** Declarative adaptive rig descriptor and derived topology metrics. */
  getBodyPlan?: () => import('./body-plan').BodyPlanDescriptor;
  getTopologyMetrics?: () => import('./body-plan').TopologyMetrics;
  getCirculatoryFluid?: () => import('./fluid-system').CirculatoryFluidProfile;
  setOrganFillState?: (patch: { stomachFill01?: number; bladderFill01?: number; bowelFill01?: number }) => void;
  getOrganFillState?: () => { stomachFill01: number; bladderFill01: number; bowelFill01: number };
  /** Resolve a named site ('belly', 'gluteL', 'chestR', 'pelvisPosterior', ...) plus a tangent offset (mm). */
  resolveSkinSite?: (site: string, offsetMm?: { u?: number; v?: number }) => Rig3DSkinSite | null;
  getAnatomyFrameStats?: () => Rig3DAnatomyFrameStats;
  /** Focus boost (T-2531)... */
  setDetailFocus?: (point: THREE.Vector3 | null, radiusMm?: number) => string | null;
  /** Camera distance for the distance LOD when no camera reaches `updateVisibility`. */
  setDetailViewDistance?: (metres: number) => void;
  /** Subtle lower-torso distension deformer for extended elastic modes (anatomy-neutral). */
  setAbdomenDistension?: (spec: { active: boolean; depthMm: number; radiusMm: number; lateralMm?: number; elevationMm?: number }) => void;
  /** Continuous anterior cervical/esophageal bulge synchronized across head_skin & torso_skin seam. */
  setNeckThroatDistension?: (spec: { active: boolean; depthMm: number; radiusMm: number; lateralMm?: number }) => void;
  /** Toggle port solver elastic ceiling mode ('realistic' default vs 'extended'). */
  setElasticStretchMode?: (mode: 'realistic' | 'extended') => void;
  /**
   * Run this rig at its own Anatomy Detail preset (T-2554), or null to follow the device setting again. Applies like a
   * setting change: regions, ports, soft tissue and appendages re-plan in place, with no rebuild of the rig.
   */
  setDetailPreset?: (preset: AnatomyDetailPreset | null) => void;
  /**
   * Hand attachments new customAnatomy values without a rebuild (T-2554). True when every changed key is one a mounted
   * attachment declared live (liveCustomAnatomyKeys) and Base itself does not build from; false means rebuild the rig.
   */
  setCustomAnatomy?: (next: Record<string, string | boolean | number> | undefined) => boolean;
  /** Toggle visibility of head/hair/face accessories (e.g., First-Person POV camera). */
  setHeadVisible?: (visible: boolean) => void;
  /**
   * Preview a palette that differs only in body proportions this rig can show live (chest size) and in live
   * customAnatomy (T-2554): the torso takes the body morph's change as a deformer. It is a preview: rebuild the rig
   * with the palette once the slider is let go. False means rebuild now.
   */
  previewPalette?: (next: RigPalette) => boolean;
  /** Live pigment on the shared skin. Omitted entries reset to natural. */
  setNailFinishes?: (next: Pick<RigPalette, 'fingernails' | 'toenails'>) => void;
  /** Exact fit-only edit. False requests a rebuild for unsupported hooks or an active body preview. */
  refitGarments?: (easePct: number, drapePct: number) => boolean;
  /** Incremental live hair geometry rebuild (style/bangs/back/texture) without rebuilding body/skeleton. */
  updateHairLive?: (nextPal: RigPalette) => boolean;
  /** Incremental live garment color update (top/bottom/accents) without rebuilding geometry. */
  updateGarmentColorsLive?: (nextPal: RigPalette) => boolean;
  /** They are small on the screen: leave out the work on their elbows and inside their mouth. */
  setFar?: (far: boolean) => void;
  /** Clothes and hair from dry (0) to dripping (1), and how dirty and faded the clothes are, without a rebuild. */
  setWet?: (wetness: number, worn?: Pick<RigPalette, 'grime' | 'faded' | 'stains'>) => void;
  getDetailState?: () => Rig3DDetailState;
  /**
   * Mesh quality of the torso skin as it is drawn at rest (T-2546): folded triangles, slivers, short edges, creases.
   * Pass a surface region id to inspect only its footprint. Null when the rig has no torso skin or the id is unknown.
   */
  inspectMeshQuality?: (regionId?: string) => MeshQualityReport | null;
  /**
   * Whether a region's centre disc rises above, follows or caves below the skin round it (T-2547), on the shape as drawn
   * (after torso deformers). Null for an unknown region or too little skin.
   */
  inspectSurfaceBulge?: (regionId: string, options: SurfaceBulgeOptions) => SurfaceBulgeReport | null;
  dispose: () => void;
}
