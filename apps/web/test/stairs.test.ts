import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, currentRoomOf, enterRoom, floorplanOfPlace, modsForSetting } from '@lifesim/bundled';
import { interactablesNear } from '../src/lib/world/interactables';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';
import { along, floorIn, progress, STOREY } from '../src/lib/world/stairs';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const city = loadMods(BUNDLED_MODS, DEFAULT_MODS).content;
const medieval = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS)).content;
const worlds = [
  { content: city, make: () => Game.create(city, 'city.new-in-town', { seed: 3, player }) },
  { content: medieval, make: () => Game.create(medieval, 'aldermere.cottage', { seed: 3, player }) },
];
const DT = 1 / 30;

describe('stairs', () => {
  it('can be walked up and down in every building, without a jump in height or place', () => {
    let flights = 0;
    for (const { make } of worlds) {
      const game = make();
      for (const place of Object.values(game.world.places)) {
        for (const door of floorplanOfPlace(place)?.rooms.flatMap((r) => r.doors.filter((d) => d.stairs)) ?? []) {
          flights++;
          game.emit('move', { who: game.player.id, to: place.id });
          enterRoom(game, place.id, door.a);
          const c = new WorldController(game);
          c.goInside(door.a);
          for (const [from, to] of [
            [door.a, door.b],
            [door.b, door.a],
          ] as const) {
            const name = `${place.id}: ${from} to ${to}`;
            expect(c.getZone().room.id, name).toBe(from);
            c.takeStairs(c.getZone().portals.find((p) => p.targetRoomId === to)!);
            let fastest = 0;
            let changed = 0;
            for (let i = 0; i < 900 && (i < 30 || c.getPlayer().locomotion !== 'idle' || c.getZone().room.id === from); i++) {
              const was = c.getPlayer();
              const t0 = c
                .getZone()
                .flights.map((f) => progress(f, was.x, was.z))
                .find((t) => t !== null);
              const { portalTriggered } = c.step(DT, {});
              if (!portalTriggered) {
                fastest = Math.max(fastest, Math.abs(c.getPlayer().y - was.y));
                continue;
              }
              const before = c.getPlayer();
              expect(c.isClimbing(portalTriggered), name).toBe(true);
              expect(c.climb(), name).toBe(true);
              changed++;
              const after = c.getPlayer();
              const back = c.getZone().flights.find((f) => f.to === from)!;
              expect(Math.abs(Math.abs(before.y - after.y) - STOREY), name).toBeLessThan(0.02);
              expect(Math.abs(progress(back, after.x, after.z)! - t0!), name).toBeLessThan(0.05);
              expect(after.yawRad, name).toBe(before.yawRad);
              expect(
                c.getBeyond().some((b) => b.zone.room.id === from),
                name,
              ).toBe(true);
            }
            expect(changed, name).toBe(1);
            expect(currentRoomOf(game)?.id, name).toBe(to);
            expect(c.getPlayer().y, name).toBe(0);
            // A step at a time, never a drop.
            expect(fastest, name).toBeLessThan(0.12);
          }
        }
      }
    }
    expect(flights).toBeGreaterThan(9);
  });

  it('keeps feet off the sides of a flight and out of the hole above it', () => {
    const game = worlds[1]!.make();
    game.emit('move', { who: game.player.id, to: 'castle.hall' });
    for (const id of ['hall', 'solar', 'tower', 'stores', 'cells', 'buttery']) {
      enterRoom(game, 'castle.hall', id);
      const c = new WorldController(game);
      c.goInside(id);
      const zone = c.getZone();
      const { minX, maxX, minZ, maxZ } = zone.bounds;
      for (const f of zone.flights) {
        const side = f.side === 'left' ? 1 : -1;
        const middle = along(f, 0.5);
        // Pushing at the railing from the room gets nobody through it.
        let at = zone.clampPosition(middle.x + side * 1.5, middle.z);
        for (let i = 0; i < 60; i++) at = zone.clampPosition(at.x - side * 0.1, at.z);
        expect(floorIn(zone.flights, at.x, at.z), `${id} to ${f.to}`).toBe(0);
      }
      for (let x = minX; x < maxX; x += 0.2)
        for (let z = minZ; z < maxZ; z += 0.2) {
          const p = zone.clampPosition(x, z);
          for (const [dx, dz] of [
            [0.05, 0],
            [-0.05, 0],
            [0, 0.05],
            [0, -0.05],
          ] as const) {
            const q = zone.clampPosition(p.x + dx, p.z + dz);
            if (Math.hypot(q.x - p.x, q.z - p.z) > 0.12) continue;
            expect(Math.abs(floorIn(zone.flights, p.x, p.z) - floorIn(zone.flights, q.x, q.z)), `${id} ${p.x} ${p.z}`).toBeLessThan(0.45);
          }
        }
    }
  });

  it('saves you halfway up, and replays', () => {
    const { content, make } = worlds[1]!;
    const game = make();
    const c = new WorldController(game);
    c.goInside();
    const portal = c.getZone().portals.find((p) => p.kind === 'stairs')!;
    c.takeStairs(portal);
    for (let i = 0; i < 600 && c.getPlayer().y < 0.7; i++) c.step(DT, {});
    const was = c.getPlayer();
    expect(was.y).toBeGreaterThan(0.6);
    recordWorldPosition(game);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
    const loaded = Game.load(content, structuredClone(game.save())).game;
    const again = new WorldController(loaded).getPlayer();
    expect(again.y).toBeCloseTo(was.y, 1);
    expect(again.x).toBeCloseTo(was.x, 1);
  });

  it('lets residents use them', () => {
    const game = worlds[1]!.make();
    game.emit('move', { who: game.player.id, to: 'market.goose' });
    const c = new WorldController(game);
    c.goInside();
    const zone = c.getZone();
    const up = zone.portals.find((p) => p.kind === 'stairs' && p.up)!;
    expect(up.away).toBeDefined();
    expect(floorIn(zone.flights, up.away!.x, up.away!.z)).toBeCloseTo(STOREY);
  });

  it('goes on up a ladder to the roof, and back down through the hatch', () => {
    let roofs = 0;
    for (const { make, content } of worlds) {
      const game = make();
      for (const place of Object.values(game.world.places))
        for (const { room } of floorplanOfPlace(place)?.rooms ?? []) {
          if (!room.tags?.includes('roof')) continue;
          roofs++;
          const name = `${place.id}: ${room.id}`;
          game.emit('move', { who: game.player.id, to: place.id });
          enterRoom(game, place.id, room.id);
          const c = new WorldController(game);
          c.goInside(room.id);
          const ladder = c.getHatch()!;
          expect(ladder, name).toBeTruthy();
          c.goTo(ladder.x, ladder.z + 0.8);
          expect(interactablesNear(game, c)[0]?.kind, name).toBe('hatch');
          expect(c.useHatch(), name).toBe(true);
          const up = () => c.getPlayer().y - c.groundAt(c.getPlayer().x, c.getPlayer().z);
          for (let i = 0; i < 60; i++) c.step(DT, i < 15 ? { moveX: 0.5 } : {});
          expect(c.isOutside, name).toBe(true);
          expect(up(), name).toBeGreaterThan(5);
          // On the roof as it is drawn, not in the air above it.
          const { x, z } = c.getPlayer();
          const drawn = c
            .getOpenWorld()
            .near(x, z, 1)
            .flatMap((q) => q.objects)
            .find((o) => o.kind === 'building' && o.placeId === place.id)!;
          const under = drawn.parts.filter((p) => Math.abs(drawn.x + p.x - x) < p.w / 2 && Math.abs(drawn.z + p.z - z) < p.d / 2);
          expect(up(), name).toBeCloseTo(Math.max(...under.map((p) => p.y + p.h)), 1);

          // Saved up there, and loaded up there.
          recordWorldPosition(game);
          expect(Game.replay(content, game.log).world).toEqual(game.world);
          const again = new WorldController(Game.load(content, game.save()).game);
          expect(again.getPlayer().y, name).toBeCloseTo(c.getPlayer().y, 1);

          expect(c.useHatch(), name).toBe(true);
          expect(c.isOutside, name).toBe(false);
          expect(currentRoomOf(game)?.id, name).toBe(room.id);
          expect(c.getPlayer().y, name).toBe(0);

          // Off the roof some other way, the front door still leads in at the front.
          c.useHatch();
          c.stepOutside();
          expect(up(), name).toBeLessThan(0.5);
          expect(c.goInside(), name).toBe(true);
          expect(currentRoomOf(game)?.id, name).toBe(floorplanOfPlace(place)!.entrance.roomId);
        }
    }
    expect(roofs).toBe(3);
  });
});
