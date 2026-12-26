import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { breakLine, mendLines } from '@lifesim/mod-power';
import { backedAt, dryAt, foulAt, keepWater, keptAt, KEPT_MOST, tapsOf, waterStops } from '@lifesim/mod-core-life';
import { breakPipe, mendPipes, netOf, netsOf, pumpsRun, towerNow, troublesOf, sewerId, unreportedLeaks } from '../src/index';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const OPTIONS = { 'world.season-days': '0', 'world.first-season': 'summer', 'power.cuts': 'never', 'water.trouble': 'never' };
const start = (options = {}) => Game.create(content, 'city.new-in-town', { seed: 5, player, options: { ...OPTIONS, ...options } });
const place = (id: string) => loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, id, DEFAULT_MODS, DEFAULT_MODS)).content;
const home = (g: Game) => g.world.places[g.player.homeId!]!;
const goHome = (g: Game) => g.emit('move', { who: g.player.id, to: g.player.homeId! });
const option = (g: Game, id: string) => g.options(g.player.id, { action: id })[0];

describe('a town’s water', () => {
  it('runs everywhere on an ordinary day, and replays the same', () => {
    const g = start();
    g.advance(24 * 60);
    expect(netsOf(g.world).map((n) => n.id)).toEqual(['linden']);
    expect(dryAt(g.world, home(g).id)).toBeNull();
    expect(tapsOf(g.world).dry).toEqual({});
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('stops where a main bursts, until it is mended, and nothing there works without it', () => {
    const g = start();
    goHome(g);
    g.setStats(g.player.id, { 'need.hygiene': 20 });
    expect(option(g, 'core-life.shower')).toMatchObject({ enabled: true });
    breakPipe(g, `main:${home(g).district}`, 'worn', { hours: 5 });
    expect(dryAt(g.world, home(g).id)).toMatch(/burst/);
    expect(option(g, 'core-life.shower')).toMatchObject({ enabled: false, reason: expect.stringMatching(/taps are dry/) });
    const other = Object.values(g.world.places).find((p) => p.district !== home(g).district && netOf(g.world, p.district))!;
    expect(dryAt(g.world, other.id)).toBeNull();
    // Ringing up brings them sooner, once.
    const until = troublesOf(g.world)[0]!.until;
    expect(g.perform('water.report||').ok).toBe(true);
    expect(troublesOf(g.world)[0]!.until).toBeLessThan(until);
    expect(unreportedLeaks(g, home(g).district)).toEqual([]);
    g.advance(6 * 60);
    expect(dryAt(g.world, home(g).id)).toBeNull();
  });

  it('lives off the tower when the pumps have no power, and then off nothing', () => {
    const g = start({ 'water.trouble': 'some' });
    const net = netsOf(g.world)[0]!;
    breakLine(g, `mains:${net.works.powered}`, 'storm', { hours: 30 });
    g.advance(15);
    expect(pumpsRun(g.world, net)).toBe(false);
    expect(dryAt(g.world, home(g).id)).toBeNull();
    g.advance(5 * 60);
    expect(towerNow(g.world, net)).toBeGreaterThan(0.3);
    expect(towerNow(g.world, net)).toBeLessThan(0.7);
    g.advance(6 * 60);
    expect(towerNow(g.world, net)).toBe(0);
    expect(dryAt(g.world, home(g).id)).toMatch(/no power for the pumps/);
    mendLines(g, [`mains:${net.works.powered}`]);
    g.advance(60);
    expect(dryAt(g.world, home(g).id)).toBeNull();
    expect(towerNow(g.world, net)).toBeGreaterThan(0);
  });

  it('comes back up the drains when nothing lifts it to the works', () => {
    const g = start();
    const net = netsOf(g.world)[0]!;
    breakLine(g, `mains:${net.sewage!.powered}`, 'storm', { hours: 30 });
    g.advance(3 * 60);
    expect(backedAt(g.world, home(g).id)).toBeNull();
    g.advance(4 * 60);
    expect(backedAt(g.world, home(g).id)?.why).toMatch(/no power/);
    expect(waterStops(g, 'core-life.shower', home(g).id)).toMatch(/drain/);
    // You can still have a glass of water.
    expect(waterStops(g, 'core-life.drink-water', home(g).id)).toBeNull();
    mendLines(g, [`mains:${net.sewage!.powered}`]);
    g.advance(15);
    expect(backedAt(g.world, home(g).id)).toBeNull();
  });

  it('is not to be drunk straight from the tap after a storm, unless you must', () => {
    const g = start();
    goHome(g);
    breakPipe(g, `foul:${home(g).district}`, 'storm');
    expect(foulAt(g.world, home(g).id)).not.toBeNull();
    expect(option(g, 'core-life.drink-water')!.label).toMatch(/anyway/);
    expect(g.perform('water.boil||').ok).toBe(true);
    expect(keptAt(g.world, home(g).id)).toBe(4);
    expect(option(g, 'core-life.drink-water')!.label).not.toMatch(/anyway/);
    g.perform('core-life.drink-water||');
    expect(keptAt(g.world, home(g).id)).toBe(3);
  });

  it('can be put by before it stops, and brought round after', () => {
    const g = start();
    goHome(g);
    expect(option(g, 'water.fill')).toBeUndefined();
    breakPipe(g, `sewer:${home(g).district}`, 'blocked', { hours: 1 });
    expect(g.perform('water.fill||').ok).toBe(true);
    mendPipes(g, [`sewer:${home(g).district}`]);
    breakPipe(g, `main:${home(g).district}`, 'worn', { hours: 40 });
    g.setStats(g.player.id, { 'need.hygiene': 20, 'need.energy': 90 });
    expect(g.perform('core-life.shower||').ok).toBe(true);
    expect(g.stat(g.player.id, 'need.hygiene')).toBeGreaterThan(90);
    expect(keptAt(g.world, home(g).id)).toBe(68);
    keepWater(g, home(g).id, 0);
    g.advance(120);
    g.setStats(g.player.id, { 'need.hygiene': 20, 'need.energy': 90 });
    expect(option(g, 'core-life.shower')!.enabled).toBe(false);
    expect(option(g, 'water.fetch')!.label).toMatch(/tanker/);
    g.perform('water.fetch||');
    expect(option(g, 'core-life.shower')!.enabled).toBe(true);
  });

  it('freezes in the wall on a bitter night, and thaws with some patience', () => {
    const g = start();
    goHome(g);
    g.emit('world.taps', { frozen: { [home(g).id]: g.world.time } });
    expect(dryAt(g.world, home(g).id)).toMatch(/frozen/);
    expect(g.perform('water.thaw||').ok).toBe(true);
    expect(dryAt(g.world, home(g).id)).toBeNull();
  });

  it('goes wrong by itself only for those who asked for it', () => {
    const calm = start();
    const rough = start({ 'water.trouble': 'often' });
    const seen = new Set<string>();
    for (let d = 0; d < 40; d++) {
      calm.advance(6 * 60);
      rough.advance(6 * 60);
      for (const t of troublesOf(rough.world)) seen.add(t.id);
      expect(troublesOf(calm.world)).toEqual([]);
    }
    expect(seen.size).toBeGreaterThan(0);
  });
});

describe('water without pipes', () => {
  it('is fetched from the well in Withybrook, and what is in the house gets used', () => {
    const g = Game.create(place('aldermere'), 'aldermere.cottage', { seed: 5, player });
    g.advance(30);
    goHome(g);
    const at = home(g).id;
    expect(keptAt(g.world, at)).toBe(60);
    keepWater(g, at, 0);
    g.setStats(g.player.id, { 'need.hygiene': 20, 'need.energy': 90 });
    expect(option(g, 'core-life.shower')).toMatchObject({ enabled: false, reason: expect.stringMatching(/Fetch some/) });
    expect(option(g, 'water.fetch')!.label).toMatch(/well/);
    g.perform('water.fetch||');
    expect(keptAt(g.world, at)).toBe(20);
    g.perform('core-life.shower||');
    expect(keptAt(g.world, at)).toBe(8);
    for (let i = 0; i < 9; i++) g.perform('water.fetch||');
    expect(keptAt(g.world, at)).toBeLessThanOrEqual(KEPT_MOST);
    // The bath-house has its own.
    const baths = Object.values(g.world.places).find((p) => p.tags.includes('public-shower'))!;
    expect(waterStops(g, 'core-life.shower', baths.id)).toBeNull();
  });
  it('needs no carrying for those who would rather not', () => {
    const g = Game.create(place('aldermere'), 'aldermere.cottage', { seed: 5, player, options: { 'water.carry': false } });
    g.advance(30);
    expect(waterStops(g, 'core-life.shower', home(g).id)).toBeNull();
    expect(keptAt(g.world, home(g).id)).toBe(0);
  });
  it('is pumped by hand on the Row, and goes round and round on a station', () => {
    const row = Game.create(place('wrenfield'), 'wrenfield.the-row', { seed: 5, player });
    row.advance(30);
    goHome(row);
    expect(option(row, 'water.fetch')!.label).toMatch(/pump/);
    const ship = Game.create(place('farlight'), 'farlight.marigold', { seed: 5, player });
    ship.advance(30);
    expect(netsOf(ship.world).every((n) => n.inside)).toBe(true);
    expect(ship.runtimeProblems).toEqual([]);
  });
});

describe('the sewers', () => {
  const down = () => {
    const g = start();
    const park = Object.values(g.world.places).find((p) => p.viewpoint === 'exterior' && netOf(g.world, p.district))!;
    g.emit('move', { who: g.player.id, to: park.id });
    expect(g.perform('water.climb-down||').ok).toBe(true);
    return { g, district: park.district };
  };
  it('can be climbed into, and dug clear by hand', () => {
    const { g, district } = down();
    expect(g.player.location).toBe(sewerId(district));
    expect(option(g, 'water.unblock')).toBeUndefined();
    breakPipe(g, `sewer:${district}`, 'blocked', { hours: 9 });
    const before = g.stat(g.player.id, 'need.hygiene');
    g.setStats(g.player.id, { 'need.energy': 90 });
    expect(g.perform('water.unblock||').ok).toBe(true);
    expect(troublesOf(g.world)).toEqual([]);
    expect(tapsOf(g.world).backed).toEqual({});
    expect(g.stat(g.player.id, 'need.hygiene')).toBeLessThan(before);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
  it('are no place to be when a storm comes', () => {
    const { g, district } = down();
    breakPipe(g, `sewer:${district}`, 'storm', { hours: 4 });
    g.advance(15);
    expect(g.player.flags.sewerFull).toBe(true);
    const park = Object.values(g.world.places).find((p) => p.viewpoint === 'exterior' && p.district === district)!;
    g.emit('move', { who: g.player.id, to: park.id });
    expect(option(g, 'water.climb-down')).toMatchObject({ enabled: false, reason: expect.stringMatching(/top rung/) });
  });
  it('are not there where there are none', () => {
    const g = Game.create(place('aldermere'), 'aldermere.cottage', { seed: 5, player, options: { 'water.trouble': 'never' } });
    const out = Object.values(g.world.places).find((p) => p.viewpoint === 'exterior')!;
    g.emit('move', { who: g.player.id, to: out.id });
    expect(option(g, 'water.climb-down')).toBeUndefined();
  });
});
