// T-2549: a 'shape' contact must never fold skin. A synthetic overhanging mound (a soft dome that sags, so its lower
// side faces down, over a flat wall) is pressed from the side by an upright capsule, as the Lab's side squeeze does:
// no triangle may turn over, neither against its rest orientation nor against its own vertex normals.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  boneAvoidSegments,
  buildProceduralAnimeRig,
  createSkinContactSystem,
  inspectMeshQuality,
  placeCollider,
  placedSignedDistanceMm,
  segmentDistance,
  sidePressColliders,
  siteOnBone,
  type Rig3DColliderShape,
} from '../src/lib/rig3d';
import { adultPalette, render, useAdultEdition } from './port-test-utils';

useAdultEdition('test.contact-folds.adult');

const MM = 0.001;

/** Polar grid around (0,0) on the wall z = 0: a mound of radius R and projection P that sags by `sag`·height. */
function moundGeometry(R = 60, P = 42, sag = 0.9, rings = 44, seg = 72) {
  const outer = 1.9 * R;
  const pos: number[] = [];
  const idx: number[] = [];
  const h = (r: number) => (r >= R ? 0 : P * (1 - (r / R) ** 2) ** 2);
  pos.push(0, -sag * h(0) * MM, h(0) * MM);
  for (let i = 1; i <= rings; i++) {
    // Denser near the mound's edge, where the fold lives.
    const r = outer * (i / rings) ** 1.15;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const x = r * Math.cos(a);
      const y = r * Math.sin(a);
      pos.push(x * MM, (y - sag * h(r)) * MM, h(r) * MM);
    }
  }
  const v = (i: number, j: number) => 1 + (i - 1) * seg + (j % seg);
  for (let j = 0; j < seg; j++) idx.push(0, v(1, j), v(1, j + 1));
  for (let i = 1; i < rings; i++)
    for (let j = 0; j < seg; j++) {
      idx.push(v(i, j), v(i + 1, j), v(i + 1, j + 1));
      idx.push(v(i, j), v(i + 1, j + 1), v(i, j + 1));
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function faceNormals(P: ArrayLike<number>, index: ArrayLike<number>) {
  const out: THREE.Vector3[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < index.length / 3; t++) {
    a.fromArray(P as number[], index[t * 3]! * 3);
    b.fromArray(P as number[], index[t * 3 + 1]! * 3);
    c.fromArray(P as number[], index[t * 3 + 2]! * 3);
    out.push(new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize());
  }
  return out;
}

/** Press the mound with a solid placed (model space) at `centreMm`, axis along `axis`; returns the fold counts. */
function pressMound(shape: Rig3DColliderShape, centreMm: THREE.Vector3, axis = new THREE.Vector3(0, 1, 0), geo = moundGeometry()) {
  const staticPos = Float32Array.from(geo.getAttribute('position').array as Float32Array);
  const staticNrm = Float32Array.from(geo.getAttribute('normal').array as Float32Array);
  const n = staticPos.length / 3;
  const sys = createSkinContactSystem({
    geometry: geo,
    staticPositions: () => staticPos,
    staticNormals: () => staticNrm,
    weldIds: () => Uint32Array.from({ length: n }, (_, i) => i),
    allowAdult: true,
  });
  sys.rebuild();
  // The contact point: the rest-skin vertex nearest the solid's centre.
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < n; i++) {
    const d =
      (staticPos[i * 3]! - centreMm.x * MM) ** 2 + (staticPos[i * 3 + 1]! - centreMm.y * MM) ** 2 + (staticPos[i * 3 + 2]! - centreMm.z * MM) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  const p = new THREE.Vector3().fromArray(staticPos, best * 3);
  const nn = new THREE.Vector3().fromArray(staticNrm, best * 3);
  const ok = sys.add({
    id: 'solid',
    mode: 'shape',
    space: 'model',
    worldPoint: p,
    normal: nn,
    radiusMm: 150,
    shape,
    shapeCenter: centreMm.clone().multiplyScalar(MM),
    shapeRotation: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize()),
  });
  expect(ok).toBe(true);
  for (let f = 0; f < 20; f++) sys.update(1 / 60);
  const P = geo.getAttribute('position').array as Float32Array;
  const index = geo.index!.array;
  const rest = faceNormals(staticPos, index);
  const now = faceNormals(P, index);
  let turned = 0;
  for (let t = 0; t < rest.length; t++) if (rest[t]!.dot(now[t]!) < 0) turned++;
  let moved = 0;
  for (let i = 0; i < n * 3; i++) moved = Math.max(moved, Math.abs(P[i]! - staticPos[i]!));
  // How deep the skin sits inside the solid, at rest and once pressed (mm).
  const placed = placeCollider(
    shape,
    new THREE.Matrix4().compose(
      centreMm.clone().multiplyScalar(MM),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize()),
      new THREE.Vector3(1, 1, 1),
    ),
  );
  const v = new THREE.Vector3();
  let restDepthMm = 0;
  let leftDepthMm = 0;
  for (let i = 0; i < n; i++) {
    restDepthMm = Math.max(restDepthMm, -placedSignedDistanceMm(placed, v.fromArray(staticPos, i * 3)));
    const dl = -placedSignedDistanceMm(placed, v.fromArray(P, i * 3));
    leftDepthMm = Math.max(leftDepthMm, dl);
  }
  return { turned, quality: inspectMeshQuality(geo), movedMm: moved / MM, restDepthMm, leftDepthMm };
}

describe('shape contacts never fold skin (T-2549)', () => {
  const capsule: Rig3DColliderShape = { kind: 'capsule', radiusMm: 22, halfLengthMm: 45 };

  it('a side squeeze on an overhanging mound turns no triangle over, at its lower outer edge either', () => {
    // Upright capsule beside the mound, 25–45 mm into it, just clear of the wall, at mid height and low.
    for (const [x, y, z] of [
      [60 + 22 - 35, -10, 23],
      [60 + 22 - 45, -25, 24],
      [60 + 22 - 40, -40, 23],
    ] as const) {
      const r = pressMound(capsule, new THREE.Vector3(x, y, z));
      expect(r.movedMm).toBeGreaterThan(5);
      expect(r.turned).toBe(0);
      expect(r.quality.folded).toBe(0);
      expect(r.leftDepthMm).toBeLessThan(0.35 * r.restDepthMm);
    }
  });

  it('a sphere pushed up under the mound lifts it without a fold at the wall', () => {
    const r = pressMound({ kind: 'sphere', radiusMm: 25 }, new THREE.Vector3(0, -75, 18));
    expect(r.movedMm).toBeGreaterThan(5);
    expect(r.turned).toBe(0);
    expect(r.quality.folded).toBe(0);
  });

  it('a flat press straight on still follows the solid (the smoothing does not undo the contact)', () => {
    const r = pressMound(
      { kind: 'box', radiusMm: 4, halfExtentsMm: [80, 30, 80] },
      new THREE.Vector3(0, -20, 42 + 30 - 12),
      new THREE.Vector3(0, 0, 1),
    );
    expect(r.restDepthMm).toBeGreaterThan(8);
    // Most of the depth is taken out: the skin lies on the solid, give or take the soft edge.
    expect(r.leftDepthMm).toBeLessThan(0.25 * r.restDepthMm);
    expect(r.turned).toBe(0);
  });
});

describe('Lab side squeeze stays clear of the arms (T-2549)', () => {
  it('steps the capsules forward until they clear both upper arms, and still squeezes', () => {
    const rig = buildProceduralAnimeRig(adultPalette(28), render);
    try {
      rig.update(1 / 60, 0);
      rig.root.updateMatrixWorld(true);
      const l = siteOnBone(rig.root, rig.resolveSkinSite!('chestL')!, 'chest')!;
      const r = siteOnBone(rig.root, rig.resolveSkinSite!('chestR')!, 'chest')!;
      const arms = boneAvoidSegments(
        rig.root,
        [
          ['lUpperArm', 'lForearm'],
          ['rUpperArm', 'rForearm'],
        ],
        48,
      );
      expect(arms).toHaveLength(2);
      const gap = (list: ReturnType<typeof sidePressColliders>) =>
        Math.min(
          ...list.flatMap((c) => {
            const centre = new THREE.Vector3();
            const q = new THREE.Quaternion();
            c.matrixWorld.decompose(centre, q, new THREE.Vector3());
            const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
            const h = (c.shape.halfLengthMm ?? 0) / 1000;
            const p0 = centre.clone().addScaledVector(up, -h);
            const p1 = centre.clone().addScaledVector(up, h);
            return arms.map((s) => segmentDistance(p0, p1, s.a, s.b) * 1000 - c.shape.radiusMm - s.radiusMm);
          }),
        );
      // A full chest reaches far to the side (Lab reach ~130 mm): placed plainly, the capsules run into the arms.
      const plain = sidePressColliders(l, r, 45, 130, 22);
      const clear = sidePressColliders(l, r, 45, 130, 22, arms);
      expect(gap(plain)).toBeLessThan(0);
      expect(gap(clear)).toBeGreaterThanOrEqual(2.9);
      // Where nothing is in the way, nothing moves.
      expect(sidePressColliders(l, r, 45, 70, 22, arms)[0]!.matrixWorld.equals(sidePressColliders(l, r, 45, 70, 22)[0]!.matrixWorld)).toBe(true);
      // Still beside the chest: each capsule stays within reach of its site.
      for (const [c, s] of [
        [clear[0]!, l],
        [clear[1]!, r],
      ] as const) {
        const centre = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld);
        expect(centre.distanceTo(s.worldPoint) * 1000).toBeLessThan(170);
      }
    } finally {
      rig.dispose();
    }
  });
});
