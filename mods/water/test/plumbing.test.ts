import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { breakLine, mendLines, shutOffGas } from '@lifesim/mod-power';
import { backedAt, dryAt, hotWaterAt, isStopcockOff, lateralBackedAt, waterStops } from '@lifesim/mod-core-life';
import {
  blockedLateralsIn,
  blockLateral,
  clearLateral,
  openSewer,
  parseLateralTag,
  sewerFlowOf,
  sewerId,
  sewerPlace,
  sewerStreetOf,
  stopcockToken,
  toggleStopcock,
  lateralToken,
} from '../src/index';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const OPTIONS = {
  'world.season-days': '0',
  'world.first-season': 'summer',
  'power.cuts': 'never',
  'water.trouble': 'never',
  'gas.cuts': 'never',
};
const start = (options = {}) => Game.create(content, 'city.new-in-town', { seed: 5, player, options: { ...OPTIONS, ...options } });
const setting = (id: string) => loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, id, DEFAULT_MODS, DEFAULT_MODS)).content;
const home = (g: Game) => g.world.places[g.player.homeId!]!;
const goHome = (g: Game) => g.emit('move', { who: g.player.id, to: g.player.homeId! });

describe('connected building plumbing', () => {
  it('tracks hot water from gas boiler, electric heater, and wood range without blocking cold showers', () => {
    const g = start();
    g.advance(30);
    goHome(g);
    const id = home(g).id;
    expect(hotWaterAt(g.world, id)).toMatchObject({ hot: true, source: 'gas-boiler' });

    // Shut off building gas -> boiler goes cold, but cold showers remain available.
    shutOffGas(g, id, true);
    expect(hotWaterAt(g.world, id)).toMatchObject({ hot: false, source: 'gas-boiler', why: expect.stringMatching(/no gas/) });
    expect(waterStops(g, 'core-life.shower', id)).toBeNull();
    shutOffGas(g, id, false);
    expect(hotWaterAt(g.world, id).hot).toBe(true);

    // Cut district power in modern natural-gas era -> boiler loses ignition power.
    breakLine(g, `mains:${home(g).district}`, 'storm', { hours: 5 });
    expect(hotWaterAt(g.world, id)).toMatchObject({ hot: false, source: 'gas-boiler', why: expect.stringMatching(/power/) });
    mendLines(g, [`mains:${home(g).district}`]);
    expect(hotWaterAt(g.world, id).hot).toBe(true);

    // Medieval Aldermere heats water over the hearth.
    const old = Game.create(setting('aldermere'), 'aldermere.cottage', { seed: 5, player });
    old.advance(30);
    expect(hotWaterAt(old.world, old.player.homeId!)).toMatchObject({ hot: false, source: 'wood-range' });
  });

  it('turns off and restores a single building stopcock without affecting neighbours', () => {
    const g = start();
    g.advance(30);
    goHome(g);
    const id = home(g).id;
    const neighbour = Object.values(g.world.places).find((p) => p.id !== id && p.district === home(g).district && p.viewpoint === 'interior')!;

    expect(toggleStopcock(g, id, true)).toBe(true);
    expect(isStopcockOff(g.world, id)).toBe(true);
    expect(dryAt(g.world, id)).toMatch(/stopcock/);
    expect(dryAt(g.world, neighbour.id)).toBeNull();
    expect(stopcockToken(id)).toBe(`stopcock:${encodeURIComponent(id)}`);

    const act = g.options(g.player.id, { action: 'water.stopcock' })[0]!;
    expect(act.label).toMatch(/Turn on/);
    expect(g.perform(act.key).ok).toBe(true);
    expect(isStopcockOff(g.world, id)).toBe(false);
    expect(dryAt(g.world, id)).toBeNull();
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('backs up only the connected building when its sewer lateral blocks, and clears from inside the tunnel', () => {
    const g = start();
    g.advance(30);
    const id = home(g).id;
    const dist = home(g).district;
    const neighbour = Object.values(g.world.places).find((p) => p.id !== id && p.district === dist && p.viewpoint === 'interior')!;

    blockLateral(g, id, 'blocked', { hours: 10 });
    expect(lateralBackedAt(g.world, id)).not.toBeNull();
    expect(backedAt(g.world, id)).not.toBeNull();
    expect(backedAt(g.world, neighbour.id)).toBeNull();
    expect(waterStops(g, 'core-life.shower', id)).toMatch(/drain/);
    expect(waterStops(g, 'core-life.shower', neighbour.id)).toBeNull();
    expect(blockedLateralsIn(g.world, dist).map((b) => b.placeId)).toEqual([id]);
    expect(lateralToken(id)).toBe(`lateral:${encodeURIComponent(id)}`);

    // Clearing from home works immediately.
    goHome(g);
    g.setStats(g.player.id, { 'need.energy': 90 });
    const homeClear = g.options(g.player.id, { action: 'water.clear-lateral' })[0]!;
    expect(homeClear.enabled).toBe(true);
    expect(g.perform(homeClear.key).ok).toBe(true);
    expect(lateralBackedAt(g.world, id)).toBeNull();
    expect(backedAt(g.world, id)).toBeNull();

    // Block again and verify clearing from the sewer tunnel room carrying this building's lateral.
    blockLateral(g, id, 'blocked', { hours: 10 });
    const sewer = openSewer(g, dist)!;
    const room = sewer.rooms!.find((r) => (r.tags ?? []).some((t) => parseLateralTag(t)?.placeId === id))!;
    expect(room).toBeTruthy();
    g.emit('move', { who: g.player.id, to: sewerId(dist) });
    g.setFlag(g.player.id, 'rooms', { [sewerId(dist)]: room.id } as never);
    g.setStats(g.player.id, { 'need.energy': 90 });
    const sewerClear = g.options(g.player.id, { action: 'water.clear-lateral' })[0]!;
    expect(sewerClear.enabled).toBe(true);
    expect(g.perform(sewerClear.key).ok).toBe(true);
    expect(lateralBackedAt(g.world, id)).toBeNull();

    clearLateral(g, id);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('builds street-mapped sewer tunnels with street names, flow direction, and lateral tags', () => {
    const g = start();
    g.advance(30);
    const place = sewerPlace(g.world, 'oldtown')!;
    const ids = place.rooms!.map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining(['shaft', 'tunnel', 'north-street', 'south-street', 'cross-main']));
    expect(sewerStreetOf(place.rooms!.find((r) => r.id === 'north-street')!)).toBe('North Street');
    expect(sewerFlowOf(place.rooms!.find((r) => r.id === 'tunnel')!)).toBe('east');
    const lats = place.rooms!.flatMap((r) => (r.tags ?? []).map(parseLateralTag).filter((x): x is NonNullable<typeof x> => !!x));
    expect(lats.length).toBeGreaterThan(0);
  });
});
