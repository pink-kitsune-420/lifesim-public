import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, floorplanOfPlace, roomsOfPlace } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { WorldController, buildInteriorZone } from '../src/lib/world/world-controller';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const newGame = (scenario = 'city.new-in-town') => Game.create(content, scenario, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
const scenarios = content.scenarios.all().map((s) => s.id);

const rooms = scenarios.flatMap((id) => {
  const game = newGame(id);
  return Object.values(game.world.places).flatMap((place) => {
    const fp = floorplanOfPlace(place);
    return roomsOfPlace(place).map((room) => ({
      name: `${place.id}/${room.id}`,
      place,
      room,
      zone: buildInteriorZone(
        place,
        room,
        fp?.rooms.find((r) => r.room.id === room.id),
      ),
    }));
  });
});

describe('scene plan', () => {
  it('furnishes every room in every setting without overlaps or blocked doorways', () => {
    expect(rooms.length).toBeGreaterThan(20);
    const problems: string[] = [];
    for (const { name, zone } of rooms) {
      const plan = zone.plan!;
      const floor = plan.props.filter((p) => !p.wall && p.y === 0 && p.solid);
      if (floor.length < 2) problems.push(`${name}: only ${floor.length} pieces of furniture`);
      if (plan.props.filter((p) => p.kind === 'door').length !== zone.portals.filter((p) => p.kind !== 'stairs').length)
        problems.push(`${name}: doors do not match portals`);
      floor.forEach((a, i) => {
        for (const b of floor.slice(i + 1))
          if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.03 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 0.03)
            problems.push(`${name}: ${a.id} overlaps ${b.id}`);
      });
      for (const p of zone.portals) {
        const c = zone.clampPosition(p.x, p.z);
        if (Math.hypot(c.x - p.x, c.z - p.z) > p.radiusM * 0.8) problems.push(`${name}: ${p.id} is blocked by furniture`);
      }
      for (const s of zone.stations) {
        const c = zone.clampPosition(s.x, s.z);
        if (Math.hypot(c.x - s.x, c.z - s.z) > s.radiusM) problems.push(`${name}: ${s.id} can't be reached`);
        if (!plan.props.some((p) => p.stationId === s.id)) problems.push(`${name}: ${s.id} has no furniture`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('is the same room every time it is asked for', () => {
    const game = newGame();
    const place = game.world.places[game.player.location]!;
    const room = roomsOfPlace(place)[0]!;
    expect(buildInteriorZone(place, room).plan).toEqual(buildInteriorZone(place, room).plan);
  });

  it('click-to-walk reaches every doorway at home', () => {
    const game = newGame();
    for (const room of roomsOfPlace(game.world.places[game.player.location])) {
      const probe = new WorldController(game);
      probe.goInside(room.id);
      for (const portal of probe.getZone().portals) {
        const ctrl = new WorldController(game);
        ctrl.goInside(room.id);
        for (let i = 0; i < 15; i++) ctrl.step(0.1, {});
        if (portal.kind === 'stairs') ctrl.takeStairs(portal);
        else ctrl.setWalkTarget(portal.x, portal.z);
        let reached = false;
        for (let i = 0; i < 150 && !reached; i++) reached = ctrl.step(0.1, {}).portalTriggered?.id === portal.id;
        expect(reached, `${room.id} → ${portal.id}`).toBe(true);
      }
    }
  });
});
