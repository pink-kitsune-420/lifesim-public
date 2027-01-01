import { describe, expect, it } from 'vitest';
import { FloorPhysics, STEP, type Floor, type FloorBody, type Push } from '../src/lib/physics/floor';
import { touching } from '../src/lib/world/shove';

const ROOM: Floor = { minX: -4, maxX: 4, minZ: -4, maxZ: 4 };
type Given = Parameters<typeof make>[0][number];
const make = (bodies: (Partial<FloorBody> & { id: string })[], floor = ROOM, gravity = 1) =>
  new FloorPhysics(
    bodies.map((b) => ({ x: 0, z: 0, yaw: 0, w: 1, d: 1, mass: 40, grip: 0.35, ...b })),
    floor,
    gravity,
  );
const push = (body: string, more: Partial<Push> = {}): Push => ({ body, x: 0, z: -0.5, nx: 0, nz: 1, force: 320, speed: 1.4, ...more });
/** Keep pushing at the same spot of the back of it. */
function lean(p: FloorPhysics, id: string, seconds: number, more: Partial<Push> = {}, off = 0) {
  for (let i = 0; i < seconds * 60; i++) {
    const b = p.get(id)!;
    const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
    p.step(STEP, [push(id, { x: b.x + c * off - (s * b.d) / 2, z: b.z - s * off - (c * b.d) / 2, ...more })]);
  }
}
const settle = (p: FloorPhysics) => {
  for (let i = 0; i < 300 && !p.resting; i++) p.step(STEP);
};
const gone = (bodies: Given[], seconds = 2, more: Partial<Push> = {}) => {
  const p = make(bodies);
  lean(p, 'a', seconds, more);
  return p.get('a')!.z - (bodies[0]!.z ?? 0);
};

describe('pushing a thing over a floor', () => {
  it('goes more easily where things weigh less, and still stops where they weigh nothing', () => {
    const far = [1, 0.17, 0].map((gravity) => {
      const p = make([{ id: 'a', z: -3, mass: 120 }], ROOM, gravity);
      lean(p, 'a', 1);
      const there = p.get('a')!.z;
      for (let i = 0; i < 1200 && !p.resting; i++) p.step(STEP);
      expect(p.resting, `${gravity} g`).toBe(true);
      return there + 3;
    });
    expect(far[0]).toBe(0);
    expect(far[1]).toBeGreaterThan(0.2);
    expect(far[2]).toBeGreaterThanOrEqual(far[1]!);
  });
  it('goes the slower the heavier it is, and not at all when it is too heavy', () => {
    const far = [8, 40, 70, 88].map((mass) => gone([{ id: 'a', z: -3, mass }]));
    expect(far[0]).toBeGreaterThan(2);
    expect([...far].sort((a, b) => b - a)).toEqual(far);
    expect(far[3]!).toBeLessThan(0.25);
    expect(gone([{ id: 'a', mass: 120 }])).toBe(0);
    expect(gone([{ id: 'a', mass: 120, grip: 0.15 }])).toBeGreaterThan(0.5);
  });
  it('stops when nobody pushes, and sleeps', () => {
    const p = make([{ id: 'a', z: -3, mass: 20 }]);
    lean(p, 'a', 1);
    const z = p.get('a')!.z;
    settle(p);
    expect(p.resting).toBe(true);
    expect(p.get('a')!.z - z).toBeLessThan(0.4);
    const before = { ...p.get('a')! };
    expect(p.step(STEP)).toBe(false);
    expect(p.get('a')).toEqual(before);
  });
  it('turns when it is pushed at one end, the way that end goes', () => {
    const p = make([{ id: 'a', w: 2, d: 0.9 }]);
    lean(p, 'a', 1, {}, 0.8);
    // Its right end (+x) goes ahead to +z: the front turns towards -x.
    expect(p.get('a')!.yaw).toBeLessThan(-0.2);
    const q = make([{ id: 'a', w: 2, d: 0.9 }]);
    lean(q, 'a', 1, {}, -0.8);
    expect(q.get('a')!.yaw).toBeCloseTo(-p.get('a')!.yaw, 6);
  });
  it('can be pulled by hand, and follows the hand', () => {
    const p = make([{ id: 'a', z: 2, mass: 30 }]);
    for (let i = 0; i < 120; i++) p.step(STEP, [push('a', { x: p.get('a')!.x, z: p.get('a')!.z - 0.5, nz: -1, held: true })]);
    expect(p.get('a')!.z).toBeLessThan(0.8);
    expect(Math.abs(p.get('a')!.yaw)).toBeLessThan(0.02);
  });
});

describe('things in each other’s way', () => {
  it('push each other, and two weigh as much as two', () => {
    const p = make([
      { id: 'a', z: -2, mass: 30 },
      { id: 'b', z: -0.9, mass: 30 },
    ]);
    lean(p, 'a', 3);
    expect(p.get('b')!.z).toBeGreaterThan(0);
    expect(touching(p.get('a')!, p.get('b')!)?.depth ?? 0).toBeLessThan(0.01);
    expect(p.get('a')!.z + 2).toBeLessThan(gone([{ id: 'a', z: -2, mass: 30 }], 3));
    const heavy = make([
      { id: 'a', z: -2, mass: 50 },
      { id: 'b', z: -1, mass: 60 },
    ]);
    lean(heavy, 'a', 2);
    expect(heavy.get('a')!.z).toBeCloseTo(-2, 1);
  });
  it('stop at the wall, flat against it', () => {
    const p = make([{ id: 'a', z: 2.5, yaw: 0.3, mass: 20, w: 1.4, d: 0.6 }]);
    lean(p, 'a', 4, { nx: 0, nz: 1 });
    const b = p.get('a')!;
    const reach = (Math.abs(Math.sin(b.yaw)) * b.w + Math.abs(Math.cos(b.yaw)) * b.d) / 2;
    expect(b.z + reach).toBeLessThanOrEqual(4 + 1e-6);
    expect(Math.abs(b.yaw)).toBeLessThan(0.05);
  });
  it('never go into what can’t be moved', () => {
    const p = make([
      { id: 'a', z: -1.5, mass: 15 },
      { id: 'oven', z: 0.5, mass: Infinity },
    ]);
    lean(p, 'a', 3);
    expect(p.get('a')!.z).toBeLessThanOrEqual(-0.49);
    expect(p.get('oven')).toMatchObject({ x: 0, z: 0.5, yaw: 0 });
  });
  it('may stand in each other from the start, and come out of it', () => {
    const p = make([
      { id: 'chair', z: 0.1, w: 0.5, d: 0.5, mass: 5 },
      { id: 'table', z: 0.6, w: 1.6, mass: 30 },
    ]);
    lean(p, 'table', 0.5);
    expect(p.get('chair')).toMatchObject({ x: 0, z: 0.1 });
  });
  it('lets a chair go under a table as far as its back, and a stool right under', () => {
    const table = { id: 'table', z: 1, w: 1.6, d: 0.9, mass: 90, hollow: true };
    const chair = make([{ id: 'chair', z: 0, w: 0.5, d: 0.5, mass: 5, low: { back: 0.1 } }, table]);
    lean(chair, 'chair', 2, { force: 100 });
    // Its back is against the edge of the table, and the table hasn't moved.
    expect(chair.get('chair')!.z).toBeCloseTo(1 - 0.45 + 0.25 - 0.1, 1);
    expect(chair.get('table')!.z).toBeCloseTo(1, 2);
    const stool = make([{ id: 'stool', z: 0, w: 0.4, d: 0.4, mass: 4, low: { back: 0 } }, table]);
    lean(stool, 'stool', 1.2, { force: 100 });
    expect(stool.get('stool')!.z).toBeGreaterThan(1);
  });
  it('go straighter with two hands on them', () => {
    const turned = [0, 0.3].map((wide) => {
      const p = make([{ id: 'a', z: -2, w: 0.5, d: 0.5, mass: 10 }]);
      lean(p, 'a', 1, { wide }, 0.1);
      return Math.abs(p.get('a')!.yaw);
    });
    expect(turned[1]!).toBeLessThan(turned[0]! * 0.8);
  });
});

describe('the same push', () => {
  const run = (bodies: Given[], frames: number[]) => {
    const p = make(bodies);
    for (const dt of frames) p.step(dt, [push('a', { x: 0.3, z: p.get('a')!.z - 0.5 })]);
    settle(p);
    return bodies
      .map((b) => p.get(b.id)!)
      .map(({ id, x, z, yaw }) => ({ id, x, z, yaw }))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
  };
  const bodies: Given[] = [
    { id: 'a', z: -3, mass: 25 },
    { id: 'b', z: -1.5, x: 0.3, mass: 12, yaw: 0.4 },
    { id: 'c', z: 0.5, mass: 20 },
  ];
  it('ends the same way every time, whatever order things are listed in', () => {
    const frames = Array.from({ length: 150 }, () => STEP);
    expect(run(bodies, frames)).toEqual(run([...bodies].reverse(), frames));
  });
  it('ends in nearly the same place at 30 as at 60 pictures a second', () => {
    const [fast, slow] = [
      run(
        bodies,
        Array.from({ length: 120 }, () => 1 / 60),
      ),
      run(
        bodies,
        Array.from({ length: 60 }, () => 1 / 30),
      ),
    ];
    fast.forEach((b, i) => expect(Math.hypot(b.x - slow[i]!.x, b.z - slow[i]!.z)).toBeLessThan(0.15));
  });
  it('holds out for anything: a room full, pushed about at random', () => {
    let seed = 5;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const many = Array.from({ length: 24 }, (_, i) => ({
      id: `p${i}`,
      x: -3.3 + (i % 6) * 1.3,
      z: -3 + Math.floor(i / 6) * 1.8,
      w: 0.5 + rnd() * 0.6,
      d: 0.4 + rnd() * 0.6,
      yaw: rnd() * 6,
      mass: 5 + rnd() * 60,
    }));
    const p = make(many);
    for (let k = 0; k < 60; k++) {
      const a = rnd() * 6.283;
      lean(p, `p${Math.floor(rnd() * 24)}`, 0.5, { nx: Math.sin(a), nz: Math.cos(a) });
    }
    settle(p);
    expect(p.resting).toBe(true);
    for (const { id } of many) {
      const b = p.get(id)!;
      expect([b.x, b.z, b.yaw].every(Number.isFinite), id).toBe(true);
      expect(Math.max(Math.abs(b.x), Math.abs(b.z)), id).toBeLessThan(4);
    }
    for (const a of many)
      for (const b of many) if (a.id < b.id) expect(touching(p.get(a.id)!, p.get(b.id)!)?.depth ?? 0, `${a.id} ${b.id}`).toBeLessThan(0.05);
  });
  it('costs nothing at rest, and little in a full room', () => {
    const p = make(Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, x: -3.3 + (i % 6) * 1.3, z: -3.4 + Math.floor(i / 6) * 1.6 })));
    const time = (f: () => void, n: number) => {
      const t = performance.now();
      for (let i = 0; i < n; i++) f();
      return (performance.now() - t) / n;
    };
    lean(p, 'p0', 0.5);
    expect(time(() => p.step(STEP, [push('p2', { x: p.get('p2')!.x, z: p.get('p2')!.z - 0.5 })]), 200)).toBeLessThan(1);
    settle(p);
    expect(time(() => p.step(STEP), 2000)).toBeLessThan(0.02);
  });
});
