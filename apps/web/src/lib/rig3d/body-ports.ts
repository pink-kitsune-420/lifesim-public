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
  dispose?: () => void;
}

export interface Rig3DPortSpec extends Rig3DPortSolverSpec {
  /** 'oral' | add-on ids | custom. */
  id: string;
  label?: string;
  /** Surface region the rim is cut into. */
  regionId: string;
  adultOnly?: boolean;
  /** Shift of the opening from the region centre, in the region's tangent frame (mm). */
  offsetMm?: { u?: number; v?: number };
  /** Minimum radius in mm reserved for the moving skin around a small but extensible opening. */
  skirtRadiusMm?: number;
  /** Optional smaller skin reserve to try once when the preferred cut has no valid closed loop. */
  fallbackSkirtRadiusMm?: number;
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
    /** Pose-dependent end displacement in tangent millimetres. The rim stays welded. */
    bendMm?: () => { u: number; v: number };
    rugae?: { count: number; depthMm: number };
    /** Close the canal end with a vault. Otherwise the end stays open for an end structure. */
    closedEnd?: boolean;
  };
  tissue: Rig3DPortTissue;
  /** Sample the deformed rim after contact repair, before dependent appendages are evaluated. */
  afterContacts?: () => void;
  /** Optional closed structure at the canal end (e.g. an add-on's internal organ), skinned to the same bones. */
  endStructure?: (ctx: PortEndCtx) => PortEndInstance;
  materials?: { rimHex?: string; canalHex?: string; deepHex?: string; wetness?: number };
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
  /** Rest rim positions (m), 3 per sample. */
  rimRest: Float32Array;
  lastRim?: Float32Array;
  repairSeam?: () => void;
  guardSkirt?: () => void;
  seam?: { rim: Float32Array; rimNormals: Float32Array; skirt: Float32Array; skirtNormals: Float32Array };
  /** Skirt rings between the rim and the cut loop: first vertex, ring count, blend per ring, rest positions. */
  skirtStart: number;
  skirtRings: number;
  skirtRadiusMm: number;
  skirtT: Float32Array;
  skirtRest: Float32Array;
}

function ringFrames(spec: Rig3DPortSpec, R: number, U: THREE.Vector3, V: THREE.Vector3, N: THREE.Vector3, live?: PortBuild) {
  const L = Math.max(1, spec.canal.lengthMm);
  const cl = (s: number, out: THREE.Vector3) => {
    let p: THREE.Vector3 | undefined;
    try {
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
    x.toArray(e1, k * 3);
    y.toArray(e2, k * 3);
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
  // Candidates: the region's triangles plus two rings of neighbouring skin, so a coarse mesh (low detail presets)
  // still leaves room around the opening for the repair loop.
  {
    const wantW = new Uint8Array(vc);
    for (let ring = 0; ring <= 2; ring++) {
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
  const margin = Math.max(3, edgeMm);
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
            // Monotonised cumulative angle, rescaled to exactly one turn.
            const a0 = Math.atan2(fv[L[0]!]!, fu[L[0]!]!);
            const steps: number[] = [0];
            let cum = 0;
            for (let i = 1; i <= L.length; i++) {
              let d = Math.atan2(fv[L[i % L.length]!]!, fu[L[i % L.length]!]!) - Math.atan2(fv[L[i - 1]!]!, fu[L[i - 1]!]!);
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
  hipsBone: number,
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
  const frame = surfaceFrame(snapped.origin, snapped.normal);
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
  const attempt = (radius: number) => cutOpening(edit, region, origin, U, V, N, Math.max(ra, radius), Math.max(rb, radius));
  let reserve = clamp(spec.skirtRadiusMm ?? 3, 3, 25);
  let cut = attempt(reserve);
  const fallback = spec.fallbackSkirtRadiusMm;
  if (!cut && fallback !== undefined && fallback >= 3 && fallback < reserve) {
    reserve = fallback;
    cut = attempt(reserve);
  }
  if (!cut) return { build: null, status: 'cut-failed' };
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
    if (rimColor) edit.setTint(vi, rimColor.r, rimColor.g, rimColor.b, 0.85);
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
  // Canal rings 1..R-1, skinned from the rim weights toward the hips.
  const hipsSkin = { indices: [hipsBone, 0, 0, 0], weights: [1, 0, 0, 0] };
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
      const vi = edit.appendVertex(rimSrc[j]!, { position: pos, normal: nrm, uv: rimUv[j], skin: blendSkin(rimSkin[j]!, hipsSkin, blend) });
      tmpColor.copy(canalColor).lerp(deepColor, s);
      edit.setTint(vi, tmpColor.r, tmpColor.g, tmpColor.b, 1);
    }
  }
  let apex = -1;
  const endTan = new THREE.Vector3().fromArray(tan, (R - 1) * 3);
  if (spec.canal.closedEnd) {
    pos.fromArray(center, (R - 1) * 3).add(origin);
    apex = edit.appendVertex(rimSrc[0]!, { position: pos, normal: endTan.clone().negate(), uv: rimUv[0], skin: hipsSkin });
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
  const gaps = loopPts.map((lp, j) => {
    gp.copy(lp.p).sub(origin);
    return Math.hypot(gp.dot(U) - planarRim(j)[0], gp.dot(V) - planarRim(j)[1]);
  });
  const medianGap = [...gaps].sort((x, y) => x - y)[Math.floor(Nr / 2)]!;
  // Match the radial spacing of a wide skirt to its coarse circumference.
  // This keeps the cut in budget without dropping wall rings or the seam.
  const maxRows = spec.skirtRadiusMm && Nr <= 16 ? 1 : 3;
  const K = Math.max(0, Math.min(maxRows, Math.round(medianGap / (4 * MM)) - 1));
  const skirtStart = edit.vertexCount;
  const skirtT = new Float32Array(K);
  const skirtRest = new Float32Array(K * Nr * 3);
  const prevH = Array.from(rimW);
  for (let m = 1; m <= K; m++) {
    const t = m / (K + 1);
    skirtT[m - 1] = t;
    for (let j = 0; j < Nr; j++) {
      const lp = loopPts[j]!;
      gp.copy(lp.p).sub(origin);
      const [rxp, ryp] = planarRim(j);
      const x = rxp + (gp.dot(U) - rxp) * t;
      const y = ryp + (gp.dot(V) - ryp) * t;
      const smp = sampleSkin(x, y, prevH[j]! + (gp.dot(N) - prevH[j]!) * (1 / (K + 2 - m)));
      if (smp) {
        const at = sampleAttrs(smp);
        prevH[j] = smp.h;
        edit.appendVertex(at.src, { position: at.position, normal: at.normal, uv: at.uv, skin: at.skin });
        pos.copy(at.position);
      } else {
        pos.fromArray(rimRest, j * 3).lerp(lp.p, t);
        const uvA = edit.uv(lp.ia);
        const uvB = edit.uv(lp.ib);
        const uvL: [number, number] = [uvA[0] + (uvB[0] - uvA[0]) * lp.t, uvA[1] + (uvB[1] - uvA[1]) * lp.t];
        const uvR = rimUv[j]!;
        edit.appendVertex(lp.ia, {
          position: pos,
          normal: N,
          uv: [uvR[0] + (uvL[0] - uvR[0]) * t, uvR[1] + (uvL[1] - uvR[1]) * t],
          skin: blendSkin(rimSkin[j]!, blendSkin(edit.skin(lp.ia), edit.skin(lp.ib), lp.t), t),
        });
      }
      const o = ((m - 1) * Nr + j) * 3;
      skirtRest[o] = pos.x;
      skirtRest[o + 1] = pos.y;
      skirtRest[o + 2] = pos.z;
    }
  }
  const skirtVert = (m: number, j: number) => (m === 0 ? start + j : skirtStart + (m - 1) * Nr + j);
  const outer = (j: number) => skirtVert(K, j);
  // Zip the outermost ring to the loop.
  const annulus: number[] = [];
  for (let m = 0; m < K; m++) {
    for (let j = 0; j < Nr; j++) {
      const j1 = (j + 1) % Nr;
      const a = skirtVert(m, j);
      const b = skirtVert(m, j1);
      const c = skirtVert(m + 1, j);
      const d = skirtVert(m + 1, j1);
      annulus.push(...(m === 0 ? join(a, b, c) : oriented(a, b, c, N)), ...oriented(b, d, c, N));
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
  let li = 0;
  let rj = 0;
  while (li < M || rj < Nr) {
    const nextLoop = li < M ? (li + 1 < M ? cut.angle[li + 1]! : a0 + TAU) : Infinity;
    const nextRim = rj < Nr ? rimAngle(rj + 1) : Infinity;
    const rimCur = outer((j0 + rj) % Nr);
    // Match the midpoint of each edge to the nearest opposite sample. Comparing
    // only endpoints fans a long outer edge back to a distant inner vertex.
    const loopAngle = li < M ? cut.angle[li]! : a0 + TAU;
    if (nextLoop + loopAngle <= nextRim + rimAngle(rj)) {
      const t = oriented(cut.edgeA[li % M]!, cut.edgeB[li % M]!, rimCur, N);
      annulus.push(...t);
      li++;
    } else {
      const rimNext = outer((j0 + rj + 1) % Nr);
      const t = K === 0 ? join(rimCur, rimNext, cut.edgeA[li % M]!) : oriented(cut.edgeA[li % M]!, rimCur, rimNext, N);
      annulus.push(...t);
      rj++;
    }
  }
  for (const v of annulus) edit.triangles.push(v);

  edit.addTriangles(canal);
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
      skirtRadiusMm: reserve,
      skirtT,
      skirtRest,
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
  handle: Rig3DPortHandle;
}

export interface TorsoPortSystem {
  register: (spec: Rig3DPortSpec) => Rig3DPortHandle;
  unregister: (id: string) => boolean;
  get: (id: string) => Rig3DPortHandle | undefined;
  list: () => Rig3DPortHandle[];
  /** Canal rings × radial samples (Anatomy Detail canalRings/canalRadial); changing it rebuilds live. */
  setTessellation: (rings: number, radial: number) => void;
  /** A full skin rewrite has restored all dynamic seam vertices. */
  invalidateRims(): void;
  afterContacts(signals?: Rig3DPoseSignals): void;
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
}

export function createTorsoPortSystem(opts: TorsoPortSystemOptions): TorsoPortSystem {
  const { regions, geometry } = opts;
  const allowAdult = opts.allowAdult ?? false;
  let rings = Math.max(3, Math.floor(opts.tessellation?.rings ?? 24));
  let radial = Math.max(8, Math.floor(opts.tessellation?.radial ?? 32));
  const ports = new Map<string, PortEntry>();
  let offStage: (() => void) | null = null;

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
        for (const e of ports.values()) {
          let res: { build: PortBuild | null; status: Rig3DPortStatus };
          try {
            res = buildPort(edit, e.spec, rings, radial, opts.hipsBoneIndex);
          } catch {
            res = { build: null, status: 'cut-failed' };
          }
          e.build = res.build;
          e.status = res.status;
          if (e.build && (e.solver.rings.length !== e.build.rings || e.solver.radial !== e.build.radial)) {
            e.solver = createPortSolverState(e.spec, e.build.rings, e.build.radial, e.spec.id);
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
      const rug = rugae && k > 0 && rugae.depthMm > 0 ? 0.5 + 0.5 * Math.cos(TAU * rugae.count * ring.s) : 0;
      const ex = b.e1[k * 3]!;
      const ey = b.e1[k * 3 + 1]!;
      const ez = b.e1[k * 3 + 2]!;
      const fx = b.e2[k * 3]!;
      const fy = b.e2[k * 3 + 1]!;
      const fz = b.e2[k * 3 + 2]!;
      const base = k === 0 ? b.start : b.start + Nr + (k - 1) * Nr;
      for (let j = 0; j < Nr; j++) {
        let r = ring.radius[j]!;
        if (rug) r += rugae!.depthMm * rug * (1 - ring.stretch[j]!) * 0.5;
        r *= MM;
        const c = cosT[j]!;
        const s = sinT[j]!;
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
        if (k > 0) {
          Nn[i] = -dx;
          Nn[i + 1] = -dy;
          Nn[i + 2] = -dz;
        }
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
      P.set(last, b.start * 3);
      // Skirt rings follow the rim's displacement, fading out toward the loop.
      for (let m = 0; m < b.skirtRings; m++) {
        const wgt = 1 - b.skirtT[m]!;
        for (let j = 0; j < Nr; j++) {
          const ri = (b.start + j) * 3;
          const o = (m * Nr + j) * 3;
          const i = (b.skirtStart + m * Nr + j) * 3;
          P[i] = b.skirtRest[o]! + (P[ri]! - b.rimRest[j * 3]!) * wgt;
          P[i + 1] = b.skirtRest[o + 1]! + (P[ri + 1]! - b.rimRest[j * 3 + 1]!) * wgt;
          P[i + 2] = b.skirtRest[o + 2]! + (P[ri + 2]! - b.rimRest[j * 3 + 2]!) * wgt;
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
            const space = Math.max(2, reserve - sr[0]!.radius[j]!) * MM;
            for (let m = 0; m < b.skirtRings; m++) {
              const i = (b.skirtStart + m * Nr + j) * 3;
              const dx = P[i]! - P[rim]!,
                dy = P[i + 1]! - P[rim + 1]!,
                dz = P[i + 2]! - P[rim + 2]!;
              const push = b.skirtT[m]! * space - (x * dx + y * dy + z * dz);
              // A deep crease can tuck under the rim when the wall dilates.
              // Ease it toward the tangent plane only under stretch.
              const w = 1 - b.skirtT[m]!;
              const load = smoothstep(1, 8, sr[0]!.radius[j]! - sr[0]!.base[j]!);
              const depth = dx * N.x + dy * N.y + dz * N.z;
              const lift = Math.max(0, -depth + 0.002 * w) * load;
              if (push <= 0 && !lift) continue;
              P[i] += Math.max(0, push) * x + lift * N.x;
              P[i + 1] += Math.max(0, push) * y + lift * N.y;
              P[i + 2] += Math.max(0, push) * z + lift * N.z;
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
    // Upload only this port's range. If nothing has rendered for a while, fall back to one full upload.
    if (posAttr.updateRanges.length > 64) posAttr.clearUpdateRanges();
    if (nrmAttr.updateRanges.length > 64) nrmAttr.clearUpdateRanges();
    posAttr.addUpdateRange(b.start * 3, b.count * 3);
    nrmAttr.addUpdateRange(b.start * 3, b.count * 3);
    posAttr.needsUpdate = true;
    nrmAttr.needsUpdate = true;
  };

  let support: ReturnType<typeof createHipSupport>;
  const offRebuild = regions.onRebuild(() => {
    support?.dispose();
    support = undefined;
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
    }
  });

  const solveEntry = (e: PortEntry, dt: number): Rig3DPortMetrics => {
    e.solved = true;
    const all: Rig3DPortContact[] = [];
    for (const list of e.channels.values()) for (const c of list) all.push(c);
    solvePortRings(e.spec, all, e.solver, dt, e.tone);
    const b = e.build;
    if (b && e.spec.canal.bendMm) {
      let u = 0,
        v = 0;
      try {
        const delta = e.spec.canal.bendMm();
        if (Number.isFinite(delta.u) && Number.isFinite(delta.v)) {
          const weight = Math.min(1, (e.spec.canal.lengthMm * 0.15) / Math.max(0.001, Math.hypot(delta.u, delta.v)));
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
    if (e.end?.update) {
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
      const axis = b ? b.N.clone() : new THREE.Vector3(0, 0, 1);
      const up = b ? b.V.clone() : new THREE.Vector3(0, 1, 0);
      if (boneInverse) {
        position.applyMatrix4(boneInverse);
        axis.transformDirection(boneInverse);
        up.transformDirection(boneInverse);
      }
      return { position, axis, up };
    },
    vertexRange: () =>
      e.build
        ? { start: e.build.start, count: e.build.count, rings: e.build.rings, radial: e.build.radial, skirt: e.build.skirtRings }
        : { start: 0, count: 0, rings: 0, radial: 0, skirt: 0 },
    centerAt: (s, out = new THREE.Vector3()) => centerAtS(e, s, out),
    frameAt: (s) => frameAtS(e, s),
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
    afterContacts(signals) {
      if (signals) support?.update(signals);
      // Rim tension and contact normals can turn the last row of triangles
      // inside out after the port solver has cached its uncompressed surface.
      // Repair only the live buffer. The cache remains the next frame's baseline.
      for (const e of ports.values()) {
        e.build?.guardSkirt?.();
        e.build?.repairSeam?.();
        if (e.build) e.spec.afterContacts?.();
      }
    },
    invalidateRims() {
      for (const e of ports.values()) if (e.build) e.build.lastRim = undefined;
    },
    update(dt) {
      for (const e of ports.values()) {
        if (e.build && !e.solved) solveEntry(e, dt);
        e.solved = false;
      }
    },
    dispose() {
      for (const id of [...ports.keys()]) system.unregister(id);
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
      lengthMm: opts.depthMm ?? 90,
      restRadiusMm: (s) => ({ a: restW / 2 - s * (restW / 2 - 12), b: restH / 2 + s * 10 }),
      maxRadiusMm: (s) => (s < 0.2 ? maxR : maxR * 0.8),
    },
    tissue: { elasticity: 0.82, restingTone: 0.2, damping: 0.3, recoverySec: 0.6, friction: 0.35, ...(opts.tissue ?? {}) },
  };
  const binding = createSurfaceBinding({ ...opts, id: opts.id ?? 'mouth', spec });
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
