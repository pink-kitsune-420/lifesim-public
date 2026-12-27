import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, currentRoomOf, enterRoom, floorplanOfPlace, modsForSetting } from '@lifesim/bundled';
import { interactablesNear } from '../src/lib/world/interactables';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';
import { along, floorIn, progress, STOREY } from '../src/lib/world/stairs';
import { maxStairStoreyOf, modularStairSpec } from '../src/lib/world/modular-building';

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

  it('walks smoothly up and down stacked modular building stairs without snagging', () => {
    const game = worlds[0]!.make();
    const c = new WorldController(game);
    const open = c.getOpenWorld();
    const p0 = c.getPlayer();
    const flat = open.chunkAt(p0.x, p0.z).objects.find((o) => o.kind === 'building' && o.placeId === 'riverside.flat')!;
    expect(flat?.blueprint?.storeys).toBe(2);
    const bp = flat.blueprint!;
    // riverside.flat has rooms only on storeys 0 and 1, so stairs stop at storey 1 (no phantom climb to empty storey 2).
    expect(maxStairStoreyOf(bp)).toBe(1);
    const stair = modularStairSpec(bp)!;
    const ground = open.groundAt(flat.x, flat.z);
    const flip = bp.front === 'north';
    const dirZ = flip ? 1 : -1;
    const rx = flip ? flat.x - stair.cx : flat.x + stair.cx;
    const footZ = flip ? flat.z - stair.startZ - 0.5 : flat.z + stair.startZ + 0.5;
    const topZ = flip ? flat.z - stair.endZ + 0.55 : flat.z + stair.endZ - 0.55;

    // Verify no phantom lv=1->2 ramp collider exists inside riverside.flat.
    const flatRamps = open
      .chunkAt(flat.x, flat.z)
      .solids.filter(
        (b) =>
          b.ramp && b.minX >= flat.x - flat.w / 2 && b.maxX <= flat.x + flat.w / 2 && b.minZ >= flat.z - flat.d / 2 && b.maxZ <= flat.z + flat.d / 2,
      );
    expect(flatRamps.length).toBe(1);
    expect(flatRamps[0]!.baseM).toBeCloseTo(ground + 0.3, 1);

    // Verify stairwell guardrails on lv=1 block stepping into the stairwell shaft from east and south.
    const lv1Y = ground + 0.3 + bp.storeyH;
    const eastRailX = flip ? flat.x - stair.well.maxX - 0.04 : flat.x + stair.well.maxX + 0.04;
    const midWellZ = flip ? flat.z - (stair.well.minZ + stair.well.maxZ) / 2 : flat.z + (stair.well.minZ + stair.well.maxZ) / 2;
    const southRailZ = flip ? flat.z - stair.well.maxZ - 0.04 : flat.z + stair.well.maxZ + 0.04;
    expect(open.blocked(eastRailX, midWellZ, 0.34, lv1Y, 'foot'), 'east guardrail blocks').toBe(true);
    expect(open.blocked(rx, southRailZ, 0.34, lv1Y, 'foot'), 'south guardrail blocks').toBe(true);

    const placeAt = (x: number, z: number, approxY: number) => {
      const startH = open.floorAt(x, z, approxY + 0.1);
      const priv = c as unknown as {
        player: { x: number; y: number; z: number; vx: number; vz: number };
        height: { place: (y: number) => void };
        outside: { x: number; z: number; up: number };
        stepped: { zone: string; x: number; z: number };
        zone: { zoneId: string };
      };
      priv.player.x = x;
      priv.player.z = z;
      priv.player.y = startH;
      priv.player.vx = 0;
      priv.player.vz = 0;
      priv.outside.x = x;
      priv.outside.z = z;
      priv.outside.up = startH - open.groundAt(x, z);
      priv.stepped = { zone: priv.zone.zoneId, x, z };
      priv.height.place(startH);
    };

    const maxLv = maxStairStoreyOf(bp);
    for (const xOff of [-0.2, 0, 0.2]) {
      // Walk up from floor 0 -> maxLv
      for (let lv = 0; lv < maxLv; lv++) {
        const startY = ground + 0.3 + lv * bp.storeyH;
        const targetY = ground + 0.3 + (lv + 1) * bp.storeyH;
        placeAt(rx + xOff, footZ, startY);
        for (let i = 0; i < 120; i++) {
          c.step(DT, { moveZ: dirZ });
          const p = c.getPlayer();
          expect(p.motion, `up xOff=${xOff} lv=${lv} step=${i}`).not.toBe('jumping');
          if (Math.abs(p.z - topZ) < 0.18 && p.y >= targetY - 0.15) break;
        }
        const arrived = c.getPlayer();
        expect(arrived.y, `arrived up xOff=${xOff} lv=${lv}`).toBeCloseTo(targetY, 1);
        if (lv === 0) {
          const room = open.houseAt(arrived.x, arrived.z, arrived.y);
          expect(room?.roomId, `room up xOff=${xOff} lv=0`).toBe('bedroom');
          expect(room?.level, `level up xOff=${xOff} lv=0`).toBe(1);
        }
      }
      // Walk back down from maxLv -> 0
      for (let lv = maxLv; lv > 0; lv--) {
        const startY = ground + 0.3 + lv * bp.storeyH;
        const targetY = ground + 0.3 + (lv - 1) * bp.storeyH;
        placeAt(rx + xOff, topZ, startY);
        for (let i = 0; i < 120; i++) {
          c.step(DT, { moveZ: -dirZ });
          const p = c.getPlayer();
          expect(p.motion, `down xOff=${xOff} lv=${lv} step=${i}`).not.toBe('jumping');
          if (Math.abs(p.z - footZ) < 0.18 && Math.abs(p.y - targetY) < 0.15) break;
        }
        const arrived = c.getPlayer();
        expect(arrived.y, `arrived down xOff=${xOff} lv=${lv}`).toBeCloseTo(targetY, 1);
        if (lv === 1) {
          const room = open.houseAt(arrived.x, arrived.z, arrived.y);
          expect(room?.roomId, `room down xOff=${xOff} lv=1`).toBe('living');
          expect(room?.level, `level down xOff=${xOff} lv=1`).toBe(0);
        }
      }
    }

    // Sweep nearby multi-storey modular buildings (both south- and north-facing fronts)
    const buildings = open
      .near(p0.x, p0.z, 180)
      .flatMap((ch) => ch.objects)
      .filter((o) => o.kind === 'building' && o.blueprint && o.blueprint.storeys > 1);
    let sawSouth = false;
    let sawNorth = false;
    let tested = 0;
    for (const b of buildings) {
      const bbp = b.blueprint!;
      const bStair = modularStairSpec(bbp);
      if (!bStair) continue;
      if (bbp.front === 'south') sawSouth = true;
      if (bbp.front === 'north') sawNorth = true;
      tested++;
      const g = open.groundAt(b.x, b.z);
      const bFlip = bbp.front === 'north';
      const bDirZ = bFlip ? 1 : -1;
      const bx = bFlip ? b.x - bStair.cx : b.x + bStair.cx;
      const bfZ = bFlip ? b.z - bStair.startZ - 0.5 : b.z + bStair.startZ + 0.5;
      const btZ = bFlip ? b.z - bStair.endZ + 0.55 : b.z + bStair.endZ - 0.55;
      const bMaxLv = maxStairStoreyOf(bbp);
      for (let lv = 0; lv < bMaxLv; lv++) {
        const y0 = g + 0.3 + lv * bbp.storeyH;
        const y1 = g + 0.3 + (lv + 1) * bbp.storeyH;
        let z = bfZ;
        let y = y0;
        for (let s = 0; s < 80; s++) {
          const nz = z + bDirZ * 0.08;
          expect(open.blocked(bx, nz, 0.34, y, 'foot'), `${bbp.id} up lv=${lv} s=${s}`).toBe(false);
          z = nz;
          y = open.floorAt(bx, z, y);
          if (Math.abs(z - btZ) < 0.12) break;
        }
        expect(y, `${bbp.id} top lv=${lv}`).toBeCloseTo(y1, 1);
        for (let s = 0; s < 80; s++) {
          const nz = z - bDirZ * 0.08;
          expect(open.blocked(bx, nz, 0.34, y, 'foot'), `${bbp.id} down lv=${lv} s=${s}`).toBe(false);
          z = nz;
          y = open.floorAt(bx, z, y);
          if (Math.abs(z - bfZ) < 0.12) break;
        }
        expect(y, `${bbp.id} bot lv=${lv}`).toBeCloseTo(y0, 1);
      }
      if (tested >= 40 && sawSouth && sawNorth) break;
    }
    expect(tested).toBeGreaterThanOrEqual(20);
    expect(sawSouth).toBe(true);
    expect(sawNorth).toBe(true);
  });
});
