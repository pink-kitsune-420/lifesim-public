import { describe, it, expect } from 'vitest';
import { PlaneGeometry, Vector3 } from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { createSkinContactSystem, evaluateUniversalHuman, resolveStyleProfile } from '../src/lib/rig3d';
import { bodyMorphDirection, computeSmoothNormals } from '../src/lib/rig3d/universal-human-data';
import { fitRegion, garmentSupport } from '../src/lib/rig3d/garment-support';

const render = resolveArtStyle('soft-anime-cel').render;
const match = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  expect(a.length).toBe(b.length);
  let err = 0;
  for (let i = 0; i < a.length; i++) err = Math.max(err, Math.abs(a[i]! - b[i]!));
  expect(err).toBe(0);
};

describe('regional fitting during live edits', () => {
  it('reproduces the full support surface and every normal when switching fields', () => {
    const body = evaluateUniversalHuman(
      rigPaletteFromVisualSpec({ chestContourPct: '18', legLenPct: '91', heightPct: '87' }, { age: 32 }),
      render,
      resolveStyleProfile(render),
    );
    const preview = { ...body, bodyPos: body.bodyPos.slice(), bodyNormals: body.bodyNormals.slice() };
    const scratch = new Float32Array(body.bodyPos.length);
    const cup = ['breast_cup', 'chest_compression'],
      all = [...cup, 'rib_width', 'rib_depth', 'abdominal', 'belly_softness', 'pectoral'];
    const original = garmentSupport(body);
    const indices = body.asset.allTris;
    for (const [k, targets] of [cup, all, cup, all].entries()) {
      const plan = fitRegion(body.asset, targets);
      expect(plan.skinFaces.length).toBeLessThan(indices.length / 2);
      expect(plan.outside.length).toBeGreaterThan(100);
      const pos = preview.bodyPos;
      pos.set(body.bodyPos);
      for (const [i, name] of targets.entries()) {
        const delta = bodyMorphDirection(body, name)!;
        const weight = Math.sin(14 + k + i) * 0.27;
        for (let j = 0; j < pos.length; j++) pos[j]! += weight * delta[j]!;
      }
      computeSmoothNormals(pos, plan.skinFaces, preview.bodyNormals, { rows: plan.skinRows, baseline: body.bodyNormals, scratch });
      const whole = { ...preview, bodyNormals: body.bodyNormals.slice() };
      computeSmoothNormals(pos, indices, whole.bodyNormals);
      match(preview.bodyNormals, whole.bodyNormals);
      const local = garmentSupport(preview, { region: plan, rest: body }),
        ref = garmentSupport(whole);
      expect(garmentSupport(preview)).toBe(local);
      match(local.normal, ref.normal);
      match(local.base, ref.base);
    }
    expect(garmentSupport(body)).toBe(original);
    match(original.base, garmentSupport({ ...body }).base);
  });
  it.each([true, false])('uses the final shape for the first press and recovery after repeated edits (snap first %s)', (snap) => {
    const create = () => {
      const geometry = new PlaneGeometry(0.16, 0.16, 16, 16),
        p = geometry.attributes.position!;
      const initial = Float32Array.from(p.array),
        rest = initial.slice(),
        normal = Float32Array.from(geometry.attributes.normal!.array);
      const system = createSkinContactSystem({
        geometry,
        staticPositions: () => rest,
        staticNormals: () => normal,
        weldIds: () => Uint32Array.from({ length: p.count }, (_, i) => i),
      });
      system.rebuild();
      function change(amount: number, fresh = false) {
        for (let i = 0; i < p.count; i++) {
          rest[3 * i] = initial[3 * i]! * (1 + amount * 0.4) + 0.32 * amount;
          rest[3 * i + 1] = initial[3 * i + 1]! * (1 - amount * 0.2);
        }
        p.array.set(rest);
        geometry.attributes.normal!.array.set(normal);
        if (fresh) system.rebuild();
        else system.staticChanged();
      }
      return { geometry, system, rest, change };
    };
    const a = create(),
      b = create(),
      origin = new Vector3(),
      target = new Vector3(0.32, 0, 0);
    try {
      expect(a.system.snapToSkin(origin, 0.001)).toBeTruthy();
      for (let i = 1; i <= 20; i++) {
        a.change(i / 20);
        a.system.update(1 / 60);
      }
      b.change(1, true);
      if (snap) {
        expect(a.system.snapToSkin(origin, 0.001)).toBeNull();
        expect(a.system.snapToSkin(target, 0.001)).toEqual(b.system.snapToSkin(target, 0.001));
      }
      for (const { system } of [a, b])
        expect(
          system.add({
            id: 'pad',
            space: 'model',
            mode: 'press',
            worldPoint: target,
            normal: new Vector3(0, 0, 1),
            radiusMm: 24,
            depthMm: 6,
            recoverySec: 0.15,
          }),
        ).toBe(true);
      for (let i = 0; i < 20; i++) {
        if (i === 7) {
          a.system.remove('pad');
          b.system.remove('pad');
        }
        for (const { system } of [a, b]) system.update(1 / 60);
        if (i === 3) expect(a.system.touchedCount()).toBeGreaterThan(4);
        for (const key of ['position', 'normal', 'skinStretch']) match(a.geometry.getAttribute(key).array, b.geometry.getAttribute(key).array);
      }
      expect(a.system.touchedCount()).toBe(0);
      match(a.geometry.attributes.position!.array, a.rest);
    } finally {
      for (const { system, geometry } of [a, b]) {
        system.dispose();
        geometry.dispose();
      }
    }
  });
});
