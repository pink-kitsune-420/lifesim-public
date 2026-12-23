// Body ports (T-2519): an opening cut into a registered surface region plus a canal welded to it, all inside the
// skinned torso_skin mesh. The rim ring is shared by the skin around the opening and by the canal's first ring, so
// the surface runs continuously into the body with no seam and nothing floating. Canal vertices are skinned to the
// hips and blend toward the skin's own weights (thighs, glutes) near the rim; they draw with a second, mucosa
// material. Every frame the contact solver sets a radius per ring and angle, and only the port's own vertex range
// is rewritten and uploaded. Base stays anatomy-neutral: ports are registered by core (the mouth adapter) or by mods.
import * as THREE from 'three';
import { createHipSupport, type HipSupportZone } from './hip-support';
import type { Rig3DPoseSignals } from './surface-regions';
import { repairFoldedFaces } from './fold-repair';
import {
  createPortSolverState,
  portRestRadius,
  refreshPortSections,
  solvePortRings,
  type Rig3DPortContact,
  type Rig3DPortMetrics,
  type Rig3DPortRimSpec,
  type Rig3DPortRingState,
  type Rig3DPortSolverInput,
  type Rig3DPortSolverSpec,
  type Rig3DPortSolverState,
  type Rig3DPortTissue,
} from './contact-solver';
import type { Rig3DOrificeSocket } from './orifice-system';
import {
  surfaceFrame,
  type Rig3DRefineHint,
  type Rig3DTorsoEditRegion,
  type Rig3DTorsoMeshEdit,
  type TorsoSurfaceRegionSystem,
} from './surface-regions';

const MM = 0.001;

export interface PortEndCtx {
  THREE: typeof THREE;
  portId: string;
  /** Canal end in torso bind (model) space: centre, inward axis and the port's up (v) direction. */
  frame: { position: THREE.Vector3; axis: THREE.Vector3; up: THREE.Vector3 };
  /** Rest half-axes of the canal at its end (mm). */
  radiusMm: { a: number; b: number };
  /** Skeleton index of the hips bone the canal is skinned to. */
  hipsBoneIndex: number;
}

export interface PortEndInstance {
  object?: THREE.Object3D;
  /** Called each frame with the solver metrics and the live canal-end centre (model space). */
  update?: (metrics: Rig3DPortMetrics, endCenter: THREE.Vector3) => void;
  /** Called when the enclosing port switches between culled rest and awake interior visibility. */
  setVisible?: (visible: boolean, inspect?: { xray: boolean; cutaway: boolean; interior: boolean }) => void;
  dispose?: () => void;
}

export interface Rig3DPortSpec extends Rig3DPortSolverSpec {
  /** Optional distal connection for an enabled inspection model. */
  digestiveOutlet?: boolean;
  /** 'oral' | add-on ids | custom. */
  id: string;
  label?: string;
  /** Surface region the rim is cut into. */
  regionId: string;
  adultOnly?: boolean;
  /** Optional skeleton joint for the deep wall, closure and inspection frame. Defaults to the hips. */
  interiorBoneIndex?: number;
  /** Shift of the opening from the region centre, in the region's tangent frame (mm). */
  offsetMm?: { u?: number; v?: number };
  /** Minimum radius in mm reserved for the moving skin around a small but extensible opening. */
  skirtRadiusMm?: number;
  /** Optional lateral (tangent-u) radius in mm reserved for the moving skin around wide openings. */
  skirtRadiusUMm?: number;
  /** Optional smaller skin reserve to try once when the preferred cut has no valid closed loop. */
  fallbackSkirtRadiusMm?: number;
  /** Minimum clearance in the tangent plane for a small extensible rim on curved skin. */
  projectedClearanceMm?: number;
  /** Optional model-axis radii of the skin supported by the pelvis as a leg bends inward. */
  hipSupportMm?: HipSupportZone['radiusMm'];
  /** Optional additional footprint for a leg turned strongly inward. Requires hipSupportMm. */
  hipInwardSupportMm?: HipSupportZone['inwardRadiusMm'];
  /** Optional front crease volume and fraction of thigh spring influence to blend with the pelvis. */
  hipFrontSupportMm?: HipSupportZone['frontRadiusMm'];
  hipSpringShare?: number;
  /** Bind-space shaping within the support volume, and retained inward support near neutral rotation. */
  hipSupportBandsMm?: HipSupportZone['bandsMm'];
  hipInwardHold?: number;
  /** Local fraction (0–1) retained longer as a bent thigh rotates outward. */
  hipSpreadHold?: number;
  rim: Rig3DPortRimSpec;
  canal: Rig3DPortSolverSpec['canal'] & {
    /** Centreline at normalised depth s ∈ [0, 1], in mm in the region's tangent frame (x = u, y = v, z = outward). */
    centerline?: (s: number) => THREE.Vector3;
    /** Optional centerline offsets in model bind axes (mm), independent of local surface tilt. */
    modelCenterlineMm?: (s: number) => THREE.Vector3;
    /** Pose-dependent end displacement in tangent millimetres. The rim stays welded. */
    bendMm?: () => { u: number; v: number };
    rugae?: {
      count: number;
      depthMm: number;
      profile?:
        | 'smooth'
        | 'staggered-columns'
        | 'entry-columns'
        | 'ribbed'
        | 'spiral'
        | 'segmented-rings'
        | 'honeycomb'
        | 'chevron'
        | 'fluted'
        | 'nubbed'
        | 'muscular-rings'
        | 'knot-chamber'
        | 'tapered-snug';
      twistTurns?: number;
      customReliefMm?: (s: number, theta: number, stretch01: number) => number;
    };
    /** Close the canal end with a vault. Otherwise the end stays open for an end structure. */
    closedEnd?: boolean;
  };
  tissue: Rig3DPortTissue;
  /** Sample the deformed rim after contact repair, before dependent appendages are evaluated. */
  afterContacts?: () => void;
  /** Optional closed structure at the canal end (e.g. an add-on's internal organ), skinned to the same bones. */
  endStructure?: (ctx: PortEndCtx) => PortEndInstance;
  materials?: {
    rimHex?: string;
    canalHex?: string;
    deepHex?: string;
    wetness?: number;
    preserveRegionTint?: boolean;
    /** Retain authored pigments at the entrance and far end through finish shading. */
    pigment?: readonly [boolean, boolean];
    /** Use the rim color on the lip itself and blend into the wall. */
    tintLip?: boolean;
    /** Pigment of the surrounding surface on the new transition rows. */
    surround?: { colorHex: string; strength: number };
    style?: 'default' | 'metallic' | 'synthetic' | 'luminous' | 'gloss' | 'silicone' | 'elastomer' | 'bio-gel';
    metalness?: number;
    roughness?: number;
    emissiveHex?: string;
    emissiveIntensity?: number;
  };
}

export interface Rig3DPortFrame {
  position: THREE.Vector3;
  /** Outward canal tangent. The viewing direction into the port is -axis. */
  axis: THREE.Vector3;
  up: THREE.Vector3;
  right: THREE.Vector3;
}

/** The contact API every port exposes, including the mouth adapter. */
export interface Rig3DPortBinding {
  readonly id: string;
  readonly adultOnly: boolean;
  readonly status?: Rig3DPortStatus;
  /** Optional auxiliary surface displacement in the moving socket frame, mm. */
  pathOffsetMm?: (s: number) => { u: number; v: number };
  /** Replace the contacts of one channel (default 'default'); the solver sees the union of all channels. */
  setContacts: (contacts: readonly Rig3DPortContact[], channel?: string) => void;
  getContacts: () => Rig3DPortContact[];
  setTone: (tone: Rig3DPortSolverInput) => void;
  /** Advance the solver by dt and write the result. Call once per frame; the rig solves any port nobody solved. */
  solve: (dtSeconds: number) => Rig3DPortMetrics;
  getMetrics: () => Rig3DPortMetrics;
  getRings: () => readonly Rig3DPortRingState[];
  /** Call after changing the rest or maximum cross-sections, with length and topology unchanged. */
  refreshSections?: () => void;
  /** Opening frame: position, outward axis and up. In model space, or a bone's local space when given its inverse bind. */
  socketLocal: (boneInverse?: THREE.Matrix4) => Rig3DOrificeSocket;
  /** Canal centerline point at normalised depth s (0..1), in bone-local or model space. */
  centerAtLocal?: (s: number, boneInverse?: THREE.Matrix4, out?: THREE.Vector3) => THREE.Vector3;
  /** Current solved canal length (mm). */
  canalLengthMm?: () => number;
}

export type Rig3DPortStatus = 'pending' | 'ready' | 'missing-region' | 'cut-failed' | 'disposed';

export interface Rig3DPortHandle extends Rig3DPortBinding {
  readonly spec: Rig3DPortSpec;
  readonly status: Rig3DPortStatus;
  /** torso_skin vertices owned by the port: the rim ring, then canal rings (`radial` each), the end apex if closed, then `skirt` rings of skin between the rim and the cut (`radial` each). */
  vertexRange: () => { start: number; count: number; rings: number; radial: number; skirt: number };
  /** Live centre of the canal at normalised depth s (model space, metres). */
  centerAt: (s: number, out?: THREE.Vector3) => THREE.Vector3;
  /** Live centre and rest cross-section frame at normalised depth (model space). */
  frameAt: (s: number) => Rig3DPortFrame;
  /** Live centre and rest cross-section frame transformed into bone-local space when given boneInverse. */
  frameAtLocal: (s: number, boneInverse?: THREE.Matrix4) => Rig3DPortFrame;
  /** Flush outer-skin surface frame at the live rim centroid (axis = outer skin normal, up = +v, right = +u). */
  surfaceFrameAtLocal: (boneInverse?: THREE.Matrix4) => Rig3DPortFrame;
  dispose: () => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const TAU = Math.PI * 2;
const EDGE_K = 2 ** 22;

/** Contacts a character may receive: adult-only contacts and objects are dropped when adult content isn't allowed. */
export function filterPortContacts(contacts: readonly Rig3DPortContact[] | undefined, allowAdult: boolean): Rig3DPortContact[] {
  if (!contacts) return [];
  return contacts.filter(
    (c) => c && typeof c.id === 'string' && Number.isFinite(c.depthMm) && (allowAdult || !(c.adultOnly || c.profile?.adultOnly)),
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Building: cut the rim into the region and weld the canal.

interface PortBuild {
  start: number;
  count: number;
  rings: number;
  radial: number;
  origin: THREE.Vector3;
  U: THREE.Vector3;
  V: THREE.Vector3;
  N: THREE.Vector3;
  bendU?: number;
  bendV?: number;
  /** Rest centreline offsets from the origin (m), 3 per ring. */
  center: Float32Array;
  /** Ring frames: inward tangent, e1, e2 (3 each per ring). */
  tan: Float32Array;
  e1: Float32Array;
  e2: Float32Array;
  /** Height of the rim above the tangent plane, per angle sample (m). */
  rimW: Float32Array;
  apex: number;
  /** Triangles whose normals the rim needs (the skin annulus), as index triples. */
  rimTris: Uint32Array;
  /** Later cuts sharing skin with this wall and requesting clearance. */
  neighbors?: PortEntry[];
  /** Rest rim positions (m), 3 per sample. */
  rimRest: Float32Array;
  lastRim?: Float32Array;
  axialSamples?: Float32Array;
  repairSeam?: () => void;
  guardSkirt?: () => void;
  seam?: { rim: Float32Array; rimNormals: Float32Array; skirt: Float32Array; skirtNormals: Float32Array };
  /** Skirt rings between the rim and the cut loop: first vertex, ring count, blend per ring, rest positions. */
  skirtStart: number;
  skirtRings: number;
  skirtRadiusMm: number;
  skirtT: Float32Array;
  skirtRest: Float32Array;
  /** Fixed outer cut-loop positions (m), 3 per sample. */
  loopRest: Float32Array;
  /** Canal index counts for O(1) draw-group culling: shallow folds (rings 0..3) vs full canal + cap. */
  shallowTriIndexCount: number;
  fullTriIndexCount: number;
  /** True once resting closed vertices & normals have been synced and require no rewrite until wake/contact. */
  restSynced?: boolean;
}

function ringFrames(spec: Rig3DPortSpec, R: number, U: THREE.Vector3, V: THREE.Vector3, N: THREE.Vector3, live?: PortBuild) {
  const L = Math.max(1, spec.canal.lengthMm);
  const cl = (s: number, out: THREE.Vector3) => {
    let p: THREE.Vector3 | undefined;
    try {
      p = spec.canal.modelCenterlineMm?.(s);
      if (p && Number.isFinite(p.x + p.y + p.z)) {
        return out
          .copy(p)
          .multiplyScalar(MM)
          .addScaledVector(U, (live?.bendU ?? 0) * s * s * MM)
          .addScaledVector(V, (live?.bendV ?? 0) * s * s * MM);
      }
      p = spec.canal.centerline?.(s);
    } catch {
      p = undefined;
    }
    if (!p || !Number.isFinite(p.x + p.y + p.z)) out.set(0, 0, -s * L);
    else out.copy(p);
    // Tangent coordinates (mm) → model-space offset (m).
    const x = out.x + (live?.bendU ?? 0) * s * s;
    const y = out.y + (live?.bendV ?? 0) * s * s;
    const z = out.z;
    return out
      .set(0, 0, 0)
      .addScaledVector(U, x * MM)
      .addScaledVector(V, y * MM)
      .addScaledVector(N, z * MM);
  };
  const c0 = cl(0, new THREE.Vector3());
  const center = live?.center ?? new Float32Array(R * 3);
  const tan = live?.tan ?? new Float32Array(R * 3);
  const e1 = live?.e1 ?? new Float32Array(R * 3);
  const e2 = live?.e2 ?? new Float32Array(R * 3);
  const p = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const t = new THREE.Vector3();
  const x = new THREE.Vector3();
  const y = new THREE.Vector3();
  for (let k = 0; k < R; k++) {
    const s = k / (R - 1);
    cl(s, p).sub(c0);
    center[k * 3] = p.x;
    center[k * 3 + 1] = p.y;
    center[k * 3 + 2] = p.z;
    const h = 0.5 / (R - 1);
    cl(Math.min(1, s + h), a);
    cl(Math.max(0, s - h), b);
    t.subVectors(a, b);
    if (t.lengthSq() < 1e-14) t.copy(N).negate();
    t.normalize();
    // Gram-Schmidt of the region's own u and v keeps the rim's angle convention (0 = +u, π/2 = +v).
    x.copy(U).addScaledVector(t, -t.dot(U));
    if (x.lengthSq() < 1e-8) x.copy(N).addScaledVector(t, -t.dot(N));
    x.normalize();
    y.copy(V).addScaledVector(t, -t.dot(V)).addScaledVector(x, -x.dot(V));
    if (y.lengthSq() < 1e-8) y.crossVectors(x, t);
    y.normalize();
    t.toArray(tan, k * 3);
    // Keep the first ring welded to the skin even for a slanted path.
    // The path tangent still drives inspection and contact orientation.
    const atSkin = k === 0 && spec.canal.modelCenterlineMm;
    (atSkin ? U : x).toArray(e1, k * 3);
    (atSkin ? V : y).toArray(e2, k * 3);
  }
  return { center, tan, e1, e2 };
}

interface CutResult {
  /** Loop of welded vertex ids in increasing angle. */
  loop: number[];
  /** Polar angle per loop vertex, unwrapped and increasing from loop[0]. */
  angle: number[];
  /** Height (mm, along N) per loop vertex. */
  w: number[];
  /** Real vertex indices of the kept triangle along each loop edge i → i+1. */
  edgeA: number[];
  edgeB: number[];
  /** The removed skin triangles (vertex index triples), for resampling the original surface. */
  removed: number[];
}

/**
 * Remove skin triangles around the opening so that one simple loop of vertices remains, clear of the rim and
 * monotonic in angle (so the annulus can be zipped without folds). Works on welded ids, so UV seams don't matter.
 */
function cutOpening(
  edit: Rig3DTorsoMeshEdit,
  region: Rig3DTorsoEditRegion,
  origin: THREE.Vector3,
  U: THREE.Vector3,
  V: THREE.Vector3,
  N: THREE.Vector3,
  ra: number,
  rb: number,
  projectedClearance = 0,
  compactSeed = false,
  denseNeighbor = false,
): CutResult | null {
  const tris = edit.triangles;
  const nt = tris.length / 3;
  const vc = edit.vertexCount;
  const depth = region.footprint.radiusMm.depth;
  const inRegion = new Uint8Array(vc);
  for (const v of region.verts) inRegion[v] = 1;
  // Local coordinates (mm) per vertex, computed lazily.
  const lu = new Float32Array(vc).fill(NaN);
  const lv = new Float32Array(vc);
  const lw = new Float32Array(vc);
  const p = new THREE.Vector3();
  const loc = (i: number) => {
    if (Number.isNaN(lu[i]!)) {
      edit.position(i, p).sub(origin);
      lu[i] = p.dot(U) / MM;
      lv[i] = p.dot(V) / MM;
      lw[i] = p.dot(N) / MM;
    }
  };
  const cand = new Uint8Array(nt);
  const cu = new Float32Array(nt);
  const cv = new Float32Array(nt);
  const facing = new Float32Array(nt);
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const pc = new THREE.Vector3();
  let edgeSum = 0;
  let edgeN = 0;
  const near = 2 * Math.max(ra, rb) + 15;
  // Include the two neighboring skin rows needed to repair the boundary.
  // A projected cut can also cross a previously generated skirt with up to nine rows
  // and its transition. Keep all normal edge and ownership checks below.
  {
    const wantW = new Uint8Array(vc);
    for (let ring = 0; ring <= (denseNeighbor ? 12 : projectedClearance ? 7 : 2); ring++) {
      for (let t = 0; t < nt; t++) {
        const a = tris[t * 3]!;
        const b = tris[t * 3 + 1]!;
        const c = tris[t * 3 + 2]!;
        if (ring === 0 ? inRegion[a] || inRegion[b] || inRegion[c] : wantW[edit.weldId(a)] || wantW[edit.weldId(b)] || wantW[edit.weldId(c)])
          cand[t] = 1;
      }
      for (let t = 0; t < nt; t++) if (cand[t]) for (let e = 0; e < 3; e++) wantW[edit.weldId(tris[t * 3 + e]!)] = 1;
    }
  }
  for (let t = 0; t < nt; t++) {
    const a = tris[t * 3]!;
    const b = tris[t * 3 + 1]!;
    const c = tris[t * 3 + 2]!;
    if (!cand[t]) continue;
    loc(a);
    loc(b);
    loc(c);
    cu[t] = (lu[a]! + lu[b]! + lu[c]!) / 3;
    cv[t] = (lv[a]! + lv[b]! + lv[c]!) / 3;
    const cw = (lw[a]! + lw[b]! + lw[c]!) / 3;
    edit.position(a, pa);
    edit.position(b, pb);
    edit.position(c, pc);
    pb.sub(pa);
    pc.sub(pa);
    const n = pa.crossVectors(pb, pc);
    const len = n.length();
    facing[t] = Math.abs(cw) <= depth && len > 0 ? n.dot(N) / len : -1;
    if (Math.hypot(cu[t]!, cv[t]!) < near) {
      edgeSum += Math.hypot(lu[a]! - lu[b]!, lv[a]! - lv[b]!) + Math.hypot(lu[b]! - lu[c]!, lv[b]! - lv[c]!);
      edgeN += 2;
    }
  }
  const edgeMm = edgeN ? edgeSum / edgeN : 10;
  const margin = compactSeed ? 0 : Math.max(3, edgeMm);
  const ca = ra + margin;
  const cb = rb + margin;

  // Seed: the facing triangle nearest the (snapped) origin in 3D.
  let seed = -1;
  let seedD = Infinity;
  for (let t = 0; t < nt; t++) {
    if (!cand[t] || facing[t]! < 0) continue;
    const d = cu[t]! ** 2 + cv[t]! ** 2 + ((lw[tris[t * 3]!]! + lw[tris[t * 3 + 1]!]! + lw[tris[t * 3 + 2]!]!) / 3) ** 2;
    if (d < seedD) {
      seedD = d;
      seed = t;
    }
  }
  if (seed < 0) return null;

  // Discrete exponential map: 2D coordinates measured along the skin from the origin. A tangent frame is carried
  // along the shortest-path tree (Dijkstra over welded vertices) and each step adds the edge expressed in the
  // parent's frame. Creases and folds (thighs together, a cleft) unfold instead of overlapping, and skin on the far
  // side of a thin part is far away even when it projects close.
  const fu = new Float32Array(vc).fill(1e6);
  const fv = new Float32Array(vc);
  {
    const adj = new Map<number, Set<number>>();
    for (let t = 0; t < nt; t++) {
      if (!cand[t]) continue;
      for (let e = 0; e < 3; e++) {
        const x = edit.weldId(tris[t * 3 + e]!);
        const y = edit.weldId(tris[t * 3 + ((e + 1) % 3)]!);
        if (!adj.has(x)) adj.set(x, new Set());
        if (!adj.has(y)) adj.set(y, new Set());
        adj.get(x)!.add(y);
        adj.get(y)!.add(x);
      }
    }
    const dist = new Map<number, number>();
    const frameU = new Map<number, THREE.Vector3>();
    const frameV = new Map<number, THREE.Vector3>();
    const nrmOf = (w: number) => {
      const n = edit.normal(w, new THREE.Vector3());
      return n.lengthSq() > 1e-12 ? n.normalize() : N.clone();
    };
    // Rotate a frame from one tangent plane onto another (minimal rotation between the normals).
    const q = new THREE.Quaternion();
    const transport = (w: number, fromN: THREE.Vector3, uIn: THREE.Vector3, vIn: THREE.Vector3) => {
      const toN = nrmOf(w);
      q.setFromUnitVectors(fromN, toN);
      frameU.set(w, uIn.clone().applyQuaternion(q));
      frameV.set(w, vIn.clone().applyQuaternion(q));
    };
    const open = new Set<number>();
    const pw = new THREE.Vector3();
    const qw = new THREE.Vector3();
    const d3 = new THREE.Vector3();
    for (let e = 0; e < 3; e++) {
      const w = edit.weldId(tris[seed * 3 + e]!);
      loc(w);
      fu[w] = lu[w]!;
      fv[w] = lv[w]!;
      dist.set(w, Math.hypot(lu[w]!, lv[w]!, lw[w]!));
      transport(w, N, U, V);
      open.add(w);
    }
    while (open.size) {
      let cur = -1;
      let best = Infinity;
      for (const w of open) {
        const d = dist.get(w)!;
        if (d < best) {
          best = d;
          cur = w;
        }
      }
      open.delete(cur);
      edit.position(cur, pw);
      const cu0 = frameU.get(cur)!;
      const cv0 = frameV.get(cur)!;
      const cn = nrmOf(cur);
      for (const nbw of adj.get(cur) ?? []) {
        edit.position(nbw, qw);
        d3.subVectors(qw, pw);
        const len = d3.length() / MM;
        const d = best + len;
        if (d >= (dist.get(nbw) ?? Infinity)) continue;
        dist.set(nbw, d);
        // The edge in the parent's tangent frame, rescaled to its true length.
        let x = d3.dot(cu0);
        let y = d3.dot(cv0);
        const pl = Math.hypot(x, y);
        if (pl > 1e-12) {
          x = (x / pl) * len;
          y = (y / pl) * len;
        }
        fu[nbw] = fu[cur]! + x;
        fv[nbw] = fv[cur]! + y;
        transport(nbw, cn, cu0, cv0);
        open.add(nbw);
      }
    }
  }
  const flat = (i: number) => {
    const w = edit.weldId(i);
    loc(w);
    return w;
  };
  const removed = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    if (!cand[t]) continue;
    const a = flat(tris[t * 3]!);
    const b = flat(tris[t * 3 + 1]!);
    const c = flat(tris[t * 3 + 2]!);
    cu[t] = (fu[a]! + fu[b]! + fu[c]!) / 3;
    cv[t] = (fv[a]! + fv[b]! + fv[c]!) / 3;
    if ((cu[t]! / ca) ** 2 + (cv[t]! / cb) ** 2 <= 1) removed[t] = 1;
  }
  removed[seed] = 1;

  // Welded edge → triangles, and welded vertex → candidate triangles.
  const edgeTris = new Map<number, number[]>();
  const vertTris = new Map<number, number[]>();
  const ek = (a: number, b: number) => {
    const x = edit.weldId(a);
    const y = edit.weldId(b);
    return x < y ? x * EDGE_K + y : y * EDGE_K + x;
  };
  for (let t = 0; t < nt; t++) {
    for (let e = 0; e < 3; e++) {
      const a = tris[t * 3 + e]!;
      const b = tris[t * 3 + ((e + 1) % 3)]!;
      const k = ek(a, b);
      let l = edgeTris.get(k);
      if (!l) edgeTris.set(k, (l = []));
      l.push(t);
      if (!cand[t]) continue;
      const w = edit.weldId(a);
      let vl = vertTris.get(w);
      if (!vl) vertTris.set(w, (vl = []));
      vl.push(t);
    }
  }
  const other = (t: number, a: number, b: number) => {
    const l = edgeTris.get(ek(a, b));
    if (!l) return -1;
    for (const x of l) if (x !== t) return x;
    return -1;
  };
  const neighbours = (t: number, out: number[]) => {
    out.length = 0;
    for (let e = 0; e < 3; e++) {
      const o = other(t, tris[t * 3 + e]!, tris[t * 3 + ((e + 1) % 3)]!);
      if (o >= 0) out.push(o);
    }
    return out;
  };
  const nb: number[] = [];

  for (let iter = 0; iter < 32; iter++) {
    // 1. Keep only the removed component around the seed.
    const reach = new Uint8Array(nt);
    const stack = [seed];
    reach[seed] = 1;
    while (stack.length) {
      const t = stack.pop()!;
      for (const o of neighbours(t, nb))
        if (removed[o] && !reach[o]) {
          reach[o] = 1;
          stack.push(o);
        }
    }
    for (let t = 0; t < nt; t++) if (removed[t] && !reach[t]) removed[t] = 0;
    // 2. Remove kept islands enclosed by the opening: flood the kept candidates from those touching skin outside
    // the candidate set (definitely outside the opening); whatever stays unreached is enclosed.
    const out = new Uint8Array(nt);
    const st2: number[] = [];
    for (let t = 0; t < nt; t++) {
      if (!cand[t] || removed[t]) continue;
      for (const o of neighbours(t, nb)) {
        if (!cand[o]) {
          out[t] = 1;
          st2.push(t);
          break;
        }
      }
    }
    while (st2.length) {
      const t = st2.pop()!;
      for (const o of neighbours(t, nb))
        if (cand[o] && !removed[o] && !out[o]) {
          out[o] = 1;
          st2.push(o);
        }
    }
    for (let t = 0; t < nt; t++) if (cand[t] && !removed[t] && !out[t]) removed[t] = 1;

    // 3. Boundary edges (removed on one side, kept on the other) and their kept-side real indices.
    const bnd = new Map<number, Array<{ from: number; to: number; a: number; b: number }>>();
    const degree = new Map<number, number>();
    let meshEdge = false;
    for (let t = 0; t < nt; t++) {
      if (!removed[t]) continue;
      for (let e = 0; e < 3; e++) {
        const a = tris[t * 3 + e]!;
        const b = tris[t * 3 + ((e + 1) % 3)]!;
        const o = other(t, a, b);
        if (o < 0) {
          meshEdge = true;
          continue;
        }
        if (removed[o]) continue;
        // Kept triangle's real indices for this edge, in its winding order.
        let ka = -1;
        let kb = -1;
        for (let f = 0; f < 3; f++) {
          const x = tris[o * 3 + f]!;
          const y = tris[o * 3 + ((f + 1) % 3)]!;
          if (ek(x, y) === ek(a, b)) {
            ka = x;
            kb = y;
          }
        }
        const wa = edit.weldId(ka);
        const wb = edit.weldId(kb);
        let l = bnd.get(wa);
        if (!l) bnd.set(wa, (l = []));
        l.push({ from: wa, to: wb, a: ka, b: kb });
        degree.set(wa, (degree.get(wa) ?? 0) + 1);
        degree.set(wb, (degree.get(wb) ?? 0) + 1);
      }
    }
    if (meshEdge) return null;
    // The opening grew to the edge of the region: give up rather than eat skin the region doesn't own.
    for (let t = 0; t < nt; t++) if (removed[t]) for (const o of neighbours(t, nb)) if (!cand[o]) return null;
    const bad = new Set<number>();
    for (const [w, d] of degree) if (d !== 2) bad.add(w);
    // Rim clearance: every loop vertex well outside the rest rim.
    for (const w of degree.keys()) {
      if ((fu[w]! / ra) ** 2 + (fv[w]! / rb) ** 2 < 1.6) bad.add(w);
    }
    // Geodesic distance can substantially overestimate the available room on a
    // crease. Check the closest point on each boundary edge in the plane where
    // the rim actually moves. Keep growth local to the connected cut.
    if (projectedClearance > 0) {
      for (const [a, edges] of bnd) {
        for (const { to: b } of edges) {
          const x = lu[a]!,
            y = lv[a]!;
          const dx = lu[b]! - x,
            dy = lv[b]! - y;
          const t = clamp(-(x * dx + y * dy) / Math.max(1e-12, dx * dx + dy * dy), 0, 1);
          if (Math.hypot(x + t * dx, y + t * dy) < projectedClearance) bad.add(t < 0.5 ? a : b);
        }
      }
    }
    if (!bad.size) {
      // 4. Chain into one loop following the kept triangles' winding.
      const loop: number[] = [];
      const ea: number[] = [];
      const eb: number[] = [];
      const start = degree.keys().next().value as number;
      let cur = start;
      let ok = true;
      for (let guard = 0; guard <= degree.size; guard++) {
        const edges = bnd.get(cur);
        if (!edges || edges.length !== 1) {
          ok = false;
          break;
        }
        const e = edges[0]!;
        loop.push(cur);
        ea.push(e.a);
        eb.push(e.b);
        cur = e.to;
        if (cur === start) break;
      }
      if (ok && cur === start && loop.length === degree.size) {
        // 5. Angles must advance monotonically around the opening.
        const ang = loop.map((w) => Math.atan2(fv[w]!, fu[w]!));
        let total = 0;
        const deltas: number[] = [];
        for (let i = 0; i < loop.length; i++) {
          let d = ang[(i + 1) % loop.length]! - ang[i]!;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          deltas.push(d);
          total += d;
        }
        const dir = Math.sign(total);
        // One full turn around the opening. Small local reversals (creased skin) are fine: the zip below uses a
        // monotonised angle, so the annulus stays a valid, watertight strip.
        if (Math.abs(Math.abs(total) - TAU) < 0.1) {
          {
            // Orient counter-clockwise (increasing angle); edge indices follow the vertex order.
            let L = loop;
            let A = ea;
            let B = eb;
            if (dir < 0) {
              L = [loop[0]!, ...loop.slice(1).reverse()];
              const n = loop.length;
              A = [];
              B = [];
              for (let i = 0; i < n; i++) {
                // Reversed edge i: L[i] → L[i+1] corresponds to original edge (n - i - 1) taken backwards.
                const j = (n - i - 1 + n) % n;
                A.push(eb[j]!);
                B.push(ea[j]!);
              }
            }
            // On curved skin, consecutive rows can form a
            // narrow finger pointing back across this opening. Absorb the
            // tip only when its full neighborhood is interior skin.
            if (projectedClearance && iter < 16) {
              for (let k = 0; k < L.length; k++) {
                const a = L[k]!,
                  b = L[(k + 1) % L.length]!;
                if (lu[a]! * lv[b]! >= lv[a]! * lu[b]!) continue;
                const tip = Math.hypot(lu[a]!, lv[a]!) < Math.hypot(lu[b]!, lv[b]!) ? a : b;
                const star = vertTris.get(tip);
                if (star?.every((t) => neighbours(t, nb).length === 3 && nb.every((n) => cand[n]))) bad.add(tip);
              }
              if (bad.size) {
                for (const w of bad) for (const t of vertTris.get(w) ?? []) removed[t] = 1;
                continue;
              }
            }
            // Monotonised cumulative angle, rescaled to exactly one turn.
            const theta = (w: number) => (projectedClearance ? Math.atan2(lv[w]!, lu[w]!) : Math.atan2(fv[w]!, fu[w]!));
            const a0 = theta(L[0]!);
            const steps: number[] = [0];
            let cum = 0;
            for (let i = 1; i <= L.length; i++) {
              let d = theta(L[i % L.length]!) - theta(L[i - 1]!);
              d = Math.atan2(Math.sin(d), Math.cos(d));
              cum += Math.max(d, 2e-3);
              steps.push(cum);
            }
            const angle = steps.slice(0, L.length).map((c) => a0 + (c / cum) * TAU);
            const keep: number[] = [];
            const gone: number[] = [];
            for (let t = 0; t < nt; t++) (removed[t] ? gone : keep).push(tris[t * 3]!, tris[t * 3 + 1]!, tris[t * 3 + 2]!);
            // Non-candidate triangles were never removed, so `keep` is the full surviving skin.
            edit.triangles = keep;
            return { loop: L, angle, w: L.map((w) => lw[w]!), edgeA: A, edgeB: B, removed: gone };
          }
        } else {
          for (const w of loop) bad.add(w);
        }
      }
      if (!bad.size) for (const w of degree.keys()) bad.add(w);
    }
    // Grow the opening around every problem vertex and try again.
    for (const w of bad) for (const t of vertTris.get(w) ?? []) if (cand[t]) removed[t] = 1;
  }
  return null;
}

/**
 * Anchors are sampled on the rest body and may sit a little off the skin (e.g. in the gap between the thighs below
 * the perineum). Snap the opening onto the skin along the region normal, then take the skin's own averaged normal
 * there, so the rim is cut into a surface it actually faces.
 */
function snapToSkin(
  edit: Rig3DTorsoMeshEdit,
  region: Rig3DTorsoEditRegion,
  origin: THREE.Vector3,
  N: THREE.Vector3,
  radiusMm: number,
): { origin: THREE.Vector3; normal: THREE.Vector3 } {
  const tris = edit.triangles;
  const inRegion = new Set<number>(region.verts);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const pv = new THREE.Vector3();
  const tv = new THREE.Vector3();
  const qv = new THREE.Vector3();
  const reach = Math.max(40, region.footprint.radiusMm.depth * 2) * MM;
  let bestT = Infinity;
  for (let t = 0; t < tris.length; t += 3) {
    const ia = tris[t]!;
    const ib = tris[t + 1]!;
    const ic = tris[t + 2]!;
    if (!inRegion.has(ia) && !inRegion.has(ib) && !inRegion.has(ic)) continue;
    edit.position(ia, a);
    edit.position(ib, b);
    edit.position(ic, c);
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    // Only skin facing along the normal (the side the opening is cut from).
    if (tv.crossVectors(e1, e2).dot(N) <= 0) continue;
    // Möller–Trumbore along the line origin + t·N.
    pv.crossVectors(N, e2);
    const det = e1.dot(pv);
    if (Math.abs(det) < 1e-14) continue;
    const inv = 1 / det;
    tv.subVectors(origin, a);
    const u = tv.dot(pv) * inv;
    if (u < 0 || u > 1) continue;
    qv.crossVectors(tv, e1);
    const v = N.dot(qv) * inv;
    if (v < 0 || u + v > 1) continue;
    const hit = e2.dot(qv) * inv;
    if (Math.abs(hit) <= reach && Math.abs(hit) < Math.abs(bestT)) bestT = hit;
  }
  const o = Number.isFinite(bestT) ? origin.clone().addScaledVector(N, bestT) : origin.clone();
  // Area-weighted normal of the skin around the snapped point.
  const acc = new THREE.Vector3();
  const lim = radiusMm * MM;
  for (let t = 0; t < tris.length; t += 3) {
    const ia = tris[t]!;
    const ib = tris[t + 1]!;
    const ic = tris[t + 2]!;
    if (!inRegion.has(ia) && !inRegion.has(ib) && !inRegion.has(ic)) continue;
    edit.position(ia, a);
    edit.position(ib, b);
    edit.position(ic, c);
    pv.copy(a)
      .add(b)
      .add(c)
      .multiplyScalar(1 / 3);
    if (pv.distanceTo(o) > lim) continue;
    tv.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
    if (tv.dot(N) > 0) acc.add(tv);
  }
  const normal = acc.lengthSq() > 0 && acc.clone().normalize().dot(N) > 0.3 ? acc.normalize() : N.clone();
  return { origin: o, normal };
}

function blendSkin(
  a: { indices: number[]; weights: number[] },
  b: { indices: number[]; weights: number[] },
  t: number,
): { indices: number[]; weights: number[] } {
  return {
    indices: [...a.indices, ...b.indices],
    weights: [...a.weights.map((w) => w * (1 - t)), ...b.weights.map((w) => w * t)],
  };
}

function buildPort(
  edit: Rig3DTorsoMeshEdit,
  spec: Rig3DPortSpec,
  rings: number,
  radial: number,
  interiorBone: number,
  adjacentCut = false,
  guideContour = false,
): { build: PortBuild | null; status: Rig3DPortStatus } {
  const region = edit.region(spec.regionId);
  if (!region) return { build: null, status: 'missing-region' };
  const f = region.footprint.frame;
  const R = Math.max(3, Math.floor(rings));
  const Nr = Math.max(8, Math.floor(radial));
  const ra = Math.max(1, spec.rim.restWidthMm / 2);
  const rb = Math.max(1, spec.rim.restHeightMm / 2);
  const wanted = f.origin
    .clone()
    .addScaledVector(f.u, (spec.offsetMm?.u ?? 0) * MM)
    .addScaledVector(f.v, (spec.offsetMm?.v ?? 0) * MM);
  const snapped = snapToSkin(edit, region, wanted, f.normal, Math.max(ra, rb) * 2 + 8);
  // On a folded surface a nearby wall can dominate the sampled normal.
  // A model-space path retains the authored orientation of its footprint.
  const frame = surfaceFrame(snapped.origin, spec.canal.modelCenterlineMm ? f.normal : snapped.normal);
  // Keep the port's tangent orientation aligned with its parent surface region so small normal tilts
  // across horizontal skin never trip surfaceFrame's v.y sign flip and rotate the port 180°.
  if (frame.v.dot(f.v) < 0) frame.v.negate();
  const U = frame.u;
  const V = frame.v;
  const N = frame.normal;
  const origin = frame.origin;
  const original = edit.triangles.slice();
  // cutOpening only replaces triangles after all boundary checks pass.
  // A coarse replan may reach a neighbouring opening. Allow one opt-in
  // retry on the unchanged mesh, preserving the actual rim dimensions.
  const attempt = (radius: number, uRadius = spec.skirtRadiusUMm ?? radius, clearance = 0, compactSeed = false) =>
    cutOpening(edit, region, origin, U, V, N, Math.max(ra, uRadius), Math.max(rb, radius), clearance, compactSeed);
  let reserve = clamp(spec.skirtRadiusMm ?? 3, 1.8, 25);
  // Grow from the original seed to avoid cutting through a nearby boundary
  // on coarse meshes. Keep the original unmodified cut as a last resort.
  let clearance = spec.projectedClearanceMm ?? 0;
  let cut = attempt(reserve, spec.skirtRadiusUMm, clearance);
  if (!cut && clearance) {
    clearance = 0;
    cut = attempt(reserve);
  }
  const fallback = spec.fallbackSkirtRadiusMm;
  if (!cut && fallback !== undefined && fallback >= 1.8 && fallback <= reserve) {
    reserve = fallback;
    const fallbackU = spec.skirtRadiusUMm !== undefined ? Math.min(spec.skirtRadiusUMm, fallback * 1.25) : fallback;
    cut = attempt(reserve, fallbackU);
    // Dense rows on a neighboring skirt (or coarse low-detail meshes adjacent to a primary opening)
    // can reach the expanded seed. Retry from the requested footprint, retaining all loop checks.
    if (!cut && Nr >= 32) cut = attempt(reserve, fallbackU, 0, true);
    // Only widen the candidate search after both local seeds fail.
    // The extra rows let a dense neighboring join supply a closed boundary.
    if (!cut && Nr >= 32 && !spec.projectedClearanceMm) {
      cut = cutOpening(edit, region, origin, U, V, N, Math.max(ra, fallbackU), Math.max(rb, reserve), 0, true, true);
    }
  }
  if (!cut && spec.projectedClearanceMm) {
    // On coarse skin, adding an average edge length to the initial seed
    // can reach the open boundary of a neighboring wall. Grow from the
    // required footprint instead, keeping all loop and ownership checks.
    clearance = spec.projectedClearanceMm;
    cut = attempt(reserve, spec.skirtRadiusUMm, clearance, true);
    if (!cut) {
      clearance = 0;
      cut = attempt(reserve, spec.skirtRadiusUMm, 0, true);
    }
    if (!cut) {
      cut = cutOpening(edit, region, origin, U, V, N, Math.max(ra, spec.skirtRadiusUMm ?? reserve), Math.max(rb, reserve), 0, true, true);
    }
  }
  if (!cut) return { build: null, status: 'cut-failed' };
  // A dense fallback footprint needs the same neighboring skin repair
  // even when the port does not request projected clearance.
  if ((clearance || (guideContour && Nr >= 32 && fallback !== undefined && !spec.projectedClearanceMm)) && edit.preserveClearance) {
    // The global body repair runs after cutting. Its neighboring faces may
    // otherwise drag a shared vertex back inside the projected opening.
    const outward = new THREE.Vector3();
    for (const i of cut.loop) {
      edit.position(i, outward).sub(origin);
      outward.addScaledVector(N, -outward.dot(N));
      edit.preserveClearance(i, outward, (clearance || Math.max(ra, rb)) * MM, Nr, !clearance);
    }
  }
  // UV of a point near a skin vertex, extrapolated with the texture's local gradient: an original triangle that
  // uses this exact vertex (so the same side of any UV seam) gives uv as an affine function of (u, v) in the
  // opening's tangent plane. Keeps the skin texture continuous across the annulus instead of smearing it.
  const trisOf = new Map<number, number[]>();
  for (let t = 0; t < original.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const v = original[t + e]!;
      let l = trisOf.get(v);
      if (!l) trisOf.set(v, (l = []));
      l.push(t);
    }
  const gp = new THREE.Vector3();
  const planar = (v: number) => {
    edit.position(v, gp).sub(origin);
    return [gp.dot(U), gp.dot(V)] as const;
  };
  const uvJacobian = new Map<number, [number, number, number, number] | null>();
  const jacobianAt = (v: number) => {
    if (uvJacobian.has(v)) return uvJacobian.get(v)!;
    let best: [number, number, number, number] | null = null;
    let bestDet = 0;
    for (const t of trisOf.get(v) ?? []) {
      const [a, b, c] = [original[t]!, original[t + 1]!, original[t + 2]!];
      const [ax, ay] = planar(a);
      const [bx, by] = planar(b);
      const [cx, cy] = planar(c);
      const x1 = bx - ax;
      const y1 = by - ay;
      const x2 = cx - ax;
      const y2 = cy - ay;
      const det = x1 * y2 - x2 * y1;
      if (Math.abs(det) <= bestDet) continue;
      const ua = edit.uv(a);
      const ub = edit.uv(b);
      const uc = edit.uv(c);
      const du1 = ub[0] - ua[0];
      const dv1 = ub[1] - ua[1];
      const du2 = uc[0] - ua[0];
      const dv2 = uc[1] - ua[1];
      // [du/dx du/dy dv/dx dv/dy]
      best = [(du1 * y2 - du2 * y1) / det, (du2 * x1 - du1 * x2) / det, (dv1 * y2 - dv2 * y1) / det, (dv2 * x1 - dv1 * x2) / det];
      bestDet = Math.abs(det);
    }
    uvJacobian.set(v, best);
    return best;
  };
  // Sample the skin the cut removed, so the rim and the skirt rings keep the original surface (its curvature,
  // texture and weights) instead of a flat cone from the rim out to the loop.
  const rem = cut.removed;
  const remN = rem.length / 3;
  const rpx = new Float64Array(rem.length);
  const rpy = new Float64Array(rem.length);
  const rph = new Float64Array(rem.length);
  const remFacing = new Uint8Array(remN);
  {
    const q0 = new THREE.Vector3();
    const q1 = new THREE.Vector3();
    const q2 = new THREE.Vector3();
    for (let t = 0; t < remN; t++) {
      for (let e = 0; e < 3; e++) {
        edit.position(rem[t * 3 + e]!, gp).sub(origin);
        rpx[t * 3 + e] = gp.dot(U);
        rpy[t * 3 + e] = gp.dot(V);
        rph[t * 3 + e] = gp.dot(N);
      }
      edit.position(rem[t * 3]!, q0);
      edit.position(rem[t * 3 + 1]!, q1).sub(q0);
      edit.position(rem[t * 3 + 2]!, q2).sub(q0);
      remFacing[t] = q1.cross(q2).dot(N) > 0 ? 1 : 0;
    }
  }
  interface SkinSample {
    v: [number, number, number];
    l: [number, number, number];
    h: number;
  }
  /** The removed skin at planar (x, y) (m), choosing the layer whose height is nearest `hRef` where skin folds. */
  const sampleSkin = (x: number, y: number, hRef: number): SkinSample | null => {
    let best: SkinSample | null = null;
    let bestD = Infinity;
    for (let t = 0; t < remN; t++) {
      if (!remFacing[t]) continue;
      const i = t * 3;
      const x0 = rpx[i]!;
      const y0 = rpy[i]!;
      const d1x = rpx[i + 1]! - x0;
      const d1y = rpy[i + 1]! - y0;
      const d2x = rpx[i + 2]! - x0;
      const d2y = rpy[i + 2]! - y0;
      const det = d1x * d2y - d2x * d1y;
      if (Math.abs(det) < 1e-14) continue;
      const px = x - x0;
      const py = y - y0;
      const l1 = (px * d2y - d2x * py) / det;
      const l2 = (d1x * py - px * d1y) / det;
      const l0 = 1 - l1 - l2;
      if (l0 < -1e-6 || l1 < -1e-6 || l2 < -1e-6) continue;
      const h = l0 * rph[i]! + l1 * rph[i + 1]! + l2 * rph[i + 2]!;
      const d = Math.abs(h - hRef);
      if (d < bestD) {
        bestD = d;
        best = { v: [rem[i]!, rem[i + 1]!, rem[i + 2]!], l: [l0, l1, l2], h };
      }
    }
    return best;
  };
  const sp = new THREE.Vector3();
  const sampleAttrs = (smp: SkinSample) => {
    const position = new THREE.Vector3();
    const normal = new THREE.Vector3();
    let u = 0;
    let v = 0;
    let src = smp.v[0];
    let srcW = -1;
    const skins: Array<{ indices: number[]; weights: number[] }> = [];
    for (let e = 0; e < 3; e++) {
      const vi = smp.v[e];
      const w = smp.l[e];
      position.addScaledVector(edit.position(vi, sp), w);
      normal.addScaledVector(edit.normal(vi, sp), w);
      const uvv = edit.uv(vi);
      u += uvv[0] * w;
      v += uvv[1] * w;
      const sk = edit.skin(vi);
      skins.push({ indices: sk.indices, weights: sk.weights.map((x) => x * w) });
      if (w > srcW) {
        srcW = w;
        src = vi;
      }
    }
    if (normal.lengthSq() < 1e-12 || normal.normalize().dot(N) < 0.05) normal.copy(N);
    const skin = { indices: skins.flatMap((k) => k.indices), weights: skins.flatMap((k) => k.weights) };
    return { position, normal, uv: [u, v] as [number, number], skin, src };
  };
  const M = cut.loop.length;
  const { center, tan, e1, e2 } = ringFrames(spec, R, U, V, N);
  const tints = spec.materials ?? {};
  const rimColor = tints.rimHex ? new THREE.Color(tints.rimHex) : null;
  const surround = tints.surround;
  const surroundColor = surround && surround.strength > 0 ? new THREE.Color(surround.colorHex) : null;
  const canalColor = new THREE.Color(tints.canalHex ?? '#c77b80');
  const deepColor = new THREE.Color(tints.deepHex ?? '#a2525d');
  const tmpColor = new THREE.Color();

  // Rim ring on the skin surface, heights interpolated from the loop.
  const start = edit.vertexCount;
  const rimW = new Float32Array(Nr);
  const rimRest = new Float32Array(Nr * 3);
  const rimSkin: Array<{ indices: number[]; weights: number[] }> = [];
  const rimUv: Array<[number, number]> = [];
  const rimSrc: number[] = [];
  const a0 = cut.angle[0]!;
  const bracket = (theta: number) => {
    let th = theta;
    while (th < a0) th += TAU;
    while (th >= a0 + TAU) th -= TAU;
    for (let i = 0; i < M; i++) {
      const lo = cut.angle[i]!;
      const hi = i + 1 < M ? cut.angle[i + 1]! : a0 + TAU;
      if (th >= lo && th <= hi) return { i, t: hi > lo ? (th - lo) / (hi - lo) : 0 };
    }
    return { i: M - 1, t: 1 };
  };
  const pos = new THREE.Vector3();
  const planarRim = (j: number): [number, number] => {
    const th = (j / Nr) * TAU;
    const r = portRestRadius(spec, 0, th) * MM;
    return [r * Math.cos(th), r * Math.sin(th)];
  };
  for (let j = 0; j < Nr; j++) {
    const th = (j / Nr) * TAU;
    const r = portRestRadius(spec, 0, th);
    const { i, t } = bracket(th);
    const w = cut.w[i]! * (1 - t) + cut.w[(i + 1) % M]! * t;
    rimW[j] = w * MM;
    const rimSample = sampleSkin(r * Math.cos(th) * MM, r * Math.sin(th) * MM, 0);
    const ia = cut.edgeA[i]!;
    const ib = cut.edgeB[i]!;
    const uvA = edit.uv(ia);
    const uvB = edit.uv(ib);
    const edgeU = uvA[0] + (uvB[0] - uvA[0]) * t;
    const edgeV = uvA[1] + (uvB[1] - uvA[1]) * t;
    const J = jacobianAt(t < 0.5 ? ia : ib) ?? jacobianAt(t < 0.5 ? ib : ia);
    if (J) {
      const [pax, pay] = planar(ia);
      const [pbx, pby] = planar(ib);
      const dx = r * Math.cos(th) * MM - (pax + (pbx - pax) * t);
      const dy = r * Math.sin(th) * MM - (pay + (pby - pay) * t);
      rimUv.push([edgeU + J[0] * dx + J[1] * dy, edgeV + J[2] * dx + J[3] * dy]);
    } else rimUv.push([edgeU, edgeV]);
    rimSkin.push(blendSkin(edit.skin(ia), edit.skin(ib), t));
    rimSrc.push(ia);
    if (rimSample) {
      // The original skin under the rim: its height, texture coordinate and weights.
      const at = sampleAttrs(rimSample);
      rimW[j] = rimSample.h;
      rimUv[j] = at.uv;
      rimSkin[j] = at.skin;
      rimSrc[j] = at.src;
    }
    pos
      .copy(origin)
      .addScaledVector(U, r * Math.cos(th) * MM)
      .addScaledVector(V, r * Math.sin(th) * MM)
      .addScaledVector(N, rimW[j]!);
    const vi = edit.appendVertex(rimSrc[j]!, { position: pos, normal: N, uv: rimUv[j], skin: rimSkin[j] });
    if (rimColor) edit.setTint(vi, rimColor.r, rimColor.g, rimColor.b, 1.0);
    rimRest[j * 3] = pos.x;
    rimRest[j * 3 + 1] = pos.y;
    rimRest[j * 3 + 2] = pos.z;
  }

  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const pc = new THREE.Vector3();
  const oriented = (a: number, b: number, c: number, expect: THREE.Vector3): [number, number, number] => {
    edit.position(a, pa);
    edit.position(b, pb).sub(pa);
    edit.position(c, pc).sub(pa);
    return pb.cross(pc).dot(expect) >= 0 ? [a, b, c] : [a, c, b];
  };
  // Canal rings 1..R-1, skinned from the rim weights toward the interior joint.
  const interiorSkin = { indices: [interiorBone, 0, 0, 0], weights: [1, 0, 0, 0] };
  const nrm = new THREE.Vector3();
  const ringVert = (k: number, j: number) => (k === 0 ? start + j : start + Nr + (k - 1) * Nr + j);
  for (let k = 1; k < R; k++) {
    const s = k / (R - 1);
    const blend = smoothstep(0, 0.35, s);
    const fade = Math.max(0, 1 - k / 2);
    for (let j = 0; j < Nr; j++) {
      const th = (j / Nr) * TAU;
      const r = portRestRadius(spec, s, th) * MM;
      const c = Math.cos(th);
      const sn = Math.sin(th);
      pos.set(
        origin.x + center[k * 3]! + (c * e1[k * 3]! + sn * e2[k * 3]!) * r + N.x * rimW[j]! * fade,
        origin.y + center[k * 3 + 1]! + (c * e1[k * 3 + 1]! + sn * e2[k * 3 + 1]!) * r + N.y * rimW[j]! * fade,
        origin.z + center[k * 3 + 2]! + (c * e1[k * 3 + 2]! + sn * e2[k * 3 + 2]!) * r + N.z * rimW[j]! * fade,
      );
      nrm.set(-(c * e1[k * 3]! + sn * e2[k * 3]!), -(c * e1[k * 3 + 1]! + sn * e2[k * 3 + 1]!), -(c * e1[k * 3 + 2]! + sn * e2[k * 3 + 2]!));
      const vi = edit.appendVertex(rimSrc[j]!, { position: pos, normal: nrm, uv: rimUv[j], skin: blendSkin(rimSkin[j]!, interiorSkin, blend) });
      tmpColor.copy(canalColor).lerp(deepColor, s);
      if (rimColor && tints.tintLip && k < 2) tmpColor.lerp(rimColor, 1 - k / 2);
      edit.setTint(vi, tmpColor.r, tmpColor.g, tmpColor.b, 1);
    }
  }
  let apex = -1;
  const endTan = new THREE.Vector3().fromArray(tan, (R - 1) * 3);
  if (spec.canal.closedEnd) {
    pos.fromArray(center, (R - 1) * 3).add(origin);
    apex = edit.appendVertex(rimSrc[0]!, { position: pos, normal: endTan.clone().negate(), uv: rimUv[0], skin: interiorSkin });
    edit.setTint(apex, deepColor.r, deepColor.g, deepColor.b, 1);
  }
  // Canal triangles face the lumen.
  const canal: number[] = [];
  // Use the parameterisation's handedness for the whole strip. A local
  // direction-to-centre test can reverse just one face of a narrow, curved
  // section. That leaves two incident triangles traversing an edge alike.
  const direct = new THREE.Vector3().crossVectors(U, V).dot(N) > 0;
  const wall = (a: number, b: number, c: number) => {
    if (direct) canal.push(a, b, c);
    else canal.push(a, c, b);
  };
  const shallowRings = Math.min(3, R - 1);
  for (let k = 0; k < R - 1; k++) {
    for (let j = 0; j < Nr; j++) {
      const j1 = (j + 1) % Nr;
      const a = ringVert(k, j);
      const b = ringVert(k, j1);
      const c = ringVert(k + 1, j);
      const d = ringVert(k + 1, j1);
      wall(a, b, c);
      wall(b, d, c);
    }
  }
  const shallowTriIndexCount = Math.min(canal.length, shallowRings * Nr * 6);
  if (apex >= 0) {
    for (let j = 0; j < Nr; j++) wall(apex, ringVert(R - 1, j), ringVert(R - 1, (j + 1) % Nr));
  }
  // At the join, incident faces must traverse the rim in opposite
  // directions even when a coarse skin triangle slopes past vertical.
  const join = (a: number, b: number, outside: number): [number, number, number] => (direct ? [b, a, outside] : [a, b, outside]);
  // Skirt rings between the rim and the loop, resampled from the removed skin, so the annulus keeps the body's
  // curvature and shading. Appended after the canal so ring indices stay rim, canal…, apex, skirt.
  const loopPoint = (j: number) => {
    const { i, t } = bracket((j / Nr) * TAU);
    const ia = cut.edgeA[i]!;
    const ib = cut.edgeB[i]!;
    const pA = edit.position(ia, new THREE.Vector3());
    const pB = edit.position(ib, new THREE.Vector3());
    return { p: pA.lerp(pB, t), ia, ib, t };
  };
  const loopPts = Array.from({ length: Nr }, (_, j) => loopPoint(j));
  const loopRest = new Float32Array(Nr * 3);
  for (let j = 0; j < Nr; j++) {
    const p = loopPts[j]!.p;
    loopRest[j * 3] = p.x;
    loopRest[j * 3 + 1] = p.y;
    loopRest[j * 3 + 2] = p.z;
  }
  const gaps = loopPts.map((lp, j) => {
    gp.copy(lp.p).sub(origin);
    return Math.hypot(gp.dot(U) - planarRim(j)[0], gp.dot(V) - planarRim(j)[1]);
  });
  const medianGap = [...gaps].sort((x, y) => x - y)[Math.floor(Nr / 2)]!;
  // Dense radial sampling needs shorter steps across a wide join too.
  // Keep the low-detail budgets and the existing wall resolution intact.
  const dense = !!spec.skirtRadiusMm && Nr >= 32;
  const pitch = dense ? (Nr >= 48 ? 1.85 : 2.15) : 4;
  const maxRows = dense ? (Nr >= 48 ? 9 : 5) : spec.skirtRadiusMm && Nr <= 16 ? (adjacentCut ? 2 : 1) : 3;
  const K = Math.max(0, Math.min(maxRows, Math.round(medianGap / (pitch * MM)) - 1));
  const skirtStart = edit.vertexCount;
  // An isolated long spoke can reach past a neighbor on the first row.
  // Limit its step to the mean of the adjoining spans there, then ease
  // back to the boundary. Keep the last row and the outer seam fixed.
  const skirtT = new Float32Array(K * Nr);
  const skirtRest = new Float32Array(K * Nr * 3);
  const prevH = Array.from(rimW);
  for (let m = 1; m <= K; m++) {
    const step = Math.pow(m / (K + 1), dense ? 1.35 : 1.65);
    for (let j = 0; j < Nr; j++) {
      const gap = gaps[j]!;
      const local = (gaps[(j + Nr - 1) % Nr]! + gaps[(j + 1) % Nr]!) / 2;
      const peak = dense && K >= 3 && gap > local && gap > 0 ? (gap - local) / gap : 0;
      const t = step * (1 - (peak * (K - m)) / Math.max(K - 1, 1));
      skirtT[(m - 1) * Nr + j] = t;
      const lp = loopPts[j]!;
      gp.copy(lp.p).sub(origin);
      const [rxp, ryp] = planarRim(j);
      const x = rxp + (gp.dot(U) - rxp) * t;
      const y = ryp + (gp.dot(V) - ryp) * t;
      const smp = sampleSkin(x, y, prevH[j]! + (gp.dot(N) - prevH[j]!) * (1 / (K + 2 - m)));
      let skirtIdx = -1;
      if (smp) {
        const at = sampleAttrs(smp);
        prevH[j] = smp.h;
        skirtIdx = edit.appendVertex(at.src, { position: at.position, normal: at.normal, uv: at.uv, skin: at.skin });
        pos.copy(at.position);
      } else {
        pos.fromArray(rimRest, j * 3).lerp(lp.p, t);
        const uvA = edit.uv(lp.ia);
        const uvB = edit.uv(lp.ib);
        const uvL: [number, number] = [uvA[0] + (uvB[0] - uvA[0]) * lp.t, uvA[1] + (uvB[1] - uvA[1]) * lp.t];
        const uvR = rimUv[j]!;
        skirtIdx = edit.appendVertex(lp.ia, {
          position: pos,
          normal: N,
          uv: [uvR[0] + (uvL[0] - uvR[0]) * t, uvR[1] + (uvL[1] - uvR[1]) * t],
          skin: blendSkin(rimSkin[j]!, blendSkin(edit.skin(lp.ia), edit.skin(lp.ib), lp.t), t),
        });
      }
      // Appended vertices are outside the original region's vertex list.
      // Composite the rim over the surrounding pigment on these rows too.
      if (surroundColor && surround) {
        const rimWeight = rimColor && m === 1 && !tints.preserveRegionTint ? 0.42 * (1 - t) : 0;
        const coverage = rimWeight + (1 - rimWeight) * surround.strength;
        tmpColor.copy(surroundColor);
        if (rimColor) tmpColor.lerp(rimColor, rimWeight / coverage);
        edit.setTint(skirtIdx, tmpColor.r, tmpColor.g, tmpColor.b, coverage);
      } else if (rimColor && m === 1 && skirtIdx >= 0 && !tints.preserveRegionTint) {
        edit.setTint(skirtIdx, rimColor.r, rimColor.g, rimColor.b, 0.42 * (1 - t));
      }
      const o = ((m - 1) * Nr + j) * 3;
      if (dense) edit.followEdge?.(skirtIdx, lp.ia, lp.ib, lp.t, t);
      skirtRest[o] = pos.x;
      skirtRest[o + 1] = pos.y;
      skirtRest[o + 2] = pos.z;
    }
  }
  const skirtVert = (m: number, j: number) => (m === 0 ? start + j : skirtStart + (m - 1) * Nr + j);
  const outer = (j: number) => skirtVert(K, j);
  // Zip the outermost ring to the loop with uniform topological winding so steep creases never flip individual faces.
  const annulus: number[] = [];
  for (let m = 0; m < K; m++) {
    for (let j = 0; j < Nr; j++) {
      const j1 = (j + 1) % Nr;
      const a = skirtVert(m, j);
      const b = skirtVert(m, j1);
      const c = skirtVert(m + 1, j);
      const d = skirtVert(m + 1, j1);
      annulus.push(...join(a, b, c), ...(direct ? [b, c, d] : [b, d, c]));
    }
  }
  let j0 = 0;
  {
    let best = Infinity;
    for (let j = 0; j < Nr; j++) {
      let d = (j / Nr) * TAU - a0;
      d = ((d % TAU) + TAU) % TAU;
      if (d < best) {
        best = d;
        j0 = j;
      }
    }
  }
  const rimAngle = (step: number) => {
    let th = (((j0 + step) % Nr) / Nr) * TAU;
    while (th < a0) th += TAU;
    while (th >= a0 + TAU) th -= TAU;
    return th + Math.floor(step / Nr) * TAU;
  };
  // For an opening that expands across a curved patch, matching by polar
  // angle alone can join an outer edge to the wrong side of a fold. Find
  // the cheapest monotone strip over both the rest and expanded surfaces.
  // Each transition consumes exactly one boundary edge, preserving UV seams.
  const strip = () => {
    // A coarse neighbor also supplies the boundary for the next cut.
    if (!K || (!clearance && !adjacentCut)) return null;
    const inner = Array.from({ length: Nr }, (_, j) => edit.position(outer(j), new THREE.Vector3()));
    const loaded = inner.map((p, j) => {
      const q = p.clone().sub(origin);
      const tangent = q.clone().addScaledVector(N, -q.dot(N)).normalize();
      const offset = (clearance * MM - q.dot(tangent)) * (1 - skirtT[(K - 1) * Nr]!);
      return p.clone().addScaledVector(tangent, Math.max(0, offset));
    });
    const boundary = cut.edgeA.map((i) => edit.position(i, new THREE.Vector3()));
    const x = new THREE.Vector3(),
      y = new THREE.Vector3(),
      normal = new THREE.Vector3();
    const cost = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
      x.subVectors(b, a);
      y.subVectors(c, a);
      normal.crossVectors(x, y);
      const area = normal.length();
      // Score the same winding that join() and the outer strip emit. On
      // a mirrored frame the uncorrected cross product points inward.
      const facing = ((direct ? 1 : -1) * normal.dot(N)) / Math.max(1e-16, area);
      const aspect = (x.lengthSq() + y.lengthSq() + b.distanceToSquared(c)) / Math.max(1e-16, area);
      return aspect + 60 * Math.max(0, 0.1 - facing);
    };
    const stride = Nr + 1;
    const score = new Float64Array((M + 1) * stride).fill(Infinity);
    const advance = new Uint8Array(score.length);
    score[0] = 0;
    for (let i = 0; i <= M; i++) {
      const a = boundary[i % M]!,
        b = boundary[(i + 1) % M]!;
      for (let j = 0; j <= Nr; j++) {
        const at = i * stride + j;
        if (!Number.isFinite(score[at])) continue;
        const k = (j0 + j) % Nr,
          next = (k + 1) % Nr;
        if (i < M) {
          const v = score[at]! + cost(a, b, inner[k]!) + cost(a, b, loaded[k]!);
          if (v < score[at + stride]!) {
            score[at + stride] = v;
            advance[at + stride] = 1;
          }
        }
        if (j < Nr) {
          const v = score[at]! + cost(inner[next]!, inner[k]!, a) + cost(loaded[next]!, loaded[k]!, a);
          if (v < score[at + 1]!) {
            score[at + 1] = v;
            advance[at + 1] = 0;
          }
        }
      }
    }
    const steps = new Uint8Array(M + Nr);
    let cursor = score.length - 1;
    for (let n = steps.length - 1; n >= 0; n--) {
      steps[n] = advance[cursor]!;
      cursor -= steps[n] ? stride : 1;
    }
    return steps;
  };
  const steps = strip();
  let li = 0;
  let rj = 0;
  while (li < M || rj < Nr) {
    const nextLoop = li < M ? (li + 1 < M ? cut.angle[li + 1]! : a0 + TAU) : Infinity;
    const nextRim = rj < Nr ? rimAngle(rj + 1) : Infinity;
    const rimCur = outer((j0 + rj) % Nr);
    // Match the midpoint of each edge to the nearest opposite sample. Comparing
    // only endpoints fans a long outer edge back to a distant inner vertex.
    const loopAngle = li < M ? cut.angle[li]! : a0 + TAU;
    if (steps ? steps[li + rj] : nextLoop + loopAngle <= nextRim + rimAngle(rj)) {
      const ea = cut.edgeA[li % M]!;
      const eb = cut.edgeB[li % M]!;
      annulus.push(...(direct ? [ea, eb, rimCur] : [ea, rimCur, eb]));
      li++;
    } else {
      const rimNext = outer((j0 + rj + 1) % Nr);
      annulus.push(...join(rimCur, rimNext, cut.edgeA[li % M]!));
      rj++;
    }
  }
  for (const v of annulus) edit.triangles.push(v);

  const canalMatKey =
    tints.style && tints.style !== 'default'
      ? `port:${tints.style}:${tints.style === 'luminous' || tints.style === 'bio-gel' ? (tints.emissiveHex ?? '') : ''}`
      : 'default';
  // Pool by the two flags only. The actual colors live in the vertex data.
  const mask = (tints.pigment?.[0] ? 1 : 0) | (tints.pigment?.[1] ? 2 : 0);
  edit.addTriangles(canal, mask && canalMatKey !== 'default' ? canalMatKey + '::::' + mask : canalMatKey, spec.id);
  return {
    status: 'ready',
    build: {
      start,
      count: edit.vertexCount - start,
      rings: R,
      radial: Nr,
      origin,
      U,
      V,
      N,
      center,
      tan,
      e1,
      e2,
      rimW,
      apex,
      // Rim normals follow the skin side only: the canal's first band faces inward and would shade the long
      // annulus triangles dark in streaks.
      rimTris: Uint32Array.from(annulus),
      rimRest,
      skirtStart,
      skirtRings: K,
      skirtRadiusMm: Math.max(reserve, clearance),
      skirtT,
      skirtRest,
      loopRest,
      shallowTriIndexCount,
      fullTriIndexCount: canal.length,
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Runtime.

interface PortEntry {
  spec: Rig3DPortSpec;
  build: PortBuild | null;
  status: Rig3DPortStatus;
  solver: Rig3DPortSolverState;
  channels: Map<string, Rig3DPortContact[]>;
  tone: Rig3DPortSolverInput;
  /** Solved since the last system update (controllers solve their own port before the system runs). */
  solved: boolean;
  end: PortEndInstance | null;
  plugMesh?: THREE.SkinnedMesh | THREE.Mesh | null;
  plugRadial?: number;
  interiorVisible: boolean;
  closedHoldSec: number;
  needsWakeSync: boolean;
  handle: Rig3DPortHandle;
}

export interface PortInspectionState {
  xray?: boolean;
  cutaway?: boolean;
  interiorPortId?: string | null;
  continuationId?: string | null;
  probeLight?: boolean;
}

export interface PortCullingStats {
  totalPorts: number;
  activeCanals: number;
  culledCanals: number;
  savedTriangles: number;
}

export interface TorsoPortSystem {
  register: (spec: Rig3DPortSpec) => Rig3DPortHandle;
  unregister: (id: string) => boolean;
  get: (id: string) => Rig3DPortHandle | undefined;
  list: () => Rig3DPortHandle[];
  /** Canal rings × radial samples (Anatomy Detail canalRings/canalRadial); changing it rebuilds live. */
  setTessellation: (rings: number, radial: number) => void;
  /** Synchronize X-Ray, Cutaway, Interior Scope, and Probe Light visibility & cavity uniforms. */
  setInspectionState: (opts: PortInspectionState) => void;
  /** Per-port dynamic culling stats (culled closed resting canals & saved triangles). */
  getCullingStats: () => PortCullingStats;
  /** A full skin rewrite has restored all dynamic seam vertices. */
  invalidateRims(): void;
  afterContacts(signals?: Rig3DPoseSignals, contactsDirty?: boolean): void;
  /** Solve every port not already solved this frame and write its vertices. */
  update: (dtSeconds: number) => void;
  dispose: () => void;
}

export interface TorsoPortSystemOptions {
  regions: TorsoSurfaceRegionSystem;
  geometry: THREE.BufferGeometry;
  /** Skeleton index of the hips bone (canal skinning). */
  hipsBoneIndex: number;
  thighs?: { left: number; right: number; springSide?: (bone: number) => 0 | 1 | undefined };
  tessellation?: { rings: number; radial: number };
  /** False for characters under 18: adult-only contacts are dropped. Registration gating is the caller's job. */
  allowAdult?: boolean;
  /** Optional shared shader uniforms driving realistic interior depth lighting. */
  cavityUniforms?: { uCavityLight: { value: number }; uCavityAperture: { value: number } };
  /** Optional host group & skeleton for lightweight opaque shadow plugs backing culled closed canals. */
  plugTarget?: { parent: THREE.Object3D; skeleton?: THREE.Skeleton };
}

export function createTorsoPortSystem(opts: TorsoPortSystemOptions): TorsoPortSystem {
  const { regions, geometry } = opts;
  const allowAdult = opts.allowAdult ?? false;
  let rings = Math.max(3, Math.floor(opts.tessellation?.rings ?? 24));
  let radial = Math.max(8, Math.floor(opts.tessellation?.radial ?? 32));
  const ports = new Map<string, PortEntry>();
  let offStage: (() => void) | null = null;
  let repairDirty = true;
  const inspectState: Required<PortInspectionState> = {
    xray: false,
    cutaway: false,
    interiorPortId: null,
    continuationId: null,
    probeLight: false,
  };
  const syncCavityUniforms = () => {
    const cu = opts.cavityUniforms;
    if (!cu) return;
    cu.uCavityLight.value = inspectState.xray || inspectState.cutaway || !!inspectState.interiorPortId || !!inspectState.probeLight ? 1 : 0;
    let maxOpen01 = 0;
    for (const e of ports.values()) {
      if (e.status !== 'ready') continue;
      const restMax = Math.max(e.spec.rim.restWidthMm, e.spec.rim.restHeightMm);
      const dia = e.solver.metrics.diameterMm ?? 0;
      const open01 = clamp((dia - restMax) / 28, 0, 1);
      if (open01 > maxOpen01) maxOpen01 = open01;
    }
    cu.uCavityAperture.value = maxOpen01;
  };
  const plugMatsByHex = new Map<string, THREE.MeshBasicMaterial>();
  const plugMatFor = (spec: Rig3DPortSpec): THREE.MeshBasicMaterial | null => {
    if (!opts.plugTarget) return null;
    const isDark =
      spec.materials?.style === 'metallic' ||
      spec.materials?.style === 'synthetic' ||
      spec.materials?.style === 'silicone' ||
      spec.materials?.style === 'elastomer';
    const hex = spec.materials?.deepHex ?? (isDark ? '#141820' : '#0d0408');
    let m = plugMatsByHex.get(hex);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide });
      plugMatsByHex.set(hex, m);
    }
    return m;
  };
  const disposePlug = (e: PortEntry) => {
    if (!e.plugMesh) return;
    e.plugMesh.removeFromParent();
    e.plugMesh.geometry.dispose();
    e.plugMesh = null;
    e.plugRadial = 0;
  };
  const interiorBone = (spec: Rig3DPortSpec) => {
    const index = spec.interiorBoneIndex;
    return index !== undefined && Number.isInteger(index) && opts.plugTarget?.skeleton?.bones[index] ? index : opts.hipsBoneIndex;
  };
  const syncPlugGeometry = (e: PortEntry) => {
    const plugMat = plugMatFor(e.spec);
    if (!opts.plugTarget || !plugMat || !e.build || e.build.rings < 2) return;
    const b = e.build;
    const Nr = b.radial;
    const shallowIdx = Math.min(3, b.rings - 1);
    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!posAttr || b.start + b.rings * Nr > posAttr.count) return;
    if (!e.plugMesh || e.plugRadial !== Nr) {
      disposePlug(e);
      const geo = new THREE.BufferGeometry();
      const verts = new Float32Array((Nr + 1) * 3);
      const skinIndices = new Uint16Array((Nr + 1) * 4);
      const skinWeights = new Float32Array((Nr + 1) * 4);
      for (let v = 0; v <= Nr; v++) {
        skinIndices[v * 4] = Math.max(0, interiorBone(e.spec) | 0);
        skinWeights[v * 4] = 1;
      }
      const indices: number[] = [];
      for (let j = 0; j < Nr; j++) indices.push(Nr, j, (j + 1) % Nr);
      geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      geo.setIndex(indices);
      let mesh: THREE.SkinnedMesh | THREE.Mesh;
      if (opts.plugTarget.skeleton) {
        geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
        geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
        const sm = new THREE.SkinnedMesh(geo, plugMat);
        sm.bind(opts.plugTarget.skeleton, new THREE.Matrix4());
        mesh = sm;
      } else {
        mesh = new THREE.Mesh(geo, plugMat);
      }
      mesh.name = `port_cull_plug_${e.spec.id}`;
      mesh.frustumCulled = false;
      opts.plugTarget.parent.add(mesh);
      e.plugMesh = mesh;
      e.plugRadial = Nr;
    }
    const plugPos = e.plugMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const ringBase = b.start + shallowIdx * Nr;
    const cx = b.origin.x + b.center[shallowIdx * 3]! * (e.solver.lengthMm / Math.max(1, e.spec.canal.lengthMm));
    const cy = b.origin.y + b.center[shallowIdx * 3 + 1]! * (e.solver.lengthMm / Math.max(1, e.spec.canal.lengthMm));
    const cz = b.origin.z + b.center[shallowIdx * 3 + 2]! * (e.solver.lengthMm / Math.max(1, e.spec.canal.lengthMm));
    const tx = b.tan[shallowIdx * 3]!;
    const ty = b.tan[shallowIdx * 3 + 1]!;
    const tz = b.tan[shallowIdx * 3 + 2]!;
    for (let j = 0; j < Nr; j++) {
      const si = ringBase + j;
      plugPos.setXYZ(j, posAttr.getX(si) + tx * 0.0008, posAttr.getY(si) + ty * 0.0008, posAttr.getZ(si) + tz * 0.0008);
    }
    plugPos.setXYZ(Nr, cx + tx * 0.004, cy + ty * 0.004, cz + tz * 0.004);
    plugPos.needsUpdate = true;
    e.plugMesh.visible = !e.interiorVisible;
  };
  const updatePortVisibility = (e: PortEntry, dt: number, immediateCull = false) => {
    const b = e.build;
    if (!b) return;
    let activeContacts = 0;
    for (const list of e.channels.values()) activeContacts += list.length;
    const restMaxMm = Math.max(e.spec.rim.restWidthMm, e.spec.rim.restHeightMm);
    const cullThresholdMm = Math.max(restMaxMm + 2.2, 5.2);
    const metrics = e.solver.metrics;
    const forceInspect = !!(inspectState.xray || inspectState.cutaway || (inspectState.interiorPortId && inspectState.interiorPortId === e.spec.id));
    const wantsVisible =
      forceInspect ||
      activeContacts > 0 ||
      (metrics.depthMm ?? 0) > 0.5 ||
      (metrics.diameterMm ?? 0) > cullThresholdMm ||
      (e.tone.open01 ?? 0) > 0.04;
    if (wantsVisible) {
      e.closedHoldSec = 0;
      if (!e.interiorVisible) {
        e.interiorVisible = true;
        e.needsWakeSync = true;
      }
      // Only the final fan is replaced. Other canals keep their closure.
      const connected = e.spec.digestiveOutlet && e.spec.canal.closedEnd && inspectState.continuationId === e.spec.id;
      regions.setExtraGroupVisibleCount(e.spec.id, b.fullTriIndexCount - (connected ? b.radial * 3 : 0));
    } else {
      e.closedHoldSec = immediateCull ? 1 : e.closedHoldSec + Math.max(0, dt);
      if (e.closedHoldSec >= 0.35) {
        e.interiorVisible = false;
        regions.setExtraGroupVisibleCount(e.spec.id, b.shallowTriIndexCount);
      }
    }
    if (e.plugMesh) e.plugMesh.visible = !e.interiorVisible;
    if (e.end?.setVisible) {
      try {
        e.end.setVisible(e.interiorVisible, {
          xray: !!inspectState.xray,
          cutaway: !!inspectState.cutaway,
          interior: inspectState.interiorPortId === e.spec.id,
        });
      } catch {
        /* isolate add-on end structures */
      }
    }
  };

  // Adaptive regions (T-2531) keep the skin dense around every opening, so the rim cut has vertices to work with.
  const offHints = regions.addRefineHint((regionId, f) => {
    const out: Rig3DRefineHint[] = [];
    for (const e of ports.values()) {
      if (e.spec.regionId !== regionId || e.status === 'disposed') continue;
      const r = Math.max(e.spec.rim.restWidthMm, e.spec.rim.restHeightMm) / 2;
      out.push({
        point: f.origin
          .clone()
          .addScaledVector(f.u, (e.spec.offsetMm?.u ?? 0) * MM)
          .addScaledVector(f.v, (e.spec.offsetMm?.v ?? 0) * MM),
        radiusMm: r * 1.5 + 4,
      });
    }
    return out;
  });

  const ensureStage = () => {
    if (offStage) return;
    offStage = regions.addStage({
      id: 'core.body-ports',
      apply(edit) {
        const built: PortEntry[] = [];
        // The broader contour pass is for closely spaced working openings.
        // Leave isolated cuts aligned with their passive attachments.
        const guideContour = [...ports.values()].some((entry) => !!entry.spec.projectedClearanceMm);
        for (const e of ports.values()) {
          let res: { build: PortBuild | null; status: Rig3DPortStatus };
          try {
            // A second small cut needs a skin row between it and a nearby open
            // edge even at coarse detail. Leave unrelated budgets unchanged.
            const center = edit.region(e.spec.regionId)?.footprint.frame.origin;
            const adjacentCut =
              radial <= 16 &&
              !!center &&
              [...ports.values()].some((other) => {
                if (other === e || !other.spec.projectedClearanceMm) return false;
                const neighbor = edit.region(other.spec.regionId)?.footprint.frame.origin;
                return neighbor && neighbor.distanceTo(center) < ((e.spec.skirtRadiusMm ?? 3) + other.spec.projectedClearanceMm) * MM;
              });
            res = buildPort(edit, e.spec, rings, radial, interiorBone(e.spec), adjacentCut, guideContour);
          } catch {
            res = { build: null, status: 'cut-failed' };
          }
          e.build = res.build;
          if (e.build) built.push(e);
          e.status = res.status;
          if (e.build && (e.solver.rings.length !== e.build.rings || e.solver.radial !== e.build.radial)) {
            e.solver = createPortSolverState(e.spec, e.build.rings, e.build.radial, e.spec.id);
          }
        }
        // A later opening may replace part of an earlier skirt. Its discarded
        // triangles must not contribute to normals or pull on the live seam.
        // Each skin triangle belongs to the last cut that added a corner.
        const t = edit.triangles;
        for (let k = 0; k + 1 < built.length; k++) {
          const b = built[k]!.build!;
          const live: number[] = [];
          for (let i = 0; i < t.length; i += 3) {
            const max = Math.max(t[i]!, t[i + 1]!, t[i + 2]!);
            if (max >= b.start && max < b.start + b.count) live.push(t[i]!, t[i + 1]!, t[i + 2]!);
          }
          if (live.length !== b.rimTris.length) {
            b.rimTris = Uint32Array.from(live);
            b.neighbors = built
              .slice(k + 1)
              .filter((other) => other.spec.projectedClearanceMm && other.build!.rimTris.some((v) => v >= b.start && v < b.start + b.count));
          }
        }
      },
    });
  };

  const endCenter = (e: PortEntry, out: THREE.Vector3) => centerAtS(e, 1, out);
  function centerAtS(e: PortEntry, s: number, out: THREE.Vector3): THREE.Vector3 {
    const b = e.build;
    if (!b) return out.set(0, 0, 0);
    const R = b.rings;
    const x = clamp(s, 0, 1) * (R - 1);
    const k = Math.min(R - 2, Math.floor(x));
    const t = x - k;
    const scale = e.solver.lengthMm / Math.max(1, e.spec.canal.lengthMm);
    const ax = (i: number) => e.solver.rings[i]?.axialMm ?? 0;
    out.set(0, 0, 0);
    for (const [i, w] of [
      [k, 1 - t],
      [k + 1, t],
    ] as const) {
      out.x += (b.center[i * 3]! * scale + b.tan[i * 3]! * ax(i) * MM) * w;
      out.y += (b.center[i * 3 + 1]! * scale + b.tan[i * 3 + 1]! * ax(i) * MM) * w;
      out.z += (b.center[i * 3 + 2]! * scale + b.tan[i * 3 + 2]! * ax(i) * MM) * w;
    }
    return out.add(b.origin);
  }

  const frameAtS = (e: PortEntry, s: number): Rig3DPortFrame => {
    const b = e.build;
    if (!b) {
      return {
        position: new THREE.Vector3(),
        axis: new THREE.Vector3(0, 0, 1),
        up: new THREE.Vector3(0, 1, 0),
        right: new THREE.Vector3(1, 0, 0),
      };
    }
    const x = clamp(s, 0, 1) * (b.rings - 1);
    const k = Math.min(b.rings - 2, Math.floor(x));
    const t = x - k;
    const sample = (array: Float32Array, axis: number) => array[k * 3 + axis]! * (1 - t) + array[(k + 1) * 3 + axis]! * t;
    const inward = new THREE.Vector3(sample(b.tan, 0), sample(b.tan, 1), sample(b.tan, 2)).normalize();
    const right = new THREE.Vector3(sample(b.e1, 0), sample(b.e1, 1), sample(b.e1, 2));
    right.addScaledVector(inward, -right.dot(inward)).normalize();
    const up = new THREE.Vector3(sample(b.e2, 0), sample(b.e2, 1), sample(b.e2, 2));
    up.addScaledVector(inward, -up.dot(inward)).addScaledVector(right, -up.dot(right)).normalize();
    return { position: centerAtS(e, s, new THREE.Vector3()), axis: inward.negate(), up, right };
  };

  const refreshWallNormals = (e: PortEntry, P: Float32Array, Nn: Float32Array) => {
    const b = e.build!;
    const R = b.rings;
    const Nr = b.radial;
    const { cos: cosT, sin: sinT } = e.solver.scratch;
    // Smooth finite-difference canal normals along both circumference and axial depth
    // computed AFTER seam restoration so stationary rim positions are accurate for k = 1.
    for (let k = 1; k < R; k++) {
      const base = b.start + Nr + (k - 1) * Nr;
      const prevBase = k === 1 ? b.start : b.start + Nr + (k - 2) * Nr;
      const nextBase = k < R - 1 ? b.start + Nr + k * Nr : base;
      for (let j = 0; j < Nr; j++) {
        const jl = (j - 1 + Nr) % Nr;
        const jr = (j + 1) % Nr;
        const iL = (base + jl) * 3;
        const iR = (base + jr) * 3;
        const iP = (prevBase + j) * 3;
        const iN = (nextBase + j) * 3;
        const ux = P[iR]! - P[iL]!;
        const uy = P[iR + 1]! - P[iL + 1]!;
        const uz = P[iR + 2]! - P[iL + 2]!;
        const vx = P[iN]! - P[iP]!;
        const vy = P[iN + 1]! - P[iP + 1]!;
        const vz = P[iN + 2]! - P[iP + 2]!;
        let nx = -(uy * vz - uz * vy);
        let ny = -(uz * vx - ux * vz);
        let nz = -(ux * vy - uy * vx);
        const len = Math.hypot(nx, ny, nz);
        const i = (base + j) * 3;
        if (len > 1e-10) {
          nx /= len;
          ny /= len;
          nz /= len;
          const rdx = cosT[j]! * b.e1[k * 3]! + sinT[j]! * b.e2[k * 3]!;
          const rdy = cosT[j]! * b.e1[k * 3 + 1]! + sinT[j]! * b.e2[k * 3 + 1]!;
          const rdz = cosT[j]! * b.e1[k * 3 + 2]! + sinT[j]! * b.e2[k * 3 + 2]!;
          if (nx * rdx + ny * rdy + nz * rdz > 0) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
          }
          Nn[i] = nx;
          Nn[i + 1] = ny;
          Nn[i + 2] = nz;
        }
      }
    }
  };

  // An adjacent cut can share a strip of skin with an expanding channel.
  // After both solvers have written this frame, reserve the smaller wall's
  // actual envelope along its axis. Apply pressure within each larger ring's
  // plane, leaving both entrance rings, depths and the seam cache intact.
  const separateWalls = (e: PortEntry, neighbor: PortEntry) => {
    const b = e.build!;
    const other = neighbor.build!;
    const axis = new THREE.Vector3().fromArray(other.tan).normalize();
    const toward = new THREE.Vector3().subVectors(other.origin, b.origin).projectOnPlane(axis);
    if (toward.lengthSq() < 1e-10) return;
    toward.normalize();
    const P = geometry.getAttribute('position').array as Float32Array;
    const pt = new THREE.Vector3();
    let limit = Infinity;
    for (let v = other.start; v < other.skirtStart; v++) {
      limit = Math.min(limit, pt.fromArray(P, v * 3).dot(toward));
    }
    // Maintain a 1 mm layer between the two interiors. Ease into contact
    // over a further millimetre so neighboring samples turn continuously.
    limit -= MM;
    const center = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const slide = new THREE.Vector3();
    let moved = false;
    for (let k = 1; k < b.rings; k++) {
      centerAtS(e, k / (b.rings - 1), center);
      const space = limit - center.dot(toward);
      if (space <= 0) continue;
      tangent.fromArray(b.tan, k * 3).normalize();
      slide.copy(toward).projectOnPlane(tangent);
      const weight = slide.dot(toward);
      if (weight < 1e-6) continue;
      for (let j = 0; j < b.radial; j++) {
        const i = (b.start + k * b.radial + j) * 3;
        const gap = limit - pt.fromArray(P, i).dot(toward);
        if (gap >= MM) continue;
        const push = gap <= -MM ? -gap : (MM - gap) ** 2 / (4 * MM);
        pt.addScaledVector(slide, -push / weight).toArray(P, i);
        moved = true;
      }
    }
    if (moved) refreshWallNormals(e, P, geometry.getAttribute('normal').array as Float32Array);
  };

  const writeVertices = (e: PortEntry) => {
    const b = e.build;
    if (!b) return;
    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const nrmAttr = geometry.getAttribute('normal') as THREE.BufferAttribute;
    if (!posAttr || b.start + b.count > posAttr.count) return;
    const P = posAttr.array as Float32Array;
    const Nn = nrmAttr.array as Float32Array;
    const R = b.rings;
    const Nr = b.radial;
    const isIdleClosed = !e.interiorVisible && !e.needsWakeSync && e.solver.metrics.contacts.length === 0 && (e.tone.open01 ?? 0) <= 0.02;
    const lastSkirtIdx = (b.skirtStart + Nr * b.skirtRings) * 3 - 1;
    const seamSkirtLast = b.seam ? b.seam.skirt.length - 1 : -1;
    if (
      isIdleClosed &&
      b.restSynced &&
      b.seam &&
      seamSkirtLast >= 0 &&
      P[b.start * 3] === b.seam.rim[0] &&
      Nn[b.start * 3] === b.seam.rimNormals[0] &&
      P[lastSkirtIdx] === b.seam.skirt[seamSkirtLast] &&
      Nn[lastSkirtIdx] === b.seam.skirtNormals[seamSkirtLast]
    ) {
      return;
    }
    b.restSynced = false;
    repairDirty = true;
    const scale = e.solver.lengthMm / Math.max(1, e.spec.canal.lengthMm);
    const rugae = e.spec.canal.rugae;
    const sr = e.solver.rings;
    const cosT = e.solver.scratch.cos;
    const sinT = e.solver.scratch.sin;
    const N = b.N;
    // Only the first ring drives the seam. Avoid rebuilding and relaxing
    // the annulus when motion stays inside the channel.
    let changed = !b.lastRim;
    const last = (b.lastRim ??= new Float32Array(Nr * 3));
    for (let k = 0; k < R; k++) {
      const ring = sr[k]!;
      const ax = ring.axialMm * MM;
      const cx = b.origin.x + b.center[k * 3]! * scale + b.tan[k * 3]! * ax;
      const cy = b.origin.y + b.center[k * 3 + 1]! * scale + b.tan[k * 3 + 1]! * ax;
      const cz = b.origin.z + b.center[k * 3 + 2]! * scale + b.tan[k * 3 + 2]! * ax;
      const fade = Math.max(0, 1 - k / 2);
      const rugaeProfile = rugae?.profile ?? 'smooth';
      const hasRug = !!(rugae && k > 0 && rugae.depthMm > 0);
      const rugWave = hasRug ? 0.5 + 0.5 * Math.cos(TAU * rugae!.count * ring.s) : 0;
      const ex = b.e1[k * 3]!;
      const ey = b.e1[k * 3 + 1]!;
      const ez = b.e1[k * 3 + 2]!;
      const fx = b.e2[k * 3]!;
      const fy = b.e2[k * 3 + 1]!;
      const fz = b.e2[k * 3 + 2]!;
      const base = k === 0 ? b.start : b.start + Nr + (k - 1) * Nr;
      for (let j = 0; j < Nr; j++) {
        let r = ring.radius[j]!;
        const c = cosT[j]!;
        const s = sinT[j]!;
        if (hasRug) {
          let foldMod = rugWave;
          const theta = (j / Nr) * TAU;
          if (rugaeProfile === 'staggered-columns') {
            // Anterior/posterior median columns + gentle staggered organic mucosal folds.
            const colAmp = 0.68 + 0.32 * Math.cos(2 * theta);
            const stagger = 0.5 + 0.5 * Math.cos(TAU * rugae!.count * ring.s + 0.55 * Math.sin(3 * theta));
            foldMod = stagger * colAmp;
          } else if (rugaeProfile === 'entry-columns') {
            // Longitudinal columns fade into transverse folds over the first 28% of the channel.
            const entryFade = Math.min(1, Math.max(0, (ring.s - 0.06) / 0.1));
            const distalFade = 1 - Math.min(1, Math.max(0, (ring.s - 0.04) / 0.24));
            foldMod = ((0.5 + 0.5 * Math.cos(10 * theta)) * distalFade * 1.1 + rugWave * 0.25 * (1 - distalFade)) * entryFade;
          } else if (rugaeProfile === 'ribbed') {
            foldMod = Math.pow(rugWave, 0.72) * 1.35;
          } else if (rugaeProfile === 'spiral') {
            foldMod = 0.5 + 0.5 * Math.cos(TAU * rugae!.count * ring.s + (rugae!.twistTurns ?? 2.5) * theta);
          } else if (rugaeProfile === 'segmented-rings') {
            foldMod = Math.pow(rugWave, 1.8) * 1.25;
          } else if (rugaeProfile === 'honeycomb') {
            const halfShift = (Math.floor(ring.s * rugae!.count * 2) % 2) * (Math.PI * 0.5);
            foldMod = 0.5 + 0.5 * Math.cos(TAU * rugae!.count * ring.s) * Math.cos(6 * theta + halfShift);
          } else if (rugaeProfile === 'chevron') {
            foldMod = 0.5 + 0.5 * Math.cos(TAU * rugae!.count * (ring.s + 0.16 * Math.abs(Math.sin(2.5 * theta))));
          } else if (rugaeProfile === 'fluted') {
            foldMod = 0.5 + 0.5 * Math.cos(Math.max(4, rugae!.count) * theta);
          } else if (rugaeProfile === 'nubbed') {
            const cell = Math.max(0, 0.5 + 0.5 * Math.cos(TAU * rugae!.count * ring.s) * Math.cos(8 * theta));
            foldMod = Math.pow(cell, 2.2) * 1.45;
          } else if (rugaeProfile === 'muscular-rings') {
            const band = 0.5 + 0.5 * Math.cos(TAU * Math.max(5, rugae!.count * 0.75) * ring.s);
            foldMod = Math.pow(band, 1.35) * 1.55;
          } else if (rugaeProfile === 'knot-chamber') {
            const pinch = -1.6 * Math.exp(-Math.pow((ring.s - 0.2) / 0.065, 2));
            const pocket = 1.8 * Math.exp(-Math.pow((ring.s - 0.58) / 0.22, 2)) + 0.45 * rugWave;
            foldMod = pinch + pocket;
          } else if (rugaeProfile === 'tapered-snug') {
            foldMod = (0.5 + 0.5 * Math.cos(TAU * (rugae!.count + 4) * ring.s)) * (0.85 - 0.35 * ring.s);
          }
          r += rugae!.depthMm * foldMod * (1 - ring.stretch[j]!) * 0.5;
          if (typeof rugae!.customReliefMm === 'function') {
            try {
              const extraRelief = rugae!.customReliefMm(ring.s, theta, ring.stretch[j]!);
              if (Number.isFinite(extraRelief)) r += clamp(extraRelief, -6, 6);
            } catch {
              /* isolate custom relief callback */
            }
          }
        }
        // Toroidal radial rim roll / eversion on withdrawal or inward tuck on insertion.
        if (ring.radialRollMm && k <= 3) {
          const rollFactor = k === 0 ? 1 : k === 1 ? 0.62 : k === 2 ? 0.28 : 0.08;
          r = Math.min(ring.maxMm, Math.max(0.4, r + ring.radialRollMm * rollFactor));
        }
        r *= MM;
        const dx = c * ex + s * fx;
        const dy = c * ey + s * fy;
        const dz = c * ez + s * fz;
        const wv = b.rimW[j]! * fade;
        const i = (base + j) * 3;
        const px = Math.fround(cx + dx * r + N.x * wv);
        const py = Math.fround(cy + dy * r + N.y * wv);
        const pz = Math.fround(cz + dz * r + N.z * wv);
        if (k === 0) {
          const o = j * 3;
          if (last[o] !== px || last[o + 1] !== py || last[o + 2] !== pz) changed = true;
          last[o] = px;
          last[o + 1] = py;
          last[o + 2] = pz;
          continue;
        }
        P[i] = px;
        P[i + 1] = py;
        P[i + 2] = pz;
      }
    }
    if (b.apex >= 0) {
      const c = endCenter(e, new THREE.Vector3());
      P[b.apex * 3] = c.x;
      P[b.apex * 3 + 1] = c.y;
      P[b.apex * 3 + 2] = c.z;
    }
    const rimStart = b.start * 3;
    const skirtStart = b.skirtStart * 3;
    const seam = (b.seam ??= {
      rim: new Float32Array(Nr * 3),
      rimNormals: new Float32Array(Nr * 3),
      skirt: new Float32Array(Nr * b.skirtRings * 3),
      skirtNormals: new Float32Array(Nr * b.skirtRings * 3),
    });
    if (changed) {
      // Keep adjacent rim and skirt vertices on their own side of the dividing plane.
      const siblings: { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number; rimLimit: number; skirtLimit: number }[] = [];
      for (const other of ports.values()) {
        if (other === e || other.status !== 'ready' || !other.build) continue;
        const sdx = other.build.origin.x - b.origin.x;
        const sdy = other.build.origin.y - b.origin.y;
        const sdz = other.build.origin.z - b.origin.z;
        const distM = Math.hypot(sdx, sdy, sdz);
        if (distM > 0.008 && distM < 0.085) {
          siblings.push({
            ox: b.origin.x,
            oy: b.origin.y,
            oz: b.origin.z,
            dx: sdx / distM,
            dy: sdy / distM,
            dz: sdz / distM,
            rimLimit: distM * 0.5 - 0.0022,
            skirtLimit: distM * 0.5 - 0.0011,
          });
        }
      }
      if (siblings.length > 0) {
        for (let j = 0; j < Nr; j++) {
          const o = j * 3;
          let rx = last[o]!;
          let ry = last[o + 1]!;
          let rz = last[o + 2]!;
          const restRx = b.rimRest[o]!;
          const restRy = b.rimRest[o + 1]!;
          const restRz = b.rimRest[o + 2]!;
          for (const sib of siblings) {
            const restProj = (restRx - sib.ox) * sib.dx + (restRy - sib.oy) * sib.dy + (restRz - sib.oz) * sib.dz;
            const limit = Math.max(restProj + 0.0004, sib.rimLimit);
            const curProj = (rx - sib.ox) * sib.dx + (ry - sib.oy) * sib.dy + (rz - sib.oz) * sib.dz;
            // Compress the entire facing arc of a small opening when it
            // expands beyond the available space. A pointwise clamp leaves
            // a straight chord and kinks the transition at both ends.
            const reach = e.spec.projectedClearanceMm ? sr[0]!.radius[j]! * MM : 0;
            const bound = reach > limit && curProj > 0 ? Math.min(limit, (curProj * limit) / reach) : limit;
            if (curProj > bound) {
              const excess = curProj - bound;
              rx -= sib.dx * excess;
              ry -= sib.dy * excess;
              rz -= sib.dz * excess;
            }
          }
          last[o] = rx;
          last[o + 1] = ry;
          last[o + 2] = rz;
        }
      }
      // A coarse fitted rim may sample the two sides of a crease in
      // successive sectors. Average only the depth along the normal so
      // the solver retains its radial shape and the channel stays open.
      if (Nr <= 16 && e.spec.projectedClearanceMm && e.spec.canal.modelCenterlineMm) {
        const depth = (b.axialSamples ??= new Float32Array(Nr));
        for (let j = 0; j < Nr; j++) {
          const o = 3 * j;
          depth[j] = last[o]! * N.x + last[o + 1]! * N.y + last[o + 2]! * N.z;
        }
        for (let j = 0; j < Nr; j++) {
          const o = 3 * j;
          const delta = clamp(0.45 * (depth[(j + Nr - 1) % Nr]! + depth[(j + 1) % Nr]! - 2 * depth[j]!), -0.5 * MM, 0.5 * MM);
          last[o] += delta * N.x;
          last[o + 1] += delta * N.y;
          last[o + 2] += delta * N.z;
        }
      }
      P.set(last, b.start * 3);
      // Skirt rings follow the rim's displacement while staying strictly monotonic inside the fixed outer loop.
      for (let m = 0; m < b.skirtRings; m++) {
        for (let j = 0; j < Nr; j++) {
          const t = b.skirtT[m * Nr + j]!;
          // Dense expanding rims follow the wall at the inner edge and
          // settle gently at the stationary skin. A linear falloff can
          // push the outermost row across a neighboring face under load.
          const wgt = 1 - (e.spec.projectedClearanceMm && b.skirtRings >= 3 ? smoothstep(0, 1, t) : t);
          const ri = (b.start + j) * 3;
          const ro = j * 3;
          const o = (m * Nr + j) * 3;
          const i = (b.skirtStart + m * Nr + j) * 3;
          const ux = cosT[j]!,
            vx = sinT[j]!;
          const rxHat = b.U.x * ux + b.V.x * vx;
          const ryHat = b.U.y * ux + b.V.y * vx;
          const rzHat = b.U.z * ux + b.V.z * vx;
          const lx = b.loopRest[ro]!,
            ly = b.loopRest[ro + 1]!,
            lz = b.loopRest[ro + 2]!;
          const px = P[ri]!,
            py = P[ri + 1]!,
            pz = P[ri + 2]!;
          let bx = b.skirtRest[o]! + (px - b.rimRest[ro]!) * wgt;
          let by = b.skirtRest[o + 1]! + (py - b.rimRest[ro + 1]!) * wgt;
          let bz = b.skirtRest[o + 2]! + (pz - b.rimRest[ro + 2]!) * wgt;
          const gapUV = (lx - px) * rxHat + (ly - py) * ryHat + (lz - pz) * rzHat;
          if (gapUV < 0.0012) {
            const crowd01 = clamp((0.0012 - gapUV) / 0.0024, 0, 1);
            const mx = px + (lx - px) * t;
            const my = py + (ly - py) * t;
            const mz = pz + (lz - pz) * t;
            bx = bx + (mx - bx) * crowd01;
            by = by + (my - by) * crowd01;
            bz = bz + (mz - bz) * crowd01;
          }
          for (const sib of siblings) {
            const loopProj = (lx - sib.ox) * sib.dx + (ly - sib.oy) * sib.dy + (lz - sib.oz) * sib.dz;
            const sLimit = Math.max(loopProj, sib.skirtLimit);
            const curProj = (bx - sib.ox) * sib.dx + (by - sib.oy) * sib.dy + (bz - sib.oz) * sib.dz;
            if (curProj > sLimit) {
              const excess = curProj - sLimit;
              bx -= sib.dx * excess;
              by -= sib.dy * excess;
              bz -= sib.dz * excess;
            }
          }
          P[i] = bx;
          P[i + 1] = by;
          P[i + 2] = bz;
        }
      }
      // Tangential Laplacian smoothing on interior skirt rings under high dilation to prevent vertical gluteal/perineal pinch creases.
      if (b.skirtRings >= 2) {
        const tmpRing = new Float32Array(Nr * 3);
        for (let m = 0; m < b.skirtRings - 1; m++) {
          for (let j = 0; j < Nr; j++) {
            const load = smoothstep(2, 9, sr[0]!.radius[j]! - sr[0]!.base[j]!);
            const iC = (b.skirtStart + m * Nr + j) * 3;
            if (load <= 0.01) {
              tmpRing[j * 3] = P[iC]!;
              tmpRing[j * 3 + 1] = P[iC + 1]!;
              tmpRing[j * 3 + 2] = P[iC + 2]!;
              continue;
            }
            const jl = (j - 1 + Nr) % Nr;
            const jr = (j + 1) % Nr;
            const iL = (b.skirtStart + m * Nr + jl) * 3;
            const iR = (b.skirtStart + m * Nr + jr) * 3;
            const alpha = 0.24 * load;
            tmpRing[j * 3] = P[iC]! * (1 - alpha) + 0.5 * (P[iL]! + P[iR]!) * alpha;
            tmpRing[j * 3 + 1] = P[iC + 1]! * (1 - alpha) + 0.5 * (P[iL + 1]! + P[iR + 1]!) * alpha;
            tmpRing[j * 3 + 2] = P[iC + 2]! * (1 - alpha) + 0.5 * (P[iL + 2]! + P[iR + 2]!) * alpha;
          }
          P.set(tmpRing, (b.skirtStart + m * Nr) * 3);
        }
      }
      // Recompute normals for the moving skirt too. Its initial samples were
      // taken on the removed skin, before it was stitched to the rim.
      const ringCount = Nr * (1 + b.skirtRings);
      const rimAcc = new Float32Array(ringCount * 3);
      const t = b.rimTris;
      const refresh = () => {
        rimAcc.fill(0);
        for (let q = 0; q < t.length; q += 3) {
          const a = t[q]!;
          const bb = t[q + 1]!;
          const c = t[q + 2]!;
          const e1x = P[bb * 3]! - P[a * 3]!;
          const e1y = P[bb * 3 + 1]! - P[a * 3 + 1]!;
          const e1z = P[bb * 3 + 2]! - P[a * 3 + 2]!;
          const e2x = P[c * 3]! - P[a * 3]!;
          const e2y = P[c * 3 + 1]! - P[a * 3 + 1]!;
          const e2z = P[c * 3 + 2]! - P[a * 3 + 2]!;
          const nx = e1y * e2z - e1z * e2y;
          const ny = e1z * e2x - e1x * e2z;
          const nz = e1x * e2y - e1y * e2x;
          for (const v of [a, bb, c]) {
            const j = v >= b.skirtStart ? Nr + v - b.skirtStart : v - b.start;
            if (j < 0 || j >= ringCount) continue;
            rimAcc[j * 3] += nx;
            rimAcc[j * 3 + 1] += ny;
            rimAcc[j * 3 + 2] += nz;
          }
        }
        for (let j = 0; j < ringCount; j++) {
          const x = rimAcc[j * 3]!;
          const y = rimAcc[j * 3 + 1]!;
          const z = rimAcc[j * 3 + 2]!;
          const len = Math.hypot(x, y, z);
          if (len < 1e-20) continue;
          const i = (j < Nr ? b.start + j : b.skirtStart + j - Nr) * 3;
          Nn[i] = x / len;
          Nn[i + 1] = y / len;
          Nn[i + 2] = z / len;
        }
      };
      refresh();
      // Tension and external contacts can pull the first skin rows back through
      // a dilated opening. Preserve a fraction of their remaining radial space.
      if (e.spec.skirtRadiusMm && b.skirtRings) {
        const reserve = b.skirtRadiusMm;
        b.guardSkirt = () => {
          let shifted = false;
          for (let j = 0; j < Nr; j++) {
            const u = cosT[j]!,
              v = sinT[j]!;
            const x = b.U.x * u + b.V.x * v,
              y = b.U.y * u + b.V.y * v,
              z = b.U.z * u + b.V.z * v;
            const rim = (b.start + j) * 3;
            // Skin contacts are additive to the solver. At closure the arc
            // between samples can be much shorter than a lingering contact.
            // Bound the extra motion by local spacing to preserve angular order.
            const o = 3 * j;
            const shiftX = P[rim]! - seam.rim[o]!,
              shiftY = P[rim + 1]! - seam.rim[o + 1]!,
              shiftZ = P[rim + 2]! - seam.rim[o + 2]!;
            const delta = Math.hypot(shiftX, shiftY, shiftZ);
            const limit = (0.25 * TAU * sr[0]!.radius[j]! * MM) / Nr;
            if (delta > limit) {
              const scale = limit / delta;
              P[rim] = seam.rim[o]! + shiftX * scale;
              P[rim + 1] = seam.rim[o + 1]! + shiftY * scale;
              P[rim + 2] = seam.rim[o + 2]! + shiftZ * scale;
              shifted = true;
            }
            const space = Math.max(1.2, reserve - sr[0]!.radius[j]!) * MM;
            const ro = j * 3;
            const lx = b.loopRest[ro]!,
              ly = b.loopRest[ro + 1]!,
              lz = b.loopRest[ro + 2]!;
            const maxLoopRadial = Math.max(0.0004, (lx - P[rim]!) * x + (ly - P[rim + 1]!) * y + (lz - P[rim + 2]!) * z);
            for (let m = 0; m < b.skirtRings; m++) {
              const i = (b.skirtStart + m * Nr + j) * 3;
              const dx = P[i]! - P[rim]!,
                dy = P[i + 1]! - P[rim + 1]!,
                dz = P[i + 2]! - P[rim + 2]!;
              const radDist = x * dx + y * dy + z * dz;
              const desiredRad = Math.min(b.skirtT[m * Nr + j]! * space, maxLoopRadial * b.skirtT[m * Nr + j]!);
              const push = desiredRad - radDist;
              // A deep crease can tuck under the rim when the wall dilates.
              // Ease it toward the tangent plane only under stretch without lifting past outer loop sliver bounds.
              const w = 1 - b.skirtT[m * Nr + j]!;
              const load = smoothstep(1, 8, sr[0]!.radius[j]! - sr[0]!.base[j]!);
              const depth = dx * N.x + dy * N.y + dz * N.z;
              const lift = Math.max(0, -depth + 0.0018 * w) * load;
              if (push <= 0 && !lift) continue;
              P[i] += Math.max(0, push) * x + lift * N.x;
              P[i + 1] += Math.max(0, push) * y + lift * N.y;
              P[i + 2] += Math.max(0, push) * z + lift * N.z;
              for (const sib of siblings) {
                const loopProj = (lx - sib.ox) * sib.dx + (ly - sib.oy) * sib.dy + (lz - sib.oz) * sib.dz;
                const sLimit = Math.max(loopProj, sib.skirtLimit);
                const curProj = (P[i]! - sib.ox) * sib.dx + (P[i + 1]! - sib.oy) * sib.dy + (P[i + 2]! - sib.oz) * sib.dz;
                if (curProj > sLimit) {
                  const excess = curProj - sLimit;
                  P[i] -= sib.dx * excess;
                  P[i + 1] -= sib.dy * excess;
                  P[i + 2] -= sib.dz * excess;
                }
              }
              shifted = true;
            }
          }
          if (shifted) refresh();
        };
      }
      // The outer skin stays pinned. Slide the rim only in depth, preserving
      // the solver's aperture in the tangent plane. The skirt may move freely.
      b.repairSeam = () =>
        repairFoldedFaces(P, t, Nn, refresh, undefined, (i, g) => {
          if (i < b.start) g.setScalar(0);
          else if (i < b.skirtStart) g.projectOnVector(N);
        });
      b.repairSeam();
      seam.rim.set(P.subarray(rimStart, rimStart + seam.rim.length));
      seam.rimNormals.set(Nn.subarray(rimStart, rimStart + seam.rim.length));
      seam.skirt.set(P.subarray(skirtStart, skirtStart + seam.skirt.length));
      seam.skirtNormals.set(Nn.subarray(skirtStart, skirtStart + seam.skirt.length));
    } else {
      // Contacts apply offsets on top of the solver result. Restore that
      // result every frame so displacement cannot accumulate on a stationary rim.
      P.set(seam.rim, rimStart);
      Nn.set(seam.rimNormals, rimStart);
      P.set(seam.skirt, skirtStart);
      Nn.set(seam.skirtNormals, skirtStart);
    }
    // A fitted entrance can slope steeply across a shared surface. Carry
    // its displacement into the first section of an authored path. Dropping
    // the offset after two samples lets the wall double back through the
    // surface as detail increases. Apply a displacement to the live rows so
    // each retains its own contact response, relief and axial motion.
    const clearance = e.spec.projectedClearanceMm;
    if (clearance && e.spec.canal.modelCenterlineMm) {
      for (let k = 1; k < R; k++) {
        const depth = sr[k]!.s * e.solver.lengthMm;
        const blend = 1 - smoothstep(0, 2.6 * clearance, depth);
        if (blend <= 0) break;
        const fade = Math.max(0, 1 - k / 2);
        for (let j = 0; j < Nr; j++) {
          const idx = (b.start + k * Nr + j) * 3;
          const rim = (b.start + j) * 3;
          const r = sr[0]!.radius[j]! * MM;
          const lift = b.rimW[j]! * fade;
          const u = r * cosT[j]!,
            v = r * sinT[j]!;
          for (let c = 0; c < 3; c++) {
            const projected = b.origin.getComponent(c) + u * b.e1[k * 3 + c]! + v * b.e2[k * 3 + c]! + N.getComponent(c) * lift;
            P[idx + c]! += (P[rim + c]! - projected) * blend;
          }
        }
      }
    }
    refreshWallNormals(e, P, Nn);
    // Upload only this port's range. If nothing has rendered for a while, fall back to one full upload.
    if (posAttr.updateRanges.length > 64) posAttr.clearUpdateRanges();
    if (nrmAttr.updateRanges.length > 64) nrmAttr.clearUpdateRanges();
    posAttr.addUpdateRange(b.start * 3, b.count * 3);
    nrmAttr.addUpdateRange(b.start * 3, b.count * 3);
    posAttr.needsUpdate = true;
    nrmAttr.needsUpdate = true;
    if (!e.interiorVisible || !e.plugMesh) syncPlugGeometry(e);
    if (!changed && !e.interiorVisible && e.solver.metrics.contacts.length === 0 && (e.tone.open01 ?? 0) <= 0.02) {
      b.restSynced = true;
      e.needsWakeSync = false;
    } else if (changed || e.interiorVisible) {
      b.restSynced = false;
      repairDirty = true;
      e.needsWakeSync = false;
    }
  };

  // A cut between two existing openings can consume part of both skirts.
  // Neither independent repair can move a corner owned by its neighbor.
  // Assemble only the shared patch on rebuild and solve it after both sides.
  let repairBridge: (() => void) | undefined;
  const bridgeRepair = () => {
    const entries = [...ports.values()].filter((e) => e.build);
    const patch = new Set<PortBuild>();
    for (const entry of entries) {
      const adjacent = entries.filter((e) => e.build?.neighbors?.includes(entry));
      if (adjacent.length < 2) continue;
      patch.add(entry.build!);
      for (const other of adjacent) patch.add(other.build!);
    }
    if (!patch.size) return;
    // A third cut can share the opposite side of the same skirt.
    // Include that seam before collecting the moving vertices.
    for (const other of entries) {
      if (other.build!.radial > 16 || !patch.has(other.build!)) continue;
      for (const neighbor of other.build!.neighbors ?? []) patch.add(neighbor.build!);
    }
    const index = Uint32Array.from([...patch].flatMap((b) => Array.from(b.rimTris)));
    // The two cuts can share skin rows. Each per-port solver knows
    // only one edge of that strip, so the independent solutions can
    // fold over one another. Redistribute the shared rows as a
    // membrane with the actual rims and unaffected skin as fixed edges.
    const owner = new Map<number, PortBuild>();
    for (const part of patch) {
      for (let v = part.skirtStart; v < part.skirtStart + part.radial * part.skirtRings; v++) owner.set(v, part);
    }
    const boundary = new Set<number>();
    const links = new Map<number, Set<number>>();
    for (let i = 0; i < index.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const v = index[i + j]!;
        if (!owner.has(v)) continue;
        if (!links.has(v)) links.set(v, new Set());
        for (let k = 1; k < 3; k++) {
          const u = index[i + ((j + k) % 3)]!;
          links.get(v)!.add(u);
          if (owner.has(u) && owner.get(u) !== owner.get(v)!) boundary.add(v);
        }
      }
    }
    const nodes = [...links]
      .filter(([v, ns]) => boundary.has(v) || [...ns].some((u) => boundary.has(u)))
      .map(([v, ns]) => ({
        offset: v * 3,
        neighbors: Uint32Array.from(ns, (u) => 3 * u),
        weight: boundary.has(v) ? 0.5 : 0.18,
      }));
    const guards = entries.filter((e) => e.spec.projectedClearanceMm && patch.has(e.build!)).map((e) => e.build!);
    const radial = new THREE.Vector3();
    const shift = new Float32Array(nodes.length * 3);
    const p = geometry.getAttribute('position').array as Float32Array;
    const n = geometry.getAttribute('normal').array as Float32Array;
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      c = new THREE.Vector3();
    const refresh = () => {
      for (const v of owner.keys()) n.fill(0, v * 3, v * 3 + 3);
      for (let i = 0; i < index.length; i += 3) {
        a.fromArray(p, index[i]! * 3);
        b.fromArray(p, index[i + 1]! * 3).sub(a);
        c.fromArray(p, index[i + 2]! * 3).sub(a);
        b.cross(c);
        for (let j = 0; j < 3; j++) {
          const v = index[i + j]!;
          if (owner.has(v))
            a.fromArray(n, v * 3)
              .add(b)
              .toArray(n, v * 3);
        }
      }
      for (const v of owner.keys())
        a.fromArray(n, v * 3)
          .normalize()
          .toArray(n, v * 3);
    };
    return () => {
      for (let pass = 0; pass < 5; pass++) {
        for (let j = 0; j < nodes.length; j++) {
          const { offset, neighbors, weight } = nodes[j]!;
          a.setScalar(0);
          for (const o of neighbors) a.add(b.fromArray(p, o));
          a.multiplyScalar(1 / neighbors.length)
            .sub(b.fromArray(p, offset))
            .multiplyScalar(weight);
          // Follow the curvature without reducing the projected space
          // reserved for an adjacent moving opening.
          for (const port of guards) {
            radial.subVectors(b, port.origin);
            radial.addScaledVector(port.N, -radial.dot(port.N));
            if (port.radial <= 16 && radial.length() > port.skirtRadiusMm * MM) continue;
            radial.normalize();
            a.addScaledVector(radial, -a.dot(radial));
          }
          a.toArray(shift, 3 * j);
        }
        for (let j = 0; j < nodes.length; j++) {
          const o = nodes[j]!.offset;
          a.fromArray(p, o)
            .add(b.fromArray(shift, 3 * j))
            .toArray(p, o);
        }
      }
      refresh();
      // Coupled rows may share only one movable corner. Allow the same
      // convergence budget as a welded patch while keeping each step bounded.
      repairFoldedFaces(
        p,
        index,
        n,
        refresh,
        undefined,
        (v, g) => {
          if (!owner.has(v)) g.setScalar(0);
        },
        undefined,
        0.025,
        24,
      );
    };
  };

  let support: ReturnType<typeof createHipSupport>;
  const offRebuild = regions.onRebuild(() => {
    repairDirty = true;
    support?.dispose();
    support = undefined;
    repairBridge = bridgeRepair();
    // One normalized byte per vertex. The moving wall keeps the same
    // parameterization through contact and independent paint updates.
    let depth: Uint8Array | undefined;
    for (const entry of ports.values()) {
      const b = entry.build;
      if (!b) continue;
      depth ??= new Uint8Array(geometry.getAttribute('position').count);
      for (let k = 1; k < b.rings; k++) {
        const first = b.start + k * b.radial;
        depth.fill(Math.round((255 * k) / (b.rings - 1)), first, first + b.radial);
      }
      if (b.apex >= 0) depth[b.apex] = 255;
    }
    if (depth) geometry.setAttribute('portDepth', new THREE.BufferAttribute(depth, 1, true));
    else geometry.deleteAttribute('portDepth');
    if (opts.thighs) {
      const zones: HipSupportZone[] = [];
      for (const e of ports.values()) {
        const r = e.spec.hipSupportMm;
        if (e.build && r && [r.x, r.y, r.z].every((n) => Number.isFinite(n) && n > 0)) {
          const more = e.spec.hipInwardSupportMm;
          const inwardRadiusMm = more && [more.x, more.y, more.z].every((n) => Number.isFinite(n) && n > 0) ? more : undefined;
          const front = e.spec.hipFrontSupportMm;
          const frontRadiusMm = front && [front.x, front.y, front.z].every((n) => Number.isFinite(n) && n > 0) ? front : undefined;
          zones.push({
            center: e.build.origin,
            radiusMm: r,
            inwardRadiusMm,
            frontRadiusMm,
            springShare: e.spec.hipSpringShare,
            bandsMm: e.spec.hipSupportBandsMm,
            inwardHold: e.spec.hipInwardHold,
            spreadHold: e.spec.hipSpreadHold,
          });
        }
      }
      if (zones.length) support = createHipSupport(geometry, regions.basePositions(), zones, { hips: opts.hipsBoneIndex, ...opts.thighs });
    }
    for (const e of ports.values()) {
      if (!e.build) continue;
      e.needsWakeSync = true;
      writeVertices(e);
      if (e.spec.endStructure && !e.end) {
        try {
          const b = e.build;
          const endPos = endCenter(e, new THREE.Vector3());
          const r = e.spec.canal.restRadiusMm(1);
          e.end = e.spec.endStructure({
            THREE,
            portId: e.spec.id,
            frame: { position: endPos, axis: new THREE.Vector3().fromArray(b.tan, (b.rings - 1) * 3), up: b.V.clone() },
            radiusMm: { a: r.a, b: r.b },
            hipsBoneIndex: opts.hipsBoneIndex,
          });
        } catch {
          e.end = null;
        }
      }
      updatePortVisibility(e, 0, true);
    }
    syncCavityUniforms();
  });

  const solveEntry = (e: PortEntry, dt: number): Rig3DPortMetrics => {
    e.solved = true;
    const all: Rig3DPortContact[] = [];
    for (const list of e.channels.values()) for (const c of list) all.push(c);
    solvePortRings(e.spec, all, e.solver, dt, e.tone);
    updatePortVisibility(e, dt, false);
    const b = e.build;
    if (b && e.spec.canal.bendMm) {
      let u = 0,
        v = 0;
      try {
        const delta = e.spec.canal.bendMm();
        if (Number.isFinite(delta.u) && Number.isFinite(delta.v)) {
          const bendFactor = e.tone.elasticStretchMode === 'extended' ? 0.32 : 0.15;
          const weight = Math.min(1, (e.spec.canal.lengthMm * bendFactor) / Math.max(0.001, Math.hypot(delta.u, delta.v)));
          u = weight * delta.u;
          v = weight * delta.v;
        }
      } catch {
        /* A missing pose returns to rest. */
      }
      if (u !== b.bendU || v !== b.bendV) {
        b.bendU = u;
        b.bendV = v;
        ringFrames(e.spec, b.rings, b.U, b.V, b.N, b);
      }
    }
    writeVertices(e);
    syncCavityUniforms();
    if (e.end?.update && e.interiorVisible) {
      try {
        e.end.update(e.solver.metrics, endCenter(e, new THREE.Vector3()));
      } catch {
        /* isolate add-on end structures */
      }
    }
    return e.solver.metrics;
  };

  const makeHandle = (e: PortEntry): Rig3DPortHandle => ({
    id: e.spec.id,
    spec: e.spec,
    adultOnly: !!e.spec.adultOnly,
    get status() {
      return e.status;
    },
    setContacts(contacts, channel = 'default') {
      e.channels.set(channel, filterPortContacts(contacts, allowAdult));
    },
    getContacts: () => [...e.channels.values()].flat(),
    setTone(tone) {
      e.tone = { ...e.tone, ...tone };
    },
    solve: (dt) => solveEntry(e, dt),
    getMetrics: () => e.solver.metrics,
    getRings: () => e.solver.rings,
    refreshSections: () => refreshPortSections(e.spec, e.solver),
    socketLocal(boneInverse) {
      const b = e.build;
      const position = b ? b.origin.clone() : new THREE.Vector3();
      const axis = b ? new THREE.Vector3(-b.tan[0]!, -b.tan[1]!, -b.tan[2]!) : new THREE.Vector3(0, 0, 1);
      if (axis.lengthSq() > 1e-6) axis.normalize();
      else if (b) axis.copy(b.N);
      const up = b ? b.V.clone() : new THREE.Vector3(0, 1, 0);
      up.addScaledVector(axis, -up.dot(axis));
      if (up.lengthSq() > 1e-6) up.normalize();
      else up.set(0, 1, 0);
      if (boneInverse) {
        position.applyMatrix4(boneInverse);
        axis.transformDirection(boneInverse).normalize();
        up.transformDirection(boneInverse).normalize();
      }
      return { position, axis, up };
    },
    centerAtLocal: (s, boneInverse, out = new THREE.Vector3()) => {
      centerAtS(e, s, out);
      if (boneInverse) out.applyMatrix4(boneInverse);
      return out;
    },
    canalLengthMm: () => e.solver.lengthMm,
    vertexRange: () =>
      e.build
        ? { start: e.build.start, count: e.build.count, rings: e.build.rings, radial: e.build.radial, skirt: e.build.skirtRings }
        : { start: 0, count: 0, rings: 0, radial: 0, skirt: 0 },
    centerAt: (s, out = new THREE.Vector3()) => centerAtS(e, s, out),
    frameAt: (s) => frameAtS(e, s),
    frameAtLocal: (s, boneInverse) => {
      const f = frameAtS(e, s);
      if (boneInverse) {
        f.position.applyMatrix4(boneInverse);
        f.axis.transformDirection(boneInverse).normalize();
        f.up.transformDirection(boneInverse).normalize();
        f.right.transformDirection(boneInverse).normalize();
      }
      return f;
    },
    surfaceFrameAtLocal: (boneInverse) => {
      const b = e.build;
      const position = new THREE.Vector3();
      const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (b && posAttr && b.start + b.radial <= posAttr.count && b.radial > 0) {
        for (let j = 0; j < b.radial; j++) {
          const i = b.start + j;
          position.x += posAttr.getX(i);
          position.y += posAttr.getY(i);
          position.z += posAttr.getZ(i);
        }
        position.multiplyScalar(1 / b.radial);
      } else {
        centerAtS(e, 0, position);
      }
      const axis = b ? b.N.clone().normalize() : new THREE.Vector3(0, 0, 1);
      const right = b ? b.U.clone().normalize() : new THREE.Vector3(1, 0, 0);
      right.addScaledVector(axis, -right.dot(axis)).normalize();
      const up = b ? b.V.clone().normalize() : new THREE.Vector3(0, 1, 0);
      up.addScaledVector(axis, -up.dot(axis)).addScaledVector(right, -up.dot(right)).normalize();
      if (new THREE.Vector3().crossVectors(right, up).dot(axis) < 0) right.negate();
      if (boneInverse) {
        position.applyMatrix4(boneInverse);
        axis.transformDirection(boneInverse).normalize();
        right.transformDirection(boneInverse).normalize();
        up.transformDirection(boneInverse).normalize();
      }
      return { position, axis, up, right };
    },
    dispose: () => {
      if (ports.get(e.spec.id) === e) system.unregister(e.spec.id);
    },
  });

  const system: TorsoPortSystem = {
    register(spec) {
      if (!spec?.id || !spec.regionId) throw new Error('A port needs an id and a regionId');
      ports.get(spec.id)?.handle.dispose();
      const entry = {
        spec,
        build: null,
        status: 'pending',
        solver: createPortSolverState(spec, rings, radial, spec.id),
        channels: new Map(),
        tone: { wetness01: clamp(spec.materials?.wetness ?? 0.4, 0, 1) },
        solved: false,
        end: null,
        interiorVisible: false,
        closedHoldSec: 1,
        needsWakeSync: true,
      } as unknown as PortEntry;
      entry.handle = makeHandle(entry);
      ports.set(spec.id, entry);
      ensureStage();
      regions.invalidate();
      return entry.handle;
    },
    unregister(id) {
      const e = ports.get(id);
      if (!e) return false;
      if (e.spec.hipSupportMm) {
        support?.dispose();
        support = undefined;
      }
      ports.delete(id);
      e.status = 'disposed';
      try {
        disposePlug(e);
        e.end?.dispose?.();
      } catch {
        /* ignore */
      }
      regions.invalidate();
      return true;
    },
    get: (id) => ports.get(id)?.handle,
    list: () => [...ports.values()].map((e) => e.handle),
    setTessellation(r, n) {
      const nr = Math.max(3, Math.floor(r));
      const nn = Math.max(8, Math.floor(n));
      if (nr === rings && nn === radial) return;
      rings = nr;
      radial = nn;
      if (ports.size) regions.invalidate();
    },
    setInspectionState(nextOpts) {
      if (nextOpts.xray !== undefined) inspectState.xray = !!nextOpts.xray;
      if (nextOpts.cutaway !== undefined) inspectState.cutaway = !!nextOpts.cutaway;
      if (nextOpts.interiorPortId !== undefined) inspectState.interiorPortId = nextOpts.interiorPortId ?? null;
      if (nextOpts.continuationId !== undefined) inspectState.continuationId = nextOpts.continuationId;
      if (nextOpts.probeLight !== undefined) inspectState.probeLight = !!nextOpts.probeLight;
      for (const e of ports.values()) {
        if (e.status !== 'ready' || !e.build) continue;
        const wasVisible = e.interiorVisible;
        updatePortVisibility(e, 0, true);
        if (!wasVisible && e.interiorVisible) writeVertices(e);
      }
      syncCavityUniforms();
    },
    getCullingStats() {
      let totalPorts = 0;
      let activeCanals = 0;
      let culledCanals = 0;
      let savedTriangles = 0;
      for (const e of ports.values()) {
        if (e.status !== 'ready' || !e.build) continue;
        totalPorts++;
        if (e.interiorVisible) {
          activeCanals++;
        } else {
          culledCanals++;
          savedTriangles += Math.max(0, Math.floor((e.build.fullTriIndexCount - e.build.shallowTriIndexCount) / 3));
        }
      }
      return { totalPorts, activeCanals, culledCanals, savedTriangles };
    },
    afterContacts(signals, contactsDirty = true) {
      if (signals) support?.update(signals);
      // Rim tension and contact normals can turn the last row of triangles
      // inside out after the port solver has cached its uncompressed surface.
      // Repair only the live buffer. The cache remains the next frame's baseline.
      if (repairDirty || contactsDirty) {
        repairDirty = false;
        for (const e of ports.values()) {
          e.build?.guardSkirt?.();
          e.build?.repairSeam?.();
          if (e.build) e.spec.afterContacts?.();
        }
        repairBridge?.();
      } else {
        for (const e of ports.values()) {
          if (e.build) e.spec.afterContacts?.();
        }
      }
    },
    invalidateRims() {
      repairDirty = true;
      for (const e of ports.values())
        if (e.build) {
          e.build.lastRim = undefined;
          e.build.restSynced = false;
        }
    },
    update(dt) {
      for (const e of ports.values()) {
        if (e.build && !e.solved) solveEntry(e, dt);
        e.solved = false;
      }
      for (const e of ports.values()) {
        if (!e.build?.neighbors?.length || !e.interiorVisible) continue;
        for (const n of e.build.neighbors) if (n.build) separateWalls(e, n);
      }
    },
    dispose() {
      for (const id of [...ports.keys()]) system.unregister(id);
      for (const m of plugMatsByHex.values()) m.dispose();
      plugMatsByHex.clear();
      offStage?.();
      offStage = null;
      offHints();
      offRebuild();
    },
  };
  return system;
}

/** The mucosa material for canal triangles (group 1 of torso_skin): wet, smooth, tinted per vertex by regionTint. */
export function createPortCanalMaterial(opts: { wetness?: number } = {}): THREE.MeshPhysicalMaterial {
  const wet = clamp(opts.wetness ?? 0.5, 0, 1);
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.5 - wet * 0.2,
    metalness: 0,
    clearcoat: 0.1 + wet * 0.3,
    clearcoatRoughness: 0.3 - wet * 0.12,
  });
  mat.name = 'port_canal_mucosa';
  mat.userData.inspectionRole = 'canal';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 regionTint;\nvarying vec4 vPortTint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPortTint = regionTint;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vPortTint;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), vPortTint.rgb, clamp(1.0 - vPortTint.w, 0.0, 1.0));',
      );
  };
  mat.customProgramCacheKey = () => 'port-canal-v1';
  return mat;
}

/** Set the canal material's wetness (0..1) without rebuilding the shader. */
export function setPortCanalWetness(mat: THREE.MeshPhysicalMaterial, wetness01: number): void {
  const wet = clamp(wetness01, 0, 1);
  mat.roughness = 0.5 - wet * 0.2;
  mat.clearcoat = 0.1 + wet * 0.3;
  mat.clearcoatRoughness = 0.3 - wet * 0.12;
}

// ---------------------------------------------------------------------------------------------------------------
// The mouth as a port: same contact API, driven over the existing continuous oral cavity, no mesh rebuild.

export interface OralPortPose {
  /** 0..1 jaw opening the contacts need. */
  jawOpen: number;
  /** 0..1 lip aperture. */
  lipOpen: number;
  /** 0..1 sideways lip stretch (corner pulls). */
  lipStretch: number;
  /** True while any contact is present. */
  engaged: boolean;
}

export interface OralPortAdapter extends Rig3DPortBinding {
  oralPose: () => OralPortPose;
}

export function createOralPortAdapter(opts: {
  id?: string;
  /** Lip width at rest and the closed lip gap (mm). */
  restWidthMm?: number;
  restHeightMm?: number;
  /** Largest opening radius (mm). */
  maxRadiusMm?: number;
  /** How deep the cavity is before the throat limit (mm). */
  depthMm?: number;
  maxLengthMm?: number;
  rings?: number;
  tissue?: Partial<Rig3DPortTissue>;
  socket: () => Rig3DOrificeSocket;
  allowAdult?: boolean;
}): OralPortAdapter {
  const maxR = opts.maxRadiusMm ?? 29;
  const restW = opts.restWidthMm ?? 48;
  const restH = opts.restHeightMm ?? 2;
  const spec: Rig3DPortSolverSpec = {
    rim: { restWidthMm: restW, restHeightMm: restH, shape: 'slit' },
    canal: {
      lengthMm: opts.depthMm ?? 145,
      maxLengthMm: opts.maxLengthMm ?? 260,
      restRadiusMm: (s) => ({ a: restW / 2 - s * (restW / 2 - 12), b: restH / 2 + s * 10 }),
      maxRadiusMm: (s) => (s < 0.2 ? maxR : maxR * 0.8),
    },
    tissue: { elasticity: 0.82, restingTone: 0.2, damping: 0.3, recoverySec: 0.6, friction: 0.35, ...(opts.tissue ?? {}) },
  };
  const binding = createSurfaceBinding({ ...opts, id: opts.id ?? 'mouth', spec, rings: opts.rings ?? 12 });
  return {
    ...binding,
    oralPose() {
      const m = binding.getMetrics();
      const h = m.apertureMm.h;
      const lipRange = 14;
      return {
        lipOpen: clamp((h - restH) / lipRange, 0, 1),
        jawOpen: clamp((h - restH - 4) / (2 * maxR - restH - 4), 0, 1),
        lipStretch: clamp((m.apertureMm.w - restW) / Math.max(1, 2 * maxR - restW), 0, 1),
        engaged: binding.getContacts().length > 0,
      };
    },
  };
}

/** Solver for an existing continuous mesh. The caller owns the mesh and samples its rings. */
export function createSurfaceBinding(opts: {
  id: string;
  spec: Rig3DPortSolverSpec;
  socket: () => Rig3DOrificeSocket;
  rings?: number;
  radial?: number;
  adultOnly?: boolean;
  allowAdult?: boolean;
}): Rig3DPortBinding {
  const spec = opts.spec;
  const allowAdult = opts.allowAdult ?? false;
  const solver = createPortSolverState(spec, opts.rings ?? 6, opts.radial ?? 24, opts.id);
  const channels = new Map<string, Rig3DPortContact[]>();
  let tone: Rig3DPortSolverInput = { openGain: 0.95 };
  const contacts = () => [...channels.values()].flat();
  return {
    id: opts.id,
    adultOnly: opts.adultOnly ?? false,
    status: 'ready' as const,
    setContacts(list, channel = 'default') {
      channels.set(channel, filterPortContacts(list, allowAdult));
    },
    getContacts: contacts,
    setTone(t) {
      tone = { ...tone, ...t };
    },
    solve(dt) {
      solvePortRings(spec, contacts(), solver, dt, tone);
      return solver.metrics;
    },
    getMetrics: () => solver.metrics,
    getRings: () => solver.rings,
    refreshSections: () => refreshPortSections(spec, solver),
    socketLocal(boneInverse) {
      const s = opts.socket();
      const out = { position: s.position.clone(), axis: s.axis.clone(), up: s.up.clone() };
      if (boneInverse) {
        out.position.applyMatrix4(boneInverse);
        out.axis.transformDirection(boneInverse);
        out.up.transformDirection(boneInverse);
      }
      return out;
    },
  };
}
