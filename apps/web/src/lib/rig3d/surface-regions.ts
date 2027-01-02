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

import {
  SURFACE_REGION_MM,
  REST_POSE_SIGNALS,
  surfaceFrame,
  footprintOf,
  toSurfaceLocal,
  fitQuadraticSurface,
  inFootprint,
  smoothstep,
  rimFade,
  type Rig3DSurfaceAnchorName,
  type Rig3DPoseSignals,
  type Rig3DSurfaceFrame,
  type Rig3DSurfaceLocal,
  type Rig3DSurfaceFootprint,
} from './surface-region-math';
export {
  REST_POSE_SIGNALS,
  surfaceFrame,
  footprintOf,
  toSurfaceLocal,
  fitQuadraticSurface,
  inFootprint,
  rimFade,
  type Rig3DSurfaceAnchorName,
  type Rig3DPoseSignals,
  type Rig3DSurfaceFrame,
  type Rig3DSurfaceLocal,
  type Rig3DSurfaceFootprint,
} from './surface-region-math';
export {
  computePoseSignals,
  CORE_GLUTEAL_CLEFT_REGION_ID,
  CORE_NAVEL_REGION_ID,
  navelRegionSpec,
  glutealCleftRegionSpec,
} from './surface-region-presets';

import {
  type TypedArrayCtor,
  type AttrData,
  type MeshData,
  type TriangleRefineTest,
  type Rig3DDisplacementSampler,
  EDGE_K,
  frameIsOrthonormal,
  isAdaptiveRegion,
  finiteOr0,
  RELAX_MAX_MM,
  relaxDepthWeight,
  evalQuadratic,
  relaxFade,
  fitRelaxSurface,
  RELAX_LOW_PASS_SCALE_MM,
  lowPassHeights,
  regionVertexAreas,
  thinPlateRelaxSurface,
  relaxFadeThinPlate,
  RELAX_CONVEX_BLEND_MM,
  smoothMax,
  relaxFadeLowPass,
  UNTANGLE_CORE_R,
  flattenUnderHint,
  flipRegionEdges,
  fairRegionCreases,
  untangleRegionFolds,
  regionRefineTest,
  recomputeWeldedNormals,
  makeNormalFilter,
} from './surface-region-relax';
export type { Rig3DDisplacementSampler } from './surface-region-relax';
export {
  ADAPTIVE_REFINE_THRESHOLDS,
  isAdaptiveRegion,
  RELAX_MAX_MM,
  relaxFade,
  straightenInwardCurvature,
  fitThinPlate,
  RELAX_TPS_BAND,
  RELAX_LOW_PASS_SCALE_MM,
  lowPassHeights,
  relaxFadeThinPlate,
  RELAX_LOW_PASS_FADE_START,
  RELAX_CONVEX_BLEND_MM,
  smoothMax,
  relaxFadeLowPass,
  UNTANGLE_MIN_QUALITY,
  UNTANGLE_CORE_R,
  flipRegionEdges,
  fairRegionCreases,
  untangleRegionFolds,
  regionRefineTest,
  recomputeWeldedNormals,
  makeNormalFilter,
} from './surface-region-relax';
const MM = SURFACE_REGION_MM;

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

// Surface frame, footprint, local projection, quadratic fit, and rim fade live in ./surface-region-math.ts.

// ---------------------------------------------------------------------------------------------------------------
// Mesh data with growable attributes.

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

// Pose signals and core navel / gluteal-cleft presets live in ./surface-region-presets.ts.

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
