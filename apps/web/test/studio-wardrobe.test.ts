import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, it, expect } from 'vitest';
import * as T from 'three';
import { registerAnatomyExtension, unregisterAnatomyExtension, rigPaletteFromVisualSpec, isModApiCompatible } from '@lifesim/bundled';
import { buildProceduralAnimeRig, registerRig3DAttachmentHook, unregisterRig3DAttachmentHook } from '../src/lib/rig3d';
import { createGarmentMotion } from '../src/lib/rig3d/garment-motion';
import { characterRegistry, project, applyPatch } from '../src/lib/studio/character';
import { StudioDocument } from '../src/lib/studio/document';
import { captureKey } from '../src/lib/studio/appearance';
import { readClip, sample } from '../src/lib/studio/timeline';
import { render } from './port-test-utils';

const top = 'lifesim.look.topLayer',
  bottom = 'lifesim.look.bottomLayer',
  shoes = 'lifesim.look.shoeLayer';
const reg = characterRegistry([]);
const outfit = { topStyle: 'hoodie', bottomStyle: 'chinos', shoeStyle: 'sneakers' };
const read = (file: string) => readFileSync(new URL('../../../examples/body-mods/' + file, import.meta.url), 'utf8');
describe('Studio clothing', () => {
  it('inherits worn on existing looks and never overwrites the chosen cut', () => {
    const source = { look: outfit, fields: {}, traits: {} };
    const key = captureKey('Start', reg, source, rigPaletteFromVisualSpec(outfit), []);
    expect(key.fields).toMatchObject({ [top]: 'worn', [bottom]: 'worn', [shoes]: 'worn' });
    const doc = new StudioDocument(reg, project(reg, source));
    expect(() => doc.setMany({ [bottom]: 'removed', [top]: 'bad' }, 'Take off')).toThrow();
    expect(doc.current[bottom]).toBeUndefined();
    doc.set(top, 'removed');
    const next = applyPatch(source, doc.current);
    expect(next.look).toMatchObject({ ...outfit, topLayer: 'removed' });
    expect(rigPaletteFromVisualSpec(next.look).topStyle).toBe('tank');
    doc.undo();
    expect(doc.current[top]).toBeUndefined();
    doc.redo();
    expect(doc.current[top]).toBe('removed');
    const clip = readClip(JSON.parse(read('wardrobe.timeline.json')), reg);
    expect(sample(clip, 2, reg)).toMatchObject({ [top]: 'removed', [bottom]: 'removed', [shoes]: 'removed' });
    expect(sample(clip, 3, reg)[top]).toBe('worn');
    expect(() => characterRegistry([]).register({ ...reg.get(top)!, id: 'lifesim.bad', options: [{ id: 'worn', label: 'Only' }] })).toThrow();
  });
  it.each([0, 1, 2, 3, 4, 5, 6, 7])('builds only the selected layers and keeps coverage out of picking (mask %i)', (mask) => {
    const flag = (bit: number) => (mask & bit ? 'removed' : 'worn');
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ ...outfit, topLayer: flag(1), bottomLayer: flag(2), shoeLayer: flag(4) }), render);
    try {
      for (const [name, id, bit] of [
        ['torso_clothing', top, 1],
        ['pelvis_bottoms', bottom, 2],
        ['shoes', shoes, 4],
      ] as const) {
        const mesh = rig.root.getObjectByName(name);
        expect(!!mesh, name).toBe(!(mask & bit));
        if (mesh) expect(rig.garments!.property(mesh)).toBe(id);
      }
      for (const [name, bit] of [
        ['underwear_top', 1],
        ['underwear_bottom', 2],
        ['torso_skin', 255],
      ] as const) {
        const mesh = rig.root.getObjectByName(name);
        expect(!!mesh, name).toBe(bit === 255 || !!(mask & bit));
        if (mesh) expect(rig.garments!.property(mesh)).toBeUndefined();
      }
      expect(rig.garments!.tug(shoes)).toBe(false);
    } finally {
      rig.dispose();
    }
  });
  it('pins the boundary, respects range limits and restores buffers on release, cancellation and unregister', () => {
    const m = createGarmentMotion(),
      mesh = new T.Mesh(new T.PlaneGeometry(0.3, 0.3, 10, 10), new T.MeshBasicMaterial());
    const { position: p, normal: n } = mesh.geometry.attributes;
    const before = p!.array.slice(),
      norm = n!.array.slice();
    expect(() => m.register(mesh, top, { travel: Infinity })).toThrow();
    const remove = m.register(mesh, top, { travel: 0.05, radius: 0.25 });
    expect(m.start(mesh, -1)).toBe(false);
    for (const finish of [m.release, m.cancel, remove]) {
      expect(m.start(mesh, 60)).toBe(true);
      expect(m.pull(NaN, 1)).toBe(false);
      m.pull(2, 1);
      for (let i = 0; i < 12; i++) m.update(0.25);
      expect(p!.getZ(60)).toBeCloseTo(0.05);
      expect(p!.getZ(5)).toBe(0);
      m.pull(1, -1);
      m.update(0.1);
      expect(p!.getY(60)).toBeLessThan(0);
      finish();
      for (let i = 0; i < 90; i++) m.update(1 / 60);
      expect(m.active).toBe(false);
      expect(p!.array).toEqual(before);
      expect(n!.array).toEqual(norm);
    }
    expect(m.property(mesh)).toBeUndefined();
    m.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  });
  it('steers the grip on either side and ignores stale input after another owner takes over', () => {
    const m = createGarmentMotion(),
      mesh = new T.Mesh(new T.PlaneGeometry(0.3, 0.3, 10, 10), new T.MeshBasicMaterial());
    const base = mesh.geometry.attributes.position!.array.slice();
    const detach = m.register(mesh, top, { grip: new T.Vector3(-0.06, 0, 0) });
    const left = m.hold(top, 'left')!;
    expect(left.hand).toBe('left');
    expect(left.move(0.8, 0.5, NaN)).toBe(false);
    left.move(0.8, 0.5, 1);
    for (let i = 0; i < 80; i++) m.update(0.02);
    const a = m.update(0.02)!.clone();
    expect(a.x).toBeGreaterThan(0.06);
    expect(a.y).toBeGreaterThan(0);
    left.move(0.8, -1, -1);
    expect(m.update(0.02)!.x).toBeLessThan(0.06);
    const right = m.hold(top, 'right')!;
    left.release();
    left.cancel();
    expect(left.move(1, 1, 1)).toBe(false);
    expect(right.owns()).toBe(true);
    expect(m.update(0.02)!.x).toBeLessThan(0);
    right.release();
    expect(right.owns()).toBe(false);
    detach();
    expect(mesh.geometry.attributes.position!.array).toEqual(base);
    m.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  });
  it('supplies a moving world grip and interrupts before fitting, disposal and basewear', () => {
    const pal = rigPaletteFromVisualSpec(outfit);
    const rig = buildProceduralAnimeRig(pal, render);
    const m = rig.garments!;
    try {
      expect(m.tug(top)).toBe(true);
      const grip = m.update(0.05)!.clone();
      for (let i = 0; i < 9; i++) m.update(0.06);
      expect(m.update(0.02)!.distanceTo(grip)).toBeGreaterThan(0.001);
      expect(rig.refitGarments!(25, 12)).toBe(true);
      expect(m.active).toBe(false);
      expect(m.tug(top)).toBe(true);
    } finally {
      rig.dispose();
    }
    expect(m.active).toBe(false);
    expect(m.tug(top)).toBe(false);
    const base = buildProceduralAnimeRig({ ...pal, dressState: 'basewear' }, render);
    try {
      expect(base.garments!.tug(top)).toBe(false);
    } finally {
      base.dispose();
    }
  });
  it('lets the optional cape register a real pickable surface and unmount cleanly', () => {
    const id = 'example.cape',
      property = id + ':mantle';
    try {
      runInNewContext(read('cape.js'), { __LIFESIM_MOD_API__: { registerAnatomyExtension, registerRig3DAttachmentHook, isModApiCompatible } });
      for (const state of ['worn', 'removed']) {
        const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({}, { age: 28, customAnatomy: { [property]: state } }), render);
        const mesh = rig.root.getObjectByName(id + '.mantle');
        try {
          expect(!!mesh).toBe(state === 'worn');
          if (mesh) {
            expect(rig.garments!.property(mesh)).toBe(property);
            expect(rig.garments!.tug(property)).toBe(true);
            rig.update(1 / 60, 1);
            const roll = mesh.rotation.z;
            rig.root.position.x += 0.15;
            rig.update(1 / 60, 1 + 1 / 60);
            expect(mesh.rotation.z).not.toBeCloseTo(roll, 6);
          }
        } finally {
          rig.dispose();
        }
        if (mesh) expect(mesh.parent).toBeNull();
      }
    } finally {
      unregisterRig3DAttachmentHook(id);
      unregisterAnatomyExtension(id);
    }
  });
});
