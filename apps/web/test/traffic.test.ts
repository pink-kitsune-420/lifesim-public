import { describe, expect, it } from 'vitest';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  Traffic,
  busyness,
  lightFor,
  roadsOf,
  carriageWidth,
  worldMapChunkDb,
  CHUNK_METRES,
  type RoadUser,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { paintPartsAt } from '../src/components/world/paint-spin-2d';

const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
const worlds = content.scenarios
  .all()
  .map((s) => [s.id, Game.create(content, s.id, { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } }).world] as const);
/** The main crossing of the first district. */
const middle = (world: (typeof worlds)[0][1]) => {
  const c = worldMapChunkDb.curatedChunks(world)[0]!;
  return { x: (c.cx + 0.5) * CHUNK_METRES, z: (c.cy + 0.5) * CHUNK_METRES };
};
const DT = 1 / 20;
/** How far apart two cars are, treating each as a rounded bar. */
const apart = (a: RoadUser & { d?: number }, b: RoadUser & { d?: number }) => {
  let best = Infinity;
  for (let i = -2; i <= 2; i++)
    for (let k = -2; k <= 2; k++) {
      const [p, q] = [(i / 2) * (a.d! / 2 - 0.9), (k / 2) * (b.d! / 2 - 0.9)];
      best = Math.min(
        best,
        Math.hypot(a.x + Math.sin(a.yaw!) * p - b.x - Math.sin(b.yaw!) * q, a.z + Math.cos(a.yaw!) * p - b.z - Math.cos(b.yaw!) * q),
      );
    }
  return best;
};

describe('traffic', () => {
  it.each(worlds)('%s: keeps moving for five minutes without a crash, on the road all the way', (_id, world) => {
    const at = middle(world);
    const t = new Traffic(world, 7);
    const still = new Map<number, number>();
    const before = new Map<number, { x: number; z: number }>();
    let [driven, longest, closest, jump, off] = [0, 0, Infinity, 0, 0];
    for (let i = 0; i < 300 / DT; i++) {
      t.step(DT, at, [], 17);
      for (const c of t.cars) {
        const was = before.get(c.id);
        if (was) {
          const m = Math.hypot(c.x - was.x, c.z - was.z);
          driven += m;
          jump = Math.max(jump, m - c.speed * DT);
        }
        before.set(c.id, { x: c.x, z: c.z });
        const s = c.speed < 0.3 ? (still.get(c.id) ?? 0) + DT : 0;
        still.set(c.id, s);
        longest = Math.max(longest, s);
      }
      if (i % 5) continue;
      for (const [k, a] of t.cars.entries()) {
        for (const b of t.cars.slice(k + 1))
          if (Math.abs(a.x - b.x) < 6 && Math.abs(a.z - b.z) < 6) closest = Math.min(closest, apart({ ...a, r: 0.9 }, { ...b, r: 0.9 }));
        const { runs } = roadsOf(worldMapChunkDb.getChunk(world, Math.floor(a.x / CHUNK_METRES), Math.floor(a.z / CHUNK_METRES)));
        const kept = runs.some((r) => {
          const [along, across] = r.axis === 'x' ? [a.x, a.z] : [a.z, a.x];
          return along > r.from - 1 && along < r.to + 1 && Math.abs(across - r.line) < carriageWidth(r.kind) / 2 - 0.6;
        });
        if (!kept) off++;
      }
    }
    expect(t.cars.length).toBeGreaterThan(20);
    expect(off).toBe(0);
    expect(closest).toBeGreaterThan(1.75);
    expect(jump).toBeLessThan(0.15);
    expect(longest).toBeLessThan(75);
    expect(driven / 300 / t.cars.length).toBeGreaterThan(3);
  });

  it('stops for someone standing in the road, and drives on when they leave', () => {
    const [, world] = worlds[0]!;
    const at = middle(world);
    const t = new Traffic(world, 3);
    // In the inner lane of the avenue, halfway down a block.
    const you: RoadUser = { x: at.x + 30, z: at.z + 1.55, r: 0.3 };
    let nearest = Infinity;
    let waiting = 0;
    for (let i = 0; i < 90 / DT; i++) {
      t.step(DT, at, [you], 17);
      for (const c of t.cars) {
        const [dx, dz] = [you.x - c.x, you.z - c.z];
        const [ahead, side] = [dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw), dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw)];
        if (Math.abs(side) < 1.1 && ahead > 0 && i > 10 / DT) {
          nearest = Math.min(nearest, ahead - c.d / 2);
          if (ahead < 6 && c.speed === 0) waiting = Math.max(waiting, 1);
        }
      }
    }
    expect(waiting).toBe(1);
    expect(nearest).toBeGreaterThan(0.8);
    const stuck = t.cars.find((c) => c.speed === 0 && Math.hypot(c.x - you.x, c.z - you.z) < 6)!;
    const from = { x: stuck.x, z: stuck.z };
    for (let i = 0; i < 4 / DT; i++) t.step(DT, at, [], 17);
    expect(Math.hypot(stuck.x - from.x, stuck.z - from.z)).toBeGreaterThan(5);
  });

  it('never gives both roads green, is quiet at night, and runs the same every time', () => {
    for (let s = 0; s < 80; s += 0.25) expect([lightFor('x', s), lightFor('z', s)].filter((l) => l !== 'red').length).toBeLessThan(2);
    expect(busyness(3)).toBeLessThan(0.2);
    expect(busyness(17.5)).toBeGreaterThan(0.9);
    const [, world] = worlds[0]!;
    const [a, b] = [new Traffic(world, 5), new Traffic(world, 5)];
    for (let i = 0; i < 400; i++) for (const t of [a, b]) t.step(DT, middle(world), [], 12);
    expect(a.cars).toEqual(b.cars);
  });
});

describe('a car in the drawn views', () => {
  it('is outlined without a line across it when it points straight along a street', () => {
    for (let q = 0; q < 4; q++) {
      const lines: [number, number][][] = [];
      let path: [number, number][] = [];
      const ctx = new Proxy({} as Record<string, unknown>, {
        get: (_t, k) =>
          k === 'beginPath'
            ? () => (path = [])
            : k === 'moveTo' || k === 'lineTo'
              ? (x: number, y: number) => path.push([x, y])
              : k === 'stroke'
                ? () => lines.push(path)
                : () => {},
        set: () => true,
      });
      const body = [{ s: 'box' as const, x: 0, y: 0, z: 0, w: 1.8, h: 1, d: 4, c: '#cc4444' }];
      paintPartsAt(ctx as never, body, 0, 0, 0, (q * Math.PI) / 2, { ox: 0, oy: 0, s: 40, ky: 0.55, kz: 1 }, { ink: '#000000', daylight: 1 });
      expect(lines.length).toBe(1);
      lines[0]!.forEach(([x, y], i, all) => {
        const [nx, ny] = all[(i + 1) % all.length]!;
        expect(Math.min(Math.abs(x - nx), Math.abs(y - ny))).toBeLessThan(0.5);
      });
    }
  });
});
