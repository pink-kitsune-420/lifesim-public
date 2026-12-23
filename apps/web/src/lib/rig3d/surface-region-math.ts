import * as THREE from 'three';

export const SURFACE_REGION_MM = 0.001;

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

export function footprintOf(
  frame: Rig3DSurfaceFrame,
  spec: { radiusMm: { u: number; v: number; depth?: number }; centerOffsetMm?: { u?: number; v?: number } },
): Rig3DSurfaceFootprint {
  const off = spec.centerOffsetMm;
  const f =
    off && (off.u || off.v)
      ? {
          ...frame,
          origin: frame.origin
            .clone()
            .addScaledVector(frame.u, (off.u ?? 0) * SURFACE_REGION_MM)
            .addScaledVector(frame.v, (off.v ?? 0) * SURFACE_REGION_MM),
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
  const u = (dx * U.x + dy * U.y + dz * U.z) / SURFACE_REGION_MM;
  const v = (dx * V.x + dy * V.y + dz * V.z) / SURFACE_REGION_MM;
  const w = (dx * normal.x + dy * normal.y + dz * normal.z) / SURFACE_REGION_MM;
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

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Height and tint fade near the footprint rim so nothing ends in a crease. */
export function rimFade(r: number): number {
  return 1 - smoothstep(0.8, 1, r);
}
