import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, floorplanOfPlace, modsForSetting, roomsOfPlace, worldMapChunkDb } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { OpenWorld } from '../src/lib/world/open-world';
import { ROOM_THEME_PRESETS, flagstones, wallMarks } from '../src/lib/world/room-themes';
import { buildInteriorZone } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS));
const game = Game.create(content, 'aldermere.cottage', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const open = new OpenWorld(game.world);
const towns = worldMapChunkDb.curatedChunks(game.world).map((c) => ({ map: c, built: open.chunk(c.cx, c.cy) }));

describe('a medieval world', () => {
  it('has nothing modern standing in its streets', () => {
    expect(towns).toHaveLength(3);
    for (const { built } of towns) {
      expect(built.objects.some((o) => o.kind === 'car')).toBe(false);
      expect(built.old).toBeTruthy();
    }
    const kinds = new Set(towns.flatMap((t) => t.built.objects.map((o) => o.kind)));
    for (const k of ['well', 'market-stall', 'hay-rick', 'cart', 'fence', 'straw-man'] as const) expect(kinds, k).toContain(k);
  });

  it('lets you walk from the village through the gates to every door', () => {
    const doors = towns.flatMap((t) => t.built.doors);
    expect(doors.length).toBeGreaterThan(12);
    for (const d of doors) {
      const spot = open.nearestFree(d.x, d.z, 0.3);
      expect(Math.hypot(spot.x - d.x, spot.z - d.z), d.label).toBeLessThan(d.openAir ? 3 : 0.6);
    }
    // Down the middle of the road, in at the east gate, over the square and up to the castle.
    const way = [
      ...Array.from({ length: 193 }, (_, i) => [288 - i, 96]),
      ...Array.from({ length: 116 }, (_, i) => [96, 96 - i]),
      ...Array.from({ length: 104 }, (_, i) => [96, -20 - i]),
    ] as [number, number][];
    for (const [x, z] of way) {
      const spot = open.nearestFree(x, z, 0.3);
      expect(Math.hypot(spot.x - x, spot.z - z), `${x}, ${z}`).toBeLessThan(0.05);
    }
  });

  it('keeps the wall whole between the gates', () => {
    const wall = towns.find((t) => t.map.districtId === 'market-ward')!.built;
    for (let x = 18; x < 175; x += 1) {
      if (Math.abs(x - 96) < 4) continue;
      const spot = open.nearestFree(x, 44 * 0.375, 0.3);
      expect(Math.hypot(spot.x - x, spot.z - 44 * 0.375), `${x}`).toBeGreaterThan(0.3);
    }
    expect(wall.objects.filter((o) => o.kind === 'old-stone').length).toBeGreaterThan(20);
  });

  it('furnishes every room without blocking a way out, by firelight', () => {
    const modern = new Set(['fridge', 'tv', 'treadmill', 'washer']);
    for (const place of Object.values(game.world.places)) {
      const fp = floorplanOfPlace(place);
      for (const room of roomsOfPlace(place)) {
        const zone = buildInteriorZone(
          place,
          room,
          fp?.rooms.find((r) => r.room.id === room.id),
          [],
          'medieval',
        );
        const name = `${place.id}/${room.id}`;
        expect(
          zone.stations.some((s) => /stove|couch|laser|caf/i.test(s.label)),
          name,
        ).toBe(false);
        for (const p of zone.portals) {
          const at = zone.clampPosition(p.x, p.z);
          expect(Math.hypot(at.x - p.x, at.z - p.z), `${name} → ${p.label}`).toBeLessThan(p.radiusM);
        }
        const plain = buildInteriorZone(place, room);
        for (const p of zone.plan!.props) {
          if (!modern.has(p.kind)) continue;
          const usual = plain.plan!.props.find((q) => q.kind === p.kind);
          if (usual) expect(p.parts, `${name} ${p.kind}`).not.toEqual(usual.parts);
        }
      }
    }
    const has = (id: string, room: string, kind: string) =>
      buildInteriorZone(
        game.place(id),
        roomsOfPlace(game.place(id)).find((r) => r.id === room)!,
        undefined,
        [],
        'medieval',
      ).plan!.props.some((p) => p.kind === kind);
    expect(has('market.smithy', 'forge', 'forge')).toBe(true);
    expect(has('castle.hall', 'hall', 'long-table')).toBe(true);
    expect(has('market.chapel', 'nave', 'altar')).toBe(true);
    expect(has('castle.stables', 'stalls', 'stall')).toBe(true);
  });

  it('covers a floor with flagstones once over, and leaves modern walls alone', () => {
    const [w, d] = [7, 6];
    const cover = Array.from({ length: w * d }, () => 0);
    for (const s of flagstones(0, w, 0, d)) for (let i = 0; i < s.w; i++) if (s.x + i >= 0 && s.x + i < w) cover[s.z * w + s.x + i]!++;
    expect(new Set(cover)).toEqual(new Set([1]));
    expect(wallMarks(ROOM_THEME_PRESETS.living, 0, 5, 2.75)).toEqual([]);
  });
});

it('hangs up the colours of whoever meets there, and changes nothing else', () => {
  const place = game.world.places['castle.hall']!;
  const room = roomsOfPlace(place)[0]!;
  const flag = { main: '#123456', trim: '#fedcba' };
  for (const kit of ['medieval', undefined] as const) {
    const before = buildInteriorZone(place, room, undefined, [], kit).plan!;
    const after = buildInteriorZone(place, room, undefined, [], kit, [flag]).plan!;
    const mine = after.props.filter((p) => p.parts.some((q) => JSON.stringify(q).includes(flag.main)));
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((p) => p.kind === 'banner' && !p.solid)).toBe(true);
    expect(after.colliders).toEqual(before.colliders);
  }
});
