import { describe, it, expect } from 'vitest';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { alignSleeveQuads } from '../src/lib/rig3d/garment-support';
import { inspectMeshQuality } from '../src/lib/rig3d/mesh-quality';
import { foldProbe, type FoldMarker } from '../../../scripts/rig-fold-probe.mjs';
import { runFixture } from '../../../scripts/rig-audit-fixture.mjs';
import { bandProbe } from '../../../scripts/rig-band-probe.mjs';

describe('posed panels and their supporting skin', () => {
  it('rotates only matched sleeve quads and leaves open edges and split seams untouched', () => {
    const labels = [1666, 1632, 1631, 1668, 1666, 8338, 8304, 8340, 8303];
    const joined = [2, 0, 1, 1, 0, 3, 5, 6, 7, 8, 6, 5];
    alignSleeveQuads(labels, joined);
    expect(joined).toEqual([2, 3, 1, 3, 2, 0, 7, 8, 6, 8, 7, 5]);
    for (const faces of [joined, [0, 1, 2], [0, 1, 2, 1, 4, 3], [0, 1, 2, 0, 1, 3]]) {
      const initial = faces.slice();
      alignSleeveQuads(labels, faces);
      expect(faces).toEqual(initial);
    }
  });
  it('uses the existing orientation and quality cutoffs and preserves triangle indices', () => {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0.001, 0], 3));
    geo.setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    geo.setIndex([0, 1, 2, 0, 2, 1, 0, 1, 3, 1, 1, 2]);
    const observed: Array<[number, number, number | null, number]> = [];
    const opts = { triangleRange: { start: 1, count: 3 } };
    const result = inspectMeshQuality(geo, {
      ...opts,
      visitFace(...args) {
        observed.push(args);
      },
    });
    expect(result).toEqual(inspectMeshQuality(geo, opts));
    expect(result.folded).toBe(1);
    expect(result.slivers).toBe(2);
    expect(observed.map(([t, , alignment]) => [t, alignment])).toEqual([
      [1, -1],
      [2, 1],
      [3, null],
    ]);
    expect(observed[0]![3]).toBeCloseTo(500000);
    expect(observed[1]![1]).toBeLessThan(0.06);
    geo.dispose();
  });

  it.each([
    ['mixed', 'sit-couch-relax', 34, 1, 'lower'],
    ['mixed', 'walk', 15, 1, 'lower'],
    ['compact', 'squat-deep', 34, 1, 'feet'],
    ['long', 'squat-deep', 12, 1, 'lower'],
    ['wide', 'squat-deep', 12, 1, 'upper'],
    ['fit', 'walk', 6, 1, 'upper'],
    ['arms', 'reaching', 12, 2, 'upper'],
    ['fit', 'reaching', 16, 2, 'upper'],
  ] as const)('keeps %s clear in %s frame %i, cycle %i', (name, pose, step, cycle, band) => {
    let checked = 0;
    runFixture(
      name,
      (rig, skin) => {
        const sample = foldProbe(rig, skin);
        const hits = bandProbe(rig, skin, band === 'feet' ? 'feet' : band === 'upper');
        return (id, f, bind, c) => {
          if (c !== cycle || pose !== id || f !== step) return;
          const flags: FoldMarker[] = [];
          const panels = sample(bind, flags);
          expect(panels.groin!.triangles).toBeGreaterThan(100);
          expect(panels.torso_clothing!.triangles).toBeGreaterThan(1000);
          for (const [k, v] of Object.entries(panels)) {
            expect([v.folded, v.slivers, v.degenerate], k).toEqual([0, 0, 0]);
            expect(v.minAreaMm2).toBeGreaterThan(0);
          }
          expect(flags).toEqual([]);
          const { skin: body, cloth, mixed } = hits(false).counts;
          expect([body, cloth, mixed]).toEqual([0, 0, 0]);
          checked++;
        };
      },
      { cycles: cycle, everyFrame: true },
    );
    expect(checked).toBe(1);
  });
});
