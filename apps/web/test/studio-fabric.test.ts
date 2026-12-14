import { describe, it, expect } from 'vitest';
import * as T from 'three';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { BUILTIN_POSES, registerAnatomyExtension, unregisterAnatomyExtension, rigPaletteFromVisualSpec, isModApiCompatible } from '@lifesim/bundled';
import { buildProceduralAnimeRig, registerRig3DAttachmentHook, unregisterRig3DAttachmentHook } from '../src/lib/rig3d';
import { render } from './port-test-utils';

const make = (spec: Record<string, string> = {}) =>
  buildProceduralAnimeRig(
    rigPaletteFromVisualSpec(
      {
        topStyle: 'tee',
        bottomStyle: 'skirt',
        chestStyle: 'balanced',
        heightPct: '100',
        buildPct: '100',
        hipPct: '100',
        bodyFatPct: '24',
        muscleTonePct: '42',
        shoeStyle: 'sneakers',
        ...spec,
      },
      { age: 28, customAnatomy: { 'example.cape:mantle': 'worn' } },
    ),
    render,
  );
const part = (rig: ReturnType<typeof make>, name = 'skirt') => rig.root.getObjectByName(name) as T.SkinnedMesh;
const pos = (mesh: T.Mesh) => mesh.geometry.getAttribute('position').array;
function frames(r: ReturnType<typeof make>, n: number, step = 1 / 60, start = 0) {
  for (let i = 1; i <= n; i++) r.update(step, start + i * step);
}

describe('Secondary fabric', () => {
  it('anchors the waist, moves the hem, and restores all buffers without replacing geometry', () => {
    const rig = make(),
      mesh = part(rig),
      f = rig.fabric!,
      geo = mesh.geometry;
    const p = pos(mesh),
      rest = p.slice(),
      normal = geo.getAttribute('normal').array.slice();
    try {
      expect(f.count).toBe(1);
      expect(f.gust()).toBe(true);
      frames(rig, 29);
      expect(f.stats.panels[0]).toMatchObject({ particles: 128, layerSamples: 63 });
      expect(f.stats.panels[0]!.contacts).toBeGreaterThan(0);
      let pins = 0,
        free = 0;
      const used = [...new Set<number>(geo.index!.array)];
      const high = Math.max(...used.map((i) => rest[i * 3 + 1]!)),
        low = Math.min(...used.map((i) => rest[i * 3 + 1]!));
      for (const i of used) {
        if (rest[i * 3 + 1]! > high - (high - low) * 0.14) {
          expect(p.slice(i * 3, i * 3 + 3)).toEqual(rest.slice(i * 3, i * 3 + 3));
          pins++;
        }
        if (rest[i * 3 + 1]! < low + (high - low) * 0.25 && Math.abs(p[i * 3]! - rest[i * 3]!) > 0.01) free++;
      }
      expect(pins).toBeGreaterThan(10);
      expect(free).toBeGreaterThan(5);
      f.enable(false);
      expect(pos(mesh)).toBe(p);
      expect(p).toEqual(rest);
      expect(geo.getAttribute('normal').array).toEqual(normal);
      expect(f.gust()).toBe(false);
      frames(rig, 5);
      expect(p).toEqual(rest);
    } finally {
      rig.dispose();
    }
    expect(f.count).toBe(0);
    expect(f.gust()).toBe(false);
  });
  it('samples a fixed pose consistently at 30 and 60 Hz', () => {
    const r = make(),
      f = r.fabric!;
    try {
      r.update(1 / 60, 0);
      function sample(rate: number) {
        f.reset();
        f.gust(-1);
        for (let i = 0; i < rate / 2; i++) f.update(1 / rate);
        expect(f.stats.lastSteps).toBe(120 / rate);
        return pos(part(r)).slice();
      }
      const a = sample(30),
        b = sample(60);
      expect(a.every((n, i) => Math.abs(n - b[i]!) < 1e-6)).toBe(true);
    } finally {
      r.dispose();
    }
  });
  it('keeps the front clear of the fitted thighs before and during a gust', () => {
    const r = make(),
      mesh = part(r),
      skin = part(r, 'torso_skin');
    try {
      r.applyPose(BUILTIN_POSES['squat-stand']!);
      r.setAnimationState?.({ bodyLoop: 'idle' });
      const probe = () => {
        const ray = new T.Raycaster(),
          dir = new T.Vector3(0, 0, -1),
          pt = new T.Vector3();
        let checked = 0,
          clearance = Infinity;
        for (const i of new Set<number>(skin.geometry.index!.array)) {
          skin.getVertexPosition(i, pt);
          if (pt.z < 0.045 || pt.y < 0.52 || pt.y > 0.85 || Math.abs(pt.x) > 0.25) continue;
          const front = pt.z;
          pt.z = 0.7;
          ray.set(pt, dir);
          const hit = ray.intersectObject(mesh, false)[0];
          if (hit) {
            checked++;
            clearance = Math.min(clearance, hit.point.z - front);
          }
        }
        expect(checked).toBeGreaterThan(150);
        expect(clearance).toBeGreaterThan(0);
      };
      frames(r, 50);
      probe();
      r.fabric!.gust();
      frames(r, 33, 1 / 60, 50 / 60);
      probe();
    } finally {
      r.dispose();
    }
  });
  it('freezes during pause and clears stale displacement on seeks, refits and invalid steps', () => {
    const r = make(),
      f = r.fabric!,
      p = pos(part(r)),
      rest = p.slice();
    try {
      f.gust();
      frames(r, 14);
      const moving = p.slice();
      r.setPlayback?.({ paused: true });
      frames(r, 5, 1 / 60, 14 / 60);
      expect(p).toEqual(moving);
      r.update(1 / 60, 0.01);
      expect(p).toEqual(rest);
      r.setPlayback?.({ paused: false });
      r.update(0.02, 0.03);
      expect(p).not.toEqual(rest);
      expect(r.refitGarments!(42, 10)).toBe(true);
      expect(p).toEqual(rest);
      for (const dt of [1, -0.01, NaN, Infinity]) {
        f.update(1 / 60);
        f.update(dt);
        expect(p).toEqual(rest);
      }
    } finally {
      r.dispose();
    }
  });
  it('gives a manual pull sole ownership and keeps independent rigs isolated', () => {
    const r = make(),
      r2 = make(),
      m = part(r),
      a = pos(m),
      b = pos(part(r2)),
      base = b.slice();
    try {
      const cloth = r.garments!;
      frames(r, 3);
      expect(cloth.tug('lifesim.look.bottomLayer')).toBe(true);
      const hold = a.slice();
      r.fabric!.update(0.05, cloth.heldPanel);
      expect(a).toEqual(hold);
      cloth.pull(0.8, 0.3);
      cloth.update(0.04);
      expect(a).not.toEqual(hold);
      cloth.cancel();
      expect(a).toEqual(hold);
      expect(b).toEqual(base);
      r.root.position.x += 3;
      frames(r, 1, 1 / 60, 0.05);
      expect(a.every(Number.isFinite)).toBe(true);
      expect(r.fabric!.stats.panels[0]!.maxOffset).toBeLessThan(0.13);
    } finally {
      r.dispose();
      r2.dispose();
    }
  });
  it.each(['seated', 'dance', 'walk'] as const)('bounds motion during %s and fast turns', (bodyLoop) => {
    const r = make({ heightPct: '112', hipPct: '118', bodyFatPct: '37' });
    try {
      r.setAnimationState?.({ bodyLoop });
      r.fabric!.gust();
      for (let i = 0; i < 36; i++) {
        r.root.rotation.y = i * 0.18;
        r.update(1 / 30, i / 30);
        expect(pos(part(r)).every(Number.isFinite)).toBe(true);
        expect(part(r).geometry.getAttribute('normal').array.every(Number.isFinite)).toBe(true);
      }
    } finally {
      r.dispose();
    }
  });
  it('shares the solver with a back panel, separates overlapping layers and releases mod resources', () => {
    const id = 'example.cape';
    try {
      runInNewContext(readFileSync(new URL('../../../examples/body-mods/cape.js', import.meta.url), 'utf8'), {
        __LIFESIM_MOD_API__: { registerAnatomyExtension, registerRig3DAttachmentHook, isModApiCompatible },
      });
      const r = make(),
        m = part(r, id + '.mantle'),
        f = r.fabric!;
      try {
        expect(f.count).toBe(2);
        const rest = pos(m).slice();
        // Deliberately pass the inner panel, beyond the spine proxy.
        m.position.z = 0.015;
        frames(r, 1);
        expect(f.stats.panels[1]!.layerHits).toBeGreaterThan(0);
        f.gust();
        frames(r, 30, 1 / 60, 1 / 60);
        expect(pos(m)).not.toEqual(rest);
        expect(pos(m).slice(0, 63)).toEqual(rest.slice(0, 63));
        f.enable(false);
        expect(pos(m)).toEqual(rest);
      } finally {
        r.dispose();
      }
      expect(f.count).toBe(0);
      expect(m.parent).toBeNull();
    } finally {
      unregisterRig3DAttachmentHook(id);
      unregisterAnatomyExtension(id);
    }
  });
  it('opts in dress panels and leaves rigid or absent pieces alone', () => {
    for (const [spec, count] of [
      [{ topStyle: 'dress' }, 1],
      [{ bottomLayer: 'removed' }, 0],
      [{ bottomStyle: 'jeans' }, 0],
    ] as const) {
      const r = make(spec);
      try {
        expect(r.fabric!.count).toBe(count);
        expect(r.fabric!.gust()).toBe(count > 0);
      } finally {
        r.dispose();
      }
    }
  });
});
