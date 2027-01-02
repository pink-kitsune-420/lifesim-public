// Extracted from surface-regions.ts (safe-refactor slice; original file re-exports all public symbols).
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

import type { Rig3DSurfaceRegionSpec, Rig3DRefineHint } from './surface-regions';

const MM = SURFACE_REGION_MM;
export type TypedArrayCtor = Float32ArrayConstructor | Uint8ArrayConstructor | Uint16ArrayConstructor | Uint32ArrayConstructor;
export interface AttrData {
  name: string;
  itemSize: number;
  normalized: boolean;
  ctor: TypedArrayCtor;
  data: number[];
}
export interface MeshData {
  midpointParents: number[];
  count: number;
  attrs: AttrData[];
  index: number[];
  canon: number[];
  weldKeys: Map<number | string, number>;
  originalKeys?: ReadonlyMap<number | string, number>;
}
export const EDGE_K = 2 ** 22;
export type TriangleRefineTest = (P: ArrayLike<number>, a: number, b: number, c: number) => boolean;
export function frameIsOrthonormal(fp: Rig3DSurfaceFootprint): boolean {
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

export const finiteOr0 = (fn: () => number) => {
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
export const relaxDepthWeight = (d: number, convex = false) => {
  const lift = convex ? RELAX_LIFT_CONVEX_MM : RELAX_LIFT_MM;
  return d > 0 ? 1 - smoothstep(lift.full, lift.none, d) : 1;
};

export const evalQuadratic = (c: number[], x: number, y: number) => c[0]! + c[1]! * x + c[2]! * y + c[3]! * x * x + c[4]! * x * y + c[5]! * y * y;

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
export function fitRelaxSurface(us: Float64Array, vs: Float64Array, ws: Float64Array, rs: Float64Array, convex = false): number[] | null {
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
export function regionVertexAreas(index: ArrayLike<number>, verts: ArrayLike<number>, us: ArrayLike<number>, vs: ArrayLike<number>): Float64Array {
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

export function thinPlateRelaxSurface(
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
export function flattenUnderHint(P: number[], e: { fp: Rig3DSurfaceFootprint; verts: Uint32Array }, h: Rig3DRefineHint, moved: Uint8Array): void {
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
