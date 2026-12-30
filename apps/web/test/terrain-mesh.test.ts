import { describe, expect, it } from 'vitest';
import { punchGroundOpenings, subtractGroundRects, type Rect2D } from '../src/lib/world/terrain-mesh';
import type { PropPart } from '../src/lib/world/prop-parts';

function area(rects: readonly Rect2D[]): number {
  return rects.reduce((sum, r) => sum + (r.x1 - r.x0) * (r.z1 - r.z0), 0);
}

describe('terrain-mesh ground opening geometry', () => {
  it('subtracts axis-aligned holes deterministically while conserving exact area', () => {
    const base: Rect2D = { x0: 0, z0: 0, x1: 20, z1: 20 };
    const holes: Rect2D[] = [
      { x0: 4, z0: 4, x1: 6, z1: 6 },
      { x0: 6, z0: 4, x1: 8, z1: 6 },
    ];
    const parts = subtractGroundRects(base, holes);
    expect(parts.length).toBeGreaterThan(0);
    expect(area(parts)).toBeCloseTo(400 - 8, 6);

    // No returned piece may overlap either hole.
    for (const p of parts) {
      for (const h of holes) {
        const overlapsX = p.x1 > h.x0 + 1e-6 && p.x0 < h.x1 - 1e-6;
        const overlapsZ = p.z1 > h.z0 + 1e-6 && p.z0 < h.z1 - 1e-6;
        expect(overlapsX && overlapsZ).toBe(false);
      }
    }
  });

  it('punches openings only out of overlapping flat ground slabs and leaves untouched parts intact', () => {
    const turf: PropPart = { s: 'box', x: 10, y: 0, z: 10, w: 20, h: 0.04, d: 20, c: '#5c8a46' };
    const bench: PropPart = { s: 'box', x: 10, y: 0.5, z: 10, w: 2, h: 0.8, d: 0.6, c: '#7a5230' };
    const untouched = punchGroundOpenings([turf, bench], []);
    expect(untouched).toEqual([turf, bench]);

    const cut = punchGroundOpenings([turf, bench], [{ x0: 8, z0: 8, x1: 10, z1: 10 }]);
    expect(cut.some((p) => p === bench)).toBe(true);
    const slabArea = cut.filter((p) => p !== bench).reduce((s, p) => s + p.w * p.d, 0);
    expect(slabArea).toBeCloseTo(400 - 4, 6);
  });
});
