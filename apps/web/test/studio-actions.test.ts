import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import * as T from 'three';
import { garmentHandles, planGarmentAction, handleSupported, handleValue, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { characterRegistry, project, applyPatch } from '../src/lib/studio/character';
import { StudioDocument } from '../src/lib/studio/document';
import { captureKey } from '../src/lib/studio/appearance';
import { readClip, sample } from '../src/lib/studio/timeline';
import { render } from './port-test-utils';

const reg = characterRegistry([]);
const [zip, left, right] = garmentHandles;
const open = 'lifesim.look.jacketOpenPct',
  cuff = 'lifesim.look.leftCuffPct';
const read = (ext: string) => JSON.parse(readFileSync(new URL('../../../examples/body-mods/jacket.' + ext + '.json', import.meta.url), 'utf8'));
const make = () => buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle: 'jacket' }), render);
describe('Garment actions', () => {
  it('samples deterministic absolute phases, reversing and skipping motion', () => {
    const a = planGarmentAction(zip, 25, 75, ['right']);
    expect(a.hand).toBe('left');
    expect([0, 0.3, 0.6, 0.9, 1].map((t) => a.sample(t * a.duration).phase)).toEqual(['Reach', 'Grasp', 'Move', 'Release', 'Done']);
    expect(a.sample(a.duration * 0.57).value).toBeCloseTo(50);
    expect(a.sample(-1)).toMatchObject({ weight: 0, value: 25 });
    expect(a.sample(5)).toMatchObject({ weight: 0, value: 75, done: true });
    expect(planGarmentAction(left, 91, 0, ['left', 'right'], true).sample(0)).toMatchObject({ done: true, value: 0, weight: 0 });
    expect(() => a.sample(Infinity)).toThrow();
  });
  it('validates target, supporting hand and matching clothing', () => {
    expect(() => planGarmentAction(left, 0, 100, ['right'])).toThrow(/Both/);
    expect(() => planGarmentAction(right, 0, 100, ['right'])).toThrow(/Both/);
    expect(() => planGarmentAction(zip, 0, 100, ['left', 'right'])).toThrow(/free/);
    for (const n of [NaN, Infinity, -5, 120]) expect(() => planGarmentAction(zip, n, 100)).toThrow();
    expect(handleValue(150)).toBe(100);
    expect(handleSupported(left.key, 'hoodie')).toBe(true);
    expect(handleSupported(zip.key, 'hoodie')).toBe(false);
    expect(rigPaletteFromVisualSpec({ topStyle: 'jacket', topLayer: 'removed', leftCuffPct: '90' }).garmentAdjustments).toBeUndefined();
  });
  it('coalesces a drag, validates imports and restores sparse old looks', () => {
    const s = { look: { topStyle: 'jacket' }, fields: {}, traits: {} };
    const key = captureKey('Initial', reg, s, rigPaletteFromVisualSpec(s.look), []);
    expect(key.fields).toMatchObject({ [open]: 0, [cuff]: 0 });
    const d = new StudioDocument(reg, project(reg, s));
    d.begin('Unzip');
    for (let i = 1; i <= 100; i++) d.preview({ [open]: i });
    d.commit();
    expect(d.history.undo).toBe(1);
    d.undo();
    expect(d.current[open]).toBeUndefined();
    d.redo();
    expect(d.current[open]).toBe(100);
    expect(() => d.setMany({ [open]: 85, [cuff]: 101 }, 'Invalid')).toThrow();
    expect(d.current[open]).toBe(100);
    d.paste(read('studio'));
    expect(d.current).toMatchObject(read('studio').values);
    const next = applyPatch(s, d.current);
    expect(project(reg, next)).toMatchObject(read('studio').values);
    expect(rigPaletteFromVisualSpec(next.look).garmentAdjustments).toEqual({ jacketOpenPct: 65, leftCuffPct: 100, rightCuffPct: 15 });
    d.undo();
    expect(d.current[open]).toBe(100);
  });
  it('seeks both ways without simulation or interference between sides', () => {
    const clip = readClip(read('timeline'), reg);
    for (const t of [1.5, 2.5, 0, 1.5]) expect(sample(clip, t, reg)).toMatchObject({ [open]: t ? 100 : 0, [cuff]: t === 1.5 ? 50 : t ? 100 : 0 });
  });
  it('splits the front, picks both forearms and refits from a clean baseline', () => {
    const rig = make();
    try {
      const a = rig.adjustments!,
        mesh = rig.root.getObjectByName('torso_clothing') as T.SkinnedMesh;
      const p = mesh.geometry.getAttribute('position'),
        base = p.array.slice();
      const seam = mesh.geometry.userData.frontSeam as number[];
      expect(seam.some((i) => i < 0)).toBe(true);
      expect(seam.some((i) => i > 0)).toBe(true);
      expect(a.pick(rig.root.getObjectByName('zipper_tab')!, 0)).toBe(zip.key);
      const picks = new Set(Array.from({ length: p.count }, (_, i) => a.pick(mesh, i)));
      for (const h of garmentHandles) expect(picks.has(h.key)).toBe(true);
      a.set({ jacketOpenPct: 80, leftCuffPct: 85 });
      const fitted = p.array.slice();
      expect(fitted).not.toEqual(base);
      for (let n = 0; n < 3; n++) {
        a.beforeFit();
        expect(p.array).toEqual(base);
        a.afterFit();
        expect(p.array).toEqual(fitted);
      }
      a.set({});
      expect(p.array).toEqual(base);
    } finally {
      rig.dispose();
    }
  });
  it.each(garmentHandles)('plays and cancels $label without extra commits', ({ key }) => {
    const rig = make(),
      results: boolean[] = [];
    try {
      const a = rig.adjustments!;
      for (const abort of [true, false]) {
        rig.beginGarmentAction!(key, 100, (ok) => results.push(ok));
        for (let i = 0; i < 60; i++) rig.update(1 / 60, i / 60);
        expect(a.current[key]).toBeGreaterThan(0);
        if (abort) a.cancel();
        for (let i = 60; i < 110; i++) rig.update(1 / 60, i / 60);
        expect(a.current[key]).toBe(abort ? 0 : 100);
        expect(a.active).toBe(false);
      }
      expect(results).toEqual([false, true]);
    } finally {
      rig.dispose();
    }
  });
  it('rejects blocked grips, yields to scene targets, and releases on disposal', () => {
    const rig = make(),
      messages: string[] = [];
    const record = (ok: boolean, message: string) => {
      expect(ok).toBe(false);
      messages.push(message);
    };
    try {
      rig.beginGarmentAction!(zip.key, 100, record);
      rig.setSceneColliders!('fixture', [
        { id: 'wall', shape: { kind: 'sphere', radiusMm: 2500 }, matrixWorld: new T.Matrix4().makeTranslation(0, 1, 0) },
      ]);
      rig.update(0.05, 0.05);
      expect(messages[0]).toMatch(/obstructed/);
      rig.setSceneColliders!('fixture', []);
      rig.beginGarmentAction!(left.key, 90, record);
      rig.setHandIkTarget!('left', new T.Vector3(0, 1, 0.2));
      rig.update(0.05, 0.1);
      expect(messages[1]).toMatch(/busy/);
      expect(() => rig.beginGarmentAction!(right.key, 95, record)).toThrow();
      rig.beginGarmentAction!(zip.key, 90, record);
    } finally {
      rig.dispose();
    }
    expect(messages).toHaveLength(3);
  });
});
