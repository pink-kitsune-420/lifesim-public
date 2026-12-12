// Collider shapes (T-2548): exact signed distances for the simple solids skin and soft tissue can meet, so contact
// follows an object's real shape (a cylinder leaves a groove along its length, a box a flat bed with rounded edges)
// instead of a round dent. Pure geometry in millimetres in the shape's own frame; anatomy-neutral.
//
// Frames: capsule and cylinder lie along local +Y; a box's half extents are along local X, Y, Z; a plane passes through
// the origin facing local +Y (its inside is y < 0).
import * as THREE from 'three';

export type Rig3DColliderShapeKind = 'sphere' | 'capsule' | 'cylinder' | 'box' | 'plane';
export const RIG3D_COLLIDER_SHAPE_KINDS: readonly Rig3DColliderShapeKind[] = ['sphere', 'capsule', 'cylinder', 'box', 'plane'];

export interface Rig3DColliderShape {
  kind: Rig3DColliderShapeKind;
  /** Sphere, capsule and cylinder radius; a box's edge rounding (mm). Ignored by a plane. */
  radiusMm: number;
  /** Capsule and cylinder: half the length of the straight part along local +Y (mm). */
  halfLengthMm?: number;
  /** Box: half extents along local X, Y, Z (mm), rounding included. */
  halfExtentsMm?: [number, number, number];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Signed distance (mm) from a point in the shape's frame (mm) to its surface: negative inside. */
export function colliderSignedDistanceMm(shape: Rig3DColliderShape, x: number, y: number, z: number): number {
  const r = Math.max(0, shape.radiusMm);
  switch (shape.kind) {
    case 'sphere':
      return Math.hypot(x, y, z) - r;
    case 'capsule': {
      const h = Math.max(0, shape.halfLengthMm ?? 0);
      return Math.hypot(x, y - clamp(y, -h, h), z) - r;
    }
    case 'cylinder': {
      // Flat-capped: distance in the (radial, axial) plane to the rectangle |radial| ≤ r, |y| ≤ h.
      const h = Math.max(0, shape.halfLengthMm ?? 0);
      const dr = Math.hypot(x, z) - r;
      const dy = Math.abs(y) - h;
      return Math.min(Math.max(dr, dy), 0) + Math.hypot(Math.max(dr, 0), Math.max(dy, 0));
    }
    case 'box': {
      const [hx, hy, hz] = shape.halfExtentsMm ?? [r, r, r];
      const round = Math.min(r, hx, hy, hz);
      const qx = Math.abs(x) - (hx - round);
      const qy = Math.abs(y) - (hy - round);
      const qz = Math.abs(z) - (hz - round);
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round;
    }
    case 'plane':
      return y;
  }
}

/** Unit outward gradient of the signed distance (central differences, 0.05 mm), written to `out`. */
export function colliderGradient(shape: Rig3DColliderShape, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const e = 0.05;
  const f = (a: number, b: number, c: number) => colliderSignedDistanceMm(shape, a, b, c);
  out.set(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e));
  const l = out.length();
  return l > 1e-12 ? out.divideScalar(l) : out.set(0, 1, 0);
}

/** Radius (mm) of a sphere round the shape's origin that holds the whole shape (a plane: Infinity). */
export function colliderBoundingRadiusMm(shape: Rig3DColliderShape): number {
  const r = Math.max(0, shape.radiusMm);
  switch (shape.kind) {
    case 'sphere':
      return r;
    case 'capsule':
      return r + Math.max(0, shape.halfLengthMm ?? 0);
    case 'cylinder':
      return Math.hypot(r, Math.max(0, shape.halfLengthMm ?? 0));
    case 'box': {
      const [hx, hy, hz] = shape.halfExtentsMm ?? [r, r, r];
      return Math.hypot(hx, hy, hz);
    }
    case 'plane':
      return Infinity;
  }
}

/** Validate an untrusted shape; null when unusable. Sizes are clamped to 1–400 mm. */
export function normalizeColliderShape(raw: unknown): Rig3DColliderShape | null {
  const s = raw as Rig3DColliderShape | null;
  if (!s || typeof s !== 'object' || !RIG3D_COLLIDER_SHAPE_KINDS.includes(s.kind)) return null;
  const mm = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, 1, 400) : fallback);
  const out: Rig3DColliderShape = { kind: s.kind, radiusMm: mm(s.radiusMm, 20) };
  if (s.kind === 'capsule' || s.kind === 'cylinder') out.halfLengthMm = mm(s.halfLengthMm, 40);
  if (s.kind === 'box') {
    const h = Array.isArray(s.halfExtentsMm) ? s.halfExtentsMm : [];
    out.halfExtentsMm = [mm(h[0], 30), mm(h[1], 30), mm(h[2], 30)];
    out.radiusMm = Math.min(out.radiusMm, ...out.halfExtentsMm);
  }
  return out;
}

/**
 * A shape placed in some space: `matrix` maps the shape's frame (metres) into that space. Signed distance and
 * gradient of a point in that space, in millimetres and unit length; the matrix must be rigid (rotation + translation).
 */
export interface PlacedCollider {
  shape: Rig3DColliderShape;
  matrix: THREE.Matrix4;
  /** Inverse of `matrix`, cached. */
  inverse: THREE.Matrix4;
}

export function placeCollider(shape: Rig3DColliderShape, matrix: THREE.Matrix4): PlacedCollider {
  return { shape, matrix: matrix.clone(), inverse: matrix.clone().invert() };
}

const _p = new THREE.Vector3();

/** Signed distance (mm) of a point (metres, the placed space) to a placed collider; the outward normal into `normal`. */
export function placedSignedDistanceMm(c: PlacedCollider, point: THREE.Vector3, normal?: THREE.Vector3): number {
  _p.copy(point).applyMatrix4(c.inverse).multiplyScalar(1000);
  const d = colliderSignedDistanceMm(c.shape, _p.x, _p.y, _p.z);
  if (normal) colliderGradient(c.shape, _p.x, _p.y, _p.z, normal).transformDirection(c.matrix);
  return d;
}

/**
 * The point of a placed solid's core (its centre, a capsule's or cylinder's axis segment, a box shrunk to a point
 * along its smallest half-extent's plane, a plane's foot) nearest to `point`, in the same space. A skin point near it
 * is where the solid presses deepest.
 */
export function placedCorePoint(c: PlacedCollider, point: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  out.copy(point).applyMatrix4(c.inverse).multiplyScalar(1000);
  const s = c.shape;
  switch (s.kind) {
    case 'sphere':
      out.set(0, 0, 0);
      break;
    case 'capsule':
    case 'cylinder': {
      const h = s.halfLengthMm ?? s.radiusMm;
      out.set(0, clamp(out.y, -h, h), 0);
      break;
    }
    case 'box': {
      const [x, y, z] = s.halfExtentsMm ?? [s.radiusMm, s.radiusMm, s.radiusMm];
      // Shrink each axis by the smallest half-extent: the core of a slab is its mid-plane, of a cube its centre.
      const m = Math.min(x, y, z);
      out.set(clamp(out.x, -(x - m), x - m), clamp(out.y, -(y - m), y - m), clamp(out.z, -(z - m), z - m));
      break;
    }
    case 'plane':
      out.y = 0;
      break;
  }
  return out.multiplyScalar(0.001).applyMatrix4(c.matrix);
}
