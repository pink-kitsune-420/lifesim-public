import { expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, itemArtSvg, itemShape, wikiWorlds } from '../src';

const worlds = wikiWorlds(BUNDLED_MODS, [...DEFAULT_MODS]);
const items = new Map(worlds.flatMap(({ game }) => game.content.items.all().map((i) => [i.id, i] as const)));
const shape = (id: string) => itemShape(items.get(id)!)?.shape;

it('has a picture for every built-in item and vehicle', () => {
  const rides = worlds
    .flatMap(({ game }) => [...(game.content.customRegistry<{ id: string; label: string; mode: string }>('vehicles')?.all() ?? [])])
    .map((v) => ({ id: v.id, label: v.label, category: 'Vehicles', slot: v.mode }));
  expect(items.size).toBeGreaterThan(400);
  expect([...items.values(), ...rides].filter((i) => !itemShape(i)).map((i) => i.id)).toEqual([]);
});

it('draws a thing as what it is, not as what its name happens to contain', () => {
  const want = {
    'ing.olive-oil': 'bottle',
    'ing.butter': 'butter',
    'iron-cap': 'helmet',
    'raised-bed': 'bed2',
    'bow-saw': 'handsaw',
    'round-shield': 'shield',
    'seed.tomatoes': 'packet',
    'med.estradiol': 'pills',
    'sample.crystal-shard': 'crystal',
    'running-leggings': 'trousers',
  };
  expect(Object.fromEntries(Object.keys(want).map((id) => [id, shape(id)]))).toEqual(want);
});

it('goes by the tags when the name says nothing, and by the initials when nothing does', () => {
  expect(itemShape({ id: 'x.qorl', label: 'Qorl', tags: ['slot:footwear'] })?.shape).toBe('shoe');
  const unknown = { id: 'x.zib', label: 'Zib <Wop>' };
  expect(itemShape(unknown)).toBeNull();
  expect(decodeURIComponent(itemArtSvg(unknown))).toMatch(/>Z&lt;<\/text>/);
});
