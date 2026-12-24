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
import * as THREE from 'three';
import { effectiveVertexDqsWeight, evalPackedDqsVertex, getMeshDqsLegOnly, getMeshDqsWeight, prepareSkeletonDualQuats } from './dqs-skinning';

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
  bulgeOptions?: SurfaceBulgeOptions;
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
  /** Inspect each included face in index order. Alignment is the cosine
   * between the face and its mean vertex normal, or null when undefined. */
  visitFace?: (triangle: number, quality: number, alignment: number | null, areaMm2: number) => void;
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
  // A vertex occurs in several faces. Quantise its position once per scan.
  const vertexWeld = new Int32Array(posAttr.count).fill(-1);
  const weldOf = (i: number) => {
    if (vertexWeld[i]! >= 0) return vertexWeld[i]!;
    const k = weldKey(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
    let w = welds.get(k);
    if (w === undefined) {
      w = welds.size;
      welds.set(k, w);
    }
    vertexWeld[i] = w;
    return w;
  };
  const faceN: number[] = [];
  const edges = new Map<number, number[]>();
  const mismatched = new Set<number>();
  const edge = (a: number, b: number, tri: number, length: number) => {
    const key = Math.min(a, b) * posAttr.count + Math.max(a, b);
    const list = edges.get(key);
    if (list) list.push(tri);
    else {
      edges.set(key, [tri]);
      if (length < shortM) report.shortEdges++;
    }
  };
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
    let alignment: null | number = null;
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
      const dot = mx * nx + my * ny + mz * nz;
      if (dot < 0) report.folded++;
      if (options.visitFace) {
        const length = Math.hypot(mx, my, mz);
        if (length > 0) alignment = dot / length;
      }
    }
    options.visitFace?.(t, q, alignment, area2 * 500000);
    const wa = weldOf(a), wb = weldOf(b), wc = weldOf(c); // prettier-ignore
    edge(wa, wb, tri, lab);
    edge(wb, wc, tri, lbc);
    edge(wc, wa, tri, lac);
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
  /**
   * Fewest disc samples for a report (default 6). A coarse mesh puts only a few vertices in a small disc and the fit
   * through them is noise (−7 to +26 mm on smooth areolas at Low): with fewer the result is null (T-2552).
   */
  minDiskSamples?: number;
  /** Fewest ring samples for a report (default 12). */
  minRingSamples?: number;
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
  // A display-only profile may extend beyond the fit. It must never admit
  // deeper samples into the measurement or change a check result.
  const fitDepth = 0.6 * outer + 4;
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
    const into = r > outer || Math.abs(w) > fitDepth ? null : r >= ringIn ? ring : r <= inner && r > excl ? disk : null;
    if (into) (into.u.push(u), into.v.push(v), into.w.push(w));
  }
  if (ring.u.length < Math.max(12, options.minRingSamples ?? 0) || disk.u.length < Math.max(6, options.minDiskSamples ?? 0)) return null;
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

function segmentCrossesTriangle(
  px: number,
  py: number,
  pz: number,
  qx: number,
  qy: number,
  qz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): boolean {
  const dx = qx - px;
  const dy = qy - py;
  const dz = qz - pz;
  const lenSq = dx * dx + dy * dy + dz * dz;
  if (lenSq < 1e-16) return false;
  const e1x = bx - ax;
  const e1y = by - ay;
  const e1z = bz - az;
  const e2x = cx - ax;
  const e2y = cy - ay;
  const e2z = cz - az;
  const hx = dy * e2z - dz * e2y;
  const hy = dz * e2x - dx * e2z;
  const hz = dx * e2y - dy * e2x;
  const det = e1x * hx + e1y * hy + e1z * hz;
  if (det > -1e-18 && det < 1e-18) return false;
  const invDet = 1 / det;
  const tx = px - ax;
  const ty = py - ay;
  const tz = pz - az;
  const u = (tx * hx + ty * hy + tz * hz) * invDet;
  if (u <= 1e-5 || u >= 1 - 1e-5) return false;
  const rx = ty * e1z - tz * e1y;
  const ry = tz * e1x - tx * e1z;
  const rz = tx * e1y - ty * e1x;
  const v = (dx * rx + dy * ry + dz * rz) * invDet;
  if (v <= 1e-5 || u + v >= 1 - 1e-5) return false;
  const s = (e2x * rx + e2y * ry + e2z * rz) * invDet;
  if (s <= 0 || s >= 1) return false;
  const len = Math.sqrt(lenSq);
  const dist = s * len;
  return dist >= 1e-7 && dist < len - 1e-7;
}

function trianglesCross(
  a0x: number,
  a0y: number,
  a0z: number,
  a1x: number,
  a1y: number,
  a1z: number,
  a2x: number,
  a2y: number,
  a2z: number,
  b0x: number,
  b0y: number,
  b0z: number,
  b1x: number,
  b1y: number,
  b1z: number,
  b2x: number,
  b2y: number,
  b2z: number,
): boolean {
  return (
    segmentCrossesTriangle(a0x, a0y, a0z, a1x, a1y, a1z, b0x, b0y, b0z, b1x, b1y, b1z, b2x, b2y, b2z) ||
    segmentCrossesTriangle(a1x, a1y, a1z, a2x, a2y, a2z, b0x, b0y, b0z, b1x, b1y, b1z, b2x, b2y, b2z) ||
    segmentCrossesTriangle(a2x, a2y, a2z, a0x, a0y, a0z, b0x, b0y, b0z, b1x, b1y, b1z, b2x, b2y, b2z) ||
    segmentCrossesTriangle(b0x, b0y, b0z, b1x, b1y, b1z, a0x, a0y, a0z, a1x, a1y, a1z, a2x, a2y, a2z) ||
    segmentCrossesTriangle(b1x, b1y, b1z, b2x, b2y, b2z, a0x, a0y, a0z, a1x, a1y, a1z, a2x, a2y, a2z) ||
    segmentCrossesTriangle(b2x, b2y, b2z, b0x, b0y, b0z, a0x, a0y, a0z, a1x, a1y, a1z, a2x, a2y, a2z)
  );
}

/** Strict interior crossings for posed triangles in the same frame.
 * Each probe owns its own temporary vectors. Broad phase is caller supplied. */
export function createTriangleCrossingTest() {
  type Face = Pick<THREE.Triangle, 'a' | 'b' | 'c'>;
  return (f: Face, g: Face) =>
    trianglesCross(f.a.x, f.a.y, f.a.z, f.b.x, f.b.y, f.b.z, f.c.x, f.c.y, f.c.z, g.a.x, g.a.y, g.a.z, g.b.x, g.b.y, g.b.z, g.c.x, g.c.y, g.c.z);
}

/** Offline / manual diagnostic. Sweep posed triangle bounds vertically then
 * check strict edge-through-face intersections. Exclude shared endpoints,
 * coplanar contacts and tangencies. Faces can be deliberately layered. */
export function inspectCrossings(mesh: THREE.Mesh, maxExamples = 8) {
  const geometry = mesh.geometry,
    index = geometry.index;
  const posAttr = geometry.getAttribute('position');
  const vCount = posAttr.count;
  let coords: ArrayLike<number>;
  if (
    !(mesh instanceof THREE.SkinnedMesh) &&
    !mesh.morphTargetInfluences?.length &&
    posAttr.itemSize === 3 &&
    !(posAttr as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
  ) {
    coords = posAttr.array;
  } else if (mesh instanceof THREE.SkinnedMesh && !mesh.morphTargetInfluences?.length && posAttr.itemSize === 3 && mesh.skeleton) {
    const dqsWeight = getMeshDqsWeight(mesh);
    const dqsLegOnly = getMeshDqsLegOnly(mesh);
    const { bones, boneInverses } = mesh.skeleton;
    const bCount = bones.length;
    const needLbs = dqsLegOnly || dqsWeight < 1 - 1e-6;
    const mats = needLbs ? new Float64Array(bCount * 16) : null;
    const dqBuf = dqsWeight > 1e-6 ? prepareSkeletonDualQuats(mesh.skeleton) : null;
    const m = new THREE.Matrix4();
    if (mats) {
      for (let b = 0; b < bCount; b++) {
        m.multiplyMatrices(bones[b]!.matrixWorld, boneInverses[b]!).multiply(mesh.bindMatrix);
        mats.set(m.elements, b * 16);
      }
    }
    const bm = mesh.bindMatrix.elements;
    const bm0 = bm[0]!,
      bm1 = bm[1]!,
      bm2 = bm[2]!;
    const bm4 = bm[4]!,
      bm5 = bm[5]!,
      bm6 = bm[6]!;
    const bm8 = bm[8]!,
      bm9 = bm[9]!,
      bm10 = bm[10]!;
    const bm12 = bm[12]!,
      bm13 = bm[13]!,
      bm14 = bm[14]!;
    const bi = mesh.bindMatrixInverse.elements;
    const bi0 = bi[0]!,
      bi1 = bi[1]!,
      bi2 = bi[2]!;
    const bi4 = bi[4]!,
      bi5 = bi[5]!,
      bi6 = bi[6]!;
    const bi8 = bi[8]!,
      bi9 = bi[9]!,
      bi10 = bi[10]!;
    const bi12 = bi[12]!,
      bi13 = bi[13]!,
      bi14 = bi[14]!;
    const sIdx = geometry.getAttribute('skinIndex');
    const sW = geometry.getAttribute('skinWeight');
    const pArr = posAttr.array;
    const flat = new Float64Array(vCount * 3);
    const dqsOut = new Float64Array(3);
    for (let k = 0; k < vCount; k++) {
      const po = k * 3;
      const vx = pArr[po]!,
        vy = pArr[po + 1]!,
        vz = pArr[po + 2]!;
      let sx = 0,
        sy = 0,
        sz = 0;
      const i0 = sIdx.getComponent(k, 0) | 0,
        i1 = sIdx.getComponent(k, 1) | 0,
        i2 = sIdx.getComponent(k, 2) | 0,
        i3 = sIdx.getComponent(k, 3) | 0;
      const w0 = sW.getComponent(k, 0),
        w1 = sW.getComponent(k, 1),
        w2 = sW.getComponent(k, 2),
        w3 = sW.getComponent(k, 3);
      const effW = dqBuf ? effectiveVertexDqsWeight(dqsWeight, dqsLegOnly, i0, i1, i2, i3, w0, w1, w2, w3) : 0;
      if (dqBuf && effW > 1e-6) {
        const bx = bm0 * vx + bm4 * vy + bm8 * vz + bm12;
        const by = bm1 * vx + bm5 * vy + bm9 * vz + bm13;
        const bz = bm2 * vx + bm6 * vy + bm10 * vz + bm14;
        evalPackedDqsVertex(dqBuf, i0, i1, i2, i3, w0, w1, w2, w3, bx, by, bz, false, dqsOut);
        sx = dqsOut[0]!;
        sy = dqsOut[1]!;
        sz = dqsOut[2]!;
      }
      if (mats && effW < 1 - 1e-6) {
        let lx = 0,
          ly = 0,
          lz = 0;
        for (let c = 0; c < 4; c++) {
          const w = sW.getComponent(k, c);
          if (!w) continue;
          const mo = sIdx.getComponent(k, c) * 16;
          lx += w * (mats[mo]! * vx + mats[mo + 4]! * vy + mats[mo + 8]! * vz + mats[mo + 12]!);
          ly += w * (mats[mo + 1]! * vx + mats[mo + 5]! * vy + mats[mo + 9]! * vz + mats[mo + 13]!);
          lz += w * (mats[mo + 2]! * vx + mats[mo + 6]! * vy + mats[mo + 10]! * vz + mats[mo + 14]!);
        }
        if (dqBuf && effW > 1e-6) {
          sx = lx + (sx - lx) * effW;
          sy = ly + (sy - ly) * effW;
          sz = lz + (sz - lz) * effW;
        } else {
          sx = lx;
          sy = ly;
          sz = lz;
        }
      }
      flat[po] = bi0 * sx + bi4 * sy + bi8 * sz + bi12;
      flat[po + 1] = bi1 * sx + bi5 * sy + bi9 * sz + bi13;
      flat[po + 2] = bi2 * sx + bi6 * sy + bi10 * sz + bi14;
    }
    coords = flat;
  } else {
    const flat = new Float64Array(vCount * 3);
    const tmp = new THREE.Vector3();
    for (let k = 0; k < vCount; k++) {
      mesh.getVertexPosition(k, tmp);
      flat[k * 3] = tmp.x;
      flat[k * 3 + 1] = tmp.y;
      flat[k * 3 + 2] = tmp.z;
    }
    coords = flat;
  }

  const idxArray = index?.array;
  const triCount = ((index?.count ?? vCount) / 3) | 0;
  const rawV0 = new Int32Array(triCount);
  const rawV1 = new Int32Array(triCount);
  const rawV2 = new Int32Array(triCount);
  const rawMinY = new Float64Array(triCount);
  const rawMaxY = new Float64Array(triCount);
  const rawMinX = new Float64Array(triCount);
  const rawMaxX = new Float64Array(triCount);
  const rawMinZ = new Float64Array(triCount);
  const rawMaxZ = new Float64Array(triCount);
  const order = new Int32Array(triCount);
  let lo = Infinity,
    hi = -Infinity,
    total = 0;
  for (let t = 0; t < triCount; t++) {
    order[t] = t;
    const v0 = idxArray ? idxArray[t * 3]! : t * 3;
    const v1 = idxArray ? idxArray[t * 3 + 1]! : t * 3 + 1;
    const v2 = idxArray ? idxArray[t * 3 + 2]! : t * 3 + 2;
    rawV0[t] = v0;
    rawV1[t] = v1;
    rawV2[t] = v2;
    const i0 = v0 * 3,
      i1 = v1 * 3,
      i2 = v2 * 3;
    const ax = coords[i0]!,
      ay = coords[i0 + 1]!,
      az = coords[i0 + 2]!;
    const bx = coords[i1]!,
      by = coords[i1 + 1]!,
      bz = coords[i1 + 2]!;
    const cx = coords[i2]!,
      cy = coords[i2 + 1]!,
      cz = coords[i2 + 2]!;
    const minX = ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx;
    const maxX = ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx;
    const minY = ay < by ? (ay < cy ? ay : cy) : by < cy ? by : cy;
    const maxY = ay > by ? (ay > cy ? ay : cy) : by > cy ? by : cy;
    const minZ = az < bz ? (az < cz ? az : cz) : bz < cz ? bz : cz;
    const maxZ = az > bz ? (az > cz ? az : cz) : bz > cz ? bz : cz;
    rawMinX[t] = minX;
    rawMaxX[t] = maxX;
    rawMinY[t] = minY;
    rawMaxY[t] = maxY;
    rawMinZ[t] = minZ;
    rawMaxZ[t] = maxZ;
    if (minX < lo) lo = minX;
    if (maxX > hi) hi = maxX;
    total += maxX - minX;
  }
  order.sort((a, b) => rawMinY[a]! - rawMinY[b]!);

  // Pack sorted face bounds & coordinates contiguously for cache-friendly inner sweeps.
  const sv0 = new Int32Array(triCount);
  const sv1 = new Int32Array(triCount);
  const sv2 = new Int32Array(triCount);
  const minY = new Float64Array(triCount);
  const maxY = new Float64Array(triCount);
  const minX = new Float64Array(triCount);
  const maxX = new Float64Array(triCount);
  const minZ = new Float64Array(triCount);
  const maxZ = new Float64Array(triCount);
  const triVerts = new Float64Array(triCount * 9);
  for (let i = 0; i < triCount; i++) {
    const t = order[i]!;
    const v0 = rawV0[t]!,
      v1 = rawV1[t]!,
      v2 = rawV2[t]!;
    sv0[i] = v0;
    sv1[i] = v1;
    sv2[i] = v2;
    minY[i] = rawMinY[t]!;
    maxY[i] = rawMaxY[t]!;
    minX[i] = rawMinX[t]!;
    maxX[i] = rawMaxX[t]!;
    minZ[i] = rawMinZ[t]!;
    maxZ[i] = rawMaxZ[t]!;
    const i0 = v0 * 3,
      i1 = v1 * 3,
      i2 = v2 * 3;
    const o = i * 9;
    triVerts[o] = coords[i0]!;
    triVerts[o + 1] = coords[i0 + 1]!;
    triVerts[o + 2] = coords[i0 + 2]!;
    triVerts[o + 3] = coords[i1]!;
    triVerts[o + 4] = coords[i1 + 1]!;
    triVerts[o + 5] = coords[i1 + 2]!;
    triVerts[o + 6] = coords[i2]!;
    triVerts[o + 7] = coords[i2 + 1]!;
    triVerts[o + 8] = coords[i2 + 2]!;
  }

  const pairs: number[][] = [];
  let count = 0;
  const span = hi - lo;
  const columns =
    span > 0 && Number.isFinite(span) ? Math.max(1, Math.min(96, Math.floor(triCount / 120), Math.ceil((2 * span * triCount) / total))) : 1;

  const checkPair = (
    a0: number,
    a1: number,
    a2: number,
    j: number,
    f0x: number,
    f0y: number,
    f0z: number,
    f1x: number,
    f1y: number,
    f1z: number,
    f2x: number,
    f2y: number,
    f2z: number,
    fnx: number,
    fny: number,
    fnz: number,
    fnEps: number,
  ): boolean => {
    const b0 = sv0[j]!,
      b1 = sv1[j]!,
      b2 = sv2[j]!;
    if (a0 === b0 || a0 === b1 || a0 === b2 || a1 === b0 || a1 === b1 || a1 === b2 || a2 === b0 || a2 === b1 || a2 === b2) return false;
    const go = j * 9;
    const g0x = triVerts[go]!,
      g0y = triVerts[go + 1]!,
      g0z = triVerts[go + 2]!;
    const g1x = triVerts[go + 3]!,
      g1y = triVerts[go + 4]!,
      g1z = triVerts[go + 5]!;
    const g2x = triVerts[go + 6]!,
      g2y = triVerts[go + 7]!,
      g2z = triVerts[go + 8]!;
    if (fnEps > 0) {
      const d0 = (g0x - f0x) * fnx + (g0y - f0y) * fny + (g0z - f0z) * fnz;
      const d1 = (g1x - f0x) * fnx + (g1y - f0y) * fny + (g1z - f0z) * fnz;
      const d2 = (g2x - f0x) * fnx + (g2y - f0y) * fny + (g2z - f0z) * fnz;
      if ((d0 > fnEps && d1 > fnEps && d2 > fnEps) || (d0 < -fnEps && d1 < -fnEps && d2 < -fnEps)) return false;
    }
    return trianglesCross(f0x, f0y, f0z, f1x, f1y, f1z, f2x, f2y, f2z, g0x, g0y, g0z, g1x, g1y, g1z, g2x, g2y, g2z);
  };

  if (columns < 8) {
    for (let i = 0; i < triCount; i++) {
      const fMaxY = maxY[i]!,
        fMinX = minX[i]!,
        fMaxX = maxX[i]!,
        fMinZ = minZ[i]!,
        fMaxZ = maxZ[i]!;
      const a0 = sv0[i]!,
        a1 = sv1[i]!,
        a2 = sv2[i]!;
      const fo = i * 9;
      const f0x = triVerts[fo]!,
        f0y = triVerts[fo + 1]!,
        f0z = triVerts[fo + 2]!;
      const f1x = triVerts[fo + 3]!,
        f1y = triVerts[fo + 4]!,
        f1z = triVerts[fo + 5]!;
      const f2x = triVerts[fo + 6]!,
        f2y = triVerts[fo + 7]!,
        f2z = triVerts[fo + 8]!;
      const e1x = f1x - f0x,
        e1y = f1y - f0y,
        e1z = f1z - f0z;
      const e2x = f2x - f0x,
        e2y = f2y - f0y,
        e2z = f2z - f0z;
      const fnx = e1y * e2z - e1z * e2y;
      const fny = e1z * e2x - e1x * e2z;
      const fnz = e1x * e2y - e1y * e2x;
      const fnEps = Math.hypot(fnx, fny, fnz) * 1e-9;
      const fId = order[i]!;
      for (let j = i + 1; j < triCount; j++) {
        if (minY[j]! > fMaxY) break;
        if (minX[j]! > fMaxX || fMinX > maxX[j]! || minZ[j]! > fMaxZ || fMinZ > maxZ[j]!) continue;
        if (checkPair(a0, a1, a2, j, f0x, f0y, f0z, f1x, f1y, f1z, f2x, f2y, f2z, fnx, fny, fnz, fnEps)) {
          count++;
          if (pairs.length < maxExamples) pairs.push([fId, order[j]!]);
        }
      }
    }
    return { count, pairs };
  }

  const firstCol = new Int32Array(triCount);
  const lastCol = new Int32Array(triCount);
  const bins: number[][] = Array.from({ length: columns }, () => []);
  const cursor = new Uint32Array(columns);
  const invSpan = columns / span;
  for (let i = 0; i < triCount; i++) {
    let c0 = Math.floor((minX[i]! - lo) * invSpan);
    let c1 = Math.floor((maxX[i]! - lo) * invSpan);
    if (c0 < 0) c0 = 0;
    else if (c0 >= columns) c0 = columns - 1;
    if (c1 < 0) c1 = 0;
    else if (c1 >= columns) c1 = columns - 1;
    firstCol[i] = c0;
    lastCol[i] = c1;
    for (let k = c0; k <= c1; k++) bins[k]!.push(i);
  }
  const hits: number[] = [];
  for (let i = 0; i < triCount; i++) {
    const fMaxY = maxY[i]!,
      fMinX = minX[i]!,
      fMaxX = maxX[i]!,
      fMinZ = minZ[i]!,
      fMaxZ = maxZ[i]!;
    const a0 = sv0[i]!,
      a1 = sv1[i]!,
      a2 = sv2[i]!;
    const fFirst = firstCol[i]!,
      fLast = lastCol[i]!;
    const fo = i * 9;
    const f0x = triVerts[fo]!,
      f0y = triVerts[fo + 1]!,
      f0z = triVerts[fo + 2]!;
    const f1x = triVerts[fo + 3]!,
      f1y = triVerts[fo + 4]!,
      f1z = triVerts[fo + 5]!;
    const f2x = triVerts[fo + 6]!,
      f2y = triVerts[fo + 7]!,
      f2z = triVerts[fo + 8]!;
    const e1x = f1x - f0x,
      e1y = f1y - f0y,
      e1z = f1z - f0z;
    const e2x = f2x - f0x,
      e2y = f2y - f0y,
      e2z = f2z - f0z;
    const fnx = e1y * e2z - e1z * e2y;
    const fny = e1z * e2x - e1x * e2z;
    const fnz = e1x * e2y - e1y * e2x;
    const fnEps = Math.hypot(fnx, fny, fnz) * 1e-9;
    for (let k = fFirst; k <= fLast; k++) {
      const list = bins[k]!;
      const start = cursor[k]! + 1;
      cursor[k] = start;
      for (let p = start; p < list.length; p++) {
        const j = list[p]!;
        if (minY[j]! > fMaxY) break;
        if (k > fFirst && k > firstCol[j]!) continue;
        if (minX[j]! > fMaxX || fMinX > maxX[j]! || minZ[j]! > fMaxZ || fMinZ > maxZ[j]!) continue;
        if (checkPair(a0, a1, a2, j, f0x, f0y, f0z, f1x, f1y, f1z, f2x, f2y, f2z, fnx, fny, fnz, fnEps)) {
          count++;
          if (pairs.length < maxExamples) hits.push(j);
        }
      }
    }
    if (hits.length) {
      if (hits.length > 1) hits.sort((a, b) => a - b);
      const fId = order[i]!;
      for (const j of hits) if (pairs.length < maxExamples) pairs.push([fId, order[j]!]);
      hits.length = 0;
    }
  }
  return { count, pairs };
}
