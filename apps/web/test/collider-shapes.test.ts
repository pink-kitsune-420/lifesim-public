import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  colliderBoundingRadiusMm,
  colliderGradient,
  colliderSignedDistanceMm,
  normalizeColliderShape,
  placeCollider,
  placedCorePoint,
  placedSignedDistanceMm,
  type Rig3DColliderShape,
} from '../src/lib/rig3d';

describe('collider shapes: signed distances (T-2548)', () => {
  it('sphere, capsule and plane', () => {
    const sphere: Rig3DColliderShape = { kind: 'sphere', radiusMm: 20 };
    expect(colliderSignedDistanceMm(sphere, 0, 0, 0)).toBe(-20);
    expect(colliderSignedDistanceMm(sphere, 30, 0, 0)).toBeCloseTo(10, 9);
    const capsule: Rig3DColliderShape = { kind: 'capsule', radiusMm: 10, halfLengthMm: 40 };
    // Along the side the distance ignores y; past the end it is round.
    expect(colliderSignedDistanceMm(capsule, 15, 35, 0)).toBeCloseTo(5, 9);
    expect(colliderSignedDistanceMm(capsule, 0, 55, 0)).toBeCloseTo(5, 9);
    expect(colliderSignedDistanceMm({ kind: 'plane', radiusMm: 1 }, 7, -3, 9)).toBe(-3);
  });

  it('cylinder: flat caps with a sharp rim, unlike the capsule', () => {
    const cyl: Rig3DColliderShape = { kind: 'cylinder', radiusMm: 10, halfLengthMm: 40 };
    expect(colliderSignedDistanceMm(cyl, 0, 45, 0)).toBeCloseTo(5, 9);
    expect(colliderSignedDistanceMm(cyl, 9, 45, 0)).toBeCloseTo(5, 9);
    // Past the rim corner: Euclidean distance to the rim circle.
    expect(colliderSignedDistanceMm(cyl, 13, 44, 0)).toBeCloseTo(5, 9);
    expect(colliderSignedDistanceMm(cyl, 0, 0, 0)).toBe(-10);
  });

  it('box: flat faces, rounded edges', () => {
    const box: Rig3DColliderShape = { kind: 'box', radiusMm: 5, halfExtentsMm: [30, 20, 10] };
    expect(colliderSignedDistanceMm(box, 0, 0, 14)).toBeCloseTo(4, 9);
    expect(colliderSignedDistanceMm(box, 0, 0, 0)).toBeCloseTo(-10, 9);
    // At the edge between the +x and +z faces the rounding takes 5 mm off the corner: (25, 5) round centre.
    expect(colliderSignedDistanceMm(box, 25 + 3, 0, 5 + 4)).toBeCloseTo(0, 9);
  });

  it('gradients point outward and are unit length', () => {
    const g = new THREE.Vector3();
    colliderGradient({ kind: 'capsule', radiusMm: 10, halfLengthMm: 40 }, 0, 10, 15, g);
    expect(g.z).toBeCloseTo(1, 6);
    expect(g.length()).toBeCloseTo(1, 9);
    colliderGradient({ kind: 'box', radiusMm: 2, halfExtentsMm: [30, 20, 10] }, 0, 25, 0, g);
    expect(g.y).toBeCloseTo(1, 6);
  });

  it('places a shape with a rigid matrix (metres outside, millimetres inside)', () => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0.1, 0, 0),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2),
      new THREE.Vector3(1, 1, 1),
    );
    // A capsule along local +Y, turned to lie along world −X, centred at x = 0.1 m.
    const c = placeCollider({ kind: 'capsule', radiusMm: 10, halfLengthMm: 40 }, m);
    const n = new THREE.Vector3();
    expect(placedSignedDistanceMm(c, new THREE.Vector3(0.07, 0.015, 0), n)).toBeCloseTo(5, 6);
    expect(n.y).toBeCloseTo(1, 5);
  });

  it('bounds and validation', () => {
    expect(colliderBoundingRadiusMm({ kind: 'capsule', radiusMm: 10, halfLengthMm: 40 })).toBe(50);
    expect(colliderBoundingRadiusMm({ kind: 'plane', radiusMm: 1 })).toBe(Infinity);
    expect(normalizeColliderShape({ kind: 'teapot', radiusMm: 3 })).toBeNull();
    expect(normalizeColliderShape({ kind: 'box', radiusMm: 50, halfExtentsMm: [10, 2000, 'x'] })).toEqual({
      kind: 'box',
      radiusMm: 10,
      halfExtentsMm: [10, 400, 30],
    });
  });

  it('finds the core point a skin point is nearest: a capsule axis clamped to its length, a slab mid-plane', () => {
    // Capsule lying along world x (local +Y turned by -90° about z), centred at (0, 0, 0.05) m.
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0, 0.05),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2),
      new THREE.Vector3(1, 1, 1),
    );
    const cap = placeCollider({ kind: 'capsule', radiusMm: 10, halfLengthMm: 30 }, m);
    const p = placedCorePoint(cap, new THREE.Vector3(0.02, 0.01, 0));
    expect(p.x).toBeCloseTo(0.02, 5);
    expect(p.y).toBeCloseTo(0, 5);
    expect(p.z).toBeCloseTo(0.05, 5);
    expect(placedCorePoint(cap, new THREE.Vector3(0.2, 0, 0)).x).toBeCloseTo(0.03, 5);
    const slab = placeCollider({ kind: 'box', radiusMm: 2, halfExtentsMm: [40, 5, 30] }, new THREE.Matrix4());
    const q = placedCorePoint(slab, new THREE.Vector3(0.02, 0.03, 0.01));
    expect([q.x, q.y, q.z].map((v) => +v.toFixed(4))).toEqual([0.02, 0, 0.01]);
  });
});
