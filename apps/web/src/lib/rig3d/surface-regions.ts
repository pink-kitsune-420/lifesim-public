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
import type { RegionRefineLevel } from './anatomy-detail';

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
export function fitQuadraticSurface(u: ArrayLike<number>, v: ArrayLike<number>, w: ArrayLike<number>, n: number): number[] | null {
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
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) A[i]![j]! += row[i]! * row[j]!;
      A[i]![6]! += row[i]! * w[k]!;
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

/**
 * One level of red-green refinement. Triangles whose centroid is in the footprint (red) split into four; closure
 * promotes any triangle with two or more split edges to red; triangles left with exactly one split edge (green) are
 * bisected. Edges are matched by welded vertex ids, so both sides of a UV seam split together and no T-junction or
 * crack appears. Returns the number of red triangles.
 */
/** Triangles whose centroid lies in the footprint (the ones refineOnce splits 1 → 4). */
function footprintTriangleCount(m: MeshData, fp: Rig3DSurfaceFootprint): number {
  const P = m.attrs.find((x) => x.name === 'position')!.data;
  const tris = m.index;
  let n = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t]! * 3;
    const b = tris[t + 1]! * 3;
    const c = tris[t + 2]! * 3;
    const e1x = P[b]! - P[a]!;
    const e1y = P[b + 1]! - P[a + 1]!;
    const e1z = P[b + 2]! - P[a + 2]!;
    const e2x = P[c]! - P[a]!;
    const e2y = P[c + 1]! - P[a + 1]!;
    const e2z = P[c + 2]! - P[a + 2]!;
    const l = toSurfaceLocal(fp, (P[a]! + P[b]! + P[c]!) / 3, (P[a + 1]! + P[b + 1]! + P[c + 1]!) / 3, (P[a + 2]! + P[b + 2]! + P[c + 2]!) / 3);
    if (inFootprint(fp, l, e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x)) n++;
  }
  return n;
}

/**
 * Deepest level up to `wanted` whose added triangles fit `budget`. Each level splits every footprint triangle into
 * four (+3) and its closure adds about 10 % more, so the estimate needs only the current footprint count.
 */
function refineLevelsWithinBudget(m: MeshData, fp: Rig3DSurfaceFootprint, wanted: number, budget: number): number {
  if (wanted <= 0) return 0;
  if (!Number.isFinite(budget)) return wanted;
  const base = footprintTriangleCount(m, fp);
  let cost = 0;
  let levels = 0;
  for (let l = 0; l < wanted; l++) {
    cost += base * 4 ** l * 3.3;
    if (cost > budget) break;
    levels++;
  }
  return levels;
}

function refineOnce(m: MeshData, fp: Rig3DSurfaceFootprint): number {
  const P = m.attrs.find((x) => x.name === 'position')!.data;
  const tris = m.index;
  const nt = tris.length / 3;
  const red = new Uint8Array(nt);
  const split = new Set<number>();
  const ek = (a: number, b: number) => {
    const ca = m.canon[a]!;
    const cb = m.canon[b]!;
    return ca < cb ? ca * EDGE_K + cb : cb * EDGE_K + ca;
  };
  const markRed = (t: number) => {
    red[t] = 1;
    const a = tris[t * 3]!;
    const b = tris[t * 3 + 1]!;
    const c = tris[t * 3 + 2]!;
    split.add(ek(a, b));
    split.add(ek(b, c));
    split.add(ek(c, a));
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
    if (inFootprint(fp, toSurfaceLocal(fp, cx, cy, cz), nx, ny, nz)) {
      markRed(t);
      redCount++;
    }
  }
  if (redCount === 0) return 0;
  for (let changed = true; changed;) {
    changed = false;
    for (let t = 0; t < nt; t++) {
      if (red[t]) continue;
      const a = tris[t * 3]!;
      const b = tris[t * 3 + 1]!;
      const c = tris[t * 3 + 2]!;
      const n = +split.has(ek(a, b)) + +split.has(ek(b, c)) + +split.has(ek(c, a));
      if (n >= 2) {
        markRed(t);
        changed = true;
      }
    }
  }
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
  return redCount;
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
export function refineTorsoRegion(geo: THREE.BufferGeometry, spec: Rig3DSurfaceRegionSpec, levels: RegionRefineLevel): Rig3DRefineResult {
  if (!(spec.anchor instanceof THREE.Vector3)) throw new Error('refineTorsoRegion: pass a point anchor, or register the region on a rig');
  const before = geo.getAttribute('position').count;
  const m = meshDataFromGeometry(geo);
  const normal = spec.normal ?? nearestNormal(m, spec.anchor);
  const fp = footprintOf(surfaceFrame(spec.anchor, normal), spec);
  for (let l = 0; l < levels; l++) refineOnce(m, fp);
  writeMeshData(geo, m);
  return { remap: identityRemap(before), regionVerts: footprintVerts(m, fp) };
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

function footprintVerts(m: MeshData, fp: Rig3DSurfaceFootprint): Uint32Array {
  const P = m.attrs.find((x) => x.name === 'position')!.data;
  const N = m.attrs.find((x) => x.name === 'normal')?.data;
  const out: number[] = [];
  for (let i = 0; i < m.count; i++) {
    const l = toSurfaceLocal(fp, P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
    if (N ? inFootprint(fp, l, N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!) : inFootprint(fp, l)) out.push(i);
  }
  return Uint32Array.from(out);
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

export interface TorsoSurfaceRegionSystem {
  register(spec: Rig3DSurfaceRegionSpec): Rig3DSurfaceRegionHandle;
  unregister(id: string): boolean;
  readonly dirty: boolean;
  /** Rebuild the torso if regions or the subdivision cap changed. Returns true when geometry was rewritten. */
  flush(): boolean;
  setMaxSubdivision(levels: RegionRefineLevel): void;
  /** Extra triangles one region may add (see `AnatomyDetailPreset.regionTriangleBudget`). */
  setTriangleBudget(triangles: number): void;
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
  /** Force a rebuild on the next flush (a stage's inputs changed). */
  invalidate(): void;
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
}

interface RegionEntry {
  spec: Rig3DSurfaceRegionSpec;
  fp: Rig3DSurfaceFootprint;
  verts: Uint32Array;
  local: Float32Array;
  levels: number;
}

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

  const resolveFrame = (spec: Rig3DSurfaceRegionSpec): Rig3DSurfaceFrame => {
    if (spec.anchor instanceof THREE.Vector3) {
      return surfaceFrame(spec.anchor, spec.normal ?? nearestNormal(pristine, spec.anchor));
    }
    const a = opts.resolveAnchor(spec.anchor);
    if (!a) throw new Error(`Unknown surface anchor ${spec.anchor}`);
    return surfaceFrame(a.origin, spec.normal ?? a.normal);
  };

  const rebuild = () => {
    const m = cloneMeshData(pristine);
    const entries = [...regions.values()];
    for (const e of entries) {
      e.levels = refineLevelsWithinBudget(m, e.fp, Math.min(e.spec.refineLevels ?? 1, maxSub), triangleBudget);
      for (let l = 0; l < e.levels; l++) refineOnce(m, e.fp);
    }
    const P = m.attrs.find((x) => x.name === 'position')!.data;
    const N = m.attrs.find((x) => x.name === 'normal')!.data;
    let count = m.count;

    // Region membership and tangent coordinates on the refined mesh.
    for (const e of entries) {
      const verts = footprintVerts(m, e.fp);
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
      const us = new Float64Array(n);
      const vs = new Float64Array(n);
      const ws = new Float64Array(n);
      for (let k = 0; k < n; k++) {
        us[k] = e.local[k * 4]!;
        vs[k] = e.local[k * 4 + 1]!;
        ws[k] = e.local[k * 4 + 2]!;
      }
      const c = fitQuadraticSurface(us, vs, ws, n);
      if (!c) continue;
      const nrmF = e.fp.frame.normal;
      for (let k = 0; k < n; k++) {
        const x = us[k]!;
        const y = vs[k]!;
        const fit = c[0]! + c[1]! * x + c[2]! * y + c[3]! * x * x + c[4]! * x * y + c[5]! * y * y;
        const dMm = (fit - ws[k]!) * relax * rimFade(e.local[k * 4 + 3]!);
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

    // Heights, baked along the rest normals.
    const restN = N.slice();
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

    // Pose correctives as relative morph targets, with matching normal deltas.
    const morphPos: THREE.BufferAttribute[] = [];
    const morphNrm: THREE.BufferAttribute[] = [];
    correctives = [];
    const pv = new THREE.Vector3();
    for (const e of entries) {
      for (const c of e.spec.correctives ?? []) {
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

    base = Float32Array.from(P);
    baseNrm = nrm;
    weld = Uint32Array.from(m.canon);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    dirty = false;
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
      const entry: RegionEntry = { spec, fp: footprintOf(frame, spec), verts: new Uint32Array(0), local: new Float32Array(0), levels: 0 };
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
      return removed;
    },
    get dirty() {
      return dirty;
    },
    flush() {
      if (!dirty) return false;
      rebuild();
      return true;
    },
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
    invalidate() {
      dirty = true;
    },
    get skinTriangleCount() {
      return skinTriangleCount;
    },
    dispose() {
      regions.clear();
      listeners.clear();
      stages.length = 0;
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
