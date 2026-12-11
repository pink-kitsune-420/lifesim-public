// Surface regions (T-2518): anatomy-neutral machinery that lets core and mods sculpt small areas of the skinned torso
// itself instead of parenting overlay meshes to a bone. A region is an elliptical footprint on the skin with
//   - local midpoint subdivision (red-green, no T-junctions) so millimetre-scale relief and pigment can show,
//   - a signed height field baked into the rest shape,
//   - per-vertex tint layers (the `regionTint` attribute the skin shader mixes in),
//   - pose-driven morph correctives (GPU morph targets that respect skinning).
// Refinement only ever appends vertices: every original torso vertex keeps its index, so the remap table is the
// identity and code that indexes torso vertices (deformers, outlines, garment masks) keeps working.
import * as THREE from 'three';
import { SURFACE_DETAIL_CODE_STRIDE, SURFACE_DETAIL_PATTERN_IDS, type Rig3DSurfaceDetailPattern, type SurfaceChannels } from './surface-channels';
import { morphTextureBytes, type RegionRefineLevel } from './anatomy-detail';

const MM = 0.001;

export type Rig3DSurfaceAnchorName = 'pelvisAnterior' | 'pelvisInferior' | 'pelvisPosterior' | 'perinealBridge' | 'chestL' | 'chestR';

export interface Rig3DPoseSignals {
  /** Thigh flexion relative to the pelvis in radians (+ = thigh forward), 0 at the rest pose. */
  hipFlexL: number;
  hipFlexR: number;
  /** Thigh abduction in radians (+ = outward), 0 at the rest pose. */
  hipAbductL: number;
  hipAbductR: number;
  /** Anterior pelvic tilt of the hips bone in radians. */
  pelvisTilt: number;
  /** 0 standing, 1 fully open: from hip flexion, abduction and glute fullness. */
  cleftSpread01: number;
  /** 0 thighs together, 1 wide apart. */
  thighGap01: number;
}

export const REST_POSE_SIGNALS: Readonly<Rig3DPoseSignals> = Object.freeze({
  hipFlexL: 0,
  hipFlexR: 0,
  hipAbductL: 0,
  hipAbductR: 0,
  pelvisTilt: 0,
  cleftSpread01: 0,
  thighGap01: 0,
});

export interface Rig3DSurfaceTintLayer {
  colorHex: string;
  /** 0..1 coverage at tangent coordinates (mm). Layers composite in order, later over earlier. */
  weight: (u: number, v: number) => number;
}

/**
 * Per-pixel micro-relief drawn by the skin shader (T-2527): no triangles, crisp at every Anatomy Detail level, scaled
 * by the art style's detail. The pattern runs in the region's tangent coordinates divided by `scaleMm`. A region has
 * at most two layers (one per shader slot); further layers are ignored.
 */
export interface Rig3DSurfaceDetailLayer {
  pattern: Rig3DSurfaceDetailPattern;
  /** Feature spacing (mm): cell size for bumps/pores, wavelength for ridges, ring scale for radial folds. */
  scaleMm: number;
  /** Relief amplitude (mm) at tangent coordinates; 0 = none. */
  strengthMm: (u: number, v: number) => number;
  /** Animated strength channel (`ctx.setDetailChannel`); none = always as authored. */
  channel?: string;
  /** Shifts the pattern (mm) so mirrored regions differ. */
  offsetMm?: { u?: number; v?: number };
}

/** Colour blended in by an animated channel (`ctx.setTintChannel`) with a per-vertex weight (T-2527). */
export interface Rig3DSurfaceDynamicTint {
  channel: string;
  /** Initial channel colour (the channel strength starts at 0). */
  colorHex: string;
  weight: (u: number, v: number) => number;
}

export interface Rig3DSurfaceCorrective {
  id: string;
  /**
   * Offset in millimetres, in model space, for a vertex at rest position `p` (metres) with tangent coordinates u, v
   * (mm). Evaluated once when the region is built; the GPU blends it by `driver(signals)` every frame. `frame` is the
   * region's tangent frame (for offsets along u/v, e.g. a radial contraction).
   */
  delta: (p: THREE.Vector3, u: number, v: number, frame: Rig3DSurfaceFrame) => THREE.Vector3;
  /** Influence for the current pose, usually 0..1. Must be 0 at the rest pose. */
  driver: (s: Rig3DPoseSignals) => number;
  /**
   * Higher survives first when a body has more correctives than the Anatomy Detail preset allows (T-2531); ties keep
   * registration order. Default 0.
   */
  priority?: number;
}

export interface Rig3DSurfaceRegionSpec {
  id: string;
  adultOnly?: boolean;
  anchor: Rig3DSurfaceAnchorName | THREE.Vector3;
  /** Outward skin normal at the anchor. Named anchors bring their own; a custom point uses the nearest torso vertex. */
  normal?: THREE.Vector3;
  /** Shift the footprint centre in its own tangent frame (mm). */
  centerOffsetMm?: { u?: number; v?: number };
  /**
   * Elliptical footprint in mm in the anchor's tangent frame. `depth` limits how far along the normal (either way)
   * a vertex may sit and still belong, so a footprint never reaches the far side of a limb or the body.
   */
  radiusMm: { u: number; v: number; depth?: number };
  /** Requested subdivision levels; capped by the Anatomy Detail preset's level and per-region triangle budget. */
  refineLevels?: RegionRefineLevel;
  /** Signed height (mm) along the normal; + = outward mound, - = recess. Baked at the rest signals, faded at the rim. */
  height?: (u: number, v: number, signals: Rig3DPoseSignals) => number;
  tint?: Rig3DSurfaceTintLayer[];
  correctives?: Rig3DSurfaceCorrective[];
  /**
   * 0..1: before `height`, blend the base skin toward a smooth quadratic surface fitted over the footprint. Removes
   * modelled features smaller than the footprint (so a region replaces them rather than stacking on them) while
   * keeping the larger curvature. Faded to nothing at the rim. Default 0.
   */
  relax?: number;
  detail?: Rig3DSurfaceDetailLayer[];
  dynamicTint?: Rig3DSurfaceDynamicTint[];
  /**
   * How subdivision is spent (T-2531). 'adaptive' splits a triangle only where it pays off: where the height (or
   * relax) field bends away from the flat triangle, where pigment or a corrective changes across it, where a skin
   * appendage or port sits, or inside `refineCore`. 'uniform' splits every footprint triangle. Default: adaptive when
   * the region has `height` or `relax`, otherwise uniform (a region with no fields is an explicit density request).
   */
  refine?: 'adaptive' | 'uniform';
  /** Always refine within this radius (mm) of a tangent point (default the footprint centre), adaptive or not. */
  refineCore?: { radiusMm: number; u?: number; v?: number };
}

/** A point (torso bind space) that wants dense skin around it, e.g. a skin appendage root or a port rim. */
export interface Rig3DRefineHint {
  point: THREE.Vector3;
  radiusMm: number;
}

/**
 * Tangent frame of a region. `u` is the character's left (+X) projected onto the skin; `v` points toward the head,
 * or anterior where the normal points straight down (the perineum).
 */
export interface Rig3DSurfaceFrame {
  origin: THREE.Vector3;
  normal: THREE.Vector3;
  u: THREE.Vector3;
  v: THREE.Vector3;
}

export function surfaceFrame(origin: THREE.Vector3, normal: THREE.Vector3): Rig3DSurfaceFrame {
  const n = normal.clone().normalize();
  const x = new THREE.Vector3(1, 0, 0);
  const u = x.sub(n.clone().multiplyScalar(n.dot(x)));
  if (u.lengthSq() < 1e-8) u.set(0, 0, 1).sub(n.clone().multiplyScalar(n.z));
  u.normalize();
  const v = new THREE.Vector3().crossVectors(n, u).normalize();
  if (v.y < -1e-3) v.negate();
  return { origin: origin.clone(), normal: n, u, v };
}

export interface Rig3DSurfaceLocal {
  u: number;
  v: number;
  /** Distance along the normal (mm). */
  w: number;
  /** Normalised elliptical radius: 1 at the footprint rim. */
  r: number;
}

export interface Rig3DSurfaceFootprint {
  frame: Rig3DSurfaceFrame;
  radiusMm: { u: number; v: number; depth: number };
}

export function footprintOf(frame: Rig3DSurfaceFrame, spec: Pick<Rig3DSurfaceRegionSpec, 'radiusMm' | 'centerOffsetMm'>): Rig3DSurfaceFootprint {
  const off = spec.centerOffsetMm;
  const f =
    off && (off.u || off.v)
      ? {
          ...frame,
          origin: frame.origin
            .clone()
            .addScaledVector(frame.u, (off.u ?? 0) * MM)
            .addScaledVector(frame.v, (off.v ?? 0) * MM),
        }
      : frame;
  const ru = Math.max(1, spec.radiusMm.u);
  const rv = Math.max(1, spec.radiusMm.v);
  return { frame: f, radiusMm: { u: ru, v: rv, depth: spec.radiusMm.depth ?? Math.max(ru, rv) * 0.6 } };
}

export function toSurfaceLocal(fp: Rig3DSurfaceFootprint, x: number, y: number, z: number): Rig3DSurfaceLocal {
  const { origin, normal, u: U, v: V } = fp.frame;
  const dx = x - origin.x;
  const dy = y - origin.y;
  const dz = z - origin.z;
  const u = (dx * U.x + dy * U.y + dz * U.z) / MM;
  const v = (dx * V.x + dy * V.y + dz * V.z) / MM;
  const w = (dx * normal.x + dy * normal.y + dz * normal.z) / MM;
  const r = Math.sqrt((u / fp.radiusMm.u) ** 2 + (v / fp.radiusMm.v) ** 2);
  return { u, v, w, r };
}

/**
 * Weighted least-squares quadratic w ≈ c0 + c1·u + c2·v + c3·u² + c4·uv + c5·v² over (u, v, w) samples. Returns null
 * when the system is degenerate (too few or collinear samples).
 */
export function fitQuadraticSurface(
  u: ArrayLike<number>,
  v: ArrayLike<number>,
  w: ArrayLike<number>,
  n: number,
  weights?: ArrayLike<number>,
): number[] | null {
  if (n < 6) return null;
  const A = Array.from({ length: 6 }, () => new Float64Array(7));
  const row = new Float64Array(6);
  for (let k = 0; k < n; k++) {
    const x = u[k]!;
    const y = v[k]!;
    row[0] = 1;
    row[1] = x;
    row[2] = y;
    row[3] = x * x;
    row[4] = x * y;
    row[5] = y * y;
    const wt = weights ? weights[k]! : 1;
    if (!(wt > 0)) continue;
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) A[i]![j]! += wt * row[i]! * row[j]!;
      A[i]![6]! += wt * row[i]! * w[k]!;
    }
  }
  // Gaussian elimination with partial pivoting.
  for (let c = 0; c < 6; c++) {
    let piv = c;
    for (let r = c + 1; r < 6; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    if (Math.abs(A[piv]![c]!) < 1e-9) return null;
    [A[c], A[piv]] = [A[piv]!, A[c]!];
    for (let r = 0; r < 6; r++) {
      if (r === c) continue;
      const f = A[r]![c]! / A[c]![c]!;
      for (let j = c; j < 7; j++) A[r]![j]! -= f * A[c]![j]!;
    }
  }
  return A.map((r, i) => r[6]! / r[i]!);
}

/** True when a point (and optionally its outward normal) belongs to the footprint. */
export function inFootprint(fp: Rig3DSurfaceFootprint, l: Rig3DSurfaceLocal, nx?: number, ny?: number, nz?: number): boolean {
  if (l.r > 1 || Math.abs(l.w) > fp.radiusMm.depth) return false;
  if (nx === undefined) return true;
  const n = fp.frame.normal;
  const len = Math.hypot(nx, ny!, nz!) || 1;
  return (nx * n.x + ny! * n.y + nz! * n.z) / len >= -0.35;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Height and tint fade near the footprint rim so nothing ends in a crease. */
export function rimFade(r: number): number {
  return 1 - smoothstep(0.8, 1, r);
}

// ---------------------------------------------------------------------------------------------------------------
// Mesh data with growable attributes.

type TypedArrayCtor = Float32ArrayConstructor | Uint8ArrayConstructor | Uint16ArrayConstructor | Uint32ArrayConstructor;

interface AttrData {
  name: string;
  itemSize: number;
  normalized: boolean;
  ctor: TypedArrayCtor;
  data: number[];
}

interface MeshData {
  count: number;
  attrs: AttrData[];
  index: number[];
  /** Weld id per vertex: the first vertex at the same position. UV seams duplicate vertices; this joins them. */
  canon: number[];
  weldKeys: Map<string, number>;
}

const weldKey = (x: number, y: number, z: number) => `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;

function meshDataFromGeometry(geo: THREE.BufferGeometry): MeshData {
  const attrs: AttrData[] = [];
  for (const [name, attr] of Object.entries(geo.attributes)) {
    if (name === 'regionTint' || name === 'regionDetail' || name === 'regionDetail2' || name === 'regionTintDyn') continue; // rebuilt from regions every time
    const a = attr as THREE.BufferAttribute;
    attrs.push({
      name,
      itemSize: a.itemSize,
      normalized: a.normalized,
      ctor: (a.array as Float32Array).constructor as TypedArrayCtor,
      data: Array.from(a.array as ArrayLike<number>),
    });
  }
  const pos = geo.getAttribute('position');
  const count = pos.count;
  const index = geo.index ? Array.from(geo.index.array as ArrayLike<number>) : Array.from({ length: count }, (_, i) => i);
  const canon: number[] = new Array(count);
  const weldKeys = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const k = weldKey(pos.getX(i), pos.getY(i), pos.getZ(i));
    const c = weldKeys.get(k);
    if (c === undefined) {
      weldKeys.set(k, i);
      canon[i] = i;
    } else canon[i] = c;
  }
  return { count, attrs, index, canon, weldKeys };
}

function cloneMeshData(m: MeshData): MeshData {
  return {
    count: m.count,
    attrs: m.attrs.map((a) => ({ ...a, data: a.data.slice() })),
    index: m.index.slice(),
    canon: m.canon.slice(),
    weldKeys: new Map(m.weldKeys),
  };
}

function writeMeshData(geo: THREE.BufferGeometry, m: MeshData, extra: number[] = []): void {
  for (const a of m.attrs) {
    geo.setAttribute(a.name, new THREE.BufferAttribute(new a.ctor(a.data), a.itemSize, a.normalized));
  }
  const IndexCtor = m.count > 65535 ? Uint32Array : Uint16Array;
  const all = extra.length ? m.index.concat(extra) : m.index;
  geo.setIndex(new THREE.BufferAttribute(new IndexCtor(all), 1));
  geo.clearGroups();
  // Stage triangles (port canals) draw with a second material; without them the mesh keeps one material, no groups.
  if (extra.length) {
    geo.addGroup(0, m.index.length, 0);
    geo.addGroup(m.index.length, extra.length, 1);
  }
}

const EDGE_K = 2 ** 22;

/** Create the midpoint of edge a-b, interpolating every attribute. Positions bulge along the normals (Hermite). */
function makeMidpoint(m: MeshData, a: number, b: number): number {
  const i = m.count++;
  const posAttr = m.attrs.find((x) => x.name === 'position');
  const nrmAttr = m.attrs.find((x) => x.name === 'normal');
  const swAttr = m.attrs.find((x) => x.name === 'skinWeight');
  const siAttr = m.attrs.find((x) => x.name === 'skinIndex');
  for (const at of m.attrs) {
    if (at === swAttr || at === siAttr) continue;
    const s = at.itemSize;
    for (let k = 0; k < s; k++) {
      const val = (at.data[a * s + k]! + at.data[b * s + k]!) * 0.5;
      at.data[i * s + k] = at.ctor === Float32Array ? val : Math.round(val);
    }
    if (at === nrmAttr) {
      const x = at.data[i * 3]!;
      const y = at.data[i * 3 + 1]!;
      const z = at.data[i * 3 + 2]!;
      const len = Math.hypot(x, y, z) || 1;
      at.data[i * 3] = x / len;
      at.data[i * 3 + 1] = y / len;
      at.data[i * 3 + 2] = z / len;
    }
  }
  if (posAttr && nrmAttr) {
    const P = posAttr.data;
    const N = nrmAttr.data;
    // Edge-curvature correction: (pb - pa)·(nb - na) / 8 along the averaged normal recovers the arc midpoint of a
    // circle through both ends, so subdivided skin stays round instead of faceting into the old flat triangles.
    let d = 0;
    for (let k = 0; k < 3; k++) d += (P[b * 3 + k]! - P[a * 3 + k]!) * (N[b * 3 + k]! - N[a * 3 + k]!);
    d /= 8;
    for (let k = 0; k < 3; k++) P[i * 3 + k] = P[i * 3 + k]! + N[i * 3 + k]! * d;
  }
  if (swAttr && siAttr) {
    const infl = new Map<number, number>();
    for (const v of [a, b]) {
      for (let k = 0; k < 4; k++) {
        const w = swAttr.data[v * 4 + k]!;
        if (w > 0) {
          const bone = siAttr.data[v * 4 + k]!;
          infl.set(bone, (infl.get(bone) ?? 0) + w * 0.5);
        }
      }
    }
    const top = [...infl.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
    const sum = top.reduce((s, [, w]) => s + w, 0) || 1;
    for (let k = 0; k < 4; k++) {
      siAttr.data[i * 4 + k] = top[k]?.[0] ?? 0;
      swAttr.data[i * 4 + k] = top[k] ? top[k]![1] / sum : 0;
    }
  }
  if (posAttr) {
    const key = weldKey(posAttr.data[i * 3]!, posAttr.data[i * 3 + 1]!, posAttr.data[i * 3 + 2]!);
    const c = m.weldKeys.get(key);
    if (c === undefined) {
      m.weldKeys.set(key, i);
      m.canon[i] = i;
    } else m.canon[i] = c;
  } else m.canon[i] = i;
  return i;
}

/** Decides per triangle (corner vertex indices) whether splitting it pays off. */
export type TriangleRefineTest = (P: ArrayLike<number>, a: number, b: number, c: number) => boolean;

interface RefinePlan {
  red: Uint8Array;
  split: Set<number>;
  redCount: number;
  /** Triangles this level adds: 3 per red (1 → 4) and 1 per green bisection. */
  added: number;
}

const edgeKeyOf = (m: MeshData, a: number, b: number) => {
  const ca = m.canon[a]!;
  const cb = m.canon[b]!;
  return ca < cb ? ca * EDGE_K + cb : cb * EDGE_K + ca;
};

/**
 * One level of red-green refinement, planned but not applied. Triangles whose centroid is in the footprint (and
 * that pass `pays`, when given) are red and split into four. Adaptive tests also include straddling triangles with a
 * corner in the footprint, so their rim does not stay coarse through repeated green closure. Closure promotes any
 * triangle with two or more split edges to red; triangles left with exactly one split edge (green) are bisected. Edges
 * are matched by welded vertex ids, so both sides of a UV seam split together and no T-junction or crack appears.
 * Null when nothing splits.
 */
function planRefine(m: MeshData, fp: Rig3DSurfaceFootprint, pays?: TriangleRefineTest): RefinePlan | null {
  const P = m.attrs.find((x) => x.name === 'position')!.data;
  const tris = m.index;
  const nt = tris.length / 3;
  const red = new Uint8Array(nt);
  const split = new Set<number>();
  const markRed = (t: number) => {
    red[t] = 1;
    const a = tris[t * 3]!;
    const b = tris[t * 3 + 1]!;
    const c = tris[t * 3 + 2]!;
    split.add(edgeKeyOf(m, a, b));
    split.add(edgeKeyOf(m, b, c));
    split.add(edgeKeyOf(m, c, a));
  };
  let redCount = 0;
  for (let t = 0; t < nt; t++) {
    const a = tris[t * 3]! * 3;
    const b = tris[t * 3 + 1]! * 3;
    const c = tris[t * 3 + 2]! * 3;
    const cx = (P[a]! + P[b]! + P[c]!) / 3;
    const cy = (P[a + 1]! + P[b + 1]! + P[c + 1]!) / 3;
    const cz = (P[a + 2]! + P[b + 2]! + P[c + 2]!) / 3;
    const e1x = P[b]! - P[a]!;
    const e1y = P[b + 1]! - P[a + 1]!;
    const e1z = P[b + 2]! - P[a + 2]!;
    const e2x = P[c]! - P[a]!;
    const e2y = P[c + 1]! - P[a + 1]!;
    const e2z = P[c + 2]! - P[a + 2]!;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const centre = toSurfaceLocal(fp, cx, cy, cz);
    let inside = inFootprint(fp, centre, nx, ny, nz);
    if (!inside && pays && centre.r <= 2 && Math.abs(centre.w) <= fp.radiusMm.depth * 2) {
      for (const v of [a, b, c]) {
        if (inFootprint(fp, toSurfaceLocal(fp, P[v]!, P[v + 1]!, P[v + 2]!), nx, ny, nz)) {
          inside = true;
          break;
        }
      }
    }
    if (!inside) continue;
    if (pays && !pays(P, tris[t * 3]!, tris[t * 3 + 1]!, tris[t * 3 + 2]!)) continue;
    markRed(t);
    redCount++;
  }
  if (redCount === 0) return null;
  for (let changed = true; changed;) {
    changed = false;
    for (let t = 0; t < nt; t++) {
      if (red[t]) continue;
      const a = tris[t * 3]!;
      const b = tris[t * 3 + 1]!;
      const c = tris[t * 3 + 2]!;
      const n = +split.has(edgeKeyOf(m, a, b)) + +split.has(edgeKeyOf(m, b, c)) + +split.has(edgeKeyOf(m, c, a));
      if (n >= 2) {
        markRed(t);
        changed = true;
      }
    }
  }
  let added = 0;
  let reds = 0;
  for (let t = 0; t < nt; t++) {
    if (red[t]) {
      reds++;
      continue;
    }
    const a = tris[t * 3]!;
    const b = tris[t * 3 + 1]!;
    const c = tris[t * 3 + 2]!;
    if (split.has(edgeKeyOf(m, a, b)) || split.has(edgeKeyOf(m, b, c)) || split.has(edgeKeyOf(m, c, a))) added++;
  }
  return { red, split, redCount: reds, added: added + reds * 3 };
}

function applyRefine(m: MeshData, plan: RefinePlan): void {
  const tris = m.index;
  const nt = tris.length / 3;
  const { red, split } = plan;
  const ek = (a: number, b: number) => edgeKeyOf(m, a, b);
  const mids = new Map<number, number>();
  const mid = (a: number, b: number) => {
    const key = a < b ? a * EDGE_K + b : b * EDGE_K + a;
    let i = mids.get(key);
    if (i === undefined) {
      i = makeMidpoint(m, a, b);
      mids.set(key, i);
    }
    return i;
  };
  const out: number[] = [];
  for (let t = 0; t < nt; t++) {
    const a = tris[t * 3]!;
    const b = tris[t * 3 + 1]!;
    const c = tris[t * 3 + 2]!;
    if (red[t]) {
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);
      out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      continue;
    }
    if (split.has(ek(a, b))) {
      const x = mid(a, b);
      out.push(a, x, c, x, b, c);
    } else if (split.has(ek(b, c))) {
      const x = mid(b, c);
      out.push(a, b, x, a, x, c);
    } else if (split.has(ek(c, a))) {
      const x = mid(c, a);
      out.push(a, b, x, x, b, c);
    } else out.push(a, b, c);
  }
  m.index = out;
}

/** Plan and apply one level; returns the triangles added (0 when nothing split). */
function refineOnce(m: MeshData, fp: Rig3DSurfaceFootprint, pays?: TriangleRefineTest): number {
  const plan = planRefine(m, fp, pays);
  if (!plan) return 0;
  applyRefine(m, plan);
  return plan.added;
}

// ---------------------------------------------------------------------------------------------------------------
// Curvature-adaptive refinement (T-2531).

/** A split pays off when a field deviates from the flat triangle by more than these, at an edge midpoint or centroid. */
export const ADAPTIVE_REFINE_THRESHOLDS = Object.freeze({ heightMm: 0.1, tint: 0.12, correctiveMm: 0.25 });

export function isAdaptiveRegion(spec: Pick<Rig3DSurfaceRegionSpec, 'refine' | 'height' | 'relax'>): boolean {
  return spec.refine ? spec.refine === 'adaptive' : !!(spec.height || (spec.relax ?? 0) > 0);
}

const finiteOr0 = (fn: () => number) => {
  try {
    const v = fn();
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
};

/**
 * Relax flattens the skin, not what lies under it. The footprint's depth window can also hold surfaces below the skin
 * (inner folds, the far side of a thin part); lifting those onto the fitted surface would poke them through. So relax
 * may pull a bump down by up to RELAX_MAX_MM but lifts skin by at most about 8 mm (enough to fill modelled creases and
 * dents), and vertices further below the first fit are left out of the refit. RELAX_MAX_MM is the largest downward
 * move: a safety bound so relax removes modelled features, never large forms.
 */
export const RELAX_MAX_MM = 12;
/** Upward moves fade out between these depths below the fitted surface (mm). */
const RELAX_LIFT_MM = { full: 6, none: 10 } as const;

/** Relax weight from how far (mm) the fit would move a vertex: positive is up, along the region normal. */
const relaxDepthWeight = (d: number) => (d > 0 ? 1 - smoothstep(RELAX_LIFT_MM.full, RELAX_LIFT_MM.none, d) : 1);

const evalQuadratic = (c: number[], x: number, y: number) => c[0]! + c[1]! * x + c[2]! * y + c[3]! * x * x + c[4]! * x * y + c[5]! * y * y;

/**
 * Fit weight by normalised footprint radius: the fit follows the skin around the feature, not the feature itself, so
 * the relaxed surface carries the surrounding curvature (a breast, a buttock) through the centre instead of flattening
 * it into a cap with a shoulder at the rim. The centre keeps a little weight so a tiny footprint still fits.
 */
const relaxRimWeight = (r: number) => 0.08 + 0.92 * smoothstep(0.3, 0.75, r);

/**
 * How much of the relax move a vertex takes by normalised radius. Much wider than `rimFade`: the fit already matches
 * the skin near the rim, and a narrow band falls inside one coarse base triangle, leaving a faceted ring.
 */
export const relaxFade = (r: number) => 1 - smoothstep(0.55, 1, r);

/** Skin standing more than this above the fit (mm) counts as a feature, not as the surface under it. */
const RELAX_BUMP_MM = 0.8;

/**
 * Fit the relax quadratic, weighted toward the footprint's outer ring (`rs`: normalised radii), then refit twice
 * without what the previous fit says is not the underlying surface: vertices lying well below it (the far side of a
 * fold) and vertices standing above it (a bump, wherever it is in the footprint: a modelled feature off the centre
 * would otherwise pass for the surrounding skin and survive the relax).
 */
function fitRelaxSurface(us: Float64Array, vs: Float64Array, ws: Float64Array, rs: Float64Array): number[] | null {
  const n = us.length;
  const rim = new Float64Array(n);
  for (let k = 0; k < n; k++) rim[k] = relaxRimWeight(rs[k]!);
  let fit = fitQuadraticSurface(us, vs, ws, n, rim) ?? fitQuadraticSurface(us, vs, ws, n);
  if (!fit) return null;
  const wt = new Float64Array(n);
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 0; k < n; k++) {
      const d = evalQuadratic(fit, us[k]!, vs[k]!) - ws[k]!;
      const above = Math.max(0, -d - RELAX_BUMP_MM) / 1.5;
      wt[k] = (rim[k]! * relaxDepthWeight(d)) / (1 + above * above);
    }
    fit = fitQuadraticSurface(us, vs, ws, n, wt) ?? fit;
  }
  return fit;
}

/** Tangent-plane shape quality below which untangling treats a relax-region triangle as folded or crushed. */
export const UNTANGLE_MIN_QUALITY = 0.06;
/** Normalised radius inside which untangling checks every triangle, whichever way it faces (relaxFade is 1 there). */
export const UNTANGLE_CORE_R = 0.5;

/**
 * Untangle folds in a relax region before flattening it. Relax sets each vertex's height from its tangent-plane
 * position, so skin folded over itself (an authored crease, or a sculpt pushing one row past the next) becomes a sharp
 * crease that moving along the normal can never undo, and refinement would only cut it into more visible pieces. A
 * triangle whose corners face the region but whose tangent-plane shape is inverted or crushed (quality below
 * UNTANGLE_MIN_QUALITY) is folded; its vertices and their two-ring slide in the tangent plane toward the centroid of
 * their neighbours until no fold is left (bounded iterations; the rim stays put). Real overhangs, whose skin faces away,
 * are left alone. Mutates P; returns the moved vertex ids and the fold count before and after.
 */
export function untangleRegionFolds(
  P: { [i: number]: number },
  N: ArrayLike<number>,
  index: ArrayLike<number>,
  canon: ArrayLike<number>,
  fp: Rig3DSurfaceFootprint,
  verts: ArrayLike<number>,
  maxIterations = 96,
): { moved: number[]; before: number; after: number } {
  const { normal: Nf, u: U, v: V } = fp.frame;
  // Canonical vertex → footprint state.
  const uv = new Map<number, [number, number]>();
  const weight = new Map<number, number>();
  const members = new Map<number, number[]>();
  const radius = new Map<number, number>();
  for (let k = 0; k < verts.length; k++) {
    const i = verts[k]!;
    const c = canon[i]!;
    const list = members.get(c);
    if (list) {
      list.push(i);
      continue;
    }
    members.set(c, [i]);
    const l = toSurfaceLocal(fp, P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
    uv.set(c, [l.u, l.v]);
    weight.set(c, rimFade(l.r));
    radius.set(c, l.r);
  }
  const tris: Array<[number, number, number]> = [];
  const neighbours = new Map<number, Set<number>>();
  const outside = new Map<number, [number, number]>();
  const uvOf = (c: number): [number, number] => {
    const own = uv.get(c);
    if (own) return own;
    let o = outside.get(c);
    if (!o) {
      const l = toSurfaceLocal(fp, P[c * 3]!, P[c * 3 + 1]!, P[c * 3 + 2]!);
      o = [l.u, l.v];
      outside.set(c, o);
    }
    return o;
  };
  const facesRegion = (c: number) => N[c * 3]! * Nf.x + N[c * 3 + 1]! * Nf.y + N[c * 3 + 2]! * Nf.z;
  for (let t = 0; t < index.length; t += 3) {
    const a = canon[index[t]!]!;
    const b = canon[index[t + 1]!]!;
    const c = canon[index[t + 2]!]!;
    const inA = uv.has(a);
    const inB = uv.has(b);
    const inC = uv.has(c);
    if (!inA && !inB && !inC) continue;
    for (const [x, y, z] of [
      [a, b, c],
      [b, c, a],
      [c, a, b],
    ] as const) {
      if (!uv.has(x)) continue;
      let set = neighbours.get(x);
      if (!set) neighbours.set(x, (set = new Set()));
      set.add(y);
      set.add(z);
    }
    // Only triangles wholly inside whose skin faces the region can be folds; in the core (r ≤ UNTANGLE_CORE_R, where
    // relax flattens everything anyway) any triangle can, so the walls of a modelled knob (they face sideways) are
    // spread out instead of being crushed into a crumpled patch whose normals throw the ink outline sideways.
    if (!inA || !inB || !inC) continue;
    const core = Math.max(radius.get(a)!, radius.get(b)!, radius.get(c)!) <= UNTANGLE_CORE_R;
    if (core || (facesRegion(a) + facesRegion(b) + facesRegion(c)) / 3 > 0.5) tris.push([a, b, c]);
  }
  // Outward winding seen from along the region normal: the sign most triangles have.
  const area = ([a, b, c]: [number, number, number]) => {
    const [ax, ay] = uvOf(a);
    const [bx, by] = uvOf(b);
    const [cx, cy] = uvOf(c);
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  };
  let positive = 0;
  for (const t of tris) if (area(t) > 0) positive++;
  const sign = positive * 2 >= tris.length ? 1 : -1;
  // Folded or crushed in the tangent plane: after relax a vertex's height follows its tangent position, so a triangle
  // that is inverted or a sliver there becomes a sharp fold in the skin. Shape quality 4√3·area / Σ edge² is 1 for an
  // equilateral triangle, 0 for a degenerate one, negative when inverted.
  const quality = (t: [number, number, number]) => {
    const [ax, ay] = uvOf(t[0]);
    const [bx, by] = uvOf(t[1]);
    const [cx, cy] = uvOf(t[2]);
    const e2 = (bx - ax) ** 2 + (by - ay) ** 2 + (cx - bx) ** 2 + (cy - by) ** 2 + (ax - cx) ** 2 + (ay - cy) ** 2;
    return e2 > 0 ? (4 * Math.sqrt(3) * area(t) * sign * 0.5) / e2 : 0;
  };
  const folded = () => tris.filter((t) => quality(t) < UNTANGLE_MIN_QUALITY);
  let folds = folded();
  const before = folds.length;
  const start = new Map<number, [number, number]>();
  // The smoothing converges to a harmonic layout of the patch around the folds, which is fold-free only if the patch's
  // fixed boundary is convex enough: when progress stalls, the patch grows by two rings (up to ten).
  let rings = 2;
  let bestCount = folds.length;
  let stalled = 0;
  for (let it = 0; it < maxIterations && folds.length; it++) {
    const active = new Set<number>();
    for (const t of folds) for (const c of t) active.add(c);
    for (let ring = 0; ring < rings; ring++) for (const c of [...active]) for (const n of neighbours.get(c) ?? []) if (uv.has(n)) active.add(n);
    for (const c of active) {
      const w = weight.get(c) ?? 0;
      const ring = neighbours.get(c);
      if (!(w > 0) || !ring?.size) continue;
      let sx = 0;
      let sy = 0;
      for (const n of ring) {
        const [x, y] = uvOf(n);
        sx += x;
        sy += y;
      }
      const cur = uv.get(c)!;
      if (!start.has(c)) start.set(c, [cur[0], cur[1]]);
      const k = 0.6 * w;
      uv.set(c, [cur[0] + (sx / ring.size - cur[0]) * k, cur[1] + (sy / ring.size - cur[1]) * k]);
    }
    folds = folded();
    if (folds.length < bestCount) {
      bestCount = folds.length;
      stalled = 0;
    } else if (++stalled >= 12 && rings < 10) {
      rings += 2;
      stalled = 0;
    }
  }
  const moved: number[] = [];
  for (const [c, [u0, v0]] of start) {
    const [u1, v1] = uv.get(c)!;
    const du = (u1 - u0) * MM;
    const dv = (v1 - v0) * MM;
    if (Math.abs(du) + Math.abs(dv) < 1e-9) continue;
    for (const i of members.get(c)!) {
      P[i * 3] = P[i * 3]! + U.x * du + V.x * dv;
      P[i * 3 + 1] = P[i * 3 + 1]! + U.y * du + V.y * dv;
      P[i * 3 + 2] = P[i * 3 + 2]! + U.z * du + V.z * dv;
      moved.push(i);
    }
  }
  return { moved, before, after: folds.length };
}

/** Quadratic fitted over the footprint's current vertices, for the relax field; null when there are too few. */
function relaxFitOf(m: MeshData, fp: Rig3DSurfaceFootprint): number[] | null {
  const P = m.attrs.find((x) => x.name === 'position')!.data;
  const verts = footprintVerts(m, fp, UNTANGLE_CORE_R);
  if (verts.length < 12) return null;
  const us = new Float64Array(verts.length);
  const vs = new Float64Array(verts.length);
  const ws = new Float64Array(verts.length);
  const rs = new Float64Array(verts.length);
  verts.forEach((i, k) => {
    const l = toSurfaceLocal(fp, P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
    us[k] = l.u;
    vs[k] = l.v;
    ws[k] = l.w;
    rs[k] = l.r;
  });
  return fitRelaxSurface(us, vs, ws, rs);
}

/**
 * The split test for a region: true where the triangle is near a hint (appendage root, port rim, `refineCore`), or
 * where height + relax, pigment or a corrective sampled at its edge midpoints and centroid departs from the linear
 * interpolation of its corners. Uniform regions without hints get no test (every footprint triangle splits).
 */
export function regionRefineTest(
  spec: Rig3DSurfaceRegionSpec,
  fp: Rig3DSurfaceFootprint,
  opts: { restSignals?: Rig3DPoseSignals; hints?: Rig3DRefineHint[]; relaxFit?: number[] | null } = {},
): TriangleRefineTest | undefined {
  if (!isAdaptiveRegion(spec)) return undefined;
  const rest = opts.restSignals ?? REST_POSE_SIGNALS;
  const hints = (opts.hints ?? []).slice();
  if (spec.refineCore && spec.refineCore.radiusMm > 0) {
    const f = fp.frame;
    hints.push({
      point: f.origin
        .clone()
        .addScaledVector(f.u, (spec.refineCore.u ?? 0) * MM)
        .addScaledVector(f.v, (spec.refineCore.v ?? 0) * MM),
      radiusMm: spec.refineCore.radiusMm,
    });
  }
  const fit = (spec.relax ?? 0) > 0 ? (opts.relaxFit ?? null) : null;
  const relax = Math.max(0, Math.min(1, spec.relax ?? 0));
  const tints = spec.tint ?? [];
  const correctives = spec.correctives ?? [];
  const T = ADAPTIVE_REFINE_THRESHOLDS;
  const pv = new THREE.Vector3();
  // Scalar fields at one model-space point: [height + relax (mm), tint weights..., corrective x, y, z...].
  const fieldCount = 1 + tints.length + correctives.length * 3;
  const sample = (x: number, y: number, z: number, out: Float64Array, o: number) => {
    const l = toSurfaceLocal(fp, x, y, z);
    const fade = rimFade(l.r);
    let h = (spec.height ? finiteOr0(() => spec.height!(l.u, l.v, rest)) : 0) * fade;
    if (fit)
      h += relax * relaxFade(l.r) * (fit[0]! + fit[1]! * l.u + fit[2]! * l.v + fit[3]! * l.u * l.u + fit[4]! * l.u * l.v + fit[5]! * l.v * l.v);
    out[o] = Math.max(-40, Math.min(40, h));
    tints.forEach(
      (t, k) =>
        (out[o + 1 + k] =
          Math.min(
            1,
            Math.max(
              0,
              finiteOr0(() => t.weight(l.u, l.v)),
            ),
          ) * fade),
    );
    correctives.forEach((c, k) => {
      let d: THREE.Vector3 | undefined;
      try {
        d = c.delta(pv.set(x, y, z), l.u, l.v, fp.frame);
      } catch {
        d = undefined;
      }
      const j = o + 1 + tints.length + k * 3;
      const ok = d && Number.isFinite(d.x + d.y + d.z);
      out[j] = ok ? d!.x * fade : 0;
      out[j + 1] = ok ? d!.y * fade : 0;
      out[j + 2] = ok ? d!.z * fade : 0;
    });
  };
  const cache = new Map<number, Float64Array>();
  const at = (P: ArrayLike<number>, i: number) => {
    let f = cache.get(i);
    if (!f) {
      f = new Float64Array(fieldCount);
      sample(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!, f, 0);
      cache.set(i, f);
    }
    return f;
  };
  const mid = new Float64Array(fieldCount);
  /** True when the field at (x, y, z) departs from the weighted corner mean beyond a threshold. */
  const departs = (x: number, y: number, z: number, corners: Float64Array[]) => {
    sample(x, y, z, mid, 0);
    const n = corners.length;
    let lin = 0;
    for (const c of corners) lin += c[0]!;
    if (Math.abs(mid[0]! - lin / n) > T.heightMm) return true;
    for (let k = 0; k < tints.length; k++) {
      lin = 0;
      for (const c of corners) lin += c[1 + k]!;
      if (Math.abs(mid[1 + k]! - lin / n) > T.tint) return true;
    }
    for (let k = 0; k < correctives.length; k++) {
      const j = 1 + tints.length + k * 3;
      let dx = mid[j]!;
      let dy = mid[j + 1]!;
      let dz = mid[j + 2]!;
      for (const c of corners) {
        dx -= c[j]! / n;
        dy -= c[j + 1]! / n;
        dz -= c[j + 2]! / n;
      }
      if (Math.hypot(dx, dy, dz) > T.correctiveMm) return true;
    }
    return false;
  };
  return (P, a, b, c) => {
    const ax = P[a * 3]!, ay = P[a * 3 + 1]!, az = P[a * 3 + 2]!; // prettier-ignore
    const bx = P[b * 3]!, by = P[b * 3 + 1]!, bz = P[b * 3 + 2]!; // prettier-ignore
    const cx = P[c * 3]!, cy = P[c * 3 + 1]!, cz = P[c * 3 + 2]!; // prettier-ignore
    const gx = (ax + bx + cx) / 3;
    const gy = (ay + by + cy) / 3;
    const gz = (az + bz + cz) / 3;
    for (const h of hints) {
      const r = h.radiusMm * MM;
      const r2 = r * r;
      const near = (x: number, y: number, z: number) => (x - h.point.x) ** 2 + (y - h.point.y) ** 2 + (z - h.point.z) ** 2 <= r2;
      if (near(gx, gy, gz) || near(ax, ay, az) || near(bx, by, bz) || near(cx, cy, cz)) return true;
    }
    const fa = at(P, a);
    const fb = at(P, b);
    const fc = at(P, c);
    return (
      departs((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, [fa, fb]) ||
      departs((bx + cx) / 2, (by + cy) / 2, (bz + cz) / 2, [fb, fc]) ||
      departs((cx + ax) / 2, (cy + ay) / 2, (cz + az) / 2, [fc, fa]) ||
      departs(gx, gy, gz, [fa, fb, fc])
    );
  };
}

/**
 * Area-weighted smooth normals for the vertices in `mask` plus their one-ring, computed across UV seams through the
 * weld ids. Everything else keeps its normal. `mask` is indexed by vertex.
 */
export function recomputeWeldedNormals(
  pos: ArrayLike<number>,
  index: ArrayLike<number>,
  canon: ArrayLike<number>,
  normals: Float32Array,
  mask: Uint8Array,
): number {
  const count = canon.length;
  const ring = new Uint8Array(count); // indexed by weld id
  for (let i = 0; i < count; i++) if (mask[i]) ring[canon[i]!] = 1;
  for (let t = 0; t < index.length; t += 3) {
    const ca = canon[index[t]!]!;
    const cb = canon[index[t + 1]!]!;
    const cc = canon[index[t + 2]!]!;
    if ((mask[index[t]!] || mask[index[t + 1]!] || mask[index[t + 2]!]) && !(ring[ca] && ring[cb] && ring[cc])) {
      ring[ca] = 1;
      ring[cb] = 1;
      ring[cc] = 1;
    }
  }
  const acc = new Float64Array(count * 3);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]!;
    const b = index[t + 1]!;
    const c = index[t + 2]!;
    const ca = canon[a]!;
    const cb = canon[b]!;
    const cc = canon[c]!;
    if (!ring[ca] && !ring[cb] && !ring[cc]) continue;
    const e1x = pos[b * 3]! - pos[a * 3]!;
    const e1y = pos[b * 3 + 1]! - pos[a * 3 + 1]!;
    const e1z = pos[b * 3 + 2]! - pos[a * 3 + 2]!;
    const e2x = pos[c * 3]! - pos[a * 3]!;
    const e2y = pos[c * 3 + 1]! - pos[a * 3 + 1]!;
    const e2z = pos[c * 3 + 2]! - pos[a * 3 + 2]!;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    for (const cv of [ca, cb, cc]) {
      acc[cv * 3] += nx;
      acc[cv * 3 + 1] += ny;
      acc[cv * 3 + 2] += nz;
    }
  }
  let touched = 0;
  for (let i = 0; i < count; i++) {
    const cv = canon[i]!;
    if (!ring[cv]) continue;
    const x = acc[cv * 3]!;
    const y = acc[cv * 3 + 1]!;
    const z = acc[cv * 3 + 2]!;
    const len = Math.hypot(x, y, z);
    if (len < 1e-20) continue;
    normals[i * 3] = x / len;
    normals[i * 3 + 1] = y / len;
    normals[i * 3 + 2] = z / len;
    touched++;
  }
  return touched;
}

export interface Rig3DRefineResult {
  /** Original vertex index → refined index. Refinement appends, so this is the identity over the original count. */
  remap: Uint32Array;
  /** Vertices inside the footprint after refinement. */
  regionVerts: Uint32Array;
}

/**
 * Refine `geo` in place inside one footprint. Standalone form of what the region system does for every registered
 * region; `spec.anchor` must be a point here (named anchors need a rig).
 */
export function refineTorsoRegion(
  geo: THREE.BufferGeometry,
  spec: Rig3DSurfaceRegionSpec,
  levels: RegionRefineLevel | 4,
  opts: { hints?: Rig3DRefineHint[] } = {},
): Rig3DRefineResult {
  if (!(spec.anchor instanceof THREE.Vector3)) throw new Error('refineTorsoRegion: pass a point anchor, or register the region on a rig');
  const before = geo.getAttribute('position').count;
  const m = meshDataFromGeometry(geo);
  const normal = spec.normal ?? nearestNormal(m, spec.anchor);
  const fp = footprintOf(surfaceFrame(spec.anchor, normal), spec);
  // Adaptive regions (T-2531) split only where height, pigment or correctives need it; the fields are re-sampled on
  // every level's new vertices.
  const relaxFit = (spec.relax ?? 0) > 0 && isAdaptiveRegion(spec) ? relaxFitOf(m, fp) : null;
  for (let l = 0; l < levels; l++) {
    if (!refineOnce(m, fp, regionRefineTest(spec, fp, { relaxFit, hints: opts.hints }))) break;
  }
  writeMeshData(geo, m);
  return { remap: identityRemap(before), regionVerts: footprintVerts(m, fp, (spec.relax ?? 0) > 0 ? UNTANGLE_CORE_R : 0) };
}

function identityRemap(n: number): Uint32Array {
  const r = new Uint32Array(n);
  for (let i = 0; i < n; i++) r[i] = i;
  return r;
}

function nearestNormal(m: MeshData, p: THREE.Vector3): THREE.Vector3 {
  const P = m.attrs.find((x) => x.name === 'position')!.data;
  const N = m.attrs.find((x) => x.name === 'normal')?.data;
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < m.count; i++) {
    const d = (P[i * 3]! - p.x) ** 2 + (P[i * 3 + 1]! - p.y) ** 2 + (P[i * 3 + 2]! - p.z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (!N || best < 0) return new THREE.Vector3(0, 0, 1);
  return new THREE.Vector3(N[best * 3]!, N[best * 3 + 1]!, N[best * 3 + 2]!).normalize();
}

/**
 * Vertices of the footprint. `coreR` (normalised radius) is for relax regions: inside it a vertex joins whichever way
 * it faces, since relax flattens everything there. The walls and pinched underside of a modelled knob all face away,
 * so the neighbour rule below cannot fill them, and left out they stay standing in the relaxed skin as a sawtooth.
 */
function footprintVerts(m: MeshData, fp: Rig3DSurfaceFootprint, coreR = 0): Uint32Array {
  const P = m.attrs.find((x) => x.name === 'position')!.data;
  const N = m.attrs.find((x) => x.name === 'normal')?.data;
  const inside = new Uint8Array(m.count);
  // Inside the ellipse and depth window but facing away: a crease or the far side of a thin part.
  const facingAway: number[] = [];
  for (let i = 0; i < m.count; i++) {
    const l = toSurfaceLocal(fp, P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
    if (!inFootprint(fp, l)) continue;
    if (!N || l.r <= coreR || inFootprint(fp, l, N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!)) inside[m.canon[i]!] = 1;
    else facingAway.push(i);
  }
  if (facingAway.length) fillFootprintHoles(m, inside, facingAway);
  const out: number[] = [];
  for (let i = 0; i < m.count; i++) if (inside[m.canon[i]!]) out.push(i);
  return Uint32Array.from(out);
}

/**
 * A vertex can face away from the region while the skin around it faces it: the inner wall of a crease in the base
 * mesh. Left out, it would miss the region's relax, heights and tint and stay behind as a pit or a fold. So a facing-away
 * vertex joins when at least two thirds of its neighbours are in (a few passes, so small clusters fill too). The far
 * side of a thin part stays out: its neighbours face away as well. `inside` is indexed by weld id.
 */
function fillFootprintHoles(m: MeshData, inside: Uint8Array, facingAway: number[]): void {
  const pending = new Set(facingAway.map((i) => m.canon[i]!));
  const ring = new Map<number, Set<number>>();
  for (let t = 0; t < m.index.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = m.canon[m.index[t + e]!]!;
      if (!pending.has(a)) continue;
      let set = ring.get(a);
      if (!set) ring.set(a, (set = new Set()));
      set.add(m.canon[m.index[t + ((e + 1) % 3)]!]!);
      set.add(m.canon[m.index[t + ((e + 2) % 3)]!]!);
    }
  }
  for (let pass = 0; pass < 3 && pending.size; pass++) {
    const join: number[] = [];
    for (const c of pending) {
      const n = ring.get(c);
      if (!n?.size) continue;
      let k = 0;
      for (const x of n) if (inside[x]) k++;
      if (k * 3 >= n.size * 2) join.push(c);
    }
    if (!join.length) break;
    for (const c of join) {
      inside[c] = 1;
      pending.delete(c);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Pose signals.

const _q = new THREE.Quaternion();
const _d = new THREE.Vector3();
const _f = new THREE.Vector3();

function thighAngles(thigh: THREE.Bone | undefined, side: 1 | -1): { flex: number; abduct: number } {
  const child = thigh?.children.find((c) => (c as THREE.Bone).isBone) as THREE.Bone | undefined;
  if (!thigh || !child || child.position.lengthSq() < 1e-10) return { flex: 0, abduct: 0 };
  // Bones are built with identity rest rotations, so the child's local offset is the rest direction in the hips frame.
  const rest = child.position;
  _d.copy(rest).applyQuaternion(_q.copy(thigh.quaternion));
  const flexOf = (x: THREE.Vector3) => Math.atan2(x.z, -x.y);
  const abdOf = (x: THREE.Vector3) => Math.atan2(x.x * side, Math.hypot(x.y, x.z));
  return { flex: flexOf(_d) - flexOf(rest), abduct: abdOf(_d) - abdOf(rest) };
}

/** Pose signals from bone rotations relative to the rest pose. All zero at rest. */
export function computePoseSignals(bonesByName: Record<string, THREE.Bone>, opts: { gluteFullness01?: number } = {}): Rig3DPoseSignals {
  const l = thighAngles(bonesByName.lThigh, 1);
  const r = thighAngles(bonesByName.rThigh, -1);
  let pelvisTilt = 0;
  const hips = bonesByName.hips;
  if (hips) {
    _f.set(0, 0, 1).applyQuaternion(hips.quaternion);
    pelvisTilt = Math.atan2(-_f.y, _f.z);
  }
  const flexAvg = Math.max(0, (l.flex + r.flex) * 0.5);
  const abdAvg = Math.max(0, (l.abduct + r.abduct) * 0.5);
  const fullness = Math.min(1, Math.max(0, opts.gluteFullness01 ?? 0.5));
  // Fuller glutes stay closed longer when standing but open further once flexed.
  const spread = (flexAvg / 1.9) * (0.85 + fullness * 0.3) + (abdAvg / 0.8) * 0.45;
  return {
    hipFlexL: l.flex,
    hipFlexR: r.flex,
    hipAbductL: l.abduct,
    hipAbductR: r.abduct,
    pelvisTilt,
    cleftSpread01: Math.min(1, Math.max(0, spread)),
    thighGap01: Math.min(1, Math.max(0, abdAvg / 0.7 + flexAvg * 0.08)),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The core gluteal-cleft corrective: ordinary body shape every character needs (anatomy-neutral).

export const CORE_GLUTEAL_CLEFT_REGION_ID = 'core.gluteal-cleft';

export function glutealCleftRegionSpec(opts: { gluteFullness01?: number; scaleXZ?: number } = {}): Rig3DSurfaceRegionSpec {
  const fullness = Math.min(1, Math.max(0, opts.gluteFullness01 ?? 0.5));
  const s = opts.scaleXZ ?? 1;
  const spreadMm = (7 + fullness * 6) * s;
  return {
    id: CORE_GLUTEAL_CLEFT_REGION_ID,
    anchor: 'pelvisPosterior',
    centerOffsetMm: { v: 28 },
    radiusMm: { u: 95 * s, v: 105, depth: 70 * s },
    refineLevels: 0,
    correctives: [
      {
        id: 'cleft-spread',
        delta: (_p, u, v) => {
          // Cheeks part sideways, most at the middle of the cleft and fading toward the hips and the lower back.
          const g = Math.exp(-((u / (48 * s)) ** 2) - ((v + 10) / 62) ** 2);
          const side = Math.sign(u) * smoothstep(0, 16 * s, Math.abs(u));
          return new THREE.Vector3(side * spreadMm * g, 0, 0);
        },
        driver: (sig) => sig.cleftSpread01,
      },
    ],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The region system a rig owns for its torso.

export interface Rig3DSurfaceRegionHandle {
  readonly id: string;
  readonly frame: Rig3DSurfaceFrame;
  /** Vertices inside the footprint after the latest rebuild. */
  regionVerts(): Uint32Array;
  /** Tangent coordinates (mm) for each entry of `regionVerts()`, as [u, v, w, r] quadruples. */
  regionLocal(): Float32Array;
  /** Subdivision levels applied in the latest rebuild (after the detail cap and triangle budget). */
  refineLevel(): number;
  dispose(): void;
}

/** Cost of the region system after the latest rebuild (T-2531). */
export interface TorsoSurfaceRegionStats {
  /** Skin + stage triangles beyond the pristine torso (refinement, port openings and canals). */
  addedTriangles: number;
  /** Of those, what geometry stages (ports) added net. */
  stageTriangles: number;
  /** Triangles other systems reserved from the whole-body budget (skin appendages). */
  reservedTriangles: number;
  /** Visible appendage vertices included in the morph-memory reservation. */
  reservedMorphVertices: number;
  morphTargets: number;
  /** Torso morph texture bytes (positions + normals). */
  morphBytes: number;
  /** Correctives left out by the corrective or morph-memory budget, as region:corrective ids. */
  droppedCorrectives: string[];
  /** Rebuilds so far. */
  rebuilds: number;
}

export interface TorsoMorphBudget {
  /** Most morph targets on the torso. */
  maxTargets: number;
  /** Most morph texture bytes: torso (positions + normals) plus `extraMorphVertices()` (positions only). */
  maxBytes: number;
}

export interface TorsoSurfaceRegionSystem {
  register(spec: Rig3DSurfaceRegionSpec): Rig3DSurfaceRegionHandle;
  unregister(id: string): boolean;
  readonly dirty: boolean;
  /** Rebuild the torso if regions or the subdivision cap changed. Returns true when geometry was rewritten. */
  flush(): boolean;
  setMaxSubdivision(levels: RegionRefineLevel): void;
  /** Extra triangles one region may add (see `AnatomyDetailPreset.regionTriangleBudget`). */
  setTriangleBudget(triangles: number): void;
  /** Extra triangles the whole body may add: regions + stages + reserves (see `anatomyTriangleBudget`). */
  setTotalTriangleBudget(triangles: number): void;
  setMorphBudget(budget: TorsoMorphBudget): void;
  /** Triangles another system spends from the whole-body budget (read on every rebuild). */
  addTriangleReserve(fn: () => number): () => void;
  /** Points per region that want dense skin (appendage roots, port rims); read on every rebuild. */
  addRefineHint(fn: (regionId: string, frame: Rig3DSurfaceFrame) => Rig3DRefineHint[]): () => void;
  /**
   * Focus boost: the region whose footprint holds `point` (torso bind space) refines one level deeper, still inside
   * the whole-body budget. Hysteresis keeps the focused region until the point leaves 1.25 × its footprint. Returns
   * the focused region id. A soft change: rebuilt by `flush` no sooner than the rebuild throttle allows.
   */
  setFocus(point: THREE.Vector3 | null, radiusMm?: number): string | null;
  readonly focusedRegion: string | null;
  /** Distance LOD: -1 steps every region down a level (soft change, throttled like focus); 0 is the preset. */
  setLodBias(bias: number): void;
  readonly lodBias: number;
  stats(): TorsoSurfaceRegionStats;
  /** Morph influences for the current pose, in morph-target order. */
  influencesFor(signals: Rig3DPoseSignals, out?: number[]): number[];
  correctiveIds(): string[];
  /** Rest shape after heights (what deformers start from). */
  basePositions(): Float32Array;
  baseNormals(): Float32Array;
  weldIds(): Uint32Array;
  readonly originalVertexCount: number;
  remap(): Uint32Array;
  /** Recompute normals for vertices whose position differs from the base, plus their one-ring. */
  recomputeMovedNormals(pos: Float32Array, normals: Float32Array): number;
  onRebuild(fn: () => void): () => void;
  /** Run a geometry stage (e.g. body ports) on every rebuild, after refinement and heights. */
  addStage(stage: Rig3DTorsoGeometryStage): () => void;
  /** Force a rebuild on the next flush. Soft changes wait for the rebuild throttle. */
  invalidate(soft?: boolean): void;
  /** Number of skin triangles (material 0) after the latest rebuild; stage triangles follow them. */
  readonly skinTriangleCount: number;
  dispose(): void;
}

export interface TorsoSurfaceRegionOptions {
  geometry: THREE.BufferGeometry;
  resolveAnchor: (name: Rig3DSurfaceAnchorName) => { origin: THREE.Vector3; normal: THREE.Vector3 } | null;
  maxSubdivision?: RegionRefineLevel;
  /** Extra triangles one region may add; unlimited by default. */
  triangleBudget?: number;
  restSignals?: Rig3DPoseSignals;
  /** Animated detail/tint channels shared with the skin material (T-2527). Without it channels stay static. */
  channels?: SurfaceChannels;
  /** Extra triangles for the whole body (T-2531); unlimited by default. */
  totalTriangleBudget?: number;
  morphBudget?: TorsoMorphBudget;
  /** Vertices of meshes that copy the torso's morph targets (skin appendages), for the morph memory budget. */
  extraMorphVertices?: () => number;
  /** Soft changes (focus, distance LOD) rebuild at most this often. Default 400 ms. */
  minRebuildIntervalMs?: number;
  now?: () => number;
  /** Where the dropped-corrective warning goes (once per distinct set). Default console.warn. */
  warn?: (message: string) => void;
}

interface RegionEntry {
  spec: Rig3DSurfaceRegionSpec;
  fp: Rig3DSurfaceFootprint;
  verts: Uint32Array;
  local: Float32Array;
  levels: number;
  /** Registration order, for corrective priority ties. */
  order: number;
}

/** Deepest internal level: the preset cap (3) plus a focus boost. */
const MAX_REFINE_LEVEL = 4;

/** A region as a geometry stage sees it on the refined mesh. */
export interface Rig3DTorsoEditRegion {
  id: string;
  spec: Rig3DSurfaceRegionSpec;
  footprint: Rig3DSurfaceFootprint;
  /** Vertices inside the footprint (pre-stage indices; stages only append, so they stay valid). */
  verts: Uint32Array;
  /** [u, v, w, r] per entry of `verts`, in mm. */
  local: Float32Array;
}

/**
 * Editable view of the torso during a rebuild, after refinement and heights. Stages may remove skin triangles, append
 * vertices (copying every attribute from a source vertex) and add triangles drawn with the second material.
 */
export interface Rig3DTorsoMeshEdit {
  readonly vertexCount: number;
  /** Skin triangles (material 0), editable in place. */
  triangles: number[];
  position(i: number, out?: THREE.Vector3): THREE.Vector3;
  normal(i: number, out?: THREE.Vector3): THREE.Vector3;
  uv(i: number): [number, number];
  skin(i: number): { indices: number[]; weights: number[] };
  weldId(i: number): number;
  region(id: string): Rig3DTorsoEditRegion | null;
  appendVertex(
    copyFrom: number,
    o: { position: THREE.Vector3; normal: THREE.Vector3; uv?: [number, number]; skin?: { indices: number[]; weights: number[] } },
  ): number;
  /** Triangles drawn with material 1 (mucosa). */
  addTriangles(tris: number[]): void;
  /** Region tint for an appended vertex; coverage 0..1. */
  setTint(i: number, r: number, g: number, b: number, coverage: number): void;
}

export interface Rig3DTorsoGeometryStage {
  id: string;
  apply(edit: Rig3DTorsoMeshEdit): void;
}

/** Keep the top four influences and renormalise. */
export function normalizeSkinInfluences(indices: number[], weights: number[]): { indices: number[]; weights: number[] } {
  const acc = new Map<number, number>();
  for (let k = 0; k < indices.length; k++) {
    const w = weights[k] ?? 0;
    if (w > 0) acc.set(indices[k]!, (acc.get(indices[k]!) ?? 0) + w);
  }
  const top = [...acc.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
  const sum = top.reduce((t, [, w]) => t + w, 0) || 1;
  const outI = [0, 0, 0, 0];
  const outW = [0, 0, 0, 0];
  top.forEach(([bone, w], k) => {
    outI[k] = bone;
    outW[k] = w / sum;
  });
  if (!top.length) outW[0] = 1;
  return { indices: outI, weights: outW };
}

function createMeshEdit(
  m: MeshData,
  entries: RegionEntry[],
  tints: Map<number, [number, number, number, number]>,
  extra: number[],
): Rig3DTorsoMeshEdit {
  const attr = (name: string) => m.attrs.find((x) => x.name === name);
  const P = attr('position')!.data;
  const N = attr('normal')!.data;
  const UV = attr('uv');
  const SW = attr('skinWeight');
  const SI = attr('skinIndex');
  return {
    get vertexCount() {
      return m.count;
    },
    get triangles() {
      return m.index;
    },
    set triangles(t: number[]) {
      m.index = t;
    },
    position: (i, out = new THREE.Vector3()) => out.set(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!),
    normal: (i, out = new THREE.Vector3()) => out.set(N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!),
    uv: (i) => (UV ? [UV.data[i * 2]!, UV.data[i * 2 + 1]!] : [0, 0]),
    skin: (i) => ({
      indices: SI ? [0, 1, 2, 3].map((k) => SI.data[i * 4 + k]!) : [0, 0, 0, 0],
      weights: SW ? [0, 1, 2, 3].map((k) => SW.data[i * 4 + k]!) : [1, 0, 0, 0],
    }),
    weldId: (i) => m.canon[i] ?? i,
    region: (id) => {
      const e = entries.find((x) => x.spec.id === id);
      return e ? { id, spec: e.spec, footprint: e.fp, verts: e.verts, local: e.local } : null;
    },
    appendVertex(src, o) {
      const i = m.count++;
      for (const at of m.attrs) {
        const sz = at.itemSize;
        for (let k = 0; k < sz; k++) at.data[i * sz + k] = at.data[src * sz + k]!;
      }
      P[i * 3] = o.position.x;
      P[i * 3 + 1] = o.position.y;
      P[i * 3 + 2] = o.position.z;
      N[i * 3] = o.normal.x;
      N[i * 3 + 1] = o.normal.y;
      N[i * 3 + 2] = o.normal.z;
      if (UV && o.uv) {
        UV.data[i * 2] = o.uv[0];
        UV.data[i * 2 + 1] = o.uv[1];
      }
      if (SW && SI && o.skin) {
        const n = normalizeSkinInfluences(o.skin.indices, o.skin.weights);
        for (let k = 0; k < 4; k++) {
          SI.data[i * 4 + k] = n.indices[k]!;
          SW.data[i * 4 + k] = n.weights[k]!;
        }
      }
      const key = weldKey(o.position.x, o.position.y, o.position.z);
      const c = m.weldKeys.get(key);
      if (c === undefined) {
        m.weldKeys.set(key, i);
        m.canon[i] = i;
      } else m.canon[i] = c;
      return i;
    },
    addTriangles(tris) {
      for (const t of tris) extra.push(t);
    },
    setTint(i, r, g, b, coverage) {
      tints.set(i, [r, g, b, Math.min(1, Math.max(0, coverage))]);
    },
  };
}

/**
 * Bake `regionDetail` / `regionDetail2` (one per layer slot: u, v in pattern units, pattern + 8 × channel, amplitude
 * mm) and `regionTintDyn` (channel, weight). Every footprint vertex carries its region's codes, even at zero
 * amplitude, so a triangle never interpolates between two patterns; where regions overlap, the stronger layer wins.
 */
export function bakeDetailAndDynamicTint(
  geo: THREE.BufferGeometry,
  count: number,
  entries: ReadonlyArray<{ spec: Rig3DSurfaceRegionSpec; verts: Uint32Array; local: Float32Array }>,
  channels?: SurfaceChannels,
): void {
  const slots = [new Float32Array(count * 4), new Float32Array(count * 4)];
  const best = [new Float32Array(count).fill(-1), new Float32Array(count).fill(-1)];
  const used = [false, false];
  const dyn = new Float32Array(count * 2);
  const bestDyn = new Float32Array(count);
  let anyDyn = false;
  for (const e of entries) {
    const layers = (e.spec.detail ?? []).slice(0, 2);
    layers.forEach((layer, slot) => {
      const pattern = SURFACE_DETAIL_PATTERN_IDS[layer.pattern];
      if (!pattern) return;
      const scale = Math.max(0.2, Number.isFinite(layer.scaleMm) ? layer.scaleMm : 1);
      const ch = Math.max(0, channels?.detailIndex(layer.channel) ?? 0);
      const code = pattern + SURFACE_DETAIL_CODE_STRIDE * ch;
      const ou = layer.offsetMm?.u ?? 0;
      const ov = layer.offsetMm?.v ?? 0;
      const out = slots[slot]!;
      const top = best[slot]!;
      for (let k = 0; k < e.verts.length; k++) {
        const i = e.verts[k]!;
        if (i >= count) continue;
        const u = e.local[k * 4]!;
        const v = e.local[k * 4 + 1]!;
        let a = 0;
        try {
          a = layer.strengthMm(u, v) * rimFade(e.local[k * 4 + 3]!);
        } catch {
          a = 0;
        }
        a = Number.isFinite(a) ? Math.max(0, Math.min(3, a)) : 0;
        if (a <= top[i]!) continue;
        top[i] = a;
        out[i * 4] = (u + ou) / scale;
        out[i * 4 + 1] = (v + ov) / scale;
        out[i * 4 + 2] = code;
        out[i * 4 + 3] = a;
        used[slot] = true;
      }
    });
    for (const layer of e.spec.dynamicTint ?? []) {
      const ch = channels?.tintIndex(layer.channel, layer.colorHex) ?? 0;
      if (ch <= 0) continue;
      for (let k = 0; k < e.verts.length; k++) {
        const i = e.verts[k]!;
        if (i >= count) continue;
        let w = 0;
        try {
          w = layer.weight(e.local[k * 4]!, e.local[k * 4 + 1]!) * rimFade(e.local[k * 4 + 3]!);
        } catch {
          w = 0;
        }
        w = Number.isFinite(w) ? Math.max(0, Math.min(1, w)) : 0;
        if (!(w > bestDyn[i]!)) continue;
        bestDyn[i] = w;
        dyn[i * 2] = ch;
        dyn[i * 2 + 1] = w;
        anyDyn = true;
      }
    }
  }
  (['regionDetail', 'regionDetail2'] as const).forEach((name, slot) => {
    if (used[slot]) geo.setAttribute(name, new THREE.BufferAttribute(slots[slot]!, 4));
    else if (geo.getAttribute(name)) geo.deleteAttribute(name);
  });
  if (anyDyn) geo.setAttribute('regionTintDyn', new THREE.BufferAttribute(dyn, 2));
  else if (geo.getAttribute('regionTintDyn')) geo.deleteAttribute('regionTintDyn');
}

export function createTorsoSurfaceRegions(opts: TorsoSurfaceRegionOptions): TorsoSurfaceRegionSystem {
  const geo = opts.geometry;
  const pristine = meshDataFromGeometry(geo);
  const originalVertexCount = pristine.count;
  const restSignals = opts.restSignals ?? REST_POSE_SIGNALS;
  let maxSub: RegionRefineLevel = opts.maxSubdivision ?? 3;
  let triangleBudget = Math.max(0, opts.triangleBudget ?? Infinity);
  const regions = new Map<string, RegionEntry>();
  let dirty = false;
  let built = false;
  let base = new Float32Array(geo.getAttribute('position').array as Float32Array);
  let baseNrm = new Float32Array(geo.getAttribute('normal').array as Float32Array);
  let weld = Uint32Array.from(pristine.canon);
  let correctives: Array<{ id: string; driver: (s: Rig3DPoseSignals) => number }> = [];
  const listeners = new Set<() => void>();
  const stages: Rig3DTorsoGeometryStage[] = [];
  let skinTriangleCount = pristine.index.length / 3;
  const pristineTriangles = pristine.index.length / 3;
  let totalBudget = Math.max(0, opts.totalTriangleBudget ?? Infinity);
  let morphBudget: TorsoMorphBudget = { maxTargets: Infinity, maxBytes: Infinity, ...(opts.morphBudget ?? {}) };
  const reserves = new Set<() => number>();
  const hintProviders = new Set<(regionId: string, frame: Rig3DSurfaceFrame) => Rig3DRefineHint[]>();
  const now = opts.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const minInterval = Math.max(0, opts.minRebuildIntervalMs ?? 400);
  let softDirty = false;
  let lastRebuildAt = -Infinity;
  let rebuilds = 0;
  let focusId: string | null = null;
  let lodBias = 0;
  let lastStageTriangles = 0;
  let addedTriangles = 0;
  let lastReserved = 0;
  let lastReservedMorphVertices = 0;
  let morphBytes = 0;
  let dropped: string[] = [];
  let warnedFor = '';
  let registrations = 0;
  const softReady = () => softDirty && now() - lastRebuildAt >= minInterval;

  const resolveFrame = (spec: Rig3DSurfaceRegionSpec): Rig3DSurfaceFrame => {
    if (spec.anchor instanceof THREE.Vector3) {
      return surfaceFrame(spec.anchor, spec.normal ?? nearestNormal(pristine, spec.anchor));
    }
    const a = opts.resolveAnchor(spec.anchor);
    if (!a) throw new Error(`Unknown surface anchor ${spec.anchor}`);
    return surfaceFrame(a.origin, spec.normal ?? a.normal);
  };

  /** Hints for a region from every provider, never throwing. */
  const hintsFor = (e: RegionEntry): Rig3DRefineHint[] => {
    const out: Rig3DRefineHint[] = [];
    for (const fn of hintProviders) {
      try {
        for (const h of fn(e.spec.id, e.fp.frame) ?? []) if (h?.point && h.radiusMm > 0) out.push(h);
      } catch {
        /* a failing provider adds nothing */
      }
    }
    return out;
  };
  const reservedNow = () => {
    let n = 0;
    for (const fn of reserves) n += Math.max(0, finiteOr0(fn));
    return n;
  };

  /**
   * Level-synchronous refinement inside the per-region and whole-body budgets. Every region that may go one level
   * deeper is planned first; regions with the same footprint size and cost (mirrored pairs) are admitted together or
   * not at all, so the two sides of the body always match. The focused region goes first.
   */
  const refineAll = (m: MeshData, entries: RegionEntry[], allowance: number): number => {
    const caps = entries.map((e) => {
      const boost = e.spec.id === focusId ? 1 : 0;
      const wanted = (e.spec.refineLevels ?? 1) + boost;
      return Math.max(0, Math.min(MAX_REFINE_LEVEL, wanted, maxSub + boost + lodBias));
    });
    const budgets = entries.map((e) => triangleBudget * (e.spec.id === focusId ? 4 : 1) * (lodBias < 0 ? 0.25 : 1));
    const spentBy = entries.map(() => 0);
    const tests = entries.map((e) =>
      regionRefineTest(e.spec, e.fp, {
        restSignals,
        hints: hintsFor(e),
        relaxFit: (e.spec.relax ?? 0) > 0 && isAdaptiveRegion(e.spec) ? relaxFitOf(m, e.fp) : null,
      }),
    );
    const done = entries.map(() => false);
    for (const e of entries) e.levels = 0;
    let spent = 0;
    const order = entries.map((_, i) => i).sort((a, b) => +(entries[b]!.spec.id === focusId) - +(entries[a]!.spec.id === focusId) || a - b);
    for (let level = 1; level <= MAX_REFINE_LEVEL; level++) {
      const cands: Array<{ i: number; cost: number }> = [];
      for (const i of order) {
        if (done[i] || caps[i]! < level || entries[i]!.levels !== level - 1) continue;
        const plan = planRefine(m, entries[i]!.fp, tests[i]);
        if (!plan) done[i] = true;
        else cands.push({ i, cost: plan.added });
      }
      const used = new Set<number>();
      for (const c of cands) {
        if (used.has(c.i)) continue;
        const e = entries[c.i]!;
        // Focus is deliberately one-sided: the focused region is never paired, or its unboosted mirror's budget would
        // veto the boost.
        const isFocus = (i: number) => entries[i]!.spec.id === focusId;
        const group = isFocus(c.i)
          ? [c]
          : cands.filter(
              (o) =>
                !used.has(o.i) &&
                !isFocus(o.i) &&
                Math.abs(o.cost - c.cost) <= Math.max(2, c.cost * 0.03) &&
                entries[o.i]!.fp.radiusMm.u === e.fp.radiusMm.u &&
                entries[o.i]!.fp.radiusMm.v === e.fp.radiusMm.v,
            );
        for (const o of group) used.add(o.i);
        const groupCost = group.reduce((t, o) => t + o.cost, 0);
        const fits = spent + groupCost <= allowance && group.every((o) => spentBy[o.i]! + o.cost <= budgets[o.i]!);
        if (!fits) {
          for (const o of group) done[o.i] = true;
          continue;
        }
        for (const o of group) {
          // Plan again: an earlier region this level may have changed the mesh under this one.
          const plan = planRefine(m, entries[o.i]!.fp, tests[o.i]);
          if (!plan) {
            done[o.i] = true;
            continue;
          }
          applyRefine(m, plan);
          spentBy[o.i]! += plan.added;
          spent += plan.added;
          entries[o.i]!.levels = level;
        }
      }
    }
    return spent;
  };

  const rebuild = (retry = true): void => {
    const entries = [...regions.values()];
    const reserved = reservedNow();
    const stageEstimate = lastStageTriangles;
    const m = cloneMeshData(pristine);
    refineAll(m, entries, Math.max(0, totalBudget - reserved - stageEstimate));
    const P = m.attrs.find((x) => x.name === 'position')!.data;
    const N = m.attrs.find((x) => x.name === 'normal')!.data;
    let count = m.count;

    // Region membership and tangent coordinates on the refined mesh.
    for (const e of entries) {
      const verts = footprintVerts(m, e.fp, (e.spec.relax ?? 0) > 0 ? UNTANGLE_CORE_R : 0);
      const local = new Float32Array(verts.length * 4);
      for (let k = 0; k < verts.length; k++) {
        const i = verts[k]!;
        const l = toSurfaceLocal(e.fp, P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
        local[k * 4] = l.u;
        local[k * 4 + 1] = l.v;
        local[k * 4 + 2] = l.w;
        local[k * 4 + 3] = l.r;
      }
      e.verts = verts;
      e.local = local;
    }

    const moved = new Uint8Array(count);
    // Relax: pull the base skin toward a smooth fitted surface, so small modelled features under the region go.
    for (const e of entries) {
      const relax = Math.max(0, Math.min(1, e.spec.relax ?? 0));
      const n = e.verts.length;
      if (!relax || n < 12) continue;
      // First unfold creases the skin has folded over itself: moving along the normal cannot.
      const untangled = untangleRegionFolds(P, N, m.index, m.canon, e.fp, e.verts);
      if (untangled.moved.length) {
        for (const i of untangled.moved) moved[i] = 1;
        for (let k = 0; k < n; k++) {
          const i = e.verts[k]!;
          const l = toSurfaceLocal(e.fp, P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
          e.local[k * 4] = l.u;
          e.local[k * 4 + 1] = l.v;
          e.local[k * 4 + 2] = l.w;
          e.local[k * 4 + 3] = l.r;
        }
      }
      const us = new Float64Array(n);
      const vs = new Float64Array(n);
      const ws = new Float64Array(n);
      const rs = new Float64Array(n);
      const nrmF = e.fp.frame.normal;
      for (let k = 0; k < n; k++) {
        us[k] = e.local[k * 4]!;
        vs[k] = e.local[k * 4 + 1]!;
        ws[k] = e.local[k * 4 + 2]!;
        rs[k] = e.local[k * 4 + 3]!;
      }
      const c = fitRelaxSurface(us, vs, ws, rs);
      if (!c) continue;
      for (let k = 0; k < n; k++) {
        const d = evalQuadratic(c, us[k]!, vs[k]!) - ws[k]!;
        const raw = Math.max(-RELAX_MAX_MM, Math.min(RELAX_MAX_MM, d));
        const dMm = raw * relax * relaxDepthWeight(d) * relaxFade(e.local[k * 4 + 3]!);
        if (Math.abs(dMm) < 1e-5) continue;
        const i = e.verts[k]!;
        P[i * 3] = P[i * 3]! + nrmF.x * dMm * MM;
        P[i * 3 + 1] = P[i * 3 + 1]! + nrmF.y * dMm * MM;
        P[i * 3 + 2] = P[i * 3 + 2]! + nrmF.z * dMm * MM;
        moved[i] = 1;
      }
    }
    // Relaxed skin moved along normals: refresh every region's tangent coordinates (other regions may overlap).
    if (moved.some((x) => x)) {
      for (const e of entries) {
        for (let k = 0; k < e.verts.length; k++) {
          const i = e.verts[k]!;
          const l = toSurfaceLocal(e.fp, P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
          e.local[k * 4] = l.u;
          e.local[k * 4 + 1] = l.v;
          e.local[k * 4 + 2] = l.w;
          e.local[k * 4 + 3] = l.r;
        }
      }
    }

    // Heights, baked along the rest normals: the relaxed skin's own, refreshed first. The pre-relax normals of a
    // flattened knob point sideways, and a height baked along them shears the dense triangles around an appendage root
    // into folds (the ink outline then sprays out of them).
    const restN = Float32Array.from(N);
    if (moved.some((x) => x)) recomputeWeldedNormals(P, m.index, m.canon, restN, moved);
    for (const e of entries) {
      if (!e.spec.height) continue;
      for (let k = 0; k < e.verts.length; k++) {
        const i = e.verts[k]!;
        let h = 0;
        try {
          h = e.spec.height(e.local[k * 4]!, e.local[k * 4 + 1]!, restSignals) * rimFade(e.local[k * 4 + 3]!);
        } catch {
          h = 0;
        }
        if (!Number.isFinite(h) || Math.abs(h) < 1e-6) continue;
        const d = Math.max(-40, Math.min(40, h)) * MM;
        P[i * 3] = P[i * 3]! + restN[i * 3]! * d;
        P[i * 3 + 1] = P[i * 3 + 1]! + restN[i * 3 + 1]! * d;
        P[i * 3 + 2] = P[i * 3 + 2]! + restN[i * 3 + 2]! * d;
        moved[i] = 1;
      }
    }
    let nrm = Float32Array.from(N);
    if (moved.some((x) => x)) recomputeWeldedNormals(P, m.index, m.canon, nrm, moved);
    for (let i = 0; i < nrm.length; i++) N[i] = nrm[i]!;

    // Geometry stages (ports): cut skin, append vertices, add second-material triangles.
    const stageTints = new Map<number, [number, number, number, number]>();
    const extra: number[] = [];
    const skinBeforeStages = m.index.length / 3;
    if (stages.length) {
      const edit = createMeshEdit(m, entries, stageTints, extra);
      for (const st of stages) {
        try {
          st.apply(edit);
        } catch {
          // A failing stage leaves the skin as it was for the remaining stages.
        }
      }
      count = m.count;
      nrm = Float32Array.from(N);
    }
    skinTriangleCount = m.index.length / 3;
    lastStageTriangles = Math.max(0, skinTriangleCount - skinBeforeStages + extra.length / 3);
    addedTriangles = skinTriangleCount + extra.length / 3 - pristineTriangles;
    lastReserved = reserved;
    // Stages (ports) cost more than the last build suggested: refine again with the measured stage cost.
    if (retry && addedTriangles + reserved > totalBudget && lastStageTriangles > stageEstimate) {
      rebuild(false);
      return;
    }

    writeMeshData(geo, m, extra);

    // Region tint: premultiplied "over" compositing. The w channel stores 1 - coverage, so a mesh that shares the
    // skin material without this attribute (GL default 0,0,0,1) reads as untinted.
    const tint = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) tint[i * 4 + 3] = 1;
    const color = new THREE.Color();
    const acc = new Float32Array(count * 4); // premultiplied rgb + coverage
    let anyTint = false;
    for (const e of entries) {
      for (const layer of e.spec.tint ?? []) {
        color.set(layer.colorHex);
        for (let k = 0; k < e.verts.length; k++) {
          const i = e.verts[k]!;
          let w = 0;
          try {
            w = layer.weight(e.local[k * 4]!, e.local[k * 4 + 1]!) * rimFade(e.local[k * 4 + 3]!);
          } catch {
            w = 0;
          }
          if (!(w > 0)) continue;
          w = Math.min(1, w);
          anyTint = true;
          acc[i * 4] = acc[i * 4]! * (1 - w) + color.r * w;
          acc[i * 4 + 1] = acc[i * 4 + 1]! * (1 - w) + color.g * w;
          acc[i * 4 + 2] = acc[i * 4 + 2]! * (1 - w) + color.b * w;
          acc[i * 4 + 3] = acc[i * 4 + 3]! * (1 - w) + w;
        }
      }
    }
    if (anyTint) {
      for (let i = 0; i < count; i++) {
        const a = acc[i * 4 + 3]!;
        if (a <= 0) continue;
        tint[i * 4] = acc[i * 4]! / a;
        tint[i * 4 + 1] = acc[i * 4 + 1]! / a;
        tint[i * 4 + 2] = acc[i * 4 + 2]! / a;
        tint[i * 4 + 3] = 1 - a;
      }
    }
    for (const [i, [r, g, b, cov]] of stageTints) {
      if (i >= count) continue;
      tint[i * 4] = r;
      tint[i * 4 + 1] = g;
      tint[i * 4 + 2] = b;
      tint[i * 4 + 3] = 1 - cov;
    }
    geo.setAttribute('regionTint', new THREE.BufferAttribute(tint, 4));
    bakeDetailAndDynamicTint(geo, count, entries, opts.channels);

    // Pose correctives as relative morph targets, with matching normal deltas. Over the corrective or morph memory
    // budget, the highest priority ones stay (ties: registration order) and the rest are dropped with one warning.
    const morphPos: THREE.BufferAttribute[] = [];
    const morphNrm: THREE.BufferAttribute[] = [];
    correctives = [];
    const pv = new THREE.Vector3();
    const all: Array<{ e: RegionEntry; c: Rig3DSurfaceCorrective; seq: number }> = [];
    for (const e of [...entries].sort((a, b) => a.order - b.order)) {
      for (const c of e.spec.correctives ?? []) all.push({ e, c, seq: all.length });
    }
    lastReservedMorphVertices = Math.max(
      0,
      finiteOr0(() => opts.extraMorphVertices?.() ?? 0),
    );
    const perTarget = morphTextureBytes(count, 1, true) + morphTextureBytes(lastReservedMorphVertices, 1, false);
    const byMemory = morphBudget.maxBytes === Infinity ? Infinity : Math.floor(morphBudget.maxBytes / Math.max(1, perTarget));
    const keepCount = Math.max(0, Math.min(morphBudget.maxTargets, byMemory));
    const ranked = all.slice().sort((a, b) => (b.c.priority ?? 0) - (a.c.priority ?? 0) || a.seq - b.seq);
    const kept = new Set(ranked.slice(0, keepCount));
    dropped = ranked.slice(keepCount).map((x) => `${x.e.spec.id}:${x.c.id}`);
    if (dropped.length) {
      const sig = dropped.join('|');
      if (sig !== warnedFor) {
        warnedFor = sig;
        const msg = `Anatomy Detail: ${dropped.length} morph corrective(s) over budget (${keepCount} kept): ${dropped.join(', ')}`;
        try {
          (opts.warn ?? ((x: string) => globalThis.console?.warn(x)))(msg);
        } catch {
          /* warning is best effort */
        }
      }
    }
    for (const { e, c } of all.filter((x) => kept.has(x))) {
      {
        const dpos = new Float32Array(count * 3);
        const mask = new Uint8Array(count);
        for (let k = 0; k < e.verts.length; k++) {
          const i = e.verts[k]!;
          pv.set(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
          let d: THREE.Vector3 | undefined;
          try {
            d = c.delta(pv, e.local[k * 4]!, e.local[k * 4 + 1]!, e.fp.frame);
          } catch {
            d = undefined;
          }
          if (!d || !Number.isFinite(d.x + d.y + d.z)) continue;
          const fade = rimFade(e.local[k * 4 + 3]!);
          dpos[i * 3] = d.x * MM * fade;
          dpos[i * 3 + 1] = d.y * MM * fade;
          dpos[i * 3 + 2] = d.z * MM * fade;
          if (dpos[i * 3] || dpos[i * 3 + 1] || dpos[i * 3 + 2]) mask[i] = 1;
        }
        const posC = Float32Array.from(P);
        for (let i = 0; i < posC.length; i++) posC[i] = posC[i]! + dpos[i]!;
        const nrmC = Float32Array.from(nrm);
        recomputeWeldedNormals(posC, m.index, m.canon, nrmC, mask);
        const dn = new Float32Array(count * 3);
        for (let i = 0; i < dn.length; i++) dn[i] = nrmC[i]! - nrm[i]!;
        const pa = new THREE.BufferAttribute(dpos, 3);
        pa.name = `${e.spec.id}:${c.id}`;
        morphPos.push(pa);
        morphNrm.push(new THREE.BufferAttribute(dn, 3));
        correctives.push({ id: `${e.spec.id}:${c.id}`, driver: c.driver });
      }
    }
    geo.morphAttributes = morphPos.length ? { position: morphPos, normal: morphNrm } : {};
    geo.morphTargetsRelative = true;
    morphBytes = morphTextureBytes(count, morphPos.length, true);

    base = Float32Array.from(P);
    baseNrm = nrm;
    weld = Uint32Array.from(m.canon);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    dirty = false;
    softDirty = false;
    lastRebuildAt = now();
    rebuilds++;
    built = true;
    for (const fn of listeners) {
      try {
        fn();
      } catch {
        /* keep other listeners running */
      }
    }
  };

  const system: TorsoSurfaceRegionSystem = {
    register(spec) {
      if (!spec?.id) throw new Error('Surface region needs an id');
      const frame = resolveFrame(spec);
      const entry: RegionEntry = {
        spec,
        fp: footprintOf(frame, spec),
        verts: new Uint32Array(0),
        local: new Float32Array(0),
        levels: 0,
        order: registrations++,
      };
      regions.set(spec.id, entry);
      dirty = true;
      return {
        id: spec.id,
        frame: entry.fp.frame,
        regionVerts: () => {
          if (dirty) rebuild();
          return entry.verts;
        },
        regionLocal: () => {
          if (dirty) rebuild();
          return entry.local;
        },
        refineLevel: () => {
          if (dirty) rebuild();
          return entry.levels;
        },
        dispose: () => {
          if (regions.get(spec.id) === entry) system.unregister(spec.id);
        },
      };
    },
    unregister(id) {
      const removed = regions.delete(id);
      if (removed) dirty = true;
      if (removed && focusId === id) focusId = null;
      return removed;
    },
    get dirty() {
      return dirty || softReady();
    },
    flush() {
      if (!dirty && !softReady()) return false;
      rebuild();
      return true;
    },
    setTotalTriangleBudget(triangles) {
      const next = Math.max(0, Number.isFinite(triangles) ? triangles : Infinity);
      if (next === totalBudget) return;
      totalBudget = next;
      if (regions.size || stages.length) dirty = true;
    },
    setMorphBudget(budget) {
      const next = { maxTargets: Math.max(0, budget.maxTargets), maxBytes: Math.max(0, budget.maxBytes) };
      if (next.maxTargets === morphBudget.maxTargets && next.maxBytes === morphBudget.maxBytes) return;
      morphBudget = next;
      if (regions.size) dirty = true;
    },
    addTriangleReserve(fn) {
      reserves.add(fn);
      return () => {
        reserves.delete(fn);
      };
    },
    addRefineHint(fn) {
      hintProviders.add(fn);
      if (regions.size) dirty = true;
      return () => {
        if (hintProviders.delete(fn) && regions.size) dirty = true;
      };
    },
    setFocus(point, radiusMm = 0) {
      let next: string | null = null;
      if (point) {
        const reach = (e: RegionEntry, slack: number) => {
          const l = toSurfaceLocal(e.fp, point.x, point.y, point.z);
          const pad = Math.max(0, radiusMm) * 0.5;
          const r = Math.hypot(l.u / (e.fp.radiusMm.u + pad), l.v / (e.fp.radiusMm.v + pad));
          return r <= slack && Math.abs(l.w) <= e.fp.radiusMm.depth * slack + pad ? r : Infinity;
        };
        const current = focusId ? regions.get(focusId) : undefined;
        // Hysteresis: keep the focused region until the point is well outside it.
        if (current && reach(current, 1.25) < Infinity) next = focusId;
        else {
          // The most specific region holding the point: smallest footprint.
          let bestArea = Infinity;
          for (const e of regions.values()) {
            if (reach(e, 1) === Infinity) continue;
            const area = e.fp.radiusMm.u * e.fp.radiusMm.v;
            if (area < bestArea) {
              bestArea = area;
              next = e.spec.id;
            }
          }
        }
      }
      if (next !== focusId) {
        focusId = next;
        softDirty = true;
      }
      return focusId;
    },
    get focusedRegion() {
      return focusId;
    },
    setLodBias(bias) {
      const next = Math.max(-1, Math.min(0, Math.round(bias) || 0));
      if (next === lodBias) return;
      lodBias = next;
      if (regions.size) softDirty = true;
    },
    get lodBias() {
      return lodBias;
    },
    stats: () => ({
      addedTriangles,
      stageTriangles: lastStageTriangles,
      reservedTriangles: lastReserved,
      reservedMorphVertices: lastReservedMorphVertices,
      morphTargets: correctives.length,
      morphBytes,
      droppedCorrectives: dropped.slice(),
      rebuilds,
    }),
    setMaxSubdivision(levels) {
      if (levels === maxSub) return;
      maxSub = levels;
      if (regions.size) dirty = true;
    },
    setTriangleBudget(triangles) {
      const next = Math.max(0, Number.isFinite(triangles) ? triangles : Infinity);
      if (next === triangleBudget) return;
      triangleBudget = next;
      if (regions.size) dirty = true;
    },
    influencesFor(signals, out = []) {
      out.length = correctives.length;
      for (let i = 0; i < correctives.length; i++) {
        let v = 0;
        try {
          v = correctives[i]!.driver(signals);
        } catch {
          v = 0;
        }
        out[i] = Number.isFinite(v) ? Math.max(-1, Math.min(1.5, v)) : 0;
      }
      return out;
    },
    correctiveIds: () => correctives.map((c) => c.id),
    basePositions: () => base,
    baseNormals: () => baseNrm,
    weldIds: () => weld,
    originalVertexCount,
    remap: () => identityRemap(originalVertexCount),
    recomputeMovedNormals(pos, normals) {
      const count = Math.min(weld.length, pos.length / 3);
      const mask = new Uint8Array(count);
      let any = false;
      for (let i = 0; i < count; i++) {
        if (pos[i * 3] !== base[i * 3] || pos[i * 3 + 1] !== base[i * 3 + 1] || pos[i * 3 + 2] !== base[i * 3 + 2]) {
          mask[i] = 1;
          any = true;
        }
      }
      if (!any) return 0;
      const index = geo.index ? (geo.index.array as ArrayLike<number>) : identityRemap(count);
      return recomputeWeldedNormals(pos, index, weld, normals, mask);
    },
    onRebuild(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    addStage(stage) {
      stages.push(stage);
      dirty = true;
      return () => {
        const i = stages.indexOf(stage);
        if (i >= 0) {
          stages.splice(i, 1);
          dirty = true;
        }
      };
    },
    invalidate(soft = false) {
      if (soft) softDirty = true;
      else dirty = true;
    },
    get skinTriangleCount() {
      return skinTriangleCount;
    },
    dispose() {
      regions.clear();
      listeners.clear();
      stages.length = 0;
      reserves.clear();
      hintProviders.clear();
      if (built) {
        writeMeshData(geo, pristine);
        geo.deleteAttribute('regionTint');
        geo.deleteAttribute('regionDetail');
        geo.deleteAttribute('regionDetail2');
        geo.deleteAttribute('regionTintDyn');
        geo.morphAttributes = {};
      }
    },
  };
  return system;
}
