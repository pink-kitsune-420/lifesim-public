import type { WorldAABB } from './world-interfaces';

// Vehicles against each other: each is a box standing any way round, with a weight. What is run into gives way by how
// heavy it is, rolls on its wheels, and hardly goes sideways. Nothing here knows about the game or how things look.

export interface Body {
  id: string;
  x: number;
  z: number;
  yaw: number;
  /** Across and along. */
  w: number;
  d: number;
  /** Kilograms. */
  mass: number;
  vx: number;
  vz: number;
  spin: number;
  /** What its wheels take off its speed, m/s each second: little for a cart, more with the brake on. */
  rolls: number;
}
export interface Hit {
  /** Which way out: from the first to the second. */
  nx: number;
  nz: number;
  depth: number;
  /** Where they touch. */
  x: number;
  z: number;
}
/** How hard tyres and iron rims hold sideways, m/s each second. */
const SIDEWAYS = 7;
const BOUNCE = 0.12;
/** Slower than this it stands. */
export const STILL = 0.05;

type Box = Pick<Body, 'x' | 'z' | 'yaw' | 'w' | 'd'>;
const corners = (b: Box): [number, number][] => {
  const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
  return ([[1, 1], [1, -1], [-1, -1], [-1, 1]] as const).map(([i, k]) => [b.x + (c * i * b.w + s * k * b.d) / 2, b.z + (-s * i * b.w + c * k * b.d) / 2]); // prettier-ignore
};
const within = (b: Box, x: number, z: number): boolean => {
  const [s, c, dx, dz] = [Math.sin(b.yaw), Math.cos(b.yaw), x - b.x, z - b.z];
  return Math.abs(c * dx - s * dz) <= b.w / 2 + 1e-6 && Math.abs(s * dx + c * dz) <= b.d / 2 + 1e-6;
};
/** How far a point is from the side of a box; 0 inside it. */
export const farFrom = (b: Box, x: number, z: number): number => {
  const [s, c, dx, dz] = [Math.sin(b.yaw), Math.cos(b.yaw), x - b.x, z - b.z];
  return Math.hypot(Math.max(0, Math.abs(c * dx - s * dz) - b.w / 2), Math.max(0, Math.abs(s * dx + c * dz) - b.d / 2));
};

/** Whether two boxes are in each other, and the shortest way out. */
export function touching(a: Box, b: Box): Hit | null {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  if (Math.hypot(dx, dz) > (Math.hypot(a.w, a.d) + Math.hypot(b.w, b.d)) / 2) return null;
  let best: { nx: number; nz: number; depth: number } | null = null;
  for (const yaw of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const [nx, nz] = [Math.sin(yaw), Math.cos(yaw)];
    const reach = (q: Box) =>
      (Math.abs(nx * Math.cos(q.yaw) - nz * Math.sin(q.yaw)) * q.w + Math.abs(nx * Math.sin(q.yaw) + nz * Math.cos(q.yaw)) * q.d) / 2;
    const gap = dx * nx + dz * nz;
    const depth = reach(a) + reach(b) - Math.abs(gap);
    if (depth <= 0) return null;
    if (!best || depth < best.depth - 1e-6) best = { nx: gap < 0 ? -nx : nx, nz: gap < 0 ? -nz : nz, depth };
  }
  const at = [...corners(a).filter(([x, z]) => within(b, x, z)), ...corners(b).filter(([x, z]) => within(a, x, z))];
  const n = at.length;
  const [x, z] = n ? [at.reduce((q, p) => q + p[0], 0) / n, at.reduce((q, p) => q + p[1], 0) / n] : [(a.x + b.x) / 2, (a.z + b.z) / 2];
  return { ...best!, x, z };
}

/** Pass on the speed with which they meet. Whatever weighs `Infinity` takes no notice. Returns closing speed (m/s). */
export function bump(a: Body, b: Body, hit: Hit): number {
  const { nx, nz } = hit;
  const arm = (q: Body) => ({ rx: hit.x - q.x, rz: hit.z - q.z, im: 1 / q.mass, ii: 12 / (q.mass * (q.w * q.w + q.d * q.d)) });
  const [p, q] = [arm(a), arm(b)];
  // Turning by `spin` moves a point at (rx, rz) by spin * (rz, -rx).
  const speed = (o: Body, r: { rx: number; rz: number }) => (o.vx + o.spin * r.rz) * nx + (o.vz - o.spin * r.rx) * nz;
  const closing = speed(a, p) - speed(b, q);
  if (closing <= 0) return 0;
  const [ta, tb] = [p.rz * nx - p.rx * nz, q.rz * nx - q.rx * nz];
  const j = ((1 + (closing > 1 ? BOUNCE : 0)) * closing) / (p.im + q.im + ta * ta * p.ii + tb * tb * q.ii);
  if (!Number.isFinite(j)) return 0;
  a.vx -= j * p.im * nx;
  a.vz -= j * p.im * nz;
  a.spin -= j * p.ii * ta;
  b.vx += j * q.im * nx;
  b.vz += j * q.im * nz;
  b.spin += j * q.ii * tb;
  return closing;
}

const less = (v: number, by: number) => (Math.abs(v) <= by ? 0 : v - Math.sign(v) * by);
/** A moment of rolling to a stop: where it would like to be, with its speed already changed. */
export function rolling(b: Body, dt: number): { x: number; z: number; yaw: number } {
  const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
  const along = less(b.vx * s + b.vz * c, b.rolls * dt);
  const across = less(b.vx * c - b.vz * s, SIDEWAYS * dt);
  b.vx = s * along + c * across;
  b.vz = c * along - s * across;
  b.spin = Math.max(-3, Math.min(3, less(b.spin, (1.2 + SIDEWAYS / b.d) * dt)));
  return { x: b.x + b.vx * dt, z: b.z + b.vz * dt, yaw: b.yaw + b.spin * dt };
}
export const stands = (b: Body): boolean => Math.hypot(b.vx, b.vz) < STILL && Math.abs(b.spin) < STILL;

/** Circles that fill a box, to try against walls and trees. */
export function rounds(b: Box): { x: number; z: number; r: number }[] {
  if (b.w > b.d) return rounds({ ...b, yaw: b.yaw + Math.PI / 2, w: b.d, d: b.w });
  const r = Math.min(b.w, b.d) / 2;
  const long = Math.max(0, b.d / 2 - r);
  const n = Math.max(1, Math.ceil((long * 2) / (r * 1.3)));
  const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
  return Array.from({ length: n + 1 }, (_, i) => ({ x: b.x + s * long * ((2 * i) / n - 1), z: b.z + c * long * ((2 * i) / n - 1), r: r * 0.94 }));
}
/** What it takes up for somebody walking: one box where it stands straight, a row of small ones where it stands askew. */
export function boxesFor(b: Box, heightM: number): WorldAABB[] {
  const [s, c] = [Math.abs(Math.sin(b.yaw)), Math.abs(Math.cos(b.yaw))];
  if (Math.min(s, c) < 0.09) {
    const [w, d] = s > c ? [b.d, b.w] : [b.w, b.d];
    return [{ minX: b.x - w / 2, maxX: b.x + w / 2, minZ: b.z - d / 2, maxZ: b.z + d / 2, heightM }];
  }
  return rounds(b).map(({ x, z, r }) => ({ minX: x - r * 0.9, maxX: x + r * 0.9, minZ: z - r * 0.9, maxZ: z + r * 0.9, heightM }));
}

/** Where something on a bar behind gets to when the hitch goes to (x, z): it turns after it. `off` is from its middle to the hitch. */
export function drawn(b: Box, x: number, z: number, off: number): { x: number; z: number; yaw: number } {
  const back = off < 0;
  const yaw = Math.atan2(x - b.x, z - b.z);
  const far = Math.abs(off);
  return { x: x - Math.sin(yaw) * far, z: z - Math.cos(yaw) * far, yaw: back ? yaw + Math.PI : yaw };
}

// By hand.

const G = 9.81;
/** What it takes to keep something moving, in newtons: tyres on asphalt, iron rims on cobbles, or wheels that are locked. */
export const holdsBack = (mass: number, wheels: 'tyres' | 'rims' | 'braked'): number => mass * G * { tyres: 0.018, rims: 0.035, braked: 0.3 }[wheels];
/** What it takes to shove it round where it stands, tyres scrubbing. */
export const holdsRound = (mass: number): number => mass * G * 0.5;
/** Getting it going takes a little more than keeping it going. */
export const canShift = (force: number, need: number): boolean => force > need * 1.1;
/** How fast somebody walks with their weight against it: the more of their strength it takes, the slower. */
export const paceOf = (force: number, need: number): number => (canShift(force, need) ? 1.4 * (1 - (need / force) ** 1.5) : 0);
