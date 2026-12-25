import { describe, expect, it } from 'vitest';
import type { Stain } from '@lifesim/bundled';
import { sideAhead, splotchesOf, Stains3D, type ShownStain } from '../src/lib/world/stain-shapes';

const stain = (o: Partial<Stain>): Stain => ({ n: 3, liquid: 'blood', place: 'p', room: null, at: 0, x: 2, z: 5, r: 0.3, shape: 'spray', ...o });
const wall = { minX: 3, maxX: 3.2, minZ: 0, maxZ: 10, heightM: 3, baseM: 0 };

describe('the shape of a mark', () => {
  it('is the same every time, and stays near where it fell', () => {
    for (const shape of ['drops', 'pool', 'spray'] as const) {
      const s = stain({ shape, dir: 1 });
      expect(splotchesOf(s)).toEqual(splotchesOf({ ...s }));
      for (const { pts } of splotchesOf(s)) for (const p of pts) expect(Math.hypot(p.x - 2, p.z - 5)).toBeLessThan(1.3);
    }
  });

  it('goes the way it was thrown', () => {
    const pts = splotchesOf(stain({ dir: 0 })).flatMap((s) => s.pts);
    expect(pts.reduce((n, p) => n + p.x, 0) / pts.length).toBeGreaterThan(2.2);
  });

  it('lies flat on a wall, above the floor', () => {
    const list = splotchesOf(stain({ y: 0.4, face: '-x', x: 3 }));
    for (const { pts, on } of list) {
      expect(on).toBe('-x');
      for (const p of pts) {
        expect(p.x).toBeCloseTo(2.988);
        expect(p.y).toBeGreaterThan(0);
      }
    }
  });
});

describe('what a spray hits', () => {
  const from = { x: 2, y: 1.2, z: 5 };
  it('is the first side in its way', () => {
    expect(sideAhead([wall], null, from, 0, 2.6)).toMatchObject({ x: 3, face: '-x' });
    expect(sideAhead([wall], null, from, Math.PI, 2.6)).toBeNull();
    expect(sideAhead([{ ...wall, heightM: 0.9 }], null, from, 0, 2.6)).toBeNull();
    expect(sideAhead([{ ...wall, minX: 6, maxX: 7 }], null, from, 0, 2.6)).toBeNull();
  });
  it('is the wall of the room from the inside', () => {
    const room = { minX: 0, maxX: 4, minZ: 0, maxZ: 6 };
    expect(sideAhead([], room, from, Math.PI / 2, 2.6)).toMatchObject({ face: '-z' });
    expect(sideAhead([], room, from, Math.PI / 2, 2.6)!.z).toBeCloseTo(6);
  });
});

it('makes the mesh again only when the marks change', () => {
  const mesh = new Stains3D();
  const s = stain({ shape: 'pool' });
  const shown: ShownStain[] = [{ n: 1, x: s.x, z: s.z, r: s.r, c: '#9c1c28', a: 0.9, list: splotchesOf(s) }];
  mesh.update(shown, () => 1);
  const { geometry } = mesh.mesh;
  mesh.update(shown, () => 1);
  expect(mesh.mesh.geometry).toBe(geometry);
  expect(geometry.getAttribute('position').getY(0)).toBeGreaterThan(1);
  mesh.update([], () => 1);
  expect(mesh.mesh.visible).toBe(false);
});

it('faces whoever can see it, on the floor and on every side of a wall', () => {
  for (const face of [undefined, 'x', '-x', 'z', '-z'] as const) {
    const mesh = new Stains3D();
    const s = stain({ shape: 'spray', ...(face ? { y: 1, face } : {}) });
    mesh.update([{ n: 1, x: s.x, z: s.z, r: s.r, on: face, c: '#9c1c28', a: 1, list: splotchesOf(s) }], () => 0);
    const g = mesh.mesh.geometry.toNonIndexed();
    const at = g.getAttribute('position');
    const normal = g.getAttribute('normal');
    const v = (i: number) => [at.getX(i), at.getY(i), at.getZ(i)] as const;
    let seen = 0;
    for (let i = 0; i < at.count; i += 3) {
      const [a, b, c] = [v(i), v(i + 1), v(i + 2)];
      const [u, w] = [b.map((n, k) => n - a[k]!), c.map((n, k) => n - a[k]!)] as [number[], number[]];
      const cross = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
      seen += cross[0]! * normal.getX(i) + cross[1]! * normal.getY(i) + cross[2]! * normal.getZ(i);
    }
    expect(seen).toBeGreaterThan(0);
  }
});
