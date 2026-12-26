// What a house is meant to be: squares of ground with rooms on them, walls round the outside with openings in them, and what each
// part is made of. The pieces it takes, and what each of them rests on, all follow from that.
import type { Id } from '@lifesim/engine';

/** Metres along one square of a plan, and from one floor to the next. */
export const CELL = 3;
export const STOREY = 2.9;

export type ExtraSlot = 'gutter' | 'chimney' | 'wiring' | 'plumbing';
export type Slot =
  'footing' | 'floor' | 'post' | 'beam' | 'wall' | 'inner' | 'roof' | 'gutter' | 'stairs' | 'ladder' | 'chimney' | 'wiring' | 'plumbing';
export const SLOTS_ALL: readonly Slot[] = [
  'footing',
  'floor',
  'post',
  'beam',
  'wall',
  'inner',
  'roof',
  'gutter',
  'stairs',
  'ladder',
  'chimney',
  'wiring',
  'plumbing',
];
/** What a house can do without. */
export const EXTRAS: readonly ExtraSlot[] = ['gutter', 'chimney', 'wiring', 'plumbing'];
export type Opening = 'door' | 'window' | 'wide';
export type Side = 'n' | 'e' | 's' | 'w';
export type RoomUse = 'living' | 'kitchen' | 'bedroom' | 'bathroom' | 'study' | 'workshop' | 'hall';

export interface HousePlan {
  /** Squares from side to side and from front to back. The front is the south side. */
  w: number;
  d: number;
  /** One for each floor, from the ground up: rows from back to front, a letter for the room each square belongs to. */
  floors: string[][];
  rooms: Record<string, RoomUse>;
  /** Openings in the outer walls: `0:s:1` is the ground floor, south side, second square from the west (or from the back). */
  open: Record<string, Opening>;
  /** What each part is made of; one that a house can do without is left out. */
  parts: Partial<Record<Slot, Id>>;
}

export interface RoomBox {
  key: string;
  use: RoomUse;
  level: number;
  /** In squares. */
  x: number;
  z: number;
  w: number;
  d: number;
}

export const LEAST = 2;
export const WIDEST = 5;
export const DEEPEST = 4;
export const MOST_FLOORS = 2;

const SIDES: readonly Side[] = ['n', 'e', 's', 'w'];
export const sideLength = (p: Pick<HousePlan, 'w' | 'd'>, side: Side): number => (side === 'n' || side === 's' ? p.w : p.d);

/** The rooms of a plan as boxes, or null where one of them isn't a plain rectangle. */
export function roomBoxes(p: HousePlan): RoomBox[] | null {
  const out: RoomBox[] = [];
  for (const [level, rows] of p.floors.entries()) {
    const seen = new Map<string, { x0: number; x1: number; z0: number; z1: number; n: number }>();
    rows.forEach((row, z) =>
      [...row].forEach((key, x) => {
        const b = seen.get(key);
        if (!b) seen.set(key, { x0: x, x1: x, z0: z, z1: z, n: 1 });
        else Object.assign(b, { x0: Math.min(b.x0, x), x1: Math.max(b.x1, x), z0: Math.min(b.z0, z), z1: Math.max(b.z1, z), n: b.n + 1 });
      }),
    );
    for (const [key, b] of seen) {
      const [w, d] = [b.x1 - b.x0 + 1, b.z1 - b.z0 + 1];
      if (w * d !== b.n || !p.rooms[key]) return null;
      out.push({ key, use: p.rooms[key]!, level, x: b.x0, z: b.z0, w, d });
    }
  }
  return out;
}

/** What is wrong with a plan, in words, or null. */
export function planFault(p: HousePlan): string | null {
  if (!(p.w >= LEAST && p.w <= WIDEST && p.d >= LEAST && p.d <= DEEPEST)) return 'It is too small or too big.';
  if (!p.floors.length || p.floors.length > MOST_FLOORS) return `It can have ${MOST_FLOORS} floors at most.`;
  if (p.floors.some((f) => f.length !== p.d || f.some((row) => row.length !== p.w))) return 'Every square needs a room.';
  const boxes = roomBoxes(p);
  if (!boxes) return 'Every room has to be a rectangle.';
  const levels = new Map<string, number>();
  for (const b of boxes) {
    if (levels.has(b.key)) return 'A room can only be on one floor.';
    levels.set(b.key, b.level);
  }
  for (let level = 0; level < p.floors.length; level++) if (boxes.filter((b) => b.level === level).length > 6) return 'That is too many rooms.';
  const doors = Object.entries(p.open).filter(([, o]) => o === 'door');
  if (!doors.some(([k]) => k.startsWith('0:s:'))) return 'It needs a front door, on the south side.';
  if (doors.some(([k]) => !k.startsWith('0:'))) return 'A door upstairs would open on to nothing.';
  for (const k of Object.keys(p.open)) {
    const [level, side, i] = k.split(':');
    if (!p.floors[Number(level)] || !SIDES.includes(side as Side) || !(Number(i) >= 0 && Number(i) < sideLength(p, side as Side)))
      return 'There is an opening where there is no wall.';
  }
  return null;
}

/** The room behind the front door, which everything else is reached from. */
export const entryRoom = (p: HousePlan): string => {
  const at = Object.entries(p.open).find(([k, o]) => o === 'door' && k.startsWith('0:s:'))?.[0];
  return p.floors[0]![p.d - 1]![Number(at?.split(':')[2] ?? 0)]!;
};

export type PieceKind = Slot;
export interface Piece {
  id: string;
  kind: PieceKind;
  level: number;
  /** The middle of it, in metres from the middle of the house, `z` toward the front. */
  x: number;
  z: number;
  side?: Side;
  /** Which way an inner wall runs. */
  axis?: 'x' | 'z';
  opening?: Opening;
  /** What holds it up. It stands as long as everything in any one of these does. */
  on: readonly (readonly string[])[];
}

/** How far a floor or a roof may reach between two walls, in squares. */
export interface Spans {
  floor: number;
  roof: number;
}

const wallId = (level: number, side: Side, i: number) => `w:${level}:${side}:${i}`;

/**
 * Every piece of a house in the order it is built. `spans` says how far its floors and its roof reach; one that finds nothing to
 * rest on near enough comes back with an empty `on`, and a plan with such a piece can't be built.
 */
export function piecesOf(p: HousePlan, spans: Spans): Piece[] {
  const out: Piece[] = [];
  const mid = (i: number, n: number) => Math.round((i + 0.5 - n / 2) * CELL * 100) / 100;
  const edge = (i: number, n: number) => Math.round((i - n / 2) * CELL * 100) / 100;
  const has = (slot: Slot) => !!p.parts[slot];
  const cells: [number, number][] = [];
  for (let z = 0; z < p.d; z++) for (let x = 0; x < p.w; x++) cells.push([x, z]);
  const at = (level: number, x: number, z: number) => p.floors[level]?.[z]?.[x];
  const cellOf = (side: Side, i: number): [number, number] =>
    side === 'n' ? [i, 0] : side === 's' ? [i, p.d - 1] : side === 'w' ? [0, i] : [p.w - 1, i];
  /** Whether a wall runs along the east or the south of a square, inside or out. */
  const wallAt = (level: number, x: number, z: number, way: 'e' | 's'): string | null => {
    if (way === 'e') {
      if (x < 0) return wallId(level, 'w', z);
      if (x === p.w - 1) return wallId(level, 'e', z);
      return at(level, x, z) !== at(level, x + 1, z) ? `i:${level}:${x}:${z}:e` : null;
    }
    if (z < 0) return wallId(level, 'n', x);
    if (z === p.d - 1) return wallId(level, 's', x);
    return at(level, x, z) !== at(level, x, z + 1) ? `i:${level}:${x}:${z}:s` : null;
  };
  /** The walls below that something over a square can lie across, one pair for each way it could lie. */
  const across = (level: number, x: number, z: number, reach: number): string[][] => {
    const pairs: string[][] = [];
    const look = (step: (k: number) => string | null, from: number, dir: 1 | -1, end: number) => {
      for (let k = from; dir > 0 ? k <= end : k >= end; k += dir) {
        const id = step(k);
        if (id) return { id, k };
      }
      return null;
    };
    const west = look((k) => wallAt(level, k, z, 'e'), x - 1, -1, -1);
    const east = look((k) => wallAt(level, k, z, 'e'), x, 1, p.w - 1);
    if (west && east && east.k - west.k <= reach) pairs.push([west.id, east.id]);
    const north = look((k) => wallAt(level, x, k, 's'), z - 1, -1, -1);
    const south = look((k) => wallAt(level, x, k, 's'), z, 1, p.d - 1);
    if (north && south && south.k - north.k <= reach) pairs.push([north.id, south.id]);
    return pairs;
  };

  for (const [x, z] of cells) out.push({ id: `f:${x}:${z}`, kind: 'footing', level: 0, x: mid(x, p.w), z: mid(z, p.d), on: [[]] });
  for (const level of p.floors.keys()) {
    for (const [x, z] of cells)
      out.push({
        id: `d:${level}:${x}:${z}`,
        kind: 'floor',
        level,
        x: mid(x, p.w),
        z: mid(z, p.d),
        on: level ? across(level - 1, x, z, spans.floor) : [[`f:${x}:${z}`]],
      });
    if (level) out.push({ id: `s:${level}`, kind: 'stairs', level: level - 1, x: 0, z: 0, on: [[`d:${level - 1}:0:0`]] });
    for (const side of SIDES)
      for (let i = 0; i < sideLength(p, side); i++) {
        const [x, z] = cellOf(side, i);
        const opening = p.open[`${level}:${side}:${i}`];
        out.push({
          id: wallId(level, side, i),
          kind: 'wall',
          level,
          side,
          x: side === 'w' ? edge(0, p.w) : side === 'e' ? edge(p.w, p.w) : mid(x, p.w),
          z: side === 'n' ? edge(0, p.d) : side === 's' ? edge(p.d, p.d) : mid(z, p.d),
          ...(opening ? { opening } : {}),
          on: [[level ? wallId(level - 1, side, i) : `f:${x}:${z}`]],
        });
      }
    for (const [x, z] of cells)
      for (const way of ['e', 's'] as const) {
        const id = wallAt(level, x, z, way);
        if (!id?.startsWith('i:')) continue;
        const below = level ? wallAt(level - 1, x, z, way) : null;
        out.push({
          id,
          kind: 'inner',
          level,
          axis: way === 'e' ? 'z' : 'x',
          x: way === 'e' ? edge(x + 1, p.w) : mid(x, p.w),
          z: way === 's' ? edge(z + 1, p.d) : mid(z, p.d),
          // Over a wall it stands on that; otherwise the floor has to carry it.
          on: level ? (below ? [[below], [`d:${level}:${x}:${z}`]] : [[`d:${level}:${x}:${z}`]]) : [[`f:${x}:${z}`]],
        });
      }
  }
  const top = p.floors.length - 1;
  // A roof lies from the back wall to the front one, or on whatever stands between them.
  for (const [x, z] of cells)
    out.push({ id: `r:${x}:${z}`, kind: 'roof', level: top + 1, x: mid(x, p.w), z: mid(z, p.d), on: across(top, x, z, spans.roof) });
  if (has('gutter'))
    for (const side of ['n', 's'] as const)
      out.push({
        id: `g:${side}`,
        kind: 'gutter',
        level: top + 1,
        side,
        x: 0,
        z: side === 'n' ? edge(0, p.d) : edge(p.d, p.d),
        on: [[`r:${Math.floor(p.w / 2)}:${side === 'n' ? 0 : p.d - 1}`]],
      });
  if (has('chimney')) {
    // Against the west wall, where the stove goes.
    const z = Math.floor((p.d - 1) / 2);
    out.push({ id: 'c', kind: 'chimney', level: 0, x: edge(0, p.w), z: mid(z, p.d), on: [[`f:0:${z}`]] });
  }
  if (has('wiring')) out.push({ id: 'e', kind: 'wiring', level: 0, x: 0, z: 0, on: [['d:0:0:0']] });
  if (has('plumbing')) out.push({ id: 'p', kind: 'plumbing', level: 0, x: 0, z: 0, on: [['d:0:0:0']] });
  return out;
}

/** Which pieces it takes before anybody can live in it. */
export const NEEDED: ReadonlySet<PieceKind> = new Set(['footing', 'floor', 'wall', 'inner', 'roof', 'stairs']);

/** A change to a plan that keeps it one that can be drawn: the smaller or larger house, with its rooms stretched or cut. */
export function resized(p: HousePlan, w: number, d: number): HousePlan {
  const [nw, nd] = [Math.max(LEAST, Math.min(WIDEST, w)), Math.max(LEAST, Math.min(DEEPEST, d))];
  const floors = p.floors.map((rows) =>
    Array.from({ length: nd }, (_, z) => Array.from({ length: nw }, (_, x) => rows[Math.min(z, p.d - 1)]![Math.min(x, p.w - 1)]).join('')),
  );
  const open = Object.fromEntries(
    Object.entries(p.open).filter(([k]) => {
      const [, side, i] = k.split(':');
      return Number(i) < sideLength({ w: nw, d: nd }, side as Side);
    }),
  ) as HousePlan['open'];
  if (!Object.entries(open).some(([k, o]) => o === 'door' && k.startsWith('0:s:'))) open['0:s:0'] = 'door';
  return tidy({ ...p, w: nw, d: nd, floors, open });
}
/** Without rooms that are no longer anywhere. */
export function tidy(p: HousePlan): HousePlan {
  const used = new Set(p.floors.flat().join(''));
  return { ...p, rooms: Object.fromEntries(Object.entries(p.rooms).filter(([k]) => used.has(k))) };
}
