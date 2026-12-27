import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  draftWorldPackOffline,
  METRES_PER_UNIT,
  modsForSetting,
  packToMod,
  WORLD_CHUNK_SIZE,
  roadKind,
  roadWidth,
  roomsOfPlace,
  worldMapChunkDb,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { paintOrder } from '../src/components/world/prop-paint-2d';
import { CHUNK_METRES, OpenWorld, buildOutdoorChunk, samplePath } from '../src/lib/world/open-world';
import { DEFAULT_PROP_COLORS, buildProp } from '../src/lib/world/prop-parts';
import { RIDES, availableRides, stepRide, tripOptions, type RideState } from '../src/lib/world/vehicles';
import { signSpot } from '../src/lib/world/street-scene';
import { WorldController, streetPosition } from '../src/lib/world/world-controller';
import { WORLD_VIEW_MODES, worldViewCapabilities } from '../src/lib/world/world-view-mode';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const newGame = (scenario = 'city.new-in-town') => Game.create(content, scenario, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
/** One made from a sentence, as World Forge makes them. */
const forged = (prompt: string) => {
  const pack = packToMod(draftWorldPackOffline(prompt).pack);
  if (!pack.ok) throw new Error(pack.errors.join(' '));
  const mods = [...BUNDLED_MODS, pack.mod];
  const made = loadMods(mods, modsForSetting(mods, pack.mod.id, DEFAULT_MODS, DEFAULT_MODS)).content;
  const id = made.scenarios.all().find((s) => s.id.startsWith(pack.mod.id))!.id;
  return [prompt, Game.create(made, id, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } })] as const;
};
const games = [
  ...content.scenarios.all().map((s) => [s.id, newGame(s.id)] as const),
  forged('Rainy cyberpunk neon port with credits'),
  forged('A fantasy kingdom of dragons and guilds'),
];

describe('map districts', () => {
  it.each(games)('%s: buildings stand clear of roads and each other', (_id, game) => {
    for (const chunk of worldMapChunkDb.curatedChunks(game.world)) {
      const buildings = [...chunk.plots.map((p) => ({ id: p.placeId, ...p })), ...chunk.infill.map((b, i) => ({ id: `infill ${i}`, ...b }))];
      expect(new Set(chunk.plots.map((p) => p.placeId)).size).toBe(chunk.plots.length);
      buildings.forEach((a, i) => {
        for (const b of buildings.slice(i + 1))
          expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2, `${chunk.title}: ${a.id} / ${b.id}`).toBe(true);
        for (const r of chunk.roads) {
          // Pavements are part of the road.
          const half = roadWidth(roadKind(r.road)) / 2 / METRES_PER_UNIT;
          const hit =
            a.x + a.w / 2 > Math.min(r.x1, r.x2) - (r.x1 === r.x2 ? half : 0) &&
            a.x - a.w / 2 < Math.max(r.x1, r.x2) + (r.x1 === r.x2 ? half : 0) &&
            a.y + a.h / 2 > Math.min(r.y1, r.y2) - (r.y1 === r.y2 ? half : 0) &&
            a.y - a.h / 2 < Math.max(r.y1, r.y2) + (r.y1 === r.y2 ? half : 0);
          expect(hit, `${chunk.title}: ${a.id} is on a road`).toBe(false);
        }
      });
    }
  });
});

describe('a world of the future', () => {
  const [, game] = games.at(-2)!;
  const built = worldMapChunkDb.curatedChunks(game.world).map((c) => new OpenWorld(game.world).chunk(c.cx, c.cy));

  it('has towers with their names on, and nothing with wheels', () => {
    const buildings = built.flatMap((c) => c.objects.filter((o) => o.kind === 'building'));
    expect(buildings.length).toBeGreaterThan(20);
    // Every view writes the name on the board at this height.
    for (const b of buildings.filter((o) => o.label))
      expect(
        b.parts.filter((p) => p.y === 2.78),
        b.label,
      ).toHaveLength(1);
    expect(buildings.every((b) => b.parts.some((p) => p.glow))).toBe(true);
    const cars = built.flatMap((c) => c.objects.filter((o) => o.kind === 'car'));
    expect(cars.length).toBeGreaterThan(3);
    // A gap underneath, and no round parts to roll on.
    expect(cars.every((c) => c.parts.every((p) => p.s === 'box' && p.y > 0.1))).toBe(true);
  });

  it('writes the name in front of its board, whatever the building', () => {
    for (const [name, g] of games)
      for (const c of worldMapChunkDb.curatedChunks(g.world))
        for (const o of new OpenWorld(g.world).chunk(c.cx, c.cy).objects.filter((q) => q.kind === 'building' && q.label)) {
          const board = o.parts.find((p) => p.y === 2.78)!;
          const side = board.z < 0 ? -1 : 1;
          const at = signSpot(o, side);
          // Nothing of the building between the name and whoever reads it.
          const over = o.parts.filter(
            (p) =>
              p.s === 'box' && p !== board && at.y > p.y && at.y < p.y + p.h && Math.abs(p.x - at.x) < p.w / 2 && side * p.z + p.d / 2 > side * at.z,
          );
          expect(over.length, `${name}: ${o.label}`).toBe(0);
        }
  });

  it('leaves the tops of things where they are, for what is put on them', () => {
    for (const kind of ['stove', 'table', 'desk', 'side-table'] as const) {
      const top = (kit?: 'sci-fi') => {
        const parts = buildProp(kind, 1, 0.7, { ...DEFAULT_PROP_COLORS, ...(kit ? { kit } : {}) });
        return parts.some((p) => Math.abs(p.y + p.h - { stove: 0.92, table: 0.755, desk: 0.75, 'side-table': 0.56 }[kind]) < 0.001);
      };
      expect(top(), kind).toBe(true);
      expect(top('sci-fi'), kind).toBe(true);
    }
  });
});

describe('open world', () => {
  it.each(games)('%s: every venue door can be walked to from every other', (_id, game) => {
    const open = new OpenWorld(game.world);
    const doors = Object.values(game.world.places)
      .map((p) => open.doorOf(p.id))
      .filter((d) => !!d);
    expect(doors.length).toBeGreaterThan(4);
    // Flood outward from the first door on a coarse grid, across chunk borders.
    const STEP = 1;
    const key = (x: number, z: number) => `${Math.round(x / STEP)}:${Math.round(z / STEP)}`;
    const start = open.nearestFree(Math.round(doors[0]!.x), Math.round(doors[0]!.z), 0.34);
    const from = { x: Math.round(start.x), z: Math.round(start.z) };
    const chunks = worldMapChunkDb.curatedChunks(game.world);
    const lo = (k: 'cx' | 'cy') => Math.min(...chunks.map((c) => c[k])) * CHUNK_METRES;
    const hi = (k: 'cx' | 'cy') => (Math.max(...chunks.map((c) => c[k])) + 1) * CHUNK_METRES;
    const box = { x0: lo('cx'), x1: hi('cx'), z0: lo('cy'), z1: hi('cy') };
    const seen = new Set([key(from.x, from.z)]);
    const queue = [from];
    for (let i = 0; i < queue.length; i++) {
      const p = queue[i]!;
      for (const [dx, dz] of [
        [STEP, 0],
        [-STEP, 0],
        [0, STEP],
        [0, -STEP],
      ] as const) {
        const n = { x: p.x + dx, z: p.z + dz };
        const k = key(n.x, n.z);
        if (seen.has(k) || n.x < box.x0 || n.x > box.x1 || n.z < box.z0 || n.z > box.z1 || open.blocked(n.x, n.z, 0.34)) continue;
        seen.add(k);
        queue.push(n);
      }
    }
    const reached = (d: { x: number; z: number }) => [-2, -1, 0, 1, 2].some((i) => [-2, -1, 0, 1, 2].some((j) => seen.has(key(d.x + i, d.z + j))));
    expect(doors.filter((d) => !reached(d)).map((d) => d.placeId)).toEqual([]);
  });

  it('builds the same street every time, at the map position of each venue', () => {
    const game = newGame();
    const normalize = (chunk: ReturnType<typeof buildOutdoorChunk>) => ({
      ...chunk,
      onWay: expect.any(Function),
      wayAt: expect.any(Function),
      objects: chunk.objects.map((o) =>
        o.lod
          ? {
              ...o,
              lod: {
                ...o.lod,
                ...(o.lod.nearBuilder ? { nearBuilder: expect.any(Function) } : {}),
                ...(o.lod.interiorBuilder ? { interiorBuilder: expect.any(Function) } : {}),
              },
            }
          : o,
      ),
    });
    const a = buildOutdoorChunk(worldMapChunkDb.getChunk(game.world, 0, 0));
    const b = buildOutdoorChunk(worldMapChunkDb.getChunk(game.world, 0, 0));
    expect(b).toEqual(normalize(a));
    for (const d of a.doors) {
      const pos = worldMapChunkDb.placeWorldCoords(game.world, d.placeId)!;
      expect(Math.abs((pos.x / WORLD_CHUNK_SIZE) * CHUNK_METRES - d.x)).toBeLessThan(1);
    }
  });

  it('forgets chunks left far behind', () => {
    const open = new OpenWorld(newGame().world);
    open.near(0, 0, 60);
    open.near(3000, 0, 60);
    open.unloadFar({ x: 3000, y: 0, z: 0 }, 2);
    expect(open.loadedChunks().every((c) => c.cx > 12)).toBe(true);
    expect(open.loadedChunks().length).toBeGreaterThan(0);
  });

  it('reads curved map landmarks', () => {
    const pts = samplePath('M0,440 C160,420 340,460 512,440');
    expect(pts[0]).toEqual([0, 440]);
    expect(pts.at(-1)).toEqual([512, 440]);
  });
});

describe('going outside', () => {
  // Regression: places without rooms used to leave the controller with no zone, crashing every walkable view.
  it.each(games)('%s: open-air places can be stood in', (_id, game) => {
    const openAir = Object.values(game.world.places).filter((p) => roomsOfPlace(p).length === 0);
    for (const place of openAir) {
      const g = Game.load(game.content, game.save()).game;
      g.world.characters[g.player.id]!.location = place.id;
      const ctrl = new WorldController(g);
      const zone = ctrl.getZone();
      expect(zone.kind).toBe('exterior');
      expect(ctrl.isOutside).toBe(true);
      expect(() => ctrl.step(0.05, { moveX: 1 })).not.toThrow();
    }
  });

  it('leaves by the front door, keeps the position between views, and never touches the save', () => {
    const game = newGame();
    const before = JSON.stringify(game.world);
    const ctrl = new WorldController(game);
    // Cohesive open-world boot starts inside the walkable modular home.
    const startPos = streetPosition(game);
    expect(startPos).not.toBeNull();
    expect(ctrl.getOpenWorld().houseAt(startPos!.x, startPos!.z, ctrl.getPlayer().y)?.placeId).toBe(game.player.location);
    expect(ctrl.stepOutside()).toBe(true);
    expect(ctrl.getDoorInReach()?.placeId).toBe(game.player.location);
    for (let i = 0; i < 60; i++) ctrl.step(0.05, { moveX: 1 });
    const here = ctrl.getPlayer();
    // Another view mode makes its own controller
    const other = new WorldController(game);
    expect(other.isOutside).toBe(true);
    expect(other.getPlayer().x).toBeCloseTo(here.x, 5);
    expect(streetPosition(game)?.x).toBeCloseTo(here.x, 5);
    expect(other.goInside()).toBe(true);
    expect(other.getZone().kind).toBe('interior');
    expect(streetPosition(game)).toBeNull();
    expect(JSON.stringify(game.world)).toBe(before);
    other.stepOutside();
    const room = roomsOfPlace(game.world.places[game.player.location]).at(-1)!;
    expect(other.enterRoomById(room.id)).toBe(true);
    expect(other.isOutside).toBe(true);
    expect(other.getOpenWorld().houseAt(other.getPlayer().x, other.getPlayer().z, other.getPlayer().y)?.placeId).toBe(game.player.location);
  });

  it('walks around a tree in the way instead of stopping at it', () => {
    const game = newGame();
    const open = new OpenWorld(game.world);
    const tree = open.chunk(0, 0).objects.find((o) => o.kind === 'tree' && !open.blocked(o.x - 2, o.z, 0.34) && !open.blocked(o.x + 2, o.z, 0.34))!;
    let p = { x: tree.x - 2, z: tree.z };
    for (let i = 0; i < 80 && p.x < tree.x + 1; i++) p = open.slide(p.x, p.z, p.x + 0.12, p.z, 0.34);
    expect(p.x).toBeGreaterThan(tree.x + 0.9);
  });

  it('enters venues through the travel the game itself offers', () => {
    const game = newGame();
    const trips = tripOptions(game);
    expect(trips.length).toBeGreaterThan(3);
    const open = new WorldController(game).getOpenWorld();
    expect(trips.filter((t) => t.enabled).every((t) => open.doorOf(t.to))).toBe(true);
    // Whatever can't be ridden says why
    for (const r of availableRides(trips)) if (!trips.some((t) => t.mode === r.spec.mode && t.enabled)) expect(r.reason).toBeTruthy();
  });
});

describe('riding', () => {
  const drive = (s: RideState, throttle: number, steer: number, secs: number, move = (x: number, z: number) => ({ x, z })) => {
    for (let t = 0; t < secs; t += 0.05) s = stepRide(s, RIDES.car!, throttle, steer, 0.05, move);
    return s;
  };
  const still = { x: 0, z: 0, yawRad: 0, speed: 0 };

  it('speeds up, steers right, coasts to a stop and brakes', () => {
    const fast = drive(still, 1, 0, 6);
    expect(fast.speed).toBeCloseTo(RIDES.car!.topSpeed, 1);
    expect(fast.z).toBeGreaterThan(30);
    // Facing +Z with the camera behind, right is -X
    expect(drive(fast, 1, 1, 1).x).toBeLessThan(fast.x);
    expect(drive(still, 0, 1, 1).yawRad).toBe(0);
    expect(drive(fast, 0, 0, 20).speed).toBe(0);
    expect(drive(fast, -1, 0, 0.6).speed).toBeLessThan(fast.speed / 1.5);
  });

  it('loses its speed against a wall', () => {
    const s = drive(still, 1, 0, 6, (x, z) => ({ x, z: Math.min(z, 5) }));
    expect(s.z).toBe(5);
    expect(s.speed).toBeLessThan(3);
  });

  it('stays out of buildings in the real city', () => {
    const ctrl = new WorldController(newGame());
    ctrl.stepOutside();
    expect(ctrl.mount(RIDES.scooter!)).toBe(true);
    for (let i = 0; i < 400; i++) {
      ctrl.step(0.05, { moveX: Math.sin(i / 40), moveZ: Math.cos(i / 23) });
      const { x, z } = ctrl.getPlayer();
      expect(ctrl.getOpenWorld().blocked(x, z, 0.3)).toBe(false);
    }
    ctrl.dismount();
    expect(ctrl.getRide()).toBeNull();
    expect(ctrl.getPlayer().y).toBe(0);
  });
});

it('states what each view can do, so a game can pick the views that suit it', () => {
  for (const m of WORLD_VIEW_MODES) expect(worldViewCapabilities(m.id).openWorld).toBe(m.walkable);
});

it('paints chess pieces on top of the table, not under it', () => {
  const parts = buildProp('game-table', 0.76, 0.72, DEFAULT_PROP_COLORS, 3);
  const order = paintOrder(parts);
  const top = Math.max(...parts.map((p) => p.y));
  const table = parts.reduce((a, b) => (a.w * a.d > b.w * b.d ? a : b));
  for (const p of parts.filter((q) => q.y === top && q !== table)) expect(order.indexOf(p)).toBeGreaterThan(order.indexOf(table));
});
