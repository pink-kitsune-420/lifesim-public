import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, METRES_PER_UNIT, floorplanOfPlace, modsForSetting, roomsOfPlace, worldMapChunkDb } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { buildRoomActivityStations } from '../src/lib/world/activity-stations';
import { OpenWorld } from '../src/lib/world/open-world';
import { buildInteriorZone } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'wrenfield', DEFAULT_MODS, DEFAULT_MODS));
const game = Game.create(content, 'wrenfield.the-row', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const open = new OpenWorld(game.world);
const towns = worldMapChunkDb.curatedChunks(game.world).map((c) => ({ map: c, built: open.chunk(c.cx, c.cy) }));

describe('a ruined world', () => {
  it('is wrecks and weeds outside the wall, and lamps and planters inside it', () => {
    const { map, built } = towns.find((t) => t.map.tended)!;
    const { x, y, w, h } = map.tended!;
    const inside = (o: { x: number; z: number }) =>
      Math.abs(o.x / METRES_PER_UNIT - map.cx * 512 - x) < w / 2 && Math.abs(o.z / METRES_PER_UNIT - map.cy * 512 - y) < h / 2;
    for (const o of built.objects) {
      if (['dead-car', 'dead-lamp', 'dead-bus', 'weeds'].includes(o.kind)) expect(inside(o), o.kind).toBe(false);
      if (o.kind === 'street-lamp') expect(inside(o)).toBe(true);
    }
    const kinds = new Set(towns.flatMap((t) => t.built.objects.map((o) => o.kind)));
    for (const k of ['dead-car', 'dead-bus', 'dead-lamp', 'rubble', 'barricade', 'weeds', 'planter', 'water-tank', 'fire-barrel'] as const)
      expect(kinds, k).toContain(k);
    expect(kinds).not.toContain('car');
  });

  it('can be walked: out of either gate, and up to every door', () => {
    for (const d of towns.flatMap((t) => t.built.doors)) {
      const spot = open.nearestFree(d.x, d.z, 0.3);
      expect(Math.hypot(spot.x - d.x, spot.z - d.z), d.label).toBeLessThan(d.openAir ? 3 : 0.6);
    }
    // Somewhere across the road there is always a gap to get through.
    for (let x = -190; x < 380; x += 1) {
      const gap = Array.from({ length: 25 }, (_, i) => 90 + i * 0.5).some((z) => {
        const s = open.nearestFree(x, z, 0.3);
        return Math.hypot(s.x - x, s.z - z) < 0.05;
      });
      expect(gap, `${x}`).toBe(true);
    }
  });

  it('has rooms people live in, and rooms nobody does', () => {
    for (const place of Object.values(game.world.places)) {
      if (place.viewpoint !== 'interior') continue;
      const plan = floorplanOfPlace(place);
      const derelict = place.tags.includes('derelict');
      for (const room of roomsOfPlace(place)) {
        const zone = buildInteriorZone(
          place,
          room,
          plan?.rooms.find((r) => r.room.id === room.id),
          [],
          'ruined',
        );
        const kinds = zone.plan!.props.map((p) => p.kind);
        if (derelict) {
          for (const k of ['window', 'pendant', 'floor-lamp', 'plant'] as const) expect(kinds, `${place.id} ${room.id}`).not.toContain(k);
          expect(kinds, `${place.id} ${room.id}`).toContain('litter');
        } else for (const k of ['rubble', 'boarded-window'] as const) expect(kinds, `${place.id} ${room.id}`).not.toContain(k);
        const stations = buildRoomActivityStations(place, room, zone, 'ruined').map((s) => s.id.split(':').at(-1));
        expect(stations).not.toContain('clinic-hair-suite');
        if (derelict) expect(stations).not.toContain('shop-counter');
        for (const p of zone.plan!.props) for (const q of p.parts) expect([q.x, q.y, q.z, q.w, q.h, q.d].every(Number.isFinite), p.kind).toBe(true);
      }
    }
  });
});
