import { measure } from '../studio/profile';
import { MAX_FOLD_REPAIR_STEP, repairFoldedFaces } from './fold-repair';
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
import { computeGeometryBounds } from './geometry-bounds';
import type { SurfaceBulgeOptions } from './mesh-quality';

const MM = 0.001;

export type Rig3DSurfaceAnchorName =
  'pelvisAnterior' | 'pelvisInferior' | 'pelvisPosterior' | 'perinealBridge' | 'pelvisUpper' | 'abdomenMid' | 'chestL' | 'chestR';

export interface Rig3DPoseSignals {
  /** Thigh flexion relative to the pelvis in radians (+ = thigh forward), 0 at the rest pose. */
  hipFlexL: number;
  hipFlexR: number;
  /** Knee flexion in radians. Older signal providers may omit these. */
  kneeFlexL?: number;
  kneeFlexR?: number;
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
  kneeFlexL: 0,
  kneeFlexR: 0,
  hipAbductL: 0,
  hipAbductR: 0,
  pelvisTilt: 0,
  cleftSpread01: 0,
  thighGap01: 0,
});

export interface Rig3DSurfaceTintLayer {
  /** A broad cosmetic wash can use the existing sampling density. */
  refine?: boolean;
  /** Keep the authored refinement field when a pigment is switched off. */
  visible?: boolean;
  colorHex: string;
  /** 0..1 coverage at tangent coordinates (mm). Layers composite in order, later over earlier. */
  weight: (u: number, v: number) => number;
  /**
   * Draw this layer per pixel as a soft disc instead of per vertex (T-2555): coverage `strength` inside `innerMm`,
   * fading to 0 at `outerMm` (radius √(u² + (v / vScale)²) round `centerMm`). Per-vertex colour across coarse triangles
   * draws a disc's edge as a star; per pixel the edge is round at every Anatomy Detail level. A disc lies beneath the
   * per-vertex layers (which keep their own order); `weight` is then only read by tools that sample the layer.
   * Where two regions' discs overlap, the one nearer its own region's centre wins.
   */
  disc?: { innerMm: number; outerMm: number; strength?: number; vScale?: number; centerMm?: { u?: number; v?: number } };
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
  /** Follow the first static disc per pixel. The weight function remains the fallback on older rigs. */
  useDisc?: boolean;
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
  /** Include vertices facing away inside the same depth window in the
   * region membership. Useful for correctives spanning a joint. Does
   * not change triangle selection, subdivision or material sidedness. */
  includeBackfaces?: boolean;
  /** Signed height (mm) along the normal; + = outward mound, - = recess. Baked at the rest signals, faded at the rim. */
  height?: (u: number, v: number, signals: Rig3DPoseSignals) => number;
  /** Blend the displacement vector from vertex normal (0) to footprint normal (1) across a sharp crease. */
  heightFrameMix?: (u: number, v: number) => number;
  tint?: Rig3DSurfaceTintLayer[];
  correctives?: Rig3DSurfaceCorrective[];
  /**
   * 0..1: before `height`, blend the base skin toward a smooth quadratic surface fitted over the footprint. Removes
   * modelled features smaller than the footprint (so a region replaces them rather than stacking on them) while
   * keeping the larger curvature. Faded to nothing at the rim. Default 0.
   */
  relax?: number;
  /**
   * Keep the relaxed surface from curving inward (T-2546): a crease or hollow around the feature can bend the fitted
   * surface into a dish, so the skin sinks where the feature was. With this set, inward curvature in the fit is
   * straightened out (a straight line in that direction), and outward curvature is kept. For features on skin that
   * bulges outward. Default false.
   */
  relaxConvex?: boolean;
  /**
   * The surface relax pulls toward (T-2546). 'quadratic' (default) fits one quadratic over the footprint.
   * 'thin-plate' samples the skin in a band just inside the rim (0.78–1 of the radius) and fills the inside with the
   * surface of least bending that meets it (a thin-plate spline), so the relaxed patch carries on the body's own slope
   * and curvature from every side instead of reading as a flatter disc with a ring at its edge. Use it for large
   * footprints on skin whose curvature changes across the footprint. `relaxConvex` still sets the lift limit.
   */
  /**
   * 'low-pass' (T-2546) keeps every shape broader than `relaxScaleMm` and removes only what is narrower: a small
   * modelled knob, the crease beside it and other fine detail. The skin heights are smoothed with an area-weighted local
   * plane fit (a Gaussian of width `relaxScaleMm`), so a broad mound, a slope or a curve under the footprint is kept as
   * it is and there is no edge where the relaxed patch meets the rest of the body.
   */
  relaxSurface?: 'quadratic' | 'thin-plate' | 'low-pass';
  /**
   * Width (mm) below which `relaxSurface: 'low-pass'` removes features. Default 7. The low-pass keeps slopes and
   * curvature (a local quadratic fit, T-2547), so a dome's summit under the footprint is not lowered.
   */
  relaxScaleMm?: number;
  /**
   * Fit audit (T-2547): the rig's mesh-quality report adds `bulge` for this region, which says whether a disc of
   * `innerMm` round the centre (leaving out `excludeMm`, e.g. under an appendage) rises above, follows or caves below
   * the skin round it (ring out to `outerMm`, default 1.8 × innerMm). Measuring only; changes nothing.
   * `minDiskSamples` and `minRingSamples` make a coarse mesh report nothing rather than noise (T-2552).
   */
  auditBulge?: Pick<SurfaceBulgeOptions, 'innerMm' | 'outerMm' | 'excludeMm' | 'minDiskSamples' | 'minRingSamples'>;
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
  /**
   * Adaptive regions also split a triangle whose rest skin bends across it: two of its corner normals differ by more
   * than this angle (degrees). The base body's own curvature (a fold, a mound shaped by body morphs) is then drawn
   * with small triangles, which no height, tint or deformer field would ask for (T-2550). Off by default.
   */
  refineBendDeg?: number;
  /**
   * Fair creases in the rest skin (T-2550): after refinement, vertices round edges whose two triangles meet at more
   * than this angle (degrees), and two rings round them, are smoothed along their normals (Taubin steps, which do not
   * shrink the shape), fading out before the footprint rim. A crease the base body models as a sharp line (where a
   * mound meets the wall under it) is drawn as the soft roll it is. Off by default.
   */
  fairBendDeg?: number;
  /** Redistribute joint weights across short edges in a sculpted patch, before spring painting. Disabled by default. */
  skinSmoothing?: boolean;
  /** Optional shading blend (0..1) at local coordinates in mm. Leaves positions and hard folds intact. */
  normalSmoothing?: (u: number, v: number) => number;
  /** Taubin step pairs for `fairBendDeg` (default 6). */
  fairIterations?: number;
  /** Rings round a crease that `fairBendDeg` smooths too, fading out (default 2): a wider band for a broader roll. */
  fairRings?: number;
  /**
   * Creases along edges longer than this (mm) are left as they are (default: no limit). Triangles that coarse cannot
   * draw a round roll; moving their corners only moves the crease.
   */
  fairMaxEdgeMm?: number;
  /**
   * Where `fairBendDeg` and `refineBendDeg` apply, 0..1 by tangent coordinates (mm); default everywhere. Keeps them off
   * creases another part owns (where the arm meets the torso).
   */
  fairWeight?: (u: number, v: number) => number;
  /**
   * Flip edges inside the footprint, before and after refinement, toward well-shaped triangles on the final (deformed)
   * skin (T-2546). Long slivers fanned out by the base mesh shade as creases however finely they are split; flips
   * replace them without adding triangles. A flip never folds a triangle or sharpens the crease between the pair.
   */
  retriangulate?: boolean;
}

/** A point (torso bind space) that wants dense skin around it, e.g. a skin appendage root or a port rim. */
export interface Rig3DRefineHint {
  point: THREE.Vector3;
  radiusMm: number;
  /**
   * Flatten the region's skin within this tangent-plane radius (mm) of `point` onto the plane of the ring just outside
   * it (T-2546). For what covers the skin there, such as a skin appendage's root: any pit or knob left under it would
   * only show as a fold or an ink fleck through the seam.
   */
  flattenMm?: number;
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
  midpointParents: number[];
  count: number;
  attrs: AttrData[];
  index: number[];
  /** Weld id per vertex: the first vertex at the same position. UV seams duplicate vertices; this joins them. */
  canon: number[];
  weldKeys: Map<number | string, number>;
  originalKeys?: ReadonlyMap<number | string, number>;
}

// Preserve the 10 µm weld grid. A point on the usual body fits in 18 + 18 + 17 bits,
// exactly representable in a JS number. Other spaces keep the unrestricted key.
function weldKey(x: number, y: number, z: number): number | string {
  const a = Math.round(x * 1e5),
    b = Math.round(y * 1e5),
    c = Math.round(z * 1e5);
  if (a >= -131072 && a < 131072 && b >= -32768 && b < 229376 && c >= -65536 && c < 65536)
    return ((a + 131072) * 262144 + b + 32768) * 131072 + c + 65536;
  return `${a},${b},${c}`;
}

// The planner grows these buffers with new vertices and keeps intermediate
// values as doubles. Copy directly without going through typed-array iterators.
function growable(values: ArrayLike<number>): number[] {
  const result = new Array<number>(values.length);
  for (let i = 0; i < result.length; i++) result[i] = values[i]!;
  return result;
}

function meshDataFromGeometry(geo: THREE.BufferGeometry): MeshData {
  const attrs: AttrData[] = [];
  for (const [name, attr] of Object.entries(geo.attributes)) {
    // Rebuilt from regions every time.
    if (
      name === 'regionTint' ||
      name === 'regionDetail' ||
      name === 'regionDetail2' ||
      name === 'regionTintDyn' ||
      name === 'regionDisc' ||
      name === 'regionDiscColor'
    )
      continue;
    const a = attr as THREE.BufferAttribute;
    attrs.push({
      name,
      itemSize: a.itemSize,
      normalized: a.normalized,
      ctor: (a.array as Float32Array).constructor as TypedArrayCtor,
      data: growable(a.array),
    });
  }
  const pos = geo.getAttribute('position');
  const count = pos.count;
  const index = geo.index ? growable(geo.index.array) : Array.from({ length: count }, (_, i) => i);
  const canon: number[] = new Array(count);
  const weldKeys = new Map<number | string, number>();
  for (let i = 0; i < count; i++) {
    const k = weldKey(pos.getX(i), pos.getY(i), pos.getZ(i));
    const c = weldKeys.get(k);
    if (c === undefined) {
      weldKeys.set(k, i);
      canon[i] = i;
    } else canon[i] = c;
  }
  return { count, attrs, index, canon, weldKeys, midpointParents: [] };
}

function cloneMeshData(m: MeshData): MeshData {
  return {
    count: m.count,
    midpointParents: m.midpointParents.slice(),
    attrs: m.attrs.map((a) => ({ ...a, data: a.data.slice() })),
    index: m.index.slice(),
    canon: m.canon.slice(),
    // Each plan starts from the pristine surface. Only its appended welds are mutable.
    originalKeys: m.weldKeys,
    weldKeys: new Map(),
  };
}

function writeMeshData(
  geo: THREE.BufferGeometry,
  m: MeshData,
  extra: number[] = [],
  groupRuns?: Array<{ start: number; count: number; materialIndex: number }>,
): void {
  for (const a of m.attrs) {
    geo.setAttribute(a.name, new THREE.BufferAttribute(new a.ctor(a.data), a.itemSize, a.normalized));
  }
  const IndexCtor = m.count > 65535 ? Uint32Array : Uint16Array;
  const all = extra.length ? m.index.concat(extra) : m.index;
  geo.setIndex(new THREE.BufferAttribute(new IndexCtor(all), 1));
  geo.clearGroups();
  // Stage triangles (port canals) draw with material 1+ (default mucosa, or per-port materialKey runs).
  if (extra.length) {
    geo.addGroup(0, m.index.length, 0);
    if (groupRuns?.length) {
      for (const r of groupRuns) geo.addGroup(r.start, r.count, r.materialIndex);
    } else {
      geo.addGroup(m.index.length, extra.length, 1);
    }
  }
}

const EDGE_K = 2 ** 22;

/** Refinement never splits a triangle into edges shorter than this (T-2546). */
export const MIN_REFINE_EDGE_MM = 0.8;

/** Create the midpoint of edge a-b, interpolating every attribute. Positions bulge along the normals (Hermite). */
function makeMidpoint(m: MeshData, a: number, b: number): number {
  const i = m.count++;
  m.midpointParents.push(a, b);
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
    const c = m.originalKeys?.get(key) ?? m.weldKeys.get(key);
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
  /** Green triangles: not red, with one split edge (bisected). Every other triangle is kept as it is. */
  green: Uint8Array;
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
/** True when the frame's u, v and normal are unit length and mutually perpendicular. */
function frameIsOrthonormal(fp: Rig3DSurfaceFootprint): boolean {
  const { u, v, normal: n } = fp.frame;
  const eps = 1e-6;
  return (
    Math.abs(u.lengthSq() - 1) < eps &&
    Math.abs(v.lengthSq() - 1) < eps &&
    Math.abs(n.lengthSq() - 1) < eps &&
    Math.abs(u.dot(v)) < eps &&
    Math.abs(u.dot(n)) < eps &&
    Math.abs(v.dot(n)) < eps
  );
}

/**
 * A refine test that remembers its answer per triangle (corner ids in order). Refinement only appends vertices and
 * never moves one, so a triangle's corners, and the test's answer, stay the same for the whole plan (T-2554).
 */
function memoRefineTest(test: TriangleRefineTest | undefined): TriangleRefineTest | undefined {
  if (!test) return undefined;
  const seen = new Map<number, boolean>();
  const LIMIT = 1 << 17;
  return (P, a, b, c) => {
    if (a >= LIMIT || b >= LIMIT || c >= LIMIT) return test(P, a, b, c);
    const key = (a * LIMIT + b) * LIMIT + c;
    let r = seen.get(key);
    if (r === undefined) {
      r = test(P, a, b, c);
      seen.set(key, r);
    }
    return r;
  };
}

/** Per-mesh tables planRefine reads: triangle centres and triangles by welded corner (CSR). */
interface RefineTopology {
  cx: Float64Array;
  cy: Float64Array;
  cz: Float64Array;
  start: Int32Array;
  byVert: Int32Array;
}

function refineTopologyOf(m: MeshData, scratch?: RefineTopology): RefineTopology {
  const P = m.attrs.find((x) => x.name === 'position')!.data;
  const tris = m.index;
  const nt = tris.length / 3;
  // Plans retain their own split lists, never the topology scratch. Reuse it
  // across successively refined meshes in this one synchronous rebuild.
  const capacity = Math.ceil(nt * 1.25);
  const reuse = scratch && scratch.cx.length >= nt ? scratch : undefined;
  const cx = reuse?.cx ?? new Float64Array(capacity);
  const cy = reuse?.cy ?? new Float64Array(capacity);
  const cz = reuse?.cz ?? new Float64Array(capacity);
  for (let t = 0; t < nt; t++) {
    const a = tris[t * 3]! * 3;
    const b = tris[t * 3 + 1]! * 3;
    const c = tris[t * 3 + 2]! * 3;
    cx[t] = (P[a]! + P[b]! + P[c]!) / 3;
    cy[t] = (P[a + 1]! + P[b + 1]! + P[c + 1]!) / 3;
    cz[t] = (P[a + 2]! + P[b + 2]! + P[c + 2]!) / 3;
  }
  const nv = m.count;
  const start = scratch && scratch.start.length > nv ? scratch.start.fill(0, 0, nv + 1) : new Int32Array(Math.ceil(nv * 1.25) + 1);
  for (let k = 0; k < tris.length; k++) start[m.canon[tris[k]!]! + 1]!++;
  for (let i = 0; i < nv; i++) start[i + 1]! += start[i]!;
  const fill = start.slice(0, nv);
  const byVert = reuse?.byVert ?? new Int32Array(capacity * 3);
  for (let k = 0; k < tris.length; k++) byVert[fill[m.canon[tris[k]!]!]!++] = (k / 3) | 0;
  return { cx, cy, cz, start, byVert };
}

/**
 * `topology` gives the tables of the mesh as it is now; callers that plan several regions on one mesh share them
 * (T-2554). Without it they are built here.
 */
function planRefine(
  m: MeshData,
  fp: Rig3DSurfaceFootprint,
  pays?: TriangleRefineTest,
  topology: () => RefineTopology = () => refineTopologyOf(m),
): RefinePlan | null {
  const topo = topology();
  const P = m.attrs.find((x) => x.name === 'position')!.data;
  const tris = m.index;
  const nt = tris.length / 3;
  const red = new Uint8Array(nt);
  const split = new Set<number>();
  // Closure worklist (T-2554): only triangles round a newly split edge can gain split edges. The closure is monotone, so
  // the result is the same as sweeping every triangle until nothing changes, without the repeated whole-mesh sweeps.
  let queue: number[] = [];
  const markRed = (t: number) => {
    red[t] = 1;
    const a = tris[t * 3]!;
    const b = tris[t * 3 + 1]!;
    const c = tris[t * 3 + 2]!;
    split.add(edgeKeyOf(m, a, b));
    split.add(edgeKeyOf(m, b, c));
    split.add(edgeKeyOf(m, c, a));
    queue.push(m.canon[a]!, m.canon[b]!, m.canon[c]!);
  };
  // Only triangles whose centre can lie within twice the footprint are tested; the rest fail every test below. Exact
  // for an orthonormal frame (squared distance = u² + v² + w²); other frames test everything.
  const { origin } = fp.frame;
  const reachMm = Math.hypot(2 * fp.radiusMm.u, 2 * fp.radiusMm.v, 2 * fp.radiusMm.depth);
  const reach2 = frameIsOrthonormal(fp) ? (reachMm * MM) ** 2 * (1 + 1e-9) : Infinity;
  let redCount = 0;
  const { cx: CX, cy: CY, cz: CZ } = topo;
  for (let t = 0; t < nt; t++) {
    const cx = CX[t]!;
    const cy = CY[t]!;
    const cz = CZ[t]!;
    if ((cx - origin.x) ** 2 + (cy - origin.y) ** 2 + (cz - origin.z) ** 2 > reach2) continue;
    // Reject faces outside the depth slab before computing radial coordinates.
    const norm = fp.frame.normal;
    if (Math.abs((cx - origin.x) * norm.x + (cy - origin.y) * norm.y + (cz - origin.z) * norm.z) > fp.radiusMm.depth * 2 * MM + 1e-10) continue;
    const a = tris[t * 3]! * 3;
    const b = tris[t * 3 + 1]! * 3;
    const c = tris[t * 3 + 2]! * 3;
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
    // Splitting would make edges shorter than MIN_REFINE_EDGE_MM: sub-pixel even at macro zoom, and slivers whose face
    // normals turn arbitrary (shading specks, ink flecks) (T-2546).
    const shortest2 = Math.min(
      e1x * e1x + e1y * e1y + e1z * e1z,
      e2x * e2x + e2y * e2y + e2z * e2z,
      (P[c]! - P[b]!) ** 2 + (P[c + 1]! - P[b + 1]!) ** 2 + (P[c + 2]! - P[b + 2]!) ** 2,
    );
    if (shortest2 < (2 * MIN_REFINE_EDGE_MM * MM) ** 2) continue;
    if (pays && !pays(P, tris[t * 3]!, tris[t * 3 + 1]!, tris[t * 3 + 2]!)) continue;
    markRed(t);
    redCount++;
  }
  if (redCount === 0) return null;
  // Triangles by welded corner (CSR), for the worklist.
  const { start, byVert } = topo;
  while (queue.length) {
    const verts = queue;
    queue = [];
    for (const cv of verts) {
      for (let q = start[cv]!; q < start[cv + 1]!; q++) {
        const t = byVert[q]!;
        if (red[t]) continue;
        const a = tris[t * 3]!;
        const b = tris[t * 3 + 1]!;
        const c = tris[t * 3 + 2]!;
        const n = +split.has(edgeKeyOf(m, a, b)) + +split.has(edgeKeyOf(m, b, c)) + +split.has(edgeKeyOf(m, c, a));
        if (n >= 2) markRed(t);
      }
    }
  }
  // Green triangles: not red, with a split edge. Every split edge is a red triangle's, so they all touch a red corner.
  let added = 0;
  let reds = 0;
  const seen = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    if (!red[t]) continue;
    reds++;
    for (let k = 0; k < 3; k++) {
      const cv = m.canon[tris[t * 3 + k]!]!;
      for (let q = start[cv]!; q < start[cv + 1]!; q++) {
        const g = byVert[q]!;
        if (red[g] || seen[g]) continue;
        seen[g] = 1;
        const a = tris[g * 3]!;
        const b = tris[g * 3 + 1]!;
        const c = tris[g * 3 + 2]!;
        if (split.has(edgeKeyOf(m, a, b)) || split.has(edgeKeyOf(m, b, c)) || split.has(edgeKeyOf(m, c, a))) {
          seen[g] = 2;
          added++;
        }
      }
    }
  }
  for (let t = 0; t < nt; t++) seen[t] = seen[t] === 2 ? 1 : 0;
  return { red, split, redCount: reds, green: seen, added: added + reds * 3 };
}

function applyRefine(m: MeshData, plan: RefinePlan): void {
  const tris = m.index;
  const nt = tris.length / 3;
  const { red, split, green } = plan;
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
  const out = new Array<number>(tris.length + 3 * plan.added);
  let at = 0;
  for (let t = 0; t < nt; t++) {
    const a = tris[t * 3]!;
    const b = tris[t * 3 + 1]!;
    const c = tris[t * 3 + 2]!;
    if (red[t]) {
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);
      {
        out[at++] = a;
        out[at++] = ab;
        out[at++] = ca;
        out[at++] = ab;
        out[at++] = b;
        out[at++] = bc;
        out[at++] = ca;
        out[at++] = bc;
        out[at++] = c;
        out[at++] = ab;
        out[at++] = bc;
        out[at++] = ca;
      }
      continue;
    }
    if (!green[t]) {
      out[at++] = a;
      out[at++] = b;
      out[at++] = c;
    } else if (split.has(ek(a, b))) {
      const x = mid(a, b);
      {
        out[at++] = a;
        out[at++] = x;
        out[at++] = c;
        out[at++] = x;
        out[at++] = b;
        out[at++] = c;
      }
    } else if (split.has(ek(b, c))) {
      const x = mid(b, c);
      {
        out[at++] = a;
        out[at++] = b;
        out[at++] = x;
        out[at++] = a;
        out[at++] = x;
        out[at++] = c;
      }
    } else if (split.has(ek(c, a))) {
      const x = mid(c, a);
      {
        out[at++] = a;
        out[at++] = b;
        out[at++] = x;
        out[at++] = x;
        out[at++] = b;
        out[at++] = c;
      }
    } else {
      out[at++] = a;
      out[at++] = b;
      out[at++] = c;
    }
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
export const ADAPTIVE_REFINE_THRESHOLDS = Object.freeze({ heightMm: 0.1, tint: 0.12, correctiveMm: 0.25, deformMm: 0.3 });

/**
 * Displacement (metres, written to out[o..o+2]) that the torso's pointwise static deformers give a rest-shape point.
 * Lets refinement see shape that deformers add after the rebuild (a sculpted mound), so adaptive regions densify where
 * the deformed skin curves instead of tessellating it with the undeformed mesh's triangles.
 */
export type Rig3DDisplacementSampler = (x: number, y: number, z: number, out: Float64Array, o: number) => void;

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
/**
 * `relaxConvex` regions sit on skin that bulges outward, where nothing lies just under the skin to poke through, and
 * their straightened fit can sit well above a modelled hollow next to the feature: lifting that hollow only part of the
 * way left a step (a streak in the shading). They lift further.
 */
const RELAX_LIFT_CONVEX_MM = { full: 11, none: 15 } as const;

/** Relax weight from how far (mm) the fit would move a vertex: positive is up, along the region normal. */
const relaxDepthWeight = (d: number, convex = false) => {
  const lift = convex ? RELAX_LIFT_CONVEX_MM : RELAX_LIFT_MM;
  return d > 0 ? 1 - smoothstep(lift.full, lift.none, d) : 1;
};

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
function fitRelaxSurface(us: Float64Array, vs: Float64Array, ws: Float64Array, rs: Float64Array, convex = false): number[] | null {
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
      wt[k] = (rim[k]! * relaxDepthWeight(d, convex)) / (1 + above * above);
    }
    fit = fitQuadraticSurface(us, vs, ws, n, wt) ?? fit;
  }
  return convex ? straightenInwardCurvature(fit, us, vs, ws, wt) : fit;
}

/**
 * Clamp a quadratic's inward curvature to zero and refit its plane (`relaxConvex`). w is along the outward normal, so a
 * positive eigenvalue of the Hessian [[2c3, c4], [c4, 2c5]] is a dish in that direction. Those eigenvalues become 0;
 * the constant and linear terms are then refitted with the same weights so the surface still passes through the skin
 * it was fitted to.
 */
export function straightenInwardCurvature(
  c: number[],
  us: ArrayLike<number>,
  vs: ArrayLike<number>,
  ws: ArrayLike<number>,
  wt?: ArrayLike<number>,
): number[] {
  const a = 2 * c[3]!;
  const b = c[4]!;
  const d = 2 * c[5]!;
  const mean = (a + d) / 2;
  const diff = Math.hypot((a - d) / 2, b);
  const l1 = mean + diff;
  const l2 = mean - diff;
  if (l1 <= 0) return c;
  // Eigenvector of l1 (unit); l2's is perpendicular.
  let ex = b;
  let ey = l1 - a;
  if (Math.hypot(ex, ey) < 1e-12) {
    ex = l1 - d;
    ey = b;
  }
  if (Math.hypot(ex, ey) < 1e-12) {
    ex = 1;
    ey = 0;
  }
  const el = Math.hypot(ex, ey);
  ex /= el;
  ey /= el;
  const k1 = 0;
  const k2 = Math.min(0, l2);
  // H = k1·e eᵀ + k2·f fᵀ with f = (−ey, ex).
  const h11 = k1 * ex * ex + k2 * ey * ey;
  const h12 = k1 * ex * ey - k2 * ex * ey;
  const h22 = k1 * ey * ey + k2 * ex * ex;
  const q3 = h11 / 2;
  const q4 = h12;
  const q5 = h22 / 2;
  // Weighted least squares for c0 + c1·u + c2·v on the residual.
  const M = [new Float64Array(4), new Float64Array(4), new Float64Array(4)];
  for (let k = 0; k < us.length; k++) {
    const w0 = wt ? wt[k]! : 1;
    if (!(w0 > 0)) continue;
    const u = us[k]!;
    const v = vs[k]!;
    const r = ws[k]! - (q3 * u * u + q4 * u * v + q5 * v * v);
    const row = [1, u, v];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) M[i]![j]! += w0 * row[i]! * row[j]!;
      M[i]![3]! += w0 * row[i]! * r;
    }
  }
  for (let col = 0; col < 3; col++) {
    let piv = col;
    for (let r = col + 1; r < 3; r++) if (Math.abs(M[r]![col]!) > Math.abs(M[piv]![col]!)) piv = r;
    if (Math.abs(M[piv]![col]!) < 1e-12) return c;
    [M[col], M[piv]] = [M[piv]!, M[col]!];
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const f = M[r]![col]! / M[col]![col]!;
      for (let j = col; j < 4; j++) M[r]![j]! -= f * M[col]![j]!;
    }
  }
  return [M[0]![3]! / M[0]![0]!, M[1]![3]! / M[1]![1]!, M[2]![3]! / M[2]![2]!, q3, q4, q5];
}

/** Thin-plate spline kernel r²·log r (r in mm). */
const tpsKernel = (r2: number) => (r2 > 1e-12 ? 0.5 * r2 * Math.log(r2) : 0);

/**
 * Thin-plate spline through (u, v, w) samples with light smoothing `lambda`: w(u, v) = a0 + a1·u + a2·v + Σ bᵢ·φ(|p − pᵢ|).
 * Returns an evaluator, or null when the system is degenerate (fewer than 3 non-collinear samples).
 */
export function fitThinPlate(
  us: ArrayLike<number>,
  vs: ArrayLike<number>,
  ws: ArrayLike<number>,
  lambda = 0.05,
): ((u: number, v: number) => number) | null {
  const n = us.length;
  if (n < 3) return null;
  const m = n + 3;
  const A: Float64Array[] = Array.from({ length: m }, () => new Float64Array(m + 1));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) A[i]![j] = i === j ? lambda : tpsKernel((us[i]! - us[j]!) ** 2 + (vs[i]! - vs[j]!) ** 2);
    A[i]![n] = 1;
    A[i]![n + 1] = us[i]!;
    A[i]![n + 2] = vs[i]!;
    A[n]![i] = 1;
    A[n + 1]![i] = us[i]!;
    A[n + 2]![i] = vs[i]!;
    A[i]![m] = ws[i]!;
  }
  for (let c = 0; c < m; c++) {
    let piv = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    if (Math.abs(A[piv]![c]!) < 1e-10) return null;
    [A[c], A[piv]] = [A[piv]!, A[c]!];
    const row = A[c]!;
    for (let r = 0; r < m; r++) {
      if (r === c) continue;
      const rr = A[r]!;
      const f = rr[c]! / row[c]!;
      if (f === 0) continue;
      for (let j = c; j <= m; j++) rr[j]! -= f * row[j]!;
    }
  }
  const x = A.map((r, i) => r[m]! / r[i]!);
  const pu = Float64Array.from(us);
  const pv = Float64Array.from(vs);
  return (u, v) => {
    let w = x[n]! + x[n + 1]! * u + x[n + 2]! * v;
    for (let i = 0; i < n; i++) w += x[i]! * tpsKernel((u - pu[i]!) ** 2 + (v - pv[i]!) ** 2);
    return w;
  };
}

/** Rim band sampled for a 'thin-plate' relax surface (normalised radius). */
export const RELAX_TPS_BAND = { inner: 0.78, outer: 1 } as const;

/**
 * The thin-plate relax surface of a footprint: the relax quadratic `base` plus a thin-plate spline of what it misses in
 * the rim band, so the surface meets the skin there exactly while keeping the quadratic's overall curve. The skin in the
 * rim band is averaged into 40 angular × 2 radial bins (so
 * dense refinement does not dominate and the solve stays small), keeping in each bin only skin within 2 mm of its
 * outermost point (not a surface lying under it).
 */
/** Default `relaxScaleMm`: a 2–3 mm knob keeps about a tenth of its height, a 20 mm mound loses under a tenth. */
export const RELAX_LOW_PASS_SCALE_MM = 7;

/**
 * Low-pass skin heights (T-2546): `passes` rounds of an area-weighted, Gaussian-windowed local plane fit, each of width
 * scaleMm / √passes so together they act as one Gaussian of width `scaleMm`. A plane fit (not a plain average) keeps
 * slopes and stays unbiased at the footprint edge where neighbours lie on one side; area weights keep densely refined
 * skin from outvoting coarse skin. Returns the smoothed heights; inputs are left unchanged.
 */
export function lowPassHeights(
  us: ArrayLike<number>,
  vs: ArrayLike<number>,
  ws: ArrayLike<number>,
  area: ArrayLike<number>,
  scaleMm = RELAX_LOW_PASS_SCALE_MM,
  passes = 3,
  degree: 1 | 2 = 2,
  denseGrid = false,
): Float64Array {
  const n = us.length;
  // A local quadratic passes more fine detail than a plane of the same width, so it fits over twice the width: then
  // it removes the same knob and crease as the plane, and keeps a dome's summit, which the plane lowered (T-2547).
  const sigma = ((degree === 2 ? 2 : 1) * scaleMm) / Math.sqrt(passes);
  const reach = 3 * sigma;
  const inv2s2 = 1 / (2 * sigma * sigma);
  // Spatial hash, cell = reach. Integer keys (exact for |cell| < 2²⁰), not strings: this runs per vertex (T-2554).
  const cells = new Map<number, number[]>();
  const cellKey = (cu: number, cv: number) => (cu + 1048576) * 2097152 + (cv + 1048576);
  const key = (u: number, v: number) => cellKey(Math.floor(u / reach), Math.floor(v / reach));
  for (let k = 0; k < n; k++) {
    const kk = key(us[k]!, vs[k]!);
    const list = cells.get(kk);
    if (list) list.push(k);
    else cells.set(kk, [k]);
  }
  // The fit's value at a point is linear in the heights: a fixed weighted sum of its neighbours' heights (the first
  // row of the weighted least-squares solution). Those weights depend only on where the skin is, so they are found
  // once and every pass is a sparse multiply-add. Flat typed arrays and unrolled sums, in the same arithmetic order as
  // the plain loops, so the result is bit for bit the same (T-2554).
  // On densely subdivided skin the fitted height field varies much more slowly
  // than the mesh spacing. Solve on a local lattice, retaining *all* area
  // samples in every regression. Cubic interpolation reproduces quadratics
  // exactly. Sparse patches and the public reference path use one row per vertex.
  const grid = denseGrid && n >= 800 && degree === 2 ? fitGrid(us, vs, sigma * 0.45) : null;
  const rows = grid?.x.length ?? n;
  const start = new Int32Array(rows + 1);
  // Estimate row density before allocating. Dense, refined patches can
  // have over a thousand neighbours per sample. Starting with 32 caused
  // several full copies of both arrays on every slider release.
  const samples = Math.min(n, 32);
  let hits = 0;
  if (n > 128)
    for (let k = 0; k < samples; k++) {
      const i = Math.floor((k * n) / samples);
      const x = us[i]!,
        y = vs[i]!;
      for (let j = 0; j < n; j++) {
        const dx = us[j]! - x,
          dy = vs[j]! - y;
        if (dx * dx + dy * dy <= reach * reach) hits++;
      }
    }
  const capacity = Math.min(4_000_000, Math.ceil(rows * Math.min(n, Math.max(32, (1.12 * hits) / (samples || 1)))));
  // Take exclusive ownership until the final multiply. A recursive direct
  // fallback can never alias these arrays. Cap retained storage at 12 MiB.
  const reuse = fitScratch;
  fitScratch = undefined;
  let nbr = reuse && reuse.nbr.length >= capacity ? reuse.nbr : new Int32Array(Math.max(16, capacity));
  let kernel = reuse && reuse.kernel.length >= capacity ? reuse.kernel : new Float64Array(nbr.length);
  let used = 0;
  const terms = degree === 2 ? 6 : 3;
  const M = new Float64Array(terms * terms);
  const sol = new Float64Array(terms);
  let local = new Float64Array(256 * 4);
  for (let k = 0; k < rows; k++) {
    start[k] = used;
    const u0 = (grid?.x ?? us)[k]!;
    const v0 = (grid?.y ?? vs)[k]!;
    const cu = Math.floor(u0 / reach);
    const cv = Math.floor(v0 / reach);
    // Upper triangle of M, row by row (r ≤ c), each summed over the neighbours in visiting order.
    let m00 = 0,
      m01 = 0,
      m02 = 0,
      m03 = 0,
      m04 = 0,
      m05 = 0;
    let m11 = 0,
      m12 = 0,
      m13 = 0,
      m14 = 0,
      m15 = 0;
    let m22 = 0,
      m23 = 0,
      m24 = 0,
      m25 = 0;
    let m33 = 0,
      m34 = 0,
      m35 = 0;
    let m44 = 0,
      m45 = 0;
    let m55 = 0;
    let nl = 0;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const list = cells.get(cellKey(cu + a, cv + b));
        if (!list) continue;
        for (let li = 0; li < list.length; li++) {
          const j = list[li]!;
          const du = (us[j]! - u0) / sigma;
          const dv = (vs[j]! - v0) / sigma;
          const d2 = du * du + dv * dv;
          if (d2 > 9) continue;
          const g = area[j]! * Math.exp(-d2 * sigma * sigma * inv2s2);
          // row = [1, du, dv, du², du·dv, dv²]; M[r][c] += g * row[r] * row[c].
          const r0 = 1;
          m00 += g * r0 * r0;
          m01 += g * r0 * du;
          m02 += g * r0 * dv;
          m11 += g * du * du;
          m12 += g * du * dv;
          m22 += g * dv * dv;
          if (terms === 6) {
            const uu = du * du;
            const uv = du * dv;
            const vv = dv * dv;
            m03 += g * r0 * uu;
            m04 += g * r0 * uv;
            m05 += g * r0 * vv;
            m13 += g * du * uu;
            m14 += g * du * uv;
            m15 += g * du * vv;
            m23 += g * dv * uu;
            m24 += g * dv * uv;
            m25 += g * dv * vv;
            m33 += g * uu * uu;
            m34 += g * uu * uv;
            m35 += g * uu * vv;
            m44 += g * uv * uv;
            m45 += g * uv * vv;
            m55 += g * vv * vv;
          }
          if (nl * 4 + 4 > local.length) {
            const grown = new Float64Array(local.length * 2);
            grown.set(local);
            local = grown;
          }
          local[nl * 4] = j;
          local[nl * 4 + 1] = g;
          local[nl * 4 + 2] = du;
          local[nl * 4 + 3] = dv;
          nl++;
        }
      }
    if (terms === 6) {
      M[0] = m00;
      M[1] = m01;
      M[2] = m02;
      M[3] = m03;
      M[4] = m04;
      M[5] = m05;
      M[7] = m11;
      M[8] = m12;
      M[9] = m13;
      M[10] = m14;
      M[11] = m15;
      M[14] = m22;
      M[15] = m23;
      M[16] = m24;
      M[17] = m25;
      M[21] = m33;
      M[22] = m34;
      M[23] = m35;
      M[28] = m44;
      M[29] = m45;
      M[35] = m55;
    } else {
      M[0] = m00;
      M[1] = m01;
      M[2] = m02;
      M[4] = m11;
      M[5] = m12;
      M[8] = m22;
    }
    for (let r = 0; r < terms; r++) for (let c = 0; c < r; c++) M[r * terms + c] = M[c * terms + r]!;
    // sol = M⁻¹·e0 (M is symmetric); weight of neighbour j = g_j · solᵀ·m_j. Falls back to the weighted mean.
    const ok = solveSymmetricUnit(M, terms, sol);
    if (grid && (!ok || nl < 16)) return lowPassHeights(us, vs, ws, area, scaleMm, passes, degree);
    const total = m00;
    if (used + nl > nbr.length) {
      const size = Math.max(nbr.length * 2, used + nl);
      const grownN = new Int32Array(size);
      grownN.set(nbr.subarray(0, used));
      nbr = grownN;
      const grownK = new Float64Array(size);
      grownK.set(kernel.subarray(0, used));
      kernel = grownK;
    }
    const s0 = sol[0]!,
      s1 = sol[1]!,
      s2 = sol[2]!;
    const s3 = terms === 6 ? sol[3]! : 0,
      s4 = terms === 6 ? sol[4]! : 0,
      s5 = terms === 6 ? sol[5]! : 0;
    for (let q = 0; q < nl; q++) {
      const g = local[q * 4 + 1]!;
      let wgt = g / (total || 1);
      if (ok) {
        const du = local[q * 4 + 2]!;
        const dv = local[q * 4 + 3]!;
        let dot = 0;
        dot += s0 * 1;
        dot += s1 * du;
        dot += s2 * dv;
        if (terms === 6) {
          dot += s3 * (du * du);
          dot += s4 * (du * dv);
          dot += s5 * (dv * dv);
        }
        wgt = g * dot;
      }
      nbr[used] = local[q * 4]!;
      kernel[used] = wgt;
      used++;
    }
  }
  start[rows] = used;
  let cur = Float64Array.from(ws);
  for (let pass = 0; pass < passes; pass++) {
    const next = new Float64Array(rows);
    for (let k = 0; k < rows; k++) {
      let acc = 0;
      for (let q = start[k]!; q < start[k + 1]!; q++) acc += kernel[q]! * cur[nbr[q]!]!;
      next[k] = start[k + 1]! > start[k]! ? acc : cur[k]!;
    }
    if (!grid) cur = next;
    else
      for (let i = 0; i < n; i++) {
        let h = 0;
        for (let j = i * 16; j < (i + 1) * 16; j++) h += next[grid.ids[j]!]! * grid.weights[j]!;
        cur[i] = h;
      }
  }
  if (nbr.length <= 1048576) fitScratch = { nbr, kernel };
  return cur;
}

let fitScratch: { nbr: Int32Array; kernel: Float64Array } | undefined;

function fitGrid(us: ArrayLike<number>, vs: ArrayLike<number>, step: number) {
  if (!(step > 0)) return null;
  const x: number[] = [],
    y: number[] = [];
  const index = new Map<string, number>();
  const ids = new Uint32Array(us.length * 16),
    weights = new Float64Array(ids.length);
  // Lagrange weights at -1, 0, 1, 2.
  const cubic = (t: number) => [
    (-t * (t - 1) * (t - 2)) / 6,
    ((t + 1) * (t - 1) * (t - 2)) / 2,
    (-(t + 1) * t * (t - 2)) / 2,
    ((t + 1) * t * (t - 1)) / 6,
  ];
  for (let i = 0; i < us.length; i++) {
    const u = us[i]! / step,
      v = vs[i]! / step;
    const a = Math.floor(u),
      b = Math.floor(v);
    const wx = cubic(u - a),
      wy = cubic(v - b);
    for (let j = 0; j < 4; j++)
      for (let k = 0; k < 4; k++) {
        const key = a + j + ',' + (b + k);
        let id = index.get(key);
        if (id === undefined) {
          if (x.length >= us.length / 2) return null;
          index.set(key, (id = x.length));
          x.push((a + j - 1) * step);
          y.push((b + k - 1) * step);
        }
        ids[i * 16 + j * 4 + k] = id;
        weights[i * 16 + j * 4 + k] = wx[j]! * wy[k]!;
      }
  }
  return { x, y, ids, weights };
}

/** Solve M·x = e0 for a small dense matrix by Gaussian elimination with partial pivoting; false when singular. */
function solveSymmetricUnit(M: Float64Array, m: number, out: Float64Array): boolean {
  const A = new Float64Array(m * (m + 1));
  for (let r = 0; r < m; r++) {
    for (let c = 0; c < m; c++) A[r * (m + 1) + c] = M[r * m + c]!;
    A[r * (m + 1) + m] = r === 0 ? 1 : 0;
  }
  const scale = Math.max(1e-300, Math.abs(M[0]!));
  for (let c = 0; c < m; c++) {
    let piv = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r * (m + 1) + c]!) > Math.abs(A[piv * (m + 1) + c]!)) piv = r;
    if (Math.abs(A[piv * (m + 1) + c]!) < 1e-10 * scale) return false;
    if (piv !== c)
      for (let k = 0; k <= m; k++) {
        const t = A[c * (m + 1) + k]!;
        A[c * (m + 1) + k] = A[piv * (m + 1) + k]!;
        A[piv * (m + 1) + k] = t;
      }
    for (let r = 0; r < m; r++) {
      if (r === c) continue;
      const f = A[r * (m + 1) + c]! / A[c * (m + 1) + c]!;
      if (f === 0) continue;
      for (let k = c; k <= m; k++) A[r * (m + 1) + k]! -= f * A[c * (m + 1) + k]!;
    }
  }
  for (let r = 0; r < m; r++) out[r] = A[r * (m + 1) + m]! / A[r * (m + 1) + r]!;
  return out.every(Number.isFinite);
}

/** Skin area (mm²) each region vertex stands for: a third of every region triangle round it, in the tangent plane. */
function regionVertexAreas(index: ArrayLike<number>, verts: ArrayLike<number>, us: ArrayLike<number>, vs: ArrayLike<number>): Float64Array {
  const slot = new Map<number, number>();
  for (let k = 0; k < verts.length; k++) slot.set(verts[k]!, k);
  const area = new Float64Array(verts.length);
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = slot.get(index[t]!);
    const b = slot.get(index[t + 1]!);
    const c = slot.get(index[t + 2]!);
    if (a === undefined || b === undefined || c === undefined) continue;
    const A = Math.abs((us[b]! - us[a]!) * (vs[c]! - vs[a]!) - (us[c]! - us[a]!) * (vs[b]! - vs[a]!)) / 6;
    area[a] += A;
    area[b] += A;
    area[c] += A;
  }
  // A vertex on no whole region triangle (at the rim, or a seam duplicate) takes the mean.
  let sum = 0;
  let cnt = 0;
  for (const x of area)
    if (x > 0) {
      sum += x;
      cnt++;
    }
  const mean = cnt ? sum / cnt : 1;
  for (let k = 0; k < area.length; k++) if (!(area[k]! > 0)) area[k] = mean;
  return area;
}

function thinPlateRelaxSurface(
  us: ArrayLike<number>,
  vs: ArrayLike<number>,
  ws: ArrayLike<number>,
  rs: ArrayLike<number>,
  base: number[],
): ((u: number, v: number) => number) | null {
  const A = 40;
  const RADIAL = 4;
  const top = new Float64Array(A * RADIAL).fill(-Infinity);
  const bin = (k: number) => {
    const a = Math.floor(((Math.atan2(vs[k]!, us[k]!) + Math.PI) / (2 * Math.PI)) * A) % A;
    const b = Math.min(RADIAL - 1, Math.floor(((rs[k]! - RELAX_TPS_BAND.inner) / (RELAX_TPS_BAND.outer - RELAX_TPS_BAND.inner)) * RADIAL));
    return a * RADIAL + b;
  };
  const inBand = (k: number) => rs[k]! >= RELAX_TPS_BAND.inner && rs[k]! <= RELAX_TPS_BAND.outer;
  for (let k = 0; k < us.length; k++) if (inBand(k)) top[bin(k)] = Math.max(top[bin(k)]!, ws[k]!);
  const su = new Float64Array(A * RADIAL);
  const sv = new Float64Array(A * RADIAL);
  const sw = new Float64Array(A * RADIAL);
  const cnt = new Float64Array(A * RADIAL);
  for (let k = 0; k < us.length; k++) {
    if (!inBand(k)) continue;
    const b = bin(k);
    if (ws[k]! < top[b]! - 2) continue;
    su[b] += us[k]!;
    sv[b] += vs[k]!;
    sw[b] += ws[k]!;
    cnt[b] += 1;
  }
  const pu: number[] = [];
  const pv: number[] = [];
  const pw: number[] = [];
  for (let b = 0; b < A * RADIAL; b++) {
    if (!cnt[b]) continue;
    pu.push(su[b]! / cnt[b]!);
    pv.push(sv[b]! / cnt[b]!);
    // What the quadratic misses at the rim: the spline carries only this inward (a spline through a ring alone
    // flattens toward the middle, so it cannot carry the overall curve itself).
    pw.push(sw[b]! / cnt[b]! - evalQuadratic(base, pu[pu.length - 1]!, pv[pv.length - 1]!));
  }
  // Needs the band all the way round (at least one bin in every angular sector), or the fill would guess across the
  // gap: a footprint hanging off the skin's edge or past its depth window keeps the quadratic.
  for (let a = 0; a < A; a++) {
    let any = false;
    for (let b = 0; b < RADIAL; b++) any ||= cnt[a * RADIAL + b]! > 0;
    if (!any) return null;
  }
  const resid = fitThinPlate(pu, pv, pw, RELAX_TPS_SMOOTHING);
  return resid ? (u, v) => evalQuadratic(base, u, v) + resid(u, v) : null;
}

/** Thin-plate smoothing: the rim samples are averages, so the fill passes near them, not exactly through them. */
const RELAX_TPS_SMOOTHING = 2;

/**
 * Relax blend for a 'thin-plate' surface: it already meets the skin in the rim band, so it takes over fully inside the
 * band. A wider fade (as the quadratic needs) would let half of a crease inside the footprint show through as a lump.
 */
export const relaxFadeThinPlate = (r: number) => 1 - smoothstep(RELAX_TPS_BAND.inner, RELAX_TPS_BAND.outer, r);

/**
 * Fade of `relaxSurface: 'low-pass'` (T-2547): full to `RELAX_LOW_PASS_FADE_START` of the radius, then a C² ramp to the
 * rim. The low-pass differs from the skin only in fine detail, so it can hand back over a wide band; the thin-plate
 * band (the outer fifth) put a feature it removed inside back across a few millimetres, a crease-like arc at the rim.
 */
export const RELAX_LOW_PASS_FADE_START = 0.35;
/** Width (mm) of the smooth maximum that lifts a low-pass valley to the convex rim fit (`relaxConvex`). */
export const RELAX_CONVEX_BLEND_MM = 1;
/** Smooth maximum of a and b: equal to the larger one more than `k` apart, C∞ in between. */
export const smoothMax = (a: number, b: number, k: number) => (a + b + Math.sqrt((a - b) * (a - b) + k * k)) / 2;
export const relaxFadeLowPass = (r: number) => {
  const t = Math.min(1, Math.max(0, (r - RELAX_LOW_PASS_FADE_START) / (1 - RELAX_LOW_PASS_FADE_START)));
  return 1 - t * t * t * (t * (t * 6 - 15) + 10);
};

/** Tangent-plane shape quality below which untangling treats a relax-region triangle as folded or crushed. */
export const UNTANGLE_MIN_QUALITY = 0.06;
/** Normalised radius inside which untangling checks every triangle, whichever way it faces (relaxFade is 1 there). */
export const UNTANGLE_CORE_R = 0.5;

/** Shape quality of a triangle: 1 for equilateral, 0 for degenerate (4√3·area / Σ edge²). */
function triQuality(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number): number {
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az; // prettier-ignore
  const e2x = cx - ax, e2y = cy - ay, e2z = cz - az; // prettier-ignore
  const area2 = Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x);
  const l = e1x * e1x + e1y * e1y + e1z * e1z + e2x * e2x + e2y * e2y + e2z * e2z + (cx - bx) ** 2 + (cy - by) ** 2 + (cz - bz) ** 2;
  return l > 0 ? (2 * Math.sqrt(3) * area2) / l : 0;
}

/**
 * Smooth a region's skin under a covered footprint (`Rig3DRefineHint.flattenMm`, T-2546). A quadratic surface is fitted
 * to the region vertices in the ring from R to 1.8 R (tangent-plane distance from the hint, so a hint taken on the
 * deformed skin still lands right) and continued inward: vertices within R move along the region normal toward it,
 * fully inside 0.6 R and fading out to R with a C² blend. A pit or knob under the footprint goes; the curvature of the
 * skin around it (a domed or puffy surface) carries on under it. Needs 10 ring vertices; otherwise nothing moves.
 */
function flattenUnderHint(P: number[], e: { fp: Rig3DSurfaceFootprint; verts: Uint32Array }, h: Rig3DRefineHint, moved: Uint8Array): void {
  const R = h.flattenMm!;
  const c = toSurfaceLocal(e.fp, h.point.x, h.point.y, h.point.z);
  const n = e.fp.frame.normal;
  const inner: Array<[number, number, number, number, number]> = [];
  const us: number[] = [];
  const vs: number[] = [];
  const ws: number[] = [];
  for (const i of e.verts) {
    const l = toSurfaceLocal(e.fp, P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
    // Scaled by R so the normal equations stay well conditioned.
    const du = (l.u - c.u) / R;
    const dv = (l.v - c.v) / R;
    const d = Math.hypot(du, dv);
    if (d < 1) inner.push([i, du, dv, l.w, d]);
    else if (d <= 1.8) {
      us.push(du);
      vs.push(dv);
      ws.push(l.w);
    }
  }
  if (us.length < 10 || !inner.length) return;
  const coef = fitQuadraticSurface(us, vs, ws, us.length);
  if (!coef) return;
  for (const [i, du, dv, w, d] of inner) {
    const fit = coef[0]! + coef[1]! * du + coef[2]! * dv + coef[3]! * du * du + coef[4]! * du * dv + coef[5]! * dv * dv;
    const t = Math.min(1, Math.max(0, (1 - d) / 0.4));
    const k = t * t * t * (t * (6 * t - 15) + 10);
    const move = (fit - w) * k * MM;
    if (!Number.isFinite(move) || Math.abs(move) < 1e-7) continue;
    P[i * 3] = P[i * 3]! + n.x * move;
    P[i * 3 + 1] = P[i * 3 + 1]! + n.y * move;
    P[i * 3 + 2] = P[i * 3 + 2]! + n.z * move;
    moved[i] = 1;
  }
}

/**
 * Lawson edge flips toward a Delaunay triangulation inside a footprint (T-2546, `retriangulate`). An interior edge shared
 * by two skin triangles is flipped to the other diagonal of their quad when the two angles facing it sum past π, judged
 * on the deformed skin (`displacement` adds the pointwise deformers); the rest skin must not get much worse. A flip is refused when either
 * new triangle would face away from the old pair (a fold), when the new diagonal already exists, or when the crease
 * between the pair would sharpen. UV seams are left alone: their triangles do not share vertex ids, and so are the
 * `keepOut` footprints. Returns the flips.
 */
export function flipRegionEdges(
  P: ArrayLike<number>,
  index: number[],
  canon: ArrayLike<number>,
  fp: Rig3DSurfaceFootprint,
  displacement: Rig3DDisplacementSampler | null = null,
  maxPasses = 8,
  /** Footprints whose skin must keep its triangles (another region relaxes there and owns the shape). */
  keepOut: Rig3DSurfaceFootprint[] = [],
): number {
  const nt = index.length / 3;
  const inside = new Int8Array(Math.floor(P.length / 3)).fill(-1);
  // A corner beyond the footprint's reach is outside it (r > 1 or |w| > depth) without the full test. Exact for an
  // orthonormal frame, where the squared distance is u² + v² + w²; other frames test every corner (T-2554).
  const { origin } = fp.frame;
  const reachMm2 = Math.max(fp.radiusMm.u, fp.radiusMm.v) ** 2 + fp.radiusMm.depth ** 2;
  const reach2 = frameIsOrthonormal(fp) ? reachMm2 * MM * MM * 1.001 : Infinity;
  const isIn = (i: number) => {
    const known = inside[i]!;
    if (known >= 0) return known === 1;
    const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!; // prettier-ignore
    const v =
      (x - origin.x) ** 2 + (y - origin.y) ** 2 + (z - origin.z) ** 2 <= reach2 &&
      inFootprint(fp, toSurfaceLocal(fp, x, y, z)) &&
      !keepOut.some((k) => inFootprint(k, toSurfaceLocal(k, x, y, z)));
    inside[i] = v ? 1 : 0;
    return v;
  };
  const deformed = new Map<number, Float64Array>();
  const Q = (i: number) => {
    let q = deformed.get(i);
    if (!q) {
      q = new Float64Array(3);
      if (displacement) {
        try {
          displacement(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!, q, 0);
        } catch {
          q.fill(0);
        }
        if (!Number.isFinite(q[0]! + q[1]! + q[2]!)) q.fill(0);
      }
      q[0] += P[i * 3]!;
      q[1] += P[i * 3 + 1]!;
      q[2] += P[i * 3 + 2]!;
      deformed.set(i, q);
    }
    return q;
  };
  const fn = fp.frame.normal;
  /** Unit normal of a, b, c (rest or deformed), or null when degenerate. */
  const normalOf = (a: number, b: number, c: number, def: boolean): [number, number, number] | null => {
    const pa = def ? Q(a) : [P[a * 3]!, P[a * 3 + 1]!, P[a * 3 + 2]!];
    const pb = def ? Q(b) : [P[b * 3]!, P[b * 3 + 1]!, P[b * 3 + 2]!];
    const pc = def ? Q(c) : [P[c * 3]!, P[c * 3 + 1]!, P[c * 3 + 2]!];
    const e1x = pb[0]! - pa[0]!, e1y = pb[1]! - pa[1]!, e1z = pb[2]! - pa[2]!; // prettier-ignore
    const e2x = pc[0]! - pa[0]!, e2y = pc[1]! - pa[1]!, e2z = pc[2]! - pa[2]!; // prettier-ignore
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz);
    return len > 1e-14 ? [nx / len, ny / len, nz / len] : null;
  };
  const quality = (a: number, b: number, c: number, def: boolean) => {
    if (def) {
      const pa = Q(a), pb = Q(b), pc = Q(c); // prettier-ignore
      return triQuality(pa[0]!, pa[1]!, pa[2]!, pb[0]!, pb[1]!, pb[2]!, pc[0]!, pc[1]!, pc[2]!);
    }
    return triQuality(P[a * 3]!, P[a * 3 + 1]!, P[a * 3 + 2]!, P[b * 3]!, P[b * 3 + 1]!, P[b * 3 + 2]!, P[c * 3]!, P[c * 3 + 1]!, P[c * 3 + 2]!);
  };
  const dot = (p: [number, number, number], q: [number, number, number]) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  /** Angle at vertex o between o→p and o→q. */
  const angleAt = (o: number, p: number, q: number, def: boolean) => {
    const po = def ? Q(o) : [P[o * 3]!, P[o * 3 + 1]!, P[o * 3 + 2]!];
    const pp = def ? Q(p) : [P[p * 3]!, P[p * 3 + 1]!, P[p * 3 + 2]!];
    const pq = def ? Q(q) : [P[q * 3]!, P[q * 3 + 1]!, P[q * 3 + 2]!];
    const ux = pp[0]! - po[0]!, uy = pp[1]! - po[1]!, uz = pp[2]! - po[2]!; // prettier-ignore
    const vx = pq[0]! - po[0]!, vy = pq[1]! - po[1]!, vz = pq[2]! - po[2]!; // prettier-ignore
    return Math.atan2(Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx), ux * vx + uy * vy + uz * vz);
  };
  // Triangles that may change: every corner inside the footprint, facing the region.
  const candidates: number[] = [];
  for (let t = 0; t < nt; t++) {
    const a = index[t * 3]!, b = index[t * 3 + 1]!, c = index[t * 3 + 2]!; // prettier-ignore
    if (!isIn(a) || !isIn(b) || !isIn(c)) continue;
    const n = normalOf(a, b, c, false);
    if (n && n[0] * fn.x + n[1] * fn.y + n[2] * fn.z > 0.2) candidates.push(t);
  }
  const canonKey = (a: number, b: number) => {
    const ca = canon[a]!;
    const cb = canon[b]!;
    return ca < cb ? ca * EDGE_K + cb : cb * EDGE_K + ca;
  };
  let flips = 0;
  // Every canonical edge of the whole mesh with its triangle count (a new diagonal must be new). Counted once and kept
  // up to date: a flip adds its diagonal at once and drops the old edge at the end of the pass, exactly what recounting
  // the mesh each pass gave (T-2554).
  // A new diagonal joins two corners of candidate triangles (flips stay among them), so only edges whose welded ends
  // are both such corners are ever asked about: the rest are not counted.
  if (candidates.length < 2) return 0;
  let maxCanon = 0;
  for (let k = 0; k < index.length; k++) maxCanon = Math.max(maxCanon, canon[index[k]!]!);
  const corner = new Uint8Array(maxCanon + 1);
  for (const t of candidates) for (let k = 0; k < 3; k++) corner[canon[index[t * 3 + k]!]!] = 1;
  const canonCount = new Map<number, number>();
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const a = index[t * 3 + k]!;
      const b = index[t * 3 + ((k + 1) % 3)]!;
      if (!corner[canon[a]!] || !corner[canon[b]!]) continue;
      const e = canonKey(a, b);
      canonCount.set(e, (canonCount.get(e) ?? 0) + 1);
    }
  const removed: number[] = [];
  const touched = new Uint8Array(nt);
  const spaces = displacement ? [true, false] : [false];
  for (let pass = 0; pass < maxPasses; pass++) {
    // Directed edges by exact vertex ids, of the candidate triangles only.
    const directed = new Map<number, number>();
    for (const t of candidates) {
      for (let k = 0; k < 3; k++) {
        const a = index[t * 3 + k]!;
        const b = index[t * 3 + ((k + 1) % 3)]!;
        directed.set(a * EDGE_K + b, t * 3 + k);
      }
    }
    touched.fill(0);
    removed.length = 0;
    let passFlips = 0;
    for (const [key, slot] of directed) {
      const t1 = (slot / 3) | 0;
      if (touched[t1]) continue;
      const a = Math.floor(key / EDGE_K);
      const b = key - a * EDGE_K;
      if (a > b) continue; // each undirected edge once
      const slot2 = directed.get(b * EDGE_K + a);
      if (slot2 === undefined) continue;
      const t2 = (slot2 / 3) | 0;
      if (t2 === t1 || touched[t2]) continue;
      const c = index[t1 * 3 + (((slot % 3) + 2) % 3)]!;
      const d = index[t2 * 3 + (((slot2 % 3) + 2) % 3)]!;
      if (c === d || canon[c] === canon[d] || (canonCount.get(canonKey(c, d)) ?? 0) > 0) continue;
      // Old pair (a, b, c), (b, a, d); new pair (a, d, c), (d, b, c).
      let better = true;
      for (const def of spaces) {
        if (def || !displacement) {
          // Delaunay: the angles facing the edge sum past π (a little slack so ties never flip back and forth).
          if (angleAt(c, a, b, def) + angleAt(d, b, a, def) <= Math.PI + 0.02) better = false;
        } else if (Math.min(quality(a, d, c, def), quality(d, b, c, def)) < Math.min(quality(a, b, c, def), quality(b, a, d, def)) - 0.1) {
          // The rest skin (refinement plans on it) must only not get much worse.
          better = false;
        }
        if (!better) break;
        const o1 = normalOf(a, b, c, def);
        const o2 = normalOf(b, a, d, def);
        const n1 = normalOf(a, d, c, def);
        const n2 = normalOf(d, b, c, def);
        if (!o1 || !o2 || !n1 || !n2) {
          better = false;
          break;
        }
        const avg: [number, number, number] = [o1[0] + o2[0], o1[1] + o2[1], o1[2] + o2[2]];
        if (dot(n1, avg) <= 0.2 || dot(n2, avg) <= 0.2) better = false;
        if (dot(n1, n2) < Math.min(dot(o1, o2), 0.995) - 0.03) better = false;
        if (!better) break;
      }
      if (!better) continue;
      index[t1 * 3] = a;
      index[t1 * 3 + 1] = d;
      index[t1 * 3 + 2] = c;
      index[t2 * 3] = d;
      index[t2 * 3 + 1] = b;
      index[t2 * 3 + 2] = c;
      touched[t1] = touched[t2] = 1;
      const cd = canonKey(c, d);
      canonCount.set(cd, (canonCount.get(cd) ?? 0) + 2);
      removed.push(canonKey(a, b));
      passFlips++;
    }
    for (const e of removed) canonCount.set(e, (canonCount.get(e) ?? 0) - 2);
    flips += passFlips;
    if (!passFlips) break;
  }
  return flips;
}

/**
 * Untangle folds in a relax region before flattening it. Relax sets each vertex's height from its tangent-plane
 * position, so skin folded over itself (an authored crease, or a sculpt pushing one row past the next) becomes a sharp
 * crease that moving along the normal can never undo, and refinement would only cut it into more visible pieces. A
 * triangle whose corners face the region but whose tangent-plane shape is inverted or crushed (quality below
 * UNTANGLE_MIN_QUALITY) is folded; its vertices and their two-ring slide in the tangent plane toward the centroid of
 * their neighbours until no fold is left (bounded iterations; the rim stays put). Real overhangs, whose skin faces away,
 * are left alone. Mutates P; returns the moved vertex ids and the fold count before and after.
 */
/**
 * Smooth creases sharper than `bendDeg` inside a footprint along the vertex normals (see `fairBendDeg`). Works on weld
 * ids so UV seams move together; returns the vertices it moved.
 */
export function fairRegionCreases(
  P: Float32Array | number[],
  index: ArrayLike<number>,
  canon: ArrayLike<number>,
  fp: Rig3DSurfaceFootprint,
  verts: ArrayLike<number>,
  bendDeg: number,
  iterations = 6,
  weightAt?: (u: number, v: number) => number,
  rings = 2,
  maxEdgeMm = Infinity,
): number[] {
  const inRegion = new Float64Array(canon.length).fill(-1); // weld id -> rim fade x weightAt
  for (let k = 0; k < verts.length; k++) {
    const i = verts[k]!;
    const l = toSurfaceLocal(fp, P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
    const w = weightAt
      ? Math.max(
          0,
          Math.min(
            1,
            finiteOr0(() => weightAt(l.u, l.v)),
          ),
        )
      : 1;
    const depthFade = 1 - smoothstep(0.8, 1, Math.abs(l.w) / Math.max(1e-6, fp.radiusMm.depth));
    inRegion[canon[i]!] = (1 - smoothstep(0.7, 0.95, l.r)) * depthFade * w;
  }
  // Triangles with all three weld ids in the region; edges between weld ids with their two faces.
  const tris: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = canon[index[t]!]!, b = canon[index[t + 1]!]!, c = canon[index[t + 2]!]!; // prettier-ignore
    if (a === b || b === c || c === a || inRegion[a]! < 0 || inRegion[b]! < 0 || inRegion[c]! < 0) continue;
    tris.push(a, b, c);
  }
  if (!tris.length) return [];
  const pos = new Float64Array(P);
  const nbrs = new Map<number, Set<number>>();
  const link = (a: number, b: number) => {
    let s = nbrs.get(a);
    if (!s) nbrs.set(a, (s = new Set()));
    s.add(b);
  };
  // Numeric edge keys and one cached normal per triangle. Each face
  // participates in up to three comparisons during crease detection.
  const edgeFaces = new Map<number, number[]>();
  const face = new Float64Array(tris.length);
  const length = new Float64Array(tris.length / 3);
  for (let t = 0; t < tris.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = tris[t + k]!,
        b = tris[t + ((k + 1) % 3)]!;
      link(a, b);
      link(b, a);
      const key = Math.min(a, b) * canon.length + Math.max(a, b);
      const f = edgeFaces.get(key);
      if (f) f.push(t);
      else edgeFaces.set(key, [t]);
    }
    const a = 3 * tris[t]!,
      b = 3 * tris[t + 1]!,
      c = 3 * tris[t + 2]!;
    const ux = pos[b]! - pos[a]!,
      uy = pos[b + 1]! - pos[a + 1]!,
      uz = pos[b + 2]! - pos[a + 2]!;
    const vx = pos[c]! - pos[a]!,
      vy = pos[c + 1]! - pos[a + 1]!,
      vz = pos[c + 2]! - pos[a + 2]!;
    face[t] = uy * vz - uz * vy;
    face[t + 1] = uz * vx - ux * vz;
    face[t + 2] = ux * vy - uy * vx;
    length[t / 3] = Math.hypot(face[t]!, face[t + 1]!, face[t + 2]!);
  }
  // Seeds: both ends of every edge sharper than bendDeg; then two rings at 2/3 and 1/3.
  const cosMax = Math.cos((bendDeg * Math.PI) / 180);
  const weight = new Map<number, number>();
  for (const [key, faces] of edgeFaces) {
    if (faces.length !== 2) continue;
    const f = faces[0]!,
      g = faces[1]!;
    const l = length[f / 3]! * length[g / 3]!;
    if (l < 1e-30 || (face[f]! * face[g]! + face[f + 1]! * face[g + 1]! + face[f + 2]! * face[g + 2]!) / l >= cosMax) continue;
    const a = Math.floor(key / canon.length),
      b = key % canon.length;
    if (!(inRegion[a]! > 0 && inRegion[b]! > 0)) continue;
    const i = a * 3,
      j = b * 3;
    if (Math.hypot(pos[i]! - pos[j]!, pos[i + 1]! - pos[j + 1]!, pos[i + 2]! - pos[j + 2]!) > maxEdgeMm * MM) continue;
    weight.set(a, 1);
    weight.set(b, 1);
  }
  if (!weight.size) return [];
  const r = Math.max(0, Math.min(8, Math.round(rings)));
  for (const w of Array.from({ length: r }, (_, k) => (r - k) / (r + 1))) {
    const add: number[] = [];
    for (const id of weight.keys()) for (const n of nbrs.get(id) ?? []) if (!weight.has(n)) add.push(n);
    for (const n of add) if (!weight.has(n)) weight.set(n, w);
  }
  // The footprint rim and its edge vertices (an edge with one face) stay put.
  for (const [key, faces] of edgeFaces)
    if (faces.length === 1) {
      weight.delete(Math.floor(key / canon.length));
      weight.delete(key % canon.length);
    }
  const ids = [...weight.keys()].sort((a, b) => a - b);
  const wOf = ids.map((id) => weight.get(id)! * inRegion[id]!);
  if (!wOf.some((w) => w > 0)) return [];
  // Each Taubin pass needs normals only at free vertices. Preserve triangle
  // and neighbour order, but visit just their incident faces, reusing the
  // temporary buffers across the positive and negative passes.
  const active = new Uint8Array(canon.length);
  const normals = new Float64Array(canon.length * 3);
  const next = new Float64Array(ids.length * 3);
  const incident: number[] = [];
  for (const id of ids) active[id] = 1;
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t]!,
      b = tris[t + 1]!,
      c = tris[t + 2]!;
    if (active[a] || active[b] || active[c]) incident.push(a, b, c);
  }
  const step = (factor: number) => {
    for (const id of ids) normals[3 * id] = normals[3 * id + 1] = normals[3 * id + 2] = 0;
    for (let t = 0; t < incident.length; t += 3) {
      const a = 3 * incident[t]!,
        b = 3 * incident[t + 1]!,
        c = 3 * incident[t + 2]!;
      const ux = pos[b]! - pos[a]!,
        uy = pos[b + 1]! - pos[a + 1]!,
        uz = pos[b + 2]! - pos[a + 2]!,
        vx = pos[c]! - pos[a]!,
        vy = pos[c + 1]! - pos[a + 1]!,
        vz = pos[c + 2]! - pos[a + 2]!;
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (let j = t; j < t + 3; j++) {
        const id = incident[j]!;
        if (!active[id]) continue;
        normals[3 * id]! += nx;
        normals[3 * id + 1]! += ny;
        normals[3 * id + 2]! += nz;
      }
    }
    for (let k = 0; k < ids.length; k++) {
      const id = ids[k]!,
        p = 3 * id,
        ns = nbrs.get(id)!;
      let mx = 0,
        my = 0,
        mz = 0;
      for (const n of ns) {
        const q = 3 * n;
        mx += pos[q]!;
        my += pos[q + 1]!;
        mz += pos[q + 2]!;
      }
      const nx = normals[3 * id]!,
        ny = normals[3 * id + 1]!,
        nz = normals[3 * id + 2]!;
      const nl = Math.hypot(nx, ny, nz) || 1;
      const d = (((mx / ns.size - pos[p]!) * nx + (my / ns.size - pos[p + 1]!) * ny + (mz / ns.size - pos[p + 2]!) * nz) / nl) * factor * wOf[k]!;
      next[3 * k] = pos[p]! + (nx / nl) * d;
      next[3 * k + 1] = pos[p + 1]! + (ny / nl) * d;
      next[3 * k + 2] = pos[p + 2]! + (nz / nl) * d;
    }
    for (let k = 0; k < ids.length; k++) {
      const p = 3 * ids[k]!;
      pos[p] = next[3 * k]!;
      pos[p + 1] = next[3 * k + 1]!;
      pos[p + 2] = next[3 * k + 2]!;
    }
  };
  for (let it = 0; it < iterations; it++) {
    step(0.5);
    step(-0.53);
  }
  const moved: number[] = [];
  for (let k = 0; k < verts.length; k++) {
    const i = verts[k]!;
    const id = canon[i]!;
    if (!weight.has(id)) continue;
    const p = 3 * id;
    P[i * 3] = pos[p]!;
    P[i * 3 + 1] = pos[p + 1]!;
    P[i * 3 + 2] = pos[p + 2]!;
    moved.push(i);
  }
  return moved;
}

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
function relaxFitOf(m: MeshData, fp: Rig3DSurfaceFootprint, convex = false): number[] | null {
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
  return fitRelaxSurface(us, vs, ws, rs, convex);
}

/**
 * The split test for a region: true where the triangle is near a hint (appendage root, port rim, `refineCore`), or
 * where height + relax, pigment or a corrective sampled at its edge midpoints and centroid departs from the linear
 * interpolation of its corners. Uniform regions without hints get no test (every footprint triangle splits).
 */
export function regionRefineTest(
  spec: Rig3DSurfaceRegionSpec,
  fp: Rig3DSurfaceFootprint,
  opts: {
    restSignals?: Rig3DPoseSignals;
    hints?: Rig3DRefineHint[];
    relaxFit?: number[] | null;
    /** Pointwise static deformers (see Rig3DDisplacementSampler); their displacement is one more sampled field. */
    displacement?: Rig3DDisplacementSampler | null;
    /** Rest vertex normals of the mesh being refined (read at each test), for `refineBendDeg`. */
    normals?: () => ArrayLike<number>;
  } = {},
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
  const tints = (spec.tint ?? []).filter((layer) => layer.refine !== false);
  const correctives = spec.correctives ?? [];
  const T = ADAPTIVE_REFINE_THRESHOLDS;
  const bendCos = spec.refineBendDeg && spec.refineBendDeg > 0 && opts.normals ? Math.cos((spec.refineBendDeg * Math.PI) / 180) : null;
  const pv = new THREE.Vector3();
  const displacement = opts.displacement ?? null;
  // Scalar fields at one model-space point: [height + relax (mm), tint weights..., corrective x, y, z..., deform x, y, z].
  const deformAt = 1 + tints.length + correctives.length * 3;
  const fieldCount = deformAt + (displacement ? 3 : 0);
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
    if (displacement) {
      try {
        displacement(x, y, z, out, o + deformAt);
      } catch {
        out[o + deformAt] = out[o + deformAt + 1] = out[o + deformAt + 2] = 0;
      }
      for (let k = 0; k < 3; k++) {
        const v = out[o + deformAt + k]! / MM;
        out[o + deformAt + k] = Number.isFinite(v) ? v : 0;
      }
    }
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
    if (displacement) {
      let dx = mid[deformAt]!;
      let dy = mid[deformAt + 1]!;
      let dz = mid[deformAt + 2]!;
      for (const c of corners) {
        dx -= c[deformAt]! / n;
        dy -= c[deformAt + 1]! / n;
        dz -= c[deformAt + 2]! / n;
      }
      if (Math.hypot(dx, dy, dz) > T.deformMm) return true;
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
    if (bendCos !== null) {
      const N = opts.normals!();
      const dot = (i: number, j: number) => N[i * 3]! * N[j * 3]! + N[i * 3 + 1]! * N[j * 3 + 1]! + N[i * 3 + 2]! * N[j * 3 + 2]!;
      if (dot(a, b) < bendCos || dot(b, c) < bendCos || dot(c, a) < bendCos) {
        const l = toSurfaceLocal(fp, gx, gy, gz);
        if (!spec.fairWeight || finiteOr0(() => spec.fairWeight!(l.u, l.v)) > 0) return true;
      }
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
  scratch?: { ring: Uint8Array; acc: Float64Array },
): number {
  const endNormals = measure('welded normals');
  const count = canon.length;
  const ring = scratch?.ring.fill(0) ?? new Uint8Array(count); // indexed by weld id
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
  const acc = scratch?.acc.fill(0) ?? new Float64Array(count * 3);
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
    acc[ca * 3] += nx;
    acc[ca * 3 + 1] += ny;
    acc[ca * 3 + 2] += nz;
    acc[cb * 3] += nx;
    acc[cb * 3 + 1] += ny;
    acc[cb * 3 + 2] += nz;
    acc[cc * 3] += nx;
    acc[cc * 3 + 1] += ny;
    acc[cc * 3 + 2] += nz;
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
  endNormals();
  return touched;
}

/**
 * Smooth shading across a change in triangle density, without moving the
 * surface or changing its weights. Build a compact stencil once per topology.
 * Shared UV twins use the same neighbours. Steep creases reject the blend.
 */
export function makeNormalFilter(index: ArrayLike<number>, canon: ArrayLike<number>, weight: Float32Array) {
  const links: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const i = canon[index[t + k]!]!;
      if (weight[i]! > 0) links.push(i, canon[index[t + ((k + 1) % 3)]!]!, canon[index[t + ((k + 2) % 3)]!]!);
    }
  }
  const targets: number[] = [];
  for (let i = 0; i < canon.length; i++) if (weight[canon[i]!]! > 0) targets.push(i);
  const sums = new Float32Array(canon.length * 4);
  return (normals: Float32Array) => {
    for (let pass = 0; pass < 2; pass++) {
      sums.fill(0);
      for (let t = 0; t < links.length; t += 3) {
        const v = links[t]!,
          i = v * 3,
          off = v * 4;
        for (let j = t + 1; j <= t + 2; j++) {
          const b = links[j]! * 3;
          const dot = normals[i]! * normals[b]! + normals[i + 1]! * normals[b + 1]! + normals[i + 2]! * normals[b + 2]!;
          const w = smoothstep(0.84, 0.98, dot);
          sums[off] += w * normals[b]!;
          sums[off + 1] += w * normals[b + 1]!;
          sums[off + 2] += w * normals[b + 2]!;
          sums[off + 3] += w;
        }
      }
      for (const i of targets) {
        const v = canon[i]!,
          off = v * 4;
        const total = sums[off + 3]!;
        if (total < 1e-5) continue;
        const w = weight[v]!;
        const x = (1 - w) * normals[i * 3]! + (w * sums[off]!) / total;
        const y = (1 - w) * normals[i * 3 + 1]! + (w * sums[off + 1]!) / total;
        const z = (1 - w) * normals[i * 3 + 2]! + (w * sums[off + 2]!) / total;
        const len = Math.sqrt(x * x + y * y + z * z) || 1;
        normals[i * 3] = x / len;
        normals[i * 3 + 1] = y / len;
        normals[i * 3 + 2] = z / len;
      }
    }
  };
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
  opts: { hints?: Rig3DRefineHint[]; displacement?: Rig3DDisplacementSampler | null } = {},
): Rig3DRefineResult {
  if (!(spec.anchor instanceof THREE.Vector3)) throw new Error('refineTorsoRegion: pass a point anchor, or register the region on a rig');
  const before = geo.getAttribute('position').count;
  const m = meshDataFromGeometry(geo);
  const normal = spec.normal ?? nearestNormal(m, spec.anchor);
  const fp = footprintOf(surfaceFrame(spec.anchor, normal), spec);
  // Adaptive regions (T-2531) split only where height, pigment or correctives need it; the fields are re-sampled on
  // every level's new vertices.
  const relaxFit = (spec.relax ?? 0) > 0 && isAdaptiveRegion(spec) ? relaxFitOf(m, fp, !!spec.relaxConvex) : null;
  const P0 = m.attrs.find((x) => x.name === 'position')!.data;
  if (spec.retriangulate) flipRegionEdges(P0, m.index, m.canon, fp, opts.displacement ?? null);
  for (let l = 0; l < levels; l++) {
    if (!refineOnce(m, fp, regionRefineTest(spec, fp, { relaxFit, hints: opts.hints, displacement: opts.displacement }))) break;
  }
  if (spec.retriangulate) flipRegionEdges(m.attrs.find((x) => x.name === 'position')!.data, m.index, m.canon, fp, opts.displacement ?? null);
  writeMeshData(geo, m);
  return {
    remap: identityRemap(before),
    regionVerts: footprintVerts(m, fp, spec.includeBackfaces ? 1 : (spec.relax ?? 0) > 0 ? UNTANGLE_CORE_R : 0),
  };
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

function legAngles(bone: THREE.Bone | undefined, side: 1 | -1): { flex: number; abduct: number } {
  const child = bone?.children.find((c) => (c as THREE.Bone).isBone) as THREE.Bone | undefined;
  if (!bone || !child || child.position.lengthSq() < 1e-10) return { flex: 0, abduct: 0 };
  // Bones are built with identity rest rotations, so the child's local offset is the rest direction in the parent frame.
  const rest = child.position;
  _d.copy(rest).applyQuaternion(_q.copy(bone.quaternion));
  const flexOf = (x: THREE.Vector3) => Math.atan2(x.z, -x.y);
  const abdOf = (x: THREE.Vector3) => Math.atan2(x.x * side, Math.hypot(x.y, x.z));
  return { flex: flexOf(_d) - flexOf(rest), abduct: abdOf(_d) - abdOf(rest) };
}

/** Pose signals from bone rotations relative to the rest pose. All zero at rest. */
export function computePoseSignals(bonesByName: Record<string, THREE.Bone>, opts: { gluteFullness01?: number } = {}): Rig3DPoseSignals {
  const l = legAngles(bonesByName.lThigh, 1);
  const r = legAngles(bonesByName.rThigh, -1);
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
    kneeFlexL: Math.max(0, -legAngles(bonesByName.lShin, 1).flex),
    kneeFlexR: Math.max(0, -legAngles(bonesByName.rShin, -1).flex),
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
export const CORE_NAVEL_REGION_ID = 'core.navel';

/**
 * Natural umbilical dimple on the anterior abdominal midline: subtle teardrop cup with a soft superior
 * hood lip and shaded interior tint so it reads cleanly in both 3D PBR lighting and 2D flat shaders.
 */
export function navelRegionSpec(opts: {
  anchor: THREE.Vector3;
  normal?: THREE.Vector3;
  shadeHex: string;
  scaleXZ?: number;
  scaleY?: number;
}): Rig3DSurfaceRegionSpec {
  const s = opts.scaleXZ ?? 1;
  const sy = opts.scaleY ?? 1;
  return {
    id: CORE_NAVEL_REGION_ID,
    anchor: opts.anchor.clone(),
    normal: (opts.normal ?? new THREE.Vector3(0, 0, 1)).clone().normalize(),
    radiusMm: { u: 18 * s, v: 22 * sy, depth: 24 * s },
    refineLevels: 0,
    height: (u, v) => {
      const cup = -3.4 * Math.exp(-((u / 4.8) ** 2) - ((v + 0.4) / 6.2) ** 2);
      const hood = 0.9 * Math.exp(-((u / 5.8) ** 2) - ((v - 5.8) / 3.6) ** 2);
      const linea = -0.35 * Math.exp(-((u / 3.2) ** 2) - ((v - 13.5) / 10.0) ** 2);
      return cup + hood + linea;
    },
    tint: [
      {
        colorHex: opts.shadeHex,
        weight: (u, v) => 0.88 * Math.exp(-((u / 4.2) ** 2) - ((v + 0.4) / 5.5) ** 2),
      },
    ],
  };
}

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
  /** Extend an original per-vertex scalar over the latest refinement tree.
   * Stage-owned vertices outside that tree have zero displacement. */
  refineScalar(original: Float32Array): Float32Array;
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
  /** Vertices of a registered region's footprint after the latest rebuild, or null for an unknown id. */
  regionVertices(id: string): Uint32Array | null;
  /** Material keys appended by stages in group order (1..N, starting with 'default'). */
  portMaterialKeys(): string[];
  /** Update active GPU draw-index range (startOffset + activeCount within fullCount) without rebuilding buffers. */
  setExtraGroupRange(ownerId: string, startOffset: number, activeCount: number): boolean;
  /** Update active GPU draw-index count for a stage owner (0..fullCount) without rebuilding buffers. */
  setExtraGroupVisibleCount(ownerId: string, activeCount: number): boolean;
  /** Inspect a stage owner's draw-group range and active count, if any. */
  getExtraGroupRun(ownerId: string): { start: number; fullCount: number; activeCount: number } | null;
  /** Ids of the registered regions, in registration order. */
  regionIds(): string[];
  /** The footprint frame (rest shape, before torso deformers) of a registered region, or null. */
  regionFrame(id: string): Rig3DSurfaceFrame | null;
  /** The spec a region was registered with, or null. */
  regionSpec(id: string): Rig3DSurfaceRegionSpec | null;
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
  /** Additional GPU texture cost for a named target mirrored on fitted meshes. */
  extraMorphBytes?: (id: string) => number;
  /** Soft changes (focus, distance LOD) rebuild at most this often. Default 400 ms. */
  minRebuildIntervalMs?: number;
  now?: () => number;
  /** Where the dropped-corrective warning goes (once per distinct set). Default console.warn. */
  warn?: (message: string) => void;
  /** Pointwise static deformers as a displacement sampler (read on every rebuild); adaptive regions refine on it. */
  staticDisplacement?: () => Rig3DDisplacementSampler | null;
  /** Linear preview deltas. Preserve the authored basis wherever no region displaced the skin. */
  previewAttribute?: string;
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
  /** Preserve clearance at a shared cut edge during the final fold repair.
   * Outward motion and motion along the edge remain available. */
  preserveClearance?(i: number, outward: THREE.Vector3, radius: number, radial?: number, contour?: boolean): void;
  /** Interpolate pose correctives from a skin edge onto a new vertex. */
  followEdge?(v: number, a: number, b: number, mix: number, weight: number): void;
  region(id: string): Rig3DTorsoEditRegion | null;
  appendVertex(
    copyFrom: number,
    o: { position: THREE.Vector3; normal: THREE.Vector3; uv?: [number, number]; skin?: { indices: number[]; weights: number[] } },
  ): number;
  /** Triangles drawn with material 1+ (mucosa / custom port materialKey), optionally tagged by ownerId for per-port culling. */
  addTriangles(tris: number[], materialKey?: string, ownerId?: string): void;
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

// A sculpt can bring two vertices within a fraction of a millimeter while their
// joint weights still correspond to the old, longer edge. Rebalance on the
// final surface once per rebuild. Keep the existing four influences per weld.
function conditionWeights(m: MeshData, entries: RegionEntry[]) {
  if (!entries.some((e) => e.spec.skinSmoothing)) return;
  const P = m.attrs.find((a) => a.name === 'position')!.data;
  const I = m.attrs.find((a) => a.name === 'skinIndex')?.data;
  const skin = m.attrs.find((a) => a.name === 'skinWeight');
  if (skin?.ctor !== Float32Array || skin.itemSize !== 4) return;
  const W = skin.data;
  if (!I) return;
  const mask = new Float32Array(m.count);
  for (const e of entries)
    if (e.spec.skinSmoothing)
      for (let k = 0; k < e.verts.length; k++) {
        const i = m.canon[e.verts[k]!]!;
        mask[i] = Math.max(mask[i]!, rimFade(e.local[k * 4 + 3]!));
      }
  // Inverse squared distance, capped at a 0.1 mm separation.
  // Bone membership is fixed throughout the four diffusion passes. Compile
  // the matching influences once, keeping the original accumulation order.
  const pairs: number[] = [];
  const factors: number[] = [];
  for (let t = 0; t < m.index.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const i = m.canon[m.index[t + k]!]!;
      if (!mask[i]) continue;
      for (let j = 1; j <= 2; j++) {
        const b = m.canon[m.index[t + ((k + j) % 3)]!]!;
        const dx = P[i * 3]! - P[b * 3]!,
          dy = P[i * 3 + 1]! - P[b * 3 + 1]!,
          dz = P[i * 3 + 2]! - P[b * 3 + 2]!;
        const w = 1 / Math.max(1e-8, dx * dx + dy * dy + dz * dz);
        for (let slot = b * 4; slot < b * 4 + 4; slot++)
          if (W[slot]) {
            for (let dst = i * 4; dst < i * 4 + 4; dst++)
              if (I[dst] === I[slot] && W[dst]) {
                pairs.push(dst, slot);
                factors.push(w);
                break;
              }
          }
      }
    }
  const sums = new Float32Array(W.length);
  for (let pass = 0; pass < 4; pass++) {
    sums.fill(0);
    for (let k = 0; k < factors.length; k++) sums[pairs[2 * k]!]! += factors[k]! * W[pairs[2 * k + 1]!]!;
    for (let v = 0; v < m.count; v++) {
      if (v !== m.canon[v]) continue;
      const off = v * 4;
      const sum = sums[off]! + sums[off + 1]! + sums[off + 2]! + sums[off + 3]!;
      if (!sum) continue;
      const a = mask[off / 4]! * 0.5;
      for (let j = 0; j < 4; j++) W[v * 4 + j] = (1 - a) * W[v * 4 + j]! + (a * sums[off + j]!) / sum;
    }
  }
  // Fade the weakest weights before a spring displaces the fourth slot.
  // Each UV copy inherits the canonical indices and normalized weights.
  for (let v = 0; v < m.count; v++) {
    const src = m.canon[v]!;
    const a = mask[src]!;
    if (!a) continue;
    const i = v * 4;
    if (src !== v) {
      for (let k = 0; k < 4; k++) {
        I[i + k] = I[src * 4 + k]!;
        W[i + k] = W[src * 4 + k]!;
      }
      continue;
    }
    let total = 0;
    for (let k = i; k < i + 4; k++) {
      W[k]! *= 1 - a + a * smoothstep(0, 0.1, W[k]!);
      total += W[k]!;
    }
    if (total > 0) for (let k = i; k < i + 4; k++) W[k]! /= total;
  }
}

interface ExtraGroupBucket {
  materialKey: string;
  ownerId: string;
  tris: number[];
}

interface EdgeSample {
  v: number;
  a: number;
  b: number;
  mix: number;
  weight: number;
}

interface CutBound {
  plane: THREE.Plane;
  radial: number;
  contour: boolean;
}

// A densely sampled cut can double back on itself where two skirts
// meet. Even correctly wound triangles can then cross after skinning.
// Redistribute only the original skin on guarded edges. Read the final
// triangles because a later cut can remove part of an earlier boundary.
function relaxCutEdges(mesh: MeshData, positions: number[], skinVertices: number, bounds: Map<number, CutBound>, dirty: Uint8Array): void {
  const links = new Map<number, Set<number>>();
  for (const [v, bound] of bounds) {
    // Coarser loops need their corner samples to hold the silhouette.
    if (v < skinVertices && bound.radial >= 32) links.set(v, new Set());
  }
  if (!links.size) return;
  const connect = (a: number, b: number) => {
    if (a >= skinVertices || b >= skinVertices) return;
    const u = mesh.canon[a]!,
      v = mesh.canon[b]!;
    links.get(u)?.add(v);
    links.get(v)?.add(u);
  };
  for (let i = 0; i < mesh.index.length; i += 3) {
    const a = mesh.index[i]!,
      b = mesh.index[i + 1]!,
      c = mesh.index[i + 2]!;
    if (a >= skinVertices) connect(b, c);
    else if (b >= skinVertices) connect(c, a);
    else if (c >= skinVertices) connect(a, b);
  }
  const chain = [];
  for (const [v, neighbors] of links) {
    if (neighbors.size !== 2) continue;
    const [a, b] = neighbors;
    // Preserve the shape of the sampled contour except where it doubles
    // back. An acute zigzag can fold the neighboring strip under skinning
    // even when the bind triangles are clear. Ease out the corner bias
    // below about 20 degrees between the two outgoing edges.
    const initial = new THREE.Vector3().fromArray(positions, 3 * v);
    let hold = 0.04;
    if (bounds.get(v)!.contour) {
      const left = new THREE.Vector3()
        .fromArray(positions, 3 * a!)
        .sub(initial)
        .normalize();
      const right = new THREE.Vector3()
        .fromArray(positions, 3 * b!)
        .sub(initial)
        .normalize();
      hold = THREE.MathUtils.lerp(0.15, 0.035, THREE.MathUtils.smoothstep(left.dot(right), 0.94, 1));
    }
    chain.push({
      v,
      a: a!,
      b: b!,
      hold,
      initial,
      plane: bounds.get(v)!.plane,
      next: new THREE.Vector3(),
    });
  }
  const current = new THREE.Vector3(),
    other = new THREE.Vector3();
  // Take simultaneous, bounded steps so vertex order and UV splits do
  // not bias the result. Preserve the radial reserve for the fold pass.
  for (let pass = 0; pass < 12; pass++) {
    for (const { v, a, b, plane, next, initial, hold } of chain) {
      current.fromArray(positions, 3 * v);
      next
        .fromArray(positions, 3 * a)
        .add(other.fromArray(positions, 3 * b))
        .multiplyScalar(0.5)
        .lerp(initial, hold)
        .sub(current)
        .multiplyScalar(0.45)
        .clampLength(0, MAX_FOLD_REPAIR_STEP);
      const room = Math.max(0, plane.distanceToPoint(current));
      next.addScaledVector(plane.normal, -Math.min(0, room + next.dot(plane.normal))).add(current);
    }
    for (const { v, next } of chain) next.toArray(positions, 3 * v);
  }
  // Moving only the cut can pinch the next row of skin under a pose.
  // Index the incident corners once, then visit a few rings around the cut.
  // Use weld IDs throughout so a UV split cannot separate the two sides.
  const first = new Int32Array(skinVertices).fill(-1);
  const previous = new Int32Array(mesh.index.length);
  for (let i = 0; i < mesh.index.length; i++) {
    const v = mesh.canon[mesh.index[i]!]!;
    if (v >= skinVertices) continue;
    previous[i] = first[v]!;
    first[v] = i;
  }
  const visited = new Set(links.keys());
  let front = [...visited];
  const cells = [];
  for (let layer = 0; layer <= 3; layer++) {
    const nextLayer: number[] = [];
    for (const v of front) {
      const ns = new Set<number>();
      let boundary = false;
      for (let i = first[v]!; i >= 0; i = previous[i]!) {
        for (let j = 1; j <= 2; j++) {
          const u = mesh.canon[mesh.index[i - (i % 3) + ((i + j) % 3)]!]!;
          if (u >= skinVertices) {
            boundary = true;
            continue;
          }
          ns.add(u);
          if (!visited.has(u)) {
            visited.add(u);
            nextLayer.push(u);
          }
        }
      }
      if (!layer || boundary || ns.size < 3) continue;
      cells.push({ v, ns, weight: Math.min(1, (4 - layer) / 3) * 0.45, next: new THREE.Vector3() });
      dirty[v] = 1;
    }
    front = nextLayer;
  }
  for (let pass = 0; pass < 3; pass++) {
    for (const { v, ns, next, weight } of cells) {
      current.fromArray(positions, 3 * v);
      next.setScalar(0);
      for (const u of ns) next.add(other.fromArray(positions, 3 * u));
      next
        .multiplyScalar(1 / ns.size)
        .sub(current)
        .multiplyScalar(weight)
        .clampLength(0, MAX_FOLD_REPAIR_STEP)
        .add(current);
    }
    for (const { v, next } of cells) next.toArray(positions, 3 * v);
  }
  for (const { v } of chain) dirty[v] = 1;
  for (let i = 0; i < skinVertices; i++) {
    const v = mesh.canon[i]!;
    if (i === v || !dirty[v]) continue;
    current.fromArray(positions, 3 * v).toArray(positions, 3 * i);
    dirty[i] = 1;
  }
}

function createMeshEdit(
  m: MeshData,
  entries: RegionEntry[],
  tints: Map<number, [number, number, number, number]>,
  extraGroups: Map<string, ExtraGroupBucket>,
  clearance: Map<number, CutBound>,
  samples: EdgeSample[],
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
    followEdge(v, a, b, mix, weight) {
      samples.push({ v, a, b, mix, weight });
    },
    preserveClearance(i, outward, radius, radial = 0, contour = false) {
      const direction = outward.clone().normalize();
      const at = new THREE.Vector3().fromArray(P, 3 * i);
      // The maximum correction per fold pass is 0.5 mm. Keep that step in
      // reserve so an outer vertex can relax without overshooting the cut.
      at.addScaledVector(direction, radius + MAX_FOLD_REPAIR_STEP - outward.length());
      clearance.set(m.canon[i] ?? i, { plane: new THREE.Plane().setFromNormalAndCoplanarPoint(direction, at), radial, contour });
    },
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
      const c = m.originalKeys?.get(key) ?? m.weldKeys.get(key);
      if (c === undefined) {
        m.weldKeys.set(key, i);
        m.canon[i] = i;
      } else m.canon[i] = c;
      return i;
    },
    addTriangles(tris, materialKey = 'default', ownerId = '') {
      const owner = ownerId || materialKey;
      const bucketKey = `${materialKey}::${owner}`;
      let bucket = extraGroups.get(bucketKey);
      if (!bucket) {
        bucket = { materialKey, ownerId: owner, tris: [] };
        extraGroups.set(bucketKey, bucket);
      }
      for (const t of tris) bucket.tris.push(t);
    },
    setTint(i, r, g, b, coverage) {
      tints.set(i, [r, g, b, Math.min(1, Math.max(0, coverage))]);
    },
  };
}

/**
 * Bake `regionDetail` / `regionDetail2` (one per layer slot: u, v in pattern units, pattern + 8 × channel, amplitude
 * mm) and `regionTintDyn` (channel, weight, disc channel, rim fade). Every footprint vertex carries its region's codes, even at zero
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
  const dyn = new Float32Array(count * 4);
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
      if (layer.useDisc && e.spec.tint?.some((t) => t.visible !== false && t.disc)) continue;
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
        dyn[i * 4] = ch;
        dyn[i * 4 + 1] = w;
        anyDyn = true;
      }
    }
  }
  (['regionDetail', 'regionDetail2'] as const).forEach((name, slot) => {
    if (used[slot]) geo.setAttribute(name, new THREE.BufferAttribute(slots[slot]!, 4));
    else if (geo.getAttribute(name)) geo.deleteAttribute(name);
  });
  const animatedDisc = bakeDiscTint(geo, count, entries, channels, dyn);
  if (anyDyn || animatedDisc) geo.setAttribute('regionTintDyn', new THREE.BufferAttribute(dyn, 4));
  else if (geo.getAttribute('regionTintDyn')) geo.deleteAttribute('regionTintDyn');
}

/**
 * Bake `regionDisc` (u, v in mm round the disc centre, v divided by its vScale; inner and outer radius mm) and
 * `regionDiscColor` (rgb, 1 - strength) for tint layers drawn per pixel (`disc`, T-2555). Every footprint vertex of
 * a region with a disc carries it, faded by the region's rim, so a triangle never interpolates toward another disc;
 * where regions overlap, the vertex nearer its region's centre wins. The w channel stores 1 - strength, so a mesh
 * without the attribute (GL default 0, 0, 0, 1) draws no disc.
 */
export function bakeDiscTint(
  geo: THREE.BufferGeometry,
  count: number,
  entries: ReadonlyArray<{ spec: Rig3DSurfaceRegionSpec; verts: Uint32Array; local: Float32Array }>,
  channels?: SurfaceChannels,
  dyn?: Float32Array,
): boolean {
  let animated = false;
  const disc = new Float32Array(count * 4);
  const col = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) col[i * 4 + 3] = 1;
  const best = new Float32Array(count).fill(-1);
  const color = new THREE.Color();
  let any = false;
  for (const e of entries) {
    const layer = (e.spec.tint ?? []).find((t) => t.visible !== false && t.disc);
    const d = layer?.disc;
    if (!layer || !d) continue;
    const live = e.spec.dynamicTint?.find((t) => t.useDisc);
    const channel = live ? (channels?.tintIndex(live.channel, live.colorHex) ?? 0) : 0;
    const inner = Math.max(0, d.innerMm);
    const outer = Math.max(inner + 0.01, d.outerMm);
    const vScale = d.vScale && d.vScale > 0 ? d.vScale : 1;
    const strength = Math.max(0, Math.min(1, d.strength ?? 1));
    const cu = d.centerMm?.u ?? 0;
    const cv = d.centerMm?.v ?? 0;
    color.set(layer.colorHex);
    for (let k = 0; k < e.verts.length; k++) {
      const i = e.verts[k]!;
      if (i >= count) continue;
      const fade = rimFade(e.local[k * 4 + 3]!);
      if (!(fade > best[i]!)) continue;
      best[i] = fade;
      if (dyn) {
        dyn[i * 4 + 2] = Math.max(0, channel);
        dyn[i * 4 + 3] = channel > 0 ? fade : 0;
        animated ||= channel > 0;
      }
      disc[i * 4] = e.local[k * 4]! - cu;
      disc[i * 4 + 1] = (e.local[k * 4 + 1]! - cv) / vScale;
      disc[i * 4 + 2] = inner;
      disc[i * 4 + 3] = outer;
      col[i * 4] = color.r;
      col[i * 4 + 1] = color.g;
      col[i * 4 + 2] = color.b;
      col[i * 4 + 3] = 1 - strength * fade;
      any = true;
    }
  }
  if (any) {
    geo.setAttribute('regionDisc', new THREE.BufferAttribute(disc, 4));
    geo.setAttribute('regionDiscColor', new THREE.BufferAttribute(col, 4));
  } else {
    if (geo.getAttribute('regionDisc')) geo.deleteAttribute('regionDisc');
    if (geo.getAttribute('regionDiscColor')) geo.deleteAttribute('regionDiscColor');
  }
  return animated;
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
  let normalFilter: ReturnType<typeof makeNormalFilter> | undefined;
  let unfiltered: Float32Array | undefined;
  let weld = Uint32Array.from(pristine.canon);
  let parents = new Uint32Array(0);
  let correctives: Array<{ id: string; driver: (s: Rig3DPoseSignals) => number }> = [];
  const listeners = new Set<() => void>();
  const stages: Rig3DTorsoGeometryStage[] = [];
  let skinTriangleCount = pristine.index.length / 3;
  let lastPortMaterialKeys: string[] = ['default'];
  const ownerGroupRuns = new Map<string, { groupIndex: number; start: number; fullCount: number }>();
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
  // A region registered again under the same id (a live chest slider, T-2554) keeps its first slot, so refinement order
  // and budgets, and therefore the mesh, match a fresh build with the same specs.
  const orderById = new Map<string, number>();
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
    const displacement = opts.staticDisplacement?.() ?? null;
    const caps = entries.map((e) => {
      const boost = e.spec.id === focusId ? 1 : 0;
      const wanted = (e.spec.refineLevels ?? 1) + boost;
      return Math.max(0, Math.min(MAX_REFINE_LEVEL, wanted, maxSub + boost + lodBias));
    });
    const budgets = entries.map((e) => triangleBudget * (e.spec.id === focusId ? 4 : 1) * (lodBias < 0 ? 0.25 : 1));
    const spentBy = entries.map(() => 0);
    const tests = entries.map((e) =>
      memoRefineTest(
        regionRefineTest(e.spec, e.fp, {
          restSignals,
          displacement,
          hints: hintsFor(e),
          relaxFit: (e.spec.relax ?? 0) > 0 && isAdaptiveRegion(e.spec) ? relaxFitOf(m, e.fp, !!e.spec.relaxConvex) : null,
          normals: () => m.attrs.find((x) => x.name === 'normal')?.data ?? [],
        }),
      ),
    );
    const done = entries.map(() => false);
    for (const e of entries) e.levels = 0;
    let spent = 0;
    // Plans made for the estimate are reused when nothing was refined since: the mesh, and so the plan, is the same.
    let meshVersion = 0;
    const estimates = new Map<number, { plan: RefinePlan; version: number }>();
    let topoCache: { version: number; topo: RefineTopology } | null = null;
    const topology = () => {
      if (topoCache?.version !== meshVersion) topoCache = { version: meshVersion, topo: refineTopologyOf(m, topoCache?.topo) };
      return topoCache.topo;
    };
    const order = entries.map((_, i) => i).sort((a, b) => +(entries[b]!.spec.id === focusId) - +(entries[a]!.spec.id === focusId) || a - b);
    for (let level = 1; level <= MAX_REFINE_LEVEL; level++) {
      const cands: Array<{ i: number; cost: number }> = [];
      for (const i of order) {
        if (done[i] || caps[i]! < level || entries[i]!.levels !== level - 1) continue;
        const plan = planRefine(m, entries[i]!.fp, tests[i], topology);
        if (!plan) done[i] = true;
        else {
          cands.push({ i, cost: plan.added });
          estimates.set(i, { plan, version: meshVersion });
        }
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
          const est = estimates.get(o.i);
          const plan = est && est.version === meshVersion ? est.plan : planRefine(m, entries[o.i]!.fp, tests[o.i], topology);
          // The estimate was made before overlapping regions split this level (a small region inside a larger one):
          // the budgets hold for what is actually added.
          if (!plan || spent + plan.added > allowance || spentBy[o.i]! + plan.added > budgets[o.i]!) {
            done[o.i] = true;
            continue;
          }
          applyRefine(m, plan);
          meshVersion++;
          spentBy[o.i]! += plan.added;
          spent += plan.added;
          entries[o.i]!.levels = level;
        }
      }
    }
    return spent;
  };

  const rebuild = (retriesLeft = 8, measuredStages?: number): void => {
    const endRebuild = measure('regional build');
    const endRefine = measure('refinement and flips');
    const entries = [...regions.values()].sort((a, b) => a.order - b.order);
    const reserved = reservedNow();
    // The plan is a function of the regions and budgets, never of earlier plans (T-2554): refine for the whole budget,
    // and only when the stages then overflow it, retry without their measured cost. The stage cost depends on how
    // the budget was shared out, so a cost measured by an earlier plan would give another mesh than a cold build.
    const stageEstimate = measuredStages ?? 0;
    const m = cloneMeshData(pristine);
    const flipAll = () => {
      const displacement = opts.staticDisplacement?.() ?? null;
      const P0 = m.attrs.find((x) => x.name === 'position')!.data;
      for (const e of entries) {
        if (!e.spec.retriangulate) continue;
        // A region that relaxes untangles and reshapes its own footprint from the modelled triangles: leave them be.
        const keepOut = entries.filter((o) => o !== e && (o.spec.relax ?? 0) > 0).map((o) => o.fp);
        flipRegionEdges(P0, m.index, m.canon, e.fp, displacement, 8, keepOut);
      }
    };
    // Better-shaped triangles first so refinement splits them, not slivers; then once more over what it made.
    flipAll();
    const endPlan = measure('subdivision plan and apply');
    refineAll(m, entries, Math.max(0, totalBudget - reserved - stageEstimate));
    endPlan();
    flipAll();
    endRefine();
    const endRelax = measure('membership and relaxation');
    const P = m.attrs.find((x) => x.name === 'position')!.data;
    const N = m.attrs.find((x) => x.name === 'normal')!.data;
    let count = m.count;

    // Region membership and tangent coordinates on the refined mesh.
    for (const e of entries) {
      const verts = footprintVerts(m, e.fp, e.spec.includeBackfaces ? 1 : (e.spec.relax ?? 0) > 0 ? UNTANGLE_CORE_R : 0);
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
      const lowPass =
        e.spec.relaxSurface === 'low-pass'
          ? lowPassHeights(us, vs, ws, regionVertexAreas(m.index, e.verts, us, vs), e.spec.relaxScaleMm ?? RELAX_LOW_PASS_SCALE_MM, 3, 2, true)
          : null;
      const c = lowPass ? null : fitRelaxSurface(us, vs, ws, rs, !!e.spec.relaxConvex);
      if (!c && !lowPass) continue;
      // relaxConvex with the low-pass (T-2547): where the smoothed skin dips below the convex fit of the rim (a valley
      // under a muscle edge the knob sat in), it is lifted to that fit, blended by a smooth maximum so no kink shows.
      const convexFloor = lowPass && e.spec.relaxConvex ? fitRelaxSurface(us, vs, ws, rs, true) : null;
      if (lowPass && convexFloor)
        for (let k = 0; k < n; k++) lowPass[k] = smoothMax(lowPass[k]!, evalQuadratic(convexFloor, us[k]!, vs[k]!), RELAX_CONVEX_BLEND_MM);
      const tps = c && e.spec.relaxSurface === 'thin-plate' ? thinPlateRelaxSurface(us, vs, ws, rs, c) : null;
      for (let k = 0; k < n; k++) {
        const d = (lowPass ? lowPass[k]! : tps ? tps(us[k]!, vs[k]!) : evalQuadratic(c!, us[k]!, vs[k]!)) - ws[k]!;
        const raw = Math.max(-RELAX_MAX_MM, Math.min(RELAX_MAX_MM, d));
        // The low-pass hands back over a wide C² band (relaxFadeLowPass); the fits over their own bands.
        const fade = lowPass ? relaxFadeLowPass(e.local[k * 4 + 3]!) : tps ? relaxFadeThinPlate(e.local[k * 4 + 3]!) : relaxFade(e.local[k * 4 + 3]!);
        const dMm = raw * relax * relaxDepthWeight(d, !!e.spec.relaxConvex) * fade;
        if (Math.abs(dMm) < 1e-5) continue;
        const i = e.verts[k]!;
        P[i * 3] = P[i * 3]! + nrmF.x * dMm * MM;
        P[i * 3 + 1] = P[i * 3 + 1]! + nrmF.y * dMm * MM;
        P[i * 3 + 2] = P[i * 3 + 2]! + nrmF.z * dMm * MM;
        moved[i] = 1;
      }
    }
    endRelax();
    const endFair = measure('crease fairing');
    // Creases the base skin models as a sharp line, faired along the normals (T-2550).
    for (const e of entries) {
      const bend = e.spec.fairBendDeg ?? 0;
      if (!(bend > 0) || e.verts.length < 12) continue;
      for (const i of fairRegionCreases(
        P,
        m.index,
        m.canon,
        e.fp,
        e.verts,
        bend,
        e.spec.fairIterations ?? 6,
        e.spec.fairWeight,
        e.spec.fairRings ?? 2,
        e.spec.fairMaxEdgeMm ?? Infinity,
      ))
        moved[i] = 1;
    }
    endFair();
    const endHeights = measure('height and skin weights');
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
    const restN = new Float32Array(N);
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
        let blend = 0;
        if (e.spec.heightFrameMix) {
          try {
            const mix = e.spec.heightFrameMix(e.local[k * 4]!, e.local[k * 4 + 1]!);
            if (Number.isFinite(mix)) blend = Math.min(1, Math.max(0, mix));
          } catch {
            // An unavailable direction hint leaves the height along the vertex normal.
          }
        }
        const n = e.fp.frame.normal;
        P[i * 3] = P[i * 3]! + (restN[i * 3]! * (1 - blend) + n.x * blend) * d;
        P[i * 3 + 1] = P[i * 3 + 1]! + (restN[i * 3 + 1]! * (1 - blend) + n.y * blend) * d;
        P[i * 3 + 2] = P[i * 3 + 2]! + (restN[i * 3 + 2]! * (1 - blend) + n.z * blend) * d;
        moved[i] = 1;
      }
    }
    for (const e of entries) for (const h of hintsFor(e)) if ((h.flattenMm ?? 0) > 0) flattenUnderHint(P, e, h, moved);
    // A last untangle in relaxing regions (T-2546): heights and root smoothing can leave a thin strip of slivers turned
    // over in the tangent plane, whose vertex normals then point into the body (an ink hull follows them out as a line).
    for (const e of entries) {
      if (!((e.spec.relax ?? 0) > 0) || e.verts.length < 12) continue;
      const again = untangleRegionFolds(P, N, m.index, m.canon, e.fp, e.verts);
      if (!again.moved.length) continue;
      for (const i of again.moved) moved[i] = 1;
      for (let k = 0; k < e.verts.length; k++) {
        const i = e.verts[k]!;
        const l = toSurfaceLocal(e.fp, P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
        e.local[k * 4] = l.u;
        e.local[k * 4 + 1] = l.v;
        e.local[k * 4 + 2] = l.w;
        e.local[k * 4 + 3] = l.r;
      }
    }
    let nrm = new Float32Array(N);
    if (moved.some((x) => x)) recomputeWeldedNormals(P, m.index, m.canon, nrm, moved);
    conditionWeights(m, entries);
    const skinVertices = count;
    for (let i = 0; i < nrm.length; i++) N[i] = nrm[i]!;

    endHeights();
    const endStages = measure('geometry stages');
    // Geometry stages (ports): cut skin, append vertices, add second-material triangles.
    const stageTints = new Map<number, [number, number, number, number]>();
    const extraGroups = new Map<string, ExtraGroupBucket>();
    const skinBeforeStages = m.index.length / 3;
    const clearance = new Map<number, CutBound>();
    const samples: EdgeSample[] = [];
    if (stages.length) {
      const edit = createMeshEdit(m, entries, stageTints, extraGroups, clearance, samples);
      for (const st of stages) {
        try {
          st.apply(edit);
        } catch {
          // A failing stage leaves the skin as it was for the remaining stages.
        }
      }
      count = m.count;
      nrm = new Float32Array(N);
    }
    const distinctKeys = new Set<string>(['default']);
    for (const bucket of extraGroups.values()) {
      if (bucket.tris.length) distinctKeys.add(bucket.materialKey);
    }
    const orderedKeys = ['default', ...[...distinctKeys].filter((k) => k !== 'default')];
    const keyToMatIdx = new Map<string, number>();
    orderedKeys.forEach((k, idx) => keyToMatIdx.set(k, idx + 1));
    const extra: number[] = [];
    const groupRuns: Array<{ start: number; count: number; materialIndex: number }> = [];
    ownerGroupRuns.clear();
    for (const bucket of extraGroups.values()) {
      if (!bucket.tris.length) continue;
      const start = m.index.length + extra.length;
      const triCount = bucket.tris.length;
      const matIdx = keyToMatIdx.get(bucket.materialKey) ?? 1;
      const groupIndex = 1 + groupRuns.length;
      groupRuns.push({ start, count: triCount, materialIndex: matIdx });
      ownerGroupRuns.set(bucket.ownerId, { groupIndex, start, fullCount: triCount });
      for (const t of bucket.tris) extra.push(t);
    }
    lastPortMaterialKeys = orderedKeys;
    // The cut changes the surface around each boundary. Include the new
    // triangles in the normal field, leaving stage-owned vertices to their solver.
    if (count > skinVertices) {
      const seam = new Uint8Array(count);
      seam.fill(1, skinVertices);
      if (clearance.size) relaxCutEdges(m, P, skinVertices, clearance, seam);
      recomputeWeldedNormals(P, m.index, m.canon, nrm, seam);
    }
    endStages();
    const endRepair = measure('fold repair');
    const repairPoint = new THREE.Vector3();
    const preview = m.attrs.find((a) => a.name === opts.previewAttribute)?.data;
    // Protect triangles along a dense cut from becoming
    // slivers. Only original skin can move. Leave distant skin to its own
    // solvers. Match welded corners across UV seams.
    const denseCorner = (v: number) => (clearance.get(m.canon[v]!)?.radial ?? 0) >= 32;
    const denseEdge = (i: number, j: number, k: number) => {
      return denseCorner(i) ? denseCorner(j) || denseCorner(k) : denseCorner(j) && denseCorner(k);
    };
    let repairScratch: { ring: Uint8Array; acc: Float64Array } | undefined;
    repairFoldedFaces(
      P,
      m.index,
      nrm,
      (dirty) => {
        repairScratch ??= { ring: new Uint8Array(count), acc: new Float64Array(count * 3) };
        recomputeWeldedNormals(P, m.index, m.canon, nrm, dirty, repairScratch);
      },
      m.canon,
      (i, gradient) => {
        if (i >= skinVertices) {
          gradient.setScalar(0);
          return;
        }
        const bound = clearance.get(m.canon[i] ?? i)?.plane;
        if (bound && bound.distanceToPoint(repairPoint.fromArray(P, 3 * i)) <= 0) {
          gradient.addScaledVector(bound.normal, -Math.min(0, gradient.dot(bound.normal)));
        }
        if (preview && !moved[i] && (preview[i * 3] || preview[i * 3 + 1] || preview[i * 3 + 2])) gradient.setScalar(0);
      },
      () => repairScratch?.ring,
      clearance.size ? 0.09 : 0,
      undefined,
      denseEdge,
    );
    for (let i = 0; i < nrm.length; i++) N[i] = nrm[i]!;
    endRepair();
    skinTriangleCount = m.index.length / 3;
    lastStageTriangles = Math.max(0, skinTriangleCount - skinBeforeStages + extra.length / 3);
    addedTriangles = skinTriangleCount + extra.length / 3 - pristineTriangles;
    lastReserved = reserved;
    // Stages (ports) cost more than the last build suggested: refine again with the measured stage cost.
    // Each coarser cut can remove fewer triangles. Adjacent cuts may increase
    // this cost on successive passes. Keep retries bounded for custom stages.
    if (retriesLeft > 0 && addedTriangles + reserved > totalBudget && lastStageTriangles > stageEstimate) {
      endRebuild();
      rebuild(retriesLeft - 1, lastStageTriangles);
      return;
    }

    const endWrite = measure('write buffers and tint');
    normalFilter = undefined;
    unfiltered = undefined;
    if (entries.some((e) => e.spec.normalSmoothing)) {
      const weights = new Float32Array(count);
      for (const e of entries) {
        const blend = e.spec.normalSmoothing;
        if (!blend) continue;
        for (let k = 0; k < e.verts.length; k++) {
          const i = m.canon[e.verts[k]!]!;
          const w = blend(e.local[k * 4]!, e.local[k * 4 + 1]!);
          if (Number.isFinite(w)) weights[i] = Math.max(weights[i]!, Math.min(1, w) * rimFade(e.local[k * 4 + 3]!));
        }
      }
      normalFilter = makeNormalFilter(m.index, m.canon, weights);
      unfiltered = nrm.slice();
      normalFilter(nrm);
      for (let i = 0; i < nrm.length; i++) N[i] = nrm[i]!;
    }
    // Three releases buffers by walking the current index and attributes.
    // Dispose before replacing them. The same geometry uploads the new
    // buffers on its next draw.
    geo.dispose();
    writeMeshData(geo, m, extra, groupRuns);

    // Region tint: premultiplied "over" compositing. The w channel stores 1 - coverage, so a mesh that shares the
    // skin material without this attribute (GL default 0,0,0,1) reads as untinted.
    const tint = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) tint[i * 4 + 3] = 1;
    const color = new THREE.Color();
    const acc = new Float32Array(count * 4); // premultiplied rgb + coverage
    let anyTint = false;
    for (const e of entries) {
      for (const layer of e.spec.tint ?? []) {
        if (layer.visible === false) continue;
        // Disc layers are drawn per pixel (bakeDiscTint).
        if (layer.disc) continue;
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

    endWrite();
    const endMorphs = measure('corrective morphs');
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
    const ranked = all.slice().sort((a, b) => (b.c.priority ?? 0) - (a.c.priority ?? 0) || a.seq - b.seq);
    // Preserve priority order and count the parallel targets before
    // allocating any buffers. Unrelated correctives pay no panel cost.
    let keepCount = 0,
      remainingBytes = morphBudget.maxBytes;
    for (const { e, c } of ranked) {
      const extra = Math.max(
        0,
        finiteOr0(() => opts.extraMorphBytes?.(e.spec.id + ':' + c.id) ?? 0),
      );
      if (keepCount >= Math.floor(morphBudget.maxTargets) || perTarget + extra > remainingBytes) break;
      remainingBytes -= perTarget + extra;
      keepCount++;
    }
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
    const positions = new Float32Array(P);
    // The output deltas are owned by the mesh. Temporary preview buffers
    // can be reused across all corrective targets of this topology.
    const scratch = kept.size
      ? {
          pos: new Float32Array(positions.length),
          nrm: new Float32Array(nrm.length),
          mask: new Uint8Array(count),
          ring: new Uint8Array(count),
          acc: new Float64Array(count * 3),
        }
      : null;
    if (scratch) {
      for (const { e, c } of all.filter((x) => kept.has(x))) {
        const dpos = new Float32Array(count * 3);
        const mask = scratch.mask.fill(0);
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
        // Region lists contain only the original skin. Interpolate its
        // corrective along each sampled edge and fade it toward the live
        // rim. Build order lets a later cut use an earlier skirt as skin.
        for (const { v, a, b, mix, weight } of samples) {
          if (!mask[a] && !mask[b]) continue;
          for (let k = 0; k < 3; k++) {
            dpos[3 * v + k] = (dpos[3 * a + k]! * (1 - mix) + dpos[3 * b + k]! * mix) * weight;
          }
          mask[v] = 1;
        }
        const posC = scratch.pos;
        for (let i = 0; i < posC.length; i++) posC[i] = positions[i]! + dpos[i]!;
        const nrmC = scratch.nrm;
        nrmC.set(unfiltered ?? nrm);
        recomputeWeldedNormals(posC, m.index, m.canon, nrmC, mask, scratch);
        normalFilter?.(nrmC);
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

    endMorphs();
    base = positions;
    baseNrm = nrm;
    weld = Uint32Array.from(m.canon);
    parents = Uint32Array.from(m.midpointParents);
    computeGeometryBounds(geo);
    dirty = false;
    softDirty = false;
    lastRebuildAt = now();
    endRebuild();
    const endBind = measure('rebind after surface build');
    rebuilds++;
    built = true;
    for (const fn of listeners) {
      try {
        fn();
      } catch {
        /* keep other listeners running */
      }
    }
    endBind();
  };

  // Per surface, bounded by its current topology. No arrays are shared between rigs.
  let liveScratch: { ring: Uint8Array; mask: Uint8Array; acc: Float64Array } | undefined;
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
        order: orderById.get(spec.id) ?? registrations++,
      };
      orderById.set(spec.id, entry.order);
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
    refineScalar(original) {
      if (original.length !== originalVertexCount) throw Error('Expected one value per source vertex');
      // Match midpoint arithmetic before the final Float32 attribute cast.
      const values = new Float64Array(weld.length);
      values.set(original);
      for (let j = 0; j < parents.length; j += 2) values[originalVertexCount + j / 2] = (values[parents[j]!]! + values[parents[j + 1]!]!) * 0.5;
      return Float32Array.from(values);
    },
    originalVertexCount,
    remap: () => identityRemap(originalVertexCount),
    recomputeMovedNormals(pos, normals) {
      const count = Math.min(weld.length, pos.length / 3);
      if (liveScratch?.ring.length !== weld.length)
        liveScratch = { ring: new Uint8Array(weld.length), mask: new Uint8Array(weld.length), acc: new Float64Array(weld.length * 3) };
      const mask = liveScratch.mask.fill(0);
      let any = false;
      for (let i = 0; i < count; i++) {
        if (pos[i * 3] !== base[i * 3] || pos[i * 3 + 1] !== base[i * 3 + 1] || pos[i * 3 + 2] !== base[i * 3 + 2]) {
          mask[i] = 1;
          any = true;
        }
      }
      if (!any) return 0;
      const index = geo.index ? (geo.index.array as ArrayLike<number>) : identityRemap(count);
      if (unfiltered) normals.set(unfiltered);
      const touched = recomputeWeldedNormals(pos, index, weld, normals, mask, liveScratch);
      normalFilter?.(normals);
      return touched;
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
    regionVertices(id: string) {
      const e = regions.get(id);
      return e ? e.verts : null;
    },
    regionIds: () => [...regions.keys()],
    portMaterialKeys: () => lastPortMaterialKeys.slice(),
    setExtraGroupRange(ownerId, startOffset, activeCount) {
      const run = ownerGroupRuns.get(ownerId);
      if (!run) return false;
      const grp = geo.groups[run.groupIndex];
      if (!grp) return false;
      const clampedStart = Math.max(0, Math.min(run.fullCount, Math.floor(startOffset / 3) * 3));
      const maxRemaining = Math.max(0, run.fullCount - clampedStart);
      const clampedCount = Math.max(0, Math.min(maxRemaining, Math.floor(activeCount / 3) * 3));
      grp.start = run.start + clampedStart;
      grp.count = clampedCount;
      return true;
    },
    setExtraGroupVisibleCount(ownerId, activeCount) {
      return system.setExtraGroupRange(ownerId, 0, activeCount);
    },
    getExtraGroupRun(ownerId) {
      const run = ownerGroupRuns.get(ownerId);
      if (!run) return null;
      const grp = geo.groups[run.groupIndex];
      return {
        start: run.start,
        fullCount: run.fullCount,
        activeCount: grp ? grp.count : run.fullCount,
      };
    },
    regionFrame: (id: string) => regions.get(id)?.fp.frame ?? null,
    regionSpec: (id: string) => regions.get(id)?.spec ?? null,
    dispose() {
      regions.clear();
      listeners.clear();
      stages.length = 0;
      lastPortMaterialKeys = ['default'];
      ownerGroupRuns.clear();
      reserves.clear();
      hintProviders.clear();
      if (built) {
        writeMeshData(geo, pristine);
        geo.deleteAttribute('regionTint');
        geo.deleteAttribute('regionDetail');
        geo.deleteAttribute('regionDetail2');
        geo.deleteAttribute('regionTintDyn');
        geo.deleteAttribute('regionDisc');
        geo.deleteAttribute('regionDiscColor');
        geo.morphAttributes = {};
      }
    },
  };
  return system;
}
