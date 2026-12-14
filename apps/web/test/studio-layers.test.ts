import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Game, loadMods } from '@lifesim/engine';
import {
  createWardrobe,
  type WardrobePiece,
  type AnatomyModExtension,
  DEFAULT_MODS,
  BUNDLED_MODS,
  setIdentityAnatomy,
  identityAnatomyOf,
  registerAnatomyExtension,
  unregisterAnatomyExtension,
  rigPaletteFromVisualSpec,
  isModApiCompatible,
} from '@lifesim/bundled';
import { buildProceduralAnimeRig, registerRig3DAttachmentHook, unregisterRig3DAttachmentHook } from '../src/lib/rig3d';
import { wardrobeFor } from '../src/lib/studio/wardrobe';
import { characterRegistry, applyPatch, project } from '../src/lib/studio/character';
import { StudioDocument } from '../src/lib/studio/document';
import { readClip, sample } from '../src/lib/studio/timeline';
import { render } from './port-test-utils';
const top = 'lifesim.look.topLayer',
  bottom = 'lifesim.look.bottomLayer',
  pack = 'example.trail:pack',
  roll = 'example.trail:roll',
  cape = 'example.cape:mantle';
const read = (file: string) => readFileSync(new URL('../../../examples/body-mods/' + file, import.meta.url), 'utf8');
const gear = JSON.parse(read('trail.studio.json'));
function examples(mount = false) {
  const extensions: AnatomyModExtension[] = [];
  for (const file of ['cape.js', 'trail-pack.js']) {
    runInNewContext(read(file), {
      __LIFESIM_MOD_API__: {
        isModApiCompatible,
        registerAnatomyExtension(ext: AnatomyModExtension) {
          extensions.push(ext);
          if (mount) registerAnatomyExtension(ext);
        },
        registerRig3DAttachmentHook: mount ? registerRig3DAttachmentHook : () => {},
      },
    });
  }
  return extensions;
}
const extensions = examples();
const reg = characterRegistry(extensions);
const catalog = wardrobeFor(extensions);
const none = () => undefined;
const piece: WardrobePiece = {
  version: 1,
  id: 'third.party:wrap',
  label: 'Cape de voyage',
  layer: 21,
  initial: 'removed',
  slots: ['shoulders'],
  covers: ['back'],
  material: 'fabric',
  mounts: [
    { cut: 'winged', sockets: ['leftWing', 'rightWing'] },
    { cut: 'tail', sockets: ['tailBase'] },
  ],
};
describe('Wearable descriptors', () => {
  it.each([
    { layer: 10 },
    { layer: 101 },
    { slots: [] },
    { slots: ['hip', 'hip'] },
    { covers: [] },
    { version: 2 },
    { mounts: [] },
    { mounts: [{ cut: 'bad', sockets: [] }] },
    { requires: [piece.id] },
  ])('rejects invalid metadata %j', (patch) => {
    expect(() => createWardrobe([{ ...piece, ...patch } as WardrobePiece], [])).toThrow();
  });
  it('uses the first complete cut on nonhuman rigs and reports unsupported fits', () => {
    const fit = (...sockets: string[]) => createWardrobe([piece], sockets).resolve(none).get(piece.id)!;
    expect(fit('tailBase', 'leftWing', 'rightWing').mount?.cut).toBe('winged');
    expect(fit('leftWing', 'tailBase').mount?.cut).toBe('tail');
    expect(fit('leftWing').problem).toContain('rightWing');
    expect(() => createWardrobe([piece], ['hips']).plan(none, piece.id)).toThrow(/Needs/);
    expect(() => createWardrobe([piece, piece], [])).toThrow(/Duplicate/);
  });
  it('supports shared slots at distinct depths and blocks unavailable, circular or inverted requirements', () => {
    const outer = { ...piece, id: 'third.party:over', layer: 22, requires: [piece.id] };
    const setup = (base: WardrobePiece[]) => createWardrobe(base, ['tailBase']);
    expect(setup([outer, piece]).plan(none, outer.id)).toEqual({ [outer.id]: 'worn', [piece.id]: 'worn' });
    expect(() => setup([outer]).plan(none, outer.id)).toThrow(/Missing lower/);
    expect(() => setup([outer, { ...piece, requires: [outer.id] }]).plan(none, outer.id)).toThrow(/Missing lower/);
  });
  it('keeps 6A fields, owner isolation and deterministic order without leaking private metadata', () => {
    const legacy = examples()[0]!;
    delete legacy.fields[0]!.studio!.wearable;
    expect(wardrobeFor([legacy]).resolve(none).get(cape)?.slots).toEqual([cape]);
    expect(
      wardrobeFor([{ ...legacy, adultOnly: true }])
        .resolve(none)
        .has(cape),
    ).toBe(false);
    legacy.fields[0]!.studio!.share = false;
    expect(wardrobeFor([legacy]).resolve(none).has(cape)).toBe(false);
    expect([...catalog.resolve(none).keys()]).toEqual([
      ...wardrobeFor([...extensions].reverse())
        .resolve(none)
        .keys(),
    ]);
    expect(reg.list('shoulders').some((d) => d.id === pack)).toBe(true);
  });
});
describe('Outfit resolution', () => {
  it('swaps 4 fields atomically including implicit values and reverses dependent removal', () => {
    const doc = new StudioDocument(reg, { [top]: 'removed' });
    const plan = (id: string) => catalog.plan((k) => doc.read(k), id);
    expect(plan(roll)).toEqual(gear.values);
    doc.setMany(plan(roll), 'Put on Bedroll');
    expect(doc.history.undo).toBe(1);
    expect(plan(top)).toEqual({ [top]: 'removed', [pack]: 'removed', [roll]: 'removed' });
    doc.undo();
    expect(doc.current).toEqual({ [top]: 'removed' });
    doc.redo();
    expect(doc.current).toEqual(gear.values);
    doc.setMany(plan(cape));
    expect(doc.current).toMatchObject({ [pack]: 'removed', [roll]: 'removed', [cape]: 'worn' });
  });
  it('validates the selected subset of imports and rolls back conflicting transactions', () => {
    const doc = new StudioDocument(reg);
    expect(() => doc.paste(gear, [pack, roll])).toThrow(/Shares a slot/);
    expect(doc.history.undo).toBe(0);
    doc.paste(gear);
    expect(doc.history.undo).toBe(1);
    doc.begin('invalid import');
    doc.preview({ [roll]: 'removed' });
    expect(() => doc.preview({ [top]: 'removed' })).toThrow(/Requires/);
    expect(doc.pending).toBeUndefined();
    expect(doc.current).toEqual(gear.values);
    expect(() => doc.reset(cape)).toThrow();
    doc.resetAll();
    expect(doc.modified).toEqual([]);
  });
  it('applies discrete timeline keys without transient overlap', () => {
    const clip = readClip(
      {
        version: 3,
        format: 'lifesim.timeline',
        playback: { loop: false, tracks: {}, seconds: 1 },
        points: [
          { label: 'Cape', fields: { [cape]: 'worn', [pack]: 'removed', [roll]: 'removed', [top]: 'worn' } },
          { label: 'Trail', fields: gear.values },
        ],
      },
      reg,
    );
    const doc = new StudioDocument(reg);
    doc.begin('Travel');
    for (let i = 0; i <= 100; i++) doc.preview(sample(clip, i / 100, reg));
    doc.commit();
    expect(doc.history.undo).toBe(1);
    expect(doc.current).toEqual(gear.values);
  });
  it('preserves unknown records through uninstall, an unrelated edit, reinstall and replay', () => {
    const source = { look: {}, fields: { [pack]: 'worn', [roll]: 'worn', [cape]: 'removed' }, traits: {} };
    const missing = characterRegistry([]);
    expect(project(missing, source)).toEqual({});
    const edited = applyPatch(source, { [bottom]: 'removed' });
    expect(project(reg, edited)).toMatchObject(source.fields);
    const { content } = loadMods(
      BUNDLED_MODS,
      DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
    );
    const g = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Kai', pronouns: 'they', age: 26 } });
    setIdentityAnatomy(g, g.player.id, { customAnatomy: edited.fields });
    const loaded = Game.load(content, g.save()).game;
    expect(identityAnatomyOf(loaded, loaded.player.id).customAnatomy).toMatchObject(source.fields);
    const replay = Game.replay(content, g.log);
    expect(replay.unknown).toEqual([]);
    expect(replay.world.characters[g.player.id]?.flags.identityAnatomy).toMatchObject({ customAnatomy: source.fields });
  });
  it('maps both dress panels to one property and preserves the inner liner across extreme fits', () => {
    for (const heightPct of ['87', '114']) {
      const rig = buildProceduralAnimeRig(
        rigPaletteFromVisualSpec({ topStyle: 'dress', bottomStyle: 'jeans', bottomLayer: 'removed', heightPct }),
        render,
      );
      try {
        for (const name of ['torso_clothing', 'skirt']) expect(rig.garments!.property(rig.root.getObjectByName(name)!)).toBe(top);
        expect(rig.root.getObjectByName('pelvis_bottoms')).toBeDefined();
        expect(rig.garments!.property(rig.root.getObjectByName('pelvis_bottoms')!)).toBeUndefined();
        expect(rig.garments!.tug(bottom)).toBe(false);
      } finally {
        rig.dispose();
      }
    }
  });
  it('mounts only compatible gear and cleans it up even after a conflicting legacy load', () => {
    try {
      examples(true);
      for (const state of [gear.values, { ...gear.values, [cape]: 'worn' }, { ...gear.values, [top]: 'removed' }]) {
        const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topLayer: state[top] }, { age: 28, customAnatomy: state }), render);
        const mesh = rig.root.getObjectByName('example.trail.pack');
        try {
          expect(!!mesh).toBe(state === gear.values);
          if (mesh)
            for (const id of [pack, roll]) {
              expect(rig.garments!.property(rig.root.getObjectByName(id)!)).toBe(id);
              expect(rig.garments!.tug(id)).toBe(false);
            }
        } finally {
          rig.dispose();
        }
        if (mesh) expect(mesh.parent).toBeNull();
      }
    } finally {
      for (const id of ['example.trail', 'example.cape']) {
        unregisterRig3DAttachmentHook(id);
        unregisterAnatomyExtension(id);
      }
    }
  });
});
