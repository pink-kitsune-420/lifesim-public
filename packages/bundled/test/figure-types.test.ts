import { afterEach, describe, expect, it } from 'vitest';
import { Game, loadMods, type Content } from '@lifesim/engine';
import {
  artStyleOf,
  artStyleSettingOf,
  BODY_TYPE_LIMITS,
  BODY_TYPES,
  BUNDLED_MODS,
  DEFAULT_MODS,
  FACE_TYPE_PARTS,
  FACE_TYPES,
  figureKeyOf,
  MATCH_ART_STYLE,
  packToMod,
  resolveArtStyle,
  setActiveArtStyle,
  setWorldArtStyle,
} from '../src';

const PACK = {
  format: 'lifesim-pack',
  id: 'tiny',
  name: 'Tiny',
  version: '1.0.0',
  bodyTypes: [{ id: 'tiny.sprite', label: 'Sprite', description: 'Small and light.', shape: { head: 1.3, legs: 0.9 } }],
  faceTypes: [{ id: 'tiny.fox', label: 'Foxy', like: 'sharp-cool', shape: { eyesTilt: 0.8 } }],
  scenarios: [
    {
      id: 'tiny.start',
      label: 'Tiny',
      description: 'A small start.',
      startPlace: 'oldtown.cafe',
      startingMoney: 100,
      look: { artStyle: 'soft-anime-cel', bodyType: 'tiny.sprite', faceType: 'soft' },
    },
  ],
};
const errorsOf = (extra: object) => {
  const read = packToMod({ ...PACK, ...extra });
  return read.ok ? [] : read.errors;
};
let loaded: Content | undefined;
const content = () => {
  if (loaded) return loaded;
  const read = packToMod(PACK);
  if (!read.ok) throw new Error(read.errors.join('\n'));
  return (loaded = loadMods([...BUNDLED_MODS, read.mod], [...DEFAULT_MODS, 'tiny']).content);
};
const begin = (scenario: string) => Game.create(content(), scenario, { seed: 5, player: { name: 'Wren', pronouns: 'they', age: 27 } });

afterEach(() => setActiveArtStyle(resolveArtStyle().id));

describe('body types and face types', () => {
  it('every built-in one stays inside what a figure can be posed and dressed at', () => {
    for (const { id, shape } of BODY_TYPES)
      for (const [key, v] of Object.entries(shape)) {
        const [least, most] = BODY_TYPE_LIMITS[key as keyof typeof BODY_TYPE_LIMITS];
        expect(v, `${id} ${key}`).toBeGreaterThanOrEqual(least);
        expect(v, `${id} ${key}`).toBeLessThanOrEqual(most);
      }
    for (const { id, shape } of FACE_TYPES)
      for (const [key, v] of Object.entries(shape ?? {})) {
        expect(FACE_TYPE_PARTS, id).toContain(key);
        expect(Math.abs(v), `${id} ${key}`).toBeLessThanOrEqual(1);
      }
  });

  it('come from the life first, then the game pack, then the browser, each part by itself', () => {
    setActiveArtStyle({ id: 'painterly-cozy', bodyType: 'heroic', faceType: 'sharp' });
    const plain = begin('city.new-in-town');
    expect(artStyleSettingOf(plain)).toMatchObject({ id: 'painterly-cozy', bodyType: 'heroic', faceType: 'sharp' });

    const game = begin('tiny.start');
    expect(artStyleSettingOf(game)).toMatchObject({ id: 'soft-anime-cel', bodyType: 'tiny.sprite', faceType: 'soft' });
    const { render } = artStyleOf(game);
    expect(render.body).toEqual({ id: 'tiny.sprite', shape: { head: 1.3, legs: 0.9 } });
    expect(render.face).toMatchObject({ id: 'soft', like: 'soft-moe' });

    setWorldArtStyle(game, { id: 'editorial-realism', faceType: 'tiny.fox' });
    expect(artStyleSettingOf(game)).toMatchObject({ id: 'editorial-realism', bodyType: 'tiny.sprite', faceType: 'tiny.fox' });
    expect(figureKeyOf(artStyleOf(game).render)).toBe('tiny.sprite/tiny.fox');

    // A part can be handed back to the art style, over the game pack's own.
    setWorldArtStyle(game, { id: 'editorial-realism', bodyType: MATCH_ART_STYLE });
    expect(artStyleOf(game).render.body).toBeUndefined();
    expect(artStyleOf(game).render.face?.id).toBe('soft');
  });

  it('are kept by a replay, and one whose mod is gone leaves that part to the art style', () => {
    const game = begin('tiny.start');
    setWorldArtStyle(game, { id: 'soft-anime-cel', bodyType: 'long-legged', faceType: 'gone.away' });
    const again = { world: Game.replay(content(), game.log).world, content: content() } as unknown as Game;
    expect(again.world.flags.artStyle).toEqual(game.world.flags.artStyle);
    expect(artStyleOf(again).render.body?.id).toBe('long-legged');
    expect(artStyleOf(again).render.face).toBeUndefined();
  });

  it('never leak into the style they were worn with', () => {
    const game = begin('tiny.start');
    expect(artStyleOf(game).render.body).toBeDefined();
    expect(resolveArtStyle('soft-anime-cel').render.body).toBeUndefined();
  });

  it('a pack is told what is wrong with one', () => {
    expect(errorsOf({})).toEqual([]);
    const body = (extra: object) => errorsOf({ bodyTypes: [{ ...PACK.bodyTypes[0], ...extra }] }).join();
    expect(body({ shape: { head: 5 } })).toMatch(/bodyTypes\[0\]\.shape\.head: must be a number from 0\.7 to 1\.9/);
    expect(body({ shape: { wings: 1 } })).toMatch(/wings: isn't one of head/);
    expect(body({ shape: { constructor: 1 } })).toMatch(/constructor: isn't one of/);
    expect(body({ label: '' })).toMatch(/label: is required/);
    expect(errorsOf({ bodyTypes: [PACK.bodyTypes[0], PACK.bodyTypes[0]] })).not.toEqual([]);
    expect(errorsOf({ faceTypes: [{ ...PACK.faceTypes[0], like: 'cubist' }] }).join()).toMatch(/like: must be one of modern-anime/);
    const look = (l: object) => errorsOf({ scenarios: [{ ...PACK.scenarios[0], look: l }] }).join();
    expect(look({ bodyType: 'tiny.missing' })).toMatch(/isn't in this pack's bodyTypes/);
    expect(look({ artStyle: 'crayon' })).toMatch(/isn't an art style/);
    expect(look({ hat: 'x' })).toMatch(/look\.hat/);
    // Another mod's types may be there or not.
    expect(look({ bodyType: 'other.kind' })).toBe('');
  });
});
