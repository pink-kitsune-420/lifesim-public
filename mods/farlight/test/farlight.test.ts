import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, CHUNK_METRES, DEFAULT_MODS, genreOf, groundAt, modsForSetting, worldKitOf, worldMapChunkDb } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { flightMinutes, portAt, voyageOf } from '@lifesim/mod-spacecraft';
import { farlight, PASSAGE, PLACES, RESIDENTS, SHIP } from '../src';

const ids = modsForSetting(BUNDLED_MODS, 'farlight', DEFAULT_MODS, DEFAULT_MODS);
const { content } = loadMods(BUNDLED_MODS, ids);
const newGame = (options: Record<string, string> = {}) =>
  Game.create(content, 'farlight.marigold', { seed: 7, options, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const go = (g: Game, to: string) => g.emit('move', { who: g.player.id, to });
const course = (g: Game) => g.options().find((o) => o.key.startsWith('spacecraft.course') && o.label.includes('Oriel'))!;

describe('Farlight', () => {
  it('is a space game pack of its own, with adults of several kinds', () => {
    expect(genreOf(farlight).id).toBe('space');
    for (const id of farlight.conflicts!) expect(ids).not.toContain(id);
    const g = newGame();
    for (const c of Object.values(g.world.characters)) expect(c.age).toBeGreaterThanOrEqual(18);
    for (const r of RESIDENTS)
      for (const b of r.routine)
        expect(
          PLACES.some((p) => p.id === b.at),
          `${r.id}: ${b.at}`,
        ).toBe(true);
  });

  it('keeps the station and the planet apart on the map, each built in its own way', () => {
    const g = newGame();
    const at = (id: string) => worldMapChunkDb.placeWorldCoords(g.world, id)!;
    expect(Math.abs(at('far.perihelion').cx - at('docks.office').cx)).toBe(1);
    expect(Math.abs(at('far.perihelion').cx - at('tessel.low-lamp').cx) * CHUNK_METRES).toBeGreaterThan(5000);
    expect(worldMapChunkDb.getChunk(g.world, at('far.perihelion').cx, 2)).toMatchObject({ kind: 'space', deck: [] });
    expect(worldMapChunkDb.getChunk(g.world, at('tessel.low-lamp').cx, 2).kit).toBe('otherworld');
    expect(worldKitOf(g.world)?.id).toBe('station');
    go(g, 'tessel.low-lamp');
    expect(worldKitOf(g.world)?.id).toBe('otherworld');
  });

  it('offers no walk from one ground to another', () => {
    const g = newGame();
    const to = () =>
      g
        .options()
        .filter((o) => o.key.startsWith('core-life.travel'))
        .map((o) => o.key.split(':').at(-1));
    expect(to()).toContain('far.perihelion');
    expect(to()).not.toContain('tessel.low-lamp');
    go(g, 'tessel.low-lamp');
    expect(to()).toContain('landing.hut');
    expect(to()).not.toContain(SHIP);
  });

  it('flies the whole ship there, with Pip aboard, and lands it on the other side', () => {
    const g = newGame();
    const money = g.stat(g.player.id, 'money');
    expect(course(g).enabled).toBe(true);
    expect(g.perform(course(g).key).ok).toBe(true);
    expect(g.world.places[SHIP]!.district).toBe(PASSAGE);
    expect(groundAt(g.world)?.id).toBe('passage');
    expect(g.stat(g.player.id, 'money')).toBeLessThan(money);
    expect(course(g)?.enabled ?? false).toBe(false);
    expect(g.options().some((o) => o.key.startsWith('core-life.travel'))).toBe(false);
    g.advance(60 * 6);
    expect(voyageOf(g.world, SHIP)).toBeNull();
    expect(g.world.places[SHIP]!.district).toBe('landing');
    expect(g.player.location).toBe(SHIP);
    expect(g.char('pip').location).toBe(SHIP);
    expect(portAt(g, g.world.places[SHIP]!)?.id).toBe('oriel');
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('gets there in minutes at lightspeed', () => {
    const g = newGame({ 'spacecraft.travel': 'lightspeed' });
    const [a, b] = ['farlight', 'oriel'].map((id) => content.customRegistry<{ id: string }>('ports')!.get(id)!) as never[];
    expect(flightMinutes(g, a!, b!)).toBe(10);
    g.perform(course(g).key);
    expect(voyageOf(g.world, SHIP)).toBeNull();
    expect(g.world.places[SHIP]!.district).toBe('landing');
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('waits for whoever lives aboard', () => {
    const g = newGame();
    g.emit('move', { who: 'pip', to: 'far.garden' });
    g.perform(course(g).key);
    expect(g.char('pip').location).toBe(SHIP);
  });

  it('carries nobody off who only came to visit', () => {
    const g = newGame();
    g.emit('move', { who: 'odile', to: SHIP });
    expect(course(g)).toMatchObject({ enabled: false });
    expect(String(course(g).reason)).toContain('still aboard');
  });

  it('brings a passenger back by shuttle, and leaves the ship behind', () => {
    const g = newGame();
    go(g, 'docks.office');
    const shuttle = g.options().find((o) => o.key.startsWith('spacecraft.shuttle'))!;
    expect(g.perform(shuttle.key).ok).toBe(true);
    expect(g.player.location).toBe('landing.hut');
    expect(g.world.places[SHIP]!.district).toBe('docks');
  });

  it('keeps everyone on their own ground for ten days, and replays the same', () => {
    const g = newGame();
    const home = new Map(RESIDENTS.map((r) => [r.id, g.world.districts[g.world.places[r.home]!.district]!.ground]));
    for (let i = 0; i < 24 * 10; i++) {
      g.advance(60);
      for (const r of RESIDENTS) {
        const at = g.world.places[g.char(r.id).location];
        if (at && at.id !== 'street') expect(g.world.districts[at.district]?.ground, `${r.name} at ${at.id}`).toBe(home.get(r.id));
      }
    }
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });
});
