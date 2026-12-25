import { Game, loadMods, type Id } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { goodsFor, setWorldPosition } from '@lifesim/mod-core-life';
import { describe, expect, it } from 'vitest';
import {
  bedsAt,
  bedsHere,
  bedState,
  CROPS,
  cropOf,
  dayOn,
  daysLeft,
  fieldNow,
  OLD_CROPS,
  ownBeds,
  savedBeds,
  seedOf,
  sharesBed,
  spotToken,
  yieldOf,
  type Bed,
} from '../src';

const contentOf = (setting: string) => loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS)).content;
const c = contentOf('aldermere');
const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const start = (options?: Record<string, string>) =>
  Game.create(c, 'aldermere.cottage', { seed: 11, player, ...(options ? { options } : {}) } as never);
const HOME = 'withybrook.cottage';
const FARM = 'withybrook.farm';
const go = (g: Game, to: Id) => g.emit('move', { who: g.player.id, to });
const does = (g: Game, action: string, key = '') => g.perform(`farming.${action}||${key}`);
const rested = (g: Game) => g.addStats(g.player.id, { 'need.energy': 100, 'need.food': 100 });
const sow = (g: Game, crop: Id, n = 1) => {
  g.give(g.player.id, seedOf(crop), n);
  for (let i = 0; i < n; i++) {
    rested(g);
    expect(does(g, 'sow', crop).ok).toBe(true);
  }
};
/** Look after everything for some days, or leave it be. */
function days(g: Game, n: number, care = true) {
  for (let i = 0; i < n; i++) {
    g.advance(1440);
    rested(g);
    if (!care) continue;
    does(g, 'water', bedsHere(g, g.player.id).length > 1 ? 'all' : '');
    for (const o of g.options().filter((q) => q.enabled && /^farming\.(water|weed)\|/.test(q.key) && !q.key.endsWith('all'))) g.perform(o.key);
  }
}

describe('growing', () => {
  it('sows a bed at home, and it comes up, ripens and is picked', () => {
    const g = start();
    go(g, HOME);
    expect(bedsHere(g, g.player.id)).toHaveLength(4);
    expect(does(g, 'sow', 'carrots').ok).toBe(false);
    sow(g, 'carrots');
    const bed = () => bedsAt(g, HOME)[0]!;
    expect(bed().crop).toBe('carrots');
    expect(g.has(g.player.id, seedOf('carrots'))).toBe(0);
    expect(daysLeft(g, bed())).toBe(7);
    days(g, 3);
    expect(bed().growth).toBeGreaterThan(0.25);
    expect(bed().growth).toBeLessThan(0.6);
    days(g, 6);
    expect(bedState(g, bed())).toBe('ripe');
    const before = g.player.inventory.carrot ?? 0;
    expect(does(g, 'harvest', `${HOME}#0`).ok).toBe(true);
    expect(g.player.inventory.carrot).toBeGreaterThanOrEqual(before + 4);
    expect(bedState(g, bed())).toBe('empty');
    expect(g.stat(g.player.id, 'skill.growing')).toBeGreaterThan(5);
    expect(Game.replay(c, g.log).world).toEqual(g.world);
    expect(savedBeds(Game.load(c, g.save()).game.world)).toEqual(savedBeds(g.world));
  });

  it('grows by care: thirst and weeds slow it down and in the end kill it, rain waters it', () => {
    const crop = CROPS.find((k) => k.id === 'carrots')!;
    const sown: Bed = { id: 'x#0', crop: 'carrots', growth: 0, water: 60, weeds: 0, health: 100 };
    const run = (weather: string, care: boolean, n: number) => {
      let b = sown;
      for (let i = 0; i < n; i++) b = dayOn(care ? { ...b, water: 100, weeds: 0 } : b, crop, weather, 1);
      return b;
    };
    expect(run('cloudy', true, 7).growth).toBe(1);
    expect(run('rain', false, 7).growth).toBeGreaterThan(0.8);
    expect(run('sunny', false, 7).growth).toBeLessThan(0.6);
    expect(run('sunny', false, 7).health).toBeLessThan(60);
    expect(run('sunny', false, 14).dead).toBe(true);
    expect(run('cloudy', true, 30).dead).toBe(true);
    const g = start();
    const full = { ...sown, growth: 1 };
    const got = (b: Bed) => yieldOf(g, b, g.player.id)[0]!.qty;
    expect(got(full)).toBeGreaterThan(got({ ...full, health: 30, weeds: 80 }));
  });

  it('gives again from what is picked and not pulled up', () => {
    const g = start();
    go(g, HOME);
    sow(g, 'beans');
    days(g, 11);
    expect(does(g, 'harvest', `${HOME}#0`).ok).toBe(true);
    const bed = bedsAt(g, HOME)[0]!;
    expect(bed.crop).toBe('beans');
    expect(daysLeft(g, bed)).toBe(3);
  });

  it('lets a farm keep a share for its land', () => {
    const g = start();
    go(g, FARM);
    expect(bedsHere(g, g.player.id)).toHaveLength(8);
    sow(g, 'barley');
    g.emit('farming.beds', { beds: [{ ...bedsAt(g, FARM)[0]!, growth: 1 }] });
    const before = g.player.inventory['barley-sheaf'] ?? 0;
    does(g, 'harvest', `${FARM}#0`);
    expect((g.player.inventory['barley-sheaf'] ?? 0) - before).toBe(2);
  });

  it('is nobody else’s garden, and a view says which beds are in reach', () => {
    const g = start();
    go(g, 'market.square');
    expect(bedsHere(g, g.player.id)).toEqual([]);
    g.emit('world.position', { place: 'market.square', room: null, x: 0, z: 0, yaw: 0, beside: [`${HOME}#2`, 'aldermere.tansy'] });
    expect(bedsHere(g, g.player.id).map((b) => b.id)).toEqual([`${HOME}#2`]);
    sow(g, 'peas');
    expect(cropOf(g, bedsAt(g, HOME)[2]!)?.id).toBe('peas');
  });

  it('sells seed that suits the world, and buys what you bring', () => {
    const g = start();
    go(g, 'market.square');
    g.emit('time.advance', { to: 9 * 60 });
    const seeds = g.options().filter((o) => o.actionId === 'farming.buy-seed');
    expect(seeds.map((o) => o.key.split('||')[1]).sort()).toEqual([...OLD_CROPS].sort());
    expect(g.perform('farming.buy-seed||wheat').ok).toBe(true);
    expect(g.has(g.player.id, seedOf('wheat'))).toBe(1);
    g.give(g.player.id, 'cabbage', 30);
    const money = g.stat(g.player.id, 'money');
    expect(goodsFor(g, g.player.id, g.world.places['market.square']!)[0]).toMatchObject({ id: 'cabbage', have: 30, each: 1 });
    expect(g.perform('core-life.sell-goods||cabbage').ok).toBe(true);
    expect(g.stat(g.player.id, 'money')).toBeCloseTo(money + 24, 1);
    expect(g.player.inventory.cabbage).toBe(6);
    expect(g.perform('core-life.sell-goods||cabbage').ok).toBe(false);
  });

  it('turns the fields through their year, and wants hands for each part of it', () => {
    const g = start();
    const seen = new Set<string>();
    for (let d = 0; d < 28; d++) {
      seen.add(fieldNow(g, FARM).stage);
      g.world.time += 1440;
    }
    expect([...seen].sort()).toEqual(['green', 'ploughed', 'ripe', 'sprouting', 'stubble']);
    const h = start();
    go(h, FARM);
    h.emit('time.advance', { to: 9 * 60 });
    rested(h);
    const [option] = h.options().filter((o) => o.actionId === 'farming.help');
    expect(option!.enabled).toBe(true);
    expect(h.perform(option!.key).ok).toBe(true);
    expect(h.options().find((o) => o.actionId === 'farming.help')!.enabled).toBe(false);
  });

  it('can take as long as it really does', () => {
    const g = start({ 'farming.pace': 'real' });
    go(g, HOME);
    sow(g, 'carrots');
    expect(daysLeft(g, bedsAt(g, HOME)[0]!)).toBe(56);
  });

  it('has room for a few beds in the city, where homes have none', () => {
    const city = contentOf('city');
    const g = Game.create(city, 'city.new-in-town', { seed: 3, player });
    expect(bedsAt(g, 'riverside.park')).toHaveLength(6);
    expect(bedsAt(g, g.player.homeId!)).toHaveLength(0);
  });
});

describe('a garden of your own', () => {
  const stand = (g: Game, soft = true, home = true, x = 30.4, z = 12) =>
    setWorldPosition(g, { place: g.player.location, room: null, x, z: z - 1.8, yaw: 0, beside: [spotToken({ x, z, soft, home })] });
  const options = (g: Game, action: string) => g.options(g.player.id, { action: `farming.${action}` });

  it('is dug with a spade, sown, picked for seed and turfed over', () => {
    const g = start();
    go(g, HOME);
    stand(g);
    expect(options(g, 'make')).toHaveLength(0);
    g.give(g.player.id, 'spade', 1);
    stand(g, false);
    expect(options(g, 'make')).toHaveLength(0);
    stand(g);
    rested(g);
    expect(does(g, 'make', 'dig').ok).toBe(true);
    const [bed] = ownBeds(g.world);
    expect(bed).toMatchObject({ own: g.player.id, home: HOME, at: { x: 30.4, z: 12 } });
    const near = () => setWorldPosition(g, { place: g.player.location, room: null, x: 30, z: 11, yaw: 0, beside: [bed!.id] });
    near();
    expect(bedsHere(g, g.player.id).map((b) => b.id)).toEqual([bed!.id]);
    sow(g, 'peas');
    const saved = () => savedBeds(g.world)[bed!.id]!;
    expect(saved()).toMatchObject({ crop: 'peas', at: { x: 30.4, z: 12 } });
    g.emit('farming.beds', { beds: [{ ...saved(), growth: 1 }] });
    rested(g);
    expect(does(g, 'seed', bed!.id).ok).toBe(true);
    expect(g.has(g.player.id, seedOf('peas'))).toBe(3);
    expect(saved()).toMatchObject({ own: g.player.id, at: { x: 30.4, z: 12 } });
    expect(saved().crop).toBeUndefined();
    expect(savedBeds(Game.load(c, g.save()).game.world)).toEqual(savedBeds(g.world));
    expect(savedBeds(Game.replay(c, g.log).world)).toEqual(savedBeds(g.world));
    expect(does(g, 'unmake', bed!.id).ok).toBe(true);
    expect(ownBeds(g.world)).toHaveLength(0);
  });

  it('is nobody else’s to pick, but shared with whoever you live with', () => {
    const g = start();
    const bed = { id: 'plot.1.1#0', growth: 1, crop: 'peas', water: 50, weeds: 0, health: 100, own: 'somebody', at: { x: 1, z: 1 } };
    expect(sharesBed(g, g.player.id, bed)).toBe(false);
    expect(sharesBed(g, g.player.id, { ...bed, home: g.player.homeId! })).toBe(true);
  });

  it('is a raised bed outside the door where there is no soil, and comes up again', () => {
    const city = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
    const g = Game.create(city, 'city.new-in-town', { seed: 3, player });
    go(g, g.player.homeId!);
    expect(options(g, 'make')).toHaveLength(0);
    g.give(g.player.id, 'raised-bed', 2);
    for (const _ of [1, 2]) {
      rested(g);
      expect(does(g, 'make', 'yard').ok).toBe(true);
    }
    expect(ownBeds(g.world).map((b) => b.id)).toEqual([`yard.${g.player.homeId}#0`, `yard.${g.player.homeId}#1`]);
    sow(g, 'tulips');
    expect(bedsHere(g, g.player.id).filter((b) => b.crop)).toHaveLength(1);
    const empty = bedsHere(g, g.player.id).find((b) => !b.crop)!;
    expect(does(g, 'unmake', empty.id).ok).toBe(true);
    expect(g.has(g.player.id, 'raised-bed')).toBe(1);
  });
});
