// Where everything in a room stands, once somebody has moved something there. Plain data, and the same for a save, a
// room template, a building file and what is pushed about: which pieces, where, which way round and how big. Rooms
// nobody has touched have none of this: whoever draws them furnishes them as ever.
// Setting-free: nothing here knows what the pieces are for, or which world it is.

import type { World } from '@lifesim/engine';

export const ROOM_LIMITS = { pieces: 120, minM: 0.02, maxM: 6, roomMinM: 1, roomMaxM: 60, highM: 12 } as const;

export type RoomWall = 'back' | 'left' | 'right' | 'front';

/** One thing in a room. Metres; x and z are its middle, counted from the middle of the room. */
export interface RoomPiece {
  /** Its own name in this room, which it keeps when it moves. */
  key: string;
  /** What it is: the item or design for one's own furniture, otherwise the shape of a usual piece (`'bookcase'`). */
  of: string;
  /** One's own: a thing that was bought, or designed. */
  own?: true;
  x: number;
  z: number;
  /** Degrees; 0 has its front towards +z, and 90 towards +x. */
  turn: number;
  /** Its size before turning. */
  w: number;
  d: number;
  /** How far off the floor. */
  y?: number;
  /** Which of its variations it is: the books on the shelf, the leaves of the plant. */
  look?: number;
  /** Hangs on this wall. */
  wall?: RoomWall;
  /** A fireplace, a radiator: it can't be moved, only its place is kept. */
  fixed?: true;
  /** Put away. Kept, so that it can be put back. */
  hidden?: true;
}

export interface RoomArrangement {
  /** The size of the room it was made in: x and z. */
  w: number;
  d: number;
  pieces: RoomPiece[];
}

/** A thing lying on a piece that moved, and where it lies now, as `world.ground` counts. */
export interface MovedPile {
  id: string;
  x: number;
  z: number;
  turns?: number;
  /** How it lies, if it came to rest by itself: then all of its turning is in here. */
  tilt?: readonly [number, number, number, number];
}

const mm = (v: number): number => Math.round(v * 1000) / 1000 || 0;
/** 0 up to 360, to a tenth of a degree. */
export const cleanTurn = (deg: number): number => (Math.round((((deg % 360) + 360) % 360) * 10) / 10) % 360 || 0;

// ------------------------------------------------------------------------------------------------ where things are

/** How far a piece reaches from its middle, across and deep, the way it is turned. */
export function pieceReach(p: Pick<RoomPiece, 'w' | 'd' | 'turn'>): { x: number; z: number } {
  const a = (p.turn * Math.PI) / 180;
  const [c, s] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
  return { x: (p.w * c + p.d * s) / 2, z: (p.w * s + p.d * c) / 2 };
}

/** From a point as the piece counts (before turning, from its middle) to one in the room. */
export function fromPiece(p: Pick<RoomPiece, 'x' | 'z' | 'turn'>, x: number, z: number): { x: number; z: number } {
  const a = (p.turn * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return { x: p.x + x * c + z * s, z: p.z + z * c - x * s };
}
/** And back. */
export function toPiece(p: Pick<RoomPiece, 'x' | 'z' | 'turn'>, x: number, z: number): { x: number; z: number } {
  const a = (p.turn * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const [dx, dz] = [x - p.x, z - p.z];
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

type Footprint = Pick<RoomPiece, 'x' | 'z' | 'w' | 'd' | 'turn'>;

/** How deep two footprints are in each other; zero or less when they are apart, and then how far. Exact at any angle. */
export function depthBetween(a: Footprint, b: Footprint): number {
  let least = Infinity;
  for (const turn of [a.turn, a.turn + 90, b.turn, b.turn + 90]) {
    const r = (turn * Math.PI) / 180;
    // An axis of one of them, as `fromPiece` turns it.
    const [ax, az] = [Math.cos(r), -Math.sin(r)];
    const half = (p: Footprint) => {
      const q = (p.turn * Math.PI) / 180;
      return (Math.abs(ax * Math.cos(q) - az * Math.sin(q)) * p.w + Math.abs(ax * Math.sin(q) + az * Math.cos(q)) * p.d) / 2;
    };
    least = Math.min(least, half(a) + half(b) - Math.abs((a.x - b.x) * ax + (a.z - b.z) * az));
  }
  return least;
}

const FLAT = new Set(['mat', 'rug', 'home-yoga-mat']);
/** Whether it takes up floor: what hangs, lies flat or is put away doesn't. */
export const takesFloor = (p: RoomPiece): boolean => !p.hidden && !p.wall && !FLAT.has(p.of) && (p.y ?? 0) < 0.1;

// ------------------------------------------------------------------------------------------------ another room

/** Chairs and small things go with the table or the bed they stand at. */
function hostOf(p: RoomPiece, all: readonly RoomPiece[], room: { w: number; d: number }): RoomPiece | null {
  if (!takesFloor(p) || p.fixed || p.w * p.d > 0.6) return null;
  const r = pieceReach(p);
  if (Math.min(room.w / 2 - Math.abs(p.x) - r.x, room.d / 2 - Math.abs(p.z) - r.z) < 0.1 && p.w * p.d > 0.3) return null;
  let best: RoomPiece | null = null;
  let near = 0.35;
  for (const q of all) {
    if (q === p || !takesFloor(q) || q.w * q.d <= p.w * p.d * 1.3) continue;
    const apart = -depthBetween(p, q);
    if (apart < near) [best, near] = [q, apart];
  }
  return best;
}

/** One way along a room of another size: what stands at a wall stays at that wall, what stands free keeps its share. */
function along(at: number, reach: number, was: number, now: number): number {
  const [lo, hi] = [was / 2 + at - reach, was / 2 - at - reach];
  if (Math.min(lo, hi) > Math.max(0.5, was * 0.16)) return (at / was) * now;
  return lo <= hi ? at + (was - now) / 2 : at - (was - now) / 2;
}

/**
 * An arrangement in a room of another size. Nothing is made smaller and nothing disappears quietly: what finds no room
 * is in `left`.
 */
export function fitArrangement(arr: RoomArrangement, w: number, d: number): { arrangement: RoomArrangement; left: RoomPiece[] } {
  if (Math.abs(arr.w - w) < 0.02 && Math.abs(arr.d - d) < 0.02) return { arrangement: arr, left: [] };
  const left: RoomPiece[] = [];
  const hosts = new Map(arr.pieces.map((p) => [p, hostOf(p, arr.pieces, arr)]));
  const at = new Map<RoomPiece, RoomPiece>();
  const place = (p: RoomPiece, deep = 0): RoomPiece => {
    const known = at.get(p);
    if (known) return known;
    const host = deep < 4 ? hosts.get(p) : null;
    const r = pieceReach(p);
    const q = host ? place(host, deep + 1) : null;
    const next = q
      ? { ...p, x: mm(p.x + q.x - host!.x), z: mm(p.z + q.z - host!.z) }
      : { ...p, x: mm(along(p.x, r.x, arr.w, w)), z: mm(along(p.z, r.z, arr.d, d)) };
    at.set(p, next);
    return next;
  };
  // The biggest first, and what goes with something after that.
  const size = (p: RoomPiece) => p.w * p.d + (hosts.get(p) ? 0 : 100) + (p.fixed ? 1000 : 0);
  const stands: { was: RoomPiece; now: RoomPiece }[] = [];
  for (const was of [...arr.pieces].sort((a, b) => size(b) - size(a))) {
    const now = place(was);
    if (takesFloor(was) && !was.fixed) {
      const r = pieceReach(now);
      const out = Math.abs(now.x) + r.x > w / 2 + 0.05 || Math.abs(now.z) + r.z > d / 2 + 0.05;
      const host = hosts.get(was);
      // Two that touched before may do so again, but no deeper.
      const crowded = stands.some((s) => depthBetween(now, s.now) > Math.max(0.03, depthBetween(was, s.was) + 0.03));
      if (out || crowded || (host && left.includes(host))) {
        left.push(was);
        continue;
      }
      stands.push({ was, now });
    }
  }
  return { arrangement: { w: mm(w), d: mm(d), pieces: arr.pieces.filter((p) => !left.includes(p)).map((p) => place(p)) }, left };
}

// ------------------------------------------------------------------------------------------------ reading it back

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? mm(Math.max(lo, Math.min(hi, v))) : null;
const NAME = /^[a-z0-9][a-z0-9._:#-]{0,79}$/i;
const safeName = (v: unknown): v is string => typeof v === 'string' && NAME.test(v) && v !== 'constructor' && v !== 'prototype';
const WALLS: readonly RoomWall[] = ['back', 'left', 'right', 'front'];

/** An arrangement from a file, a pack or a save, made safe. `notes` says in words what had to be changed or left out. */
export function readArrangement(raw: unknown): { arrangement: RoomArrangement | null; notes: string[] } {
  const notes: string[] = [];
  const L = ROOM_LIMITS;
  const [w, d] = isObj(raw) ? [num(raw.w, L.roomMinM, L.roomMaxM), num(raw.d, L.roomMinM, L.roomMaxM)] : [null, null];
  if (!isObj(raw) || w === null || d === null || !Array.isArray(raw.pieces)) return { arrangement: null, notes: ['This is not an arranged room.'] };
  if (raw.pieces.length > L.pieces) notes.push(`Only the first ${L.pieces} pieces are kept.`);
  const pieces: RoomPiece[] = [];
  const keys = new Set<string>();
  for (const q of raw.pieces.slice(0, L.pieces)) {
    const [pw, pd, x, z] = isObj(q)
      ? [num(q.w, L.minM, L.maxM), num(q.d, L.minM, L.maxM), num(q.x, -L.roomMaxM / 2, L.roomMaxM / 2), num(q.z, -L.roomMaxM / 2, L.roomMaxM / 2)]
      : [null, null, null, null];
    if (!isObj(q) || !safeName(q.of) || pw === null || pd === null || x === null || z === null) {
      notes.push('A piece without a proper place or size was left out.');
      continue;
    }
    const key = freeKey(safeName(q.key) ? q.key : q.of, keys);
    keys.add(key);
    const y = num(q.y ?? 0, 0, L.highM) ?? 0;
    pieces.push({
      key,
      of: q.of,
      ...(q.own === true ? { own: true as const } : {}),
      x,
      z,
      turn: typeof q.turn === 'number' && Number.isFinite(q.turn) ? cleanTurn(q.turn) : 0,
      w: pw,
      d: pd,
      ...(y ? { y } : {}),
      ...(typeof q.look === 'number' && Number.isInteger(q.look) && q.look >= 0 && q.look < 1000 ? { look: q.look } : {}),
      ...(WALLS.includes(q.wall as RoomWall) ? { wall: q.wall as RoomWall } : {}),
      ...(q.fixed === true ? { fixed: true as const } : {}),
      ...(q.hidden === true ? { hidden: true as const } : {}),
    });
  }
  return { arrangement: { w, d, pieces }, notes: [...new Set(notes)] };
}

/** A name nothing else in the room goes by: `chair`, `chair-2`, `chair-3`. */
export function freeKey(want: string, taken: { has(key: string): boolean }): string {
  const base = want.slice(0, 72);
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}-${i}`;
  return key;
}

// ------------------------------------------------------------------------------------------------ in the save

export type RoomLayouts = Record<string, Record<string, RoomArrangement>>;

export const roomLayouts = (world: World): Readonly<RoomLayouts> => (world.flags.roomLayouts as unknown as RoomLayouts | undefined) ?? {};
const own = <T>(of: Readonly<Record<string, T>> | undefined, key: string): T | undefined => (of && Object.hasOwn(of, key) ? of[key] : undefined);
/** How a room has been arranged, if anybody has. */
export const roomLayout = (world: World, place: string, room: string): RoomArrangement | undefined => own(own(roomLayouts(world), place), room);

/** For reducers: change the arranged rooms of a place. Leaves no empty entries behind. */
export function changeLayouts(world: World, place: string, change: (rooms: Record<string, RoomArrangement>) => void): void {
  const all: RoomLayouts = { ...roomLayouts(world) };
  const rooms = { ...own(all, place) };
  change(rooms);
  if (Object.keys(rooms).length) all[place] = rooms;
  else delete all[place];
  if (Object.keys(all).length) world.flags.roomLayouts = all as unknown as (typeof world.flags)[string];
  else delete world.flags.roomLayouts;
}

/** For reducers: no more of a thing stand in the rooms than there are. The ones put in last go first. */
export function dropExtra(rooms: Record<string, RoomArrangement>, item: string, have: number): void {
  let over = Object.values(rooms).reduce((n, r) => n + r.pieces.filter((p) => p.own && p.of === item).length, 0) - have;
  for (const id of Object.keys(rooms).reverse()) {
    for (let i = rooms[id]!.pieces.length - 1; i >= 0 && over > 0; i--) {
      const p = rooms[id]!.pieces[i]!;
      if (!p.own || p.of !== item) continue;
      rooms[id] = { ...rooms[id]!, pieces: rooms[id]!.pieces.filter((q) => q !== p) };
      over--;
    }
  }
}
