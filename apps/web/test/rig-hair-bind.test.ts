import { expect, it } from 'vitest';
import { Bone, BufferGeometry, Float32BufferAttribute, MeshBasicMaterial, Skeleton, Vector3 } from 'three';
import { createSkullFitter } from '../src/lib/rig3d/hair-scalp';
import { hairBinding } from '../src/lib/rig3d/hair-motion';

it('matches a full support search at every sampled scalp direction', () => {
  const points = [0, 0.18, 0, 0.081, 0.089, 0.012, 0, 0.095, -0.101];
  for (let i = 0; i < 347; i++) {
    const u = i * 2.39996323,
      v = Math.acos(1 - (2 * (i + 0.5)) / 347);
    points.push(0.078 * Math.sin(v) * Math.cos(u), 0.068 + 0.11 * Math.cos(v), 0.096 * Math.sin(v) * Math.sin(u));
  }
  const skullSamples = new Float32Array(points);
  const fit = createSkullFitter({ origin: new Vector3(0, -0.058, 0), headH: 0.238, headRx: 0.081, headRz: 0.101, skullCenterZ: 0, skullSamples });
  const samples: Vector3[] = [];
  for (let i = 0; i < points.length; i += 3) {
    const v = new Vector3().fromArray(skullSamples, i).sub(fit.center).divide(fit.scale);
    samples.push(v);
  }
  let error = 0;
  for (let i = 0; i < 36; i++)
    for (let j = 0; j <= 20; j++) {
      const dir = new Vector3().setFromSphericalCoords(1, (j * Math.PI) / 20, (i * Math.PI) / 18);
      let support = 0.72;
      for (const p of samples) support = Math.max(support, dir.dot(p));
      const actual = dir.multiply(fit.scale);
      const distance = actual.length() * support;
      error = Math.max(error, Math.abs(fit.support(actual.add(fit.center)) - distance));
    }
  expect(error).toBeLessThan(1e-6);
});

it('uses rest transforms for hair binding and notices bone order and spine changes', () => {
  function rig(y = 1.16) {
    return new Skeleton(
      ['head', 'chest', 'spine', 'hips'].map((name, i) => {
        const b = new Bone();
        b.name = name;
        b.position.y = [1.53, 1.34, y, 0.92][i]!;
        b.updateMatrixWorld(true);
        return b;
      }),
    );
  }
  const a = rig(),
    b = rig(),
    tall = rig(1.2),
    reverse = new Skeleton([...b.bones].reverse());
  const g = new BufferGeometry(),
    mat = new MeshBasicMaterial();
  g.setAttribute('position', new Float32BufferAttribute([0, 0.08, 0, 0.05, -0.12, -0.14, 0, -0.4, -0.16], 3));
  try {
    const neutral = hairBinding(a, 0.175);
    expect(neutral.key).not.toBe('');
    expect(neutral.key).toBe(hairBinding(b, 0.175).key);
    expect(neutral.key).not.toBe(hairBinding(tall, 0.175).key);
    expect(neutral.key).not.toBe(hairBinding(reverse, 0.175).key);
    a.bones[0]!.rotation.x = 0.32;
    a.bones[0]!.position.y += 0.02;
    a.bones[0]!.updateMatrixWorld(true);
    const posed = hairBinding(a, 0.175);
    expect(posed.key).toBe(neutral.key);
    const mesh = posed.mesh(g, mat);
    a.bones[0]!.add(mesh);
    a.bones[0]!.updateMatrixWorld(true);
    const tip = mesh.getVertexPosition(2, new Vector3()).applyMatrix4(mesh.matrixWorld);
    expect(tip.distanceTo(new Vector3(0, 1.13, -0.16))).toBeLessThan(1e-6);
  } finally {
    g.dispose();
    mat.dispose();
    for (const s of [a, b, tall, reverse]) s.dispose();
  }
});
