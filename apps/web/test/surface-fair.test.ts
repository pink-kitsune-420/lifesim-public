import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { fairRegionCreases, regionRefineTest, type Rig3DSurfaceFootprint, type Rig3DSurfaceRegionSpec } from '../src/lib/rig3d/surface-regions';

// T-2550: rest-skin creases (a mound meeting the wall under it) are refined and faired by regions that opt in.

const fp: Rig3DSurfaceFootprint = {
  frame: {
    origin: new THREE.Vector3(0, 0, 0),
    normal: new THREE.Vector3(0, 0, 1),
    u: new THREE.Vector3(1, 0, 0),
    v: new THREE.Vector3(0, 1, 0),
  },
  radiusMm: { u: 40, v: 40, depth: 40 },
};

/** A 2 mm grid over ±48 mm with a straight crease along y = 0: flat below, rising at 0.6 (31°) above. */
function creasedGrid() {
  const n = 49;
  const P: number[] = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i - 24) * 0.002;
      const y = (j - 24) * 0.002;
      P.push(x, y, Math.max(0, 0.6 * y));
    }
  const index: number[] = [];
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
  const canon = Array.from({ length: n * n }, (_, i) => i);
  const verts = canon.filter((i) => Math.hypot(P[i * 3]!, P[i * 3 + 1]!) < 0.04);
  return { P: Float32Array.from(P), index, canon, verts };
}

/** Largest angle (degrees) between neighbouring triangles whose corners all lie within `rMm` of the centre. */
function maxDihedral(P: ArrayLike<number>, index: number[], rMm: number): number {
  const normal = (t: number) => {
    const [a, b, c] = [index[t * 3]! * 3, index[t * 3 + 1]! * 3, index[t * 3 + 2]! * 3];
    const e1 = new THREE.Vector3(P[b]! - P[a]!, P[b + 1]! - P[a + 1]!, P[b + 2]! - P[a + 2]!);
    const e2 = new THREE.Vector3(P[c]! - P[a]!, P[c + 1]! - P[a + 1]!, P[c + 2]! - P[a + 2]!);
    return e1.cross(e2).normalize();
  };
  const inside = (v: number) => Math.hypot(P[v * 3]!, P[v * 3 + 1]!) < rMm / 1000;
  const edges = new Map<string, number>();
  let worst = 0;
  for (let t = 0; t < index.length / 3; t++) {
    if (![0, 1, 2].every((k) => inside(index[t * 3 + k]!))) continue;
    for (let k = 0; k < 3; k++) {
      const a = index[t * 3 + k]!;
      const b = index[t * 3 + ((k + 1) % 3)]!;
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      const o = edges.get(key);
      if (o === undefined) edges.set(key, t);
      else worst = Math.max(worst, (normal(t).angleTo(normal(o)) * 180) / Math.PI);
    }
  }
  return worst;
}

describe('fairRegionCreases (T-2550)', () => {
  it('rounds a 31° crease into a soft roll and leaves the footprint rim where it was', () => {
    const g = creasedGrid();
    const before = maxDihedral(g.P, g.index, 20);
    const rest = Float32Array.from(g.P);
    const moved = fairRegionCreases(g.P, g.index, g.canon, fp, g.verts, 12, 20);
    expect(before).toBeGreaterThan(30);
    expect(moved.length).toBeGreaterThan(0);
    expect(maxDihedral(g.P, g.index, 20)).toBeLessThan(before * 0.6);
    // Vertices at the footprint rim (r ≥ 0.95) and outside it do not move.
    for (let i = 0; i < rest.length / 3; i++) {
      if (Math.hypot(rest[i * 3]!, rest[i * 3 + 1]!) < 0.038) continue;
      expect([g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]]).toEqual([rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]]);
    }
    // Along the normals only: sideways (x, along the crease line) moves are small next to the rounding itself.
    let lift = 0;
    let slide = 0;
    for (let i = 0; i < rest.length / 3; i++) {
      lift = Math.max(lift, Math.hypot(g.P[i * 3 + 1]! - rest[i * 3 + 1]!, g.P[i * 3 + 2]! - rest[i * 3 + 2]!));
      slide = Math.max(slide, Math.abs(g.P[i * 3]! - rest[i * 3]!));
    }
    expect(lift).toBeGreaterThan(0.0003);
    expect(slide).toBeLessThan(lift * 0.05);
  });

  it('leaves creases below the angle, and places its weight turns off, alone', () => {
    const g = creasedGrid();
    const rest = Float32Array.from(g.P);
    expect(fairRegionCreases(g.P, g.index, g.canon, fp, g.verts, 45, 20)).toEqual([]);
    expect(fairRegionCreases(g.P, g.index, g.canon, fp, g.verts, 12, 20, () => 0)).toEqual([]);
    expect(Array.from(g.P)).toEqual(Array.from(rest));
    // Weighted to the crease and below (v < 2 mm): the upper slope keeps its shape.
    const half = fairRegionCreases(g.P, g.index, g.canon, fp, g.verts, 12, 20, (_u, v) => (v < 2 ? 1 : 0));
    expect(half.length).toBeGreaterThan(0);
    for (let i = 0; i < rest.length / 3; i++)
      if (rest[i * 3 + 1]! >= 0.0019) expect([g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]]).toEqual([rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]]);
    expect(half.some((i) => g.P[i * 3 + 2] !== rest[i * 3 + 2])).toBe(true);
  });

  it('leaves creases along edges longer than fairMaxEdgeMm, and widens with more rings', () => {
    const g = creasedGrid();
    expect(fairRegionCreases(g.P, g.index, g.canon, fp, g.verts, 12, 20, undefined, 2, 1.5)).toEqual([]);
    const narrow = fairRegionCreases(creasedGrid().P, g.index, g.canon, fp, g.verts, 12, 20, undefined, 1);
    const wide = fairRegionCreases(creasedGrid().P, g.index, g.canon, fp, g.verts, 12, 20, undefined, 4);
    expect(wide.length).toBeGreaterThan(narrow.length);
  });

  it('is deterministic', () => {
    const a = creasedGrid();
    const b = creasedGrid();
    fairRegionCreases(a.P, a.index, a.canon, fp, a.verts, 12, 6);
    fairRegionCreases(b.P, b.index, b.canon, fp, b.verts, 12, 6);
    expect(Array.from(a.P)).toEqual(Array.from(b.P));
  });
});

describe('refineBendDeg (T-2550)', () => {
  const spec = (over: Partial<Rig3DSurfaceRegionSpec>) =>
    ({ id: 'test.bend', anchor: 'chestL', radiusMm: fp.radiusMm, refine: 'adaptive', ...over }) as Rig3DSurfaceRegionSpec;
  const P = [0, 0, 0, 0.01, 0, 0, 0, 0.01, 0];
  const flatN = [0, 0, 1, 0, 0, 1, 0, 0, 1];
  // The third corner's normal leans 20° away: the skin bends across the triangle.
  const s = Math.sin((20 * Math.PI) / 180);
  const bentN = [0, 0, 1, 0, 0, 1, 0, s, Math.cos((20 * Math.PI) / 180)];

  it('splits a triangle whose corner normals spread past the angle, and only then', () => {
    const bent = regionRefineTest(spec({ refineBendDeg: 10 }), fp, { normals: () => bentN })!;
    const flat = regionRefineTest(spec({ refineBendDeg: 10 }), fp, { normals: () => flatN })!;
    const loose = regionRefineTest(spec({ refineBendDeg: 30 }), fp, { normals: () => bentN })!;
    expect(bent(P, 0, 1, 2)).toBe(true);
    expect(flat(P, 0, 1, 2)).toBe(false);
    expect(loose(P, 0, 1, 2)).toBe(false);
  });

  it('is off by default and follows fairWeight', () => {
    expect(regionRefineTest(spec({}), fp, { normals: () => bentN })!(P, 0, 1, 2)).toBe(false);
    expect(regionRefineTest(spec({ refineBendDeg: 10, fairWeight: () => 0 }), fp, { normals: () => bentN })!(P, 0, 1, 2)).toBe(false);
  });
});
