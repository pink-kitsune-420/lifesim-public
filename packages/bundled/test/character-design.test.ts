import { describe, it, expect } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  characterChibi,
  characterDesign,
  characterDesignPack,
  characterDesignsOf,
  chibiLook,
  packToMod,
  readCharacterDesign,
  setCharacterChibi,
  setCharacterDesign,
} from '../src';

const pack = { format: 'lifesim-pack', id: 'atelier', name: 'Atelier', version: '1.0.0' };
const content = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const start = () => Game.create(content, 'city.new-in-town', { seed: 42, player: { name: 'Jules', age: 26, pronouns: 'they' } });

describe('per-character regular 2D designs', () => {
  it('migrates from core-life 0.3.3 to 0.3.4 without changing existing characters', () => {
    const initial = start();
    const save = structuredClone(initial.save());
    for (const list of [save.mods, save.world.mods]) list.find((m) => m.id === 'core-life')!.version = '0.3.3';
    const { game, migrated, warnings } = Game.load(content, save);
    expect(warnings).toEqual([]);
    expect(migrated).toHaveLength(2);
    expect(migrated[0]).toContain('0.3.4');
    expect(migrated[1]).toContain('0.3.5');
    expect(game.world).toEqual(initial.world);
    for (const id of Object.keys(game.world.characters)) expect(characterDesign(game, id)).toBeNull();
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('saves, loads, replays deterministically with zero RNG draws, and clears cleanly', () => {
    const game = start();
    const me = game.player.id;
    const other = Object.keys(game.world.characters).find((id) => id !== me)!;
    const before = structuredClone(game.world);
    const rngBefore = game.rng.snapshot();
    const iris = readCharacterDesign({
      format: 'lifesim.character.v1',
      label: 'Iris',
      body: { waist: 1.08, hips: 1.1, legs: 1.04 },
      face: { eyesTilt: 0.15 },
      like: 'soft-moe',
      details: { hairStyle: 'bob', glassesStyle: 'none', hair: '#3b405f', eyeColor: '#338577' },
    });
    const sam = readCharacterDesign({
      format: 'lifesim.character.v1',
      label: 'Sam',
      body: { shoulders: 1.15 },
      face: {},
      details: { skin: '#8d5b3e' },
    });
    setCharacterDesign(game, me, iris);
    setCharacterDesign(game, other, sam);
    expect(game.rng.snapshot()).toEqual(rngBefore);
    expect(characterDesign(game, me)).toEqual(iris);
    expect(characterDesign(game, other)).toEqual(sam);

    const loaded = Game.load(content, JSON.parse(JSON.stringify(game.save()))).game;
    expect(characterDesign(loaded, me)).toEqual(iris);
    expect(characterDesign(loaded, other)).toEqual(sam);
    expect(Game.replay(content, game.log).world).toEqual(game.world);

    setCharacterDesign(game, me, null);
    expect(characterDesign(game, me)).toBeNull();
    expect(characterDesign(game, other)).toEqual(sam);
    setCharacterDesign(game, other, null);
    expect(game.world).toEqual(before);
  });

  it('lets a chibi temporarily cover a regular design and clears chibi when applying a regular design', () => {
    const game = start();
    const me = game.player.id;
    const iris = readCharacterDesign({
      format: 'lifesim.character.v1',
      label: 'Iris',
      body: { waist: 1.08 },
      face: {},
      details: {},
    });
    const compact = chibiLook('Compact', { compact: 100 });

    setCharacterDesign(game, me, iris);
    setCharacterChibi(game, me, compact);
    expect(characterChibi(game, me)).toEqual(compact);
    expect(characterDesign(game, me)).toEqual(iris);

    setCharacterChibi(game, me, null);
    expect(characterChibi(game, me)).toBeNull();
    expect(characterDesign(game, me)).toEqual(iris);

    setCharacterChibi(game, me, compact);
    setCharacterDesign(game, me, iris);
    expect(characterChibi(game, me)).toBeNull();
    expect(characterDesign(game, me)).toEqual(iris);
  });

  it('exports non-Latin mod packs with distinct ids per variant and validates inputs', () => {
    const a = readCharacterDesign({
      format: 'lifesim.character.v1',
      label: 'あやめ',
      body: { waist: 1.05 },
      face: { eyesSize: 0.2 },
      like: 'classic-90s',
      details: { hairStyle: 'wavy' },
    });
    const b = readCharacterDesign({
      format: 'lifesim.character.v1',
      label: 'あやめ',
      body: { waist: 0.95 },
      face: {},
      details: {},
    });
    const packA = characterDesignPack(a);
    const packB = characterDesignPack(b);
    expect(packA.id).not.toBe(packB.id);

    const parsed = packToMod(JSON.parse(JSON.stringify(packA)));
    if (!parsed.ok) throw Error(parsed.errors.join(','));
    const withPack = loadMods([...BUNDLED_MODS, parsed.mod], [...DEFAULT_MODS, parsed.mod.id]).content;
    expect(characterDesignsOf(withPack)).toContainEqual({ id: packA.id + '.design', ...a });

    const base = { format: 'lifesim.character.v1', label: 'Valid', body: {}, face: {}, details: {} };
    for (const bad of [
      { ...base, format: 'lifesim.character.v2' },
      { ...base, label: '   ' },
      { ...base, label: 'x'.repeat(41) },
      { ...base, body: { waist: 2.5 } },
      { ...base, body: { waist: NaN } },
      { ...base, body: { unknown: 1 } },
      { ...base, face: { eyesTilt: 1.5 } },
      { ...base, face: { noseBad: 0.1 } },
      { ...base, like: 'not-a-face' },
      { ...base, details: { hair: 'red' } },
      { ...base, details: { hairStyle: 'mohawk' } },
      { ...base, details: { glassesStyle: 'monocle' } },
      { ...base, details: { cape: '#ffffff' } },
    ]) {
      expect(() => readCharacterDesign(bad)).toThrow();
    }

    const badPack = packToMod({ ...pack, characterDesigns: [{ id: 'atelier.bad', ...base, body: { hips: 9 } }] });
    expect(badPack.ok).toBe(false);
  });
});
