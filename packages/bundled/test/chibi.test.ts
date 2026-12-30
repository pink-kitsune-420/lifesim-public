import { describe, it, expect } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  chibiPack,
  characterChibi,
  chibiLook,
  chibiPresetsOf,
  readChibiLook,
  setCharacterChibi,
  packToMod,
} from '../src';

const pack = { format: 'lifesim-pack', id: 'pocket', name: 'Pocket', version: '1.0.0' };
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = () => Game.create(content, 'city.new-in-town', { seed: 42, player: { name: 'Jules', age: 26, pronouns: 'they' } });
describe('per-character 2D chibis', () => {
  it('keeps every old character and the rest of an existing city intact', () => {
    const initial = start(),
      save = structuredClone(initial.save());
    for (const list of [save.mods, save.world.mods]) list.find((m) => m.id === 'core-life')!.version = '0.3.2';
    const { game, migrated, warnings } = Game.load(content, save);
    expect(warnings).toEqual([]);
    expect(migrated).toHaveLength(3);
    expect(migrated[2]).toContain('0.3.5');
    expect(migrated[1]).toContain('0.3.4');
    expect(migrated[0]).toContain('0.3.3');
    expect(game.world).toEqual(initial.world);
    for (const id of Object.keys(game.world.characters)) expect(characterChibi(game, id)).toBeNull();
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });
  it('saves two shapes independently, makes no random draws, replays and clears', () => {
    const game = start(),
      me = game.player.id,
      other = Object.keys(game.world.characters).find((id) => id !== me)!;
    const before = structuredClone(game.world);
    const a = chibiLook('Round', {}),
      b = chibiLook('My design', { compact: 100, legs: 88 });
    setCharacterChibi(game, me, a);
    setCharacterChibi(game, other, b);
    expect(characterChibi(game, me)).toEqual(a);
    const loaded = Game.load(content, JSON.parse(JSON.stringify(game.save()))).game;
    expect(characterChibi(loaded, other)).toEqual(b);
    expect(characterChibi(loaded, me)).toEqual(a);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
    setCharacterChibi(game, me, null);
    expect(characterChibi(game, other)).toEqual(b);
    setCharacterChibi(game, other, null);
    expect(game.world).toEqual(before);
  });
  it('exports a working preset even with a non-Latin name and keeps same-named variants separate', () => {
    const look = chibiLook('はな', { width: 97, eyes: 110 });
    const file = chibiPack(look);
    expect(file.id).not.toBe(chibiPack(chibiLook('はな', {})).id);
    const result = packToMod(JSON.parse(JSON.stringify(file)));
    if (!result.ok) throw Error(result.errors.join(','));
    const mods = loadMods([...BUNDLED_MODS, result.mod], [...DEFAULT_MODS, result.mod.id]);
    expect(chibiPresetsOf(mods.content)).toContainEqual({ id: file.id + '.design', label: look.label, shape: look.shape });
  });
  it('accepts data packs, bounds every control and keeps a design without its pack', () => {
    const entry = { id: 'pocket.fern', label: 'Fern', shape: { compact: 62, arms: 87 } };
    const added = packToMod({ ...pack, chibiShapes: [entry] });
    if (!added.ok) throw Error(added.errors.join(','));
    const withPack = loadMods([...BUNDLED_MODS, added.mod], [...DEFAULT_MODS, added.mod.id]).content;
    const entries = chibiPresetsOf(withPack);
    expect(entries.map((e) => e.id)).toEqual(expect.arrayContaining(['rounded', 'compact', entry.id]));
    const shape = entries.find((e) => e.id === entry.id)!.shape;
    expect(shape).toMatchObject({ ...entry.shape, width: 100 });
    const custom = readChibiLook(JSON.parse(JSON.stringify(chibiLook(entry.label, shape))));
    const game = start();
    setCharacterChibi(game, game.player.id, custom);
    expect(characterChibi(game, game.player.id)).toEqual(custom);
    for (const shape of [{ compact: 101 }, { width: 84 }, { head: NaN }, { feet: '100' }, { arms: 83.2 }, { unknown: 1 }, null, []]) {
      expect(() => chibiLook('Invalid', shape)).toThrow();
      expect(packToMod({ ...pack, chibiShapes: [{ ...entry, shape }] }).ok).toBe(false);
    }
    expect(() => readChibiLook({ ...custom, format: 'future' })).toThrow();
  });
});
