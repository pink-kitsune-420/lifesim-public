import * as THREE from 'three';
import type { AnatomyDetailLevel } from '../anatomy-detail';
import type { PostureBodyPlanId, PostureStanceId } from '../species-posture-adapter';

export type { PostureBodyPlanId, PostureStanceId };

/** Dynamic slot identifier (`'A'..'Z'`, `'actor-27'`, ...). No hard 2|3|4 cap. */
export type ActorSlotId = string;

/** Automatic LOD tiers assigned across an unbounded `N`-actor roster. */
export type LodTier = 'high' | 'medium' | 'low' | 'crowd-proxy';

export type AnchorSocketId =
  | 'pelvis_front'
  | 'pelvis_rear'
  | 'hips_l'
  | 'hips_r'
  | 'waist_l'
  | 'waist_r'
  | 'chest_front'
  | 'shoulder_l'
  | 'shoulder_r'
  | 'neck_base'
  | 'mouth'
  | 'cheek_l'
  | 'cheek_r'
  | 'head_top'
  | 'hand_l'
  | 'hand_r'
  | 'knee_l'
  | 'knee_r'
  | 'back_mid'
  | 'back_upper_l'
  | 'back_upper_r'
  | 'back_lower_l'
  | 'back_lower_r'
  | `furniture:${string}`
  | `mod:${string}`;

export type FurnitureKind = 'none' | 'bed' | 'couch' | 'chair' | 'bench' | 'table' | 'wall';

export interface FurnitureAnchorDef {
  readonly id: `furniture:${string}`;
  readonly kind: Exclude<FurnitureKind, 'none'>;
  /** Local position relative to the furniture placement origin (metres, +Y up, +Z forward). */
  readonly localPos: readonly [number, number, number];
  /** Outward facing direction vector in furniture local space. */
  readonly localNormal: readonly [number, number, number];
  /** Recommended posture stance when anchored here. */
  readonly stance: PostureStanceId;
}

export interface FurnitureBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface FurnitureSpec {
  readonly kind: Exclude<FurnitureKind, 'none'>;
  /** Solid surface collision volume (local metres) used for thigh/torso clearance. */
  readonly bounds: FurnitureBounds;
  /** Top elevation of the seating/support surface in local metres. */
  readonly seatTopY?: number;
  /** Front face Z coordinate of a solid backrest in local metres (actors stay >= backrestFrontZ + clearance). */
  readonly backrestFrontZ?: number;
  /** Horizontal thickness of each side armrest inset from `bounds.minX`/`bounds.maxX` (metres). */
  readonly armrestInsetX?: number;
  readonly anchors: readonly FurnitureAnchorDef[];
}

export interface FurniturePlacement {
  readonly kind: FurnitureKind;
  readonly position: readonly [number, number, number];
  readonly yawRad?: number;
}

/** Parametric furniture anchor sockets & surface bounds for multi-actor alignment. */
export const FURNITURE_ANCHORS: Readonly<Record<Exclude<FurnitureKind, 'none'>, FurnitureSpec>> = Object.freeze({
  bed: {
    kind: 'bed',
    bounds: { minX: -0.95, maxX: 0.95, minY: 0, maxY: 0.56, minZ: -1.0, maxZ: 1.0 },
    seatTopY: 0.56,
    backrestFrontZ: -0.92,
    armrestInsetX: 0,
    anchors: [
      { id: 'furniture:bed_edge', kind: 'bed', localPos: [0, 0.56, 0.96], localNormal: [0, 0, 1], stance: 'sit' },
      { id: 'furniture:bed_center', kind: 'bed', localPos: [0, 0.56, 0], localNormal: [0, 1, 0], stance: 'recline' },
      { id: 'furniture:bed_left', kind: 'bed', localPos: [-0.42, 0.56, 0.1], localNormal: [0, 1, 0], stance: 'recline' },
      { id: 'furniture:bed_right', kind: 'bed', localPos: [0.42, 0.56, 0.1], localNormal: [0, 1, 0], stance: 'recline' },
    ],
  },
  couch: {
    kind: 'couch',
    bounds: { minX: -1.05, maxX: 1.05, minY: 0, maxY: 0.48, minZ: -0.45, maxZ: 0.45 },
    seatTopY: 0.48,
    backrestFrontZ: -0.25,
    armrestInsetX: 0.16,
    anchors: [
      { id: 'furniture:couch_seat', kind: 'couch', localPos: [0, 0.48, 0.14], localNormal: [0, 0, 1], stance: 'sit' },
      { id: 'furniture:couch_seat_l', kind: 'couch', localPos: [-0.32, 0.48, 0.14], localNormal: [0, 0, 1], stance: 'sit' },
      { id: 'furniture:couch_seat_c', kind: 'couch', localPos: [0, 0.48, 0.14], localNormal: [0, 0, 1], stance: 'sit' },
      { id: 'furniture:couch_seat_r', kind: 'couch', localPos: [0.32, 0.48, 0.14], localNormal: [0, 0, 1], stance: 'sit' },
      { id: 'furniture:couch_back', kind: 'couch', localPos: [0, 0.86, -0.36], localNormal: [0, 0, 1], stance: 'sit' },
    ],
  },
  chair: {
    kind: 'chair',
    bounds: { minX: -0.28, maxX: 0.28, minY: 0, maxY: 0.46, minZ: -0.26, maxZ: 0.26 },
    seatTopY: 0.46,
    backrestFrontZ: -0.2,
    armrestInsetX: 0,
    anchors: [
      { id: 'furniture:chair_seat', kind: 'chair', localPos: [0, 0.46, 0.04], localNormal: [0, 0, 1], stance: 'sit' },
      { id: 'furniture:chair_back', kind: 'chair', localPos: [0, 0.88, -0.24], localNormal: [0, 0, 1], stance: 'sit' },
    ],
  },
  bench: {
    kind: 'bench',
    bounds: { minX: -0.8, maxX: 0.8, minY: 0, maxY: 0.46, minZ: -0.28, maxZ: 0.28 },
    seatTopY: 0.46,
    armrestInsetX: 0,
    anchors: [
      { id: 'furniture:bench_top', kind: 'bench', localPos: [0, 0.46, 0], localNormal: [0, 1, 0], stance: 'sit' },
      { id: 'furniture:bench_seat_l', kind: 'bench', localPos: [-0.36, 0.46, 0.04], localNormal: [0, 0, 1], stance: 'sit' },
      { id: 'furniture:bench_seat_r', kind: 'bench', localPos: [0.36, 0.46, 0.04], localNormal: [0, 0, 1], stance: 'sit' },
      { id: 'furniture:bench_edge', kind: 'bench', localPos: [0, 0.46, 0.26], localNormal: [0, 0, 1], stance: 'sit' },
    ],
  },
  table: {
    kind: 'table',
    bounds: { minX: -0.8, maxX: 0.8, minY: 0, maxY: 0.76, minZ: -0.45, maxZ: 0.45 },
    anchors: [{ id: 'furniture:table_edge', kind: 'table', localPos: [0, 0.76, 0.46], localNormal: [0, 0, 1], stance: 'stand' }],
  },
  wall: {
    kind: 'wall',
    bounds: { minX: -1.6, maxX: 1.6, minY: 0, maxY: 2.4, minZ: -0.15, maxZ: 0 },
    anchors: [
      { id: 'furniture:wall_back', kind: 'wall', localPos: [0, 0.95, 0.06], localNormal: [0, 0, 1], stance: 'stand' },
      { id: 'furniture:wall_hand_l', kind: 'wall', localPos: [-0.36, 1.32, 0.02], localNormal: [0, 0, 1], stance: 'stand' },
      { id: 'furniture:wall_hand_r', kind: 'wall', localPos: [0.36, 1.32, 0.02], localNormal: [0, 0, 1], stance: 'stand' },
    ],
  },
});

const _furnVec = new THREE.Vector3();

/** Find a furniture anchor definition by socket ID (`furniture:bed_edge`, etc.). */
export function findFurnitureAnchorDef(socketId: AnchorSocketId): FurnitureAnchorDef | null {
  if (!socketId.startsWith('furniture:')) return null;
  for (const spec of Object.values(FURNITURE_ANCHORS)) {
    const found = spec.anchors.find((a) => a.id === socketId);
    if (found) return found;
  }
  return null;
}

/** Resolve a `furniture:*` socket to world coordinates given a placement origin & yaw. */
export function resolveFurnitureSocketWorld(
  placement: FurniturePlacement,
  socketId: AnchorSocketId,
  out = new THREE.Vector3(),
): { position: THREE.Vector3; normal: THREE.Vector3; stance: PostureStanceId } | null {
  if (placement.kind === 'none') return null;
  const spec = FURNITURE_ANCHORS[placement.kind];
  const anchor = spec.anchors.find((a) => a.id === socketId) ?? findFurnitureAnchorDef(socketId);
  if (!anchor) return null;
  const yaw = placement.yawRad ?? 0;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const lx = anchor.localPos[0];
  const ly = anchor.localPos[1];
  const lz = anchor.localPos[2];
  out.set(placement.position[0] + lx * c + lz * s, placement.position[1] + ly, placement.position[2] - lx * s + lz * c);
  const nx = anchor.localNormal[0];
  const ny = anchor.localNormal[1];
  const nz = anchor.localNormal[2];
  const normal = _furnVec
    .clone()
    .set(nx * c + nz * s, ny, -nx * s + nz * c)
    .normalize();
  return { position: out, normal, stance: anchor.stance };
}

/** Convert zero-based actor index to canonical dynamic slot ID (`0..25 -> 'A'..'Z'`, `26+ -> 'actor-27'`). */
export function slotIdForIndex(index: number): ActorSlotId {
  const safe = Math.max(0, Math.floor(index));
  if (safe < 26) return String.fromCharCode(65 + safe);
  return `actor-${safe + 1}`;
}

/** Parse a canonical slot ID back to its zero-based index (returns `-1` for unknown custom names). */
export function indexForSlotId(slotId: ActorSlotId): number {
  if (/^[A-Z]$/.test(slotId)) return slotId.charCodeAt(0) - 65;
  const match = /^actor-(\d+)$/.exec(slotId);
  if (match) {
    const n = Number(match[1]);
    if (Number.isSafeInteger(n) && n >= 1) return n - 1;
  }
  return -1;
}

export interface ActorRoleSpec {
  roleId: string;
  label: string;
  preferredStances: readonly PostureStanceId[];
  canEscalatePosture: boolean;
  allowContact: boolean;
  adultOnly?: boolean;
}

export interface AnchorConstraint {
  id: string;
  kind: 'contact' | 'align-axis' | 'proximity' | 'support';
  fromRole: string;
  fromSocket: AnchorSocketId;
  /** Another actor roleId, or `'scene'` for furniture anchors. */
  toRole: string;
  toSocket: AnchorSocketId;
  priority: number;
  targetGapMm?: number;
  maxTensionMm?: number;
  stiffness01?: number;
  /** Constrain horizontal correction strictly along `fromRole`'s local lateral X axis. */
  lateralOnly?: boolean;
  /** Do not rotate `fromRole` yaw toward `toRole` (keeps seated couch/bench actors facing forward). */
  preserveFacing?: boolean;
  adultOnly?: boolean;
}

export interface HandGripSpec {
  roleId: string;
  side: 'left' | 'right';
  targetRole: string;
  targetSocket: AnchorSocketId;
  pose: 'open' | 'cylinder-grip' | 'palm-rest' | 'pinch' | 'interlace';
  mirrorWhenLateral?: boolean;
}

export interface GazeSpec {
  roleId: string;
  targetRole: string | 'camera' | 'forward';
  targetSocket?: AnchorSocketId;
  weight01: number;
}

export interface RhythmDriver {
  id: string;
  waveform: 'sine' | 'pulse' | 'breath' | 'sway' | 'organic';
  bpm: number;
  phaseOffset01: number;
  targets: readonly {
    roleId: string;
    channel: 'pelvis_z' | 'pelvis_y' | 'spine_pitch' | 'head_nod' | 'sway_x';
    amplitude: number;
  }[];
}

export interface ActivityGraph {
  id: string;
  version: 1;
  label: string;
  category: 'platonic' | 'romance' | 'group' | 'care' | 'sparring' | 'intimate-18+';
  adultOnly: boolean;
  minActors: number;
  /** `null` = unlimited dynamic expansion (circles, dances, crowds, ensembles). */
  maxActors: number | null;
  furniture?: { kind: FurnitureKind; optional?: boolean };
  roles: readonly ActorRoleSpec[];
  expansionRoleTemplate?: ActorRoleSpec;
  constraints: readonly AnchorConstraint[];
  handGrips: readonly HandGripSpec[];
  gaze: readonly GazeSpec[];
  rhythm?: RhythmDriver;
}

export interface LodTierAssignment {
  slotId: ActorSlotId;
  tier: LodTier;
  anatomyDetail: Exclude<AnatomyDetailLevel, 'ultra'>;
  softTissueHz: number;
  enableContactSolver: boolean;
  enableDqs: boolean;
  /** Update cadence divider (`1` = every tick, `2` = half rate, `4` = quarter rate). */
  updateStride: 1 | 2 | 4;
}

export interface LodBudgetPolicy {
  maxHigh: number;
  maxMedium: number;
  maxLow: number;
  stepDownMs: number;
  stepUpMs: number;
  hysteresisFrames: number;
}

export interface ChoreographyActorInput {
  slotId: ActorSlotId;
  roleId?: string;
  position: readonly [number, number, number];
  yawRad: number;
  scale?: number;
  bodyPlan?: PostureBodyPlanId | string;
  stance?: PostureStanceId;
  canEscalatePosture?: boolean;
  allowContact: boolean;
  age?: number;
  isCameraFocus?: boolean;
  distanceToCamera?: number;
  /** Optional body capsule radius in metres (defaults to `0.24 * scale`). */
  capsuleRadiusM?: number;
}

export interface ChoreographySolvedActor {
  slotId: ActorSlotId;
  roleId: string;
  position: [number, number, number];
  yawRad: number;
  stance: PostureStanceId;
  escalated: boolean;
  escalationReason?: string;
  bolsterHeightM: number;
  seatHeightM?: number;
  carriedBySlot?: ActorSlotId;
  spinePitchRad: number;
  spineYawRad: number;
  gazeTarget: [number, number, number] | null;
  leftHandTarget: {
    position: [number, number, number];
    pose: HandGripSpec['pose'];
    wrapPole?: boolean;
    targetRole?: string;
    targetSocket?: AnchorSocketId;
  } | null;
  rightHandTarget: {
    position: [number, number, number];
    pose: HandGripSpec['pose'];
    wrapPole?: boolean;
    targetRole?: string;
    targetSocket?: AnchorSocketId;
  } | null;
  rhythmOffsets: {
    pelvisZ: number;
    pelvisY: number;
    spinePitch: number;
    headNod: number;
    swayX: number;
  };
  contactSolverActive: boolean;
  lod: LodTierAssignment;
}

export interface ChoreographySolveInput {
  actors: readonly ChoreographyActorInput[];
  constraints?: readonly AnchorConstraint[];
  handGrips?: readonly HandGripSpec[];
  gaze?: readonly GazeSpec[];
  rhythm?: RhythmDriver;
  furniture?: FurniturePlacement;
  cameraPosition?: readonly [number, number, number];
  timeSeconds?: number;
  frameMs?: number;
  lodPolicy?: Partial<LodBudgetPolicy>;
  /** Optional active LOD step-down level (`0..2`) supplied by `LodHysteresisController`. */
  lodStepDown?: number;
  /** Max relaxation passes (default `4`). */
  iterations?: number;
}

export interface ChoreographySolveResult {
  actors: ChoreographySolvedActor[];
  actorMap: Record<ActorSlotId, ChoreographySolvedActor>;
  activeConstraintCount: number;
  droppedConstraintCount: number;
  separationPassMoved: boolean;
  furnitureAdjustedCount: number;
  lodAssignments: LodTierAssignment[];
}
