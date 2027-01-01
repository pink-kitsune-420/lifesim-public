import type { Quat } from '../physics/solid';
import { rotated } from './facing';
import type { PropPart } from './prop-parts';

// Parts of something that lies at any angle, as flat faces. The 2D painters draw things upright; whatever has fallen over
// goes through here instead. In 3D the thing itself is turned.

/** How something lies: turned by `q`, and then set over by this much from where it is. */
export interface Lie {
  q: Quat;
  x: number;
  y: number;
  z: number;
}

export function turnedBy(q: Quat, x: number, y: number, z: number): [number, number, number] {
  const [a, b, c, w] = q;
  const [tx, ty, tz] = [2 * (b * z - c * y), 2 * (c * x - a * z), 2 * (a * y - b * x)];
  return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx];
}
/** First `b`, then `a`. */
export const both = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
/** A turn about the upright, as `yawRad` has it. */
export const yawed = (yaw: number): Quat => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];

type Point3 = [number, number, number];
export interface PartFaces {
  c: string;
  glow: boolean;
  /** Corners, all round each face and seen from outside. */
  faces: { at: Point3[]; n: Point3 }[];
  /** A ball has no faces: only this, and how far it reaches along each of its own three ways. */
  ball?: { at: Point3; r: Point3 };
  mid: Point3;
}

const SIDES = 12;
const known = new WeakMap<readonly PropPart[], PartFaces[]>();

const minus = (a: Point3, b: Point3): Point3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
function normal(at: readonly Point3[]): Point3 {
  // Newell's way, which also works where two corners fall together.
  const n: Point3 = [0, 0, 0];
  at.forEach((p, i) => {
    const q = at[(i + 1) % at.length]!;
    n[0] += (p[1] - q[1]) * (p[2] + q[2]);
    n[1] += (p[2] - q[2]) * (p[0] + q[0]);
    n[2] += (p[0] - q[0]) * (p[1] + q[1]);
  });
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

/** Between two outlines with as many corners. */
function between(foot: Point3[], top: Point3[]): PartFaces['faces'] {
  const middle = (at: Point3[]): Point3 => at.reduce<Point3>((m, p) => [m[0] + p[0] / at.length, m[1] + p[1] / at.length, m[2] + p[2] / at.length], [0, 0, 0]); // prettier-ignore
  const all = middle([...foot, ...top]);
  const out = [foot, top, ...foot.map((p, i) => [p, foot[(i + 1) % foot.length]!, top[(i + 1) % top.length]!, top[i]!])];
  return out.map((at) => {
    const n = normal(at);
    const away = minus(middle(at), all);
    return away[0] * n[0] + away[1] * n[1] + away[2] * n[2] < 0 ? { at: [...at].reverse(), n: [-n[0], -n[1], -n[2]] as Point3 } : { at, n };
  });
}
const ring = (x: number, y: number, z: number, rx: number, rz: number): Point3[] =>
  Array.from({ length: SIDES }, (_, i) => [x + Math.cos((i / SIDES) * Math.PI * 2) * rx, y, z + Math.sin((i / SIDES) * Math.PI * 2) * rz]);

function facesOf(p: PropPart): PartFaces {
  const mid: Point3 = [p.x, p.y + p.h / 2, p.z];
  const same = { c: p.c, glow: !!p.glow, mid };
  if (p.s === 'ball') return { ...same, faces: [], ball: { at: mid, r: [p.w / 2, p.h / 2, p.d / 2] } };
  if (p.s === 'poly' && p.pts?.length) {
    const at = p.pts.map(([x, z]): Point3 => [x, p.y, z]);
    return { ...same, faces: [{ at, n: [0, 1, 0] }, { at: [...at].reverse(), n: [0, -1, 0] }] }; // prettier-ignore
  }
  if (p.s === 'limb') {
    // Round, from one end to the other, whichever way it runs.
    const [lx, lz] = p.lean ?? [0, 0];
    const long = Math.hypot(lx, p.h, lz) || 1;
    const way: Point3 = [lx / long, p.h / long, lz / long];
    const side: Point3 = Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cross = (a: Point3, b: Point3): Point3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const u = cross(way, side);
    const l = Math.hypot(...u) || 1;
    const a: Point3 = [u[0] / l, u[1] / l, u[2] / l];
    const b = cross(way, a);
    const end = (x: number, y: number, z: number, r: number) =>
      Array.from({ length: SIDES }, (_, i): Point3 => {
        const [c, s] = [Math.cos((i / SIDES) * Math.PI * 2) * r, Math.sin((i / SIDES) * Math.PI * 2) * r];
        return [x + a[0] * c + b[0] * s, y + a[1] * c + b[1] * s, z + a[2] * c + b[2] * s];
      });
    const top = (p.w / 2) * (p.taper ?? 1);
    return {
      ...same,
      mid: [p.x + lx / 2, mid[1], p.z + lz / 2],
      faces: between(end(p.x, p.y, p.z, p.w / 2), end(p.x + lx, p.y + p.h, p.z + lz, top)),
    };
  }
  if (p.s === 'cyl') {
    const t = p.taper ?? 1;
    return { ...same, faces: between(ring(p.x, p.y, p.z, p.w / 2, p.d / 2), ring(p.x, p.y + p.h, p.z, (p.w / 2) * t, (p.d / 2) * t)) };
  }
  // Everything else is as good as a block when it lies on its side.
  const [tw, td] = p.top ?? [p.w * (p.taper ?? 1), p.d * (p.taper ?? 1)];
  const [lx, lz] = p.lean ?? [0, 0];
  const four = (w: number, d: number, y: number, ox: number, oz: number): Point3[] =>
    ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, k]) => {
      const at = rotated(ox + (i * w) / 2, oz + (k * d) / 2, p.yaw ?? 0);
      return [p.x + at.x, y, p.z + at.z];
    }); // prettier-ignore
  return { ...same, faces: between(four(p.w, p.d, p.y, 0, 0), four(tw, td, p.y + p.h, lx, lz)) };
}

/** The faces of a whole thing, as it stands upright. Worked out once for each look. */
export function partFaces(parts: readonly PropPart[]): PartFaces[] {
  let list = known.get(parts);
  if (!list) known.set(parts, (list = parts.map(facesOf)));
  return list;
}

/** The three half axes of something round that is turned. */
export const axesOf = (q: Quat, r: Point3): [Point3, Point3, Point3] => [turnedBy(q, r[0], 0, 0), turnedBy(q, 0, r[1], 0), turnedBy(q, 0, 0, r[2])];
/** The upright box about parts that lie like this, and where they have to be set over to stand on its middle. */
export function lieOf(parts: readonly PropPart[], q: Quat): { lie: Lie; w: number; h: number; d: number } {
  const lo: Point3 = [Infinity, Infinity, Infinity];
  const hi: Point3 = [-Infinity, -Infinity, -Infinity];
  const reach = (p: Point3, r: Point3 = [0, 0, 0]) => {
    const t = turnedBy(q, ...p);
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i]!, t[i]! - r[i]!);
      hi[i] = Math.max(hi[i]!, t[i]! + r[i]!);
    }
  };
  for (const f of partFaces(parts)) {
    if (f.ball) {
      const axes = axesOf(q, f.ball.r);
      reach(f.ball.at, [0, 1, 2].map((i) => Math.hypot(...axes.map((a) => a[i]!))) as Point3);
    }
    for (const { at } of f.faces) for (const p of at) reach(p);
  }
  if (lo[0] === Infinity) return { lie: { q, x: 0, y: 0, z: 0 }, w: 0.1, h: 0.1, d: 0.1 };
  const [x, z] = [(lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2];
  return { lie: { q, x: -x, y: -lo[1], z: -z }, w: hi[0] - lo[0], h: hi[1] - lo[1], d: hi[2] - lo[2] };
}
