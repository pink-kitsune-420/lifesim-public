import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { ARMOUR, ARMOUR_LOOKS, beginBout } from '@lifesim/mod-combat';
import {
  BUNDLED_MODS,
  characterRigPaletteOf,
  DEFAULT_MODS,
  dressIn,
  hemOf,
  isGown,
  layerAt,
  mainLayer,
  MEDIEVAL_WARDROBE,
  modsForSetting,
  outfitOf,
  wearOver,
  type WardrobeDef,
} from '../src';

const start = (setting: string, scenario: string) => {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS));
  return Game.create(content, scenario, { seed: 7, player: { name: 'Alex', pronouns: 'they', age: 25 } });
};
const aldermere = () => start('aldermere', 'aldermere.cottage');
const outfit = (id: string) => MEDIEVAL_WARDROBE.outfits.find((o) => o.id === id)!;
const person = (id: string, pronouns: 'she' | 'he' | 'they', flags = {}) => ({ id, pronouns, flags });

describe('what people of another age wear', () => {
  it('dresses everyone in a medieval world out of its wardrobe, and nobody in a modern one', () => {
    const old = aldermere();
    for (const c of Object.values(old.world.characters)) {
      const pal = characterRigPaletteOf(old, c.id, 'casual');
      expect(pal.garb, c.name).toBeTruthy();
      expect(['dress', 'sweater'], c.name).toContain(pal.topStyle);
    }
    const now = start('city', 'city.new-in-town');
    for (const c of Object.values(now.world.characters).slice(0, 12)) expect(characterRigPaletteOf(now, c.id, 'casual').garb).toBeUndefined();
  });

  it('gives a trade its clothes, and they are ones the wardrobe has', () => {
    const game = aldermere();
    const given = Object.values(game.world.characters).filter((c) => c.flags.outfit);
    expect(given.length).toBeGreaterThan(8);
    for (const c of given) expect(outfit(String(c.flags.outfit)), c.name).toBeTruthy();
    expect(characterRigPaletteOf(game, 'osric').garb!.apron).toMatchObject({ bib: true });
    expect(characterRigPaletteOf(game, 'edda').garb!.layers.some((l) => l.cloth === 'quilted')).toBe(true);
  });

  it('finds the nearest thing to what somebody picked, and otherwise the same outfit every time', () => {
    const w = MEDIEVAL_WARDROBE;
    expect(outfitOf(w, person('a', 'he', { visualLook: { topStyle: 'dress' } }))!.id).toBe('gown');
    expect(outfitOf(w, person('a', 'she', { visualLook: { topStyle: 'hoodie' } }))!.id).toBe('hooded-tunic');
    expect(outfitOf(w, person('a', 'she', { visualLook: { topStyle: 'tee', bottomStyle: 'skirt' } }))!.id).toBe('gown');
    expect(outfitOf(w, person('a', 'she', { outfit: 'smith', visualLook: { topStyle: 'dress' } }))!.id).toBe('smith');
    for (const they of ['she', 'he', 'they'] as const)
      for (let i = 0; i < 20; i++) {
        const o = outfitOf(w, person(`p${i}`, they))!;
        expect(o.suits).toContain(they);
        expect(outfitOf(w, person(`p${i}`, they))).toBe(o);
      }
    for (const id of Object.values(w.insteadOf!)) expect(outfit(id), id).toBeTruthy();
  });

  it('keeps the colour somebody chose', () => {
    const game = aldermere();
    game.setFlag(game.player.id, 'visualLook', { topStyle: 'dress', outfitColor: 'teal' });
    const modern = characterRigPaletteOf(game, game.player.id, 'casual', { garb: false });
    expect(mainLayer(characterRigPaletteOf(game, game.player.id).garb!).color).toBe(modern.top);
  });

  it('lets another mod bring a wardrobe, picked by the world', () => {
    const { content } = loadMods(
      [
        ...BUNDLED_MODS,
        {
          id: 'togas',
          name: 'Togas',
          version: '1.0.0',
          requires: { 'core-life': '*' },
          setup(api) {
            const toga: WardrobeDef = {
              id: 'togas',
              dyes: ['#ffffff'],
              hose: ['#ccaa88'],
              outfits: [{ id: 'toga', label: 'Toga', layers: [{ id: 'toga', cloth: 'linen', color: 'own', sleeve: 0.3, hem: 2.6 }] }],
            };
            api.registry<WardrobeDef>('wardrobes').add(toga);
          },
        },
      ],
      [...DEFAULT_MODS, 'togas'],
    );
    expect(content.problems.filter((p) => p.severity === 'error')).toEqual([]);
    const game = Game.create(content, 'city.new-in-town', { seed: 7, player: { name: 'Alex', pronouns: 'they', age: 25 } });
    expect(characterRigPaletteOf(game).garb).toBeUndefined();
    game.emit('flag.set', { key: 'wardrobe', value: 'togas' });
    expect(characterRigPaletteOf(game).garb!.layers.map((l) => l.id)).toEqual(['toga']);
  });
});

describe('layers', () => {
  it('shows whatever lies outermost at each place', () => {
    const look = (id: string) => ARMOUR_LOOKS.find((l) => l.id === id)!;
    const garb = wearOver(dressIn(MEDIEVAL_WARDROBE, outfit('tunic'), 'x'), [look('padded-coat'), look('mail-shirt'), look('iron-cap')]);
    const at = (arm: number, down: number) => layerAt(garb, { arm, down, round: 0 })?.id;
    expect(at(0, 0.5)).toBe('mail-shirt');
    expect(at(0.3, 0.3)).toBe('mail-shirt');
    // The coat shows past the mail at the forearm and the hem.
    expect(at(0.8, 0.3)).toBe('padded-coat');
    expect(at(0, 1.6)).toBe('padded-coat');
    expect(at(0, 2.5)).toBeUndefined();
    expect(garb.head!.kind).toBe('iron-cap');
  });

  it('knows a gown from a tunic', () => {
    expect(isGown(dressIn(MEDIEVAL_WARDROBE, outfit('habit'), 'x'))).toBe(true);
    expect(isGown(dressIn(MEDIEVAL_WARDROBE, outfit('surcoat'), 'x'))).toBe(false);
    // A cape is not what somebody is mostly wearing.
    const cloaked = dressIn(MEDIEVAL_WARDROBE, outfit('wayfarer'), 'x');
    expect(mainLayer(cloaked).id).toBe('jerkin');
    expect(hemOf(cloaked)).toBeCloseTo(1.55);
  });
});

describe('armour on people', () => {
  it('shows what they have on, and only that', () => {
    const game = aldermere();
    const me = game.player.id;
    const layers = () => characterRigPaletteOf(game, me).garb!.layers.map((l) => l.id);
    game.give(me, 'mail-shirt', 1);
    expect(layers()).not.toContain('mail-shirt');
    game.setFlag(me, 'arms', ['mail-shirt', 'iron-cap']);
    expect(layers()).toContain('mail-shirt');
    // Owning no cap, they are not wearing one.
    expect(characterRigPaletteOf(game, me).garb!.head?.kind).not.toBe('iron-cap');
  });

  it('shows the coat lent for a practice bout to both of them, until it is over', () => {
    const game = aldermere();
    const me = game.player.id;
    const coated = (who: string) => characterRigPaletteOf(game, who).garb!.layers.some((l) => l.id === 'padded-coat');
    expect([coated(me), coated('edda')]).toEqual([false, false]);
    beginBout(game, me, 'edda');
    expect([coated(me), coated('edda')]).toEqual([true, true]);
    game.emit('combat.bout', { bout: null });
    expect([coated(me), coated('edda')]).toEqual([false, false]);
  });

  it('has a look for all armour but the shield, which is held', () => {
    expect(ARMOUR_LOOKS.map((l) => l.id).sort()).toEqual(
      ARMOUR.filter((a) => a.layer !== 'shield')
        .map((a) => a.id)
        .sort(),
    );
  });

  it('goes over modern clothes too, whose legs stay as they were', () => {
    const game = start('city', 'city.new-in-town');
    const me = game.player.id;
    const before = characterRigPaletteOf(game, me);
    game.give(me, 'mail-shirt', 1);
    game.setFlag(me, 'arms', ['mail-shirt']);
    const pal = characterRigPaletteOf(game, me);
    expect(pal.garb!.layers.map((l) => l.id)).toEqual(['clothes', 'mail-shirt']);
    expect([pal.bottom, pal.bottomStyle, pal.shoeStyle]).toEqual([before.bottom, before.bottomStyle, before.shoeStyle]);
  });
});
