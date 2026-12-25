import { describe, expect, it } from 'vitest';
import { Game, loadMods, WorldHost, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { seedOf } from '@lifesim/mod-farming';
import { goodsFor, setWorldPosition } from '@lifesim/mod-core-life';
import { backAfter, FIELD_GUIDE, knows, mixedOf, pairOf, picked, plantAt, plantBook, plantOf, plantToken, unsureItem, WILD_ITEMS, WILD_PLANTS, type Habitat } from '../src/index'; // prettier-ignore

const content = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
const life = (season = 'summer', options: Record<string, boolean> = {}) => {
  const g = Game.create(content, 'aldermere.cottage', { seed: 5, player: { name: 'Alex', pronouns: 'they', age: 25 } });
  g.setOption('world.first-season', season);
  for (const [k, v] of Object.entries(options)) g.setOption(k, v);
  return g;
};
const ID = '1200:-800';
const beside = (g: Game, kind: Id, habitat: Habitat = 'meadow') =>
  setWorldPosition(g, { place: g.player.location, room: null, x: 120, z: -79, yaw: 0, beside: [plantToken(kind, 120, -80, habitat)] });
const has = (g: Game, item: Id) => g.has(g.player.id, item);
const find = (g: Game, action: string, variant = '') => g.options(g.player.id, { action }).find((o) => (o.variant ?? '').includes(variant));
const go = (g: Game, action: string, variant = '') => {
  g.setStats(g.player.id, { 'need.energy': 90 });
  const o = find(g, action, variant);
  expect(o?.enabled, `${action} ${variant}: ${o?.reason}`).toBe(true);
  const res = g.perform(o!.key);
  expect(res.ok, res.reason).toBe(true);
};

describe('the plants', () => {
  it('all give something that exists, or are left alone', () => {
    expect(content.problems).toEqual([]);
    for (const p of WILD_PLANTS) {
      if (p.gives) expect(content.items.has(p.gives.item), p.id).toBe(true);
      else expect(p.poison, p.id).toBeGreaterThan(0);
      if (p.crop) expect(content.items.has(seedOf(p.crop)), p.crop).toBe(true);
      if (p.twin) {
        const { good, bad } = pairOf(WILD_PLANTS, p)!;
        expect(bad.poison).toBeGreaterThan(0);
        expect(pairOf(WILD_PLANTS, bad)!.good).toBe(good);
        expect(bad.seen, `${good.id} and ${bad.id}`).toMatch(/\w/);
      }
    }
  });

  it('are the same at a spot for everyone, and nothing grows in a winter meadow', () => {
    for (const roll of [0, 0.31, 0.999]) expect(plantAt(WILD_PLANTS, 'wood', 'autumn', roll)).toBe(plantAt(WILD_PLANTS, 'wood', 'autumn', roll));
    expect(plantAt(WILD_PLANTS, 'meadow', 'winter', 0.5)).toBeNull();
    // Without seasons it is always early summer.
    expect(plantAt(WILD_PLANTS, 'moor', null, 0.1)!.grows.moor).toContain('summer');
  });
});

describe('picking', () => {
  it('takes some or all, and leaving most of it brings it back sooner', () => {
    const g = life();
    expect(find(g, 'foraging.pick')).toBeUndefined();
    beside(g, 'daisy');
    go(g, 'foraging.pick', '/some');
    expect(has(g, 'wildflowers')).toBeGreaterThan(0);
    expect(picked(g.world)[ID]).toMatchObject({ kind: 'daisy' });
    expect(find(g, 'foraging.pick')!.reason).toMatch(/few days/);
    const daisy = plantOf(g, 'daisy')!;
    expect(backAfter(daisy, true)).toBeGreaterThan(backAfter(daisy, false));
    g.advance(1440 * (backAfter(daisy, false) + 1));
    expect(picked(g.world)[ID]).toBeUndefined();
    beside(g, 'daisy');
    go(g, 'foraging.pick', '/all');
    g.advance(1440 * (backAfter(daisy, false) + 1));
    expect(picked(g.world)[ID]?.all).toBe(true);
  });

  it('is only of what is out now, and not of what somebody planted', () => {
    const g = life('summer');
    beside(g, 'bluebell', 'wood');
    expect(find(g, 'foraging.pick')).toBeUndefined();
    beside(g, 'lavender', 'town');
    expect(find(g, 'foraging.pick')!.reason).toMatch(/planted/);
    beside(g, 'lavender', 'hill');
    expect(find(g, 'foraging.pick')!.enabled).toBe(true);
  });

  it('saves seed that can be sown', () => {
    const g = life();
    beside(g, 'chamomile');
    g.setStats(g.player.id, { 'skill.foraging': 40 });
    go(g, 'foraging.pick', '/seed');
    expect(has(g, seedOf('chamomile'))).toBe(1);
  });

  it('is saved, replayed and seen by the others', () => {
    const g = life();
    beside(g, 'daisy');
    go(g, 'foraging.pick', '/all');
    expect(picked(Game.load(content, g.save()).game.world)).toEqual(picked(g.world));
    expect(picked(Game.replay(content, g.log).world)).toEqual(picked(g.world));
  });
});

describe('plants that look alike', () => {
  it('cannot be told apart at first, with no hint which it is', () => {
    const g = life();
    const says = (kind: Id) => {
      beside(g, kind);
      return g.options(g.player.id, { action: 'foraging.pick' }).map((o) => [o.label, o.description, o.enabled]);
    };
    expect(says('yarrow')).toEqual(says('hemlock'));
    g.setStats(g.player.id, { 'skill.foraging': 50 });
    beside(g, 'hemlock');
    expect(find(g, 'foraging.pick')!.reason).toMatch(/Poisonous/);
  });

  it('are sorted by someone who knows, or with a book', () => {
    const g = life();
    beside(g, 'hemlock');
    go(g, 'foraging.pick', '/some');
    g.advance(60);
    setWorldPosition(g, { place: g.player.location, room: null, x: 130, z: -79, yaw: 0, beside: [plantToken('yarrow', 130, -80, 'meadow')] });
    go(g, 'foraging.pick', '/some');
    const n = has(g, unsureItem('yarrow'));
    const mix = mixedOf(g.world, g.player.id).yarrow!;
    expect(mix.good + mix.bad).toBe(n);
    expect(mix.good * mix.bad).toBeGreaterThan(0);
    expect(find(g, 'foraging.sort')!.enabled).toBe(false);
    g.give(g.player.id, FIELD_GUIDE.id, 1);
    go(g, 'foraging.sort');
    expect(has(g, unsureItem('yarrow'))).toBe(0);
    expect(has(g, 'yarrow')).toBe(mix.good);
    // Known from now on, book or no book.
    g.give(g.player.id, FIELD_GUIDE.id, -1);
    expect(knows(g, g.player.id, plantOf(g, 'yarrow')!) && knows(g, g.player.id, plantOf(g, 'hemlock')!)).toBe(true);
    expect(plantBook(g.world, g.player.id).hemlock).toBe(1);
  });

  it('make whoever eats the wrong one ill', () => {
    const eat = (kind: Id) => {
      const g = life('autumn');
      beside(g, kind, 'wood');
      go(g, 'foraging.pick', '/some');
      go(g, 'foraging.risk');
      return g;
    };
    expect(eat('field-mushroom').hasCondition('player', 'foraging.poisoned')).toBe(false);
    const g = eat('death-cap');
    expect(g.hasCondition(g.player.id, 'foraging.poisoned')).toBe(true);
    expect(plantBook(g.world, g.player.id)['death-cap']).toBe(1);
  });

  it('can be turned off', () => {
    const g = life('summer', { 'foraging.mistakes': false });
    beside(g, 'yarrow');
    go(g, 'foraging.pick', '/some');
    expect(has(g, 'yarrow')).toBeGreaterThan(0);
    beside(g, 'hemlock');
    expect(find(g, 'foraging.pick')!.reason).toMatch(/Poisonous/);
  });
});

describe('what they are for', () => {
  it('is making, eating and selling', () => {
    const g = life();
    const who = g.player.id;
    g.setStats(who, { 'skill.foraging': 60 });
    for (const [item, n] of Object.entries({ nettles: 8, chamomile: 2, yarrow: 3, wildflowers: 4 })) g.give(who, item, n);
    const make = (id: string) => go(g, 'crafting.make', id);
    make('nettle-cord');
    expect(has(g, 'cord')).toBeGreaterThan(0);
    make('calming-tea');
    make('posy');
    expect(has(g, 'posy')).toBe(1);
    const market = { ...g.world.places[g.player.location]!, tags: ['market'] };
    for (const i of WILD_ITEMS) g.give(who, i.id, 1);
    for (const i of WILD_ITEMS)
      expect(
        goodsFor(g, who, market).some((t) => t.id === i.id),
        i.id,
      ).toBe(true);
  });

  it('is a walk where nobody stands anywhere, once a day', () => {
    const g = life();
    setWorldPosition(g, { place: g.player.location, room: null, x: 0, z: 0, yaw: 0 });
    go(g, 'foraging.walk');
    expect(WILD_ITEMS.some((i) => has(g, i.id)) || Object.keys(mixedOf(g.world, g.player.id)).length > 0).toBe(true);
    expect(find(g, 'foraging.walk')!.reason).toMatch(/today/);
  });
});

it('is the same field for everyone in a shared world, though each knows their own plants', () => {
  const host = WorldHost.begin(content, 'aldermere.cottage', { name: 'Alex', pronouns: 'they', age: 25 }, { seed: 5 });
  const g = host.game;
  g.setOption('world.first-season', 'summer');
  const [me, sam] = [g.player.id, host.join({ name: 'Sam', pronouns: 'she', age: 30 })];
  host.enter(me);
  host.enter(sam);
  g.sit(me);
  beside(g, 'cornflower');
  go(g, 'foraging.pick', '/all');
  g.sit(sam);
  beside(g, 'cornflower');
  expect(find(g, 'foraging.pick')!.reason).toMatch(/nothing left/);
  expect(plantBook(g.world, me).cornflower).toBe(1);
  expect(plantBook(g.world, sam).cornflower).toBeUndefined();
});
