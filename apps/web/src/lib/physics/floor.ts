import { touching } from '../world/shove';

// Our own physics, seen from above: boxes of some weight that stand on a floor, grip it, and get pushed into each other
// and against walls. Nothing here knows about the game, or how things look. Every view counts in the same metres, so a
// thing pushed in the flat views goes where it goes in 3D.
//
// It always works in steps of the same length and in the same order, so the same push ends in the same place. What is
// still asleep costs nothing: with nothing awake, `step` returns at once.

/** One step, in seconds. */
export const STEP = 1 / 60;
/** What can be made up for in one go after a slow frame. */
const MOST_STEPS = 6;
const ROUNDS = 12;
const G = 9.81;
/** Getting it going takes a little more than keeping it going. */
const STICKS = 1.1;
/** Touching this much is only touching. */
const SLOP = 0.002;
const QUIET = 0.02;
const SLEEPS_AFTER = 0.2;
const WAKES = 0.05;
/** How hard two things rub along each other. */
const RUB = 0.25;
const GIVES = 0.6;

export interface FloorBody {
  id: string;
  x: number;
  z: number;
  /** Radians; 0 has its front towards +z, and a quarter turn towards +x. */
  yaw: number;
  /** Across and deep, before turning. */
  w: number;
  d: number;
  /** Kilograms. `Infinity` can't be moved at all. */
  mass: number;
  /** How well it grips the floor: 0.1 on ice, 0.4 for wood on wood. */
  grip: number;
  /** The same to get it going, which takes more. Left out: a little more than `grip`. */
  starts?: number;
  /** Open underneath, like a table: what is `low` goes under it. */
  hollow?: boolean;
  /** Goes under what is hollow. `back`: all but this much of it, in metres from behind, like the back of a chair. */
  low?: { back: number };
  vx: number;
  vz: number;
  spin: number;
  awake: boolean;
  /** Seconds it has hardly moved. */
  still: number;
}
/** Somebody leaning into a body, or pulling at it. */
export interface Push {
  body: string;
  /** Where on it, in the room. It stays at that spot of the body. */
  x: number;
  z: number;
  /** Which way, as a unit. */
  nx: number;
  nz: number;
  /** Newtons they can manage standing still; the faster it goes, the less is left. */
  force: number;
  /** How fast they could go with nothing in the way, in m/s. 0 only turns it. */
  speed: number;
  /** How far apart the hands are, in metres. */
  wide?: number;
  /** With hands on it, it can't slip away to the side. */
  held?: boolean;
  /** They hold it back rather than push: it stops. */
  stops?: boolean;
  /** They turn it, this fast in radians a second. */
  turn?: number;
}
export interface Floor {
  /** The room it can't leave. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface Row {
  a: FloorBody | null;
  b: FloorBody;
  nx: number;
  nz: number;
  /** How far past each middle the line of the push goes. */
  ta: number;
  tb: number;
  /** One over how hard the two are to move this way. */
  eff: number;
  /** What has been passed on so far, in newton seconds. */
  sum: number;
  /** Rubs against this row, up to a share of it. */
  rubs?: Row;
}

const turnsBy = (b: FloorBody): number => (b.mass * (b.w * b.w + b.d * b.d)) / 12;
/** How readily it gives way. Whatever sleeps is like a wall until it is woken. */
const light = (b: FloorBody | null): number => (b?.awake ? 1 / b.mass : 0);
const nimble = (b: FloorBody | null): number => (b?.awake ? 1 / turnsBy(b) : 0);
/** Turning by `spin` moves a point at (rx, rz) from the middle by spin * (rz, -rx). */
const arm = (b: FloorBody | null, x: number, z: number, nx: number, nz: number): number => (b ? (z - b.z) * nx - (x - b.x) * nz : 0);

const cornersOf = (b: FloorBody): [number, number][] => {
  const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
  return ([[1, 1], [1, -1], [-1, -1], [-1, 1]] as const).map(([i, k]) => [b.x + (c * i * b.w + s * k * b.d) / 2, b.z + (-s * i * b.w + c * k * b.d) / 2]); // prettier-ignore
};
/** What of `b` the other one can run into: nothing, when it goes right under it. */
const against = (b: FloorBody, o: FloorBody): FloorBody | null => {
  if (!b.low || !o.hollow) return b;
  const { back } = b.low;
  if (!back) return null;
  const off = (b.d - back) / 2;
  return { ...b, d: back, x: b.x - Math.sin(b.yaw) * off, z: b.z - Math.cos(b.yaw) * off };
};
const collide = (a: FloorBody, b: FloorBody) => {
  // Far apart: most of them.
  if (Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > a.w + a.d + b.w + b.d) return null;
  const [p, q] = [against(a, b), against(b, a)];
  const hit = p && q && touching(p, q);
  return hit ? { ...hit, p, q } : null;
};
const inside = (b: FloorBody, x: number, z: number): boolean => {
  const [s, c, dx, dz] = [Math.sin(b.yaw), Math.cos(b.yaw), x - b.x, z - b.z];
  return Math.abs(c * dx - s * dz) <= b.w / 2 + 1e-4 && Math.abs(s * dx + c * dz) <= b.d / 2 + 1e-4;
};

export class FloorPhysics {
  private readonly bodies: FloorBody[];
  private readonly byId: Map<string, FloorBody>;
  /** Pairs that stood in each other from the start: a chair under a table. They meet once they have been apart. */
  private readonly nested = new Set<string>();
  private left = 0;

  constructor(
    bodies: readonly Omit<FloorBody, 'vx' | 'vz' | 'spin' | 'awake' | 'still'>[],
    private readonly floor: Floor,
    /** Times the pull of the Earth. With none at all nothing would ever stop. */
    private readonly gravity = 1,
  ) {
    // Always in the same order, whichever way they were listed.
    this.bodies = bodies.map((b) => ({ ...b, vx: 0, vz: 0, spin: 0, awake: false, still: 0 })).sort((a, b) => (a.id < b.id ? -1 : 1));
    this.byId = new Map(this.bodies.map((b) => [b.id, b]));
    this.pairs((a, b) => collide(a, b) && this.nested.add(`${a.id}|${b.id}`));
  }

  get(id: string): Readonly<FloorBody> | undefined {
    return this.byId.get(id);
  }
  /** Those that move, or have only just stopped. */
  awake(): readonly Readonly<FloorBody>[] {
    return this.bodies.filter((b) => b.awake);
  }
  get resting(): boolean {
    return !this.bodies.some((b) => b.awake);
  }
  /** Somebody sits down on it, or gets up. */
  setMass(id: string, mass: number): void {
    const b = this.byId.get(id);
    if (b) b.mass = mass;
  }
  /** It has got on to something else, such as a rug. */
  setGrip(id: string, grip: number, starts: number): void {
    const b = this.byId.get(id);
    if (b) Object.assign(b, { grip, starts });
  }

  /** Somebody this heavy runs into it at this speed. Not all of it goes over: people give, and so do their knees. */
  bump(id: string, at: { x: number; z: number }, n: { x: number; z: number }, speed: number, kg: number): void {
    const b = this.byId.get(id);
    if (!b || b.mass === Infinity) return;
    Object.assign(b, { awake: true, still: 0 });
    const v = (GIVES * speed * kg) / (kg + b.mass);
    b.vx += n.x * v;
    b.vz += n.z * v;
    b.spin += Math.max(-2, Math.min(2, (b.mass * v * arm(b, at.x, at.z, n.x, n.z) * 0.5) / turnsBy(b)));
  }

  /** It is no longer something that slides about here. */
  remove(id: string): void {
    const b = this.byId.get(id);
    if (!b) return;
    this.byId.delete(id);
    this.bodies.splice(this.bodies.indexOf(b), 1);
  }
  /** Something that moves by itself, such as a person, is somewhere else now. */
  place(id: string, x: number, z: number): void {
    const b = this.byId.get(id);
    if (b) Object.assign(b, { x, z });
  }

  /** Move everything on by `dt`. Returns whether anything moved. */
  step(dt: number, pushes: readonly Push[] = []): boolean {
    const wanted = pushes.filter((p) => (this.byId.get(p.body)?.mass ?? Infinity) < Infinity);
    if (!wanted.length && this.resting) {
      this.left = 0;
      return false;
    }
    this.left = Math.min(this.left + dt, STEP * MOST_STEPS);
    // A hand stays where it is on a body, however often it takes.
    const hands = wanted.map((p) => {
      const b = this.byId.get(p.body)!;
      const [s, c, dx, dz] = [Math.sin(b.yaw), Math.cos(b.yaw), p.x - b.x, p.z - b.z];
      return { p, b, x: c * dx - s * dz, z: s * dx + c * dz };
    });
    let moved = false;
    // A hair less, so that a sixtieth of a second is a step, whatever rounding makes of it.
    while (this.left >= STEP - 1e-9) {
      this.left -= STEP;
      moved = this.once(hands) || moved;
    }
    return moved;
  }

  private pairs(each: (a: FloorBody, b: FloorBody) => void): void {
    const { bodies } = this;
    for (let i = 0; i < bodies.length; i++)
      for (let k = i + 1; k < bodies.length; k++) if (bodies[i]!.mass < Infinity || bodies[k]!.mass < Infinity) each(bodies[i]!, bodies[k]!);
  }

  private row(a: FloorBody | null, b: FloorBody, x: number, z: number, nx: number, nz: number): Row {
    const [ta, tb] = [arm(a, x, z, nx, nz), arm(b, x, z, nx, nz)];
    const k = light(a) + light(b) + ta * ta * nimble(a) + tb * tb * nimble(b);
    return { a, b, nx, nz, ta, tb, eff: k > 0 ? 1 / k : 0, sum: 0 };
  }
  /** How fast `b` leaves `a` this way. */
  private static apart({ a, b, nx, nz, ta, tb }: Row): number {
    return b.vx * nx + b.vz * nz + b.spin * tb - (a ? a.vx * nx + a.vz * nz + a.spin * ta : 0);
  }
  private static pass({ a, b, nx, nz, ta, tb }: Row, j: number): void {
    if (!j) return;
    if (b.awake) {
      b.vx += j * nx * light(b);
      b.vz += j * nz * light(b);
      b.spin += j * tb * nimble(b);
    }
    if (a?.awake) {
      a.vx -= j * nx * light(a);
      a.vz -= j * nz * light(a);
      a.spin -= j * ta * nimble(a);
    }
  }

  private once(hands: readonly { p: Push; b: FloorBody; x: number; z: number }[]): boolean {
    for (const { b } of hands) if (!b.awake) Object.assign(b, { awake: true, still: 0 });

    // What touches what. Only things near something awake are looked at, and whatever they touch wakes up.
    const meets: Row[] = [];
    for (let woke = true, seen = new Set<string>(); woke;) {
      woke = false;
      this.pairs((a, b) => {
        if (!(a.awake || b.awake)) return;
        const key = `${a.id}|${b.id}`;
        if (seen.has(key)) return;
        seen.add(key);
        const hit = collide(a, b);
        if (!hit) return void this.nested.delete(key);
        if (this.nested.has(key)) return;
        for (const [q, by] of [
          [a, b],
          [b, a],
        ] as const)
          // Only by something on the move. What has nearly come to rest lets the other sleep.
          if (!q.awake && q.mass < Infinity && (by.still < WAKES || hands.some((h) => h.b === by))) {
            Object.assign(q, { awake: true, still: 0 });
            woke = true;
            seen = new Set([...seen].filter((k) => !k.split('|').includes(q.id)));
            seen.add(key);
          }
        const at = [...cornersOf(hit.p).filter(([x, z]) => inside(hit.q, x, z)), ...cornersOf(hit.q).filter(([x, z]) => inside(hit.p, x, z))];
        // The two furthest apart along the side they share: enough to hold it straight.
        const along = (p: readonly [number, number]) => p[1] * hit.nx - p[0] * hit.nz;
        at.sort((p, q) => along(p) - along(q));
        const ends = at.length > 1 ? [at[0]!, at.at(-1)!] : [at[0] ?? ([hit.x, hit.z] as [number, number])];
        for (const [x, z] of ends) {
          const row = this.row(a, b, x, z, hit.nx, hit.nz);
          meets.push(row, { ...this.row(a, b, x, z, hit.nz, -hit.nx), rubs: row });
        }
      });
    }
    const awake = this.bodies.filter((b) => b.awake && b.mass < Infinity);
    for (const b of awake)
      for (const [x, z] of cornersOf(b)) {
        const { minX, maxX, minZ, maxZ } = this.floor;
        const walls: [boolean, number, number][] = [[x <= minX, 1, 0], [x >= maxX, -1, 0], [z <= minZ, 0, 1], [z >= maxZ, 0, -1]]; // prettier-ignore
        for (const [there, nx, nz] of walls) if (there) meets.push(this.row(null, b, x, z, nx, nz));
      }

    // What holds each of them where it is: the floor, against sliding and against turning.
    const holds = awake.map((b) => {
      const stands = b.still > 0 || Math.hypot(b.vx, b.vz) + Math.abs(b.spin) < QUIET;
      const most = b.mass * G * Math.max(0.05, this.gravity) * STEP * (stands ? Math.max(b.grip, b.starts ?? b.grip * STICKS) : b.grip);
      return { b, most, x: 0, z: 0, turn: 0, round: most * 0.19 * (b.w + b.d) };
    });
    const leans = hands.flatMap(({ p, b, x, z }) => {
      const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
      const [hx, hz] = [b.x + c * x + s * z, b.z - s * x + c * z];
      // Two hands, each with half of it, so that it goes straight.
      return [1, -1].map((side) => {
        const off = ((p.wide ?? 0) / 2) * side;
        const ahead = this.row(null, b, hx + p.nz * off, hz - p.nx * off, p.nx, p.nz);
        // The faster it goes already, the less strength is left for it.
        const gone = p.stops || !p.speed ? 0 : Math.max(0, Math.min(1, FloorPhysics.apart(ahead) / p.speed));
        return {
          p,
          ahead,
          aside: p.held || p.stops ? this.row(null, b, hx, hz, p.nz, -p.nx) : null,
          most: (p.force / 2) * (1 - gone) ** (2 / 3) * STEP,
        };
      });
    });

    const twist = new Map<FloorBody, number>();
    for (let i = 0; i < ROUNDS; i++) {
      for (const { p, ahead, aside, most } of leans) {
        const was = ahead.sum;
        if (p.speed || p.stops)
          ahead.sum = Math.max(p.stops ? -most : 0, Math.min(most, was + ((p.stops ? 0 : p.speed) - FloorPhysics.apart(ahead)) * ahead.eff));
        FloorPhysics.pass(ahead, ahead.sum - was);
        if (p.turn !== undefined) {
          const { b } = ahead;
          const reach = most * (b.w + b.d) * 0.25;
          const had = twist.get(b) ?? 0;
          const now = Math.max(-reach, Math.min(reach, had + (p.turn - b.spin) * turnsBy(b)));
          twist.set(b, now);
          b.spin += (now - had) / turnsBy(b);
        }
        if (!aside) continue;
        const had = aside.sum;
        aside.sum = Math.max(-most / 2, Math.min(most / 2, had - FloorPhysics.apart(aside) * aside.eff));
        FloorPhysics.pass(aside, aside.sum - had);
      }
      for (const h of holds) {
        const { b } = h;
        const [x, z] = [h.x - b.vx * b.mass, h.z - b.vz * b.mass];
        const over = Math.max(1, Math.hypot(x, z) / h.most);
        b.vx += (x / over - h.x) / b.mass;
        b.vz += (z / over - h.z) / b.mass;
        [h.x, h.z] = [x / over, z / over];
        const turn = Math.max(-h.round, Math.min(h.round, h.turn - b.spin * turnsBy(b)));
        b.spin += (turn - h.turn) / turnsBy(b);
        h.turn = turn;
      }
      for (const m of meets) {
        const was = m.sum;
        const most = m.rubs ? m.rubs.sum * RUB : Infinity;
        m.sum = Math.max(m.rubs ? -most : 0, Math.min(most, was - FloorPhysics.apart(m) * m.eff));
        FloorPhysics.pass(m, m.sum - was);
      }
    }

    const was = awake.map((b) => ({ x: b.x, z: b.z, yaw: b.yaw }));
    for (const b of awake) {
      b.x += b.vx * STEP;
      b.z += b.vz * STEP;
      b.yaw += b.spin * STEP;
    }
    this.untangle(awake);
    let moved = false;
    awake.forEach((b, i) => {
      const o = was[i]!;
      // Somewhere it can't be after all: it stays where it was.
      if (this.stuck(b) > SLOP * 4 && this.stuck(b) > this.stuck({ ...b, ...o }) + 1e-4) Object.assign(b, o, { vx: 0, vz: 0, spin: 0 });
      const far = Math.hypot(b.x - o.x, b.z - o.z) + Math.abs(b.yaw - o.yaw) * 0.3;
      if (far > 1e-7) moved = true;
      b.still = far < QUIET * STEP ? b.still + STEP : 0;
      if (b.still > SLEEPS_AFTER && !hands.some((h) => h.b === b && far > 0)) Object.assign(b, { awake: false, vx: 0, vz: 0, spin: 0 });
    });
    return moved;
  }

  /** How deep it is in a wall, or in something that can't be moved. */
  private stuck(b: FloorBody): number {
    const { minX, maxX, minZ, maxZ } = this.floor;
    let deep = 0;
    for (const [x, z] of cornersOf(b)) deep = Math.max(deep, minX - x, x - maxX, minZ - z, z - maxZ);
    for (const o of this.bodies) {
      if (o.mass < Infinity || this.nested.has(b.id < o.id ? `${b.id}|${o.id}` : `${o.id}|${b.id}`)) continue;
      deep = Math.max(deep, collide(b, o)?.depth ?? 0);
    }
    return deep;
  }

  /** Out of each other again, the lighter one further. Walls have the last word. */
  private untangle(awake: readonly FloorBody[]): void {
    const { minX, maxX, minZ, maxZ } = this.floor;
    for (let i = 0; i < 4; i++) {
      let any = false;
      this.pairs((a, b) => {
        if (!(a.awake || b.awake) || this.nested.has(`${a.id}|${b.id}`)) return;
        const hit = collide(a, b);
        if (!hit || hit.depth <= SLOP) return;
        const [la, lb] = [light(a), light(b)];
        if (!(la + lb)) return;
        any = true;
        const by = (hit.depth - SLOP / 2) / (la + lb);
        a.x -= hit.nx * by * la;
        a.z -= hit.nz * by * la;
        b.x += hit.nx * by * lb;
        b.z += hit.nz * by * lb;
      });
      for (const b of awake) {
        const at = cornersOf(b);
        const [x0, x1] = [Math.min(...at.map((p) => p[0])), Math.max(...at.map((p) => p[0]))];
        const [z0, z1] = [Math.min(...at.map((p) => p[1])), Math.max(...at.map((p) => p[1]))];
        // Wider than the room: nothing to be done about it.
        if (x1 - x0 < maxX - minX) b.x += Math.max(0, minX - x0) - Math.max(0, x1 - maxX);
        if (z1 - z0 < maxZ - minZ) b.z += Math.max(0, minZ - z0) - Math.max(0, z1 - maxZ);
      }
      if (!any) return;
    }
  }
}
