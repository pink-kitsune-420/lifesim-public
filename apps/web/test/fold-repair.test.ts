import { BufferGeometry, Float32BufferAttribute } from 'three';
import { updateDynamicNormals } from '../src/lib/rig3d/dynamic-normals';
import { describe, expect, it } from 'vitest';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { repairFoldedFaces } from '../src/lib/rig3d/fold-repair';
import { buildProceduralAnimeRig, registerRig3DAttachmentHook, unregisterRig3DAttachmentHook } from '../src/lib/rig3d';
import { render, useAdultEdition } from './port-test-utils';

useAdultEdition('test.rig.bounds');
describe('rig bounds', () => {
  it('raises low aspect quality without moving the root or splitting its seam', () => {
    const weld = [0, 1, 2, 2];
    const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
    const index = [0, 1, 2],
      p = [0, 0, 0, 0.01, 0, 0, 0.005, 0.00001, 0, 0.005, 0.00001, 0];
    const original = p.slice();
    const dirty: number[] = [];
    const solve = (quality?: number) =>
      repairFoldedFaces(
        p,
        index,
        normals,
        (d) => dirty.push(...d),
        weld,
        (i, g) => {
          if (i < 2) g.set(0, 0, 0);
        },
        undefined,
        quality,
      );
    solve();
    solve(-1);
    solve(Number.NaN);
    solve(Number.POSITIVE_INFINITY);
    expect(p).toEqual(original);
    expect(dirty).toHaveLength(0);
    solve(0.067);
    expect(p.slice(0, 6)).toEqual(original.slice(0, 6));
    expect(p.slice(6, 9)).toEqual(p.slice(9, 12));
    const h = p[7]!;
    const area2 = 0.01 * h,
      sum = 0.01 ** 2 + 2 * (0.005 ** 2 + h * h);
    expect((2 * Math.sqrt(3) * area2) / sum).toBeGreaterThanOrEqual(0.067);
    expect(h).toBeLessThan(0.0005);
    expect(dirty.slice(0, 4)).toEqual([0, 0, 1, 1]);
    const fixed = p.slice();
    solve(0.067);
    expect(p).toEqual(fixed);
  });
  it('leaves fully pinned faces and disconnected neighbours unchanged', () => {
    const p = new Float32Array([0, 0, 0, 0.01, 0, 0, 0.006, 0.00001, 0, 0, 0, 1, 0.01, 0, 1, 0, 0.01, 1]);
    const original = p.slice();
    const normals = new Float32Array(Array.from({ length: 18 }, (_, i) => (i % 3 === 2 ? 1 : 0)));
    let calls = 0;
    repairFoldedFaces(
      p,
      [0, 1, 2, 3, 4, 5],
      normals,
      () => calls++,
      [0, 1, 2, 3, 4, 5],
      (i, g) => {
        if (i < 3) g.set(0, 0, 0);
      },
      undefined,
      0.1,
    );
    expect(calls).toBe(0);
    expect(p).toEqual(original);
  });

  it('weights tapered neighbours by the square root of area only when requested', () => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 4], 3));
    g.setAttribute('normal', new Float32BufferAttribute(new Float32Array(12), 3));
    g.setIndex([0, 1, 2, 0, 3, 1, 0, 0, 0]);
    const n = g.getAttribute('normal');
    updateDynamicNormals(g);
    expect(n.getY(0) / n.getZ(0)).toBeCloseTo(4, 6);
    const before = n.array.slice();
    updateDynamicNormals(g, 'sqrt-area');
    expect(n.getY(0) / n.getZ(0)).toBeCloseTo(2, 6);
    expect(Math.hypot(n.getX(0), n.getY(0), n.getZ(0))).toBeCloseTo(1, 6);
    updateDynamicNormals(g);
    expect(n.array).toEqual(before);
    g.dispose();
  });

  it('keeps an upright triangle fixed and repairs a reversed sliver without splitting a UV seam', () => {
    const p = [0, 0, 0, 0.01, 0, 0, 0.005, -0.0001, 0, 0.005, -0.0001, 0];
    const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
    const weld = [0, 1, 2, 2];
    const dirty: number[] = [];
    repairFoldedFaces(p, [0, 1, 2], normals, (d) => dirty.push(...d), weld);
    expect(dirty).toEqual([1, 1, 1, 1]);
    expect(p.slice(6, 9)).toEqual(p.slice(9));
    expect(p[7]).toBeGreaterThan(p[1]!);
    const repaired = p.slice();
    repairFoldedFaces(
      p,
      [0, 1, 2],
      normals,
      () => {
        throw Error('changed valid triangle');
      },
      weld,
    );
    expect(p).toEqual(repaired);
  });
  it('does not use a display default to authorize an unknown actor', () => {
    const id = 'test.known.actor';
    let mounts = 0;
    registerRig3DAttachmentHook({
      id,
      label: 'fixture',
      adultOnly: true,
      mount() {
        mounts++;
      },
    });
    try {
      for (const age of [undefined, NaN, Infinity, 17, 18]) {
        const palette = rigPaletteFromVisualSpec({}, { age, dressState: 'uncensored' });
        expect(palette.dressState).toBe(age === 18 ? 'uncensored' : 'basewear');
        const rig = buildProceduralAnimeRig(palette, render);
        rig.dispose();
        expect(mounts).toBe(age === 18 ? 1 : 0);
      }
    } finally {
      unregisterRig3DAttachmentHook(id);
    }
  });
});
