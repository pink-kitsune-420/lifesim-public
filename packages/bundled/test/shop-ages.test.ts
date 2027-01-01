import { expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, shoppingPresetsForPlace, storeCatalogForPlace, wikiWorlds } from '../src';

const worlds = wikiWorlds(BUNDLED_MODS, [...DEFAULT_MODS]);
const shelves = (id: string) => {
  const { game } = worlds.find((w) => w.mod.id === id)!;
  return new Set(Object.keys(game.world.places).flatMap((p) => storeCatalogForPlace(game, p).map((c) => c.item.id)));
};

it('no shop sells what nobody has made yet', () => {
  const later = ['budget-smartphone', 'flagship-smartphone', 'laptop', 'slow-cooker', 'air-fryer', 'cordless-drill'];
  for (const id of ['aldermere', 'stone-hearth', 'ironbridge', 'new-foundry', 'oakridge', 'brassworks', 'highspire', 'glimmerfell'])
    expect([id, later.filter((i) => shelves(id).has(i))]).toEqual([id, []]);
  for (const metal of ['mail-shirt', 'iron-cap', 'arming-sword', 'crossbow']) expect(shelves('stone-hearth').has(metal)).toBe(false);
});

it('still sells them where they belong, and old things in old worlds', () => {
  for (const i of ['flagship-smartphone', 'laptop', 'chainsaw']) expect(shelves('city').has(i)).toBe(true);
  expect(shelves('oakridge').has('film-camera')).toBe(true);
  expect(shelves('aldermere').has('longsword')).toBe(true);
  for (const { mod } of worlds) expect([mod.id, shelves(mod.id).size > 5]).toEqual([mod.id, true]);
});

it('leaves later things off ready-made shopping lists', () => {
  const { game } = worlds.find((w) => w.mod.id === 'ironbridge')!;
  const lists = Object.keys(game.world.places).flatMap((p) => shoppingPresetsForPlace(game, p));
  expect(lists.length).toBeGreaterThan(0);
  expect(lists.flatMap((l) => Object.keys(l.items))).not.toContain('laptop');
});
