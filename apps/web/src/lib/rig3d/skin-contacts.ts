import { skinNearest } from './skin-nearest';
// Skin contacts (T-2520): presses, grabs, pinches and pulls that dent and drag torso_skin, plus the tension a stretched
// port rim spreads into the skin around it. Everything is a displacement field evaluated in the torso's bind (model)
// space on the vertices it reaches, written on top of the rest shape (or on top of what a port wrote this frame), so
// the GPU still does the skinning and only touched vertices are rewritten and uploaded.
//
// - press: a Gaussian dent with a raised ring around it whose volume matches the dent (volume preservation);
// - grab: four finger dents and an opposing thumb; their rings overlap between the fingers into bulges, and the skin
//   between thumb and fingers is gathered (compressed);
// - pinch: two pads gathered toward each other, raising a ridge between them;
// - pull: tangential drag with an exponential falloff.
// The soft-tissue spring bones take a low-frequency share of each contact (the whole tissue moves) and the field
// keeps the rest (the local dent). A per-vertex `skinStretch` attribute (x: edge stretch vs rest, y: contact and
// tension intensity) feeds the skin shader.
import * as THREE from 'three';
import {
  colliderBoundingRadiusMm,
  normalizeColliderShape,
  placeCollider,
  placedSignedDistanceMm,
  type PlacedCollider,
  type Rig3DColliderShape,
} from './collider-shapes';

const MM = 0.001;
const TAU = Math.PI * 2;

export type Rig3DSkinContactMode = 'press' | 'grab' | 'pull' | 'pinch' | 'shape';
export const RIG3D_SKIN_CONTACT_MODES: readonly Rig3DSkinContactMode[] = ['press', 'grab', 'pull', 'pinch', 'shape'];

export interface Rig3DSkinContact {
  id: string;
  mode: Rig3DSkinContactMode;
  /** Contact centre on the skin. World space unless `space` is 'model' (torso bind space). */
  worldPoint: THREE.Vector3;
  /** Outward skin normal at the contact (same space as the point). */
  normal: THREE.Vector3;
  /** Finger pad, palm or object footprint radius (mm). */
  radiusMm: number;
  /** Indentation (mm); press/grab/pinch default to 40 % of the radius, capped at 30. */
  depthMm?: number;
  /** Drag of the skin (mm, a vector in the same space as the point). Pull needs it; press/grab may add it. */
  pullVector?: THREE.Vector3;
  /** 'world' (default) or 'model' (torso bind space, e.g. port frames). */
  space?: 'world' | 'model';
  /** Who emits it: 'api' | 'fingers:examiner-1' | 'scene' | ... (informational, and `clear(source)`). */
  source?: string;
  /** Seconds to relax back to rest after the contact is removed (default 0.35). */
  recoverySec?: number;
  /** Refused on characters under 18. */
  adultOnly?: boolean;
  /**
   * Mode 'shape' (T-2548): the solid pressing on the skin, placed in the contact's space by `shapeCenter` and
   * `shapeRotation`. Skin inside it is moved out onto its surface (a cylinder leaves a groove along its length, a box a
   * flat bed) and the skin just outside rises a little. `worldPoint` is where it meets the skin and `normal` the skin's
   * outward normal there; `radiusMm` caps how far round the point skin is touched.
   */
  shape?: Rig3DColliderShape;
  shapeCenter?: THREE.Vector3;
  shapeRotation?: THREE.Quaternion;
  /**
   * Fraction (0–1) of the contact the soft-tissue springs take where the skin is fully on them (scaled by their painted
   * weight); the skin takes the rest. Default 0.4, and SHAPE_CONTACT_SPRING_SHARE for 'shape'.
   */
  springShare?: number;
}

/** A contact resolved into torso model space. */
export interface ResolvedSkinContact {
  mode: Rig3DSkinContactMode;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  /** Tangent frame: t1 across the contact (grab: thumb → fingers; pinch: pad axis), t2 = n × t1. */
  t1: THREE.Vector3;
  t2: THREE.Vector3;
  radiusM: number;
  depthM: number;
  pullM: THREE.Vector3;
  /** 0..1 ramp in/out. */
  envelope: number;
  /** Uniform scale of the surface field (1 − the spring bones' share). */
  surfaceScale: number;
  /** Mode 'shape': the solid placed in model space. */
  placed?: PlacedCollider;
}

/** The springs' share of a solid's press: the tissue gives way about as much as the skin shapes round it. */
export const SHAPE_CONTACT_SPRING_SHARE = 0.5;

/** Soft edge (mm) where skin leaves a shape's surface: no crease where it stops following the solid. */
export const SHAPE_CONTACT_SOFT_MM = 2;

/** Width (mm) of the raised ring of displaced tissue round a shape contact. */
export const shapeBulgeWidthMm = (shape: Rig3DColliderShape) => Math.max(4, 0.35 * Math.min(shape.radiusMm, 40));

const _sn = new THREE.Vector3();
const _sp = new THREE.Vector3();

/**
 * Mode 'shape': displacement (m) of a skin point against a placed solid. Skin facing the solid and inside it (or
 * within the soft edge) moves out along the solid's normal onto its surface; skin facing it just outside rises by a
 * ring that grows with the contact's depth. Returns a 0..1 intensity.
 */
export function shapeContactDisplacement(
  c: ResolvedSkinContact,
  px: number,
  py: number,
  pz: number,
  vn: THREE.Vector3 | null,
  out: THREE.Vector3,
): number {
  const placed = c.placed;
  const e = c.envelope * c.surfaceScale;
  if (!placed || e <= 0) return 0;
  const sd = placedSignedDistanceMm(placed, _sp.set(px, py, pz), _sn);
  // Skin facing the solid follows it fully, skin side-on to it about halfway, skin facing away (the far side of a
  // limb) not at all. The weight is smooth, so neighbouring skin that faces a little differently (the underside of a
  // breast and the chest wall below it) moves together instead of sliding over each other; the neighbour limit in
  // the system then evens out what is left (T-2549).
  const face = vn ? smoothstep(-0.5, 0.4, -vn.dot(_sn)) : 1;
  if (face <= 0) return 0;
  const k = SHAPE_CONTACT_SOFT_MM;
  let intensity = 0;
  if (sd < 3 * k) {
    const push = (Math.sqrt(sd * sd + k * k) - sd) / 2;
    out.addScaledVector(_sn, push * MM * e * face);
    intensity = clamp(push / Math.max(1, c.depthM / MM), 0, 1);
  }
  if (placed.shape.kind !== 'plane' && sd > 0 && vn) {
    const w = shapeBulgeWidthMm(placed.shape);
    const q = sd / w;
    if (q < 4) {
      const b = 0.3 * (c.depthM / MM) * q * Math.exp(1 - q);
      out.addScaledVector(vn, b * MM * e * face);
      intensity = Math.max(intensity, clamp(b / 3, 0, 0.5));
    }
  }
  return clamp(intensity * e * face, 0, 1);
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Mexican-hat dent: G(ρ) − A·ring(ρ), ring centred at RING_R·σ with width RING_W·σ. A makes ∫ f 2πρ dρ = 0, so the
// tissue a press pushes in comes back up around it. Every length scales with σ, so A is a constant.
const RING_R = 2.2;
const RING_W = 0.7;
export const DENT_CUTOFF = RING_R + 3 * RING_W;
export const DENT_RING_GAIN = (() => {
  let ring = 0;
  let gauss = 0;
  const n = 4000;
  const dr = DENT_CUTOFF / n;
  for (let i = 0; i < n; i++) {
    const r = (i + 0.5) * dr;
    gauss += Math.exp(-(r * r) / 2) * r * dr;
    ring += Math.exp(-((r - RING_R) * (r - RING_R)) / (2 * RING_W * RING_W)) * r * dr;
  }
  return gauss / ring;
})();

/** Normalised dent profile at radius ρ for width σ (same units): 1 at the centre, a small negative ring outside. */
export function dentProfile(rho: number, sigma: number): number {
  const q = rho / sigma;
  if (q >= DENT_CUTOFF) return 0;
  return Math.exp(-(q * q) / 2) - DENT_RING_GAIN * Math.exp(-((q - RING_R) * (q - RING_R)) / (2 * RING_W * RING_W));
}

/** Influence radius of a contact (m): vertices farther than this from the centre are untouched. */
export function contactReachM(c: Pick<ResolvedSkinContact, 'mode' | 'radiusM' | 'pullM'>): number {
  // A shape contact's reach is its radius: the caller sizes it to the solid plus its bulge ring.
  const r = c.radiusM;
  switch (c.mode) {
    case 'press':
      return Math.max(r * 0.6 * DENT_CUTOFF, c.pullM.lengthSq() > 0 ? r * 6 : 0);
    case 'grab':
      return r * 1.9 + Math.max(0, c.pullM.lengthSq() > 0 ? r * 4 : 0);
    case 'pinch':
      return r * 2.2;
    case 'pull':
      return r * 6;
    case 'shape':
      return r;
  }
}

const _d = new THREE.Vector3();
const _acc = new THREE.Vector3();

function addDent(
  out: THREE.Vector3,
  n: THREE.Vector3,
  cx: number,
  cy: number,
  cz: number,
  px: number,
  py: number,
  pz: number,
  sigma: number,
  depth: number,
): number {
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const h = dx * n.x + dy * n.y + dz * n.z;
  const rx = dx - n.x * h;
  const ry = dy - n.y * h;
  const rz = dz - n.z * h;
  const rho = Math.sqrt(rx * rx + ry * ry + rz * rz);
  const f = dentProfile(rho, sigma);
  if (!f) return 0;
  out.addScaledVector(n, -depth * f);
  return Math.abs(f);
}

/**
 * Displacement (metres, model space) of a skin point for one contact, added to `out`. `vn` is the vertex normal:
 * skin facing away from the contact (the far side of a limb) is left alone. Returns a 0..1 intensity.
 */
export function skinContactDisplacement(
  c: ResolvedSkinContact,
  px: number,
  py: number,
  pz: number,
  vn: THREE.Vector3 | null,
  out: THREE.Vector3,
): number {
  if (c.mode === 'shape') return shapeContactDisplacement(c, px, py, pz, vn, out);
  const e = c.envelope * c.surfaceScale;
  if (e <= 0) return 0;
  const n = c.normal;
  _d.set(px - c.point.x, py - c.point.y, pz - c.point.z);
  const h = _d.dot(n);
  const r = c.radiusM;
  // Same side of the body only: facing the contact and close to its tangent plane.
  if (vn && vn.dot(n) < 0.05) return 0;
  if (Math.abs(h) > Math.max(0.025, r * 1.5)) return 0;
  const facing = vn ? smoothstep(0.05, 0.35, vn.dot(n)) : 1;
  const q1 = _d.dot(c.t1);
  const q2 = _d.dot(c.t2);
  const rho = Math.hypot(q1, q2);
  const D = c.depthM;
  const acc = _acc.set(0, 0, 0);
  let intensity = 0;
  switch (c.mode) {
    case 'press': {
      const s = r * 0.6;
      intensity = addDent(acc, n, c.point.x, c.point.y, c.point.z, px, py, pz, s, D);
      break;
    }
    case 'grab': {
      // Four fingers across t2 on the +t1 side, the thumb opposite; finger spacing puts neighbouring rings together.
      const rf = clamp(r * 0.18, 0.006, 0.011);
      const sf = rf * 0.6;
      const spacing = 2 * RING_R * sf;
      for (let i = 0; i < 4; i++) {
        const off2 = (i - 1.5) * spacing;
        const cx = c.point.x + c.t1.x * r * 0.35 + c.t2.x * off2;
        const cy = c.point.y + c.t1.y * r * 0.35 + c.t2.y * off2;
        const cz = c.point.z + c.t1.z * r * 0.35 + c.t2.z * off2;
        intensity = Math.max(intensity, addDent(acc, n, cx, cy, cz, px, py, pz, sf, D));
      }
      const st = sf * 1.15;
      intensity = Math.max(
        intensity,
        addDent(acc, n, c.point.x - c.t1.x * r * 0.55, c.point.y - c.t1.y * r * 0.55, c.point.z - c.t1.z * r * 0.55, px, py, pz, st, D),
      );
      // Gather toward the centre along t1 (skin bunches between thumb and fingers).
      const g = Math.exp(-(rho * rho) / (2 * (0.7 * r) ** 2));
      acc.addScaledVector(c.t1, -q1 * ((D * 0.8) / r) * g);
      intensity = Math.max(intensity, g * 0.6);
      break;
    }
    case 'pinch': {
      const sp = r * 0.35;
      intensity = Math.max(
        addDent(acc, n, c.point.x + c.t1.x * r * 0.5, c.point.y + c.t1.y * r * 0.5, c.point.z + c.t1.z * r * 0.5, px, py, pz, sp, D),
        addDent(acc, n, c.point.x - c.t1.x * r * 0.5, c.point.y - c.t1.y * r * 0.5, c.point.z - c.t1.z * r * 0.5, px, py, pz, sp, D),
      );
      const g = Math.exp(-(q1 * q1) / (2 * (0.6 * r) ** 2) - (q2 * q2) / (2 * (0.5 * r) ** 2));
      acc.addScaledVector(c.t1, -q1 * ((D * 1.2) / r) * g);
      intensity = Math.max(intensity, g);
      break;
    }
    case 'pull':
      break;
  }
  if (c.pullM.lengthSq() > 0) {
    const f = Math.exp(-rho / Math.max(1e-4, r));
    if (rho < r * 6) {
      acc.addScaledVector(c.pullM, f);
      intensity = Math.max(intensity, f);
    }
  }
  out.addScaledVector(acc, e * facing);
  return clamp(intensity * e * facing, 0, 1);
}

/** Build a resolved contact (model space) from a contact already in model space. */
export function resolveSkinContactFrame(
  c: Pick<Rig3DSkinContact, 'mode' | 'radiusMm' | 'depthMm' | 'pullVector'>,
  point: THREE.Vector3,
  normal: THREE.Vector3,
  pullModelMm?: THREE.Vector3,
): ResolvedSkinContact {
  const n = normal.clone().normalize();
  if (!(n.lengthSq() > 0.5)) n.set(0, 0, 1);
  const radiusMm = clamp(c.radiusMm, 1, 150);
  const depthMm = c.mode === 'pull' ? clamp(c.depthMm ?? 0, 0, 30) : clamp(c.depthMm ?? Math.min(30, radiusMm * 0.4), 0, 30);
  const pull = (pullModelMm ?? c.pullVector ?? new THREE.Vector3()).clone().multiplyScalar(MM);
  if (pull.length() > 0.06) pull.setLength(0.06);
  // t1: along the pull when there is one, otherwise sideways (n × up).
  const t1 = pull.clone().addScaledVector(n, -pull.dot(n));
  if (t1.lengthSq() < 1e-10) {
    const up = Math.abs(n.y) > 0.92 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    t1.crossVectors(up, n);
  }
  t1.normalize();
  const t2 = new THREE.Vector3().crossVectors(n, t1).normalize();
  return {
    mode: c.mode,
    point: point.clone(),
    normal: n,
    t1,
    t2,
    radiusM: radiusMm * MM,
    depthM: depthMm * MM,
    pullM: pull,
    envelope: 1,
    surfaceScale: 1,
  };
}

/** Validate an untrusted contact; null when unusable. */
export function normalizeSkinContact(raw: unknown): Rig3DSkinContact | null {
  const c = raw as Rig3DSkinContact;
  if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !c.id.trim()) return null;
  if (!RIG3D_SKIN_CONTACT_MODES.includes(c.mode)) return null;
  const vec = (v: unknown) => {
    const o = v as { x?: unknown; y?: unknown; z?: unknown } | undefined;
    return o && Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.z)
      ? new THREE.Vector3(o.x as number, o.y as number, o.z as number)
      : null;
  };
  const p = vec(c.worldPoint);
  const n = vec(c.normal);
  if (!p || !n || n.lengthSq() < 1e-12 || !Number.isFinite(c.radiusMm) || c.radiusMm <= 0) return null;
  const pull = c.pullVector ? vec(c.pullVector) : null;
  if (c.mode === 'pull' && (!pull || pull.lengthSq() < 1e-12)) return null;
  let shape: Rig3DColliderShape | null = null;
  let shapeCenter: THREE.Vector3 | null = null;
  let shapeRotation: THREE.Quaternion | undefined;
  if (c.mode === 'shape') {
    shape = normalizeColliderShape(c.shape);
    shapeCenter = vec(c.shapeCenter);
    if (!shape || !shapeCenter) return null;
    const q = c.shapeRotation as { x?: unknown; y?: unknown; z?: unknown; w?: unknown } | undefined;
    if (q && [q.x, q.y, q.z, q.w].every((v) => Number.isFinite(v)))
      shapeRotation = new THREE.Quaternion(q.x as number, q.y as number, q.z as number, q.w as number).normalize();
  }
  return {
    id: c.id.trim().slice(0, 60),
    mode: c.mode,
    worldPoint: p,
    normal: n.normalize(),
    radiusMm: clamp(c.radiusMm, 1, 150),
    depthMm: c.depthMm === undefined ? undefined : clamp(c.depthMm, 0, 30),
    pullVector: pull ?? undefined,
    space: c.space === 'model' ? 'model' : 'world',
    source: typeof c.source === 'string' ? c.source.slice(0, 60) : undefined,
    recoverySec: c.recoverySec === undefined ? undefined : clamp(c.recoverySec, 0.05, 5),
    springShare: c.springShare === undefined || !Number.isFinite(c.springShare) ? undefined : clamp(c.springShare, 0, 0.9),
    adultOnly: c.adultOnly === true,
    ...(shape && shapeCenter ? { shape, shapeCenter, shapeRotation: shapeRotation ?? new THREE.Quaternion() } : {}),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Port rim tension (input from the rig each frame).

export interface SkinTensionPort {
  /** Balance normals where a moving transition meets much finer skin triangles. */
  balanceBoundaryNormals?: boolean;
  projectedClearanceMm?: number;
  id: string;
  /** Opening frame (model space): centre, tangent axes and outward normal. */
  origin: THREE.Vector3;
  U: THREE.Vector3;
  V: THREE.Vector3;
  N: THREE.Vector3;
  /** The port's vertex range (rim ring, canal rings, apex, skirt rings). */
  range: { start: number; count: number; rings: number; radial: number; skirt: number };
  /** Rim ring state: current, rest-at-tone and untoned rest radius per angle sample (mm), and 0..1 stretch. */
  rim: { radius: ArrayLike<number>; rest: ArrayLike<number>; base: ArrayLike<number>; stretch: ArrayLike<number> };
  recoverySec: number;
  /** Surface-region vertices the tension spreads into, with the region's sculpted height (mm) per vertex if any. */
  regionVerts: Uint32Array;
  regionHeightMm?: Float32Array;
  /** No contacts and no opening: the port is at rest (used to capture its rest shape for stretch). */
  atRest: boolean;
}

// ---------------------------------------------------------------------------------------------------------------
// The system a rig owns for torso_skin.

export interface SkinContactSystemOptions {
  geometry: THREE.BufferGeometry;
  /** Triangles omitted from rendering that still carry strain. Index the
   * original vertices, which keep their slots through refinement. */
  coveredTriangles?: Uint16Array | Uint32Array;
  /** Rest shape after static deformers (what contacts displace), and its normals. */
  staticPositions: () => Float32Array;
  staticNormals: () => Float32Array;
  /** Weld ids (UV-seam duplicates share one), for seam-consistent normals. */
  weldIds: () => Uint32Array;
  /** World ↔ model conversion through the skinning (optional: without it only 'model' contacts work). */
  skinning?: { mesh: THREE.SkinnedMesh; bones: () => THREE.Bone[]; boneInverses: () => THREE.Matrix4[]; searchBones?: number[] };
  /** Ports, read every frame. */
  ports?: () => SkinTensionPort[];
  /** Max painted soft-body weight at a model point (the spring bones' share of a contact scales with it). */
  softWeightAt?: (point: THREE.Vector3) => number;
  /** Contacts' low-frequency share goes to the spring bones. */
  pushSoftBodies?: (pushes: Array<{ point: THREE.Vector3; displacement: THREE.Vector3 }>) => void;
  /** Extra refusal (e.g. restricted areas for characters under 18); return a reason to refuse. */
  refuse?: (contact: Rig3DSkinContact, modelPoint: THREE.Vector3) => string | null;
  allowAdult?: boolean;
  maxContacts?: number;
  /**
   * Discs on the static skin (model space) that move as one piece under a contact: the skin under an appendage's root,
   * whose small, steep triangles would otherwise tip over and show at the root (T-2549).
   */
  rigidDiscs?: () => ReadonlyArray<{ point: THREE.Vector3; radiusMm: number }>;
}

export interface Rig3DSkinContactStatus {
  id: string;
  mode: Rig3DSkinContactMode;
  source?: string;
  /** 0..1: 1 while held, falling to 0 over recoverySec after release. */
  envelope: number;
  released: boolean;
  /** False when the point could not be placed on the skin this frame. */
  onSkin: boolean;
  /** Contact centre in torso bind space as of the last update (null before the first update or when off the skin). */
  modelPoint: THREE.Vector3 | null;
  /** Indentation and drag (mm) as last applied, before the envelope. */
  depthMm: number;
  pullMm: number;
}

export interface SkinContactSystem {
  /** Add or replace a contact (by id). False when refused: invalid, adult-only under 18, restricted, off the skin. */
  add(contact: Rig3DSkinContact): boolean;
  /** Release a contact; it relaxes over its recoverySec. */
  remove(id: string): boolean;
  /** Release every contact, or those from one source. */
  clear(source?: string): void;
  /** Replace every contact of one source at once (finger effectors, scenes). */
  setSourceContacts(source: string, contacts: readonly Rig3DSkinContact[]): void;
  list(): Rig3DSkinContactStatus[];
  setMaxContacts(n: number): void;
  /** Resolve a world point to model space through the skinning (null when off the skin). */
  toModel(worldPoint: THREE.Vector3, worldNormal: THREE.Vector3): { point: THREE.Vector3; normal: THREE.Vector3 } | null;
  /** Nearest rest skin vertex to a model point (position and static normal), within `maxDistM` (default 60 mm). */
  snapToSkin(point: THREE.Vector3, maxDistM?: number): { point: THREE.Vector3; normal: THREE.Vector3; index: number } | null;
  /** The torso was rebuilt (vertex count, triangles, weld ids). */
  rebuild(): void;
  /** Static positions changed (a deformer); the position buffer was rewritten from them. */
  staticChanged(): void;
  /** Apply contacts and port tension after the ports have written this frame. */
  update(dtSeconds: number): void;
  /** Vertices displaced on the last update. */
  touchedCount(): number;
  /**
   * Displacement (model space, metres) the last update gave skin vertex `i`, added to `out`; false when it was not
   * displaced. Appendages welded to the skin read it to ride a contact (T-2549).
   */
  addDisplacement(i: number, out: THREE.Vector3): boolean;
  /** The solids of the 'shape' contacts in the last update (model space), with their envelopes. */
  solids(): ReadonlyArray<{ placed: PlacedCollider; envelope: number }>;
  dispose(): void;
}

interface ContactEntry {
  contact: Rig3DSkinContact;
  envelope: number;
  released: boolean;
  onSkin: boolean;
  order: number;
  /** Nearest vertex last frame: world contacts start the skinning inversion there. */
  hint: number;
  modelPoint: THREE.Vector3 | null;
  depthMm: number;
  pullMm: number;
}

const HASH_CELL = 0.016;
/** Neighbour limit (T-2549): largest displacement difference along a skin edge, as a share of its rest length. */
export const CONTACT_TANGENT_LIMIT = 0.4;
export const CONTACT_NORMAL_LIMIT = 0.9;
const CONTACT_LIMIT_ITERATIONS = 24;
/** Skin under an appendage root moves as one piece; this far (mm) past the root it blends back into the field. */
const RIGID_DISC_BLEND_MM = 4;

export function createSkinContactSystem(opts: SkinContactSystemOptions): SkinContactSystem {
  const geo = opts.geometry;
  const allowAdult = opts.allowAdult ?? false;
  let maxContacts = Math.max(0, Math.floor(opts.maxContacts ?? 16));
  const contacts = new Map<string, ContactEntry>();
  let order = 0;

  // Per-rebuild data.
  let count = 0;
  let restPos = new Float32Array(0); // static, with port ranges replaced by their captured rest shape
  let triStart = new Uint32Array(0);
  // Triangle corners, a per-frame face-normal cache, and unique edge neighbours with rest lengths (for stretch).
  let triV = new Uint32Array(0);
  let faceN = new Float32Array(0);
  let faceStamp = new Uint32Array(0);
  let nbrStart = new Uint32Array(0);
  let nbrEnd = new Uint32Array(0);
  let nbrSeen = new Uint32Array(0);
  let nextEdge = 1;
  let nbr = new Uint32Array(0);
  let nbrRest = new Float32Array(0);
  let sStampArr = new Uint32Array(0);
  let triList = new Uint32Array(0);
  let dupStart = new Uint32Array(0);
  let dupList = new Uint32Array(0);
  let weld = new Uint32Array(0);
  // Dense grid over the rest shape's bounds (CSR: cell → vertex list).
  let grid = { ox: 0, oy: 0, oz: 0, nx: 0, ny: 0, nz: 0, start: new Uint32Array(1), items: new Uint32Array(0) };
  /** 0 free, 1 port skirt and 3 port rim (both additive), 2 canal/apex (never touched). */
  let portClass = new Uint8Array(0);
  let balancedWelds: Set<number> | undefined;
  let angleWelds: Set<number> | undefined;
  const portRestCaptured = new Set<string>();
  let stretchAttr: THREE.BufferAttribute | null = null;

  // Per-frame scratch.
  let disp = new Float32Array(0);
  let inten = new Float32Array(0);
  let stamp = new Uint32Array(0);
  let ringStamp = new Uint32Array(0);
  let frame = 1;
  let touchedPrev: number[] = [];
  let ringPrev: number[] = [];
  let solidsPrev: Array<{ placed: PlacedCollider; envelope: number }> = [];
  let stretchPrev: number[] = [];
  let weldsSynced = false;
  const tension = new Map<string, { draw: Float32Array; tight: Float32Array }>();

  const positionAttr = () => geo.getAttribute('position') as THREE.BufferAttribute;
  const normalAttr = () => geo.getAttribute('normal') as THREE.BufferAttribute;

  let limitStamp = new Uint32Array(0);
  let inActive = new Uint32Array(0);
  let limitFrame = 1;
  const limitNeighbourDisplacement = (touched: number[], touch: (i: number) => void, SN: Float32Array) => {
    if (limitStamp.length !== count) limitStamp = new Uint32Array(count);
    if (inActive.length !== count) inActive = new Uint32Array(count);
    let active = touched.slice();
    for (let it = 0; it < CONTACT_LIMIT_ITERATIONS && active.length; it++) {
      if (++limitFrame > 0xfffffff0) {
        limitFrame = 1;
        limitStamp.fill(0);
        inActive.fill(0);
      }
      // Each edge once: from its lower end when both ends are active this pass.
      const pass = limitFrame;
      for (const i of active) inActive[i] = pass;
      const next: number[] = [];
      const wake = (i: number) => {
        if (limitStamp[i] !== limitFrame) {
          limitStamp[i] = limitFrame;
          next.push(i);
        }
      };
      for (const i of active) {
        if (portClass[i] === 2) continue;
        const wi = portClass[i] ? 0 : 1;
        for (let q = neighbours(i); q < nbrEnd[i]!; q++) {
          const j = nbr[q]!;
          if (portClass[j] === 2 || (j < i && inActive[j] === pass)) continue;
          const wj = portClass[j] ? 0 : 1;
          if (!wi && !wj) continue;
          const rl = nbrRest[q]!;
          if (rl < 1e-6) continue;
          const jt = stamp[j] === frame;
          const ix = i * 3;
          const jx = j * 3;
          const ddx = disp[ix]! - (jt ? disp[jx]! : 0);
          const ddy = disp[ix + 1]! - (jt ? disp[jx + 1]! : 0);
          const ddz = disp[ix + 2]! - (jt ? disp[jx + 2]! : 0);
          let nx = SN[ix]! + SN[jx]!;
          let ny = SN[ix + 1]! + SN[jx + 1]!;
          let nz = SN[ix + 2]! + SN[jx + 2]!;
          const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
          if (nl < 1e-9) continue;
          nx /= nl;
          ny /= nl;
          nz /= nl;
          const dn = ddx * nx + ddy * ny + ddz * nz;
          const tx = ddx - dn * nx;
          const ty = ddy - dn * ny;
          const tz = ddz - dn * nz;
          const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
          const tMax = CONTACT_TANGENT_LIMIT * rl;
          const nMax = CONTACT_NORMAL_LIMIT * rl;
          const st = tl > tMax ? (tl - tMax) / tl : 0;
          const en = Math.abs(dn) > nMax ? dn - Math.sign(dn) * nMax : 0;
          if (!st && !en) continue;
          const cx = tx * st + nx * en;
          const cy = ty * st + ny * en;
          const cz = tz * st + nz * en;
          if (!jt) touch(j);
          const fi = wi / (wi + wj);
          const fj = wj / (wi + wj);
          disp[ix] -= cx * fi;
          disp[ix + 1] -= cy * fi;
          disp[ix + 2] -= cz * fi;
          disp[jx] += cx * fj;
          disp[jx + 1] += cy * fj;
          disp[jx + 2] += cz * fj;
          wake(i);
          wake(j);
        }
      }
      // UV-seam duplicates share one displacement, or the seam would open.
      for (const i of next) {
        const w = weld[i]!;
        const a = dupStart[w]!;
        const b = dupStart[w + 1]!;
        if (b - a < 2) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        for (let d = a; d < b; d++) {
          const v = dupList[d]!;
          if (stamp[v] !== frame) continue;
          sx += disp[v * 3]!;
          sy += disp[v * 3 + 1]!;
          sz += disp[v * 3 + 2]!;
        }
        const k = b - a;
        for (let d = a; d < b; d++) {
          const v = dupList[d]!;
          if (portClass[v]) continue;
          touch(v);
          disp[v * 3] = sx / k;
          disp[v * 3 + 1] = sy / k;
          disp[v * 3 + 2] = sz / k;
        }
      }
      active = next;
    }
  };

  const rigidDiscs = (discs: ReadonlyArray<{ point: THREE.Vector3; radiusMm: number }>, touch: (i: number) => void) => {
    for (const d of discs) {
      const r = d.radiusMm * MM;
      const outer = r + RIGID_DISC_BLEND_MM * MM;
      let any = false;
      let n = 0;
      let mx = 0;
      let my = 0;
      let mz = 0;
      const inside: number[] = [];
      forEachNear(d.point.x, d.point.y, d.point.z, outer, (i) => {
        if (portClass[i]) return;
        const dist = Math.hypot(restPos[i * 3]! - d.point.x, restPos[i * 3 + 1]! - d.point.y, restPos[i * 3 + 2]! - d.point.z);
        if (dist > outer) return;
        inside.push(i);
        if (dist > r) return;
        n++;
        if (stamp[i] === frame) {
          any = true;
          mx += disp[i * 3]!;
          my += disp[i * 3 + 1]!;
          mz += disp[i * 3 + 2]!;
        }
      });
      if (!any || !n) continue;
      mx /= n;
      my /= n;
      mz /= n;
      for (const i of inside) {
        const dist = Math.hypot(restPos[i * 3]! - d.point.x, restPos[i * 3 + 1]! - d.point.y, restPos[i * 3 + 2]! - d.point.z);
        const w = 1 - smoothstep(r, outer, dist);
        if (w <= 0) continue;
        touch(i);
        disp[i * 3] += (mx - disp[i * 3]!) * w;
        disp[i * 3 + 1] += (my - disp[i * 3 + 1]!) * w;
        disp[i * 3 + 2] += (mz - disp[i * 3 + 2]!) * w;
      }
    }
  };

  let shapeChanged = false;
  let hashCursor = new Uint32Array(0);
  let nearest: ReturnType<typeof skinNearest> | undefined;
  const buildHash = () => {
    nearest = undefined;
    const P = restPos;
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < count; i++) {
      const x = P[i * 3]!;
      const y = P[i * 3 + 1]!;
      const z = P[i * 3 + 2]!;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
    if (!(maxX >= minX)) {
      grid = { ox: 0, oy: 0, oz: 0, nx: 0, ny: 0, nz: 0, start: new Uint32Array(1), items: new Uint32Array(0) };
      return;
    }
    const nx = Math.min(256, Math.floor((maxX - minX) / HASH_CELL) + 1);
    const ny = Math.min(256, Math.floor((maxY - minY) / HASH_CELL) + 1);
    const nz = Math.min(256, Math.floor((maxZ - minZ) / HASH_CELL) + 1);
    const cellOf = (i: number) => {
      const ix = Math.min(nx - 1, Math.floor((P[i * 3]! - minX) / HASH_CELL));
      const iy = Math.min(ny - 1, Math.floor((P[i * 3 + 1]! - minY) / HASH_CELL));
      const iz = Math.min(nz - 1, Math.floor((P[i * 3 + 2]! - minZ) / HASH_CELL));
      return (ix * ny + iy) * nz + iz;
    };
    const cells = nx * ny * nz;
    const start = grid.start.length === cells + 1 ? grid.start.fill(0) : new Uint32Array(cells + 1);
    for (let i = 0; i < count; i++) if (portClass[i] !== 2) start[cellOf(i) + 1]!++;
    for (let c = 0; c < cells; c++) start[c + 1] = start[c + 1]! + start[c]!;
    const items = grid.items.length === start[cells] ? grid.items : new Uint32Array(start[cells]!);
    if (hashCursor.length !== cells) hashCursor = new Uint32Array(cells);
    const fill = hashCursor;
    fill.set(start.subarray(0, cells));
    for (let i = 0; i < count; i++) if (portClass[i] !== 2) items[fill[cellOf(i)]!++] = i;
    grid = { ox: minX, oy: minY, oz: minZ, nx, ny, nz, start, items };
  };

  const forEachNear = (x: number, y: number, z: number, radius: number, fn: (i: number) => void) => {
    ensureContactGeometry();
    const g = grid;
    if (!g.nx) return;
    const x0 = Math.max(0, Math.floor((x - radius - g.ox) / HASH_CELL));
    const x1 = Math.min(g.nx - 1, Math.floor((x + radius - g.ox) / HASH_CELL));
    const y0 = Math.max(0, Math.floor((y - radius - g.oy) / HASH_CELL));
    const y1 = Math.min(g.ny - 1, Math.floor((y + radius - g.oy) / HASH_CELL));
    const z0 = Math.max(0, Math.floor((z - radius - g.oz) / HASH_CELL));
    const z1 = Math.min(g.nz - 1, Math.floor((z + radius - g.oz) / HASH_CELL));
    for (let ix = x0; ix <= x1; ix++)
      for (let iy = y0; iy <= y1; iy++) {
        const row = (ix * g.ny + iy) * g.nz;
        const a = g.start[row + z0]!;
        const b = g.start[row + z1 + 1]!;
        for (let q = a; q < b; q++) fn(g.items[q]!);
      }
  };

  const nearestVertex = (point: THREE.Vector3, maxDist: number) => {
    ensureContactGeometry();
    nearest ??= skinNearest(restPos, grid.items);
    return nearest(point, maxDist);
  };

  const classifyPorts = (ports: SkinTensionPort[]) => {
    portClass = new Uint8Array(count);
    for (const p of ports) {
      const r = p.range;
      if (!r.count) continue;
      const canalStart = r.start + r.radial;
      const skirtStart = r.start + r.count - r.skirt * r.radial;
      for (let i = r.start; i < r.start + r.count && i < count; i++) portClass[i] = i < canalStart ? 3 : i < skirtStart ? 2 : 1;
    }
  };

  const buildTopology = (ports: SkinTensionPort[]) => {
    const index = geo.index ? (geo.index.array as ArrayLike<number>) : null;
    const hidden = opts.coveredTriangles;
    const drawn = index?.length ?? count;
    triV = new Uint32Array(drawn + (hidden?.length ?? 0));
    if (index) triV.set(index);
    else for (let i = 0; i < drawn; i++) triV[i] = i;
    if (hidden) triV.set(hidden, drawn);
    const tris = triV.length / 3;
    faceN = new Float32Array(tris * 3);
    faceStamp = new Uint32Array(tris);
    // Build incidence in original face order. Keep the seam snapshot even
    // if the renderer changes its index again before the first contact.
    triStart = new Uint32Array(count + 1);
    for (let j = 0; j < triV.length; j++) triStart[triV[j]! + 1]!++;
    for (let i = 0; i < count; i++) triStart[i + 1]! += triStart[i]!;
    triList = new Uint32Array(triStart[count]!);
    const fill = triStart.slice(0, count);
    for (let j = 0, t = 0; j < triV.length; j += 3, t++) {
      triList[fill[triV[j]!]!++] = t;
      triList[fill[triV[j + 1]!]!++] = t;
      triList[fill[triV[j + 2]!]!++] = t;
    }
    const ids = opts.weldIds();
    weld = ids.length >= count ? ids.slice(0, count) : Uint32Array.from({ length: count }, (_, i) => ids[i] ?? i);
    // The expanded band can be orders of magnitude larger than the next
    // strip of skin. Identify only shared outer welds from the final topology.
    balancedWelds = undefined;
    for (const port of ports) {
      if (!port.balanceBoundaryNormals) continue;
      const { start, count: size, skirt, radial } = port.range;
      const first = start + size - skirt * radial;
      for (let i = first; i < start + size && i < count; i++) {
        for (let q = triStart[i]!; q < triStart[i + 1]!; q++) {
          const t = triList[q]! * 3;
          for (let k = 0; k < 3; k++) {
            const v = triV[t + k]!;
            if (portClass[v] === 0) (balancedWelds ??= new Set()).add(weld[v]!);
          }
        }
      }
    }
    dupStart = new Uint32Array(count + 1);
    for (let i = 0; i < count; i++) dupStart[weld[i]! + 1]!++;
    for (let i = 0; i < count; i++) dupStart[i + 1]! += dupStart[i]!;
    dupList = new Uint32Array(count);
    fill.set(dupStart.subarray(0, count));
    for (let i = 0; i < count; i++) dupList[fill[weld[i]!]!++] = i;
    // The first skin strip beyond a balanced boundary can have nearly
    // straight corners on thin faces. Use corner angles there so a broad
    // face on the other side of a crease cannot dominate the whole fan.
    angleWelds = undefined;
    if (balancedWelds) {
      angleWelds = new Set();
      for (const w of balancedWelds) {
        for (let d = dupStart[w]!; d < dupStart[w + 1]!; d++) {
          const i = dupList[d]!;
          for (let q = triStart[i]!; q < triStart[i + 1]!; q++) {
            const t = triList[q]! * 3;
            for (let k = 0; k < 3; k++) {
              const v = triV[t + k]!;
              if (!portClass[v] && !balancedWelds.has(weld[v]!)) angleWelds.add(weld[v]!);
            }
          }
        }
      }
    }
    nbrStart = new Uint32Array(count);
    nbrEnd = new Uint32Array(count);
    nbrSeen = new Uint32Array(count);
    nextEdge = 1;
    sStampArr = new Uint32Array(count);
  };

  const setLength = (i: number, j: number, q: number) => {
    const rx = restPos[j * 3]! - restPos[i * 3]!;
    const ry = restPos[j * 3 + 1]! - restPos[i * 3 + 1]!;
    const rz = restPos[j * 3 + 2]! - restPos[i * 3 + 2]!;
    nbrRest[q] = Math.sqrt(rx * rx + ry * ry + rz * rz);
  };

  // Most of the character is untouched. Materialize ordered neighbours
  // just for a contact, its strain ring or a changed surface boundary.
  // Offset zero means unvisited, so even an isolated point is cached.
  const neighbours = (i: number) => {
    if (nbrStart[i]) return nbrStart[i]!;
    const first = triStart[i]!,
      end = triStart[i + 1]!;
    const need = nextEdge + (end - first) * 2;
    if (need > nbr.length) {
      const size = Math.max(need, 1024, nbr.length * 2);
      const edges = new Uint32Array(size),
        lengths = new Float32Array(size);
      edges.set(nbr);
      lengths.set(nbrRest);
      nbr = edges;
      nbrRest = lengths;
    }
    const start = nextEdge;
    for (let q = first; q < end; q++) {
      const t = triList[q]! * 3;
      for (let k = 0; k < 3; k++) {
        const j = triV[t + k]!;
        if (i === j || nbrSeen[j] === i + 1) continue;
        nbrSeen[j] = i + 1;
        nbr[nextEdge] = j;
        setLength(i, j, nextEdge++);
      }
    }
    nbrStart[i] = start;
    nbrEnd[i] = nextEdge;
    return start;
  };

  // A static refit changes lengths, never membership. Unvisited edges
  // will read the latest rest snapshot on first use.
  const computeRestLengths = (from = 0, to = count) => {
    for (let i = from; i < to; i++) for (let q = nbrStart[i]!; q < nbrEnd[i]!; q++) setLength(i, nbr[q]!, q);
  };

  const refreshRest = () => {
    const sp = opts.staticPositions();
    if (restPos.length !== count * 3) restPos = new Float32Array(count * 3);
    else if (sp.length < restPos.length) restPos.fill(0, sp.length);
    restPos.set(sp.subarray(0, Math.min(sp.length, count * 3)));
    // Port vertices: the port's own rest (captured once the port is at rest after a rebuild), else the build shape.
    const live = positionAttr().array as Float32Array;
    for (const p of opts.ports?.() ?? []) {
      if (!portRestCaptured.has(p.id)) continue;
      const r = p.range;
      restPos.set(live.subarray(r.start * 3, Math.min(count, r.start + r.count) * 3), r.start * 3);
    }
    nearest = undefined;
    shapeChanged = true;
  };

  // Keep the exact rest snapshot, including captured port vertices.
  // During an edit many such snapshots can arrive between contacts.
  // Rebuild the grid and edge lengths on the first query that needs
  // them, before any contact, snap, rim tension or stretch calculation.
  const ensureContactGeometry = () => {
    if (!shapeChanged) return;
    if (nextEdge > 1) computeRestLengths();
    buildHash();
    shapeChanged = false;
  };

  // World → model through the skinning: find the bone whose inverse lands the point on the rest skin (or start at
  // last frame's vertex), then invert the blended skinning matrix of the nearest vertex twice.
  const toModelHinted = (
    worldPoint: THREE.Vector3,
    worldNormal: THREE.Vector3,
    hint: number,
  ): { point: THREE.Vector3; normal: THREE.Vector3; vertex: number; inverse: THREE.Matrix4 } | null => {
    const sk = opts.skinning;
    if (!sk || !count) return null;
    const bones = sk.bones();
    const inv = sk.boneInverses();
    sk.mesh.updateWorldMatrix(true, false);
    const B = (i: number, out: THREE.Matrix4) => out.multiplyMatrices(bones[i]!.matrixWorld, inv[i]!).multiply(sk.mesh.bindMatrix);
    const m = new THREE.Matrix4();
    const mi = new THREE.Matrix4();
    const p = new THREE.Vector3();
    let best: { i: number; d: number; p: THREE.Vector3 } | null = hint >= 0 && hint < count ? { i: hint, d: 0, p: worldPoint.clone() } : null;
    const search = best ? [] : (sk.searchBones ?? bones.map((_, i) => i));
    for (const bi of search) {
      if (!bones[bi]) continue;
      p.copy(worldPoint).applyMatrix4(mi.copy(B(bi, m)).invert());
      const nv = nearestVertex(p, 0.035);
      if (nv.i >= 0 && (!best || nv.d < best.d)) best = { i: nv.i, d: nv.d, p: p.clone() };
    }
    if (!best) return null;
    // Refine with the blended skinning matrix at the nearest vertex (twice).
    const si = geo.getAttribute('skinIndex') as THREE.BufferAttribute;
    const sw = geo.getAttribute('skinWeight') as THREE.BufferAttribute;
    const blended = new THREE.Matrix4();
    const tmp = new THREE.Matrix4();
    let point = best.p;
    let vi = best.i;
    for (let it = 0; it < 2; it++) {
      blended.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(vi, k);
        if (w <= 0) continue;
        const bi = si.getComponent(vi, k);
        if (!bones[bi]) continue;
        B(bi, tmp);
        for (let e = 0; e < 16; e++) blended.elements[e] += tmp.elements[e]! * w;
      }
      mi.copy(blended).invert();
      point = worldPoint.clone().applyMatrix4(mi);
      const nv = nearestVertex(point, 0.05);
      if (nv.i < 0) return hint >= 0 ? toModelHinted(worldPoint, worldNormal, -1) : null;
      vi = nv.i;
    }
    const normal = worldNormal.clone().transformDirection(mi).normalize();
    return { point, normal, vertex: vi, inverse: mi };
  };
  const system: SkinContactSystem = {
    add(raw) {
      const c = normalizeSkinContact(raw);
      if (!c) return false;
      if (c.adultOnly && !allowAdult) return false;
      const resolved = c.space === 'model' ? { point: c.worldPoint, normal: c.normal } : system.toModel(c.worldPoint, c.normal);
      if (!resolved) return false;
      if (opts.refuse?.(c, resolved.point)) return false;
      const prev = contacts.get(c.id);
      contacts.set(c.id, {
        contact: c,
        envelope: prev && !prev.released ? prev.envelope : 0,
        released: false,
        onSkin: true,
        order: order++,
        hint: prev?.hint ?? -1,
        modelPoint: prev?.modelPoint ?? null,
        depthMm: prev?.depthMm ?? 0,
        pullMm: prev?.pullMm ?? 0,
      });
      return true;
    },
    remove(id) {
      const e = contacts.get(id);
      if (!e || e.released) return false;
      e.released = true;
      return true;
    },
    clear(source) {
      for (const e of contacts.values()) if (source === undefined || e.contact.source === source) e.released = true;
    },
    setSourceContacts(source, list) {
      const keep = new Set<string>();
      for (const c of list) {
        const id = `${source}:${c.id}`;
        if (system.add({ ...c, id, source })) keep.add(id);
      }
      for (const [id, e] of contacts) if (e.contact.source === source && !keep.has(id)) e.released = true;
    },
    list: () =>
      [...contacts.entries()].map(([id, e]) => ({
        id,
        mode: e.contact.mode,
        source: e.contact.source,
        envelope: e.envelope,
        released: e.released,
        onSkin: e.onSkin,
        modelPoint: e.modelPoint ? e.modelPoint.clone() : null,
        depthMm: e.depthMm,
        pullMm: e.pullMm,
      })),
    setMaxContacts(n) {
      maxContacts = Math.max(0, Math.floor(Number.isFinite(n) ? n : 0));
    },
    toModel(worldPoint, worldNormal) {
      const r = toModelHinted(worldPoint, worldNormal, -1);
      return r ? { point: r.point, normal: r.normal } : null;
    },

    snapToSkin(point, maxDistM = 0.06) {
      if (!count) system.rebuild();
      const nv = nearestVertex(point, maxDistM);
      if (nv.i < 0) return null;
      const SN = opts.staticNormals();
      return {
        index: nv.i,
        point: new THREE.Vector3(restPos[nv.i * 3]!, restPos[nv.i * 3 + 1]!, restPos[nv.i * 3 + 2]!),
        normal: new THREE.Vector3(SN[nv.i * 3]!, SN[nv.i * 3 + 1]!, SN[nv.i * 3 + 2]!).normalize(),
      };
    },
    rebuild() {
      count = positionAttr().count;
      portRestCaptured.clear();
      for (const e of contacts.values()) e.hint = -1;
      const ports = opts.ports?.() ?? [];
      classifyPorts(ports);
      buildTopology(ports);
      refreshRest();
      ensureContactGeometry();
      disp = new Float32Array(count * 3);
      inten = new Float32Array(count);
      stamp = new Uint32Array(count);
      ringStamp = new Uint32Array(count);
      touchedPrev = [];
      solidsPrev = [];
      ringPrev = [];
      stretchPrev = [];
      weldsSynced = false;
      tension.clear();
      stretchAttr = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
      stretchAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('skinStretch', stretchAttr);
    },
    staticChanged() {
      if (!count) return;
      if (positionAttr().count !== count) {
        system.rebuild();
        return;
      }
      refreshRest();
      // The buffer was rewritten from static positions: nothing is displaced any more.
      touchedPrev = [];
      ringPrev = [];
      solidsPrev = [];
      weldsSynced = false;
      frame++;
    },
    update(dt) {
      const posAttr = positionAttr();
      if (!count || posAttr.count !== count) system.rebuild();
      const P = posAttr.array as Float32Array;
      const Nn = normalAttr().array as Float32Array;
      const SP = opts.staticPositions();
      const SN = opts.staticNormals();
      frame++;
      if (frame > 0xfffffff0) {
        frame = 1;
        stamp.fill(0);
        ringStamp.fill(0);
      }

      // 1. Envelopes: ramp in over ~80 ms, out over recoverySec; drop finished contacts.
      for (const [id, e] of contacts) {
        if (e.released) {
          e.envelope -= dt / Math.max(0.05, e.contact.recoverySec ?? 0.35);
          if (e.envelope <= 0) contacts.delete(id);
        } else e.envelope = Math.min(1, e.envelope + dt / 0.08);
      }

      // 2. Resolve the contacts that count (most recent first, up to maxContacts) into model space.
      const active = [...contacts.values()].sort((a, b) => b.order - a.order).slice(0, maxContacts);
      const resolved: ResolvedSkinContact[] = [];
      solidsPrev = [];
      const pushes: Array<{ point: THREE.Vector3; displacement: THREE.Vector3 }> = [];
      for (const e of active) {
        const c = e.contact;
        let point = c.worldPoint;
        let normal = c.normal;
        let pull = c.pullVector;
        let modelFromWorld: THREE.Matrix4 | null = null;
        if (c.space !== 'model') {
          const r = toModelHinted(c.worldPoint, c.normal, e.hint);
          e.onSkin = !!r;
          if (!r) continue;
          e.hint = r.vertex;
          point = r.point;
          normal = r.normal;
          if (c.pullVector) pull = c.pullVector.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(r.inverse));
          modelFromWorld = r.inverse;
        }
        const rc = resolveSkinContactFrame(c, point, normal, pull);
        rc.envelope = clamp(e.envelope, 0, 1);
        if (c.mode === 'shape' && c.shape && c.shapeCenter) {
          // The solid into model space through the same skinning inverse as its contact point.
          const m = new THREE.Matrix4().compose(c.shapeCenter, c.shapeRotation ?? new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
          if (c.space !== 'model' && modelFromWorld) {
            m.premultiply(modelFromWorld);
            // Drop any scale or shear the blended skinning matrix brings: the solid stays rigid.
            const pos = new THREE.Vector3();
            const rot = new THREE.Quaternion();
            m.decompose(pos, rot, new THREE.Vector3());
            m.compose(pos, rot, new THREE.Vector3(1, 1, 1));
          }
          rc.placed = placeCollider(c.shape, m);
          // Depth: how far the skin at the contact point is inside the solid.
          rc.depthM = Math.max(0, -placedSignedDistanceMm(rc.placed, rc.point)) * MM;
          const reachMm = Math.min(c.radiusMm, colliderBoundingRadiusMm(c.shape) + 4 * shapeBulgeWidthMm(c.shape));
          rc.radiusM = Math.max(reachMm, 1) * MM;
        }
        (e.modelPoint ??= new THREE.Vector3()).copy(rc.point);
        e.depthMm = rc.depthM * 1000;
        e.pullMm = rc.pullM.length() * 1000;
        const springShare = c.springShare ?? (c.mode === 'shape' ? SHAPE_CONTACT_SPRING_SHARE : 0.4);
        const share = springShare * clamp(opts.softWeightAt?.(rc.point) ?? 0, 0, 1);
        rc.surfaceScale = 1 - share;
        resolved.push(rc);
        // Live solids stay at full strength during ramp-in. Only a released
        // solid fades with the tissue recovery.
        if (rc.placed && rc.envelope > 0) solidsPrev.push({ placed: rc.placed, envelope: e.released ? rc.envelope : 1 });
        if (share > 0) {
          pushes.push({
            point: rc.point.clone(),
            displacement: rc.normal
              .clone()
              .multiplyScalar(-rc.depthM)
              .add(rc.pullM)
              .multiplyScalar(share * rc.envelope),
          });
        }
      }
      opts.pushSoftBodies?.(pushes);

      // 3. Accumulate displacements.
      const touched: number[] = [];
      const vn = new THREE.Vector3();
      const out = new THREE.Vector3();
      const touch = (i: number) => {
        if (stamp[i] !== frame) {
          stamp[i] = frame;
          disp[i * 3] = 0;
          disp[i * 3 + 1] = 0;
          disp[i * 3 + 2] = 0;
          inten[i] = 0;
          touched.push(i);
        }
      };
      for (const rc of resolved) {
        const reach = contactReachM(rc);
        forEachNear(rc.point.x, rc.point.y, rc.point.z, reach, (i) => {
          if (portClass[i] === 2) return;
          const x = restPos[i * 3]!;
          const y = restPos[i * 3 + 1]!;
          const z = restPos[i * 3 + 2]!;
          const dx = x - rc.point.x;
          const dy = y - rc.point.y;
          const dz = z - rc.point.z;
          if (dx * dx + dy * dy + dz * dz > reach * reach) return;
          vn.set(SN[i * 3]!, SN[i * 3 + 1]!, SN[i * 3 + 2]!);
          out.set(0, 0, 0);
          const s = skinContactDisplacement(rc, x, y, z, vn, out);
          if (s <= 0 && out.lengthSq() === 0) return;
          touch(i);
          disp[i * 3] += out.x;
          disp[i * 3 + 1] += out.y;
          disp[i * 3 + 2] += out.z;
          inten[i] = Math.max(inten[i]!, s);
        });
      }

      // 3b. Neighbour limit (T-2549): along every skin edge, the two ends may differ in displacement by at most
      // CONTACT_TANGENT_LIMIT of the edge's rest length across the skin and CONTACT_NORMAL_LIMIT along it. A field
      // steeper than that would turn triangles over (skin sliding over its neighbours, a fold at a crease); the excess
      // is shared between the two ends, so the dent spreads a few rings wider instead. Port vertices stay put.
      // First, under an appendage root the skin moves as one piece (its mean), blending back over RIGID_DISC_BLEND_MM;
      // then the limit evens out what is left, the blend included.
      if (touched.length && opts.rigidDiscs) rigidDiscs(opts.rigidDiscs(), touch);
      if (touched.length) limitNeighbourDisplacement(touched, touch, SN);

      // 4. Port rim tension: draw the surrounding skin toward the opening and flatten the region's folds.
      const ports = opts.ports?.() ?? [];
      if (ports.length) ensureContactGeometry();
      const live = new Set<string>();
      const tense = new Set<string>();
      for (const p of ports) {
        live.add(p.id);
        const Nr = p.range.radial;
        if (!Nr || !p.range.count) continue;
        if (p.atRest && !portRestCaptured.has(p.id)) {
          portRestCaptured.add(p.id);
          nearest = undefined;
          restPos.set(P.subarray(p.range.start * 3, Math.min(count, p.range.start + p.range.count) * 3), p.range.start * 3);
          // Rest lengths of the port and of every skin vertex that shares an edge with it.
          computeRestLengths(p.range.start, Math.min(count, p.range.start + p.range.count));
          for (let i = p.range.start; i < Math.min(count, p.range.start + p.range.count); i++) {
            for (let q = neighbours(i); q < nbrEnd[i]!; q++) {
              const j = nbr[q]!;
              if (j < p.range.start || j >= p.range.start + p.range.count) computeRestLengths(j, j + 1);
            }
          }
        }
        let t = tension.get(p.id);
        if (!t || t.draw.length !== Nr) tension.set(p.id, (t = { draw: new Float32Array(Nr), tight: new Float32Array(Nr) }));
        const relax = Math.exp(-dt / Math.max(0.05, p.recoverySec / 4));
        let any = false;
        for (let j = 0; j < Nr; j++) {
          const open = Math.max(0, (p.rim.radius[j] ?? 0) - (p.rim.rest[j] ?? 0));
          const tight = clamp(p.rim.stretch[j] ?? 0, 0, 1);
          t.draw[j] = open >= t.draw[j]! ? open : Math.max(open, t.draw[j]! * relax);
          t.tight[j] = tight >= t.tight[j]! ? tight : Math.max(tight, t.tight[j]! * relax);
          if (t.draw[j]! < 0.05) t.draw[j] = open;
          if (t.tight[j]! < 0.005) t.tight[j] = tight;
          if (t.draw[j]! > 0.05 || t.tight[j]! > 0.005) any = true;
        }
        if (!any) continue;
        tense.add(p.id);
        const skirtStart = p.range.start + p.range.count - p.range.skirt * Nr;
        const apply = (i: number, hMm: number) => {
          if (portClass[i] === 2 || (i >= p.range.start && i < p.range.start + Nr)) return;
          const x = restPos[i * 3]! - p.origin.x;
          const y = restPos[i * 3 + 1]! - p.origin.y;
          const z = restPos[i * 3 + 2]! - p.origin.z;
          const u = x * p.U.x + y * p.U.y + z * p.U.z;
          const v = x * p.V.x + y * p.V.y + z * p.V.z;
          const rho = Math.hypot(u, v);
          if (rho < 1e-6) return;
          let phi = Math.atan2(v, u);
          if (phi < 0) phi += TAU;
          const j = Math.round((phi / TAU) * Nr) % Nr;
          const r0 = p.rim.base[j] ?? 0;
          const draw = t.draw[j]!;
          const tight = t.tight[j]!;
          const e = Math.max(0, rho / MM - r0);
          const lambda = 6 + 0.6 * r0 + 0.5 * draw;
          if (e > lambda * 5) return;
          const fall = Math.exp(-e / lambda) * smoothstep(0, 3, e);
          const amt = draw * 0.45 * fall * MM;
          touch(i);
          disp[i * 3] -= ((p.U.x * u + p.V.x * v) / rho) * amt;
          disp[i * 3 + 1] -= ((p.U.y * u + p.V.y * v) / rho) * amt;
          disp[i * 3 + 2] -= ((p.U.z * u + p.V.z * v) / rho) * amt;
          if (hMm) {
            const flat = -hMm * MM * Math.min(1, tight * 1.2 + draw / Math.max(4, r0 * 2)) * 0.75 * Math.exp(-e / (2 * lambda));
            disp[i * 3] += SN[i * 3]! * flat;
            disp[i * 3 + 1] += SN[i * 3 + 1]! * flat;
            disp[i * 3 + 2] += SN[i * 3 + 2]! * flat;
          }
          inten[i] = Math.max(inten[i]!, clamp(Math.max(tight, draw / Math.max(1, r0)) * Math.exp(-e / lambda), 0, 1));
        };
        p.regionVerts.forEach((i, k) => {
          if (i < count) apply(i, p.regionHeightMm?.[k] ?? 0);
        });
        for (let i = skirtStart; i < p.range.start + p.range.count && i < count; i++) apply(i, 0);
      }
      // A compliant opening can grow past the cut in the rest mesh. Move the
      // attached skin outward with it, after *all* nearby tension fields have
      // contributed. Use the solved outline, including shared boundary limits.
      for (const p of ports) {
        const reserve = p.projectedClearanceMm;
        if (!reserve || !p.range.skirt || !tense.has(p.id)) continue;
        const { start, radial, skirt, count: size } = p.range;
        const end = start + size;
        const first = end - skirt * radial;
        let peak = 0;
        for (let j = 0; j < radial; j++) peak = Math.max(peak, p.rim.radius[j]!);
        if (peak < reserve - 1.5) continue;
        const offset = new THREE.Vector3();
        const margin = 1.25 * MM;
        const points = new Set<number>();
        for (let i = first; i < end; i++) {
          points.add(i);
          for (let q = neighbours(i); q < nbrEnd[i]!; q++) {
            const v = nbr[q]!;
            if (v < start || v >= end) points.add(v);
          }
        }
        for (const i of p.regionVerts) points.add(i);
        for (const i of points) {
          if (portClass[i]! >= 2) continue;
          const k = i * 3;
          offset.fromArray(portClass[i] ? P : SP, k).sub(p.origin);
          if (stamp[i] === frame) {
            offset.x += disp[k]!;
            offset.y += disp[k + 1]!;
            offset.z += disp[k + 2]!;
          }
          const u = offset.dot(p.U),
            v = offset.dot(p.V);
          const d = Math.hypot(u, v);
          if (d < 1e-7 || d > (peak + 3) * MM) continue;
          // A neighboring surface can shorten one side, so a uniform
          // angle lookup into the radial samples is no longer valid.
          let rim = 0;
          for (let j = 0; j < radial; j++) {
            offset.fromArray(P, (start + j) * 3).sub(p.origin);
            rim = Math.max(rim, (u * offset.dot(p.U) + v * offset.dot(p.V)) / d);
          }
          const row = Math.floor((i - first) / radial);
          const gap = row >= 0 && row < skirt ? (margin * (row + 1)) / (skirt + 1) : margin;
          const delta = rim + gap - d;
          if (delta <= 0) continue;
          touch(i);
          disp[k] += (delta * (p.U.x * u + p.V.x * v)) / d;
          disp[k + 1] += (delta * (p.U.y * u + p.V.y * v)) / d;
          disp[k + 2] += (delta * (p.U.z * u + p.V.z * v)) / d;
        }
      }
      for (const id of tension.keys()) if (!live.has(id)) tension.delete(id);
      const allPortsAtRest = ports.every((p) => p.atRest);
      if (touched.length === 0 && touchedPrev.length === 0 && tense.size === 0 && allPortsAtRest && weldsSynced) {
        return;
      }

      // 5. Restore what was displaced last frame and isn't now; normals of anything left behind.
      let lo = Infinity;
      let hi = -1;
      const mark = (i: number) => {
        if (i < lo) lo = i;
        if (i > hi) hi = i;
      };
      for (const i of touchedPrev) {
        if (stamp[i] === frame || portClass[i]) continue;
        P[i * 3] = SP[i * 3]!;
        P[i * 3 + 1] = SP[i * 3 + 1]!;
        P[i * 3 + 2] = SP[i * 3 + 2]!;
        mark(i);
      }

      // 6. Write: static + displacement (port rim/skirt: on top of what the port wrote this frame).
      for (const i of touched) {
        const k = i * 3;
        let dx = disp[k]!;
        let dy = disp[k + 1]!;
        let dz = disp[k + 2]!;
        const len = Math.hypot(dx, dy, dz);
        if (len > 0.04) {
          dx *= 0.04 / len;
          dy *= 0.04 / len;
          dz *= 0.04 / len;
          // Consumers follow the displacement actually applied to the body.
          disp[k] = dx;
          disp[k + 1] = dy;
          disp[k + 2] = dz;
        }
        if (portClass[i]) {
          P[k] = P[k]! + dx;
          P[k + 1] = P[k + 1]! + dy;
          P[k + 2] = P[k + 2]! + dz;
        } else {
          P[k] = SP[k]! + dx;
          P[k + 1] = SP[k + 1]! + dy;
          P[k + 2] = SP[k + 2]! + dz;
        }
        mark(i);
      }

      // 7. Normals: touched vertices and their one-ring, seam-consistent through weld ids.
      const ring: number[] = [];
      const addRing = (i: number) => {
        if (ringStamp[i] !== frame && portClass[i] !== 2) {
          ringStamp[i] = frame;
          ring.push(i);
        }
      };
      for (const i of touched) {
        for (let q = triStart[i]!; q < triStart[i + 1]!; q++) {
          const t = triList[q]! * 3;
          addRing(triV[t]!);
          addRing(triV[t + 1]!);
          addRing(triV[t + 2]!);
        }
      }
      // Include the same welds at rest so first contact does not change
      // the weighting rule and UV duplicates never shade independently.
      if (balancedWelds) {
        for (const w of balancedWelds) {
          for (let d = dupStart[w]!; d < dupStart[w + 1]!; d++) addRing(dupList[d]!);
        }
      }
      if (angleWelds) {
        for (const w of angleWelds) {
          for (let d = dupStart[w]!; d < dupStart[w + 1]!; d++) addRing(dupList[d]!);
        }
      }
      for (const i of ringPrev) {
        if (ringStamp[i] === frame) continue;
        // Left the ring: back to the static normal (rim normals are the port's, rewritten every frame).
        if (portClass[i] === 3) continue;
        Nn[i * 3] = SN[i * 3]!;
        Nn[i * 3 + 1] = SN[i * 3 + 1]!;
        Nn[i * 3 + 2] = SN[i * 3 + 2]!;
        mark(i);
      }
      for (const i of ring) {
        let nx = 0;
        let ny = 0;
        let nz = 0;
        const w = weld[i]!;
        const balance = balancedWelds?.has(w);
        const byAngle = angleWelds?.has(w);
        for (let d = dupStart[w]!; d < dupStart[w + 1]!; d++) {
          const v = dupList[d]!;
          for (let q = triStart[v]!; q < triStart[v + 1]!; q++) {
            const t = triList[q]!;
            if (faceStamp[t] !== frame) {
              // Area-weighted face normal, once per triangle per frame.
              faceStamp[t] = frame;
              const a = triV[t * 3]! * 3;
              const b = triV[t * 3 + 1]! * 3;
              const c = triV[t * 3 + 2]! * 3;
              const e1x = P[b]! - P[a]!;
              const e1y = P[b + 1]! - P[a + 1]!;
              const e1z = P[b + 2]! - P[a + 2]!;
              const e2x = P[c]! - P[a]!;
              const e2y = P[c + 1]! - P[a + 1]!;
              const e2z = P[c + 2]! - P[a + 2]!;
              faceN[t * 3] = e1y * e2z - e1z * e2y;
              faceN[t * 3 + 1] = e1z * e2x - e1x * e2z;
              faceN[t * 3 + 2] = e1x * e2y - e1y * e2x;
            }
            const x = faceN[t * 3]!,
              y = faceN[t * 3 + 1]!,
              z = faceN[t * 3 + 2]!;
            let weight = 1;
            if (balance || byAngle) {
              const area = Math.sqrt(x * x + y * y + z * z);
              if (area < 1e-16) continue;
              weight = 1 / area;
              if (byAngle) {
                const j = t * 3;
                const a = v * 3;
                const b = (triV[j] === v ? triV[j + 1]! : triV[j]!) * 3;
                const c = (triV[j + 2] === v ? triV[j + 1]! : triV[j + 2]!) * 3;
                const dot =
                  (P[b]! - P[a]!) * (P[c]! - P[a]!) +
                  (P[b + 1]! - P[a + 1]!) * (P[c + 1]! - P[a + 1]!) +
                  (P[b + 2]! - P[a + 2]!) * (P[c + 2]! - P[a + 2]!);
                weight *= Math.atan2(area, dot);
              }
            }
            nx += x * weight;
            ny += y * weight;
            nz += z * weight;
          }
        }
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (len < 1e-20) continue;
        Nn[i * 3] = nx / len;
        Nn[i * 3 + 1] = ny / len;
        Nn[i * 3 + 2] = nz / len;
        mark(i);
      }

      // 8. Stretch attribute: touched vertices and every port vertex (edge length vs rest, signed), plus intensity.
      const S = stretchAttr?.array as Float32Array | undefined;
      let slo = Infinity;
      let shi = -1;
      if (S) {
        const stretchNow: number[] = [];
        const sStamp = frame;
        const doStretch = (i: number) => {
          let sum = 0;
          let n = 0;
          const px = P[i * 3]!;
          const py = P[i * 3 + 1]!;
          const pz = P[i * 3 + 2]!;
          for (let q = neighbours(i); q < nbrEnd[i]!; q++) {
            const rl = nbrRest[q]!;
            if (rl < 1e-6) continue;
            const j = nbr[q]! * 3;
            const cx = P[j]! - px;
            const cy = P[j + 1]! - py;
            const cz = P[j + 2]! - pz;
            sum += Math.sqrt(cx * cx + cy * cy + cz * cz) / rl - 1;
            n++;
          }
          let s = n ? sum / n : 0;
          // Deadzone for float noise, then gain: 25 % stretch reads as fully taut.
          s = Math.abs(s) < 0.004 ? 0 : clamp(s * 4, -1, 1);
          S[i * 2] = s;
          S[i * 2 + 1] = stamp[i] === sStamp ? inten[i]! : 0;
          sStampArr[i] = sStamp;
          stretchNow.push(i);
          if (i < slo) slo = i;
          if (i > shi) shi = i;
        };
        for (const i of ring) doStretch(i);
        for (const p of ports) {
          const r = p.range;
          if (p.atRest && !tense.has(p.id)) continue;
          for (let i = r.start; i < r.start + r.count && i < count; i++) if (ringStamp[i] !== frame) doStretch(i);
        }
        for (const i of stretchPrev) {
          if (sStampArr[i] === sStamp) continue;
          S[i * 2] = 0;
          S[i * 2 + 1] = 0;
          if (i < slo) slo = i;
          if (i > shi) shi = i;
        }
        stretchPrev = stretchNow;
        if (shi >= slo && stretchAttr) {
          stretchAttr.clearUpdateRanges();
          stretchAttr.addUpdateRange(slo * 2, (shi - slo + 1) * 2);
          stretchAttr.needsUpdate = true;
        }
      }

      if (hi >= lo) {
        const na = normalAttr();
        if (posAttr.updateRanges.length > 64) posAttr.clearUpdateRanges();
        if (na.updateRanges.length > 64) na.clearUpdateRanges();
        posAttr.addUpdateRange(lo * 3, (hi - lo + 1) * 3);
        na.addUpdateRange(lo * 3, (hi - lo + 1) * 3);
        posAttr.needsUpdate = true;
        na.needsUpdate = true;
      }
      touchedPrev = touched;
      ringPrev = ring;
      weldsSynced = touched.length === 0 && tense.size === 0 && allPortsAtRest;
    },
    touchedCount: () => touchedPrev.length,
    addDisplacement(i, out) {
      if (i < 0 || i >= count || stamp[i] !== frame) return false;
      out.x += disp[i * 3]!;
      out.y += disp[i * 3 + 1]!;
      out.z += disp[i * 3 + 2]!;
      return true;
    },
    solids: () => solidsPrev,
    dispose() {
      contacts.clear();
      tension.clear();
      if (geo.getAttribute('skinStretch')) geo.deleteAttribute('skinStretch');
      stretchAttr = null;
    },
  };

  return system;
}
