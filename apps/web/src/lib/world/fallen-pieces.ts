import { roomToStand, type RoomPiece } from '@lifesim/bundled';
import type { Quat, Shape } from '../physics/solid';
import { spinParts } from './facing';
import { turnParts, type PropPart } from './prop-parts';
import type { PlacedProp } from './scene-plan';
import { boxesFor } from './shove';
import type { StandingPiece } from './arranged-room';
import { axesOf, partFaces, turnedBy } from './tilted';
import type { WorldAABB } from './world-interfaces';

// Furniture that doesn't stand: what it is made of for our physics, what it takes up of the floor the way it lies, and
// what it takes to push it over, throw it or get it up again. All of it comes from how a piece is drawn and what it weighs.

/** How a piece lies, its foot first: where the middle of that is, and how it is turned. */
export interface LiesAt {
  x: number;
  y: number;
  z: number;
  q: Quat;
}
/** The floor it takes up, turned the way that makes it smallest, and from where to where it goes up. */
export interface LyingBox {
  x: number;
  z: number;
  yaw: number;
  w: number;
  d: number;
  y0: number;
  h: number;
}

/** A piece as it was made, facing +z, however it stands now. */
export const madeParts = (p: PlacedProp): readonly PropPart[] =>
  p.made?.() ?? (p.turns || p.spin ? turnParts(spinParts(p.parts, -(p.spin ?? 0)), -p.turns) : p.parts);

const MOST_SHAPES = 22;
const solids = new WeakMap<readonly PropPart[], Shape[]>();
/** Its boards, legs and cushions, each as something that can lie on the floor. The smallest are left out where there are many. */
export function solidShapes(parts: readonly PropPart[]): Shape[] {
  const known = solids.get(parts);
  if (known) return known;
  const all = parts.flatMap((p): { s: Shape; bulk: number }[] => {
    if (p.bit || p.s === 'poly' || p.w * p.h * p.d < 2e-5) return [];
    if (p.s === 'cyl' && Math.abs(p.w - p.d) < 0.1 * p.w && p.w > 0.08) {
      const s: Shape = { kind: 'prism', x: p.x, y: p.y, z: p.z, r: p.w / 2, h: Math.max(0.012, p.h), ...(p.taper ? { top: p.taper } : {}) };
      return [{ s, bulk: p.w * p.d * p.h }];
    }
    const [lx, lz] = p.lean ?? [0, 0];
    const [c, n] = [Math.abs(Math.cos(p.yaw ?? 0)), Math.abs(Math.sin(p.yaw ?? 0))];
    const [w, d] = [p.w * c + p.d * n + Math.abs(lx), p.d * c + p.w * n + Math.abs(lz)];
    const size = (v: number) => Math.max(0.012, v);
    return [{ s: { kind: 'box', x: p.x + lx / 2, y: p.y, z: p.z + lz / 2, w: size(w), h: size(p.h), d: size(d) }, bulk: p.w * p.h * p.d }];
  });
  const made = all
    .sort((a, b) => b.bulk - a.bulk)
    .slice(0, MOST_SHAPES)
    .map(({ s }) => s);
  solids.set(parts, made);
  return made;
}

/** How high a standing piece is at one spot of it, as it counts itself: a bed is low everywhere but at its head. */
export function highAt(parts: readonly PropPart[], x: number, z: number, near = 0.1): number {
  let top = 0;
  for (const s of solidShapes(parts)) {
    const [w, d] = s.kind === 'box' ? [s.w / 2, s.d / 2] : [s.r, s.r];
    if (Math.abs(x - (s.x ?? 0)) > w + near || Math.abs(z - (s.z ?? 0)) > d + near) continue;
    top = Math.max(top, (s.y ?? 0) + (s.kind === 'ball' ? s.r : s.h));
  }
  return top;
}

function reaches(parts: readonly PropPart[], at: LiesAt, yaw: number): LyingBox {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  let [x0, x1, y0, y1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  const see = ([x, y, z]: readonly [number, number, number], r = 0) => {
    const [u, v] = [x * c - z * s, z * c + x * s];
    [x0, x1] = [Math.min(x0, u - r), Math.max(x1, u + r)];
    [y0, y1] = [Math.min(y0, y - r), Math.max(y1, y + r)];
    [z0, z1] = [Math.min(z0, v - r), Math.max(z1, v + r)];
  };
  for (const f of partFaces(parts)) {
    if (f.ball) see(turnedBy(at.q, ...f.ball.at), Math.max(...axesOf(at.q, f.ball.r).map((a) => Math.hypot(...a))));
    for (const face of f.faces) for (const p of face.at) see(turnedBy(at.q, ...p));
  }
  if (x0 === Infinity) return { x: at.x, z: at.z, yaw: 0, w: 0.1, d: 0.1, y0: at.y, h: 0.1 };
  const [u, v] = [(x0 + x1) / 2, (z0 + z1) / 2];
  return { x: at.x + u * c + v * s, z: at.z + v * c - u * s, yaw, w: x1 - x0, d: z1 - z0, y0: at.y + y0, h: y1 - y0 };
}
/** What something takes up, the way it lies. */
export function lyingBox(parts: readonly PropPart[], at: LiesAt): LyingBox {
  const ways = [turnedBy(at.q, 1, 0, 0), turnedBy(at.q, 0, 1, 0), turnedBy(at.q, 0, 0, 1)].filter(([x, , z]) => Math.hypot(x, z) > 0.5);
  const all = ways.map(([x, , z]) => reaches(parts, at, Math.atan2(x, z)));
  return all.reduce((best, b) => (b.w * b.d < best.w * best.d - 1e-6 ? b : best));
}
/** Where a fallen piece of a room lies, from the middle of that room. */
export const liesAt = (p: Pick<RoomPiece, 'x' | 'z' | 'fallen'>): LiesAt | null =>
  p.fallen ? { x: p.x, y: p.fallen.y, z: p.z, q: [...p.fallen.q] } : null;

/** Higher up than this people walk under it. */
const OVERHEAD_M = 1.5;
/** What somebody walking has to go round. */
export function roundLying(box: LyingBox, floorY = 0): WorldAABB[] {
  if (box.y0 > OVERHEAD_M || box.h < 0.06) return [];
  return boxesFor(box, box.h).map((b) => ({ ...b, baseM: floorY + Math.max(0, box.y0) }));
}
/** The same for a fallen piece as a planner has it. */
export function fallenSolids(p: PlacedProp, floorY = 0): WorldAABB[] {
  const at = p.piece && liesAt({ ...p.piece, x: p.x, z: p.z });
  return at ? roundLying(lyingBox(madeParts(p), at), floorY) : [];
}
/** The floor a piece takes up whichever way it is, as a footprint in its room. Null for what takes up none. */
export function footOf(p: StandingPiece): { x: number; z: number; turn: number; w: number; d: number } | null {
  const at = liesAt(p);
  if (!at || !p.made) return null;
  const b = lyingBox(p.made(), at);
  return b.y0 > 0.9 ? null : { x: b.x, z: b.z, turn: (b.yaw * 180) / Math.PI, w: b.w, d: b.d };
}
/** The nearest spot beside all of these, for somebody this wide. */
export function besideBoxes(x: number, z: number, r: number, boxes: readonly WorldAABB[]): { x: number; z: number } {
  // Out of one may be into the next: what lies askew is several.
  for (let round = 0; round < 3; round++) {
    let out = true;
    for (const b of boxes) {
      const [left, right, near, far] = [x - b.minX + r, b.maxX + r - x, z - b.minZ + r, b.maxZ + r - z];
      const least = Math.min(left, right, near, far);
      if (least <= 1e-6) continue;
      out = false;
      if (least === left) x -= left;
      else if (least === right) x += right;
      else if (least === near) z -= near;
      else z += far;
    }
    if (out) break;
  }
  return { x, z };
}
/** Where a fallen piece can be stood up again, or null. */
export function standsAt(
  p: StandingPiece,
  room: {
    w: number;
    d: number;
    inset: number;
    standing: readonly StandingPiece[];
    built: readonly { x: number; z: number; w: number; d: number; way?: boolean }[];
  },
  takes: (q: StandingPiece) => boolean,
): { x: number; z: number; turn: number } | null {
  const others = room.standing.filter((q) => q.key !== p.key);
  const taken = [
    ...others.filter(takes),
    ...others.flatMap((q) => (q.fallen ? (footOf(q) ?? []) : [])),
    ...room.built.filter((b) => !b.way).map((b) => ({ ...b, turn: 0 })),
  ];
  return roomToStand(p, { w: room.w - room.inset * 2, d: room.d - room.inset * 2 }, taken);
}

// ------------------------------------------------------------------------------------------------------ what it takes

const G = 9.81;
/** Hands go no higher than this to push. */
const HANDS_UP = 1.35;
export const handHeight = (h: number): number => Math.min(h * 0.92, HANDS_UP);
/** Newtons to get it going over the edge across from the hands: `deep` from there to it, hands this high. */
export function tipForce(kg: number, h: number, deep: number, gravity = 1): number {
  return (kg * G * gravity * (deep / 2)) / Math.hypot(deep, handHeight(h));
}
/** What somebody has for that: the more it is a push and the less a lift, the more of their weight is behind it. */
export function tipStrength(force: { push: number; lift: number }, h: number, deep: number): number {
  const r = Math.hypot(deep, handHeight(h));
  return (force.push * handHeight(h) + force.lift * deep) / r;
}
/** Whether somebody who runs into it knocks it over, and not only aside. `j` is how hard they hit it, in newton seconds. */
export function topples(kg: number, h: number, deep: number, j: number, gravity = 1): boolean {
  const high = Math.min(h * 0.9, 1.1);
  // Around its far edge: what it takes to get its middle over that, against what it is given.
  const turns = (kg * (h * h + deep * deep)) / 3;
  const given = (j * high) ** 2 / (2 * turns);
  const needs = kg * G * gravity * (Math.hypot(h, deep) / 2 - h / 2);
  return h > 0.35 && given > needs * 2;
}
/** How hard a person of 70 kg at this speed hits it. */
export const runsInto = (kg: number, pace: number): number => ((0.55 * 70 * kg) / (70 + kg)) * pace;
