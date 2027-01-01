import { describe, expect, it } from 'vitest';
import { hullOf } from '../src/lib/physics/hull';
import { SolidPhysics, type SolidSpec } from '../src/lib/physics/solid';

const floor = { ground: () => ({ y: 0 }) };
const run = (p: SolidPhysics, seconds: number): number => {
  let i = 0;
  for (; i < seconds * 60 && (i === 0 || p.awake); i++) p.step(1 / 60);
  return i / 60;
};
const at = (p: SolidPhysics, id: string) => p.bodies.get(id)!.pose();
/** How far from upright, in degrees. */
const tilt = (p: SolidPhysics, id: string) => {
  const [x, , z] = at(p, id).q;
  return (Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (x * x + z * z)))) * 180) / Math.PI;
};
const box = (id: string, w: number, h: number, d: number, mass: number, more: Partial<SolidSpec> = {}): SolidSpec => ({
  id,
  shapes: [{ kind: 'box', w, h, d }],
  mass,
  ...more,
});
const cup = (id: string, more: Partial<SolidSpec> = {}): SolidSpec => ({ id, shapes: [{ kind: 'prism', r: 0.04, h: 0.1 }], mass: 0.3, ...more });

describe('shapes', () => {
  it('have all their sides facing out', () => {
    for (const s of [
      { kind: 'box', w: 1, h: 2, d: 3 },
      { kind: 'prism', r: 0.5, h: 1, top: 0.6 },
    ] as const) {
      const h = hullOf(s, 0, 0, 0);
      h.faces.forEach((f, i) => {
        const n = h.normals.slice(i * 3, i * 3 + 3);
        const d = f.map((v) => h.verts[v * 3]! * n[0]! + h.verts[v * 3 + 1]! * n[1]! + h.verts[v * 3 + 2]! * n[2]!);
        expect(Math.min(...d)).toBeGreaterThan(0);
        expect(Math.max(...d) - Math.min(...d)).toBeLessThan(1e-9);
      });
    }
  });
});

describe('a stack', () => {
  it.each([10, 20])('of %i boxes stands, and falls asleep', (n) => {
    const p = new SolidPhysics(
      Array.from({ length: n }, (_, i) => box(`b${i}`, 0.3, 0.3, 0.3, 4, { y: i * 0.302, x: (i % 2) * 0.01 })),
      floor,
    );
    expect(run(p, 60)).toBeLessThan(5);
    for (let i = 0; i < n; i++) {
      expect(Math.abs(at(p, `b${i}`).y - i * 0.3)).toBeLessThan(0.003);
      expect(Math.abs(at(p, `b${i}`).x - (i % 2) * 0.01)).toBeLessThan(0.005);
      expect(tilt(p, `b${i}`)).toBeLessThan(0.5);
    }
  });

  it('of fifteen in a pyramid stands', () => {
    const all: SolidSpec[] = [];
    for (let row = 0; row < 5; row++)
      for (let i = 0; i < 5 - row; i++) all.push(box(`p${row}${i}`, 0.3, 0.2, 0.2, 3, { x: (i - (4 - row) / 2) * 0.32, y: row * 0.202 }));
    const p = new SolidPhysics(all, floor);
    expect(run(p, 60)).toBeLessThan(5);
    for (const b of all) {
      expect(Math.abs(at(p, b.id).x - b.x!)).toBeLessThan(0.01);
      expect(tilt(p, b.id)).toBeLessThan(0.5);
    }
  });

  it('of five cups stands', () => {
    const p = new SolidPhysics(
      Array.from({ length: 5 }, (_, i) => cup(`c${i}`, { y: i * 0.101 })),
      floor,
    );
    expect(run(p, 60)).toBeLessThan(5);
    for (let i = 0; i < 5; i++) expect(at(p, `c${i}`).y).toBeCloseTo(i * 0.1, 2);
    expect(tilt(p, 'c4')).toBeLessThan(1);
  });

  it('holds something heavy on something light', () => {
    const p = new SolidPhysics([box('light', 0.3, 0.3, 0.3, 1), box('heavy', 0.3, 0.3, 0.3, 50, { y: 0.301 })], floor);
    expect(run(p, 60)).toBeLessThan(5);
    expect(at(p, 'heavy').y).toBeGreaterThan(0.29);
    expect(tilt(p, 'heavy')).toBeLessThan(0.5);
  });

  it('tips a table with a weight on its edge, and not with one in the middle', () => {
    const legs = [-0.3, 0.3].map((x) => ({ kind: 'box' as const, w: 0.05, h: 0.7, d: 0.5, x }));
    const with30 = (x: number) => {
      const table: SolidSpec = { id: 't', mass: 6, shapes: [{ kind: 'box', w: 1.4, h: 0.04, d: 0.6, y: 0.7 }, ...legs] };
      const p = new SolidPhysics([table, box('vase', 0.2, 0.3, 0.2, 30, { x, y: 0.741 })], floor);
      run(p, 20);
      return tilt(p, 't');
    };
    expect(with30(0.2)).toBeLessThan(0.5);
    expect(with30(0.5)).toBeGreaterThan(30);
  });

  it('comes down when its foot is pulled out', () => {
    const p = new SolidPhysics(
      Array.from({ length: 4 }, (_, i) => box(`b${i}`, 0.3, 0.3, 0.3, 4, { y: i * 0.301 })),
      floor,
    );
    run(p, 10);
    expect(p.awake).toBe(0);
    p.remove('b0');
    expect(p.awake).toBe(3);
    run(p, 20);
    expect(at(p, 'b1').y).toBeCloseTo(0, 2);
    expect(at(p, 'b3').y).toBeCloseTo(0.6, 2);
  });
});

describe('a thing', () => {
  it('stands on its edge when it is put there, and falls over when it is tapped', () => {
    const p = new SolidPhysics([box('book', 0.03, 0.24, 0.17, 0.6)], floor);
    expect(run(p, 60)).toBeLessThan(5);
    expect(tilt(p, 'book')).toBeLessThan(0.5);
    p.wake('book');
    p.bodies.get('book')!.wz = 4;
    run(p, 20);
    expect(tilt(p, 'book')).toBeGreaterThan(85);
    expect(p.awake).toBe(0);
  });

  it('rolls when it is round, and stops', () => {
    const q: [number, number, number, number] = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
    const p = new SolidPhysics(
      [cup('mug', { y: 0.05, q, vz: 1 }), { id: 'ball', shapes: [{ kind: 'ball', r: 0.1 }], mass: 0.5, x: 2, vz: 1 }],
      floor,
    );
    run(p, 60);
    expect(at(p, 'mug').z).toBeGreaterThan(0.15);
    expect(at(p, 'ball').z).toBeGreaterThan(at(p, 'mug').z);
    expect(p.awake).toBe(0);
  });

  it('bounces as much as it is made to', () => {
    const high = (bounce: number) => {
      const p = new SolidPhysics([{ id: 'b', shapes: [{ kind: 'ball', r: 0.1 }], mass: 0.5, y: 1, bounce }], floor);
      let [down, top] = [false, 0];
      for (let i = 0; i < 90; i++) {
        p.step(1 / 60);
        const b = p.bodies.get('b')!;
        down ||= b.vy > 0;
        if (down) top = Math.max(top, at(p, 'b').y);
      }
      return top;
    };
    expect(high(0)).toBeLessThan(0.02);
    expect(high(0.7)).toBeGreaterThan(0.38);
    expect(high(0.7)).toBeLessThan(0.56);
  });

  it('falls as fast as the world pulls', () => {
    const after = (gravity: number) => {
      const p = new SolidPhysics([box('b', 0.1, 0.1, 0.1, 1, { y: 50 })], { ...floor, gravity });
      for (let i = 0; i < 60; i++) p.step(1 / 60);
      return 50 - at(p, 'b').y;
    };
    expect(after(1)).toBeCloseTo(4.9, 1);
    expect(after(0.17)).toBeCloseTo(0.83, 1);
    expect(after(0)).toBe(0);
  });

  it('slides on a slope of ice, and not on one of wood', () => {
    const [nx, ny] = [-Math.sin(0.2), Math.cos(0.2)];
    const on = (grip: number) => {
      const q: [number, number, number, number] = [0, 0, Math.sin(0.1), Math.cos(0.1)];
      const p = new SolidPhysics([box('b', 0.2, 0.1, 0.2, 2, { q, grip })], {
        ground: (x) => ({ y: Math.tan(0.2) * x, nx, ny, nz: 0 }),
        groundGrip: grip,
      });
      for (let i = 0; i < 120; i++) p.step(1 / 60);
      return Math.abs(at(p, 'b').x);
    };
    expect(on(0.5)).toBeLessThan(0.01);
    expect(on(0.05)).toBeGreaterThan(1);
  });

  it('never goes through a wall or the floor, however hard it is thrown', () => {
    for (const shape of [{ kind: 'box', w: 0.03, h: 0.2, d: 0.15 }, { kind: 'prism', r: 0.03, h: 0.1 }, { kind: 'ball', r: 0.03 }] as const)
      for (const [vx, vy, spin] of [[40, 0, 0], [30, -20, 30], [12, 3, 50], [3, -40, 5]] as const) {
        const wall: SolidSpec = { id: 'wall', shapes: [{ kind: 'box', w: 0.1, h: 3, d: 6 }], mass: Infinity, x: 2 };
        const p = new SolidPhysics([wall, { id: 't', shapes: [shape], mass: 0.4, y: 1, vx, vy, wz: spin, wy: spin / 2 }], floor);
        for (let i = 0; i < 300; i++) {
          p.step(1 / 60);
          expect(p.bodies.get('t')!.x).toBeLessThan(1.97);
          expect(p.bodies.get('t')!.y).toBeGreaterThan(0);
        }
      }
  }); // prettier-ignore

  it('tips when it is pushed high and slides when it is pushed low', () => {
    const shoved = (high: number) => {
      const p = new SolidPhysics([box('w', 1, 1.6, 0.9, 60, { grip: 0.35 })], floor);
      for (let i = 0; i < 240; i++) {
        if (i < 45) p.push('w', { x: 0, y: high, z: -0.45 }, { x: 0, y: 0, z: 370 });
        p.step(1 / 60);
      }
      return { tilt: tilt(p, 'w'), z: p.bodies.get('w')!.z };
    };
    expect(shoved(0.3).tilt).toBeLessThan(2);
    expect(shoved(0.3).z).toBeGreaterThan(0.05);
    expect(shoved(1.5).tilt).toBeGreaterThan(80);
  });
});

describe('grip', () => {
  const shoved = (force: number, more: Partial<SolidSpec>) => {
    const p = new SolidPhysics([box('b', 0.6, 0.4, 0.6, 20, more)], { ...floor, groundGrip: 0.5 });
    for (let i = 0; i < 60; i++) {
      p.push('b', { x: 0, y: 0.05, z: 0 }, { x: force, y: 0, z: 0 });
      p.step(1 / 60);
    }
    return at(p, 'b').x;
  };
  it('takes more to start something than to keep it going', () => {
    // 20 kg: about 98 N to keep it going, and 110 or 130 to start it.
    expect(shoved(120, { grip: 0.5, starts: 0.7 })).toBeLessThan(0.005);
    expect(shoved(120, { grip: 0.5, starts: 0.5 })).toBeGreaterThan(0.1);
  });
  it('lets a cup be set down on a table without waking the table', () => {
    const p = new SolidPhysics([box('table', 1.2, 0.7, 0.6, 20, { asleep: true }), cup('c', { y: 0.72 })], floor);
    for (let i = 0; i < 120; i++) {
      p.step(1 / 60);
      expect(p.bodies.get('table')!.awake).toBe(false);
    }
    expect(at(p, 'c').y).toBeCloseTo(0.7, 2);
    expect(p.awake).toBe(0);
  });
});

describe('the engine', () => {
  const heap = (n: number): SolidSpec[] =>
    Array.from({ length: n }, (_, i) => {
      const at = { x: ((i * 7) % 5) * 0.11 - 0.2, y: 0.3 + i * 0.09, z: ((i * 3) % 4) * 0.12 - 0.2, wz: (i % 3) - 1 };
      return i % 3 === 0 ? cup(`t${i}`, at) : i % 3 === 1 ? box(`t${i}`, 0.2, 0.04, 0.14, 0.5, at) : box(`t${i}`, 0.1, 0.12, 0.1, 0.8, at);
    });

  it('ends the same way whatever order things are listed in', () => {
    const end = (specs: SolidSpec[]) => {
      const p = new SolidPhysics(specs, floor);
      for (let i = 0; i < 180; i++) p.step(1 / 60);
      return heap(20).map((s) => at(p, s.id));
    };
    expect(end(heap(20).reverse())).toEqual(end(heap(20)));
  });

  it('comes to rest with a heap of forty, and nothing in anything else', () => {
    const p = new SolidPhysics(heap(40), floor);
    run(p, 30);
    expect(p.awake).toBe(0);
    for (const b of p.bodies.values()) expect(b.box[1]!).toBeGreaterThan(-0.004);
  });

  it('never makes speed out of nothing', () => {
    // Only what moves and what is high up: what spins is left out, so this is a little less than there is.
    const energy = (p: SolidPhysics) =>
      [...p.bodies.values()].reduce((n, b) => n + b.mass * ((b.vx ** 2 + b.vy ** 2 + b.vz ** 2) / 2 + 9.81 * b.y), 0);
    const legs = [-0.5, 0.5].map((x) => ({ kind: 'box' as const, w: 0.05, h: 0.7, d: 0.5, x }));
    const table: SolidSpec = { id: 't', mass: 14, shapes: [{ kind: 'box', w: 1.5, h: 0.04, d: 0.6, y: 0.7 }, ...legs] };
    const tower = Array.from({ length: 10 }, (_, i) => box(`b${i}`, 0.3, 0.3, 0.3, 4, { y: i * 0.302 }));
    const thrown: SolidSpec = { id: 'z', shapes: [{ kind: 'ball', r: 0.16 }], mass: 8, x: -2.8, y: 1.1, vx: 9, vy: 2, bounce: 0.4 };
    for (const [specs, late] of [
      [tower, thrown],
      [[table, cup('c', { x: -0.35, y: 0.741 })], box('w', 0.16, 0.2, 0.16, 45, { x: 0.66, y: 1.1 })],
    ] as const) {
      const p = new SolidPhysics(specs, floor);
      run(p, 10);
      p.add(late);
      const had = energy(p);
      for (let i = 0; i < 180; i++) {
        p.step(1 / 60);
        expect(energy(p)).toBeLessThan(had + 1);
      }
    }
  });

  it('wakes what is hit, and only that', () => {
    const p = new SolidPhysics([box('a', 0.2, 0.2, 0.2, 1, { asleep: true }), box('far', 0.2, 0.2, 0.2, 1, { x: 3, asleep: true }), { id: 'ball', shapes: [{ kind: 'ball', r: 0.05 }], mass: 1, x: -0.6, y: 0.05, vx: 4 }], floor); // prettier-ignore
    let hard = 0;
    for (let i = 0; i < 30; i++) {
      p.step(1 / 60);
      expect(p.bodies.get('far')!.awake).toBe(false);
      for (const h of p.impacts) if (h.id === 'ball' && h.other === 'a') hard = Math.max(hard, h.speed);
    }
    expect(at(p, 'a').x).toBeGreaterThan(0.02);
    expect(hard).toBeGreaterThan(3);
  });

  it('costs nothing at rest, and little with forty awake', () => {
    const p = new SolidPhysics(heap(40), floor);
    const t: number[] = [];
    for (let i = 0; i < 120; i++) {
      const a = performance.now();
      p.step(1 / 60);
      t.push(performance.now() - a);
    }
    t.sort((a, b) => a - b);
    if (process.env.SHOW) console.log('heap of 40 ms: middle', t[60]!.toFixed(2), 'nearly worst', t[114]!.toFixed(2));
    expect(t[60]!).toBeLessThan(8);
    run(p, 30);
    expect(p.step(1 / 60)).toBe(false);
  });
});
