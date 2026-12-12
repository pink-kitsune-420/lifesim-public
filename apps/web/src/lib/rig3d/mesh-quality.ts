/**
 * Mesh-quality probe (T-2546). Measures what shows up as folds, ink flecks and creases on a skinned surface, so a fit
 * can be checked by numbers instead of by eye. Pure geometry: knows nothing about what the surface is.
 *
 * - folded: triangles whose face normal points against the mean of their own vertex normals (skin turned inside out).
 * - slivers: triangles with shape quality below `sliverQuality` (4√3·area / Σ edge²; 1 is equilateral).
 * - shortEdges: edges shorter than `shortEdgeMm`.
 * - normalMismatch: vertices whose normal disagrees with an adjacent face (dot below 0.3), shading that faces away.
 * - creases: edges (welded across UV seams) whose two faces meet at more than `creaseDeg`; maxDihedralDeg is the worst.
 */
import type * as THREE from 'three';

export interface MeshQualityReport {
  triangles: number;
  folded: number;
  slivers: number;
  shortEdges: number;
  normalMismatch: number;
  creases: number;
  maxDihedralDeg: number;
  /** Lowest shape quality among the inspected triangles (1 when there are none). */
  worstQuality: number;
  /** Triangles left out because something covers them (see `MeshQualityOptions.covered`). */
  covered: number;
  /** Whole-skin reports from a rig also carry one report per surface region, by region id. */
  regions?: Record<string, MeshQualityReport>;
  /** A region with `auditBulge` set: whether its centre disc rises above, follows or caves below the skin round it. */
  bulge?: SurfaceBulgeReport | null;
}

export interface MeshQualityOptions {
  /** Inspect only triangles with every corner in this set (e.g. a surface region's vertices); default all. */
  vertices?: ArrayLike<number> | null;
  /** Inspect only these triangles of the index (first triangle, count); default the whole index. */
  triangleRange?: { start: number; count: number };
  sliverQuality?: number;
  shortEdgeMm?: number;
  creaseDeg?: number;
  /** Skip triangles whose centroid lies within one of these spheres: skin hidden under an appendage's root. */
  covered?: Array<{ point: { x: number; y: number; z: number }; radiusMm: number }>;
  /** Positions the `covered` test uses, when the spheres live in another space (e.g. the rest shape); default the mesh's. */
  coverPositions?: ArrayLike<number>;
}

export const MESH_QUALITY_DEFAULTS = Object.freeze({ sliverQuality: 0.06, shortEdgeMm: 0.4, creaseDeg: 40 });

const weldKey = (x: number, y: number, z: number) => `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;

export function inspectMeshQuality(geometry: THREE.BufferGeometry, options: MeshQualityOptions = {}): MeshQualityReport {
  const report: MeshQualityReport = {
    triangles: 0,
    folded: 0,
    slivers: 0,
    shortEdges: 0,
    normalMismatch: 0,
    creases: 0,
    maxDihedralDeg: 0,
    worstQuality: 1,
    covered: 0,
  };
  const covered = (options.covered ?? []).map((c) => ({ x: c.point.x, y: c.point.y, z: c.point.z, r2: (c.radiusMm / 1000) ** 2 }));
  const posAttr = geometry.getAttribute('position');
  if (!posAttr) return report;
  const P = posAttr.array as ArrayLike<number>;
  const nAttr = geometry.getAttribute('normal');
  const N = nAttr ? (nAttr.array as ArrayLike<number>) : null;
  const index = geometry.index ? (geometry.index.array as ArrayLike<number>) : Array.from({ length: posAttr.count }, (_, i) => i);
  const sliverQ = options.sliverQuality ?? MESH_QUALITY_DEFAULTS.sliverQuality;
  const shortM = (options.shortEdgeMm ?? MESH_QUALITY_DEFAULTS.shortEdgeMm) / 1000;
  const creaseCos = Math.cos(((options.creaseDeg ?? MESH_QUALITY_DEFAULTS.creaseDeg) * Math.PI) / 180);
  const only = options.vertices ? new Set(Array.from(options.vertices)) : null;
  const first = Math.max(0, options.triangleRange?.start ?? 0);
  const last = Math.min(index.length / 3, options.triangleRange ? first + options.triangleRange.count : index.length / 3);

  // Weld ids, so seams do not count as open edges.
  const welds = new Map<string, number>();
  const weldOf = (i: number) => {
    const k = weldKey(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
    let w = welds.get(k);
    if (w === undefined) {
      w = welds.size;
      welds.set(k, w);
    }
    return w;
  };
  const faceN: number[] = [];
  const edges = new Map<string, number[]>();
  const mismatched = new Set<number>();
  const seenEdge = new Set<string>();
  for (let t = first; t < last; t++) {
    const a = index[t * 3]!, b = index[t * 3 + 1]!, c = index[t * 3 + 2]!; // prettier-ignore
    if (only && !(only.has(a) && only.has(b) && only.has(c))) continue;
    if (covered.length) {
      const C = options.coverPositions ?? P;
      const gx = (C[a * 3]! + C[b * 3]! + C[c * 3]!) / 3;
      const gy = (C[a * 3 + 1]! + C[b * 3 + 1]! + C[c * 3 + 1]!) / 3;
      const gz = (C[a * 3 + 2]! + C[b * 3 + 2]! + C[c * 3 + 2]!) / 3;
      if (covered.some((q) => (gx - q.x) ** 2 + (gy - q.y) ** 2 + (gz - q.z) ** 2 <= q.r2)) {
        report.covered++;
        continue;
      }
    }
    const e1x = P[b * 3]! - P[a * 3]!, e1y = P[b * 3 + 1]! - P[a * 3 + 1]!, e1z = P[b * 3 + 2]! - P[a * 3 + 2]!; // prettier-ignore
    const e2x = P[c * 3]! - P[a * 3]!, e2y = P[c * 3 + 1]! - P[a * 3 + 1]!, e2z = P[c * 3 + 2]! - P[a * 3 + 2]!; // prettier-ignore
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const area2 = Math.hypot(nx, ny, nz);
    const lab = Math.hypot(e1x, e1y, e1z);
    const lac = Math.hypot(e2x, e2y, e2z);
    const lbc = Math.hypot(P[c * 3]! - P[b * 3]!, P[c * 3 + 1]! - P[b * 3 + 1]!, P[c * 3 + 2]! - P[b * 3 + 2]!);
    const sum2 = lab * lab + lac * lac + lbc * lbc;
    const q = sum2 > 0 ? (2 * Math.sqrt(3) * area2) / sum2 : 0;
    report.triangles++;
    report.worstQuality = Math.min(report.worstQuality, q);
    if (q < sliverQ) report.slivers++;
    if (area2 > 0) {
      nx /= area2;
      ny /= area2;
      nz /= area2;
    }
    const tri = report.triangles - 1;
    faceN[tri * 3] = nx;
    faceN[tri * 3 + 1] = ny;
    faceN[tri * 3 + 2] = nz;
    if (N && area2 > 0) {
      let mx = 0;
      let my = 0;
      let mz = 0;
      for (const v of [a, b, c]) {
        const d = N[v * 3]! * nx + N[v * 3 + 1]! * ny + N[v * 3 + 2]! * nz;
        if (d < 0.3) mismatched.add(v);
        mx += N[v * 3]!;
        my += N[v * 3 + 1]!;
        mz += N[v * 3 + 2]!;
      }
      if (mx * nx + my * ny + mz * nz < 0) report.folded++;
    }
    const wa = weldOf(a), wb = weldOf(b), wc = weldOf(c); // prettier-ignore
    for (const [p, r, len] of [
      [wa, wb, lab],
      [wb, wc, lbc],
      [wc, wa, lac],
    ] as const) {
      const key = p < r ? `${p},${r}` : `${r},${p}`;
      let list = edges.get(key);
      if (!list) edges.set(key, (list = []));
      list.push(tri);
      if (!seenEdge.has(key)) {
        seenEdge.add(key);
        if (len < shortM) report.shortEdges++;
      }
    }
  }
  report.normalMismatch = mismatched.size;
  for (const list of edges.values()) {
    if (list.length !== 2) continue;
    const [s, t] = list as [number, number];
    const cos = faceN[s * 3]! * faceN[t * 3]! + faceN[s * 3 + 1]! * faceN[t * 3 + 1]! + faceN[s * 3 + 2]! * faceN[t * 3 + 2]!;
    const deg = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
    report.maxDihedralDeg = Math.max(report.maxDihedralDeg, deg);
    if (cos < creaseCos) report.creases++;
  }
  report.maxDihedralDeg = Math.round(report.maxDihedralDeg * 10) / 10;
  report.worstQuality = Math.round(report.worstQuality * 1000) / 1000;
  return report;
}

/**
 * Bulge probe (T-2547): does a disc of skin follow, rise above or cave below the surface around it? The ring of skin
 * from `ringInnerMm` to `outerMm` round `center` is fitted with a quadratic in the tangent plane of `normal`, and that
 * surface is carried on over the disc (`excludeMm` < r ≤ `innerMm`; the centre is left out, e.g. under an appendage).
 *
 * - riseMm / minRiseMm: mean and lowest height of the disc above the ring's continuation (negative: it sits low).
 * - diskSagMm / ringSagMm: how far each fitted surface curves down from its centre at r = innerMm (positive: a dome;
 *   negative: a dish). A disc noticeably less domed than the ring around it reads as a flat plate.
 * Skin folded behind the front (a breast's underside, sharing u/v with the front) is skipped by facing and depth.
 */
export interface SurfaceBulgeReport {
  riseMm: number;
  minRiseMm: number;
  diskSagMm: number;
  ringSagMm: number;
  diskSamples: number;
  ringSamples: number;
  /** With `profileStepMm`: mean height (mm along the normal) of the skin in rings of that width from the centre out. */
  profile?: number[];
}

export interface SurfaceBulgeOptions {
  innerMm: number;
  /** Ring end (mm); default 1.8 × innerMm, where a quadratic plus r⁴ still follows a rounded mound closely. */
  outerMm?: number;
  /** Ring start (mm); default 1.25 × innerMm. */
  ringInnerMm?: number;
  /** Disc centre left out (mm); default 0. */
  excludeMm?: number;
  /** Also return the mean height in rings of this width (mm), from the centre out to outerMm. */
  profileStepMm?: number;
  /** How far the profile reaches (mm); default outerMm. */
  profileToMm?: number;
}

export function inspectSurfaceBulge(
  positions: ArrayLike<number>,
  normals: ArrayLike<number> | null,
  center: { x: number; y: number; z: number },
  normal: { x: number; y: number; z: number },
  options: SurfaceBulgeOptions,
): SurfaceBulgeReport | null {
  const nl = Math.hypot(normal.x, normal.y, normal.z) || 1;
  const n = [normal.x / nl, normal.y / nl, normal.z / nl] as const;
  // Tangent frame: t1 ⟂ n, t2 = n × t1.
  const ref = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let t1 = [ref[1]! * n[2] - ref[2]! * n[1], ref[2]! * n[0] - ref[0]! * n[2], ref[0]! * n[1] - ref[1]! * n[0]];
  const t1l = Math.hypot(t1[0]!, t1[1]!, t1[2]!);
  t1 = t1.map((x) => x / t1l);
  const t2 = [n[1] * t1[2]! - n[2] * t1[1]!, n[2] * t1[0]! - n[0] * t1[2]!, n[0] * t1[1]! - n[1] * t1[0]!];
  const inner = options.innerMm;
  const outer = options.outerMm ?? 1.8 * inner;
  const ringIn = options.ringInnerMm ?? 1.25 * inner;
  const excl = options.excludeMm ?? 0;
  const depthMax = 0.6 * Math.max(outer, options.profileToMm ?? 0) + 4;
  const ring = { u: [] as number[], v: [] as number[], w: [] as number[] };
  const disk = { u: [] as number[], v: [] as number[], w: [] as number[] };
  const seen = new Set<string>();
  const step = options.profileStepMm ?? 0;
  const reach = Math.max(outer, step > 0 ? (options.profileToMm ?? outer) : 0);
  const bins = step > 0 ? Array.from({ length: Math.ceil(reach / step) }, () => [0, 0]) : null;
  for (let k = 0; k * 3 + 2 < positions.length; k++) {
    const dx = (positions[k * 3]! - center.x) * 1000;
    const dy = (positions[k * 3 + 1]! - center.y) * 1000;
    const dz = (positions[k * 3 + 2]! - center.z) * 1000;
    const u = dx * t1[0]! + dy * t1[1]! + dz * t1[2]!;
    const v = dx * t2[0]! + dy * t2[1]! + dz * t2[2]!;
    const w = dx * n[0] + dy * n[1] + dz * n[2];
    const r = Math.hypot(u, v);
    if (r > reach || Math.abs(w) > depthMax) continue;
    if (normals && normals[k * 3]! * n[0] + normals[k * 3 + 1]! * n[1] + normals[k * 3 + 2]! * n[2] < 0.2) continue;
    // Welded seams repeat a position: count it once.
    const key = `${Math.round(u * 100)},${Math.round(v * 100)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (bins) {
      const b = Math.floor(r / step);
      if (b < bins.length) ((bins[b]![0]! += w), (bins[b]![1]! += 1));
    }
    const into = r > outer ? null : r >= ringIn ? ring : r <= inner && r > excl ? disk : null;
    if (into) (into.u.push(u), into.v.push(v), into.w.push(w));
  }
  if (ring.u.length < 12 || disk.u.length < 6) return null;
  // The ring is fitted with a quadratic plus an isotropic r⁴ term, the next term of a rounded mound's profile: a
  // quadratic alone carried from the ring underestimated a breast's summit by several mm. The disc's own curvature
  // comes from a plain quadratic.
  const fit = (s: typeof ring, quartic: boolean) => {
    const rows = s.u.map((u, k) => {
      const x = u / outer;
      const y = s.v[k]! / outer;
      const row = [1, x, y, x * x, x * y, y * y];
      if (quartic) row.push((x * x + y * y) ** 2);
      return row;
    });
    const c = leastSquares(rows, s.w);
    if (!c) return null;
    return {
      at: (u: number, v: number) => {
        const x = u / outer;
        const y = v / outer;
        return c[0]! + c[1]! * x + c[2]! * y + c[3]! * x * x + c[4]! * x * y + c[5]! * y * y + (quartic ? c[6]! * (x * x + y * y) ** 2 : 0);
      },
      sag: -((c[3]! + c[5]!) / 2) * (inner / outer) ** 2,
    };
  };
  const qr = fit(ring, true);
  const qd = fit(disk, false);
  if (!qr || !qd) return null;
  // The ring's own curvature: its quadratic part where it meets the disc (r = innerMm), d²w/dr² averaged.
  const ringSag = qr.at(0, 0) - (qr.at(inner, 0) + qr.at(-inner, 0) + qr.at(0, inner) + qr.at(0, -inner)) / 4;
  let sum = 0;
  let min = Infinity;
  for (let k = 0; k < disk.u.length; k++) {
    const d = disk.w[k]! - qr.at(disk.u[k]!, disk.v[k]!);
    sum += d;
    min = Math.min(min, d);
  }
  const report: SurfaceBulgeReport = {
    riseMm: sum / disk.u.length,
    minRiseMm: min,
    diskSagMm: qd.sag,
    ringSagMm: ringSag,
    diskSamples: disk.u.length,
    ringSamples: ring.u.length,
  };
  if (bins) report.profile = bins.map(([total, count]) => (count ? +(total! / count!).toFixed(2) : NaN));
  return report;
}

const evalQ = (c: number[], u: number, v: number) => c[0]! + c[1]! * u + c[2]! * v + c[3]! * u * u + c[4]! * u * v + c[5]! * v * v;

/** Least squares by the normal equations (small systems only), with partial pivoting; null when singular. */
function leastSquares(rows: number[][], ws: number[]): number[] | null {
  const m = rows[0]?.length ?? 0;
  if (rows.length < m || !m) return null;
  const A = Array.from({ length: m }, () => new Float64Array(m + 1));
  rows.forEach((row, k) => {
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) A[i]![j]! += row[i]! * row[j]!;
      A[i]![m]! += row[i]! * ws[k]!;
    }
  });
  for (let c = 0; c < m; c++) {
    let piv = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    if (Math.abs(A[piv]![c]!) < 1e-12) return null;
    [A[c], A[piv]] = [A[piv]!, A[c]!];
    for (let r = 0; r < m; r++) {
      if (r === c) continue;
      const f = A[r]![c]! / A[c]![c]!;
      for (let j = c; j <= m; j++) A[r]![j]! -= f * A[c]![j]!;
    }
  }
  return A.map((r, i) => r[m]! / r[i]!);
}

/** Thresholds the fit audit holds a disc to (T-2547). */
export const SURFACE_BULGE_LIMITS = Object.freeze({ lowMm: -0.3, minDomeRatio: 0.5, curvedRingMm: 0.3 });

/**
 * Verdict on a bulge report: `low` when the disc sits below the skin round it, `flat` when the skin round it is
 * curved but the disc is less than half as domed (a plate), and `domePct`, the disc's doming as a share of the ring's
 * (null on a nearly flat ring, where the share means nothing).
 */
export function bulgeVerdict(b: SurfaceBulgeReport): { low: boolean; flat: boolean; domePct: number | null } {
  const curved = b.ringSagMm > SURFACE_BULGE_LIMITS.curvedRingMm;
  const ratio = curved ? b.diskSagMm / b.ringSagMm : null;
  return {
    low: b.riseMm < SURFACE_BULGE_LIMITS.lowMm,
    flat: ratio !== null && ratio < SURFACE_BULGE_LIMITS.minDomeRatio,
    domePct: ratio === null ? null : Math.round(ratio * 100),
  };
}
