// T-2554: computeGeometryBounds gives exactly Three's bounding box and sphere, morph targets included.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { computeGeometryBounds } from '../src/lib/rig3d/geometry-bounds';

function geometry(relative: boolean, seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const geo = new THREE.SphereGeometry(0.3, 24, 16);
  geo.translate(0.1, 1.2, -0.05);
  const n = geo.getAttribute('position').count;
  const morphs: THREE.BufferAttribute[] = [];
  for (let k = 0; k < 4; k++) {
    const a = new Float32Array(n * 3);
    // Localized like a corrective: most deltas are zero.
    for (let i = 0; i < n; i++) if (i % (k + 3) === 0) for (let c = 0; c < 3; c++) a[i * 3 + c] = rnd() * 0.05;
    if (!relative) for (let i = 0; i < n * 3; i++) a[i] += (geo.getAttribute('position').array as Float32Array)[i]!;
    morphs.push(new THREE.BufferAttribute(a, 3));
  }
  geo.morphAttributes.position = morphs;
  geo.morphTargetsRelative = relative;
  return geo;
}

describe('computeGeometryBounds', () => {
  for (const relative of [true, false]) {
    it(`matches Three exactly (${relative ? 'relative' : 'absolute'} morphs), also after an edit`, () => {
      const a = geometry(relative, 7);
      const b = geometry(relative, 7);
      a.computeBoundingBox();
      a.computeBoundingSphere();
      computeGeometryBounds(b);
      expect(b.boundingBox!.min.toArray()).toEqual(a.boundingBox!.min.toArray());
      expect(b.boundingBox!.max.toArray()).toEqual(a.boundingBox!.max.toArray());
      expect(b.boundingSphere!.center.toArray()).toEqual(a.boundingSphere!.center.toArray());
      expect(b.boundingSphere!.radius).toBe(a.boundingSphere!.radius);
      // Move the base and one morph target (cached morph boxes follow the attribute version).
      for (const g of [a, b]) {
        const p = g.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 1.3 + 0.02);
        const m = g.morphAttributes.position![1] as THREE.BufferAttribute;
        m.setX(5, m.getX(5) + 0.4);
        m.needsUpdate = true;
      }
      a.computeBoundingBox();
      a.computeBoundingSphere();
      computeGeometryBounds(b);
      expect(b.boundingBox!.min.toArray()).toEqual(a.boundingBox!.min.toArray());
      expect(b.boundingBox!.max.toArray()).toEqual(a.boundingBox!.max.toArray());
      expect(b.boundingSphere!.center.toArray()).toEqual(a.boundingSphere!.center.toArray());
      expect(b.boundingSphere!.radius).toBe(a.boundingSphere!.radius);
    });
  }
});
