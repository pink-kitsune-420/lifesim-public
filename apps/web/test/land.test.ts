import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  distanceTo,
  LAND_CELLS,
  LAND_STEP,
  landPatch,
  METRES_PER_UNIT,
  samplePath,
  STEEPEST,
  worldMapChunkDb,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { MeshBasicMaterial } from 'three';
import { buildLandMesh } from '../src/lib/world/land-mesh';
import { WorldController } from '../src/lib/world/world-controller';
import { CHUNK_METRES, OpenWorld, isTree } from '../src/lib/world/open-world';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const worlds = content.scenarios
  .all()
  .map((s) => [s.id, Game.create(content, s.id, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } }).world] as const);
const RING = [-3, -2, -1, 0, 1, 2, 3, 4];
const tiles = RING.flatMap((cx) => RING.map((cy) => [cx, cy] as const));

describe('the land', () => {
  it.each(worlds)('%s: is level in town, joins up everywhere and is never too steep', (_id, world) => {
    const open = new OpenWorld(world);
    let highest = 0;
    let steepest = 0;
    for (const [cx, cy] of tiles) {
      const c = open.chunk(cx, cy);
      if (c.town) expect(c.land).toBeNull();
      const patch = c.land?.patch;
      if (!patch) continue;
      for (let j = 0; j <= LAND_CELLS; j++)
        for (let i = 0; i <= LAND_CELLS; i++) {
          const h = patch.corner(i, j);
          highest = Math.max(highest, h);
          if (i < LAND_CELLS && j < LAND_CELLS)
            steepest = Math.max(steepest, Math.hypot(patch.corner(i + 1, j) - h, patch.corner(i, j + 1) - h) / LAND_STEP);
        }
      const [east, south] = [open.chunk(cx + 1, cy).land?.patch, open.chunk(cx, cy + 1).land?.patch];
      for (let k = 0; k <= LAND_CELLS; k++) {
        expect(Math.abs((east?.corner(0, k) ?? 0) - patch.corner(LAND_CELLS, k))).toBeLessThan(0.06);
        expect(Math.abs((south?.corner(k, 0) ?? 0) - patch.corner(k, LAND_CELLS))).toBeLessThan(0.06);
      }
    }
    expect(highest).toBeGreaterThan(5);
    expect(steepest).toBeLessThan(STEEPEST);
  });

  it.each(worlds)('%s: water lies level, and nothing but reeds and rocks grows in it or on a path', (_id, world) => {
    const open = new OpenWorld(world);
    let lakes = 0;
    let trees = 0;
    for (const [cx, cy] of tiles) {
      const c = open.chunk(cx, cy);
      const paths = worldMapChunkDb
        .getChunk(world, cx, cy)
        .landmarks.filter((l) => l.kind === 'path')
        .map((l) =>
          samplePath(l.path!, 16).map(([a, b]): [number, number] => [
            cx * CHUNK_METRES + a * METRES_PER_UNIT,
            cy * CHUNK_METRES + b * METRES_PER_UNIT,
          ]),
        );
      lakes += c.water.lakes.length;
      trees += c.objects.filter(isTree).length;
      for (const lake of c.water.lakes) {
        for (const [x, z] of lake) expect(open.groundAt(x, z)).toBeLessThan(0.05);
        for (const p of paths) for (const [x, z] of p) expect(distanceTo(lake, x, z, true)).toBeGreaterThan(1);
        const [x, z] = [lake.reduce((m, p) => m + p[0], 0) / lake.length, lake.reduce((m, p) => m + p[1], 0) / lake.length];
        expect(open.blocked(x, z, 0.3)).toBe(true);
      }
      for (const o of c.objects.filter(isTree)) {
        expect(o.y).toBeCloseTo(open.groundAt(o.x, o.z), 1);
        for (const p of paths) expect(distanceTo(p, o.x, o.z)).toBeGreaterThan(1.5);
        for (const lake of c.water.lakes) expect(distanceTo(lake, o.x, o.z, true)).toBeGreaterThan(0);
      }
    }
    expect(lakes).toBeGreaterThan(2);
    expect(trees).toBeGreaterThan(300);
  });

  it('paths carry on across the border between tiles', () => {
    const world = worlds[0]![1];
    const ends = (cx: number, cy: number) =>
      worldMapChunkDb
        .getChunk(world, cx, cy)
        .landmarks.filter((l) => l.kind === 'path')
        .map((l) => samplePath(l.path!)[0]!)
        // The one up to a cave starts where the others meet.
        .filter((p) => p.some((v) => v === 0 || v === 512));
    let joined = 0;
    for (const [cx, cy] of tiles)
      for (const [x, y] of ends(cx, cy)) {
        const [nx, ny, at] =
          x === 512 ? [cx + 1, cy, [0, y]] : x === 0 ? [cx - 1, cy, [512, y]] : y === 512 ? [cx, cy + 1, [x, 0]] : [cx, cy - 1, [x, 512]];
        expect(ends(nx as number, ny as number)).toContainEqual(at);
        joined++;
      }
    expect(joined).toBeGreaterThan(40);
  });

  it('draws the 3D ground exactly where people stand, facing up', () => {
    const open = new OpenWorld(worlds[0]![1]);
    const c = tiles.map(([x, y]) => open.chunk(x, y)).find((t) => t.land)!;
    const mesh = buildLandMesh(c.land!, new MeshBasicMaterial());
    const [p, n] = [mesh.geometry.getAttribute('position'), mesh.geometry.getAttribute('normal')];
    expect(p.count).toBeGreaterThan(LAND_CELLS * LAND_CELLS * 6 - 1);
    for (let i = 0; i < p.count; i += 7) {
      expect(
        Math.abs(
          p.getY(i) - open.groundAt(Math.min(p.getX(i), (c.cx + 1) * CHUNK_METRES - 1e-3), Math.min(p.getZ(i), (c.cy + 1) * CHUNK_METRES - 1e-3)),
        ),
      ).toBeLessThan(0.08);
      expect(n.getY(i)).toBeGreaterThan(0.9);
    }
    // Light falls the same on both sides of a tile border.
    for (let j = 0; j <= LAND_CELLS; j++) {
      const next = open.chunk(c.cx + 1, c.cy).land?.patch;
      if (next) expect(c.land!.patch.corner(LAND_CELLS + 1, j)).toBeCloseTo(next.corner(1, j), 3);
    }
    for (let i = 0; i < p.count; i += 3) {
      const [ax, az, bx, bz, qx, qz] = [p.getX(i), p.getZ(i), p.getX(i + 1), p.getZ(i + 1), p.getX(i + 2), p.getZ(i + 2)];
      // Slivers thinner than a coordinate can say may come out as nothing.
      expect((bz - az) * (qx - ax) - (bx - ax) * (qz - az)).toBeGreaterThan(-1e-4);
    }
  });

  it('gives layers of ground that overlap their own height, so they never flicker through each other', () => {
    const open = new OpenWorld(worlds[0]![1]);
    for (const [cx, cy] of tiles) {
      const c = open.chunk(cx, cy);
      if (c.town || c.water.all) continue;
      const tops = new Map<string, number>();
      for (const p of c.ground) {
        const top = Math.round((p.y + p.h) * 1e4);
        for (const [colour, at] of tops) if (colour !== p.c) expect(Math.abs(at - top), `${colour} and ${p.c}`).toBeGreaterThan(3);
        tops.set(p.c, top);
      }
      // A power station goes by its own name.
      if (!worldMapChunkDb.getChunk(worlds[0]![1], cx, cy).works)
        expect(open.areaAt(c.cx * CHUNK_METRES + 5, c.cy * CHUNK_METRES + 5)).toMatch(
          /^[A-Z][a-z]+ (Woods|Lakes|Fields|Hills|Mountains|Moor|Marsh|Meadows)$/,
        );
    }
    expect(open.areaAt(10, 10)).toBeNull();
  });

  it('carries you up and down as you walk, and puts you back at the same height after loading', () => {
    const game = Game.create(content, worlds[0]![0], { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
    const open = new OpenWorld(game.world);
    const [x, z] = tiles
      .flatMap(([cx, cy]) => [20, 60, 100, 140].map((q) => [cx * CHUNK_METRES + q, cy * CHUNK_METRES + q] as const))
      .find(([a, b]) => [0, 5, 10, 15, 20, 25].every((d) => !open.blocked(a + d, b, 0.6)) && open.groundAt(a + 22, b) - open.groundAt(a, b) > 2.5)!;
    game.emit('world.position', { place: game.player.location, room: null, x, z, yaw: 0 });
    const ctrl = new WorldController(game);
    const heights: number[] = [];
    for (let i = 0; i < 400; i++) {
      ctrl.step(0.05, { moveX: 1 });
      const me = ctrl.getPlayer();
      expect(me.y).toBeCloseTo(ctrl.getOpenWorld().groundAt(me.x, me.z), 5);
      heights.push(me.y);
    }
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(1);
    const loaded = new WorldController(game);
    expect(loaded.getPlayer().y).toBeCloseTo(ctrl.getPlayer().y, 1);
  });

  it('is the same every time, and finds the ground along a line of sight', () => {
    const world = worlds[0]![1];
    const map = (x: number, y: number) => worldMapChunkDb.getChunk(world, x, y);
    const open = new OpenWorld(world);
    const hill = tiles
      .flatMap(([cx, cy]) =>
        map(cx, cy)
          .landmarks.filter((l) => l.kind === 'hill')
          .map((l) => ({ x: cx * CHUNK_METRES + l.x * METRES_PER_UNIT, z: cy * CHUNK_METRES + l.y * METRES_PER_UNIT })),
      )
      .sort((a, b) => open.groundAt(b.x, b.z) - open.groundAt(a.x, a.z))[0]!;
    const [cx, cy] = [Math.floor(hill.x / CHUNK_METRES), Math.floor(hill.z / CHUNK_METRES)];
    expect(landPatch(cx, cy, map)!.heights).toEqual(landPatch(cx, cy, map)!.heights);
    const top = open.groundAt(hill.x, hill.z);
    const seen = open.sightedGround({ x: hill.x - 20, y: top + 20, z: hill.z }, { x: Math.SQRT1_2, y: -Math.SQRT1_2, z: 0 })!;
    expect(Math.abs(seen.x - hill.x)).toBeLessThan(0.3);
    expect(open.solidAt(hill.x, top - 1, hill.z)).toBe(true);
  });
});
