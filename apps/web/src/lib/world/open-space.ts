import { drifterNear, faultOf, hullOf, TETHER_M, voyageOf, type Drifter, type HullMark } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { OpenWorld } from './open-world';
import { shade, type PropPart } from './prop-parts';
import type { LooseThing } from './street-things';
import type { WorldVec3 } from './world-interfaces';

// Hanging in nothing. There is no ground to push against and no air to slow anybody down: a push goes on until another
// one stops it, or something solid does. Everything here is in street metres, with the ship's keel near 0.

/** Half of somebody in a suit, front to back and side to side; and top to bottom, from the soles up. */
export const SUIT_R = 0.42;
const HEAD_M = 1.8;
/** As far as a suit will take anybody who has let go of the line. */
export const FURTHEST_M = 110;
/** How near something has to be to a hand to do anything about it. */
export const REACH_M = 2.2;
const FASTEST = 2.7;

/** From the soles to where somebody's hands are. */
const HANDS = 1;
export const handsFrom = (me: WorldVec3, to: WorldVec3): number => Math.hypot(me.x - to.x, me.y + HANDS - to.y, me.z - to.z);

/** Where on a ship a mark is, by its `spot`: on its own axes, front to +z, as shares of its berth and heights in metres. */
const SPOTS: readonly { x: number; y: number; z: number; out: readonly [x: number, y: number, z: number] }[] = [
  { x: 0.1, y: 3.6, z: 0, out: [0, 1, 0] },
  { x: 0.12, y: 1.5, z: -0.25, out: [0, 0, -1] },
  { x: -0.2, y: 2.85, z: 0.21, out: [0, 1, 0] },
  { x: 0.2, y: 1.5, z: 0.25, out: [0, 0, 1] },
  { x: -0.1, y: 0.75, z: 0, out: [0, -1, 0] },
  { x: -0.14, y: 2.15, z: -0.415, out: [0, 1, 0] },
];

interface Hull {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** 1 when its front is to the south, -1 to the north. */
  way: 1 | -1;
}
/** The ship somebody is outside of, as it stands on the map. */
export function hullAt(open: OpenWorld, placeId: string): Hull | null {
  const door = open.doorOf(placeId);
  const o = door && open.chunkAt(door.x, door.z).objects.find((b) => b.placeId === placeId);
  return o ? { id: o.id, x: o.x, y: o.y, z: o.z, w: o.w, d: o.d, h: o.h, way: door.z > o.z ? 1 : -1 } : null;
}

/** Which way a side view looks so that the ship is behind them and not in front, or null where either will do. */
export const clearView = (ship: Hull, at: { x: number; z: number }): number | null =>
  Math.abs(at.x - ship.x) > ship.w / 2 + 1 || Math.abs(at.z - ship.z) < ship.d * 0.3 ? null : at.z > ship.z ? 0 : Math.PI;

export interface OutThere extends WorldVec3 {
  id: string;
  label: string;
  detail?: string;
  kind: 'mark' | 'drifter';
  thing: LooseThing;
}

const seedOf = (text: string) => [...text].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7);

/** A burn or a loose edge on the skin of a ship, lying flat against it, with a lamp to find it by. */
function markParts(fault: string, out: readonly [number, number, number]): PropPart[] {
  // Laid out on the flat first: a and b along the skin, c out from it.
  const flat: [a: number, b: number, c: number, w: number, l: number, h: number, color: string, glow?: boolean][] =
    fault === 'sprung-panel'
      ? [
          [0, 0, 0, 1.2, 0.9, 0.03, '#2b323c'],
          [0.1, 0.08, 0.03, 1.1, 0.8, 0.05, '#c8743c'],
          [0.5, 0.1, 0.08, 0.3, 0.7, 0.16, '#d98a52'],
          [-0.45, -0.3, 0.03, 0.12, 0.12, 0.14, '#ff8a3a', true],
        ]
      : fault === 'weeping-seam'
        ? [
            [0, 0, 0, 1.5, 0.14, 0.04, '#2b323c'],
            [0.3, 0.04, 0.04, 0.16, 0.16, 0.12, '#ffd46a', true],
            [-0.2, -0.05, 0.05, 0.12, 0.12, 0.2, '#ffd46a', true],
            [-0.55, 0.05, 0.3, 0.09, 0.09, 0.09, '#ffd46a', true],
          ]
        : [
            [0, 0, 0, 0.9, 0.8, 0.03, '#4a4f57'],
            [0.05, 0.03, 0.03, 0.5, 0.46, 0.02, '#23272e'],
            [0.12, -0.05, 0.05, 0.16, 0.16, 0.03, '#ff8a3a', true],
          ];
  const [, up, side] = out;
  return flat.map(([a, b, c, w, l, h, color, glow]): PropPart => {
    const rest = { c: color, ...(glow ? { glow } : {}) };
    if (up) return { s: 'box', x: a, y: up > 0 ? c : -c - h, z: b, w, h, d: l, ...rest };
    return { s: 'box', x: a, y: b - l / 2, z: side * (c + h / 2), w, h: l, d: h, ...rest };
  });
}

export function drifterParts(what: Drifter['what']): PropPart[] {
  const b = (x: number, y: number, z: number, w: number, h: number, d: number, c: string, glow = false): PropPart => ({
    s: 'box',
    x,
    y,
    z,
    w,
    h,
    d,
    c,
    ...(glow ? { glow } : {}),
  });
  if (what === 'lost-crate')
    return [
      b(0, 0, 0, 1.5, 1.1, 1.2, '#8a9a4c'),
      b(0, 0.44, 0, 1.54, 0.16, 1.24, shade('#8a9a4c', 0.3)),
      b(0.5, 1.1, 0.2, 0.14, 0.1, 0.14, '#ff8a3a', true),
    ];
  if (what === 'mail-pod')
    return [
      b(0, 0.1, 0, 1.9, 0.9, 0.9, '#d9dde0'),
      b(-0.7, 0.05, 0, 0.5, 1, 1, '#b5483a'),
      b(0.3, 0.4, 0.46, 0.7, 0.36, 0.02, '#f3e6c4'),
      b(1, 0.35, 0, 0.12, 0.4, 0.4, '#5a6778'),
      b(-0.2, 1, 0, 0.16, 0.12, 0.16, '#8fe3ff', true),
    ];
  return [
    b(0, 0.3, 0, 0.8, 0.8, 0.8, '#c9b26a'),
    b(0, 0.6, 0, 3.2, 0.06, 0.7, '#2f4f7c'),
    b(0, 1.1, 0, 0.4, 0.3, 0.4, '#d9dde0'),
    b(0, 0.55, 0.42, 0.3, 0.3, 0.06, '#8fe3ff', true),
    ...([-1, 1] as const).map((s) => b(s * 0.25, -0.5, s * 0.25, 0.06, 0.8, 0.06, '#5a6778')),
  ];
}

export const boundsOf = (parts: readonly PropPart[]) => ({
  w: Math.max(...parts.map((p) => Math.abs(p.x) + p.w / 2)) * 2,
  d: Math.max(...parts.map((p) => Math.abs(p.z) + p.d / 2)) * 2,
  h: Math.max(...parts.map((p) => p.y + p.h)),
});

/** What there is to go out to: what is wrong with the hull, and whatever is drifting past. */
export function outThere(game: Game, open: OpenWorld, placeId: string): OutThere[] {
  const ship = hullAt(open, placeId);
  if (!ship) return [];
  const thing = (id: string, label: string, at: WorldVec3, parts: PropPart[], yawRad = 0): LooseThing => ({
    key: id,
    kind: 'adrift',
    id,
    label,
    ...at,
    yawRad,
    ...boundsOf(parts),
    parts,
  });
  const marks = hullOf(game.world, placeId).flatMap((m: HullMark): OutThere[] => {
    const spot = SPOTS[m.spot % SPOTS.length]!;
    const at = { x: ship.x + spot.x * ship.w * ship.way, y: ship.y + spot.y, z: ship.z + spot.z * ship.d * ship.way };
    const out = [spot.out[0], spot.out[1], spot.out[2] * ship.way] as const;
    const fault = faultOf(game, m);
    const label = fault?.label ?? 'Something wrong with the hull';
    return [
      {
        id: m.id,
        label,
        ...(fault ? { detail: `${Math.round(fault.fuel * 100)}% more fuel` } : {}),
        kind: 'mark',
        ...at,
        thing: { ...thing(m.id, label, at, markParts(m.fault, out)), of: ship.id },
      },
    ];
  });
  const d = drifterNear(game.world, placeId, voyageOf(game.world, placeId)?.start);
  if (!d) return marks;
  const at = { x: ship.x + Math.sin(d.way) * d.metres, y: ship.y + 1.5 + d.up, z: ship.z + Math.cos(d.way) * d.metres };
  return [
    ...marks,
    { id: d.id, label: d.label, kind: 'drifter', ...at, thing: thing(d.id, d.label, at, drifterParts(d.what), (seedOf(d.id) % 4) * (Math.PI / 2)) },
  ];
}

/** Where the line is made fast, beside the lock. */
export function lockOf(open: OpenWorld, placeId: string): (WorldVec3 & { way: 1 | -1 }) | null {
  const door = open.doorOf(placeId);
  const ship = hullAt(open, placeId);
  return door && ship ? { x: door.x, y: ship.y + 0.35, z: door.z, way: ship.way } : null;
}

const between = (a: WorldVec3, b: WorldVec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** A way through open space from one spot to another that goes round whatever is in between, or null. */
export function wayRound(open: OpenWorld, from: WorldVec3, to: WorldVec3, ship: Hull): WorldVec3[] | null {
  const clear = (a: WorldVec3, b: WorldVec3) => {
    const n = Math.ceil(between(a, b) / 0.35);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      // Whoever is up against something already may leave it.
      if (between(a, b) * t < 0.6) continue;
      if (open.blocked(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, SUIT_R, a.y + (b.y - a.y) * t, 'float')) return false;
    }
    return true;
  };
  if (clear(from, to)) return [to];
  const [over, below] = [ship.y + ship.h + 0.8, ship.y - HEAD_M - 0.8];
  const [left, right] = [ship.x - ship.w / 2 - 1.5, ship.x + ship.w / 2 + 1.5];
  const [near, far] = [ship.z - ship.d / 2 - 1.5, ship.z + ship.d / 2 + 1.5];
  const level = (y: number) => [
    { ...from, y },
    { ...to, y },
  ];
  const round = (x: number) => [
    { ...from, x },
    { ...to, x },
  ];
  // Straight over or under, round one end, or out from the side first and then over.
  const ways = [level(over), level(below), round(left), round(right)];
  for (const z of [near, far])
    for (const y of [over, below])
      ways.push([
        { ...from, z },
        { ...from, y, z },
        { ...to, y },
      ]);
  for (const z of [near, far])
    for (const x of [left, right])
      ways.push([
        { ...from, z },
        { ...from, x, z },
        { ...to, x },
      ]);
  const length = (way: WorldVec3[]) => [...way, to].reduce((n, p, i, all) => n + between(i ? all[i - 1]! : from, p), 0);
  ways.sort((a, b) => length(a) - length(b));
  for (const way of ways) {
    const all = [...way, to];
    if (all.every((p, i) => clear(i ? all[i - 1]! : from, p))) return all;
  }
  return null;
}

export interface Push {
  x: number;
  z: number;
  /** 1 up, -1 down. */
  rise: number;
  /** Stop where they are. */
  steady: boolean;
}

/** Somebody loose out there: how fast they are going, and what they are holding on to. */
export class Loose {
  vx = 0;
  vy = 0;
  vz = 0;
  /** On the end of the line. */
  line = true;
  /** Up against the hull with a hand on something. */
  holding = false;
  /** Being drawn along, a leg at a time. */
  course: WorldVec3[] = [];
  homeward = false;
  notice: string | null = null;
  private stuck = 0;
  /** How long it has been going on, for the line to sway by. */
  seconds = 0;

  halt(): void {
    this.vx = this.vy = this.vz = 0;
    this.course = [];
    this.homeward = false;
  }
  get speed(): number {
    return Math.hypot(this.vx, this.vy, this.vz);
  }

  /** One step from `me`, which it moves. `jet` is how hard they can push; `lock` is where the line is made fast. */
  step(dt: number, open: OpenWorld, me: WorldVec3, push: Push, jet: number, lock: WorldVec3 | null): void {
    this.seconds += dt;
    const asked = Math.hypot(push.x, push.z, push.rise);
    if (asked > 0.05) {
      this.course = [];
      this.homeward = false;
    }
    const slow = (rate: number) => {
      const k = Math.max(0, 1 - (rate * dt) / Math.max(1e-6, this.speed));
      this.vx *= k;
      this.vy *= k;
      this.vz *= k;
    };
    const leg = this.course[0];
    if (leg) {
      const left = between(me, leg);
      const most = this.homeward ? 3.2 : 2;
      if (left < (this.course.length > 1 ? 0.5 : 0.25)) {
        this.course.shift();
        if (!this.course.length) this.halt();
      } else {
        const go = Math.min(most, 0.35 + left * (this.course.length > 1 ? 2 : 0.9));
        const k = Math.min(1, dt * 4);
        this.vx += (((leg.x - me.x) / left) * go - this.vx) * k;
        this.vy += (((leg.y - me.y) / left) * go - this.vy) * k;
        this.vz += (((leg.z - me.z) / left) * go - this.vz) * k;
      }
    } else if (asked > 0.05) {
      const k = (jet * dt) / Math.max(1, asked);
      this.vx += push.x * k;
      this.vy += push.rise * k;
      this.vz += push.z * k;
      const over = this.speed / FASTEST;
      if (over > 1) {
        this.vx /= over;
        this.vy /= over;
        this.vz /= over;
      }
    } else if (push.steady) slow(jet * 1.3);
    else if (this.holding) slow(5);

    const was = { ...me };
    const feels = (x: number, y: number, z: number) => open.blocked(x, z, SUIT_R, y, 'float');
    this.holding = false;
    // One way at a time, so that somebody going along the hull slides along it.
    for (const [axis, v] of [
      ['x', 'vx'],
      ['z', 'vz'],
      ['y', 'vy'],
    ] as const) {
      const to = { ...me, [axis]: me[axis] + this[v] * dt };
      if (!feels(to.x, to.y, to.z) || feels(me.x, me.y, me.z)) me[axis] = to[axis];
      else {
        this[v] = 0;
        this.holding = true;
      }
    }
    if (lock) this.holdBack(me, lock);
    if (this.course.length) {
      this.stuck = between(was, me) < 0.1 * dt ? this.stuck + dt : 0;
      if (this.stuck > 1.5) {
        this.stuck = 0;
        if (this.homeward) this.notice = 'The line has caught on something. Push off, and try again.';
        this.halt();
      }
    } else this.stuck = 0;
  }

  /** The end of the line, or of what the suit will do without one. */
  private holdBack(me: WorldVec3, lock: WorldVec3): void {
    const most = this.line ? TETHER_M : FURTHEST_M;
    const far = between(me, lock);
    if (far <= most) return;
    const [nx, ny, nz] = [(me.x - lock.x) / far, (me.y - lock.y) / far, (me.z - lock.z) / far];
    const out = this.vx * nx + this.vy * ny + this.vz * nz;
    // Paid out to the end it gives a little, and sends them slowly back.
    if (out > 0) {
      this.vx -= nx * out * 1.15;
      this.vy -= ny * out * 1.15;
      this.vz -= nz * out * 1.15;
      if (out > 0.25)
        this.notice = this.line ? 'The line goes tight. That is all there is of it.' : 'The suit won’t take you any further from the ship.';
    }
    me.x = lock.x + nx * most;
    me.y = lock.y + ny * most;
    me.z = lock.z + nz * most;
  }
}

/** Points along the line between the lock and a belt: straight when it is all paid out, and in slow loops when it isn't. */
export function lineOf(from: WorldVec3, to: WorldVec3, seconds: number, n = 22): WorldVec3[] {
  const far = between(from, to);
  const slack = Math.max(0, 1 - far / TETHER_M);
  const wide = Math.min(1.5, far * 0.2) * slack;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const free = Math.sin(t * Math.PI) * wide;
    return {
      x: from.x + (to.x - from.x) * t + Math.sin(t * 7 + seconds * 0.35) * free * 0.5,
      y: from.y + (to.y - from.y) * t + Math.sin(t * 5.2 + 1 + seconds * 0.28) * free,
      z: from.z + (to.z - from.z) * t + Math.cos(t * 6.1 + seconds * 0.31) * free * 0.5,
    };
  });
}
