import { add, fewer, hullOf, meet, meeting, MOST_POINTS, place, placed, type Hull, type Placed, type Shape } from './hull';

// Our own physics in the round: things with a weight that fall, slide, roll, tip over and stand on each other. Nothing
// here knows about the game, or how things look. Every view counts in the same metres.
//
// It always works in steps of the same length and in the same order, so the same throw ends in the same place. What lies
// still is asleep and costs nothing: with nothing awake, `step` returns at once. What holds a stack steady: each step is
// worked out in four small ones, and what every point carried the last time is where the next time starts from.

export type { Shape } from './hull';

export const STEP = 1 / 60;
const SMALL = 4;
const H = STEP / SMALL;
/** What can be made up for in one go after a slow frame. */
const MOST_STEPS = 4;
/** This far into each other still counts as touching. */
const SLOP = 0.0005;
/** Two this near each other are as good as touching. */
const NEAR = 0.008;
/** As fast as things that are in each other come apart, in m/s. */
const PARTS_AT = 1.5;
/** Slower than this nothing bounces. */
const BOUNCES_FROM = 0.5;
const QUIET = 0.035;
const SLEEPS_AFTER = 0.4;
/** How hard something has to touch what is asleep to wake it. */
const WAKES = 0.06;
const FASTEST = 40;
const SPINS_MOST = 60;
/** From here on something is looked at more often: metres a second, and radians in a step. */
const QUICK = 12;
const QUICK_TURN = 0.5;
/** What stands still holds this much better than what slides, and up to this speed it counts as standing. */
const STICKS = 1.25;
const SLIPS = 0.03;
/** Something this much lighter doesn't wake what it touches, unless it would get it to go this fast. */
const TRIFLE = 0.1;
const STIRS = 0.03;
/** What rolls is slowed a little by what it rolls on. */
const ROLLS_OUT = 0.02;

export type Quat = [x: number, y: number, z: number, w: number];
export interface Pose {
  x: number;
  y: number;
  z: number;
  q: Quat;
}
export interface SolidSpec extends Partial<Pose> {
  id: string;
  /** As it is drawn: from the spot on the floor it stands on. */
  shapes: readonly Shape[];
  /** Kilograms. `Infinity` stays where it is. */
  mass: number;
  /** 0.1 on ice, 0.5 for wood on wood. */
  grip?: number;
  /** The same to get it going, which takes more. */
  starts?: number;
  /** 0 is a sack of flour, 0.8 a rubber ball. */
  bounce?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  /** Turning, in radians a second about each axis. */
  wx?: number;
  wy?: number;
  wz?: number;
  asleep?: boolean;
  /** Those of one kin go through each other: the limbs of one body. */
  kin?: string;
}
type Vec = readonly [number, number, number];
/** Two things that hang together at a spot, like bones at a joint. Spots and directions are as each of them is drawn. */
export interface LinkSpec {
  a: string;
  b: string;
  pa: Vec;
  pb: Vec;
  /** It bends every way, as long as each `b` of the second stays this near, in radians, to `a` of the first. */
  cones?: readonly { a: Vec; b: Vec; most: number }[];
  /** It bends about one axis, the same in both, from here to there in radians; 0 is when their upright axes are in line. */
  hinge?: { axis: Vec; least: number; most: number };
  /** How much it holds against any turning, in newton metres: a living body isn't a rag. */
  stiff?: number;
}
/** The height of the ground at a spot, and which way is up there. */
export type Ground = (x: number, z: number) => { y: number; nx?: number; ny?: number; nz?: number } | null;
export interface SolidOptions {
  /** 1 is the Earth's pull. */
  gravity?: number;
  ground?: Ground;
  groundGrip?: number;
  /** No more than this many at once; others wait their turn. */
  awake?: number;
}
/** Something landed on something: how hard, in newton seconds, and how fast they met. */
export interface Impact {
  id: string;
  other: string | null;
  force: number;
  speed: number;
  x: number;
  y: number;
  z: number;
}

const volume = (s: Shape): number =>
  s.kind === 'box'
    ? s.w * s.h * s.d
    : s.kind === 'ball'
      ? (4 / 3) * Math.PI * s.r ** 3
      : (Math.PI * s.h * s.r * s.r * (1 + (s.top ?? 1) + (s.top ?? 1) ** 2)) / 3;
/** Middle of a shape as it is given: boxes and prisms stand on their `y`, balls lie on it. */
const midOf = (s: Shape): [number, number, number] => [s.x ?? 0, (s.y ?? 0) + (s.kind === 'ball' ? s.r : s.h / 2), s.z ?? 0];

export class Solid {
  readonly id: string;
  readonly hulls: Placed[];
  readonly reach: number;
  readonly rolls: number;
  /** From where it stands to its centre of mass. */
  readonly com: [number, number, number];
  mass: number;
  im: number;
  grip: number;
  starts: number;
  bounce: number;
  x = 0;
  y = 0;
  z = 0;
  q: Quat = [0, 0, 0, 1];
  vx = 0;
  vy = 0;
  vz = 0;
  wx = 0;
  wy = 0;
  wz = 0;
  /** What has been gone since where it touches was last looked at. */
  dx = 0;
  dy = 0;
  dz = 0;
  ax = 0;
  ay = 0;
  az = 0;
  /** What pushes it from outside during this step: bit by bit, for all at once would jolt it loose. */
  fx = 0;
  fy = 0;
  fz = 0;
  tx = 0;
  ty = 0;
  tz = 0;
  forced = false;
  /** One over how hard it is to turn, as it is turned now: six numbers of a mirrored nine. */
  readonly ii = new Float64Array(6);
  private readonly local = new Float64Array(9);
  readonly m = new Float64Array(9);
  readonly box = new Float64Array(6);
  awake = true;
  still = 0;
  readonly kin: string | null;
  /** For finding what touches what. */
  group = 0;
  order = 0;

  constructor(s: SolidSpec) {
    this.id = s.id;
    this.mass = s.mass;
    this.kin = s.kin ?? null;
    this.grip = s.grip ?? 0.5;
    this.starts = Math.max(this.grip, s.starts ?? this.grip * STICKS);
    this.bounce = s.bounce ?? 0.1;
    const all = s.shapes.map(volume);
    const total = all.reduce((n, v) => n + v, 0) || 1;
    const c: [number, number, number] = [0, 0, 0];
    s.shapes.forEach((q, i) => midOf(q).forEach((v, k) => (c[k]! += (v * all[i]!) / total)));
    this.com = c;
    this.hulls = s.shapes.map((q) => {
      const [x, y, z] = midOf(q);
      return placed(hullOf(q, x - c[0], y - c[1], z - c[2]));
    });
    this.reach = Math.max(...this.hulls.map((h) => h.hull.reach));
    this.rolls = Math.max(...this.hulls.map((h) => h.hull.rolls));
    this.im = Number.isFinite(s.mass) ? 1 / s.mass : 0;
    if (this.im) this.weigh(s, all, total);
    this.put({ x: s.x ?? 0, y: s.y ?? 0, z: s.z ?? 0, q: s.q ?? [0, 0, 0, 1] });
    [this.vx, this.vy, this.vz] = [s.vx ?? 0, s.vy ?? 0, s.vz ?? 0];
    [this.wx, this.wy, this.wz] = [s.wx ?? 0, s.wy ?? 0, s.wz ?? 0];
    this.awake = this.im > 0 && !s.asleep;
  }
  private weigh(s: SolidSpec, all: number[], total: number): void {
    let [xx, yy, zz, xy, xz, yz] = [0, 0, 0, 0, 0, 0];
    s.shapes.forEach((q, i) => {
      const m = (s.mass * all[i]!) / total;
      const [px, py, pz] = midOf(q).map((v, k) => v - this.com[k]!) as [number, number, number];
      let [a, b, c] = [0, 0, 0];
      // Nothing is so thin that it turns without any effort.
      if (q.kind === 'ball') a = b = c = 0.4 * m * q.r * q.r;
      else if (q.kind === 'box') {
        const [w, h, d] = [q.w, q.h, q.d].map((v) => Math.max(v, 0.02) ** 2) as [number, number, number];
        [a, b, c] = [(m * (h + d)) / 12, (m * (w + d)) / 12, (m * (w + h)) / 12];
      } else {
        const r = ((q.r * (1 + (q.top ?? 1))) / 2) ** 2;
        b = (m * r) / 2;
        a = c = (m * (3 * r + Math.max(q.h, 0.02) ** 2)) / 12;
      }
      xx += a + m * (py * py + pz * pz);
      yy += b + m * (px * px + pz * pz);
      zz += c + m * (px * px + py * py);
      xy -= m * px * py;
      xz -= m * px * pz;
      yz -= m * py * pz;
    });
    const [A, B, C] = [yy * zz - yz * yz, xz * yz - xy * zz, xy * yz - xz * yy];
    const det = 1 / (xx * A + xy * B + xz * C);
    this.local.set([A * det, B * det, C * det, B * det, (xx * zz - xz * xz) * det, (xy * xz - xx * yz) * det, C * det, (xy * xz - xx * yz) * det, (xx * yy - xy * xy) * det]); // prettier-ignore
  }
  /** Where it stands, as it is drawn. */
  pose(): Pose {
    const { m, com: c } = this;
    return {
      x: this.x - (m[0]! * c[0] + m[1]! * c[1] + m[2]! * c[2]),
      y: this.y - (m[3]! * c[0] + m[4]! * c[1] + m[5]! * c[2]),
      z: this.z - (m[6]! * c[0] + m[7]! * c[1] + m[8]! * c[2]),
      q: [...this.q],
    };
  }
  put(p: Pose): void {
    const l = Math.hypot(...p.q) || 1;
    this.q = [p.q[0] / l, p.q[1] / l, p.q[2] / l, p.q[3] / l];
    this.turned();
    const { m, com: c } = this;
    this.x = p.x + m[0]! * c[0] + m[1]! * c[1] + m[2]! * c[2];
    this.y = p.y + m[3]! * c[0] + m[4]! * c[1] + m[5]! * c[2];
    this.z = p.z + m[6]! * c[0] + m[7]! * c[1] + m[8]! * c[2];
    this.settled();
  }
  /** Its shapes and how hard it is to turn, after it has turned. */
  turned(): void {
    const [x, y, z, w] = this.q;
    const { m, local: L, ii } = this;
    m[0] = 1 - 2 * (y * y + z * z);
    m[1] = 2 * (x * y - z * w);
    m[2] = 2 * (x * z + y * w);
    m[3] = 2 * (x * y + z * w);
    m[4] = 1 - 2 * (x * x + z * z);
    m[5] = 2 * (y * z - x * w);
    m[6] = 2 * (x * z - y * w);
    m[7] = 2 * (y * z + x * w);
    m[8] = 1 - 2 * (x * x + y * y);
    if (!this.im) return;
    let k = 0;
    for (let r = 0; r < 3; r++) {
      const [a, b, c] = [m[r * 3]!, m[r * 3 + 1]!, m[r * 3 + 2]!];
      const [p, q, s] = [a * L[0]! + b * L[3]! + c * L[6]!, a * L[1]! + b * L[4]! + c * L[7]!, a * L[2]! + b * L[5]! + c * L[8]!];
      for (let t = r; t < 3; t++) ii[k++] = p * m[t * 3]! + q * m[t * 3 + 1]! + s * m[t * 3 + 2]!;
    }
  }
  settled(): void {
    const b = this.box;
    b[0] = b[1] = b[2] = Infinity;
    b[3] = b[4] = b[5] = -Infinity;
    for (const h of this.hulls) {
      place(h, this.x, this.y, this.z, this.m);
      const { r, verts } = { r: h.hull.r, verts: h.hull.r ? h.mid : h.verts };
      for (let i = 0; i < verts.length; i += 3)
        for (let k = 0; k < 3; k++) {
          const v = verts[i + k]!;
          if (v - r < b[k]!) b[k] = v - r;
          if (v + r > b[k + 3]!) b[k + 3] = v + r;
        }
    }
  }
}

/** One point where two touch. */
class Point {
  ax = 0;
  ay = 0;
  az = 0;
  bx = 0;
  by = 0;
  bz = 0;
  /** How far apart they were there when it was looked at. */
  gap = 0;
  j = 0;
  j1 = 0;
  j2 = 0;
  most = 0;
  /** How hard it is to move them apart there, and along each other. */
  en = 0;
  e1 = 0;
  e2 = 0;
  /** How fast they came together. */
  was = 0;
}
/** Two shapes that touch. `a` is null for the ground. */
class Touch {
  n = 0;
  nx = 0;
  ny = 1;
  nz = 0;
  ux = 1;
  uy = 0;
  uz = 0;
  vx = 0;
  vy = 0;
  vz = 1;
  /** As it slides, and as it stands. `grip` is the one that counts just now. */
  slides = 0;
  starts = 0;
  grip = 0;
  slid = false;
  fresh = true;
  bounce = 0;
  seen = 0;
  readonly points = Array.from({ length: MOST_POINTS }, () => new Point());
  constructor(
    readonly a: Solid | null,
    readonly b: Solid,
  ) {}
}

const turnOf = (b: Solid, x: number, y: number, z: number): number => {
  const i = b.ii;
  return x * (i[0]! * x + i[1]! * y + i[2]! * z) + y * (i[1]! * x + i[3]! * y + i[4]! * z) + z * (i[2]! * x + i[4]! * y + i[5]! * z);
};
const effort = (t: Touch, p: Point, x: number, y: number, z: number): number => {
  const { a, b } = t;
  let k = 0;
  if (a?.awake) k += a.im + turnOf(a, p.ay * z - p.az * y, p.az * x - p.ax * z, p.ax * y - p.ay * x);
  if (b.awake) k += b.im + turnOf(b, p.by * z - p.bz * y, p.bz * x - p.bx * z, p.bx * y - p.by * x);
  return k ? 1 / k : 0;
};
const shove = (o: Solid, rx: number, ry: number, rz: number, x: number, y: number, z: number, s: number): void => {
  const { im, ii: i } = o;
  o.vx += x * im * s;
  o.vy += y * im * s;
  o.vz += z * im * s;
  const [tx, ty, tz] = [(ry * z - rz * y) * s, (rz * x - rx * z) * s, (rx * y - ry * x) * s];
  o.wx += i[0]! * tx + i[1]! * ty + i[2]! * tz;
  o.wy += i[1]! * tx + i[3]! * ty + i[4]! * tz;
  o.wz += i[2]! * tx + i[4]! * ty + i[5]! * tz;
};
const pass = (t: Touch, p: Point, x: number, y: number, z: number): void => {
  if (t.a?.awake) shove(t.a, p.ax, p.ay, p.az, x, y, z, -1);
  if (t.b.awake) shove(t.b, p.bx, p.by, p.bz, x, y, z, 1);
};
/** How fast the second goes away from the first at a point, along a direction. */
const speedAt = (t: Touch, p: Point, x: number, y: number, z: number): number => {
  const { a, b } = t;
  let s = (b.vx + b.wy * p.bz - b.wz * p.by) * x + (b.vy + b.wz * p.bx - b.wx * p.bz) * y + (b.vz + b.wx * p.by - b.wy * p.bx) * z;
  if (a) s -= (a.vx + a.wy * p.az - a.wz * p.ay) * x + (a.vy + a.wz * p.ax - a.wx * p.az) * y + (a.vz + a.wx * p.ay - a.wy * p.ax) * z;
  return s;
};
const turnedBy = (q: Quat, v: Vec): [number, number, number] => {
  const [x, y, z, w] = q;
  const [tx, ty, tz] = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
const crossed = (a: Vec, b: Vec): [number, number, number] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dotted = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** One way in which two linked things may not turn against each other, or only so fast. */
interface Twist {
  n: Vec;
  e: number;
  /** As fast as the second should turn against the first about it. */
  to: number;
  least: number;
  most: number;
  j: number;
  /** Puts right what is already wrong, and isn't a speed anything should keep. */
  mends: boolean;
}
/** How much of what has come apart is put right in each small step. */
const MENDS = 0.2 / H;
const MENDS_MOST = 6;
class Link {
  private ra: Vec = [0, 0, 0];
  private rb: Vec = [0, 0, 0];
  private off: Vec = [0, 0, 0];
  private readonly e = [0, 0, 0];
  private readonly j = [0, 0, 0];
  private twists: Twist[] = [];
  constructor(
    readonly a: Solid,
    readonly b: Solid,
    private readonly s: LinkSpec,
  ) {}
  /** Before each small step: where the joint is by now, and which ways it has reached its end. */
  ready(): void {
    const { a, b, s } = this;
    const from = (o: Solid, p: Vec) => turnedBy(o.q, [p[0] - o.com[0], p[1] - o.com[1], p[2] - o.com[2]]);
    this.ra = from(a, s.pa);
    this.rb = from(b, s.pb);
    const [ra, rb] = [this.ra, this.rb];
    this.off = [b.x + rb[0] - a.x - ra[0], b.y + rb[1] - a.y - ra[1], b.z + rb[2] - a.z - ra[2]];
    for (let k = 0; k < 3; k++) {
      const n: Vec = [k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0];
      this.e[k] = 1 / (a.im + b.im + turnOf(a, ...crossed(ra, n)) + turnOf(b, ...crossed(rb, n)) || 1);
      // What it held the last time it will have to hold again.
      this.pull(k, this.j[k]!);
    }
    this.twists = [];
    const add = (n: Vec, to: number, least: number, most: number, mends = true) => {
      this.twists.push({ n, e: 1 / (turnOf(a, ...n) + turnOf(b, ...n) || 1), to, least, most, j: 0, mends });
    };
    // Up to its end it may still go, and from there on back.
    const room = (left: number) => (left > 0 ? left / H : Math.max(left * MENDS, -MENDS_MOST));
    if (s.stiff) for (const n of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const) add(n, 0, -s.stiff * H, s.stiff * H, false); // prettier-ignore
    if (s.hinge) {
      const { axis, least, most } = s.hinge;
      const [ha, hb] = [turnedBy(a.q, axis), turnedBy(b.q, axis)];
      const wrong = crossed(hb, ha);
      const side: Vec = Math.abs(ha[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0];
      const u = crossed(ha, side);
      const l = Math.hypot(...u);
      const one: Vec = [u[0] / l, u[1] / l, u[2] / l];
      for (const n of [one, crossed(ha, one)]) add(n, Math.max(-MENDS_MOST, Math.min(MENDS_MOST, dotted(wrong, n) * MENDS)), -Infinity, Infinity);
      const [ua, ub] = [turnedBy(a.q, [0, 1, 0]), turnedBy(b.q, [0, 1, 0])];
      const at = Math.atan2(dotted(crossed(ua, ub), ha), dotted(ua, ub));
      // Bent right back the other way is past its far end, and not its near one.
      const mid = (least + most) / 2;
      const now = mid + Math.atan2(Math.sin(at - mid), Math.cos(at - mid));
      add(ha, room(most - now), -Infinity, 0, most < now);
      add(ha, -room(now - least), 0, Infinity, now < least);
    }
    for (const cone of s.cones ?? []) {
      const [ua, ub] = [turnedBy(a.q, cone.a), turnedBy(b.q, cone.b)];
      const n = crossed(ub, ua);
      const l = Math.hypot(...n);
      const left = cone.most - Math.atan2(l, dotted(ua, ub));
      if (l > 1e-4) add([n[0] / l, n[1] / l, n[2] / l], -room(left), 0, Infinity, left < 0);
    }
  }
  private pull(k: number, j: number): void {
    const n: Vec = [k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0];
    shove(this.a, ...this.ra, ...n, -j);
    shove(this.b, ...this.rb, ...n, j);
  }
  /** `push` also puts right what has come apart. */
  solve(push: boolean): void {
    const { a, b } = this;
    for (const t of this.twists) {
      const { n } = t;
      const w = (b.wx - a.wx) * n[0] + (b.wy - a.wy) * n[1] + (b.wz - a.wz) * n[2];
      const to = !push && t.mends ? 0 : t.to;
      const now = Math.max(t.least, Math.min(t.most, t.j + (to - w) * t.e));
      const j = now - t.j;
      if (!j) continue;
      t.j = now;
      spun(a, n, -j);
      spun(b, n, j);
    }
    const [ra, rb] = [this.ra, this.rb];
    for (let k = 0; k < 3; k++) {
      const v =
        k === 0
          ? b.vx + b.wy * rb[2] - b.wz * rb[1] - a.vx - a.wy * ra[2] + a.wz * ra[1]
          : k === 1
            ? b.vy + b.wz * rb[0] - b.wx * rb[2] - a.vy - a.wz * ra[0] + a.wx * ra[2]
            : b.vz + b.wx * rb[1] - b.wy * rb[0] - a.vz - a.wx * ra[1] + a.wy * ra[0];
      const mend = push ? Math.max(-MENDS_MOST, Math.min(MENDS_MOST, this.off[k]! * MENDS)) : 0;
      const j = -(v + mend) * this.e[k]!;
      this.j[k]! += j;
      this.pull(k, j);
    }
  }
}
const spun = (o: Solid, n: Vec, j: number): void => {
  const i = o.ii;
  o.wx += (i[0]! * n[0] + i[1]! * n[1] + i[2]! * n[2]) * j;
  o.wy += (i[1]! * n[0] + i[3]! * n[1] + i[4]! * n[2]) * j;
  o.wz += (i[2]! * n[0] + i[4]! * n[1] + i[5]! * n[2]) * j;
};

/** How much of what is too deep comes out in each small step. What that adds in speed is taken away again right after. */
const OUT = 0.1 / H;
/**
 * How often everything that touches is gone over, there and back, in a small step. A high stack needs many rounds to
 * stand still, and a big heap would cost too much of them: so many rounds as fit in this much work.
 */
const WORK = 360;
const ROUNDS = { least: 3, linked: 6, most: 16 } as const;

export class SolidPhysics {
  readonly bodies = new Map<string, Solid>();
  private list: Solid[] = [];
  private touches = new Map<string, Touch>();
  private live: Touch[] = [];
  private links: Link[] = [];
  private readonly out = meeting();
  private round = 0;
  private owed = 0;
  private sorted = true;
  gravity: number;
  ground: Ground | null;
  groundGrip: number;
  private readonly limit: number;
  /** What landed on what in the last `step`. */
  impacts: Impact[] = [];

  constructor(specs: readonly SolidSpec[] = [], o: SolidOptions = {}) {
    this.gravity = o.gravity ?? 1;
    this.ground = o.ground ?? null;
    this.groundGrip = o.groundGrip ?? 0.6;
    this.limit = o.awake ?? 60;
    for (const s of specs) this.add(s);
  }
  add(s: SolidSpec): Solid {
    this.remove(s.id);
    const b = new Solid(s);
    this.bodies.set(s.id, b);
    this.list.push(b);
    this.sorted = false;
    return b;
  }
  remove(id: string): void {
    const b = this.bodies.get(id);
    if (!b) return;
    this.wake(id);
    this.bodies.delete(id);
    this.list = this.list.filter((q) => q !== b);
    for (const [k, t] of this.touches) if (t.a === b || t.b === b) this.touches.delete(k);
    this.links = this.links.filter((l) => l.a !== b && l.b !== b);
  }
  /** Hang two things together that are both there. */
  link(s: LinkSpec): void {
    const [a, b] = [this.bodies.get(s.a), this.bodies.get(s.b)];
    if (a?.im && b?.im) this.links.push(new Link(a, b, s));
  }
  get awake(): number {
    let n = 0;
    for (const b of this.list) if (b.awake) n++;
    return n;
  }
  /** Wake something, and whatever leans on it. */
  wake(id: string): void {
    const first = this.bodies.get(id);
    if (!first) return;
    const todo = [first];
    const met = new Set(todo);
    for (let b = todo.pop(); b; b = todo.pop()) {
      if (b.im && !b.awake) b.awake = true;
      b.still = 0;
      if (!b.im && b !== first) continue;
      for (const t of this.touches.values()) {
        if (t.a !== b && t.b !== b) continue;
        const o = t.a === b ? t.b : t.a;
        if (o && !met.has(o)) {
          met.add(o);
          todo.push(o);
        }
      }
      for (const l of this.links) {
        const o = l.a === b ? l.b : l.b === b ? l.a : null;
        if (o && !met.has(o)) {
          met.add(o);
          todo.push(o);
        }
      }
    }
  }
  /** Put something somewhere, and wake it and what was on it. */
  place(id: string, p: Pose): void {
    const b = this.bodies.get(id);
    if (!b) return;
    this.wake(id);
    b.put(p);
    b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
  }

  /** Push at a spot with so many newtons, until the next step is over. */
  push(id: string, at: { x: number; y: number; z: number }, force: { x: number; y: number; z: number }): void {
    const b = this.bodies.get(id);
    if (!b?.im) return;
    if (!b.awake) this.wake(id);
    const [rx, ry, rz] = [at.x - b.x, at.y - b.y, at.z - b.z];
    b.fx += force.x;
    b.fy += force.y;
    b.fz += force.z;
    b.tx += ry * force.z - rz * force.y;
    b.ty += rz * force.x - rx * force.z;
    b.tz += rx * force.y - ry * force.x;
    b.forced = true;
  }

  /** On by `dt` seconds. Returns whether anything moved. */
  step(dt: number): boolean {
    this.impacts = [];
    if (!this.list.some((b) => b.awake)) {
      this.owed = 0;
      return false;
    }
    this.owed = Math.min(this.owed + dt, MOST_STEPS * STEP);
    // A hair early rather than a whole step late.
    while (this.owed > STEP - 1e-6) {
      this.owed -= STEP;
      this.once();
    }
    return true;
  }

  private once(): void {
    if (!this.sorted) {
      this.list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      this.list.forEach((b, i) => (b.order = i));
      this.sorted = true;
    }
    // What is very fast is looked at again in every small step: it turns too far in a whole one.
    const quick = this.list.some((b) => b.awake && (Math.hypot(b.wx, b.wy, b.wz) * STEP > QUICK_TURN || Math.hypot(b.vx, b.vy, b.vz) > QUICK));
    for (let i = 0; i < (quick ? SMALL : 1); i++) this.part(quick ? 1 : SMALL);
    for (const b of this.list) if (b.forced) Object.assign(b, { fx: 0, fy: 0, fz: 0, tx: 0, ty: 0, tz: 0, forced: false });
    this.rest(this.list.filter((b) => b.awake));
  }
  /** Look at what touches what, and go on by so many small steps. */
  private part(small: number): void {
    this.find(small * H);
    const up = this.list.filter((b) => b.awake);
    const fall = -9.81 * this.gravity * H;
    // From the floor up, so that what is carried is known by the time it gets there.
    const low = (t: Touch): number => t.b.y + (t.a ? t.a.y : -1e3);
    this.live.sort((p, q) => low(p) - low(q));
    const links = this.links.filter((l) => l.a.awake && l.b.awake);
    const least = links.length ? ROUNDS.linked : ROUNDS.least;
    const rounds = Math.max(least, Math.min(ROUNDS.most, Math.round(WORK / (this.live.length || 1))));
    for (const t of this.live) this.ready(t);
    for (let i = 0; i < small; i++) {
      for (const b of up) {
        b.vy += fall;
        if (b.forced) this.force(b);
        this.tame(b);
      }
      for (const t of this.live) this.warm(t);
      for (const l of links) l.ready();
      for (let r = 0; r < rounds; r++) {
        for (const l of links) l.solve(true);
        for (const t of this.live) this.solve(t, true);
        for (let k = this.live.length - 1; k >= 0; k--) this.solve(this.live[k]!, true);
      }
      for (const b of up) this.move(b);
      for (const l of links) l.solve(false);
      for (const t of this.live) this.solve(t, false);
    }
    for (const t of this.live) this.rebound(t, small);
    for (const b of up) {
      b.dx = b.dy = b.dz = b.ax = b.ay = b.az = 0;
      b.turned();
      b.settled();
    }
  }

  // ---------------------------------------------------------------------------------------------- what touches what

  private find(span: number): void {
    this.round++;
    this.live = [];
    const { list } = this;
    let room = this.limit - this.awake;
    for (let i = 0; i < list.length; i++) {
      const a = list[i]!;
      if (!a.awake) continue;
      const fast = Math.hypot(a.vx, a.vy, a.vz) + Math.hypot(a.wx, a.wy, a.wz) * a.reach;
      let next = i;
      for (let j = 0; j < list.length; j++) {
        const b = list[j]!;
        // Two that are both awake meet once.
        if (i === j || (b.awake && j < i) || (a.kin && a.kin === b.kin)) continue;
        const margin = NEAR + (fast + (b.awake ? Math.hypot(b.vx, b.vy, b.vz) + Math.hypot(b.wx, b.wy, b.wz) * b.reach : 0)) * span;
        const p = a.box;
        const q = b.box;
        if (p[0]! > q[3]! + margin || q[0]! > p[3]! + margin || p[1]! > q[4]! + margin) continue;
        if (q[1]! > p[4]! + margin || p[2]! > q[5]! + margin || q[2]! > p[5]! + margin) continue;
        const [first, second] = i < j ? [a, b] : [b, a];
        const hit = this.pair(first, second, margin, span);
        const trifle = a.mass < b.mass * TRIFLE && a.mass * fast < b.mass * STIRS;
        if (hit && !b.awake && b.im && room > 0 && fast > WAKES && !trifle) {
          const had = this.awake;
          this.wake(b.id);
          room -= this.awake - had;
          // It may have been passed by already, and so may what leaned on it.
          next = -1;
        }
      }
      if (this.ground) this.onGround(a, NEAR + fast * span);
      i = next;
    }
    for (const [k, t] of this.touches) {
      const idle = !t.b.awake && !t.a?.awake;
      // What sleeps keeps what it leans on, for when it is woken.
      if (t.seen !== this.round && !idle) this.touches.delete(k);
      else if (!idle && t.n) this.live.push(t);
    }
  }

  private pair(a: Solid, b: Solid, margin: number, span: number): boolean {
    let hit = false;
    for (let i = 0; i < a.hulls.length; i++)
      for (let j = 0; j < b.hulls.length; j++) {
        meet(a.hulls[i]!, b.hulls[j]!, margin, this.out);
        if (!this.out.n) continue;
        const t = this.keep(a, b, `${a.id}|${b.id}|${i}|${j}`);
        // Or will before the step is over, and the small one after it, which is as far as `solve` looks: a fast one must not stop dead at something that sleeps.
        for (let k = 0; k < t.n; k++) hit ||= t.points[k]!.gap < SLOP * 4 - Math.min(0, speedAt(t, t.points[k]!, t.nx, t.ny, t.nz)) * (span + H);
      }
    return hit;
  }
  private onGround(b: Solid, margin: number): void {
    for (let i = 0; i < b.hulls.length; i++) {
      const h = b.hulls[i]!;
      const from = h.hull.r ? h.mid : h.verts;
      const out = this.out;
      out.n = 0;
      let best = Infinity;
      for (let k = 0; k < from.length; k += 3) {
        const [x, y, z] = [from[k]!, from[k + 1]!, from[k + 2]!];
        const g = this.ground!(x, z);
        if (!g) continue;
        const ny = g.ny ?? 1;
        const gap = (y - g.y) * ny - h.hull.r;
        if (gap > margin) continue;
        if (gap < best) [best, out.nx, out.ny, out.nz] = [gap, g.nx ?? 0, ny, g.nz ?? 0];
        add(out, x - (g.nx ?? 0) * h.hull.r, y - ny * h.hull.r, z - (g.nz ?? 0) * h.hull.r, gap);
      }
      if (!out.n) continue;
      fewer(out);
      this.keep(null, b, `|${b.id}|${i}`);
    }
  }
  /** Carry on from what the same two did the last time. */
  private keep(a: Solid | null, b: Solid, key: string): Touch {
    let t = this.touches.get(key);
    if (!t) this.touches.set(key, (t = new Touch(a, b)));
    const { out } = this;
    const had = t.seen === this.round - 1 || (t.n > 0 && t.seen !== this.round) ? t.n : 0;
    if (t.seen === this.round) return t;
    const old: number[] = [];
    for (let i = 0; i < had; i++) {
      const p = t.points[i]!;
      // Where it is now, as it went along with the second of the two.
      const along = [t.ux * p.j1 + t.vx * p.j2, t.uy * p.j1 + t.vy * p.j2, t.uz * p.j1 + t.vz * p.j2] as const;
      old.push(p.bx + b.x, p.by + b.y, p.bz + b.z, p.j, ...along);
    }
    t.seen = this.round;
    t.n = Math.min(out.n, MOST_POINTS);
    [t.nx, t.ny, t.nz] = [out.nx, out.ny, out.nz];
    // Any two ways along, as long as they are the same ones every time.
    const { nx, ny, nz } = t;
    const [cx, cy, cz] = Math.abs(nx) < 0.6 ? [0, nz, -ny] : [-nz, 0, nx];
    const l = 1 / Math.hypot(cx, cy, cz);
    [t.ux, t.uy, t.uz] = [cx * l, cy * l, cz * l];
    [t.vx, t.vy, t.vz] = [ny * t.uz - nz * t.uy, nz * t.ux - nx * t.uz, nx * t.uy - ny * t.ux];
    t.slides = Math.sqrt((a?.grip ?? this.groundGrip) * b.grip);
    t.starts = Math.sqrt((a?.starts ?? this.groundGrip * STICKS) * b.starts);
    t.bounce = Math.max(a?.bounce ?? 0, b.bounce);
    const reach = Math.min(0.02, b.reach * 0.25) ** 2;
    for (let i = 0; i < t.n; i++) {
      const [x, y, z, gap] = [out.at[i * 4]!, out.at[i * 4 + 1]!, out.at[i * 4 + 2]!, out.at[i * 4 + 3]!];
      const p = t.points[i]!;
      [p.bx, p.by, p.bz] = [x - b.x, y - b.y, z - b.z];
      if (a) [p.ax, p.ay, p.az] = [x - a.x, y - a.y, z - a.z];
      p.gap = gap;
      p.j = p.j1 = p.j2 = p.most = 0;
      let [best, far] = [-1, reach];
      for (let k = 0; k < old.length; k += 7) {
        if (old[k + 3]! < 0) continue;
        const d = (old[k]! - x) ** 2 + (old[k + 1]! - y) ** 2 + (old[k + 2]! - z) ** 2;
        if (d < far) [far, best] = [d, k];
      }
      if (best < 0) continue;
      p.j = old[best + 3]!;
      p.j1 = old[best + 4]! * t.ux + old[best + 5]! * t.uy + old[best + 6]! * t.uz;
      p.j2 = old[best + 4]! * t.vx + old[best + 5]! * t.vy + old[best + 6]! * t.vz;
      old[best + 3] = -1;
    }
    return t;
  }

  // ---------------------------------------------------------------------------------------------- what they do about it

  private ready(t: Touch): void {
    let slip = 0;
    for (let i = 0; i < t.n; i++) {
      const p = t.points[i]!;
      p.en = effort(t, p, t.nx, t.ny, t.nz);
      p.e1 = effort(t, p, t.ux, t.uy, t.uz);
      p.e2 = effort(t, p, t.vx, t.vy, t.vz);
      p.was = speedAt(t, p, t.nx, t.ny, t.nz);
      slip = Math.max(slip, Math.abs(speedAt(t, p, t.ux, t.uy, t.uz)), Math.abs(speedAt(t, p, t.vx, t.vy, t.vz)));
    }
    // What only just meets goes by how fast it slides along; after that, by whether it held the last time.
    if (t.fresh) t.slid = slip > SLIPS;
    t.fresh = false;
    t.grip = t.slid ? t.slides : t.starts;
  }
  private warm(t: Touch): void {
    for (let i = 0; i < t.n; i++) {
      const p = t.points[i]!;
      if (!p.j && !p.j1 && !p.j2) continue;
      pass(t, p, t.nx * p.j + t.ux * p.j1 + t.vx * p.j2, t.ny * p.j + t.uy * p.j1 + t.vy * p.j2, t.nz * p.j + t.uz * p.j1 + t.vz * p.j2);
    }
  }
  /** By far the most of the work is done here, so this is spelled out in plain numbers, without any help from above. */
  private solve(t: Touch, push: boolean): void {
    const { a, b, n, nx, ny, nz, ux, uy, uz, vx, vy, vz, grip, points } = t;
    const ma = a?.awake ? a.im : 0;
    const mb = b.awake ? b.im : 0;
    const ia = a ? a.ii : b.ii;
    const ib = b.ii;
    if (!push) t.slid = false;
    let avx = 0, avy = 0, avz = 0, awx = 0, awy = 0, awz = 0; // prettier-ignore
    let bvx = b.vx, bvy = b.vy, bvz = b.vz, bwx = b.wx, bwy = b.wy, bwz = b.wz; // prettier-ignore
    if (a) {
      avx = a.vx;
      avy = a.vy;
      avz = a.vz;
      awx = a.wx;
      awy = a.wy;
      awz = a.wz;
    }
    for (let i = 0; i < n * 2; i++) {
      // All of them apart first, then along each other.
      const along = i >= n;
      const p = points[along ? i - n : i]!;
      const ax = p.ax, ay = p.ay, az = p.az, bx = p.bx, by = p.by, bz = p.bz; // prettier-ignore
      // How fast the second goes away from the first there.
      const sx = bvx + bwy * bz - bwz * by - avx - awy * az + awz * ay;
      const sy = bvy + bwz * bx - bwx * bz - avy - awz * ax + awx * az;
      const sz = bvz + bwx * by - bwy * bx - avz - awx * ay + awy * ax;
      let x: number, y: number, z: number;
      if (along) {
        const most = p.j * grip;
        if (!most && !p.j1 && !p.j2) continue;
        let j1 = p.j1 - p.e1 * (sx * ux + sy * uy + sz * uz);
        let j2 = p.j2 - p.e2 * (sx * vx + sy * vy + sz * vz);
        const l = Math.sqrt(j1 * j1 + j2 * j2);
        if (l > most) {
          t.slid = true;
          j1 *= most / l;
          j2 *= most / l;
        }
        const d1 = j1 - p.j1;
        const d2 = j2 - p.j2;
        p.j1 = j1;
        p.j2 = j2;
        x = ux * d1 + vx * d2;
        y = uy * d1 + vy * d2;
        z = uz * d1 + vz * d2;
      } else {
        let gap = p.gap;
        gap += (b.dx + b.ay * bz - b.az * by) * nx + (b.dy + b.az * bx - b.ax * bz) * ny + (b.dz + b.ax * by - b.ay * bx) * nz;
        if (a) gap -= (a.dx + a.ay * az - a.az * ay) * nx + (a.dy + a.az * ax - a.ax * az) * ny + (a.dz + a.ax * ay - a.ay * ax) * nz;
        const bias = gap > 0 ? gap / H : push ? Math.max(OUT * Math.min(0, gap + SLOP), -PARTS_AT) : 0;
        const now = Math.max(0, p.j - p.en * (sx * nx + sy * ny + sz * nz + bias));
        const j = now - p.j;
        if (!j) continue;
        p.j = now;
        if (now > p.most) p.most = now;
        x = nx * j;
        y = ny * j;
        z = nz * j;
      }
      if (ma) {
        avx -= x * ma;
        avy -= y * ma;
        avz -= z * ma;
        const tx = ay * z - az * y, ty = az * x - ax * z, tz = ax * y - ay * x; // prettier-ignore
        awx -= ia[0]! * tx + ia[1]! * ty + ia[2]! * tz;
        awy -= ia[1]! * tx + ia[3]! * ty + ia[4]! * tz;
        awz -= ia[2]! * tx + ia[4]! * ty + ia[5]! * tz;
      }
      if (mb) {
        bvx += x * mb;
        bvy += y * mb;
        bvz += z * mb;
        const tx = by * z - bz * y, ty = bz * x - bx * z, tz = bx * y - by * x; // prettier-ignore
        bwx += ib[0]! * tx + ib[1]! * ty + ib[2]! * tz;
        bwy += ib[1]! * tx + ib[3]! * ty + ib[4]! * tz;
        bwz += ib[2]! * tx + ib[4]! * ty + ib[5]! * tz;
      }
    }
    if (a && ma) {
      a.vx = avx;
      a.vy = avy;
      a.vz = avz;
      a.wx = awx;
      a.wy = awy;
      a.wz = awz;
    }
    if (mb) {
      b.vx = bvx;
      b.vy = bvy;
      b.vz = bvz;
      b.wx = bwx;
      b.wy = bwy;
      b.wz = bwz;
    }
  }
  private force(b: Solid): void {
    const { ii: i, tx, ty, tz } = b;
    b.vx += b.fx * b.im * H;
    b.vy += b.fy * b.im * H;
    b.vz += b.fz * b.im * H;
    b.wx += (i[0]! * tx + i[1]! * ty + i[2]! * tz) * H;
    b.wy += (i[1]! * tx + i[3]! * ty + i[4]! * tz) * H;
    b.wz += (i[2]! * tx + i[4]! * ty + i[5]! * tz) * H;
  }
  /** Before it is worked out what they do to each other, never after: that would undo it. */
  private tame(b: Solid): void {
    const v = Math.hypot(b.vx, b.vy, b.vz);
    if (v > FASTEST) [b.vx, b.vy, b.vz] = [(b.vx * FASTEST) / v, (b.vy * FASTEST) / v, (b.vz * FASTEST) / v];
    const w = Math.hypot(b.wx, b.wy, b.wz);
    if (w > SPINS_MOST) [b.wx, b.wy, b.wz] = [(b.wx * SPINS_MOST) / w, (b.wy * SPINS_MOST) / w, (b.wz * SPINS_MOST) / w];
  }
  private move(b: Solid): void {
    // The air slows everything a little.
    const k = 1 - 0.1 * H;
    b.wx *= k;
    b.wy *= k;
    b.wz *= k;
    b.x += b.vx * H;
    b.y += b.vy * H;
    b.z += b.vz * H;
    b.dx += b.vx * H;
    b.dy += b.vy * H;
    b.dz += b.vz * H;
    const [x, y, z] = [b.wx * H, b.wy * H, b.wz * H];
    b.ax += x;
    b.ay += y;
    b.az += z;
    const [qx, qy, qz, qw] = b.q;
    const n: Quat = [
      qx + (x * qw + y * qz - z * qy) / 2,
      qy + (y * qw + z * qx - x * qz) / 2,
      qz + (z * qw + x * qy - y * qx) / 2,
      qw - (x * qx + y * qy + z * qz) / 2,
    ];
    const l = 1 / Math.hypot(...n);
    b.q = [n[0] * l, n[1] * l, n[2] * l, n[3] * l];
  }
  /** What bounces, and what rolls to a stop. */
  private rebound(t: Touch, small: number): void {
    const { a, b } = t;
    let [sum, best] = [0, null as Point | null];
    for (let i = 0; i < t.n; i++) {
      const p = t.points[i]!;
      sum += p.j;
      if (!p.most) continue;
      if (p.was < -BOUNCES_FROM && (!best || p.most > best.most)) best = p;
      if (t.bounce <= 0 || p.was > -BOUNCES_FROM) continue;
      const j = Math.max(-p.j, -p.en * (speedAt(t, p, t.nx, t.ny, t.nz) + t.bounce * p.was));
      p.j += j;
      pass(t, p, t.nx * j, t.ny * j, t.nz * j);
    }
    if (best) this.impacts.push({ id: b.id, other: a?.id ?? null, force: best.most, speed: -best.was, x: b.x + best.bx, y: b.y + best.by, z: b.z + best.bz }); // prettier-ignore
    const r = Math.max(a?.rolls ?? 0, b.rolls);
    if (!r || !sum) return;
    for (const o of a ? [a, b] : [b]) {
      if (!o.awake || !o.rolls) continue;
      const w = Math.hypot(o.wx, o.wy, o.wz);
      if (w < 1e-6) continue;
      const slow = Math.min(1, (ROLLS_OUT * r * sum * small * turnOf(o, o.wx / w, o.wy / w, o.wz / w)) / w);
      o.wx *= 1 - slow;
      o.wy *= 1 - slow;
      o.wz *= 1 - slow;
    }
  }

  // ---------------------------------------------------------------------------------------------- falling asleep

  /** What leans on each other falls asleep together, or not at all. */
  private rest(up: readonly Solid[]): void {
    const head = up.map((_, i) => i);
    up.forEach((b, i) => (b.group = i));
    const top = (i: number): number => {
      while (head[i] !== i) i = head[i] = head[head[i]!]!;
      return i;
    };
    for (const t of this.live) if (t.a?.awake && t.b.awake) head[top(t.a.group)] = top(t.b.group);
    for (const l of this.links) if (l.a.awake && l.b.awake) head[top(l.a.group)] = top(l.b.group);
    const least = new Map<number, number>();
    for (const b of up) {
      const fast = Math.hypot(b.vx, b.vy, b.vz) + Math.hypot(b.wx, b.wy, b.wz) * b.reach;
      b.still = fast < QUIET ? b.still + STEP : 0;
      const g = top(b.group);
      least.set(g, Math.min(least.get(g) ?? Infinity, b.still));
    }
    for (const b of up) {
      if (least.get(top(b.group))! < SLEEPS_AFTER) continue;
      b.awake = false;
      b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
    }
  }
}
