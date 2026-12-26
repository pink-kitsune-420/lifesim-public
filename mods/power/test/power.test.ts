import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { cutIn, flowOf, hasPower, joinedUp, lightsWork, outOfOrder } from '@lifesim/mod-core-life';
import { breakLine, faultsOf, flowNow, gridOf, gridsOf, linesOf, mendLines, outputOf, STATIONS, sunOver } from '../src/index';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const setting = (id: string) => loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, id, DEFAULT_MODS, DEFAULT_MODS)).content;
const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const OPTIONS = { 'world.season-days': '0', 'world.first-season': 'summer', 'power.cuts': 'never' };
const start = (options = {}) => Game.create(content, 'city.new-in-town', { seed: 5, player, options: { ...OPTIONS, ...options } });
const home = (g: Game) => g.world.places[g.player.homeId!]!;

describe('a net of lines', () => {
  const lines = [
    { id: 'ab', a: 'a', b: 'b' },
    { id: 'bc', a: 'b', b: 'c' },
  ];
  it('joins up what the lines still hold together', () => {
    const points = ['a', 'b', 'c'].map((id) => ({ id }));
    expect(joinedUp(points, lines, new Set()).length).toBe(1);
    expect(joinedUp(points, lines, new Set(['bc'])).length).toBe(2);
    expect(joinedUp(points, lines, new Set(['b'])).length).toBe(2);
  });
  it('leaves out whoever matters least when there is too little, and says so', () => {
    const points = [
      { id: 'a', gives: 5 },
      { id: 'b', takes: 4, matters: 1 },
      { id: 'c', takes: 4, matters: 2 },
    ];
    const f = flowOf(points, lines);
    expect(f.fed).toEqual({ b: 'short', c: 'yes' });
    expect(f.used).toEqual({ a: 4 });
    expect(flowOf(points, lines, new Set(['ab'])).fed).toEqual({ b: 'cut', c: 'cut' });
  });
});

describe('a town’s electricity', () => {
  it('reaches every district of the city, from all five kinds of station', () => {
    const g = start();
    const grid = gridOf(g.world, home(g).district)!;
    expect(new Set(grid.stations.map((s) => s.kind))).toEqual(new Set(['wind', 'solar', 'nuclear', 'hydro', 'coal']));
    for (const t of [0, 6, 12, 18]) {
      while (Math.floor((g.world.time % 1440) / 60) !== t) g.advance(15);
      expect(Object.values(flowNow(g.world, grid).fed).every((f) => f === 'yes')).toBe(true);
    }
    expect(hasPower(g.world, home(g).id)).toBe(true);
  });

  it('gives what the sky gives', () => {
    const g = start();
    const solar = gridsOf(g.world)[0]!.stations.find((s) => s.kind === 'solar')!;
    while (g.world.time % 1440 !== 0) g.advance(15);
    expect(outputOf(g.world, solar)).toBe(0);
    g.advance(12 * 60);
    expect(sunOver(g.world)).toBeGreaterThan(0.1);
    for (const k of STATIONS) {
      const n = k.gives(g.world, 'x');
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
    }
  });

  it('goes out in one district when its line does, and the cooker with it, until somebody has put it back up', () => {
    const g = start();
    const at = home(g);
    breakLine(g, `mains:${at.district}`, 'storm', { hours: 3 });
    expect(cutIn(g.world, at.district)?.why).toMatch(/storm/);
    expect(lightsWork(g.world, at.id)).toBe(false);
    expect(outOfOrder(g, at.id, 'tv')).toBe(true);
    expect(outOfOrder(g, at.id, 'shower')).toBe(false);
    const other = Object.keys(g.world.districts).find((d) => d !== at.district)!;
    expect(cutIn(g.world, other)).toBeNull();
    g.advance(200);
    expect(faultsOf(g.world)).toHaveLength(0);
    expect(hasPower(g.world, at.id)).toBe(true);
    expect(outOfOrder(g, at.id, 'tv')).toBe(false);
  });

  it('goes round the other way when one high line is down', () => {
    const g = start();
    const grid = gridsOf(g.world)[0]!;
    const high = linesOf(grid).filter((l) => l.what === 'high');
    breakLine(g, high[0]!.id, 'tree');
    expect(Object.keys(cutIn(g.world, grid.districts[0]) ?? {})).toEqual([]);
    mendLines(g, [high[0]!.id]);
    expect(faultsOf(g.world)).toHaveLength(0);
  });

  it('is shared out when there isn’t enough of it', () => {
    const g = start({ 'power.cuts': 'some' });
    const grid = gridsOf(g.world)[0]!;
    for (const s of grid.stations) if (s.kind !== 'wind') breakLine(g, s.id, 'trip', { hours: 48 });
    const out = grid.districts.filter((d) => cutIn(g.world, d));
    expect(out.length).toBeGreaterThan(0);
    expect(out.length).toBeLessThan(grid.districts.length);
    expect(cutIn(g.world, out[0])?.why).toMatch(/turns/);
  });

  it('is put back sooner for whoever rings up', () => {
    const g = start();
    const line = `mains:${home(g).district}`;
    breakLine(g, line, 'worn', { hours: 6 });
    const was = faultsOf(g.world)[0]!.until;
    g.perform('power.report||');
    expect(faultsOf(g.world)[0]!.until).toBeLessThan(was);
    expect(g.options().find((o) => o.actionId === 'power.report')?.enabled ?? false).toBe(false);
  });

  it('lasts longer in a home with a battery, and starts up from a can of petrol with a generator', () => {
    const g = start();
    const at = home(g);
    g.emit('home.furnish', { place: at.id, item: 'home-battery' });
    breakLine(g, `mains:${at.district}`, 'worn', { hours: 20 });
    expect(lightsWork(g.world, at.id)).toBe(true);
    g.advance(6 * 60);
    expect(lightsWork(g.world, at.id)).toBe(true);
    g.advance(4 * 60);
    expect(lightsWork(g.world, at.id)).toBe(false);
    expect(cutIn(g.world, at.district)).not.toBeNull();
    g.emit('home.furnish', { place: at.id, item: 'home-generator' });
    g.give('player', 'petrol-can', 1);
    g.emit('move', { who: 'player', to: at.id });
    g.perform('power.generator||');
    expect(lightsWork(g.world, at.id)).toBe(true);
  });

  it('plays back the same', () => {
    const g = start({ 'power.cuts': 'often' });
    breakLine(g, `mains:${home(g).district}`, 'storm');
    g.advance(3 * 1440);
    const again = Game.replay(content, g.log);
    expect(again.world.flags.power).toEqual(g.world.flags.power);
    expect(again.world.flags.mains).toEqual(g.world.flags.mains);
  });

  it('is laid in a life that began before there was any', () => {
    const g = start();
    delete g.world.flags.power;
    expect(gridsOf(g.world)).toHaveLength(0);
    g.advance(15);
    expect(gridsOf(g.world)).toHaveLength(1);
  });
});

describe('other worlds', () => {
  it('have none where it hasn’t been thought of', () => {
    const c = setting('aldermere');
    expect(c.isLoaded('power')).toBe(false);
    const g = Game.create(c, 'aldermere.cottage', { seed: 5, player });
    expect(hasPower(g.world, g.player.location)).toBe(true);
  });
  it('have lost it, and can get it back', () => {
    const g = Game.create(setting('wrenfield'), 'wrenfield.the-row', { seed: 5, player });
    // Dark from the first moment, not from the first tick.
    expect(cutIn(g.world, 'the-row')?.gone).toBe(true);
    g.advance(15);
    const shop = Object.values(g.world.places).find((p) => p.tags.includes('workshop'))!;
    // Nobody there needs any: they have done without for weeks.
    expect(hasPower(g.world, shop.id)).toBe(true);
    expect(lightsWork(g.world, shop.id)).toBe(false);
    for (const [item, n] of Object.entries({ 'spare-parts': 13, 'scrap-metal': 5, cord: 2, nails: 3 })) g.give('player', item, n);
    g.emit('move', { who: 'player', to: shop.id });
    for (let i = 0; i < 3; i++) {
      g.setStats('player', { 'need.energy': 100, 'need.food': 100 });
      g.perform('power.revive||wrenfield.row');
    }
    expect(lightsWork(g.world, shop.id)).toBe(true);
    expect(cutIn(g.world, 'old-town')?.gone).toBe(true);
  });
  it('run on a reactor each', () => {
    const g = Game.create(setting('farlight'), 'farlight.marigold', { seed: 5, player });
    g.advance(15);
    expect(gridsOf(g.world).length).toBe(3);
    expect(cutIn(g.world, 'promenade')).toBeNull();
    breakLine(g, 'farlight.reactor', 'trip', { hours: 1 });
    expect(cutIn(g.world, 'promenade')).not.toBeNull();
    expect(cutIn(g.world, 'tessel')).toBeNull();
  });
});
