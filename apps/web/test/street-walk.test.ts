import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, residentOnStreet, streetDoor, streetPath, tripOf } from '@lifesim/bundled';
import { Game, loadMods, MINUTES_PER_DAY, TICK } from '@lifesim/engine';
import { OpenWorld } from '../src/lib/world/open-world';

const worlds = [
  ['city.new-in-town', loadMods(BUNDLED_MODS, DEFAULT_MODS).content],
  ['town.cottage', loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS)).content],
] as const;

describe.each(worlds)('residents on the street (%s)', (scenario, content) => {
  const start = () => Game.create(content, scenario, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });

  it('walks clear of buildings, cars, lamps and water, without jumping', () => {
    const g = start();
    const open = new OpenWorld(g.world);
    const seen = new Set<string>();
    let points = 0;
    let bumps = 0;
    const where: string[] = [];
    while (g.world.time < 5 * MINUTES_PER_DAY) {
      g.advance(TICK);
      for (const c of Object.values(g.world.characters)) {
        const trip = tripOf(c);
        if (!trip || seen.has(`${c.id}:${trip.start}`)) continue;
        seen.add(`${c.id}:${trip.start}`);
        let last: { x: number; z: number; t: number } | null = null;
        for (let t = trip.start; t < trip.until; t += 0.1) {
          const at = residentOnStreet(g.world, c.id, t);
          if (!at) {
            last = null;
            continue;
          }
          points++;
          if (open.blocked(at.x, at.z, 0.2)) {
            bumps++;
            where.push(`${trip.from}->${trip.to} ${at.x.toFixed(1)},${at.z.toFixed(1)}`);
          }
          if (last) expect(Math.hypot(at.x - last.x, at.z - last.z)).toBeLessThan(2.4);
          last = { ...at, t };
        }
      }
    }
    expect(points).toBeGreaterThan(1000);
    expect(bumps / points, [...new Set(where)].slice(0, 12).join('\n')).toBeLessThan(0.01);
  });

  it('can walk between any two doors of a district', () => {
    const g = start();
    const places = Object.values(g.world.places).filter((p) => streetDoor(g.world, p.id, 'x'));
    let pairs = 0;
    for (const a of places)
      for (const b of places) {
        if (a.id === b.id || a.district !== b.district || a.kind === 'airfield' || b.kind === 'airfield') continue;
        pairs++;
        expect(streetPath(streetDoor(g.world, a.id, 'x')!, streetDoor(g.world, b.id, 'x')!), `${a.id} -> ${b.id}`).not.toBeNull();
      }
    expect(pairs).toBeGreaterThan(10);
    // An airfield has a tile to itself: people come and go by its own stop, along its own pavement.
    for (const p of places.filter((q) => q.kind === 'airfield')) {
      const door = streetDoor(g.world, p.id, 'x')!;
      expect(streetPath(door, { ...door, x: door.x + 12 })).not.toBeNull();
    }
  });
});
