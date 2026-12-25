import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, METRES_PER_UNIT, floorplanOfPlace, modsForSetting, roomsOfPlace, worldMapChunkDb } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { skyOver } from '../src/lib/sky';
import { buildRoomActivityStations } from '../src/lib/world/activity-stations';
import { OpenWorld } from '../src/lib/world/open-world';
import { buildInteriorZone } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'farlight', DEFAULT_MODS, DEFAULT_MODS));
const newGame = () => Game.create(content, 'farlight.marigold', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const game = newGame();
const open = new OpenWorld(game.world);
const towns = worldMapChunkDb.curatedChunks(game.world).map((c) => ({ map: c, built: open.chunk(c.cx, c.cy) }));

describe('a world in space', () => {
  it('gives every place a door of its own that can be walked up to', () => {
    const seen = new Set<string>();
    for (const d of towns.flatMap((t) => t.built.doors)) {
      const spot = open.nearestFree(d.x, d.z, 0.3);
      expect(Math.hypot(spot.x - d.x, spot.z - d.z), d.label).toBeLessThan(d.openAir ? 3 : 0.6);
      const at = `${d.x.toFixed(0)},${d.z.toFixed(0)}`;
      expect(seen.has(at), d.label).toBe(false);
      seen.add(at);
    }
    expect(seen.size).toBeGreaterThan(14);
  });

  it('ends at the edge of the deck, and lets you walk from the shops to the docks', () => {
    const [promenade] = towns;
    const row = promenade!.map.deck![0]!;
    const z = 256 * METRES_PER_UNIT;
    expect(open.blocked((row.x - row.w / 2 - 20) * METRES_PER_UNIT, z, 0.3)).toBe(true);
    for (let x = 60; x < 300; x += 1) {
      const s = open.nearestFree(x, z, 0.3);
      expect(Math.hypot(s.x - x, s.z - z), `${x}`).toBeLessThan(2.5);
    }
  });

  it('has stars on the station at noon, and a coloured sky on the planet', () => {
    const g = newGame();
    expect(skyOver(g.world).stars).toBeGreaterThan(0.5);
    g.emit('time.advance', { to: 12 * 60 });
    expect(skyOver(g.world).stars).toBeGreaterThan(0.5);
    g.emit('move', { who: g.player.id, to: 'tessel.pool' });
    expect(skyOver(g.world).stars).toBeLessThan(0.3);
    expect(skyOver(g.world).globes?.length).toBe(2);
  });

  it('has a helm to set a course from', () => {
    const ship = game.place('marigold');
    const room = roomsOfPlace(ship).find((r) => r.kind === 'helm')!;
    const zone = buildInteriorZone(
      ship,
      room,
      floorplanOfPlace(ship)?.rooms.find((r) => r.room.id === room.id),
      [],
      'station',
    );
    expect(zone.plan!.props.map((p) => p.kind)).toContain('console');
    expect(buildRoomActivityStations(ship, room, zone, 'station').map((s) => s.kind)).toContain('course');
  });
});
