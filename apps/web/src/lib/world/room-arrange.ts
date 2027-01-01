import { cleanTurn, depthBetween, freeKey, fromPiece, pieceReach, takesFloor, toPiece, type RoomPiece } from '@lifesim/bundled';
import { inTheWay, ridersOf, type Pose, type StandingPiece } from './arranged-room';
import { floodFromDoors } from './room-slot-solver';

// What arranging a room comes down to, without any screen: where a piece may go, what it snaps to, what one points at,
// and what is worth a warning. Everything is measured from the middle of the room.

export interface ArrangeSpace {
  w: number;
  d: number;
  /** How far inside that size the walls begin. */
  inset: number;
  doors: readonly { x: number; z: number }[];
  /** What the building takes up of the room. */
  built?: readonly BuiltSpot[];
}
/** Stairs and the like, from the middle of the room. `way`: only the floor in front of it. */
export interface BuiltSpot {
  x: number;
  z: number;
  w: number;
  d: number;
  label: string;
  way?: boolean;
}
const inBuilt = (p: Pick<RoomPiece, 'x' | 'z' | 'w' | 'd' | 'turn'>, room: ArrangeSpace, deep: number): BuiltSpot | undefined =>
  room.built?.find((b) => depthBetween(p, { ...b, turn: 0 }) > deep);
/** Whether a piece would stand in the stairs (`in`), at least on the way to them (`way`), or else in front of a door (`door`). */
export const inBuilding = (p: RoomPiece, room: ArrangeSpace, which: 'in' | 'way' | 'door'): boolean =>
  !!room.built?.some((b) => (!b.way || which !== 'in') && depthBetween(p, { ...b, turn: 0 }) > 0.08) ||
  (which === 'door' && room.doors.some((o) => depthBetween(p, doorway(o, room)) > 0.08));
const doorway = (door: { x: number; z: number }, room: ArrangeSpace) => ({
  x: clamp(door.x, room.w / 2 - 0.3),
  z: clamp(door.z, room.d / 2 - 0.3),
  w: 0.6,
  d: 0.6,
  turn: 0,
});

const clamp = (v: number, r: number): number => (r <= 0 ? 0 : Math.max(-r, Math.min(r, v)));
const cm = (v: number): number => Math.round(v * 1000) / 1000 || 0;

/** Inside the walls, and on its own wall for what hangs. */
export function keepInside(p: RoomPiece, room: ArrangeSpace): { x: number; z: number } {
  const r = pieceReach(p);
  const [w, d] = [room.w / 2 - room.inset, room.d / 2 - room.inset];
  if (p.wall === 'back' || p.wall === 'front') return { x: cm(clamp(p.x, w - r.x)), z: p.z };
  if (p.wall) return { x: p.x, z: cm(clamp(p.z, d - r.z)) };
  return { x: cm(clamp(p.x, w - r.x)), z: cm(clamp(p.z, d - r.z)) };
}

const WALL_PULL = 0.14;
const PIECE_PULL = 0.09;
const GRID = 0.05;

/** Where a piece lands when it is let go near there: against a wall, against or in line with a neighbour, or on the grid. */
export function snapTo(
  p: RoomPiece,
  others: readonly RoomPiece[],
  room: ArrangeSpace,
): { x: number; z: number; lines: { x?: number; z?: number }[] } {
  const r = pieceReach(p);
  const lines: { x?: number; z?: number }[] = [];
  const near = takesFloor(p) ? others.filter((q) => q.key !== p.key && takesFloor(q)) : [];
  const one = (at: number, mine: number, half: number, axis: 'x' | 'z'): number => {
    const wall = half - room.inset;
    const other = axis === 'x' ? 'z' : 'x';
    const tries: { to: number; line?: number; pull: number }[] = [
      { to: -wall + mine, pull: WALL_PULL },
      { to: wall - mine, pull: WALL_PULL },
    ];
    for (const q of near) {
      const s = pieceReach(q);
      const gap = Math.abs(q[other] - p[other]) - (axis === 'x' ? r.z + s.z : r.x + s.x);
      if (gap > 0.6) continue;
      // Side by side, where they really are beside each other.
      if (gap < -0.02)
        for (const side of [-1, 1]) tries.push({ to: q[axis] + side * (s[axis] + mine), line: q[axis] + side * s[axis], pull: PIECE_PULL });
      tries.push({ to: q[axis], line: q[axis], pull: PIECE_PULL * 0.7 });
    }
    const best = tries
      .map((t) => ({ ...t, off: Math.abs(t.to - at) }))
      .filter((t) => t.off < t.pull)
      .sort((a, b) => a.off - b.off)[0];
    if (!best) return Math.round(at / GRID) * GRID;
    if (best.line !== undefined) lines.push({ [axis]: best.line });
    return best.to;
  };
  const at = keepInside(
    {
      ...p,
      x: p.wall === 'left' || p.wall === 'right' ? p.x : one(p.x, r.x, room.w / 2, 'x'),
      z: p.wall === 'back' || p.wall === 'front' ? p.z : one(p.z, r.z, room.d / 2, 'z'),
    },
    room,
  );
  return { ...at, lines };
}

// ------------------------------------------------------------------------------------------------ pointing at things

export interface Ray {
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
}
/** Where a ray comes through a height, or null when it doesn't. */
export function atHeight({ from, to }: Ray, y: number): { x: number; z: number } | null {
  if (Math.abs(to.y) < 1e-6) return null;
  const t = (y - from.y) / to.y;
  return t > 0 ? { x: from.x + to.x * t, z: from.z + to.z * t } : null;
}
/** The first piece a ray meets, and the point where it does. Counted from the middle of the floor. */
export function pieceAt(pieces: readonly StandingPiece[], ray: Ray): { piece: StandingPiece; at: { x: number; y: number; z: number } } | null {
  let best: { piece: StandingPiece; t: number } | null = null;
  for (const piece of pieces) {
    if (piece.hidden) continue;
    // Measured as the piece counts, it is a box that stands square.
    const from = toPiece(piece, ray.from.x, ray.from.z);
    const to = toPiece({ x: 0, z: 0, turn: piece.turn }, ray.to.x, ray.to.z);
    const low = piece.y ?? 0;
    const sides = [
      [from.x, to.x, -piece.w / 2, piece.w / 2],
      [ray.from.y, ray.to.y, low, low + Math.max(0.03, piece.h)],
      [from.z, to.z, -Math.max(0.04, piece.d / 2), Math.max(0.04, piece.d / 2)],
    ] as const;
    let [t0, t1] = [0, Infinity];
    for (const [o, v, lo, hi] of sides) {
      if (Math.abs(v) < 1e-9) {
        if (o < lo || o > hi) t1 = -1;
        continue;
      }
      const [a, b] = [(lo - o) / v, (hi - o) / v];
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    }
    if (t0 <= t1 && t1 > 0 && (!best || t0 < best.t)) best = { piece, t: t0 };
  }
  if (!best) return null;
  const { from, to } = ray;
  return { piece: best.piece, at: { x: from.x + to.x * best.t, y: from.y + to.y * best.t, z: from.z + to.z * best.t } };
}

// ------------------------------------------------------------------------------------------------ worth a word

export interface ArrangeWarning {
  id: string;
  text: string;
}
/** What somebody would want to know before they leave it like that. Nothing here stops them. */
export function warningsOf(pieces: readonly StandingPiece[], room: ArrangeSpace): ArrangeWarning[] {
  const out: ArrangeWarning[] = [];
  const up = pieces.filter((p) => takesFloor(p) && p.h > 0.12);
  const solid = up.filter((p) => inTheWay(p.of, p.h, p.y));
  for (const [i, a] of up.entries())
    for (const b of up.slice(i + 1)) {
      if (a.fixed && b.fixed) continue;
      // A chair goes under a table.
      const slides = [a, b].some((p) => !inTheWay(p.of, p.h, p.y));
      if (!slides && depthBetween(a, b) > 0.06)
        out.push({ id: `in:${[a.key, b.key].sort().join('|')}`, text: `${a.label} and ${b.label} stand in each other.` });
    }
  const shut = new Set<string>();
  for (const p of up) {
    const b = inBuilt(p, room, 0.08);
    if (!b || p.fixed || (b.way && !solid.includes(p))) continue;
    out.push({ id: `built:${p.key}`, text: b.way ? `${p.label} stands in the way to the ${b.label.toLowerCase()}.` : `${p.label} stands in the ${b.label.toLowerCase()}.` }); // prettier-ignore
  }
  for (const door of room.doors)
    for (const p of solid) {
      if (!shut.has(p.key) && depthBetween(p, doorway(door, room)) > 0.08) {
        shut.add(p.key);
        out.push({ id: `door:${p.key}`, text: `${p.label} stands in front of a door.` });
      }
    }
  if (room.doors.length) {
    const bounds = { minX: -room.w / 2, maxX: room.w / 2, minZ: -room.d / 2, maxZ: room.d / 2 };
    const box = (p: RoomPiece) => {
      const r = pieceReach(p);
      return { id: p.key, minX: p.x - r.x, maxX: p.x + r.x, minZ: p.z - r.z, maxZ: p.z + r.z };
    };
    const stairs = (room.built ?? [])
      .filter((b) => !b.way)
      .map((b, i) => ({ id: `built:${i}`, minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2 }));
    const walk = floodFromDoors(bounds, [...solid.map(box), ...stairs], [...room.doors], 0.44, 0.2);
    for (const p of solid)
      if (!shut.has(p.key) && !p.fixed && !walk.beside(box(p))) out.push({ id: `reach:${p.key}`, text: `Nobody can get to ${p.label}.` });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ changing the list

/** Somewhere free for one more thing, as near as can be to a point; the middle of the room when there is nowhere. */
export function freeFor(
  size: { w: number; d: number; flat?: boolean },
  pieces: readonly RoomPiece[],
  room: ArrangeSpace,
  near = { x: 0, z: 0 },
): Pose {
  const probe = { key: '', of: size.flat ? 'rug' : '', w: size.w, d: size.d };
  let best: (Pose & { far: number }) | null = null;
  const taken = pieces.filter(takesFloor);
  for (const turn of [0, 90])
    for (let x = -room.w / 2; x <= room.w / 2; x += 0.25)
      for (let z = -room.d / 2; z <= room.d / 2; z += 0.25) {
        const p = { ...probe, x, z, turn };
        const at = keepInside(p, room);
        const far = Math.hypot(at.x - near.x, at.z - near.z) + (turn ? 0.3 : 0);
        if (best && far >= best.far) continue;
        if (!size.flat && taken.some((q) => depthBetween({ ...p, ...at }, q) > 0.01)) continue;
        if (!size.flat && inBuilt({ ...p, ...at }, room, 0.01)) continue;
        best = { ...at, turn, far };
      }
  return best ? { x: best.x, z: best.z, turn: best.turn } : { ...keepInside({ ...probe, ...near, turn: 0 }, room), turn: 0 };
}

/** Another one of a piece, beside it. */
export function copyOf<T extends RoomPiece>(p: T, pieces: readonly RoomPiece[], room: ArrangeSpace): T {
  const key = freeKey(p.own ? p.of : p.of, new Set(pieces.map((q) => q.key)));
  if (p.wall)
    return {
      ...p,
      key,
      ...keepInside(
        {
          ...p,
          x: p.x + (p.wall === 'back' || p.wall === 'front' ? p.w + 0.1 : 0),
          z: p.z + (p.wall === 'left' || p.wall === 'right' ? p.w + 0.1 : 0),
        },
        room,
      ),
    };
  const at = freeFor({ w: p.w, d: p.d, flat: !takesFloor(p) }, pieces, room, p);
  // The same way round, if it goes there like that.
  const same = { ...p, key, x: at.x, z: at.z };
  const fits = { ...same, ...keepInside(same, room) };
  return pieces.some((q) => takesFloor(q) && depthBetween(fits, q) > 0.01) ? { ...same, turn: at.turn } : fits;
}

/** A piece and what stands on it, moved and turned as one. */
export function movedWith(p: RoomPiece, to: Pose, pieces: readonly RoomPiece[]): Map<string, Pose> {
  const out = new Map<string, Pose>([[p.key, to]]);
  for (const q of ridersOf(p, pieces)) {
    const off = toPiece(p, q.x, q.z);
    const at = fromPiece(to, off.x, off.z);
    out.set(q.key, { x: cm(at.x), z: cm(at.z), turn: cleanTurn(q.turn + to.turn - p.turn) });
  }
  return out;
}
