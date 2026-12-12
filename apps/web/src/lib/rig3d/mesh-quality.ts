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
