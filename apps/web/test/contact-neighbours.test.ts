import { PlaneGeometry, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { createSkinContactSystem } from '../src/lib/rig3d';

// A small grid with a masked half. First contacts can arrive in any order.
// Comparing complete buffers catches an edge visited twice or out of order.
function surface() {
  const geometry = new PlaneGeometry(0.18, 0.18, 36, 36);
  const p = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal');
  const original = Float32Array.from(p.array),
    points = original.slice(),
    normals = Float32Array.from(normal.array);
  const faces = Array.from(geometry.index!.array);
  const masked = new Uint32Array(faces.length / 2);
  const weld = Uint32Array.from({ length: p.count }, (_, i) => i);
  const field = createSkinContactSystem({
    geometry,
    coveredTriangles: masked,
    staticPositions: () => points,
    staticNormals: () => normals,
    weldIds: () => weld,
  });
  const step = (n: number) => {
    for (let t = 0; t < n; t++) field.update(1 / 60);
  };
  function connect(other: boolean) {
    const all = faces.slice();
    if (other)
      for (let i = 0; i < all.length; i += 6) {
        const a = all[i]!,
          b = all[i + 1]!,
          d = all[i + 2]!,
          c = all[i + 4]!;
        all.splice(i, 6, a, b, c, a, c, d);
      }
    geometry.setIndex(all.slice(0, masked.length));
    masked.set(all.slice(masked.length));
    field.rebuild();
  }
  const refit = (wide: number) => {
    for (let i = 0; i < points.length; i += 3) points[i] = original[i]! * wide;
    p.array.set(points);
    normal.array.set(normals);
    field.staticChanged();
  };
  function press(x: number, y: number, r = 22) {
    expect(
      field.add({
        id: 'pad',
        mode: 'press',
        space: 'model',
        worldPoint: new Vector3(x, y, 0),
        normal: new Vector3(0, 0, 1),
        radiusMm: r,
        depthMm: 8,
        pullVector: new Vector3(3, -2, 0),
      }),
    ).toBe(true);
    step(7);
    expect(field.touchedCount()).toBeGreaterThan(10);
    const stretch = geometry.getAttribute('skinStretch');
    expect(stretch.array.some((x) => x > 0)).toBe(true);
    return [p, normal, stretch].map((a) => Float32Array.from(a.array));
  }
  const release = () => {
    expect(field.remove('pad')).toBe(true);
    step(28);
    expect(field.touchedCount()).toBe(0);
    expect(p.array).toEqual(points);
    expect(normal.array).toEqual(normals);
  };
  connect(false);
  return {
    press,
    refit,
    connect,
    release,
    mutate() {
      geometry.index!.array.fill(0);
      masked.fill(0);
      weld.fill(0);
    },
    dispose() {
      field.dispose();
      geometry.dispose();
    },
  };
}

it('keeps local strain and normals independent of contact order through growth and refits', () => {
  const a = surface(),
    b = surface();
  try {
    for (const target of [a, b]) {
      target.press(target === a ? -0.04 : 0.04, target === a ? 0.04 : -0.04);
      target.release();
    }
    for (const scale of [1, 0.82, 1.24]) {
      a.refit(scale);
      b.refit(scale);
      expect(a.press(0.01, -0.01, 39)).toEqual(b.press(0.01, -0.01, 39));
      a.release();
      b.release();
    }
  } finally {
    a.dispose();
    b.dispose();
  }
});

it('captures both sets of triangles and seam ids before a late first touch, including a same-size rewire', () => {
  const a = surface(),
    b = surface();
  try {
    const old = a.press(0.016, -0.042);
    a.release();
    a.connect(true);
    b.connect(true);
    b.mutate();
    const newCut = a.press(0.016, -0.042);
    expect(newCut).not.toEqual(old);
    expect(b.press(0.016, -0.042)).toEqual(newCut);
  } finally {
    a.dispose();
    b.dispose();
  }
});
