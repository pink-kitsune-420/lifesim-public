import { itemPhysical, smallGoneMark, smallItemOf, type SmallHome, type SmallLook } from '@lifesim/bundled';
import type { Game, World } from '@lifesim/engine';
import { rotated } from './facing';
import type { PropPart } from './prop-parts';
import type { LooseThing } from './street-things';

// The small things on furniture, as the views know them: which parts of a drawing are one cup, where it stands, and how
// the furniture is drawn once the cup has gone. The game only hears of one when it has been moved.

/** One of them on its piece: where the middle of its foot is, from the piece's own, and its parts from there. */
export interface Small {
  bit: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  parts: PropPart[];
}
/** A board, a post or a back: what a shelf is made of, for what stands between. */
export type Board = Pick<PropPart, 'x' | 'y' | 'z' | 'w' | 'h' | 'd'>;

const LOOKS = new Set(['box', 'cyl', 'ball', 'limb']);

/** The small things in a drawing that faces +z. */
export function smallIn(parts: readonly PropPart[]): Small[] {
  const by = new Map<string, PropPart[]>();
  for (const p of parts) {
    if (!p.bit || !LOOKS.has(p.s)) continue;
    const had = by.get(p.bit);
    if (had) had.push(p);
    else by.set(p.bit, [p]);
  }
  return [...by].map(([bit, own]) => {
    const lo = (a: 'x' | 'z', size: 'w' | 'd') => Math.min(...own.map((p) => p[a] - p[size] / 2));
    const hi = (a: 'x' | 'z', size: 'w' | 'd') => Math.max(...own.map((p) => p[a] + p[size] / 2));
    const [x0, x1, z0, z1] = [lo('x', 'w'), hi('x', 'w'), lo('z', 'd'), hi('z', 'd')];
    const y = Math.min(...own.map((p) => p.y));
    const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
    return {
      bit,
      ...{ x, y, z, w: x1 - x0, d: z1 - z0, h: Math.max(...own.map((p) => p.y + p.h)) - y },
      parts: own.map(({ bit: _bit, of: _of, houseLayer: _layer, ...p }) => ({ ...p, x: p.x - x, y: p.y - y, z: p.z - z })),
    };
  });
}
/** What a piece is made of round the small things on and in it, so that they stand on its boards and not in a block. */
export function boardsOf(parts: readonly PropPart[], held = false): Board[] | null {
  if (!held && !parts.some((p) => p.bit)) return null;
  return parts.flatMap((p) => (p.bit || p.h * p.w * p.d < 1e-4 ? [] : [{ x: p.x, y: p.y, z: p.z, w: p.w, h: p.h, d: p.d }]));
}

// ---------------------------------------------------------------------------------------------------- what has gone

/** By room, by piece. */
type Bits = Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
/** On the move just now: drawn by themselves, though the game has them on their furniture until they lie still. */
export interface Stirred {
  place: string;
  room: string;
  /** By piece: all of a piece at once, so that it is drawn again once and not for each of them. */
  pieces: ReadonlyMap<string, readonly string[]>;
}
const stirring = new WeakMap<World, Stirred>();
export function setStirred(world: World, now: Stirred | null): void {
  if (now?.pieces.size) stirring.set(world, now);
  else stirring.delete(world);
}

/** What isn't on its furniture in a place, or nothing when everything is. */
export function goneNow(world: World, place: string): Bits | undefined {
  const gone = smallGoneMark(world, place) as Bits | undefined;
  const now = stirring.get(world);
  if (!now || now.place !== place) return gone;
  const room: Record<string, readonly string[]> = { ...gone?.[now.room] };
  for (const [piece, bits] of now.pieces) room[piece] = [...(room[piece] ?? []), ...bits];
  return { ...gone, [now.room]: room };
}

const marks = new WeakMap<object, number>();
let last = 0;
const markOf = (o: object | undefined): string => {
  if (!o) return '';
  if (!marks.has(o)) marks.set(o, ++last);
  return String(marks.get(o));
};
/** Changes whenever a place has to be drawn with something more or less on its furniture. Empty while nobody has touched anything. */
export function smallStamp(world: World, place?: string): string {
  const now = stirring.get(world);
  const mark = markOf(smallGoneMark(world, place)) + (now && (place === undefined || now.place === place) ? `+${markOf(now)}` : '');
  return mark && `!${mark}`;
}

/** Parts without those of them that have gone. The same list when there are none. */
export const without = <P extends PropPart>(parts: readonly P[], gone: readonly string[] | undefined): readonly P[] =>
  gone?.length && parts.some((p) => p.bit && gone.includes(p.bit)) ? parts.filter((p) => !p.bit || !gone.includes(p.bit)) : parts;

interface Furnished {
  parts: PropPart[];
  standing?: readonly { key: string; roomId: string; small?: readonly Small[]; out?: number }[];
  throwPillows?: readonly { at?: { room: string; key?: string } }[];
  lifted?: readonly { roomId: string; piece?: { key: string }; parts: PropPart[] }[];
  surfaces?: readonly { fixed: readonly object[] }[];
}
type Drawn = Pick<PropPart, 'bit' | 'of'>;
/** The inside of a building without what has gone from its furniture. */
export function cleared<T extends Furnished>(made: T, gone: Bits | undefined): T {
  if (!gone) return made;
  const has = (room: string | undefined, key: string | undefined, bit: string) => !!room && !!key && !!gone[room]?.[key]?.includes(bit);
  const there = (p: Drawn) => !p.bit || !has(p.of?.room, p.of?.key, p.bit);
  return {
    ...made,
    parts: made.parts.filter(there),
    ...(made.surfaces ? { surfaces: made.surfaces.map((s) => ({ ...s, fixed: s.fixed.filter(there) })) } : {}),
    ...(made.standing
      ? {
          standing: made.standing.map((p) =>
            p.small?.length && gone[p.roomId]?.[p.key]
              ? { ...p, small: p.small.filter((s) => !has(p.roomId, p.key, s.bit)), out: gone[p.roomId]![p.key]!.length }
              : p,
          ),
        }
      : {}),
    // In somebody's hands or fallen over: drawn by itself, and without them too.
    ...(made.lifted ? { lifted: made.lifted.map((p) => ({ ...p, parts: [...without(p.parts, gone[p.roomId]?.[p.piece?.key ?? ''])] })) } : {}),
    ...(made.throwPillows ? { throwPillows: made.throwPillows.filter((t) => !has(t.at?.room, t.at?.key, CUSHION)) } : {}),
  };
}
/** The cushion on a sofa: in buildings in town it moves over for whoever sits down, and so it is drawn by itself. */
export const CUSHION = 'cushion.1';

// ------------------------------------------------------------------------------------------- as something to take hold of

interface Stands {
  key: string;
  x: number;
  z: number;
  y?: number;
  turn: number;
  w: number;
  d: number;
  hidden?: boolean;
  small?: readonly Small[];
}
export const SMALL = 'small:';
export const smallId = (piece: string, bit: string): string => `${SMALL}${piece}|${bit}`;

/** The small things on a piece, where they are in the world while it stands `at` there. */
export function smallOn(
  game: Game,
  room: { place: string; room: string; mid: { x: number; y: number; z: number } },
  p: Stands,
  up = 0,
): LooseThing[] {
  if (!p.small?.length || p.hidden) return [];
  const yawRad = (p.turn * Math.PI) / 180;
  const at = { x: room.mid.x + p.x, z: room.mid.z + p.z };
  return p.small.map((s) => {
    const o = rotated(s.x, s.z, yawRad);
    const id = smallId(p.key, s.bit);
    const [x, y, z] = [at.x + o.x, room.mid.y + (p.y ?? 0) + up + s.y, at.z + o.z];
    return {
      key: `${id}@${x.toFixed(3)}:${y.toFixed(3)}:${z.toFixed(3)}:${p.turn}`,
      kind: 'item' as const,
      id,
      label: game.content.items.get(smallItemOf(game, s.bit))?.label ?? 'Something',
      ...{ x, y, z, yawRad, w: s.w, h: s.h, d: s.d },
      on: { ...at, w: p.w, d: p.d },
      parts: s.parts,
      small: { place: room.place, room: room.room, piece: p.key, bit: s.bit },
    };
  });
}
export const smallWeight = (game: Game, home: SmallHome): number => {
  const item = game.content.items.get(smallItemOf(game, home.bit));
  return item ? itemPhysical(item).weightKg : 0.4;
};
/** How it looks, in the game's words. */
export const lookOf = (parts: readonly PropPart[]): SmallLook => parts as unknown as SmallLook;
