import * as THREE from 'three';

/**
 * Shared CPU + GLSL Dual-Quaternion Skinning (DQS) with per-bone scale preservation.
 *
 * Three.js attached skinning carries root scale (e.g. actor scale 1.17) and non-uniform
 * bone scale (e.g. breathing rib cage) inside `bone.matrixWorld * boneInverse`, while
 * `bindMatrixInverse` divides it back out. Storing `s = [sx, sy, sz]` alongside the unit
 * dual quaternion `(r, d)` keeps `R(S * v) + t` exact under arbitrary scaling while
 * eliminating LBS volume collapse and candy-wrapper twisting across deep bends (>110-120 deg).
 *
 * CPU and GLSL share identical Shepperd conversion, hemisphere-sign consistency, and
 * scale-preserving blending so vertex parity holds well below 0.1 mm.
 */
export interface DualQuat {
  /** Unit rotation quaternion `[x, y, z, w]`. */
  r: [number, number, number, number];
  /** Dual part `0.5 * (t, 0) * r` as `[x, y, z, w]`. */
  d: [number, number, number, number];
  /** Column lengths `[sx, sy, sz]` of the source affine bone matrix. */
  s: [number, number, number];
}

export const DQS_STRIDE = 11; // rx, ry, rz, rw, dx, dy, dz, dw, sx, sy, sz

function readInitialDqsWeight(): number {
  try {
    if (typeof window !== 'undefined' && typeof window.location?.search === 'string' && window.location.search.includes('dqs=')) {
      const val = new URLSearchParams(window.location.search).get('dqs');
      if (val !== null) {
        const parsed = Number(val);
        if (Number.isFinite(parsed)) return THREE.MathUtils.clamp(parsed, 0, 1);
      }
    }
  } catch {
    // Non-browser or restricted environment; keep default hybrid weight.
  }
  // Hybrid DQS/LBS default preserves knee/calf volume while avoiding popliteal bulge self-contact on >120 deg bends.
  return 0.5;
}

export const DQS_SKINNING_UNIFORMS: { uDqsWeight: { value: number }; uDqsLegOnly: { value: number } } = {
  uDqsWeight: { value: readInitialDqsWeight() },
  uDqsLegOnly: { value: 1.0 },
};

export function setDqsWeight(weight: number): void {
  DQS_SKINNING_UNIFORMS.uDqsWeight.value = Number.isFinite(weight) ? THREE.MathUtils.clamp(weight, 0, 1) : 1.0;
}

export function getDqsWeight(): number {
  return DQS_SKINNING_UNIFORMS.uDqsWeight.value;
}

/** Canonical universal-human knee/shin/ankle/toe bone indices (`lShin, lFoot, rShin, rFoot, lToe, rToe`). */
export function isLegDqsBone(boneIdx: number): boolean {
  return boneIdx === 14 || boneIdx === 15 || boneIdx === 17 || boneIdx === 18 || boneIdx === 39 || boneIdx === 40;
}

/**
 * Compute effective per-vertex DQS weight (`0..1`).
 * When `legOnly` is enabled, feathers smoothly (`smoothstep(0.0, 0.35, kneeW)`) from mid-thigh
 * to full `100%` DQS across knees, shins, calves, ankles, feet, and digitigrade hocks while
 * keeping hip-crease/upper-body LBS-tuned seams (groin, coats, elbows, hands, collars, ears) exact.
 */
export function effectiveVertexDqsWeight(
  baseWeight: number,
  legOnly: boolean,
  i0: number,
  i1: number,
  i2: number,
  i3: number,
  w0: number,
  w1: number,
  w2: number,
  w3: number,
): number {
  if (!(baseWeight > 1e-6)) return 0;
  if (!legOnly) return baseWeight;
  let legW = 0;
  if (w0 > 0 && isLegDqsBone(i0)) legW += w0;
  if (w1 > 0 && isLegDqsBone(i1)) legW += w1;
  if (w2 > 0 && isLegDqsBone(i2)) legW += w2;
  if (w3 > 0 && isLegDqsBone(i3)) legW += w3;
  if (legW <= 0) return 0;
  const t = legW >= 0.35 ? 1 : legW / 0.35;
  return baseWeight * (t * t * (3 - 2 * t));
}

/** Attach the shared (or custom) `uDqsWeight` and `uDqsLegOnly` uniform references to a material. */
export function attachDqsToMaterial(mat: THREE.Material, uniform: { value: number } = DQS_SKINNING_UNIFORMS.uDqsWeight, legOnly = true): void {
  mat.userData.dqsWeightUniform = uniform;
  mat.userData.dqsLegOnlyUniform = { value: legOnly ? 1.0 : 0.0 };
}

/** Resolve whether lower-body leg-only DQS masking is active for a mesh (defaults `false` for plain meshes). */
export function getMeshDqsLegOnly(mesh: THREE.Object3D | null | undefined): boolean {
  if (!mesh) return false;
  const anyMesh = mesh as { material?: THREE.Material | THREE.Material[]; userData?: Record<string, unknown> };
  const mat = anyMesh.material;
  if (Array.isArray(mat)) {
    for (const m of mat) {
      const u = m?.userData?.dqsLegOnlyUniform as { value?: number } | undefined;
      if (u && typeof u.value === 'number' && Number.isFinite(u.value)) return u.value > 0.5;
    }
  } else if (mat) {
    const u = mat.userData?.dqsLegOnlyUniform as { value?: number } | undefined;
    if (u && typeof u.value === 'number' && Number.isFinite(u.value)) return u.value > 0.5;
  }
  return anyMesh.userData?.dqsLegOnly === true;
}

/** Resolve the active DQS blend weight (`0..1`) for a mesh, defaulting to `0` for plain meshes. */
export function getMeshDqsWeight(mesh: THREE.Object3D | null | undefined): number {
  if (!mesh) return 0;
  const anyMesh = mesh as { material?: THREE.Material | THREE.Material[]; userData?: Record<string, unknown> };
  const mat = anyMesh.material;
  if (Array.isArray(mat)) {
    for (const m of mat) {
      const u = m?.userData?.dqsWeightUniform as { value?: number } | undefined;
      if (u && typeof u.value === 'number' && Number.isFinite(u.value)) return THREE.MathUtils.clamp(u.value, 0, 1);
    }
  } else if (mat) {
    const u = mat.userData?.dqsWeightUniform as { value?: number } | undefined;
    if (u && typeof u.value === 'number' && Number.isFinite(u.value)) return THREE.MathUtils.clamp(u.value, 0, 1);
  }
  const direct = anyMesh.userData?.dqsWeight;
  if (typeof direct === 'number' && Number.isFinite(direct)) return THREE.MathUtils.clamp(direct, 0, 1);
  return 0;
}

/** Write a column-major 4x4 affine matrix as a scale-preserving dual quaternion into `out` at `outOffset`. */
export function writeMatrixToDualQuat(m: ArrayLike<number>, mOffset: number, out: Float64Array, outOffset: number): void {
  const c0x = m[mOffset]!,
    c0y = m[mOffset + 1]!,
    c0z = m[mOffset + 2]!;
  const c1x = m[mOffset + 4]!,
    c1y = m[mOffset + 5]!,
    c1z = m[mOffset + 6]!;
  const c2x = m[mOffset + 8]!,
    c2y = m[mOffset + 9]!,
    c2z = m[mOffset + 10]!;
  const tx = m[mOffset + 12]!,
    ty = m[mOffset + 13]!,
    tz = m[mOffset + 14]!;

  const rawSx = Math.hypot(c0x, c0y, c0z);
  const rawSy = Math.hypot(c1x, c1y, c1z);
  const rawSz = Math.hypot(c2x, c2y, c2z);
  const sx = rawSx > 1e-8 ? rawSx : 1;
  const sy = rawSy > 1e-8 ? rawSy : 1;
  const sz = rawSz > 1e-8 ? rawSz : 1;

  const m00 = c0x / sx,
    m10 = c0y / sx,
    m20 = c0z / sx;
  const m01 = c1x / sy,
    m11 = c1y / sy,
    m21 = c1z / sy;
  const m02 = c2x / sz,
    m12 = c2y / sz,
    m22 = c2z / sz;

  const trace = m00 + m11 + m22;
  let qx: number, qy: number, qz: number, qw: number;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    qw = 0.25 / s;
    qx = (m21 - m12) * s;
    qy = (m02 - m20) * s;
    qz = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2.0 * Math.sqrt(Math.max(1.0 + m00 - m11 - m22, 1e-12));
    qw = (m21 - m12) / s;
    qx = 0.25 * s;
    qy = (m01 + m10) / s;
    qz = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2.0 * Math.sqrt(Math.max(1.0 + m11 - m00 - m22, 1e-12));
    qw = (m02 - m20) / s;
    qx = (m01 + m10) / s;
    qy = 0.25 * s;
    qz = (m12 + m21) / s;
  } else {
    const s = 2.0 * Math.sqrt(Math.max(1.0 + m22 - m00 - m11, 1e-12));
    qw = (m10 - m01) / s;
    qx = (m02 + m20) / s;
    qy = (m12 + m21) / s;
    qz = 0.25 * s;
  }

  const qInv = 1 / Math.max(Math.hypot(qx, qy, qz, qw), 1e-8);
  qx *= qInv;
  qy *= qInv;
  qz *= qInv;
  qw *= qInv;

  out[outOffset] = qx;
  out[outOffset + 1] = qy;
  out[outOffset + 2] = qz;
  out[outOffset + 3] = qw;
  out[outOffset + 4] = 0.5 * (tx * qw + ty * qz - tz * qy);
  out[outOffset + 5] = 0.5 * (ty * qw + tz * qx - tx * qz);
  out[outOffset + 6] = 0.5 * (tz * qw + tx * qy - ty * qx);
  out[outOffset + 7] = 0.5 * (-tx * qx - ty * qy - tz * qz);
  out[outOffset + 8] = sx;
  out[outOffset + 9] = sy;
  out[outOffset + 10] = sz;
}

const _scratchDq = new Float64Array(DQS_STRIDE);

/** Convert a `THREE.Matrix4` or flat column-major 4x4 array to a scale-preserving `DualQuat`. */
export function matrixToDualQuat(m: THREE.Matrix4 | ArrayLike<number>, offset = 0): DualQuat {
  const arr = m instanceof THREE.Matrix4 ? m.elements : m;
  writeMatrixToDualQuat(arr, m instanceof THREE.Matrix4 ? 0 : offset, _scratchDq, 0);
  return {
    r: [_scratchDq[0]!, _scratchDq[1]!, _scratchDq[2]!, _scratchDq[3]!],
    d: [_scratchDq[4]!, _scratchDq[5]!, _scratchDq[6]!, _scratchDq[7]!],
    s: [_scratchDq[8]!, _scratchDq[9]!, _scratchDq[10]!],
  };
}

/**
 * Blend multiple dual quaternions with hemisphere-sign consistency (`dot(qRef, qr) < 0` negate)
 * so antipodal rotations never cancel out across bone seams.
 */
export function blendDualQuats(dqs: readonly DualQuat[], weights: readonly number[]): DualQuat {
  let refX = 0,
    refY = 0,
    refZ = 0,
    refW = 1;
  let hasRef = false;
  let rx = 0,
    ry = 0,
    rz = 0,
    rw = 0;
  let dx = 0,
    dy = 0,
    dz = 0,
    dw = 0;
  let sx = 0,
    sy = 0,
    sz = 0;
  let wSum = 0;
  const count = Math.min(dqs.length, weights.length);
  for (let i = 0; i < count; i++) {
    const w = weights[i]!;
    if (!(w > 0)) continue;
    const dq = dqs[i]!;
    if (!hasRef) {
      refX = dq.r[0];
      refY = dq.r[1];
      refZ = dq.r[2];
      refW = dq.r[3];
      hasRef = true;
    }
    const sign = refX * dq.r[0] + refY * dq.r[1] + refZ * dq.r[2] + refW * dq.r[3] < 0 ? -1 : 1;
    const ws = w * sign;
    rx += ws * dq.r[0];
    ry += ws * dq.r[1];
    rz += ws * dq.r[2];
    rw += ws * dq.r[3];
    dx += ws * dq.d[0];
    dy += ws * dq.d[1];
    dz += ws * dq.d[2];
    dw += ws * dq.d[3];
    sx += w * dq.s[0];
    sy += w * dq.s[1];
    sz += w * dq.s[2];
    wSum += w;
  }
  if (!hasRef) return { r: [0, 0, 0, 1], d: [0, 0, 0, 0], s: [1, 1, 1] };
  const invLen = 1 / Math.max(Math.hypot(rx, ry, rz, rw), 1e-8);
  const invW = wSum > 1e-8 ? 1 / wSum : 1;
  return {
    r: [rx * invLen, ry * invLen, rz * invLen, rw * invLen],
    d: [dx * invLen, dy * invLen, dz * invLen, dw * invLen],
    s: [sx * invW, sy * invW, sz * invW],
  };
}

/** Transform a 3D point by a scale-preserving dual quaternion (`R(S * p) + t`). */
export function transformPointDQS(dq: DualQuat, point: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  const rx = dq.r[0],
    ry = dq.r[1],
    rz = dq.r[2],
    rw = dq.r[3];
  const dx = dq.d[0],
    dy = dq.d[1],
    dz = dq.d[2],
    dw = dq.d[3];
  const vx = point.x * dq.s[0],
    vy = point.y * dq.s[1],
    vz = point.z * dq.s[2];

  const tx = 2 * (rw * dx - dw * rx + (ry * dz - rz * dy));
  const ty = 2 * (rw * dy - dw * ry + (rz * dx - rx * dz));
  const tz = 2 * (rw * dz - dw * rz + (rx * dy - ry * dx));

  const cx = ry * vz - rz * vy + rw * vx;
  const cy = rz * vx - rx * vz + rw * vy;
  const cz = rx * vy - ry * vx + rw * vz;

  return out.set(vx + 2 * (ry * cz - rz * cy) + tx, vy + 2 * (rz * cx - rx * cz) + ty, vz + 2 * (rx * cy - ry * cx) + tz);
}

/** Transform a normal/direction vector by the rotation and inverse scale of a dual quaternion. */
export function transformNormalDQS(dq: DualQuat, normal: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  const rx = dq.r[0],
    ry = dq.r[1],
    rz = dq.r[2],
    rw = dq.r[3];
  const nx = normal.x / Math.max(dq.s[0], 1e-6);
  const ny = normal.y / Math.max(dq.s[1], 1e-6);
  const nz = normal.z / Math.max(dq.s[2], 1e-6);

  const cx = ry * nz - rz * ny + rw * nx;
  const cy = rz * nx - rx * nz + rw * ny;
  const cz = rx * ny - ry * nx + rw * nz;

  const ox = nx + 2 * (ry * cz - rz * cy);
  const oy = ny + 2 * (rz * cx - rx * cz);
  const oz = nz + 2 * (rx * cy - ry * cx);
  const len = Math.hypot(ox, oy, oz);
  return len > 1e-8 ? out.set(ox / len, oy / len, oz / len) : out.set(ox, oy, oz);
}

const _prepMat = new THREE.Matrix4();

/** Pack every bone's `matrixWorld * boneInverse` as 11-float dual quaternions for tight CPU skinning loops. */
export function prepareSkeletonDualQuats(skeleton: THREE.Skeleton, out?: Float64Array): Float64Array {
  const { bones, boneInverses } = skeleton;
  const need = bones.length * DQS_STRIDE;
  const buf = out && out.length >= need ? out : new Float64Array(need);
  for (let b = 0; b < bones.length; b++) {
    _prepMat.multiplyMatrices(bones[b]!.matrixWorld, boneInverses[b]!);
    writeMatrixToDualQuat(_prepMat.elements, 0, buf, b * DQS_STRIDE);
  }
  return buf;
}

/**
 * Evaluate a single 4-influence vertex in packed dual-quaternion space (zero allocations).
 * `bx, by, bz` is already multiplied by `bindMatrix`. Result is written to `outArr[0..2]`
 * in the same world-before-`bindMatrixInverse` space.
 */
export function evalPackedDqsVertex(
  buf: Float64Array,
  i0: number,
  i1: number,
  i2: number,
  i3: number,
  w0: number,
  w1: number,
  w2: number,
  w3: number,
  bx: number,
  by: number,
  bz: number,
  isNormal: boolean,
  outArr: Float64Array,
): void {
  let hasRef = false;
  let refX = 0,
    refY = 0,
    refZ = 0,
    refW = 1;
  let rx = 0,
    ry = 0,
    rz = 0,
    rw = 0;
  let dx = 0,
    dy = 0,
    dz = 0,
    dw = 0;
  let sx = 0,
    sy = 0,
    sz = 0;
  let wSum = 0;

  for (let c = 0; c < 4; c++) {
    const w = c === 0 ? w0 : c === 1 ? w1 : c === 2 ? w2 : w3;
    if (!(w > 0)) continue;
    const o = (c === 0 ? i0 : c === 1 ? i1 : c === 2 ? i2 : i3) * DQS_STRIDE;
    const qx = buf[o]!,
      qy = buf[o + 1]!,
      qz = buf[o + 2]!,
      qw = buf[o + 3]!;
    if (!hasRef) {
      refX = qx;
      refY = qy;
      refZ = qz;
      refW = qw;
      hasRef = true;
    }
    const sign = refX * qx + refY * qy + refZ * qz + refW * qw < 0 ? -1 : 1;
    const ws = w * sign;
    rx += ws * qx;
    ry += ws * qy;
    rz += ws * qz;
    rw += ws * qw;
    dx += ws * buf[o + 4]!;
    dy += ws * buf[o + 5]!;
    dz += ws * buf[o + 6]!;
    dw += ws * buf[o + 7]!;
    sx += w * buf[o + 8]!;
    sy += w * buf[o + 9]!;
    sz += w * buf[o + 10]!;
    wSum += w;
  }
  if (!hasRef) {
    outArr[0] = bx;
    outArr[1] = by;
    outArr[2] = bz;
    return;
  }
  const invLen = 1 / Math.max(Math.hypot(rx, ry, rz, rw), 1e-8);
  const invW = wSum > 1e-8 ? 1 / wSum : 1;
  rx *= invLen;
  ry *= invLen;
  rz *= invLen;
  rw *= invLen;
  sx *= invW;
  sy *= invW;
  sz *= invW;

  if (isNormal) {
    const nx = bx / Math.max(sx, 1e-6);
    const ny = by / Math.max(sy, 1e-6);
    const nz = bz / Math.max(sz, 1e-6);
    const cx = ry * nz - rz * ny + rw * nx;
    const cy = rz * nx - rx * nz + rw * ny;
    const cz = rx * ny - ry * nx + rw * nz;
    const ox = nx + 2 * (ry * cz - rz * cy);
    const oy = ny + 2 * (rz * cx - rx * cz);
    const oz = nz + 2 * (rx * cy - ry * cx);
    const len = Math.hypot(ox, oy, oz);
    if (len > 1e-8) {
      outArr[0] = ox / len;
      outArr[1] = oy / len;
      outArr[2] = oz / len;
    } else {
      outArr[0] = ox;
      outArr[1] = oy;
      outArr[2] = oz;
    }
    return;
  }

  dx *= invLen;
  dy *= invLen;
  dz *= invLen;
  dw *= invLen;
  const vx = bx * sx;
  const vy = by * sy;
  const vz = bz * sz;
  const tx = 2 * (rw * dx - dw * rx + (ry * dz - rz * dy));
  const ty = 2 * (rw * dy - dw * ry + (rz * dx - rx * dz));
  const tz = 2 * (rw * dz - dw * rz + (rx * dy - ry * dx));
  const cx = ry * vz - rz * vy + rw * vx;
  const cy = rz * vx - rx * vz + rw * vy;
  const cz = rx * vy - ry * vx + rw * vz;
  outArr[0] = vx + 2 * (ry * cz - rz * cy) + tx;
  outArr[1] = vy + 2 * (rz * cx - rx * cz) + ty;
  outArr[2] = vz + 2 * (rx * cy - ry * cx) + tz;
}

/**
 * Evaluate the blended 4-influence DQS transform as a column-major affine Matrix4
 * `R(r) * diag(sx, sy, sz)` with dual-quaternion translation `t`, matching
 * `evalPackedDqsVertex` exactly.
 */
export function evalPackedDqsMatrix4(
  packed: Float64Array,
  i0: number,
  i1: number,
  i2: number,
  i3: number,
  w0: number,
  w1: number,
  w2: number,
  w3: number,
  out: THREE.Matrix4,
): void {
  let hasRef = false;
  let refX = 0,
    refY = 0,
    refZ = 0,
    refW = 1;
  let rx = 0,
    ry = 0,
    rz = 0,
    rw = 0;
  let dx = 0,
    dy = 0,
    dz = 0,
    dw = 0;
  let sx = 0,
    sy = 0,
    sz = 0;
  let wSum = 0;

  for (let c = 0; c < 4; c++) {
    const w = c === 0 ? w0 : c === 1 ? w1 : c === 2 ? w2 : w3;
    if (!(w > 0)) continue;
    const o = (c === 0 ? i0 : c === 1 ? i1 : c === 2 ? i2 : i3) * DQS_STRIDE;
    const qx = packed[o]!,
      qy = packed[o + 1]!,
      qz = packed[o + 2]!,
      qw = packed[o + 3]!;
    if (!hasRef) {
      refX = qx;
      refY = qy;
      refZ = qz;
      refW = qw;
      hasRef = true;
    }
    const sign = refX * qx + refY * qy + refZ * qz + refW * qw < 0 ? -1 : 1;
    const ws = w * sign;
    rx += ws * qx;
    ry += ws * qy;
    rz += ws * qz;
    rw += ws * qw;
    dx += ws * packed[o + 4]!;
    dy += ws * packed[o + 5]!;
    dz += ws * packed[o + 6]!;
    dw += ws * packed[o + 7]!;
    sx += w * packed[o + 8]!;
    sy += w * packed[o + 9]!;
    sz += w * packed[o + 10]!;
    wSum += w;
  }

  const len = Math.hypot(rx, ry, rz, rw);
  if (!hasRef || len < 1e-8) {
    out.identity();
    return;
  }
  const invLen = 1 / len;
  const invW = wSum > 1e-8 ? 1 / wSum : 1;
  rx *= invLen;
  ry *= invLen;
  rz *= invLen;
  rw *= invLen;
  dx *= invLen;
  dy *= invLen;
  dz *= invLen;
  dw *= invLen;
  sx *= invW;
  sy *= invW;
  sz *= invW;

  const tx = 2 * (rw * dx - dw * rx + (ry * dz - rz * dy));
  const ty = 2 * (rw * dy - dw * ry + (rz * dx - rx * dz));
  const tz = 2 * (rw * dz - dw * rz + (rx * dy - ry * dx));

  const xx = rx * rx;
  const yy = ry * ry;
  const zz = rz * rz;
  const xy = rx * ry;
  const xz = rx * rz;
  const yz = ry * rz;
  const wx = rw * rx;
  const wy = rw * ry;
  const wz = rw * rz;

  const e = out.elements;
  e[0] = (1 - 2 * (yy + zz)) * sx;
  e[1] = 2 * (xy + wz) * sx;
  e[2] = 2 * (xz - wy) * sx;
  e[3] = 0;
  e[4] = 2 * (xy - wz) * sy;
  e[5] = (1 - 2 * (xx + zz)) * sy;
  e[6] = 2 * (yz + wx) * sy;
  e[7] = 0;
  e[8] = 2 * (xz + wy) * sz;
  e[9] = 2 * (yz - wx) * sz;
  e[10] = (1 - 2 * (xx + yy)) * sz;
  e[11] = 0;
  e[12] = tx;
  e[13] = ty;
  e[14] = tz;
  e[15] = 1;
}

const _lbsVec4 = new THREE.Vector4();
const _baseVec4 = new THREE.Vector4();
const _skinIdx = new THREE.Vector4();
const _skinW = new THREE.Vector4();
const _boneMat = new THREE.Matrix4();
const _dqsOut = new Float64Array(3);

function boneWorldChanged(bone: THREE.Bone, cache: Float64Array, offset: number): boolean {
  const e = bone.matrixWorld.elements;
  return (
    e[0] !== cache[offset] ||
    e[1] !== cache[offset + 1] ||
    e[2] !== cache[offset + 2] ||
    e[4] !== cache[offset + 3] ||
    e[5] !== cache[offset + 4] ||
    e[6] !== cache[offset + 5] ||
    e[8] !== cache[offset + 6] ||
    e[9] !== cache[offset + 7] ||
    e[10] !== cache[offset + 8] ||
    e[12] !== cache[offset + 9] ||
    e[13] !== cache[offset + 10] ||
    e[14] !== cache[offset + 11]
  );
}

function storeBoneWorld(bone: THREE.Bone, cache: Float64Array, offset: number): void {
  const e = bone.matrixWorld.elements;
  cache[offset] = e[0]!;
  cache[offset + 1] = e[1]!;
  cache[offset + 2] = e[2]!;
  cache[offset + 3] = e[4]!;
  cache[offset + 4] = e[5]!;
  cache[offset + 5] = e[6]!;
  cache[offset + 6] = e[8]!;
  cache[offset + 7] = e[9]!;
  cache[offset + 8] = e[10]!;
  cache[offset + 9] = e[12]!;
  cache[offset + 10] = e[13]!;
  cache[offset + 11] = e[14]!;
}

const _attachedMeshes = new WeakSet<THREE.SkinnedMesh>();

/**
 * Override `mesh.applyBoneTransform` so CPU `getVertexPosition` / `applyBoneTransform` calls
 * match the GPU DQS shader when `getMeshDqsWeight(mesh) > 0`, falling back to Three.js LBS
 * when `uDqsWeight === 0`. Per-bone DQs are cached against exact 12-float `matrixWorld` snapshots
 * so mid-frame solver mutations never read stale transforms.
 */
export function attachDqsCpuSkinning(mesh: THREE.SkinnedMesh): void {
  if (_attachedMeshes.has(mesh)) return;
  _attachedMeshes.add(mesh);

  let dqBuf = new Float64Array(0);
  let matCache = new Float64Array(0);
  let validBone = new Uint8Array(0);
  let cachedCount = -1;
  let cachedInv0: THREE.Matrix4 | undefined;

  const ensureBoneDq = (skeleton: THREE.Skeleton, boneIndex: number) => {
    const count = skeleton.bones.length;
    if (count !== cachedCount || skeleton.boneInverses[0] !== cachedInv0) {
      dqBuf = new Float64Array(count * DQS_STRIDE);
      matCache = new Float64Array(count * 12);
      validBone = new Uint8Array(count);
      cachedCount = count;
      cachedInv0 = skeleton.boneInverses[0];
    }
    const bone = skeleton.bones[boneIndex]!;
    const cacheOff = boneIndex * 12;
    if (!validBone[boneIndex] || boneWorldChanged(bone, matCache, cacheOff)) {
      _boneMat.multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[boneIndex]!);
      writeMatrixToDualQuat(_boneMat.elements, 0, dqBuf, boneIndex * DQS_STRIDE);
      storeBoneWorld(bone, matCache, cacheOff);
      validBone[boneIndex] = 1;
    }
  };

  mesh.applyBoneTransform = function applyDqsBoneTransform(
    this: THREE.SkinnedMesh,
    index: number,
    target: THREE.Vector3 | THREE.Vector4,
  ): THREE.Vector3 | THREE.Vector4 {
    const dqsWeight = getMeshDqsWeight(this);
    if (dqsWeight <= 1e-6 || !this.skeleton) {
      return THREE.SkinnedMesh.prototype.applyBoneTransform.call(this, index, target);
    }

    const skeleton = this.skeleton;
    const geometry = this.geometry;
    const skinIndexAttr = geometry.attributes.skinIndex;
    const skinWeightAttr = geometry.attributes.skinWeight;
    if (
      !skinIndexAttr ||
      !skinWeightAttr ||
      !(skinIndexAttr instanceof THREE.BufferAttribute) ||
      !(skinWeightAttr instanceof THREE.BufferAttribute)
    ) {
      return THREE.SkinnedMesh.prototype.applyBoneTransform.call(this, index, target);
    }

    _skinIdx.fromBufferAttribute(skinIndexAttr, index);
    _skinW.fromBufferAttribute(skinWeightAttr, index);

    const isVec4 = (target as THREE.Vector4).isVector4 === true;
    const origW = isVec4 ? (target as THREE.Vector4).w : 1;
    const isNormal = isVec4 && origW === 0;
    _baseVec4.set(target.x, target.y, target.z, origW).applyMatrix4(this.bindMatrix);

    const i0 = _skinIdx.x | 0,
      i1 = _skinIdx.y | 0,
      i2 = _skinIdx.z | 0,
      i3 = _skinIdx.w | 0;
    const w0 = _skinW.x,
      w1 = _skinW.y,
      w2 = _skinW.z,
      w3 = _skinW.w;
    const effW = effectiveVertexDqsWeight(dqsWeight, getMeshDqsLegOnly(this), i0, i1, i2, i3, w0, w1, w2, w3);
    if (effW <= 1e-6) {
      return THREE.SkinnedMesh.prototype.applyBoneTransform.call(this, index, target);
    }
    if (w0 > 0) ensureBoneDq(skeleton, i0);
    if (w1 > 0) ensureBoneDq(skeleton, i1);
    if (w2 > 0) ensureBoneDq(skeleton, i2);
    if (w3 > 0) ensureBoneDq(skeleton, i3);

    evalPackedDqsVertex(dqBuf, i0, i1, i2, i3, w0, w1, w2, w3, _baseVec4.x, _baseVec4.y, _baseVec4.z, isNormal, _dqsOut);

    if (effW < 1 - 1e-6) {
      let lx = 0,
        ly = 0,
        lz = 0;
      for (let c = 0; c < 4; c++) {
        const w = c === 0 ? w0 : c === 1 ? w1 : c === 2 ? w2 : w3;
        if (w === 0) continue;
        const bi = c === 0 ? i0 : c === 1 ? i1 : c === 2 ? i2 : i3;
        _boneMat.multiplyMatrices(skeleton.bones[bi]!.matrixWorld, skeleton.boneInverses[bi]!);
        _lbsVec4.copy(_baseVec4).applyMatrix4(_boneMat);
        lx += _lbsVec4.x * w;
        ly += _lbsVec4.y * w;
        lz += _lbsVec4.z * w;
      }
      target.x = lx + (_dqsOut[0]! - lx) * effW;
      target.y = ly + (_dqsOut[1]! - ly) * effW;
      target.z = lz + (_dqsOut[2]! - lz) * effW;
    } else {
      target.x = _dqsOut[0]!;
      target.y = _dqsOut[1]!;
      target.z = _dqsOut[2]!;
    }
    if (isVec4) (target as THREE.Vector4).w = origW;
    return target.applyMatrix4(this.bindMatrixInverse);
  } as THREE.SkinnedMesh['applyBoneTransform'];
}

/**
 * Matching GLSL Dual-Quaternion Skinning chunk mirroring `writeMatrixToDualQuat`,
 * `blendDualQuats`, `transformPointDQS`, and `transformNormalDQS` above.
 */
export const DQS_SKINNING_PARS_GLSL = /* glsl */ `
// LIFESIM_DQS_SKINNING
#ifdef USE_SKINNING
uniform float uDqsWeight;
uniform float uDqsLegOnly;

float dqsIsLegBone(float idx) {
  return ((idx >= 13.5 && idx <= 15.5) || (idx >= 16.5 && idx <= 18.5) || (idx >= 38.5 && idx <= 40.5)) ? 1.0 : 0.0;
}

float dqsLegBoneMask(vec4 idx, vec4 w) {
  float legW = w.x * dqsIsLegBone(idx.x) + w.y * dqsIsLegBone(idx.y) + w.z * dqsIsLegBone(idx.z) + w.w * dqsIsLegBone(idx.w);
  return smoothstep(0.0, 0.35, legW);
}

vec4 dqsMat3ToQuat(vec3 c0, vec3 c1, vec3 c2) {
  float trace = c0.x + c1.y + c2.z;
  vec4 q;
  if (trace > 0.0) {
    float s = 0.5 / sqrt(trace + 1.0);
    q = vec4((c1.z - c2.y) * s, (c2.x - c0.z) * s, (c0.y - c1.x) * s, 0.25 / s);
  } else if (c0.x > c1.y && c0.x > c2.z) {
    float s = 2.0 * sqrt(max(1.0 + c0.x - c1.y - c2.z, 1e-12));
    q = vec4(0.25 * s, (c1.x + c0.y) / s, (c2.x + c0.z) / s, (c1.z - c2.y) / s);
  } else if (c1.y > c2.z) {
    float s = 2.0 * sqrt(max(1.0 + c1.y - c0.x - c2.z, 1e-12));
    q = vec4((c1.x + c0.y) / s, 0.25 * s, (c2.y + c1.z) / s, (c2.x - c0.z) / s);
  } else {
    float s = 2.0 * sqrt(max(1.0 + c2.z - c0.x - c1.y, 1e-12));
    q = vec4((c2.x + c0.z) / s, (c2.y + c1.z) / s, 0.25 * s, (c0.y - c1.x) / s);
  }
  return q / max(length(q), 1e-8);
}

void dqsFromMat4(mat4 m, out vec4 qr, out vec4 qd, out vec3 sc) {
  float rawSx = length(m[0].xyz);
  float rawSy = length(m[1].xyz);
  float rawSz = length(m[2].xyz);
  sc = vec3(rawSx > 1e-8 ? rawSx : 1.0, rawSy > 1e-8 ? rawSy : 1.0, rawSz > 1e-8 ? rawSz : 1.0);
  vec3 c0 = m[0].xyz / sc.x;
  vec3 c1 = m[1].xyz / sc.y;
  vec3 c2 = m[2].xyz / sc.z;
  qr = dqsMat3ToQuat(c0, c1, c2);
  vec3 t = m[3].xyz;
  qd = 0.5 * vec4(
    t.x * qr.w + t.y * qr.z - t.z * qr.y,
    t.y * qr.w + t.z * qr.x - t.x * qr.z,
    t.z * qr.w + t.x * qr.y - t.y * qr.x,
    -t.x * qr.x - t.y * qr.y - t.z * qr.z
  );
}

void dqsBlend4(
  mat4 b0, mat4 b1, mat4 b2, mat4 b3,
  vec4 w,
  out vec4 qr, out vec4 qd, out vec3 sc
) {
  vec4 r0, d0, r1, d1, r2, d2, r3, d3;
  vec3 s0, s1, s2, s3;
  dqsFromMat4(b0, r0, d0, s0);
  dqsFromMat4(b1, r1, d1, s1);
  dqsFromMat4(b2, r2, d2, s2);
  dqsFromMat4(b3, r3, d3, s3);

  vec4 qRef = w.x > 0.0 ? r0 : (w.y > 0.0 ? r1 : (w.z > 0.0 ? r2 : r3));
  float g0 = dot(qRef, r0) < 0.0 ? -1.0 : 1.0;
  float g1 = dot(qRef, r1) < 0.0 ? -1.0 : 1.0;
  float g2 = dot(qRef, r2) < 0.0 ? -1.0 : 1.0;
  float g3 = dot(qRef, r3) < 0.0 ? -1.0 : 1.0;

  qr = r0 * (w.x * g0) + r1 * (w.y * g1) + r2 * (w.z * g2) + r3 * (w.w * g3);
  qd = d0 * (w.x * g0) + d1 * (w.y * g1) + d2 * (w.z * g2) + d3 * (w.w * g3);
  float wSum = w.x + w.y + w.z + w.w;
  sc = (s0 * w.x + s1 * w.y + s2 * w.z + s3 * w.w) / max(wSum, 1e-8);
  float invLen = 1.0 / max(length(qr), 1e-8);
  qr *= invLen;
  qd *= invLen;
}

vec3 dqsTransformPoint(vec4 qr, vec4 qd, vec3 sc, vec3 p) {
  vec3 v = p * sc;
  vec3 t = 2.0 * (qr.w * qd.xyz - qd.w * qr.xyz + cross(qr.xyz, qd.xyz));
  vec3 vRot = v + 2.0 * cross(qr.xyz, cross(qr.xyz, v) + qr.w * v);
  return vRot + t;
}

vec3 dqsTransformNormal(vec4 qr, vec3 sc, vec3 n) {
  vec3 sn = n / max(sc, vec3(1e-6));
  vec3 o = sn + 2.0 * cross(qr.xyz, cross(qr.xyz, sn) + qr.w * sn);
  float l = length(o);
  return l > 1e-8 ? o / l : o;
}
#endif
`;

const DQS_SKINBASE_GLSL = /* glsl */ `
#include <skinbase_vertex>
#ifdef USE_SKINNING
vec4 dqsQr = vec4(0.0, 0.0, 0.0, 1.0);
vec4 dqsQd = vec4(0.0);
vec3 dqsScale = vec3(1.0);
float dqsEffW = uDqsWeight * mix(1.0, dqsLegBoneMask(skinIndex, skinWeight), step(0.5, uDqsLegOnly));
if (dqsEffW > 0.0001) {
  dqsBlend4(boneMatX, boneMatY, boneMatZ, boneMatW, skinWeight, dqsQr, dqsQd, dqsScale);
}
#endif
`;

const DQS_SKINNORMAL_GLSL = /* glsl */ `
#ifdef USE_SKINNING
vec3 dqsOrigNormal = objectNormal;
#ifdef USE_TANGENT
vec3 dqsOrigTangent = objectTangent;
#endif
#endif
#include <skinnormal_vertex>
#ifdef USE_SKINNING
if (dqsEffW > 0.0001) {
  vec3 dqsNorm = mat3(bindMatrixInverse) * dqsTransformNormal(dqsQr, dqsScale, mat3(bindMatrix) * dqsOrigNormal);
  objectNormal = mix(objectNormal, dqsNorm, dqsEffW);
  #ifdef USE_TANGENT
  vec3 dqsTan = mat3(bindMatrixInverse) * dqsTransformNormal(dqsQr, dqsScale, mat3(bindMatrix) * dqsOrigTangent);
  objectTangent = mix(objectTangent, dqsTan, dqsEffW);
  #endif
}
#endif
`;

const DQS_SKINNING_VERTEX_GLSL = /* glsl */ `
#ifdef USE_SKINNING
vec3 dqsOrigPos = transformed;
#endif
#include <skinning_vertex>
#ifdef USE_SKINNING
if (dqsEffW > 0.0001) {
  vec3 dqsBindPos = (bindMatrix * vec4(dqsOrigPos, 1.0)).xyz;
  vec3 dqsPos = (bindMatrixInverse * vec4(dqsTransformPoint(dqsQr, dqsQd, dqsScale, dqsBindPos), 1.0)).xyz;
  transformed = mix(transformed, dqsPos, dqsEffW);
}
#endif
`;

/**
 * Idempotently inject scale-preserving DQS into a Three.js vertex shader.
 * Keeps `mat4 skinMatrix` intact so shade-proxy and face-flattening shaders continue to compile.
 */
export function injectDqsSkinningGlsl(vertexShader: string): string {
  if (!vertexShader || vertexShader.includes('LIFESIM_DQS_SKINNING')) return vertexShader;
  return vertexShader
    .replace('#include <skinning_pars_vertex>', `#include <skinning_pars_vertex>\n${DQS_SKINNING_PARS_GLSL}`)
    .replace('#include <skinbase_vertex>', DQS_SKINBASE_GLSL)
    .replace('#include <skinnormal_vertex>', DQS_SKINNORMAL_GLSL)
    .replace('#include <skinning_vertex>', DQS_SKINNING_VERTEX_GLSL);
}
