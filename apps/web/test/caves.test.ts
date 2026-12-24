import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, WILD_PLACE, discoverPlace, roomsOfPlace, visibleMapPlaces, wildTileOf, worldMapChunkDb } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { caveBehind, describeDoor } from '../src/lib/world/interactables';
import type { OutdoorDoor } from '../src/lib/world/open-world';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const newGame = () => Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });

/** Every cave within a few tiles of town. */
function cavesOf(game: Game): { cx: number; cy: number }[] {
  const out = [];
  for (let cy = -7; cy <= 7; cy++) for (let cx = -7; cx <= 7; cx++) if (worldMapChunkDb.caveAt(game.world, cx, cy)) out.push({ cx, cy });
  return out;
}
function atCave(game: Game): { ctrl: WorldController; door: OutdoorDoor } {
  const { cx, cy } = cavesOf(game)[0]!;
  const ctrl = new WorldController(game);
  ctrl.stepOutside();
  const door = ctrl
    .getOpenWorld()
    .chunk(cx, cy)
    .doors.find((d) => d.wild)!;
  game.emit('world.position', { place: game.player.location, room: null, x: door.x, z: door.z + 1, yaw: Math.PI });
  return { ctrl, door };
}

describe('caves', () => {
  it('open in the hills, the same every time, each with something to find', () => {
    const [a, b] = [newGame(), newGame()];
    const found = cavesOf(a);
    expect(found.length).toBeGreaterThan(3);
    const names = new Set<string>();
    for (const { cx, cy } of found) {
      const cave = worldMapChunkDb.caveAt(a.world, cx, cy)!;
      expect(cave).toEqual(worldMapChunkDb.caveAt(b.world, cx, cy));
      expect(wildTileOf(cave.id)).toEqual({ cx, cy });
      expect(a.world.districts[cave.district]).toBeTruthy();
      expect(roomsOfPlace(cave).length).toBeGreaterThan(1);
      names.add(cave.name);
    }
    expect(names.size).toBeGreaterThan(1);
  });

  it('can be entered and left again, and stay found', () => {
    const game = newGame();
    const { ctrl, door } = atCave(game);
    const open = ctrl.getOpenWorld();
    expect(open.blocked(door.x, door.z, 0.34)).toBe(false);
    const before = JSON.stringify(visibleMapPlaces(game.world).map((p) => p.id));

    // Looking at it from outside changes nothing.
    expect(describeDoor(game, door, ctrl)).toMatchObject({ label: 'Cave', verb: 'Enter', blocked: null });
    expect(game.world.places[door.placeId]).toBeUndefined();

    const cave = discoverPlace(game, caveBehind(game, door))!;
    expect(cave.tags).toContain(WILD_PLACE);
    expect(game.perform(`core-life.arrive||${cave.id}`).ok).toBe(true);
    expect(game.player.location).toBe(cave.id);
    // Being in it never gives it a plot in town.
    expect(visibleMapPlaces(game.world).map((p) => p.id)).not.toContain(cave.id);
    expect(JSON.stringify(visibleMapPlaces(game.world).map((p) => p.id))).toBe(before);

    ctrl.syncFromGame();
    expect(ctrl.isOutside).toBe(false);
    expect(ctrl.getZone().plan?.theme.dark).toBe(true);
    expect(ctrl.stepOutside()).toBe(true);
    expect(Math.hypot(ctrl.getPlayer().x - door.x, ctrl.getPlayer().z - door.z)).toBeLessThan(3);
    expect(describeDoor(game, door, ctrl)?.label).toBe(cave.name);

    recordWorldPosition(game);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
    expect(Game.load(content, game.save()).game.world.places[cave.id]).toEqual(cave);
  });

  it('every part can be walked through, from one way out to the next', () => {
    const game = newGame();
    for (const { cx, cy } of cavesOf(game)) {
      const cave = discoverPlace(game, worldMapChunkDb.caveAt(game.world, cx, cy))!;
      game.emit('move', { who: game.player.id, to: cave.id });
      const ctrl = new WorldController(game);
      for (const room of roomsOfPlace(cave)) {
        ctrl.enterRoomById(room.id);
        const zone = ctrl.getZone();
        expect(zone.room.id).toBe(room.id);
        const feature = room.tags!.find((t) => t !== 'cave' && t !== 'cave-mouth');
        if (feature) expect(zone.plan!.props.map((p) => p.kind as string)).toContain(feature);
        expect(zone.portals.length, `${cave.name}: ${room.name}`).toBeGreaterThan(0);
        for (const p of zone.portals) {
          // Reach each way out from the middle of the floor.
          ctrl.enterRoomById(room.id, 'middle');
          for (let i = 0; i < 25; i++) ctrl.step(1 / 20, {}); // a moment after coming in
          let through = false;
          ctrl.setWalkTarget(p.x, p.z);
          for (let i = 0; i < 400 && !through; i++) through = ctrl.step(1 / 20, {}).portalTriggered?.id === p.id;
          expect(through, `${cave.name}, ${room.name}: ${p.label}`).toBe(true);
        }
      }
    }
  });
});
