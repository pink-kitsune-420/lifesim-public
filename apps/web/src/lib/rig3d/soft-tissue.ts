// Soft tissue (T-2520): spring-bone secondary motion that the GPU skins. Each soft body claims one spare bone of the
// rig's skeleton, parented under its `parentBone` at the tissue's rest position. Skin weights are painted
// procedurally with a smooth ellipsoid falloff and blended into the existing four influences, so the vertex shader
// moves the tissue and there is no per-frame CPU pass over the torso.
//
// The solver integrates a spring/damper on the body's offset (and, for rotational bodies, a twist) in the parent
// bone's frame, implicitly in the spring and damper and explicitly in the forcing, at fixed substeps:
//   m·x'' = −K(x − x_contact) − C·x' + jiggle·m·(g_parent − g_parent,rest − a_parent) + colliders
// where a_parent is the parent's world acceleration at the tissue, g_parent is gravity seen from the parent bone
// (so tissue sags toward the back lying supine, toward the floor on all fours, and toward the head upside down), and
// g_parent,rest is the standing gravity the modelled rest shape already includes. A soft clamp keeps |x| under
// `maxOffsetMm`. Base registers anatomy-neutral presets (glutes, belly, inner thighs and a chest pair whose mass
// follows chest size); add-ons extend them through `registerSoftBody`.
import * as THREE from 'three';
import { normalizeSkinInfluences } from './surface-regions';
import type { AnatomyDetailPreset } from './anatomy-detail';
import { placeCollider, placedSignedDistanceMm, type PlacedCollider, type Rig3DColliderShape } from './collider-shapes';

const MM = 0.001;
const G = 9.81;

export type Rig3DSoftRegionGroup = 'chest' | 'glutes' | 'belly' | 'thighs' | 'other';
export const RIG3D_SOFT_REGION_GROUPS: readonly Rig3DSoftRegionGroup[] = ['chest', 'glutes', 'belly', 'thighs', 'other'];

/** One value for every axis, or one per axis of the parent bone's frame (x lateral, y up, z forward). */
export type Rig3DSoftAxisValue = number | { x: number; y: number; z: number };

export interface Rig3DSoftBodyCollider {
  /** Bone the collider rides on. */
  bone: string;
  /** Sphere radius, or the shape's radius when `shape` is set (mm). */
  radiusMm: number;
  /** Centre in the bone's local frame (mm). */
  offset: [number, number, number];
  /** Any collider shape (T-2548); a sphere of `radiusMm` when missing. */
  shape?: Rig3DColliderShape;
  /** Shape rotation in the bone's frame (degrees, XYZ order). */
  rotationDeg?: [number, number, number];
}

/** A collider placed in the world by the scene (a prop, furniture, another character's limb), set every frame. */
export interface Rig3DWorldCollider {
  id: string;
  shape: Rig3DColliderShape;
  /** Shape frame → world (metres), rigid. */
  matrixWorld: THREE.Matrix4;
  /** Only these soft-tissue groups meet it (default all). */
  regions?: Rig3DSoftRegionGroup[];
}

/** A scene collider handed to the rig (T-2548): also shapes the skin it meets unless `skin` is false. */
export interface Rig3DSceneCollider extends Rig3DWorldCollider {
  skin?: boolean;
  /** Refused on characters under 18. */
  adultOnly?: boolean;
}

/** Two soft bodies pressing on each other this frame (T-2548), world space. */
export interface Rig3DSoftBodyPairContact {
  a: string;
  b: string;
  /** Midpoint between the two tissue centres, and the unit direction from a to b. */
  point: THREE.Vector3;
  normal: THREE.Vector3;
  /** Overlap beyond the rest overlap (mm) before it was resolved. */
  penetrationMm: number;
}

export interface Rig3DSoftBodySpec {
  /** 'chestL' | 'gluteR' | 'belly' | add-on ids. Registering an existing id replaces that body. */
  id: string;
  /** 'chest' | 'hips' | 'lThigh' ... (with `parentBody`, the bone that body hangs from). */
  parentBone: string;
  /**
   * Chain under another registered body's spring bone (T-2546), e.g. a small fast body riding a larger slow one. The
   * parent body must be registered first. The chained body moves with the parent's swing, and its painted weight comes
   * out of the parent body's share. Unregistering or replacing the parent unregisters the chained body too.
   */
  parentBody?: string;
  /** Rest-pose centre of mass of the tissue (torso bind/model space, metres). */
  anchor: THREE.Vector3;
  /** Outward direction of the tissue; defaults to the horizontal direction from the parent bone to the anchor. */
  normal?: THREE.Vector3;
  /** Weight-painting ellipsoid around the anchor: across (u), up (v) and along the normal (depth), in mm. */
  radiusMm: { u: number; v: number; depth: number };
  /** Drives inertia and gravity sag (kg). */
  massKg: number;
  /** Spring stiffness (N/m), optionally per axis. */
  stiffness: Rig3DSoftAxisValue;
  /** Damper (N·s/m), optionally per axis. */
  damping: Rig3DSoftAxisValue;
  /** Hard limit of the offset (mm); a soft clamp starts at 75 % of it. */
  maxOffsetMm: number;
  /** Optional slope budget for surface displacement across the paint falloff. Dimensionless. */
  maxPaintStrain?: number;
  /** Swing + twist about a pivot behind the tissue (breasts) instead of translating (belly). */
  rotational?: boolean;
  colliders?: Rig3DSoftBodyCollider[];
  /**
   * Other soft bodies this one cannot pass through (T-2548), e.g. a pair of breasts: their tissue spheres push each
   * other apart beyond the overlap they have at rest. Listing it on either body is enough.
   */
  collidesWith?: string[];
  /**
   * How far the skin lies in front of the anchor along `normal` (mm), when the anchor sits inside the tissue. Scene
   * colliders then meet the tissue at the skin: they test a sphere of the tissue radius set back so its front touches
   * the skin, rather than one round the anchor that reaches past it.
   */
  surfaceDepthMm?: number;
  /** Group for per-region jiggle/firmness and the Anatomy Detail body set; guessed from the id when missing. */
  region?: Rig3DSoftRegionGroup;
  /** Include this attachment when the detail preset simulates only primary bodies. */
  primaryBody?: boolean;
  /** Bones whose skin may be repainted (default: the parent bone and its parent). */
  paintBones?: string[];
  /** Peak painted weight at the anchor, 0..1 (default 1). */
  weight?: number;
  /** Optional collision bounce restitution (0..0.85, default 0). */
  restitution?: number;
  /** Refused on characters under 18 (add-on bodies). */
  adultOnly?: boolean;
}

export interface Rig3DSoftBodyImpactEvent {
  bodyId: string;
  otherId: string;
  pointWorld: THREE.Vector3;
  normalWorld: THREE.Vector3;
  closingSpeedMS: number;
  penetrationMm: number;
}

export interface Rig3DSoftBodyStatus {
  id: string;
  region: Rig3DSoftRegionGroup;
  parentBone: string;
  /** The body this one is chained under, if any. */
  parentBody?: string;
  enabled: boolean;
  adultOnly: boolean;
  massKg: number;
  /** Current offset of the tissue in the parent bone's frame (mm). */
  offsetMm: [number, number, number];
  /** Twist about the lever (rad), rotational bodies only. */
  twistRad: number;
  /** Skeleton index of the spring bone. */
  boneIndex: number;
  /** Radius (mm) of the sphere that stands for the tissue in collisions, and its world centre on the last update. */
  tissueRadiusMm: number;
  centerWorld: [number, number, number];
}

export interface Rig3DSoftBodyHandle {
  readonly id: string;
  readonly spec: Readonly<Rig3DSoftBodySpec>;
  /** The spring bone (child of the parent bone). Prefer `sampleLocal` to follow the skin exactly. */
  readonly bone: THREE.Bone;
  /** Change mass, stiffness, damping, limits or shape live. A new anchor/radius/normal repaints the weights. */
  update(patch: Partial<Omit<Rig3DSoftBodySpec, 'id' | 'parentBone' | 'parentBody' | 'adultOnly'>>): void;
  /**
   * Where a rest point given in the parent bone's local frame is now, blended by the painted weight there, so a mesh
   * parented to the parent bone can follow the skin. Writes `outPos` (parent local) and, when given, `outQuat`.
   * Returns the weight used.
   */
  sampleLocal(restLocal: THREE.Vector3, outPos: THREE.Vector3, outQuat?: THREE.Quaternion): number;
  status(): Rig3DSoftBodyStatus;
  dispose(): void;
}

/** Per-character controls (Profile and Lab). Jiggle is 0..150 %, firmness multiplies stiffness (0.25..4). */
export interface Rig3DSoftTissueSettings {
  secondaryMotion: boolean;
  jigglePct: Record<Rig3DSoftRegionGroup, number>;
  firmness: Record<Rig3DSoftRegionGroup, number>;
}

/** 'natural': every region at 100 % jiggle and 1× firmness. */
export function defaultSoftTissueSettings(): Rig3DSoftTissueSettings {
  return {
    secondaryMotion: true,
    jigglePct: { chest: 100, glutes: 100, belly: 100, thighs: 100, other: 100 },
    firmness: { chest: 1, glutes: 1, belly: 1, thighs: 1, other: 1 },
  };
}

export interface Rig3DSoftTissueSettingsPatch {
  secondaryMotion?: boolean;
  jigglePct?: Partial<Record<Rig3DSoftRegionGroup, number>>;
  firmness?: Partial<Record<Rig3DSoftRegionGroup, number>>;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const sameBones = (a: readonly string[] | undefined, b: readonly string[] | undefined) =>
  a === b || (!!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]));

export function mergeSoftTissueSettings(base: Rig3DSoftTissueSettings, patch: Rig3DSoftTissueSettingsPatch = {}): Rig3DSoftTissueSettings {
  const out: Rig3DSoftTissueSettings = {
    secondaryMotion: typeof patch.secondaryMotion === 'boolean' ? patch.secondaryMotion : base.secondaryMotion,
    jigglePct: { ...base.jigglePct },
    firmness: { ...base.firmness },
  };
  for (const g of RIG3D_SOFT_REGION_GROUPS) {
    const j = patch.jigglePct?.[g];
    if (typeof j === 'number' && Number.isFinite(j)) out.jigglePct[g] = clamp(j, 0, 150);
    const f = patch.firmness?.[g];
    if (typeof f === 'number' && Number.isFinite(f)) out.firmness[g] = clamp(f, 0.25, 4);
  }
  return out;
}

export function softRegionOf(spec: Pick<Rig3DSoftBodySpec, 'id' | 'region'>): Rig3DSoftRegionGroup {
  if (spec.region && RIG3D_SOFT_REGION_GROUPS.includes(spec.region)) return spec.region;
  const id = spec.id.toLowerCase();
  if (id.startsWith('chest') || id.startsWith('breast') || id.startsWith('pec')) return 'chest';
  if (id.startsWith('glute') || id.startsWith('butt')) return 'glutes';
  if (id.startsWith('belly') || id.startsWith('abdomen')) return 'belly';
  if (id.includes('thigh')) return 'thighs';
  return 'other';
}

// ---------------------------------------------------------------------------------------------------------------
// Process-wide motion preference (Display settings): the secondary-motion toggle and reduced motion.

export interface SoftTissueMotionPreference {
  secondaryMotion: boolean;
  reducedMotion: boolean;
}
let motionPref: SoftTissueMotionPreference = { secondaryMotion: true, reducedMotion: false };
const motionListeners = new Set<(p: SoftTissueMotionPreference) => void>();

export function getSoftTissueMotionPreference(): SoftTissueMotionPreference {
  return { ...motionPref };
}

/** Display writes this; every live rig follows at once. Reduced motion turns jiggle off. */
export function setSoftTissueMotionPreference(p: Partial<SoftTissueMotionPreference>): void {
  const next = {
    secondaryMotion: typeof p.secondaryMotion === 'boolean' ? p.secondaryMotion : motionPref.secondaryMotion,
    reducedMotion: typeof p.reducedMotion === 'boolean' ? p.reducedMotion : motionPref.reducedMotion,
  };
  if (next.secondaryMotion === motionPref.secondaryMotion && next.reducedMotion === motionPref.reducedMotion) return;
  motionPref = next;
  for (const fn of motionListeners) {
    try {
      fn({ ...motionPref });
    } catch {
      /* one rig failing must not stop the rest */
    }
  }
}

export function subscribeSoftTissueMotion(fn: (p: SoftTissueMotionPreference) => void): () => void {
  motionListeners.add(fn);
  return () => {
    motionListeners.delete(fn);
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Pure pieces: ellipsoid paint weight, the spring step and the soft clamp (unit-tested directly).

export interface SoftBodyFrame {
  anchor: THREE.Vector3;
  u: THREE.Vector3;
  v: THREE.Vector3;
  n: THREE.Vector3;
}

export function softBodyFrame(anchor: THREE.Vector3, normal: THREE.Vector3): SoftBodyFrame {
  const n = normal.clone().normalize();
  if (!(n.lengthSq() > 0.5)) n.set(0, 0, 1);
  const up = Math.abs(n.y) > 0.92 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(up, n).normalize();
  const v = new THREE.Vector3().crossVectors(n, u).normalize();
  return { anchor: anchor.clone(), u, v, n };
}

/** Smooth ellipsoid falloff (1 − r²)², C¹ at the boundary; 0 outside. */
export function ellipsoidPaintWeight(
  frame: SoftBodyFrame,
  radiusMm: { u: number; v: number; depth: number },
  x: number,
  y: number,
  z: number,
): number {
  const dx = x - frame.anchor.x;
  const dy = y - frame.anchor.y;
  const dz = z - frame.anchor.z;
  const a = (dx * frame.u.x + dy * frame.u.y + dz * frame.u.z) / (Math.max(1, radiusMm.u) * MM);
  const b = (dx * frame.v.x + dy * frame.v.y + dz * frame.v.z) / (Math.max(1, radiusMm.v) * MM);
  const c = (dx * frame.n.x + dy * frame.n.y + dz * frame.n.z) / (Math.max(1, radiusMm.depth) * MM);
  const r2 = a * a + b * b + c * c;
  if (r2 >= 1) return 0;
  const t = 1 - r2;
  return t * t;
}

const springLeverMm = (spec: Rig3DSoftBodySpec) => (spec.rotational ? Math.max(8, spec.radiusMm.depth * 0.8) : 0);

/**
 * Budget the displacement due to changing weights across the surface. The
 * peak slope of (1-r²)² is 8/(3√3) at r = 1/√3. Rotation amplifies tangential
 * travel at the skin by the ratio of surface and anchor lever lengths.
 * This local estimate omits other bones, contacts and curvature. Test the
 * posed triangles as well, especially for overlapping paint footprints.
 */
export function softTravelLimitMm(spec: Rig3DSoftBodySpec): number {
  const requested = Math.max(0.5, spec.maxOffsetMm);
  const strain = spec.maxPaintStrain;
  if (strain === undefined || !Number.isFinite(strain) || strain <= 0) return requested;
  const tangent = Math.min(spec.radiusMm.u, spec.radiusMm.v);
  const lever = springLeverMm(spec);
  const gain = lever ? 1 + Math.max(0, spec.surfaceDepthMm ?? 0) / lever : 1;
  const slope = (8 / (3 * Math.sqrt(3))) * clamp(spec.weight ?? 1, 0, 1);
  const limit = (strain * tangent) / (slope * gain);
  return Number.isFinite(limit) ? Math.max(0.5, Math.min(requested, limit)) : requested;
}

export interface SoftSpringParams {
  massKg: number;
  /** Per-axis stiffness and damping (N/m, N·s/m). */
  k: THREE.Vector3;
  c: THREE.Vector3;
  maxOffsetM: number;
}

export interface SoftSpringState {
  x: THREE.Vector3;
  v: THREE.Vector3;
  twist: number;
  twistV: number;
}

export function createSoftSpringState(): SoftSpringState {
  return { x: new THREE.Vector3(), v: new THREE.Vector3(), twist: 0, twistV: 0 };
}

/**
 * One substep. `force` is the external force (N) in the parent frame; `target` shifts the spring's rest (contacts).
 * Implicit in the spring and damper, so it is stable for any stiffness at any substep rate.
 */
export function stepSoftSpring(state: SoftSpringState, p: SoftSpringParams, force: THREE.Vector3, target: THREE.Vector3, h: number): void {
  const m = Math.max(1e-4, p.massKg);
  for (const ax of ['x', 'y', 'z'] as const) {
    const k = Math.max(0, p.k[ax]);
    const c = Math.max(0, p.c[ax]);
    const x = state.x[ax];
    const v = state.v[ax];
    const nv = (v + h * ((-k * (x - target[ax]) + force[ax]) / m)) / (1 + (h * c) / m + (h * h * k) / m);
    state.v[ax] = nv;
    state.x[ax] = x + h * nv;
  }
  softClampOffset(state, p.maxOffsetM);
}

/** Smoothly compress |x| past 75 % of the limit so it never reaches it, and drop outward velocity there. */
export function softClampOffset(state: SoftSpringState, maxOffsetM: number): void {
  const max = Math.max(1e-5, maxOffsetM);
  const r = state.x.length();
  const s = max * 0.75;
  if (r <= s) return;
  const span = max - s;
  // tanh saturates to exactly 1 in floating point for a large overshoot: keep a hair under the limit.
  const rr = Math.min(s + span * Math.tanh((r - s) / span), max * 0.999);
  state.x.multiplyScalar(rr / r);
  const dir = _v.copy(state.x).divideScalar(rr);
  const vr = state.v.dot(dir);
  if (vr > 0) state.v.addScaledVector(dir, -vr);
}
const _v = new THREE.Vector3();

function axisValue(v: Rig3DSoftAxisValue, out: THREE.Vector3): THREE.Vector3 {
  if (typeof v === 'number') return out.setScalar(Number.isFinite(v) ? Math.max(0, v) : 0);
  return out.set(Math.max(0, v?.x ?? 0), Math.max(0, v?.y ?? 0), Math.max(0, v?.z ?? 0));
}

// ---------------------------------------------------------------------------------------------------------------
// Core anatomy-neutral presets.

export interface CoreSoftBodyInput {
  /** Rest skin points with outward normals (torso model space). Missing entries skip that preset. */
  chestL?: { point: THREE.Vector3; normal: THREE.Vector3 };
  chestR?: { point: THREE.Vector3; normal: THREE.Vector3 };
  gluteL?: { point: THREE.Vector3; normal: THREE.Vector3 };
  gluteR?: { point: THREE.Vector3; normal: THREE.Vector3 };
  belly?: { point: THREE.Vector3; normal: THREE.Vector3 };
  innerThighL?: { point: THREE.Vector3; normal: THREE.Vector3 };
  innerThighR?: { point: THREE.Vector3; normal: THREE.Vector3 };
  /** 0 (flat or pectoral) .. 1 (largest): chest mass follows it. */
  chestSize01: number;
  /** 0..1 body fat (belly, thigh and glute mass). */
  bodyFat01: number;
  /** 0..1 glute fullness. */
  gluteFullness01: number;
  /** Overall body scale (1 = adult reference). */
  scale?: number;
}

/** Chest mass for a size: a flat or pectoral chest weighs ~30 g of mobile tissue and barely moves. */
export function chestMassKg(chestSize01: number): number {
  return 0.03 + 0.8 * clamp(chestSize01, 0, 1);
}

/** Per-axis damper for a damping ratio ζ: c = 2ζ√(k·m), so heavy and light tissue settle alike. */
export function dampingForRatio(stiffness: Rig3DSoftAxisValue, massKg: number, zeta: number): { x: number; y: number; z: number } {
  const k = axisValue(stiffness, new THREE.Vector3());
  const m = Math.max(1e-3, massKg);
  const c = (kk: number) => Math.round(2 * zeta * Math.sqrt(kk * m) * 1000) / 1000;
  return { x: c(k.x), y: c(k.y), z: c(k.z) };
}

/** The core neutral presets: gluteL/R, belly, innerThighL/R and a generic chestL/R. */
export function coreSoftBodyPresets(input: CoreSoftBodyInput): Rig3DSoftBodySpec[] {
  const s = clamp(input.scale ?? 1, 0.4, 1.6);
  const fat = clamp(input.bodyFat01, 0, 1);
  const glute = clamp(input.gluteFullness01, 0, 1);
  const chest = clamp(input.chestSize01, 0, 1);
  const out: Rig3DSoftBodySpec[] = [];
  const inward = (p: { point: THREE.Vector3; normal: THREE.Vector3 }, mm: number) =>
    p.point.clone().addScaledVector(p.normal.clone().normalize(), -mm * MM * s);

  for (const side of ['L', 'R'] as const) {
    const c = side === 'L' ? input.chestL : input.chestR;
    if (c) {
      const m = chestMassKg(chest);
      const depth = 18 + 24 * chest;
      out.push({
        id: `chest${side}`,
        region: 'chest',
        parentBone: 'chest',
        anchor: inward(c, depth * 0.55),
        surfaceDepthMm: depth * 0.55,
        normal: c.normal.clone(),
        radiusMm: { u: (62 + 18 * chest) * s, v: (60 + 20 * chest) * s, depth: (depth + 34) * s },
        massKg: m,
        // ~3 Hz with a developed chest; firmer up and down than sideways.
        stiffness: { x: 95, y: 112, z: 140 },
        damping: dampingForRatio({ x: 95, y: 112, z: 140 }, m, 0.28),
        maxOffsetMm: (6 + 20 * chest) * s,
        rotational: true,
        paintBones: ['chest', 'spine'],
        colliders: [{ bone: side === 'L' ? 'lUpperArm' : 'rUpperArm', radiusMm: 42 * s, offset: [side === 'L' ? 20 : -20, -70, 0] }],
        // A chest pair presses together instead of passing through (T-2548).
        collidesWith: [side === 'L' ? 'chestR' : 'chestL'],
      });
    }
    const g = side === 'L' ? input.gluteL : input.gluteR;
    if (g) {
      const m = 0.45 + 0.6 * glute + 0.5 * fat;
      out.push({
        id: `glute${side}`,
        region: 'glutes',
        parentBone: 'hips',
        anchor: inward(g, 34),
        surfaceDepthMm: 34,
        normal: g.normal.clone(),
        radiusMm: { u: 78 * s, v: 82 * s, depth: 72 * s },
        massKg: m,
        stiffness: { x: 330, y: 300, z: 380 },
        damping: dampingForRatio({ x: 330, y: 300, z: 380 }, m, 0.35),
        maxOffsetMm: (8 + 8 * glute + 4 * fat) * s,
        paintBones: ['hips', side === 'L' ? 'lThigh' : 'rThigh'],
        colliders: [{ bone: side === 'L' ? 'lThigh' : 'rThigh', radiusMm: 60 * s, offset: [0, -160, -20] }],
      });
    }
    const t = side === 'L' ? input.innerThighL : input.innerThighR;
    if (t) {
      out.push({
        id: `innerThigh${side}`,
        region: 'thighs',
        parentBone: side === 'L' ? 'lThigh' : 'rThigh',
        anchor: inward(t, 24),
        surfaceDepthMm: 24,
        normal: t.normal.clone(),
        radiusMm: { u: 48 * s, v: 80 * s, depth: 46 * s },
        massKg: 0.25 + 0.55 * fat,
        stiffness: 240,
        damping: dampingForRatio(240, 0.25 + 0.55 * fat, 0.35),
        maxOffsetMm: (4 + 6 * fat) * s,
        paintBones: [side === 'L' ? 'lThigh' : 'rThigh'],
      });
    }
  }
  if (input.belly) {
    out.push({
      id: 'belly',
      region: 'belly',
      parentBone: 'spine',
      anchor: inward(input.belly, 40),
      surfaceDepthMm: 40,
      normal: input.belly.normal.clone(),
      radiusMm: { u: (90 + 30 * fat) * s, v: (80 + 30 * fat) * s, depth: (70 + 20 * fat) * s },
      massKg: 0.35 + 1.4 * fat,
      stiffness: { x: 260, y: 220, z: 300 },
      damping: dampingForRatio({ x: 260, y: 220, z: 300 }, 0.35 + 1.4 * fat, 0.3),
      maxOffsetMm: (4 + 12 * fat) * s,
      paintBones: ['spine', 'hips'],
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The system a rig owns.

/** Optional bind-space sampling point for a fitted mesh. The value
 * is consumed immediately and may be a shared scratch vector. */
type PaintPoint = (vertex: number, x: number, y: number, z: number) => THREE.Vector3;
export interface SoftTissuePaintTarget {
  sample?: PaintPoint;
  geometry: THREE.BufferGeometry;
  /** Weights before any soft body was painted (refreshed when the geometry is rebuilt). */
  baseIndex: Uint8Array | Uint16Array;
  baseWeight: Float32Array;
}

export interface SoftTissueSystemOptions {
  bonesByName: Record<string, THREE.Bone>;
  skeleton: THREE.Skeleton;
  /** Spare bones (already in the skeleton) that soft bodies claim. */
  slots: THREE.Bone[];
  /** False for characters under 18: adult-only bodies are refused. */
  allowAdult?: boolean;
  detail?: Pick<AnatomyDetailPreset, 'softTissueHz' | 'softTissueBodies' | 'softTissueColliders'>;
  settings?: Rig3DSoftTissueSettingsPatch;
  /** Gravity in world space (default 9.81 m/s² down). */
  gravity?: THREE.Vector3;
  /** Root of the rig, whose world rotation defines "standing". */
  root?: THREE.Object3D;
  /** Follow the process-wide motion preference (default true). */
  followGlobalPreference?: boolean;
}

export interface SoftTissueContactPush {
  /** Contact centre (torso model space). */
  point: THREE.Vector3;
  /** Displacement the contact wants there (model space, metres): its low-frequency share. */
  displacement: THREE.Vector3;
}

export interface SoftTissueSystem {
  register(spec: Rig3DSoftBodySpec): Rig3DSoftBodyHandle | null;
  /**
   * Run `fn` (registrations, unregistrations) and repaint the targets once at its end instead of after every change.
   * The paint is a function of the registered bodies only, so the weights are the same; nothing in `fn` may read them.
   */
  batch<T>(fn: () => T): T;
  unregister(id: string): boolean;
  get(id: string): Rig3DSoftBodyHandle | undefined;
  list(): Rig3DSoftBodyStatus[];
  /** Paint every registered body into a skinned geometry (and keep it painted on later changes). */
  addPaintTarget(geometry: THREE.BufferGeometry, sample?: PaintPoint): void;
  /** The geometry was rebuilt: capture its fresh weights and paint them again. */
  repaint(geometry: THREE.BufferGeometry): void;
  /** Position-only refit. Keep the original weights captured before any spring was painted. */
  refit(geometry: THREE.BufferGeometry): void;
  /** Stop painting a geometry (its current, painted weights stay as they are). */
  removePaintTarget(geometry: THREE.BufferGeometry): void;
  /** A target's weights before any soft body was painted, or null if it is not a target. */
  baseSkinOf(geometry: THREE.BufferGeometry): { index: ArrayLike<number>; weight: ArrayLike<number> } | null;
  /** Painted soft-body weight of a body at a model-space point (field only). */
  weightAt(id: string, point: THREE.Vector3): number;
  setDetail(detail: Pick<AnatomyDetailPreset, 'softTissueHz' | 'softTissueBodies' | 'softTissueColliders'>): void;
  setSettings(patch: Rig3DSoftTissueSettingsPatch): void;
  getSettings(): Rig3DSoftTissueSettings;
  /** True when jiggle runs at all (settings, global toggle, reduced motion). */
  readonly active: boolean;
  /** Contacts this frame push the bodies they land on. */
  setContactPushes(pushes: readonly SoftTissueContactPush[]): void;
  /** Colliders the scene places in the world (T-2548), read on every update until replaced. */
  setWorldColliders(colliders: readonly Rig3DWorldCollider[]): void;
  /** Soft bodies that pressed on each other on the last update. */
  pairContacts(): Rig3DSoftBodyPairContact[];
  /** Export active soft-body spheres as scene colliders for partner interaction. */
  exportColliders(): Rig3DSceneCollider[];
  /** Subscribe to rapid collision impacts (e.g. slap/rebound events). */
  onImpact(cb: (ev: Rig3DSoftBodyImpactEvent) => void): () => void;
  /** Advance by dt after the body is posed; writes the spring bones. */
  update(dtSeconds: number): void;
  dispose(): void;
}

interface BodyEntry {
  spec: Rig3DSoftBodySpec;
  region: Rig3DSoftRegionGroup;
  slot: THREE.Bone;
  slotIndex: number;
  parent: THREE.Bone;
  parentIndex: number;
  /** Set when chained under another body (`parentBody`). */
  parentEntry: BodyEntry | null;
  frame: SoftBodyFrame;
  /** Spring bone rest position in the parent's local frame (pivot for rotational bodies). */
  restLocal: THREE.Vector3;
  /** Normal and lever in the parent's local frame. */
  nLocal: THREE.Vector3;
  leverM: number;
  /** Parent rest rotation (bind, model space). */
  parentRestQ: THREE.Quaternion;
  paintBoneIdx: number[];
  state: SoftSpringState;
  prevX: THREE.Vector3;
  prevTwist: number;
  params: SoftSpringParams;
  /** World-space tracking of the anchor for finite-difference acceleration. */
  prevW: THREE.Vector3 | null;
  prevVW: THREE.Vector3 | null;
  prevQ: THREE.Quaternion | null;
  prevOmega: THREE.Vector3 | null;
  colliderRestPen: number[];
  contactTarget: THREE.Vector3;
  /** This frame's tissue centre in the world (for body-to-body contact). */
  comW: THREE.Vector3;
  parentQW: THREE.Quaternion;
  handle: Rig3DSoftBodyHandle;
  enabled: boolean;
}

const tmpM2 = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpV3 = new THREE.Vector3();
const tmpS = new THREE.Vector3();

/** Radius (mm) of the sphere that stands for a body's tissue in collisions. */
const tissueRadiusMm = (spec: Pick<Rig3DSoftBodySpec, 'radiusMm'>) => Math.min(spec.radiusMm.u, spec.radiusMm.v) * 0.6;

/** A bone collider placed with the bone's world (or rest) matrix: offset (mm) and rotation in the bone's frame. */
function placeBoneCollider(c: Rig3DSoftBodyCollider, boneMatrix: THREE.Matrix4): PlacedCollider {
  const r = c.rotationDeg ?? [0, 0, 0];
  const local = new THREE.Matrix4().compose(
    new THREE.Vector3(c.offset[0] * MM, c.offset[1] * MM, c.offset[2] * MM),
    new THREE.Quaternion().setFromEuler(
      new THREE.Euler(r[0] * THREE.MathUtils.DEG2RAD, r[1] * THREE.MathUtils.DEG2RAD, r[2] * THREE.MathUtils.DEG2RAD),
    ),
    new THREE.Vector3(1, 1, 1),
  );
  // Bones carry no scale in this rig; strip any so the signed distance stays in millimetres.
  const pos = new THREE.Vector3();
  const rot = new THREE.Quaternion();
  boneMatrix.decompose(pos, rot, tmpS);
  const rigid = new THREE.Matrix4().compose(pos, rot, new THREE.Vector3(1, 1, 1)).multiply(local);
  return placeCollider(c.shape ?? { kind: 'sphere', radiusMm: c.radiusMm }, rigid);
}

export function createSoftTissueSystem(opts: SoftTissueSystemOptions): SoftTissueSystem {
  const { bonesByName, skeleton } = opts;
  const allowAdult = opts.allowAdult ?? false;
  const gravityW = opts.gravity?.clone() ?? new THREE.Vector3(0, -G, 0);
  const bodies = new Map<string, BodyEntry>();
  const freeSlots = [...opts.slots];
  const targets: SoftTissuePaintTarget[] = [];
  let detail = {
    softTissueHz: opts.detail?.softTissueHz ?? 120,
    softTissueBodies: opts.detail?.softTissueBodies ?? 'all',
    softTissueColliders: opts.detail?.softTissueColliders ?? true,
  };
  let settings = mergeSoftTissueSettings(defaultSoftTissueSettings(), opts.settings);
  let pref = opts.followGlobalPreference === false ? { secondaryMotion: true, reducedMotion: false } : getSoftTissueMotionPreference();
  const offPref = opts.followGlobalPreference === false ? () => {} : subscribeSoftTissueMotion((p) => (pref = p));
  let acc = 0;
  let pushes: readonly SoftTissueContactPush[] = [];

  const boneIndex = (b: THREE.Bone) => skeleton.bones.indexOf(b);
  // Skeleton bones (not spring slots) above each bone, for folding a fifth influence into its parent when painting.
  const slotSet = new Set<THREE.Object3D>(opts.slots);
  const ancestorsOf = skeleton.bones.map((b) => {
    const up = new Set<number>();
    if (slotSet.has(b)) return up;
    for (let p = b.parent; p; p = p.parent) {
      const i = skeleton.bones.indexOf(p as THREE.Bone);
      if (i >= 0 && !slotSet.has(p)) up.add(i);
    }
    return up;
  });

  /**
   * A spring painted onto skin that already has four influences needs a fifth, and only four fit. Dropping the smallest
   * made neighbouring vertices drop different bones (shoulder on one, upper arm on the next), so the posed skin folded
   * into tiny inside-out triangles that the ink outline drew as flecks. Where a bone sits beside one of its ancestors
   * (an upper arm beside its shoulder; neither one the spring paints over), the deepest such bone, chosen by structure
   * and so the same on every vertex, trades an equal share with the spring instead: its share goes to the ancestor and
   * the spring's to the bone the spring hangs from, which leaves at most one of the two. The trade is continuous in both
   * weights, so no seam appears where the spring's paint starts. Elsewhere the smallest influence still drops.
   */
  const foldIntoParent = (idx: number[], wts: number[], springParent: number, paintBones: readonly number[], list: readonly BodyEntry[]) => {
    let distinct = 0;
    for (let k = 0; k < idx.length; k++) if (wts[k]! > 0 && idx.indexOf(idx[k]!) === k) distinct++;
    if (distinct <= 4) return;
    // Bilateral springs can overlap on a vertex that already needs the
    // parent and both moving limbs. Preserve those three joint weights.
    // Cancel the common share onto the springs' shared parent, tapering
    // through zero instead of dropping a different limb on each side.
    const pivot = idx.indexOf(springParent);
    if (pivot >= 0 && pivot < 4) {
      for (let k = 0; k < 4; k++) {
        if (!slotSet.has(skeleton.bones[idx[k]!]!) || !list.some((b) => b.slotIndex === idx[k] && b.parentIndex === springParent)) continue;
        const common = Math.min(wts[k]!, wts[4]!);
        wts[k]! -= common;
        wts[4]! -= common;
        wts[pivot]! += 2 * common;
        return;
      }
    }
    let child = -1;
    let parent = -1;
    for (let k = 0; k < idx.length - 1; k++) {
      if (!(wts[k]! > 0)) continue;
      const up = ancestorsOf[idx[k]!]!;
      for (let j = 0; j < idx.length - 1; j++) {
        if (j === k || !(wts[j]! > 0) || !up.has(idx[j]!)) continue;
        // The spring draws from its paint bones; trading one of them (spine into hips) would take its weight away.
        if (paintBones.includes(idx[j]!) || paintBones.includes(idx[k]!)) continue;
        // The deepest bone goes, into its nearest ancestor present: a choice by structure, not by weight, so
        // neighbouring vertices make the same one.
        if (child < 0 || up.size > ancestorsOf[idx[child]!]!.size) ((child = k), (parent = j));
        else if (child === k && ancestorsOf[idx[j]!]!.size > ancestorsOf[idx[parent]!]!.size) parent = j;
      }
    }
    if (child < 0) return;
    // An equal share leaves the child for its parent and the spring for the bone it hangs from, so at most one of the
    // two stays. It varies smoothly with both weights: none at the spring's rim (no spring weight to trade), the whole
    // child where the spring dominates.
    const share = Math.min(wts[child]!, wts[4]!);
    wts[parent] = wts[parent]! + share;
    wts[child] = wts[child]! - share;
    wts[4] = wts[4]! - share;
    // The spring rides on its parent bone; when that bone is not on this vertex, the child's parent takes the share.
    const host = idx.indexOf(springParent);
    const to = host >= 0 && host < 4 ? host : parent;
    wts[to] = wts[to]! + share;
  };
  const restWorldOf = (idx: number, out: THREE.Matrix4) => out.copy(skeleton.boneInverses[idx]!).invert();

  const isActive = () => settings.secondaryMotion && pref.secondaryMotion && !pref.reducedMotion;
  const regionAllowed = (r: Rig3DSoftRegionGroup, primaryBody?: boolean) =>
    detail.softTissueBodies === 'all' || r === 'chest' || r === 'glutes' || primaryBody === true;

  const computeParams = (e: BodyEntry) => {
    const { massKg, stiffness, damping, maxOffsetMm, parentBone, parentBody } = e.spec;
    e.slot.userData.blenderBoneGroup = '03_SoftBody_Physics';
    e.slot.userData.spring = { massKg, stiffness, damping, maxOffsetMm, parentBone, parentBody, regionGroup: e.region };
    const firm = settings.firmness[e.region] ?? 1;
    axisValue(e.spec.stiffness, e.params.k).multiplyScalar(firm);
    axisValue(e.spec.damping, e.params.c).multiplyScalar(Math.sqrt(firm));
    e.params.massKg = Math.max(1e-3, e.spec.massKg);
    e.params.maxOffsetM = softTravelLimitMm(e.spec) * MM;
  };

  // Spring bone placement in the parent's frame, from the bind pose.
  const place = (e: BodyEntry) => {
    const spec = e.spec;
    const parentRest = restWorldOf(e.parentIndex, new THREE.Matrix4());
    const parentPos = new THREE.Vector3().setFromMatrixPosition(parentRest);
    let normal = spec.normal?.clone();
    if (!normal || normal.lengthSq() < 1e-8) {
      normal = spec.anchor.clone().sub(parentPos);
      normal.y = 0;
      if (normal.lengthSq() < 1e-8) normal.set(0, 0, 1);
    }
    e.frame = softBodyFrame(spec.anchor, normal);
    e.leverM = springLeverMm(spec) * MM;
    const pivot = spec.anchor.clone().addScaledVector(e.frame.n, -e.leverM);
    const parentInv = skeleton.boneInverses[e.parentIndex]!;
    e.restLocal = pivot.clone().applyMatrix4(parentInv);
    parentRest.decompose(tmpV, e.parentRestQ, tmpS);
    e.nLocal = e.frame.n.clone().applyQuaternion(tmpQ.copy(e.parentRestQ).invert()).normalize();
    // Bind: slot rest world = parentRest · T(restLocal); inverse = T(−restLocal) · parentInverse.
    skeleton.boneInverses[e.slotIndex]!.makeTranslation(-e.restLocal.x, -e.restLocal.y, -e.restLocal.z).multiply(parentInv);
    if (e.slot.parent !== e.parent) {
      e.slot.removeFromParent();
      e.parent.add(e.slot);
    }
    e.slot.position.copy(e.restLocal);
    e.slot.quaternion.identity();
    e.slot.scale.set(1, 1, 1);
    // A chained body takes its weight out of the parent body's share only.
    e.paintBoneIdx = e.parentEntry
      ? [e.parentEntry.slotIndex]
      : (spec.paintBones ?? [spec.parentBone, (e.parent.parent as THREE.Bone | null)?.name ?? spec.parentBone])
          .map((n) => (bonesByName[n] ? boneIndex(bonesByName[n]!) : -1))
          .filter((i) => i >= 0);
    // Collider overlap already present at rest is the baseline, not a push.
    e.colliderRestPen = (spec.colliders ?? []).map((c) => {
      const b = bonesByName[c.bone];
      if (!b) return 0;
      const placed = placeBoneCollider(c, restWorldOf(boneIndex(b), tmpM2));
      return Math.max(0, tissueRadiusMm(spec) - placedSignedDistanceMm(placed, spec.anchor));
    });
  };

  // Push a body's tissue sphere out of a placed collider (T-2548): beyond `restPenMm`, along the collider's normal.
  const com = new THREE.Vector3();
  const pushN = new THREE.Vector3();
  const probe = new THREE.Vector3();
  // Bone colliders (the arms) are hard: the tissue is moved out of them. Scene colliders are a contact spring as stiff as
  // the tissue's own along the push, so the spring takes about half the overlap and the skin shapes round the rest.
  const pushOut = (e: BodyEntry, placed: PlacedCollider, restPenMm: number, atSkin = false, softDt = 0, otherId = 'collider') => {
    probe.copy(com);
    const depth = e.spec.surfaceDepthMm;
    if (atSkin && depth !== undefined) probe.addScaledVector(tmpV3.copy(e.nLocal).applyQuaternion(parentQ), (depth - tissueRadiusMm(e.spec)) * MM);
    const sd = placedSignedDistanceMm(placed, probe, pushN);
    const penM = (tissueRadiusMm(e.spec) - sd - restPenMm) * MM;
    if (!(penM > 0)) return;
    const worldPushN = pushN.clone();
    const dirL = pushN.applyQuaternion(parentQInv);
    if (softDt > 0) {
      const k = e.params.k;
      const c = e.params.c;
      const kd = dirL.x * dirL.x * k.x + dirL.y * dirL.y * k.y + dirL.z * dirL.z * k.z;
      const cd = dirL.x * dirL.x * c.x + dirL.y * dirL.y * c.y + dirL.z * dirL.z * c.z;
      const vn = e.state.v.dot(dirL);
      // Damped only while closing, so the tissue does not stick to a solid moving away.
      const f = kd * penM - (vn < 0 ? cd * vn : 0);
      e.state.v.addScaledVector(dirL, (f / e.params.massKg) * softDt);
      if (vn < -0.18) {
        const restit = clamp(e.spec.restitution ?? 0, 0, 0.85);
        if (restit > 0) e.state.v.addScaledVector(dirL, -vn * restit);
        if (impactListeners.size) {
          const ev: Rig3DSoftBodyImpactEvent = {
            bodyId: e.spec.id,
            otherId,
            pointWorld: probe.clone(),
            normalWorld: worldPushN,
            closingSpeedMS: -vn,
            penetrationMm: penM / MM,
          };
          for (const cb of impactListeners) cb(ev);
        }
      }
      return;
    }
    e.state.x.addScaledVector(dirL, penM);
    const vn = e.state.v.dot(dirL);
    if (vn < 0) e.state.v.addScaledVector(dirL, -vn);
    softClampOffset(e.state, e.params.maxOffsetM);
    com.copy(e.state.x).applyQuaternion(parentQ).add(anchorW);
  };
  let worldColliders: readonly Rig3DWorldCollider[] = [];
  let worldPlaced: Array<{ id: string; placed: PlacedCollider; regions?: Rig3DSoftRegionGroup[] }> = [];
  let lastPairs: Rig3DSoftBodyPairContact[] = [];
  const impactListeners = new Set<(ev: Rig3DSoftBodyImpactEvent) => void>();
  const pairRestPen = new Map<string, number>();
  // Body-to-body (T-2548): two tissue spheres overlapping beyond their rest overlap are pushed apart equally, and
  // their closing speed along the line between them is taken out.
  const resolvePairs = (alpha: number) => {
    lastPairs = [];
    const list = [...bodies.values()].filter((e) => e.enabled);
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!;
        const b = list[j]!;
        if (!a.spec.collidesWith?.includes(b.spec.id) && !b.spec.collidesWith?.includes(a.spec.id)) continue;
        const key = `${a.spec.id}|${b.spec.id}`;
        let rest = pairRestPen.get(key);
        if (rest === undefined) {
          rest = Math.max(0, tissueRadiusMm(a.spec) + tissueRadiusMm(b.spec) - a.spec.anchor.distanceTo(b.spec.anchor) / MM);
          pairRestPen.set(key, rest);
        }
        const d = tmpV2.copy(b.comW).sub(a.comW);
        const dist = d.length();
        if (dist < 1e-6) continue;
        const penMm = tissueRadiusMm(a.spec) + tissueRadiusMm(b.spec) - dist / MM - rest;
        if (!(penMm > 0)) continue;
        d.divideScalar(dist);
        lastPairs.push({
          a: a.spec.id,
          b: b.spec.id,
          point: a.comW.clone().add(b.comW).multiplyScalar(0.5),
          normal: d.clone(),
          penetrationMm: penMm,
        });
        for (const [e, sign] of [
          [a, -1],
          [b, 1],
        ] as const) {
          const dirL = tmpV3.copy(d).multiplyScalar(sign).applyQuaternion(tmpQ2.copy(e.parentQW).invert());
          e.state.x.addScaledVector(dirL, (penMm / 2) * MM);
          // The bone is written between the last two substeps: move both, so the push shows this frame.
          e.prevX.addScaledVector(dirL, (penMm / 2) * MM);
          const vn = e.state.v.dot(dirL);
          if (vn < 0) e.state.v.addScaledVector(dirL, -vn);
          softClampOffset(e.state, e.params.maxOffsetM);
          e.comW.addScaledVector(d, (sign * penMm * MM) / 2);
          writeBone(e, alpha);
        }
      }
  };

  const paintTarget = (t: SoftTissuePaintTarget) => {
    const geo = t.geometry;
    const si = geo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sw = geo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!si || !sw || !pos) return;
    const I = si.array as Uint8Array | Uint16Array;
    const W = sw.array as Float32Array;
    const n = Math.min(pos.count, si.count, t.baseIndex.length / 4);
    I.set(t.baseIndex.subarray(0, I.length));
    W.set(t.baseWeight.subarray(0, W.length));
    const list = [...bodies.values()];
    if (list.length) {
      const P = pos.array as Float32Array;
      const idx = [0, 0, 0, 0, 0];
      const wts = [0, 0, 0, 0, 0];
      // A vertex beyond the ellipsoid's longest radius gets no paint (weight 0): skipped without evaluating it. Only for
      // an orthonormal frame, where the scaled distance is at least |d| / longest radius; others test every vertex.
      const reach2 = list.map((e) => {
        const f = e.frame;
        const ok =
          Math.abs(f.u.lengthSq() - 1) < 1e-6 &&
          Math.abs(f.v.lengthSq() - 1) < 1e-6 &&
          Math.abs(f.n.lengthSq() - 1) < 1e-6 &&
          Math.abs(f.u.dot(f.v)) < 1e-6 &&
          Math.abs(f.u.dot(f.n)) < 1e-6 &&
          Math.abs(f.v.dot(f.n)) < 1e-6;
        const r = Math.max(1, e.spec.radiusMm.u, e.spec.radiusMm.v, e.spec.radiusMm.depth) * MM;
        return ok ? r * r * 1.001 : Infinity;
      });
      for (let i = 0; i < n; i++) {
        const q = t.sample?.(i, P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
        const x = q?.x ?? P[i * 3]!;
        const y = q?.y ?? P[i * 3 + 1]!;
        const z = q?.z ?? P[i * 3 + 2]!;
        for (let ei = 0; ei < list.length; ei++) {
          const e = list[ei]!;
          const ax = x - e.frame.anchor.x;
          const ay = y - e.frame.anchor.y;
          const az = z - e.frame.anchor.z;
          if (ax * ax + ay * ay + az * az > reach2[ei]!) continue;
          let w = ellipsoidPaintWeight(e.frame, e.spec.radiusMm, x, y, z);
          if (w <= 1e-4) continue;
          let allowed = 0;
          for (let k = 0; k < 4; k++) if (e.paintBoneIdx.includes(I[i * 4 + k]!)) allowed += W[i * 4 + k]!;
          w *= clamp(e.spec.weight ?? 1, 0, 1) * clamp(allowed, 0, 1);
          if (w <= 1e-4) continue;
          for (let k = 0; k < 4; k++) {
            idx[k] = I[i * 4 + k]!;
            wts[k] = W[i * 4 + k]! * (1 - w);
          }
          idx[4] = e.slotIndex;
          wts[4] = w;
          foldIntoParent(idx, wts, e.parentIndex, e.paintBoneIdx, list);
          const norm = normalizeSkinInfluences(idx, wts);
          for (let k = 0; k < 4; k++) {
            I[i * 4 + k] = norm.indices[k]!;
            W[i * 4 + k] = norm.weights[k]!;
          }
        }
      }
    }
    si.needsUpdate = true;
    sw.needsUpdate = true;
  };
  let batching = 0;
  let repaintDeferred = false;
  const repaintAll = () => {
    if (batching) {
      repaintDeferred = true;
      return;
    }
    for (const t of targets) paintTarget(t);
  };
  const captureTarget = (geometry: THREE.BufferGeometry): SoftTissuePaintTarget | null => {
    const si = geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sw = geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!si || !sw) return null;
    const arr = si.array as Uint8Array | Uint16Array;
    return {
      geometry,
      baseIndex: arr instanceof Uint16Array ? new Uint16Array(arr) : new Uint8Array(arr),
      baseWeight: new Float32Array(sw.array as Float32Array),
    };
  };

  // The spring bone transform relative to its rest, for a body's current (interpolated) state.
  const bodyTransform = (e: BodyEntry, x: THREE.Vector3, twist: number, outPos: THREE.Vector3, outQ: THREE.Quaternion) => {
    if (e.spec.rotational) {
      const lever = tmpV3.copy(e.nLocal).multiplyScalar(e.leverM);
      const along = x.dot(e.nLocal);
      const tip = tmpV2.copy(x).addScaledVector(e.nLocal, -along).add(lever);
      outQ.setFromUnitVectors(e.nLocal, tip.normalize());
      if (twist) outQ.multiply(tmpQ2.setFromAxisAngle(e.nLocal, twist));
      outPos.copy(e.nLocal).multiplyScalar(clamp(along, -e.leverM * 0.5, e.leverM * 0.5));
    } else {
      outQ.identity();
      outPos.copy(x);
    }
  };

  // Fixed-step interpolation: show the state between the last two substeps.
  const writeOff = new THREE.Vector3();
  const writeX = new THREE.Vector3();
  const writeBone = (e: BodyEntry, alpha: number) => {
    writeX.copy(e.prevX).lerp(e.state.x, alpha);
    const twist = e.prevTwist + (e.state.twist - e.prevTwist) * alpha;
    bodyTransform(e, writeX, twist, writeOff, e.slot.quaternion);
    e.slot.position.copy(e.restLocal).add(writeOff);
  };

  const status = (e: BodyEntry): Rig3DSoftBodyStatus => ({
    id: e.spec.id,
    region: e.region,
    parentBone: e.spec.parentBone,
    ...(e.parentEntry ? { parentBody: e.parentEntry.spec.id } : {}),
    enabled: e.enabled,
    adultOnly: !!e.spec.adultOnly,
    massKg: e.params.massKg,
    offsetMm: [e.state.x.x / MM, e.state.x.y / MM, e.state.x.z / MM],
    twistRad: e.state.twist,
    boneIndex: e.slotIndex,
    tissueRadiusMm: tissueRadiusMm(e.spec),
    centerWorld: [e.comW.x, e.comW.y, e.comW.z],
  });

  const resetState = (e: BodyEntry) => {
    e.state.x.set(0, 0, 0);
    e.state.v.set(0, 0, 0);
    e.state.twist = 0;
    e.state.twistV = 0;
    e.prevX.set(0, 0, 0);
    e.prevTwist = 0;
    e.prevW = null;
    e.prevVW = null;
    e.prevQ = null;
    e.prevOmega = null;
  };

  const makeHandle = (e: BodyEntry): Rig3DSoftBodyHandle => ({
    get id() {
      return e.spec.id;
    },
    get spec() {
      return e.spec;
    },
    get bone() {
      return e.slot;
    },
    update(patch) {
      if (bodies.get(e.spec.id) !== e || !patch) return;
      const reshape =
        (patch.anchor && !patch.anchor.equals(e.spec.anchor)) ||
        (patch.normal && (!e.spec.normal || !patch.normal.equals(e.spec.normal))) ||
        (patch.radiusMm &&
          (patch.radiusMm.u !== e.spec.radiusMm.u || patch.radiusMm.v !== e.spec.radiusMm.v || patch.radiusMm.depth !== e.spec.radiusMm.depth)) ||
        (patch.rotational !== undefined && patch.rotational !== !!e.spec.rotational) ||
        (patch.weight !== undefined && patch.weight !== e.spec.weight) ||
        // By value: attachments resend the same spec every frame, and a repaint re-weights every painted vertex.
        (patch.paintBones !== undefined && !sameBones(patch.paintBones, e.spec.paintBones));
      e.spec = { ...e.spec, ...patch, id: e.spec.id, parentBone: e.spec.parentBone, parentBody: e.spec.parentBody, adultOnly: e.spec.adultOnly };
      e.region = softRegionOf(e.spec);
      computeParams(e);
      if (reshape) {
        place(e);
        resetState(e);
        // Chained bodies are placed in this body's bind frame, which just moved.
        for (const c of bodies.values()) {
          if (c.parentEntry !== e) continue;
          place(c);
          resetState(c);
        }
        repaintAll();
      }
    },
    sampleLocal(restLocal, outPos, outQuat) {
      // Rest point in model space → painted weight; then blend the spring bone's rest-relative transform.
      const parentRest = restWorldOf(e.parentIndex, tmpM2);
      const model = tmpV2.copy(restLocal).applyMatrix4(parentRest);
      const w =
        bodies.get(e.spec.id) === e ? ellipsoidPaintWeight(e.frame, e.spec.radiusMm, model.x, model.y, model.z) * clamp(e.spec.weight ?? 1, 0, 1) : 0;
      // Bone local transform relative to rest, applied about the bone's rest position.
      const q = e.slot.quaternion;
      const p = tmpV3.copy(restLocal).sub(e.restLocal).applyQuaternion(q).add(e.slot.position);
      outPos.copy(restLocal).lerp(p, w);
      if (outQuat) outQuat.identity().slerp(q, w);
      return w;
    },
    status: () => status(e),
    dispose() {
      if (bodies.get(e.spec.id) === e) system.unregister(e.spec.id);
    },
  });

  const forceW = new THREE.Vector3();
  const force = new THREE.Vector3();
  const accW = new THREE.Vector3();
  const anchorW = new THREE.Vector3();
  const parentQ = new THREE.Quaternion();
  const parentQInv = new THREE.Quaternion();
  const gLocal = new THREE.Vector3();
  const gRest = new THREE.Vector3();
  const rootQ = new THREE.Quaternion();
  const omega = new THREE.Vector3();
  const alphaAng = new THREE.Vector3();

  const system: SoftTissueSystem = {
    register(spec) {
      pairRestPen.clear();
      const vec = (a: unknown) => {
        const o = a as { x?: unknown; y?: unknown; z?: unknown } | undefined;
        return o && Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.z)
          ? new THREE.Vector3(o.x as number, o.y as number, o.z as number)
          : null;
      };
      const anchor = vec(spec?.anchor);
      if (!spec?.id || !(spec.parentBone || spec.parentBody) || !anchor || !spec.radiusMm) return null;
      if (spec.adultOnly && !allowAdult) return null;
      if (spec.parentBody === spec.id) return null;
      let parentEntry = spec.parentBody ? (bodies.get(spec.parentBody) ?? null) : null;
      if (spec.parentBody && !parentEntry) return null;
      const existing = bodies.get(spec.id);
      if (existing) system.unregister(spec.id);
      // Replacing a body also drops what was chained under it, which may include the requested parent.
      if (parentEntry && bodies.get(parentEntry.spec.id) !== parentEntry) parentEntry = null;
      if (spec.parentBody && !parentEntry) return null;
      const parent = parentEntry ? parentEntry.slot : bonesByName[spec.parentBone];
      if (!parent) return null;
      const slot = freeSlots.shift();
      if (!slot) return null;
      const slotIndex = boneIndex(slot);
      const parentIndex = boneIndex(parent);
      if (slotIndex < 0 || parentIndex < 0) {
        freeSlots.unshift(slot);
        return null;
      }
      const e = {
        spec: {
          ...spec,
          parentBone: parentEntry ? parentEntry.spec.parentBone : spec.parentBone,
          anchor,
          normal: vec(spec.normal) ?? undefined,
        },
        region: softRegionOf(spec),
        slot,
        slotIndex,
        parent,
        parentIndex,
        parentEntry,
        parentRestQ: new THREE.Quaternion(),
        state: createSoftSpringState(),
        prevX: new THREE.Vector3(),
        prevTwist: 0,
        params: { massKg: 1, k: new THREE.Vector3(), c: new THREE.Vector3(), maxOffsetM: 0.01 },
        prevW: null,
        prevVW: null,
        prevQ: null,
        prevOmega: null,
        contactTarget: new THREE.Vector3(),
        comW: new THREE.Vector3(),
        parentQW: new THREE.Quaternion(),
        enabled: true,
      } as unknown as BodyEntry;
      slot.name = `soft_${spec.id}`;
      place(e);
      computeParams(e);
      e.handle = makeHandle(e);
      bodies.set(spec.id, e);
      repaintAll();
      return e.handle;
    },
    unregister(id) {
      pairRestPen.clear();
      const e = bodies.get(id);
      if (!e) return false;
      // Chained bodies first: their slots hang from this one.
      for (const c of [...bodies.values()]) if (c.parentEntry === e) system.unregister(c.spec.id);
      bodies.delete(id);
      e.slot.removeFromParent();
      e.slot.position.set(0, 0, 0);
      e.slot.quaternion.identity();
      e.slot.name = 'soft_slot';
      delete e.slot.userData.spring;
      delete e.slot.userData.blenderBoneGroup;
      // Park the slot under the skeleton's first bone with an identity bind; nothing is painted to it now.
      const host = skeleton.bones[0];
      if (host && host !== e.slot) host.add(e.slot);
      skeleton.boneInverses[e.slotIndex]!.copy(skeleton.boneInverses[0] ?? new THREE.Matrix4());
      freeSlots.push(e.slot);
      repaintAll();
      return true;
    },
    batch(fn) {
      batching++;
      try {
        return fn();
      } finally {
        batching--;
        if (!batching && repaintDeferred) {
          repaintDeferred = false;
          repaintAll();
        }
      }
    },
    get: (id) => bodies.get(id)?.handle,
    list: () => [...bodies.values()].map(status),
    addPaintTarget(geometry, sample) {
      if (targets.some((t) => t.geometry === geometry)) return;
      const t = captureTarget(geometry);
      if (!t) return;
      t.sample = sample;
      targets.push(t);
      paintTarget(t);
    },
    repaint(geometry) {
      const i = targets.findIndex((t) => t.geometry === geometry);
      const t = captureTarget(geometry);
      if (!t) return;
      if (i >= 0) {
        t.sample = targets[i]!.sample;
        targets[i] = t;
      } else targets.push(t);
      paintTarget(t);
    },
    refit(geometry) {
      const target = targets.find((t) => t.geometry === geometry);
      if (target && bodies.size) paintTarget(target);
    },
    removePaintTarget(geometry) {
      const i = targets.findIndex((t) => t.geometry === geometry);
      if (i >= 0) targets.splice(i, 1);
    },
    baseSkinOf(geometry) {
      const t = targets.find((x) => x.geometry === geometry);
      return t ? { index: t.baseIndex, weight: t.baseWeight } : null;
    },
    weightAt(id, point) {
      const e = bodies.get(id);
      return e ? ellipsoidPaintWeight(e.frame, e.spec.radiusMm, point.x, point.y, point.z) * clamp(e.spec.weight ?? 1, 0, 1) : 0;
    },
    setDetail(d) {
      detail = { softTissueHz: d.softTissueHz, softTissueBodies: d.softTissueBodies, softTissueColliders: d.softTissueColliders };
    },
    setSettings(patch) {
      settings = mergeSoftTissueSettings(settings, patch);
      for (const e of bodies.values()) computeParams(e);
    },
    getSettings: () => mergeSoftTissueSettings(settings),
    get active() {
      return isActive();
    },
    setContactPushes(p) {
      pushes = p ?? [];
    },
    setWorldColliders(list) {
      worldColliders = list ?? [];
    },
    pairContacts: () => lastPairs.map((c) => ({ ...c, point: c.point.clone(), normal: c.normal.clone() })),
    exportColliders: () => {
      const out: Rig3DSceneCollider[] = [];
      for (const e of bodies.values()) {
        if (!e.enabled) continue;
        const r = tissueRadiusMm(e.spec);
        if (!(r > 1)) continue;
        e.parent.updateWorldMatrix(true, false);
        e.parent.matrixWorld.decompose(tmpV, parentQ, tmpS);
        anchorW.copy(e.restLocal).addScaledVector(e.nLocal, e.leverM).applyMatrix4(e.parent.matrixWorld);
        const liveComW = e.state.x.clone().applyQuaternion(parentQ).add(anchorW);
        out.push({
          id: `soft:${e.spec.id}`,
          shape: { kind: 'sphere', radiusMm: r },
          matrixWorld: new THREE.Matrix4().makeTranslation(liveComW.x, liveComW.y, liveComW.z),
          adultOnly: e.spec.adultOnly,
        });
      }
      return out;
    },
    onImpact(cb) {
      impactListeners.add(cb);
      return () => impactListeners.delete(cb);
    },
    update(dtSeconds) {
      if (!bodies.size) return;
      const on = isActive();
      const dt = Number.isFinite(dtSeconds) ? Math.max(0, dtSeconds) : 0;
      const hz = clamp(detail.softTissueHz, 15, 240);
      const h = 1 / hz;
      if (opts.root) opts.root.getWorldQuaternion(rootQ);
      else rootQ.identity();
      // A long pause (tab switch) is not a jolt: forget velocities instead of integrating through it.
      const hitch = dt > 0.25;
      acc += Math.min(dt, 0.25);
      let steps = Math.floor(acc / h);
      if (steps > 30) steps = 30;
      acc -= steps * h;
      if (acc > h) acc = h * 0.999;
      const alpha = clamp(acc / h, 0, 1);
      // Scene colliders are what the scene asks for, at every detail level; the preset's collider switch covers the
      // bodies' own bone colliders (the arms), checked on every substep.
      worldPlaced = worldColliders.map((w) => ({ id: w.id, placed: placeCollider(w.shape, w.matrixWorld), regions: w.regions }));

      for (const e of bodies.values()) {
        const enabled = on && regionAllowed(e.region, e.spec.primaryBody) && (settings.jigglePct[e.region] ?? 100) > 0;
        if (!enabled) {
          if (e.enabled || e.state.x.lengthSq() > 0 || e.state.twist !== 0) {
            resetState(e);
            writeBone(e, 1);
          }
          e.enabled = false;
          continue;
        }
        if (!e.enabled) resetState(e);
        e.enabled = true;
        const jig = clamp((settings.jigglePct[e.region] ?? 100) / 100, 0, 1.5);

        // Parent motion at the tissue: world acceleration and gravity in the parent frame.
        e.parent.updateWorldMatrix(true, false);
        e.parent.matrixWorld.decompose(tmpV, parentQ, tmpS);
        parentQInv.copy(parentQ).invert();
        anchorW.copy(e.restLocal).addScaledVector(e.nLocal, e.leverM).applyMatrix4(e.parent.matrixWorld);
        accW.set(0, 0, 0);
        alphaAng.set(0, 0, 0);
        if (hitch) {
          // Restart the finite differences after a pause instead of reading it as a jolt.
          e.state.v.set(0, 0, 0);
          e.prevW = null;
          e.prevVW = null;
          e.prevQ = null;
          e.prevOmega = null;
        } else if (dt > 1e-5) {
          if (e.prevW) {
            const vW = tmpV2.copy(anchorW).sub(e.prevW).divideScalar(dt);
            if (e.prevVW) accW.copy(vW).sub(e.prevVW).divideScalar(dt);
            e.prevVW = (e.prevVW ?? new THREE.Vector3()).copy(vW);
          }
          // Angular acceleration in the parent's frame, for the twist about the lever.
          if (e.spec.rotational) {
            if (e.prevQ) {
              tmpQ.copy(e.prevQ).invert().multiply(parentQ);
              if (tmpQ.w < 0) tmpQ.set(-tmpQ.x, -tmpQ.y, -tmpQ.z, -tmpQ.w);
              const ang = 2 * Math.acos(clamp(tmpQ.w, -1, 1));
              const sinHalf = Math.sqrt(Math.max(0, 1 - tmpQ.w * tmpQ.w));
              if (sinHalf > 1e-6) omega.set(tmpQ.x, tmpQ.y, tmpQ.z).multiplyScalar(ang / sinHalf / dt);
              else omega.set(0, 0, 0);
              if (e.prevOmega) alphaAng.copy(omega).sub(e.prevOmega).divideScalar(dt);
              e.prevOmega = (e.prevOmega ?? new THREE.Vector3()).copy(omega);
            }
            e.prevQ = (e.prevQ ?? new THREE.Quaternion()).copy(parentQ);
          }
        }
        if (dt > 1e-5) e.prevW = (e.prevW ?? new THREE.Vector3()).copy(anchorW);
        // Clamp finite-difference spikes (teleports, pose snaps).
        if (accW.lengthSq() > 60 * 60) accW.setLength(60);

        gLocal.copy(gravityW).applyQuaternion(parentQInv);
        gRest.copy(gravityW).applyQuaternion(tmpQ.copy(rootQ).multiply(e.parentRestQ).invert());
        // F = jiggle · m · (g − g_rest − a), in the parent frame.
        forceW.copy(accW).applyQuaternion(parentQInv);
        force
          .copy(gLocal)
          .sub(gRest)
          .sub(forceW)
          .multiplyScalar(jig * e.params.massKg);

        // Contacts push the spring's rest toward their low-frequency share.
        e.contactTarget.set(0, 0, 0);
        for (const p of pushes) {
          const w = ellipsoidPaintWeight(
            e.frame,
            { u: e.spec.radiusMm.u * 1.2, v: e.spec.radiusMm.v * 1.2, depth: e.spec.radiusMm.depth * 1.6 },
            p.point.x,
            p.point.y,
            p.point.z,
          );
          if (w <= 0) continue;
          e.contactTarget.addScaledVector(tmpV2.copy(p.displacement).applyQuaternion(tmpQ.copy(e.parentRestQ).invert()), w);
        }
        if (e.contactTarget.length() > e.params.maxOffsetM) e.contactTarget.setLength(e.params.maxOffsetM);

        // Colliders (world): push the tissue off the sphere beyond the overlap it already has at rest.
        const colliders = detail.softTissueColliders ? (e.spec.colliders ?? []) : [];

        for (let s = 0; s < steps; s++) {
          e.prevX.copy(e.state.x);
          e.prevTwist = e.state.twist;
          stepSoftSpring(e.state, e.params, force, e.contactTarget, h);
          if (e.spec.rotational) {
            const km = (e.params.k.x + e.params.k.y) / (2 * e.params.massKg);
            const cm = (e.params.c.x + e.params.c.y) / (2 * e.params.massKg);
            const alphaN = alphaAng.dot(e.nLocal) * jig;
            e.state.twistV = (e.state.twistV + h * (-km * e.state.twist - clamp(alphaN, -400, 400))) / (1 + h * cm + h * h * km);
            e.state.twist = clamp(e.state.twist + h * e.state.twistV, -0.35, 0.35);
          }
          // Colliders on bones (rest overlap is the baseline) and in the world.
          com.copy(e.state.x).applyQuaternion(parentQ).add(anchorW);
          for (let ci = 0; ci < colliders.length; ci++) {
            const c = colliders[ci]!;
            const b = bonesByName[c.bone];
            if (!b) continue;
            pushOut(e, placeBoneCollider(c, b.matrixWorld), e.colliderRestPen[ci] ?? 0);
          }
          for (const w of worldPlaced) if (!w.regions || w.regions.includes(e.region)) pushOut(e, w.placed, 0, true, h, w.id);
        }
        e.comW.copy(e.state.x).applyQuaternion(parentQ).add(anchorW);
        e.parentQW.copy(parentQ);
        writeBone(e, alpha);
      }
      resolvePairs(alpha);
    },
    dispose() {
      offPref();
      for (const id of [...bodies.keys()]) system.unregister(id);
      for (const t of targets) {
        const si = t.geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
        const sw = t.geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
        if (si && sw && si.array.length === t.baseIndex.length) {
          (si.array as Uint8Array).set(t.baseIndex);
          (sw.array as Float32Array).set(t.baseWeight);
          si.needsUpdate = true;
          sw.needsUpdate = true;
        }
      }
      targets.length = 0;
    },
  };
  return system;
}
