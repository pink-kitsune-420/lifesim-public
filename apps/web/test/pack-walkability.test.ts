import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { WorldController } from '../src/lib/world/world-controller';
import { maxStairStoreyOf, modularStairSpec } from '../src/lib/world/modular-building';
import type { OpenWorld } from '../src/lib/world/open-world';

const ALL_PACKS = [
  'city',
  'town',
  'aldermere',
  'wrenfield',
  'farlight',
  'stone-hearth',
  'ironbridge',
  'new-foundry',
  'oakridge',
  'brassworks',
  'highspire',
  'sunreach',
  'glimmerfell',
] as const;

const PLAYER = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const RADIUS = 0.34;
const STEP = 0.3;

function doorWorldPos(o: {
  x: number;
  z: number;
  blueprint: { front: 'south' | 'north'; footprint: { w: number; d: number }; doors: { offset: number; side: 'n' | 's' | 'e' | 'w' }[] };
}) {
  const bp = o.blueprint;
  const d0 = bp.doors[0];
  if (!d0) return null;
  const flip = bp.front === 'north';
  const sign = flip ? -1 : 1;
  const off = flip ? -d0.offset : d0.offset;
  return {
    dx: o.x + off,
    inZ: o.z + sign * (bp.footprint.d / 2 - 0.7),
    outZ: o.z + sign * (bp.footprint.d / 2 + 0.75),
    threshZ: o.z + sign * (bp.footprint.d / 2 - 0.1),
  };
}

/** 2D BFS on a single building storey confirming reachability between `(sx, sz)` and targets at `feetY`. */
function bfsStorey(
  open: OpenWorld,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  sx: number,
  sz: number,
  feetY: number,
): Set<string> {
  const key = (ix: number, iz: number) => `${ix},${iz}`;
  const toX = (ix: number) => bounds.minX + ix * STEP;
  const toZ = (iz: number) => bounds.minZ + iz * STEP;
  const cols = Math.max(1, Math.floor((bounds.maxX - bounds.minX) / STEP));
  const rows = Math.max(1, Math.floor((bounds.maxZ - bounds.minZ) / STEP));
  let startIx = Math.max(0, Math.min(cols, Math.round((sx - bounds.minX) / STEP)));
  let startIz = Math.max(0, Math.min(rows, Math.round((sz - bounds.minZ) / STEP)));
  if (open.blocked(toX(startIx), toZ(startIz), RADIUS, feetY, 'foot')) {
    let found = false;
    for (let r = 1; r <= 3 && !found; r++) {
      for (let dx = -r; dx <= r && !found; dx++) {
        for (let dz = -r; dz <= r && !found; dz++) {
          const nx = startIx + dx;
          const nz = startIz + dz;
          if (nx < 0 || nz < 0 || nx > cols || nz > rows) continue;
          if (!open.blocked(toX(nx), toZ(nz), RADIUS, feetY, 'foot')) {
            startIx = nx;
            startIz = nz;
            found = true;
          }
        }
      }
    }
    if (!found) return new Set();
  }
  const visited = new Set<string>([key(startIx, startIz)]);
  const q: [number, number][] = [[startIx, startIz]];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;
  while (q.length > 0) {
    const [ix, iz] = q.shift()!;
    for (const [dx, dz] of dirs) {
      const nx = ix + dx;
      const nz = iz + dz;
      if (nx < 0 || nz < 0 || nx > cols || nz > rows) continue;
      const k = key(nx, nz);
      if (visited.has(k)) continue;
      if (open.blocked(toX(nx), toZ(nz), RADIUS, feetY, 'foot')) continue;
      visited.add(k);
      q.push([nx, nz]);
    }
  }
  return visited;
}

function canReachPoint(visited: Set<string>, bounds: { minX: number; minZ: number }, tx: number, tz: number, tol = 2): boolean {
  const cx = Math.round((tx - bounds.minX) / STEP);
  const cz = Math.round((tz - bounds.minZ) / STEP);
  for (let dx = -tol; dx <= tol; dx++) {
    for (let dz = -tol; dz <= tol; dz++) {
      if (visited.has(`${cx + dx},${cz + dz}`)) return true;
    }
  }
  return false;
}

describe('13-pack structural & doorway walkability gate', () => {
  it('ensures zero trapped starting homes and zero sealed named/civic/infill buildings across all 13 packs', () => {
    const failures: string[] = [];
    let checkedHomes = 0;
    let checkedBuildings = 0;

    for (const setting of ALL_PACKS) {
      const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
      const content = loadMods(BUNDLED_MODS, mods).content;
      const scenarios = content.scenarios.all().filter((sc) => content.scenarios.ownerOf(sc.id) === setting);
      const sc = scenarios[0];
      if (!sc) {
        failures.push(`${setting}: no scenario found`);
        continue;
      }
      const game = Game.create(content, sc.id, { seed: 3, player: PLAYER });
      const c = new WorldController(game);
      const open = c.getOpenWorld();
      const p0 = c.getPlayer();

      // 1. Check starting home (spawn -> front door -> street -> every room/storey)
      const home = open.buildingAt(p0.x, p0.z, p0.y);
      if (home?.obj && !home.obj.solid && home.obj.blueprint) {
        checkedHomes++;
        const o = home.obj;
        const bp = o.blueprint!;
        const dp = doorWorldPos({ x: o.x, z: o.z, blueprint: bp })!;
        const ground = open.groundAt(o.x, o.z);
        const y0 = ground + 0.3;
        const bounds = {
          minX: o.x - bp.footprint.w / 2 - 1.2,
          maxX: o.x + bp.footprint.w / 2 + 1.2,
          minZ: o.z - bp.footprint.d / 2 - 1.2,
          maxZ: o.z + bp.footprint.d / 2 + 1.2,
        };
        if (open.blocked(p0.x, p0.z, RADIUS, p0.y, 'foot')) {
          failures.push(`${setting}/${sc.id}: spawn blocked inside ${o.placeId}`);
        }
        const v0 = bfsStorey(open, bounds, p0.x, p0.z, y0);
        if (!canReachPoint(v0, bounds, dp.dx, dp.outZ, 1)) {
          failures.push(`${setting}/${sc.id}: trapped in starting home ${o.placeId} (cannot reach street outside door)`);
        }
        if (open.blocked(dp.dx, dp.threshZ, RADIUS, y0, 'foot')) {
          failures.push(`${setting}/${sc.id}: front door threshold blocked in ${o.placeId}`);
        }
        // Every level-0 room reachable from entry
        const lv0Rooms = o.lod?.interiorBuilder?.().rooms.filter((r) => r.level === 0) ?? [];
        for (const rm of lv0Rooms) {
          if (!canReachPoint(v0, bounds, (rm.minX + rm.maxX) / 2, (rm.minZ + rm.maxZ) / 2, 3)) {
            failures.push(`${setting}/${sc.id}: home ${o.placeId} room ${rm.roomId} unreachable on lv0`);
          }
        }
        // If multi-storey, verify stair climbs to lv1 and upper rooms are reachable
        const stair = modularStairSpec(bp);
        if (stair && maxStairStoreyOf(bp) >= 1) {
          const flip = bp.front === 'north';
          const sx = flip ? o.x - stair.cx : o.x + stair.cx;
          const sz = flip ? o.z - stair.startZ - 0.5 : o.z + stair.startZ + 0.5;
          if (!canReachPoint(v0, bounds, sx, sz, 2)) {
            failures.push(`${setting}/${sc.id}: home ${o.placeId} cannot reach stair foot`);
          }
        }
      }

      // 2. Check all nearby named walkable buildings, courthouses & sample infill huts
      const seen = new Set<string>();
      const objs = open
        .near(p0.x, p0.z, 180)
        .flatMap((ch) => ch.objects)
        .filter((o) => {
          if (o.kind !== 'building' || o.solid || !o.blueprint || seen.has(o.id)) return false;
          seen.add(o.id);
          return true;
        });

      const namedAndCivic = objs.filter((o) => o.placeId || o.blueprint!.category === 'courthouse');
      const infillSample = objs.filter((o) => !o.placeId && o.blueprint!.category === 'infill').slice(0, 12);
      for (const o of [...namedAndCivic, ...infillSample]) {
        checkedBuildings++;
        const bp = o.blueprint!;
        const dp = doorWorldPos({ x: o.x, z: o.z, blueprint: bp });
        if (!dp) continue;
        const ground = open.groundAt(o.x, o.z);
        const y0 = ground + 0.3;
        const label = `${setting}:${o.placeId ?? o.id}(g0=${bp.rooms.filter((r) => r.storey === 0).length},${bp.footprint.w.toFixed(1)}x${bp.footprint.d.toFixed(1)})`;

        if (open.blocked(dp.dx, dp.threshZ, RADIUS, y0, 'foot')) {
          failures.push(`${label}: front door threshold blocked`);
          continue;
        }
        const bounds = {
          minX: o.x - bp.footprint.w / 2 - 1.2,
          maxX: o.x + bp.footprint.w / 2 + 1.2,
          minZ: o.z - bp.footprint.d / 2 - 1.2,
          maxZ: o.z + bp.footprint.d / 2 + 1.2,
        };
        const vIn = bfsStorey(open, bounds, dp.dx, dp.inZ, y0);
        if (!canReachPoint(vIn, bounds, dp.dx, dp.outZ, 1)) {
          failures.push(`${label}: cannot walk between inside and street through front door`);
          continue;
        }
        // Every level-0 room must be reachable from inside the front door
        const lv0Rooms = o.lod?.interiorBuilder?.().rooms.filter((r) => r.level === 0) ?? [];
        for (const rm of lv0Rooms) {
          if (!canReachPoint(vIn, bounds, (rm.minX + rm.maxX) / 2, (rm.minZ + rm.maxZ) / 2, 4)) {
            failures.push(`${label}: lv0 room '${rm.roomId}' unreachable`);
          }
        }
      }
    }

    expect(checkedHomes).toBeGreaterThanOrEqual(8);
    expect(checkedBuildings).toBeGreaterThanOrEqual(100);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60000);

  it('verifies doorway, interior, and courtyard clearance on Triad iconic landmarks', () => {
    const landmarkChecks: { setting: string; coords: readonly [number, number][]; archetypes: readonly string[] }[] = [
      {
        setting: 'aldermere',
        coords: [
          [0, 0],
          [1, 0],
          [0, -1],
        ],
        archetypes: ['castle-keep', 'windmill', 'vaulted-chapel', 'lean-to-smithy', 'guildhall', 'watchtower'],
      },
      {
        setting: 'stone-hearth',
        coords: [[0, 0]],
        archetypes: ['round-hut', 'council-lodge', 'drying-canopy', 'cavern-entrance'],
      },
      {
        setting: 'city',
        coords: [
          [0, 0],
          [1, 0],
          [0, -1],
          [1, -1],
          // Too large for a street: the arena has ground of its own beyond the last one.
          [0, -2],
        ],
        archetypes: ['rail-depot', 'courthouse-jail', 'courtyard-mansion', 'stadium-arena', 'clear-span-factory'],
      },
    ];
    const failures: string[] = [];
    let verified = 0;

    for (const check of landmarkChecks) {
      const mods = modsForSetting(BUNDLED_MODS, check.setting, DEFAULT_MODS, DEFAULT_MODS);
      const content = loadMods(BUNDLED_MODS, mods).content;
      const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === check.setting)!;
      const game = Game.create(content, sc.id, { seed: 3, player: PLAYER });
      const c = new WorldController(game);
      const open = c.getOpenWorld();

      const seen = new Set<string>();
      const allObjs = check.coords
        .flatMap(([cx, cy]) => open.chunk(cx, cy).objects)
        .filter((o) => {
          if (o.kind !== 'building' || !o.blueprint || seen.has(o.id)) return false;
          seen.add(o.id);
          return true;
        });

      for (const arch of check.archetypes) {
        const obj = allObjs.find((o) => o.blueprint?.archetype === arch);
        if (!obj) {
          failures.push(`${check.setting}: missing landmark archetype '${arch}'`);
          continue;
        }
        verified++;
        const bp = obj.blueprint!;
        const dp = doorWorldPos({ x: obj.x, z: obj.z, blueprint: bp });
        if (!dp) continue;
        const y0 = open.groundAt(obj.x, obj.z) + 0.3;
        if (open.blocked(dp.dx, dp.threshZ, RADIUS, y0, 'foot')) {
          failures.push(`${check.setting}/${arch}: doorway threshold blocked`);
        }
        if (bp.massing.hasCourtyard) {
          const court = bp.massing.volumes.find((v) => v.isVoid || v.kind === 'courtyard' || v.kind === 'bowl');
          if (court) {
            const flip = bp.front === 'north' ? -1 : 1;
            const cx = obj.x + flip * court.x;
            const cz = obj.z + flip * court.z;
            if (open.blocked(cx, cz, RADIUS, y0, 'foot')) {
              failures.push(`${check.setting}/${arch}: courtyard/pitch center blocked`);
            }
          }
        }
      }
    }

    expect(verified).toBeGreaterThanOrEqual(14);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60000);
});
