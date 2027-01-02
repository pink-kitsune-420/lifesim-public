import {
  cleanTurn,
  designStamp,
  furnitureBookOf,
  furnitureDefOf,
  furnitureLabel,
  roomFurniture,
  fitArrangement,
  freeKey,
  pieceReach,
  roomLayout,
  takesFloor,
  type FurnitureBook,
  type FurnitureDesign,
  type RoomArrangement,
  type RoomPiece,
  type RoomWall,
  type WorldKitId,
} from '@lifesim/bundled';
import type { Game, World } from '@lifesim/engine';
import type { ActivityStation } from './activity-stations';
import { facingOf, madeSize, splitTurn, spinParts } from './facing';
import {
  boxAt,
  drawDesign,
  frontsOf,
  placeDesign,
  standDesign,
  standsInFor,
  type DrawnDesign,
  type FloorBox,
  type Unplaced,
} from './furniture-parts';
import { boardsOf, goneNow, smallIn, smallStamp, type Board, type Small } from './small-parts';
import { hashText, turnParts, type PropKind, type PropPart } from './prop-parts';
import type { FurnShape } from './room-sets';
import type { PlacedProp } from './scene-plan';
import { boxesFor } from './shove';
import type { WorldAABB } from './world-interfaces';
import type { Quat } from '../physics/solid';
import { madeParts } from './fallen-pieces';
import { turnedBy, type Lie } from './tilted';

// What the three ways a room is furnished have in common once somebody arranges it: single rooms (`scene-plan.ts`),
// houses people built (`house-furnish.ts`) and buildings in town (`modular-building.ts`). Each says what stands in its
// room, and stands an arrangement up again; what a piece is called, looks like and is for is decided here, once.

/** A piece as it stands in a room right now, whoever put it there. */
export interface StandingPiece extends RoomPiece {
  label: string;
  /** How tall it is. */
  h: number;
  /** The small things on it that can be taken away, and what it is made of round them if they stand in it. */
  small?: readonly Small[];
  boards?: readonly Board[];
  /** How many of them have gone from it: it weighs less without. */
  out?: number;
  /** How it is drawn, facing +z: what it is made of once it falls over. */
  made?: () => readonly PropPart[];
  /** No room was found for it: where one would have to put it oneself. */
  lost?: true;
}

/** What the building itself takes up of a room, like a flight of stairs, in world metres. */
export interface BuiltIn {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  label: string;
  /** Only the way to it: floor to walk on, that is better left clear. */
  way?: boolean;
}

// ------------------------------------------------------------------------------------------------ what can be moved

/** Parts of the building, or held in place by something: pipes, flues, hooks, mortar. */
const FIXED = new Set<string>([
  'pendant',
  'lantern',
  'ladder',
  'stairs',
  'forge',
  'altar',
  'tomb',
  'stall',
  'high-seat',
  'bell-ropes',
  'stalagmite',
  'stalactites',
  'crystals',
  'glowcaps',
  'glow-worms',
  'flat-rock',
  'grass',
  'judge-seat',
  'court-bench',
  'service-lift',
  'pump-unit',
  'millstone',
  'stage',
  'hydro-bay',
  'ley-garden',
  'pipe-run',
  'water-boiler',
  'radiator',
  'thermostat',
  'air-duct',
  'env-climate',
  'fireplace',
  'woodstove',
  'brazier',
  'treadle',
]);
/** How the room is just now, not what stands in it. */
const PASSING = new Set<string>(['drain-backup', 'space-heater-on', 'space-heater', 'window-ac', 'sewer-blockage', 'rubble', 'litter']);
/** What hangs on a wall and can hang elsewhere on it. */
const HUNG = new Set<string>(['picture', 'mirror', 'clock']);
/** A fire is the same fireplace whether it burns or not. */
export const familyOf = (kind: string): string => kind.replace(/-(lit|on)$/, '');

/** Where nobody has a television, the same spot in the room has the hearth. */
export const hearthFor = (shape: string, kit?: string | null): boolean => shape === 'tv' && kit === 'medieval';

export function mobility(p: Pick<PlacedProp, 'kind' | 'wall' | 'portalId' | 'y'>, kit?: string | null): 'free' | 'hung' | 'fixed' | 'passing' {
  const kind = hearthFor(p.kind, kit) ? 'fireplace' : familyOf(p.kind);
  if (p.portalId) return 'passing';
  if (PASSING.has(p.kind)) return 'passing';
  if (p.wall) return HUNG.has(p.kind) ? 'hung' : 'fixed';
  if (FIXED.has(kind) || /^(cell|cave|sewer)-/.test(kind)) return 'fixed';
  return 'free';
}

// ------------------------------------------------------------------------------------------------ names and shapes

const NAMES: Record<string, string> = {
  tv: 'TV',
  nightstand: 'Bedside table',
  'kitchen-unit': 'Kitchen cupboards',
  'long-table': 'Dining table',
  'exam-bed': 'Examination bed',
  'floor-lamp': 'Floor lamp',
  bath: 'Bathtub',
  vanity: 'Wash stand',
  washer: 'Washing machine',
  mat: 'Mat',
  crates: 'Crates',
  weights: 'Weights',
  'straw-bed': 'Straw bed',
  island: 'Kitchen island',
};
/** "Coffee table". */
export const shapeLabel = (shape: string): string => NAMES[shape] ?? shape.charAt(0).toUpperCase() + shape.slice(1).replace(/-/g, ' ');

/** The nearest usual piece to what only buildings in town have, for rooms that are drawn without one. */
const STANDS_FOR: Partial<Record<FurnShape, PropKind>> = {
  'machine-bench': 'desk',
  'detergent-shelf': 'goods-shelf',
  'folding-table': 'long-table',
  'tool-cabinet': 'cabinet',
  'tire-rack': 'pallet-rack',
  'writing-table': 'desk',
  'bottle-shelf': 'bookcase',
  board: 'notice-board',
  'punch-bag': 'weights',
  'display-table': 'long-table',
  ring: 'mat',
  pew: 'bench',
};
export const plainShape = (shape: string): PropKind => STANDS_FOR[shape as FurnShape] ?? (shape as PropKind);

export interface ThingDef {
  id: string;
  slot: string;
  name: string;
  look?: { shape: string; w: number; d: number };
  design?: FurnitureDesign;
}
const BY_NAME: readonly [RegExp, PropKind, number, number][] = [
  [/stall/, 'resting-stall', 1.9, 1.25],
  [/wardrobe|closet/, 'wardrobe', 1.1, 0.58],
  [/dresser|drawers/, 'cabinet', 0.95, 0.48],
  [/dishwasher/, 'washer', 0.6, 0.6],
  [/mattress|\bbed\b/, 'bed', 1.5, 2],
  [/sofa|couch/, 'sofa', 1.9, 0.9],
  [/standing desk/, 'standing-desk', 1.3, 0.65],
  [/armchair/, 'armchair', 0.9, 0.85],
  [/chair/, 'armchair', 0.8, 0.8],
  [/plant/, 'plant', 0.5, 0.5],
  [/desk/, 'desk', 1.3, 0.62],
  [/tv|television|screen/, 'tv', 1.1, 0.4],
  [/pantry|rack/, 'goods-shelf', 1, 0.45],
  [/shelf|book/, 'bookcase', 1, 0.35],
  [/lamp|light/, 'floor-lamp', 0.42, 0.42],
  [/\brug\b|carpet/, 'rug', 2, 1.4],
  [/\bmat\b/, 'mat', 1.8, 0.65],
  [/fridge|freezer/, 'fridge', 0.78, 0.68],
  [/stove|oven|cooker/, 'stove', 0.66, 0.64],
  [/dumbbell|weights|heavy.*bag/, 'weights', 1.1, 0.45],
  [/rowing|treadmill/, 'treadmill', 0.74, 1.6],
  [/poster|picture|painting/, 'picture', 0.72, 0.05],
  [/bench/, 'bench', 1.2, 0.45],
  [/table/, 'table', 0.9, 0.9],
];
/** Small things and what goes outside or over a door: they are had, but don't stand in a room. */
const NOT_STANDING = new Set(['kitchen', 'mixer', 'fitness-bar', 'fitness-rings', 'roof', 'barrel', 'generator']);
/** What a thing that was bought looks like, and how big it is, in every kind of room. Null: nothing that stands there. */
export function shapeOfThing(def: Pick<ThingDef, 'slot' | 'name' | 'look'>): { shape: PropKind; w: number; d: number } | null {
  if (def.look) return { shape: def.look.shape as PropKind, w: def.look.w, d: def.look.d };
  if (NOT_STANDING.has(def.slot)) return null;
  const said = `${def.name} ${def.slot}`.toLowerCase();
  const [, shape, w, d] = BY_NAME.find(([re]) => re.test(said)) ?? [null, 'cabinet' as const, 1, 0.5];
  return { shape, w, d };
}

/** One of somebody's own things, worked out for the world it stands in. */
export interface OwnThing {
  id: string;
  label: string;
  roomId: string;
  /** Its name in an arranged room. Without one it finds its own spot. */
  key?: string;
  shape: PropKind;
  w: number;
  d: number;
  drawn?: DrawnDesign;
}
export interface ThingRow {
  id: string;
  label: string;
  roomId: string;
  key?: string;
  def: ThingDef;
}
export function ownThing({ id, label, roomId, key, def }: ThingRow, book?: FurnitureBook, kit?: WorldKitId | null): OwnThing | null {
  const base = { id, label, roomId, ...(key ? { key } : {}) };
  if (def.design) {
    const drawn = drawDesign(def.design, book, kit);
    return { ...base, shape: 'design', w: drawn.w, d: drawn.d, drawn };
  }
  const shape = shapeOfThing(def);
  return shape && { ...base, ...shape };
}
/** Everything somebody has in a place, and how any other thing of theirs would look there. */
export interface Belongings {
  things: readonly OwnThing[];
  thing(id: string): OwnThing | undefined;
  layout(room: string): RoomLayoutNow | null;
  /** The small things that are no longer on the furniture of a room, by piece. */
  gone?(room: string): Readonly<Record<string, readonly string[]>> | undefined;
}
export function belongings(
  world: World,
  place: string,
  rows: readonly ThingRow[],
  /** What a thing is that isn't in this place yet. */
  lookup: (id: string) => ThingRow | undefined,
  book?: FurnitureBook,
  kit?: WorldKitId | null,
): Belongings {
  const made = new Map<string, OwnThing | undefined>();
  const things = rows.flatMap((r) => ownThing(r, book, kit) ?? []);
  for (const t of things) if (!made.has(t.id)) made.set(t.id, t);
  return {
    things,
    thing(id) {
      if (!made.has(id)) {
        const row = lookup(id);
        made.set(id, (row && ownThing(row, book, kit)) ?? undefined);
      }
      return made.get(id);
    },
    layout: (room) => layoutNow(world, place, room),
    gone: (room) => goneNow(world, place)?.[room],
  };
}

type StationSpec = Pick<ActivityStation, 'label' | 'kind' | 'furnitureType' | 'posture'>;
/** What is done at a usual piece in a room that has none of its own to ask: a copy, or one from a template. */
export function stationOfShape(shape: string, roomKind: string): StationSpec | undefined {
  switch (shape) {
    case 'stove':
      return { label: 'Stove', kind: 'cooking', furnitureType: 'stove', posture: 'stand' };
    case 'fridge':
      return { label: 'Fridge', kind: 'fridge', furnitureType: 'fridge', posture: 'stand' };
    case 'sink':
      return roomKind === 'kitchen'
        ? { label: 'Sink', kind: 'dishwash', furnitureType: 'sink', posture: 'stand' }
        : { label: 'Bathroom Sink', kind: 'grooming', furnitureType: 'sink', posture: 'stand' };
    case 'toilet':
      return { label: 'Use Toilet', kind: 'toilet', furnitureType: 'sink', posture: 'sit' };
    case 'wardrobe':
      return { label: 'Wardrobe & Closet', kind: 'wardrobe', furnitureType: 'console', posture: 'stand' };
    case 'desk':
    case 'writing-table':
      return { label: 'Desk', kind: 'course', furnitureType: 'desk', posture: 'sit' };
    case 'bed':
    case 'straw-bed':
      return { label: 'Sleep / Rest', kind: 'sleep', furnitureType: 'bed', posture: 'lie' };
    case 'sofa':
    case 'armchair':
    case 'bench':
      return { label: shapeLabel(shape), kind: 'couch', furnitureType: 'couch', posture: 'sit' };
    default:
      return undefined;
  }
}

// ------------------------------------------------------------------------------------------------ standing things up

const WALKED_OVER = new Set<string>(['chair', 'stool', 'mat', 'rug', 'ring']);
export const inTheWay = (shape: string, h: number, y = 0): boolean => h > 0.12 && y < 0.1 && !WALKED_OVER.has(shape);

/** Parts made facing +z, turned the way a piece stands. */
export const turnedTo = (parts: readonly PropPart[], deg: number): PropPart[] => {
  const { turns, spin } = splitTurn(deg);
  return spinParts(turnParts(parts, turns), spin);
};

/** A usual piece where it has been put. `parts` as it was made, unturned. */
export function standProp(kind: PropKind, parts: readonly PropPart[], p: RoomPiece, at: { x: number; z: number }): PlacedProp {
  const { turns, spin } = splitTurn(p.turn);
  const h = parts.reduce((m, q) => Math.max(m, q.y + q.h), 0);
  return {
    id: `own:${p.key}`,
    piece: p,
    kind,
    ...at,
    y: p.y ?? 0,
    w: turns % 2 ? p.d : p.w,
    d: turns % 2 ? p.w : p.d,
    h,
    turns,
    ...(spin ? { spin } : {}),
    parts: turnedTo(parts, p.turn),
    solid: inTheWay(kind, h, p.y),
    ...(p.wall ? { wall: p.wall } : {}),
  };
}
/** A design where it has been put. */
export function standOwn(drawn: DrawnDesign, p: RoomPiece, at: { x: number; z: number }): PlacedProp {
  const { turns, spin } = splitTurn(p.turn);
  const it = placeDesign(drawn, at.x, at.z, turns, p.y ?? 0);
  return { ...it, id: `design:${p.key}`, piece: p, ...(spin ? { spin, parts: spinParts(it.parts, spin) } : {}) };
}

/** What a piece takes up for somebody walking, whichever way it stands. */
export function collidersOf(p: PlacedProp): WorldAABB[] {
  if (!p.spin) return [{ minX: p.x - p.w / 2, maxX: p.x + p.w / 2, minZ: p.z - p.d / 2, maxZ: p.z + p.d / 2, heightM: p.h }];
  return boxesFor({ x: p.x, z: p.z, yaw: facingOf(p), ...madeSize(p) }, p.h);
}

/** A usual piece of the same kind gives way to one's own: nobody needs the old bed beside the new one. */
export const givesWay = (thing: Pick<OwnThing, 'shape' | 'drawn'>): string | null =>
  thing.drawn ? standsInFor(thing.drawn) : ONE_OF.has(thing.shape) ? thing.shape : null;

/** What is in a room without having been given a spot: everything there is, less what the arrangement speaks of. */
export function looseOf(things: readonly OwnThing[], arr: RoomArrangement): OwnThing[] {
  const spoken = new Map<string, number>();
  for (const p of arr.pieces) if (p.own) spoken.set(p.of, (spoken.get(p.of) ?? 0) + 1);
  return things.filter((t) => {
    const n = spoken.get(t.id) ?? 0;
    if (n) spoken.set(t.id, n - 1);
    return !n;
  });
}
/** What a spot is looked for as, for a thing that isn't a design: with its back to a wall, unless one sits round it. */
export const asDrawn = (t: OwnThing, h: number): DrawnDesign =>
  t.drawn ?? {
    id: t.id,
    name: t.label,
    parts: [],
    w: t.w,
    d: t.d,
    h,
    uses: /table|rug|mat/.test(t.shape) ? [] : [{ kind: 'store', x: 0, y: 0, z: 0, w: t.w, d: t.d }],
  };

// ------------------------------------------------------------------------------------------------ what stands there

/** The pieces of a room as an arrangement counts them, from what a planner has put in it. `mid`: the middle of the room. */
export const piecesOf = (
  props: readonly PlacedProp[],
  mid: { x: number; z: number },
  labelOf?: (own: string) => string | undefined,
  kit?: string | null,
): StandingPiece[] => pairsOf(props, mid, labelOf, kit).map(({ piece }) => piece);
/** The same, each with what it was made from. */
export function pairsOf<P extends PlacedProp>(
  props: readonly P[],
  mid: { x: number; z: number },
  labelOf?: (own: string) => string | undefined,
  kit?: string | null,
): { piece: StandingPiece; it: P }[] {
  const keys = new Set<string>(props.flatMap((p) => (p.piece ? [p.piece.key] : [])));
  return props.flatMap((p): { piece: StandingPiece; it: P }[] => {
    const can = mobility(p, kit);
    if (can === 'passing') return [];
    const own = p.piece ? (p.piece.own ? p.piece.of : undefined) : p.own;
    const of = p.piece?.of ?? own ?? familyOf(p.kind);
    const label = (own && labelOf?.(own)) || p.design?.name || shapeLabel(hearthFor(p.kind, kit) ? 'fireplace' : own ? familyOf(p.kind) : of);
    const at = { x: round(p.x - mid.x), z: round(p.z - mid.z) };
    const holds = holdsOf(p);
    if (p.piece) return [{ it: p, piece: { ...p.piece, ...at, h: p.h, label, ...holds } }];
    const key = freeKey(of, keys);
    keys.add(key);
    return [
      {
        it: p,
        piece: {
          key,
          of,
          ...(own ? { own: true as const } : {}),
          ...at,
          turn: cleanTurn((facingOf(p) * 180) / Math.PI),
          ...roundSize(madeSize(p)),
          ...(p.y > 0.001 ? { y: round(p.y) } : {}),
          ...(p.look !== undefined ? { look: p.look } : {}),
          ...(p.wall ? { wall: p.wall as RoomWall } : {}),
          ...(can === 'fixed' ? { fixed: true as const } : {}),
          h: p.h,
          label,
          ...holds,
        },
      },
    ];
  });
}
/** The small things on a piece, as it was made. Most have none, and that costs nothing. */
function holdsOf(p: PlacedProp): Pick<StandingPiece, 'small' | 'boards' | 'made' | 'out'> {
  let parts: readonly PropPart[] | undefined;
  const made = () => (parts ??= madeParts(p));
  if (p.small) return { ...p.small, made };
  if (!p.gone && !p.parts.some((q) => q.bit)) return { made };
  return { ...smallOf(made(), !!p.gone), ...(p.gone?.length ? { out: p.gone.length } : {}), made };
}
/** `held`: something stood in it that somebody has taken, so it is boards and not a block, whatever is left. */
export function smallOf(made: readonly PropPart[], held = false): Pick<StandingPiece, 'small' | 'boards'> {
  const small = smallIn(made);
  const boards = boardsOf(made, held);
  return { ...(small.length ? { small } : {}), ...(boards ? { boards } : {}) };
}
const round = (v: number) => Math.round(v * 1000) / 1000 || 0;
const roundSize = ({ w, d }: { w: number; d: number }) => ({ w: round(w), d: round(d) });

/** What was put away, in the same list: it can be put back. */
export const awayPieces = (away: readonly RoomPiece[], labelOf?: (own: string) => string | undefined): StandingPiece[] =>
  away.map((p) => ({ ...p, hidden: true, h: 0, label: (p.own && labelOf?.(p.of)) || shapeLabel(p.of) }));

/** Without what only the view needs to know. */
export const plainPiece = ({ label: _l, h: _h, lost: _o, small: _s, boards: _b, made: _m, out: _u, ...p }: StandingPiece): RoomPiece => p;

/** What stands on a piece and goes where it goes: the till on a counter. */
export const ridersOf = <T extends RoomPiece>(p: RoomPiece, all: readonly T[]): T[] =>
  (p.y ?? 0) > 0.1
    ? []
    : all.filter((q) => {
        if (q === (p as unknown) || q.key === p.key || q.wall || q.fixed || (q.y ?? 0) < 0.1) return false;
        const r = pieceReach(p);
        return Math.abs(q.x - p.x) < r.x && Math.abs(q.z - p.z) < r.z;
      });

/** Somebody's own thing that there is only ever one of in a room takes the place of the usual one. */
const ONE_OF = new Set<string>(['bed', 'sofa', 'armchair', 'wardrobe', 'desk', 'tv', 'bookcase', 'fridge', 'stove', 'washer', 'rug', 'coffee-table']);

export interface RoomToArrange<T> extends RoomLayoutNow {
  /** The middle of the room, and its size. */
  mid: { x: number; z: number };
  w: number;
  d: number;
  /** What would stand there by itself, with none of one's own things in it. */
  usual: readonly { piece: StandingPiece; it: T }[];
  /** One's own things that are in this room, and any other one. */
  things: readonly OwnThing[];
  thing(id: string): OwnThing | undefined;
  /** How high one of them is, where it isn't a design. */
  tall(t: OwnThing): number;
  /** Where what nobody has put anywhere may stand, and what has to stay free: ways through, and windows for tall things. */
  floor: FloorBox;
  open(box: FloorBox, h: number): boolean;
}
/** One thing that stands in an arranged room. */
export interface Stood<T> {
  piece: RoomPiece;
  /** One's own, when it is. */
  thing?: OwnThing;
  /** What of the usual furniture it is, which knows what is done there. Another one of the kind has it as `like`. */
  usual?: T;
  like?: T;
  /** In somebody's hands, or fallen over: not part of the room as it is drawn, but drawn by itself. */
  lifted?: true;
  h: number;
}

/**
 * What stands where in an arranged room. What belongs to the building comes from the room as it would be by itself and
 * keeps the place that was written down for it; what was set up since finds its own spot round the rest.
 */
export function standArrangement<T>(room: RoomToArrange<T>): { stood: Stood<T>[]; away: RoomPiece[]; noRoom: Unplaced[] } {
  const { mid, w, d, usual, things, thing } = room;
  const { arrangement, left } = fitArrangement(room.arrangement, w, d);
  const same = arrangement === room.arrangement;
  const stood: Stood<T>[] = [];
  const away: RoomPiece[] = [];
  const noRoom: Unplaced[] = [];

  // The building's own.
  const noted = new Map<string, RoomPiece[]>();
  if (same) for (const p of arrangement.pieces) if (p.fixed) noted.set(p.of, [...(noted.get(p.of) ?? []), p]);
  for (const { piece, it } of usual) {
    if (!piece.fixed) continue;
    const list = noted.get(piece.of);
    const to = list ? list.shift() : piece;
    if (to) stood.push({ piece: { ...plainPiece(piece), ...to }, usual: it, h: piece.h });
  }
  for (const [of, rest] of noted) {
    const like = usual.find((u) => u.piece.fixed && u.piece.of === of);
    if (like) for (const piece of rest) stood.push({ piece, like: like.it, h: like.piece.h });
  }

  // What has been put somewhere.
  const spare = usual.filter((u) => !u.piece.fixed);
  const take = (test: (p: StandingPiece) => boolean) => {
    const i = spare.findIndex((u) => test(u.piece));
    return i < 0 ? undefined : spare.splice(i, 1)[0]!;
  };
  const free = arrangement.pieces.filter((p) => !p.fixed);
  const known = new Map(free.flatMap((p) => (p.own || p.hidden ? [] : [[p, take((u) => u.key === p.key && u.of === p.of)] as const])));
  for (const p of free) {
    if (p.hidden) {
      away.push(p);
      continue;
    }
    const mine = p.own ? thing(p.of) : undefined;
    if (p.own && !mine) continue;
    const it = p.own ? undefined : (known.get(p) ?? take((u) => u.of === p.of));
    const like = it ?? (p.own ? undefined : usual.find((u) => u.piece.of === p.of));
    stood.push({
      piece: p,
      ...(mine ? { thing: mine } : {}),
      ...(it ? { usual: it.it } : like ? { like: like.it } : {}),
      ...(room.lifted.has(p.key) || p.fallen ? { lifted: true as const } : {}),
      h: mine ? (mine.drawn?.h ?? room.tall(mine)) : (like?.piece.h ?? 1),
    });
  }

  // What was set up here since, and what doesn't fit where it stood in a room of another size.
  const loose = [...looseOf(things, room.arrangement), ...left.flatMap((p) => (p.own && !p.hidden ? (thing(p.of) ?? []) : []))];
  for (const p of left) {
    if (p.hidden) away.push(p);
    if (p.own || p.hidden) continue;
    noRoom.push({ id: p.key, name: shapeLabel(p.of), w: p.w, d: p.d });
    away.push({ ...p, x: clampTo(p.x, w / 2), z: clampTo(p.z, d / 2) });
  }
  const keys = new Set([...arrangement.pieces, ...left].map((p) => p.key));
  const boxOf = ({ piece, h }: Stood<T>): FloorBox => {
    if (piece.fallen) {
      const q: Quat = [...piece.fallen.q];
      const c = turnedBy(q, 0, h / 2, 0);
      const ex = turnedBy(q, piece.w / 2, 0, 0);
      const ey = turnedBy(q, 0, h / 2, 0);
      const ez = turnedBy(q, 0, 0, piece.d / 2);
      const rx = Math.abs(ex[0]) + Math.abs(ey[0]) + Math.abs(ez[0]);
      const rz = Math.abs(ex[2]) + Math.abs(ey[2]) + Math.abs(ez[2]);
      const [x, z] = [mid.x + piece.x + c[0], mid.z + piece.z + c[2]];
      return { minX: x - rx, maxX: x + rx, minZ: z - rz, maxZ: z + rz };
    }
    const r = pieceReach(piece);
    const [x, z] = [mid.x + piece.x, mid.z + piece.z];
    return { minX: x - r.x, maxX: x + r.x, minZ: z - r.z, maxZ: z + r.z };
  };
  const wide = (b: FloorBox, by: number) => ({ minX: b.minX - by, maxX: b.maxX + by, minZ: b.minZ - by, maxZ: b.maxZ + by });
  const meets = (a: FloorBox, b: FloorBox) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
  for (const t of loose.sort((a, b) => b.w * b.d - a.w * a.d)) {
    const key = freeKey(t.id, keys);
    keys.add(key);
    const gone = givesWay(t);
    const old = gone ? stood.findIndex((s) => !s.piece.own && !s.piece.wall && !s.piece.fixed && s.piece.of === gone) : -1;
    const was = old >= 0 ? stood.splice(old, 1)[0]! : undefined;
    const fresh: RoomPiece = { key, of: t.id, own: true, x: 0, z: 0, turn: 0, w: t.w, d: t.d };
    const h = t.drawn?.h ?? room.tall(t);
    const put = (at: Partial<RoomPiece>) => stood.push({ piece: { ...fresh, ...at }, thing: t, ...(was?.usual ? { usual: was.usual } : {}), h });
    const lost = () => {
      noRoom.push({ id: t.id, name: t.label, w: t.w, d: t.d });
      if (was) stood.push(was);
    };
    if (t.shape === 'picture') {
      const spot = WALL_SPOTS.find(
        (f) =>
          room.open(boxAt(mid.x + f * w, room.floor.minZ + 0.1, t.w, 0.2), 2) &&
          !stood.some((s) => {
            const [b, y] = [boxOf(s), s.piece.y ?? 0];
            return b.minZ < mid.z - d / 2 + 0.4 && y + s.h > 1.5 && y < 2.1 && b.minX < mid.x + f * w + t.w / 2 && b.maxX > mid.x + f * w - t.w / 2;
          }),
      );
      if (spot === undefined) lost();
      else put({ x: spot * w, z: -d / 2, y: 1.55, wall: 'back' });
      continue;
    }
    if (was && !t.drawn && !was.piece.fallen) {
      put({ x: was.piece.x, z: was.piece.z, turn: was.piece.turn });
      continue;
    }
    if (t.shape === 'rug') {
      put({ z: d * 0.05, w: Math.min(t.w, w * 0.6), d: Math.min(t.d, d * 0.5) });
      continue;
    }
    const spot = spotFor(
      t,
      h,
      room,
      stood.filter(
        (s) =>
          (takesFloor(s.piece) || (!!s.piece.fallen && !s.piece.hidden && s.piece.fallen.y <= 0.9)) &&
          !LYING.has(s.piece.of) &&
          s.thing?.shape !== 'rug',
      ),
      was && boxMid(boxOf(was)),
    );
    if (spot) put({ x: spot.x - mid.x, z: spot.z - mid.z, turn: spot.turns * 90 });
    else lost();
  }
  return { stood, away, noRoom };

  function spotFor(t: OwnThing, h: number, { floor, open }: RoomToArrange<T>, all: readonly Stood<T>[], near?: { x: number; z: number }) {
    const fronts = all.flatMap((s) =>
      s.thing?.drawn ? frontsOf(standOwn(s.thing.drawn, s.piece, { x: mid.x + s.piece.x, z: mid.z + s.piece.z })) : [],
    );
    const taken = all.map((s) => ({ box: boxOf(s), h: s.h }));
    const isFree = (b: FloorBox, high: number) => open(b, high) && !taken.some((o) => meets(wide(b, 0.03), o.box));
    const drawn = asDrawn(t, h);
    return (
      standDesign({ ...floor, free: isFree, passable: (b, high) => isFree(wide(b, 0.25), high) }, drawn, near, fronts) ??
      standDesign({ ...floor, free: isFree }, drawn, near, fronts)
    );
  }
}
const LYING = new Set<string>(['rug', 'mat', 'ring']);
/** Where a picture is tried, as parts of the wall from its middle. */
export const WALL_SPOTS = [0, -0.2, 0.2, -0.3, 0.3, -0.4, 0.4];
const clampTo = (v: number, r: number) => Math.max(-r, Math.min(r, v));
const boxMid = (b: FloorBox) => ({ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 });

/** The seed of a piece's look: its own when it has one, otherwise always the same for the same piece. */
export const lookOf = (p: Pick<RoomPiece, 'key' | 'look'>): number => p.look ?? hashText(p.key) % 97;

// ------------------------------------------------------------------------------------------------ while it is arranged

/** A room somebody is arranging or pushing things about in: drawn instead of what is saved, until they are done. */
export interface RoomDraft {
  place: string;
  room: string;
  arrangement: RoomArrangement;
  /** What is being moved right now, and where it is. It is drawn by itself, so that the room needn't be built again at every step. */
  lifted: ReadonlyMap<string, Pose>;
  /** Designs in it that aren't in this life yet, by id. */
  extra?: ReadonlyMap<string, FurnitureDesign>;
  /** What lies on the furniture, and goes where it goes. */
  piles?: ReadonlyMap<string, PileOn>;
  /** The middle of the room in the world, for those. */
  mid?: { x: number; z: number };
}
/** A thing on a piece: where on it, counted from its middle before turning, and which way it lies there. */
export interface PileOn {
  piece: string;
  x: number;
  z: number;
  turn: number;
  y: number;
  /** How it lies, if it has fallen over. */
  lie?: Lie;
}
/** Where a piece of a draft is at this moment. */
export function poseOf(draft: RoomDraft, key: string): Pose | undefined {
  return draft.lifted.get(key) ?? draft.arrangement.pieces.find((p) => p.key === key && !p.hidden);
}
/** Where something is at this moment: metres from the middle of the room, and degrees. */
export interface Pose {
  x: number;
  z: number;
  turn: number;
  /** Carried, this far off the floor. */
  up?: number;
  /** Falling, or fallen: all of its turning is in here, `turn` is 0, and `up` is how high the middle of its foot is. */
  q?: Quat;
}
/** Pieces our physics has just now: they fall, tumble or are being stood up, and are drawn by themselves. */
export interface Tumbling {
  place: string;
  room: string;
  /** The room as it is, for one that nobody has arranged yet. */
  arrangement: RoomArrangement;
  poses: ReadonlyMap<string, Pose>;
}
const tumbling = new WeakMap<World, Tumbling>();
export function setTumbling(world: World, now: Tumbling | null): void {
  if (now?.poses.size) tumbling.set(world, now);
  else tumbling.delete(world);
}
const tumblingIn = (world: World, place: string, room?: string): Tumbling | undefined => {
  const now = tumbling.get(world);
  return now && now.place === place && (room === undefined || now.room === room) ? now : undefined;
};
export type RoomLayoutNow = Pick<RoomDraft, 'arrangement' | 'lifted'>;
const drafts = new WeakMap<World, RoomDraft>();
export const draftIn = (world: World): RoomDraft | undefined => drafts.get(world);
export function setDraft(world: World, draft: RoomDraft | null): void {
  if (draft) drafts.set(world, draft);
  else drafts.delete(world);
}
const NONE: ReadonlyMap<string, Pose> = new Map();
/** How a room is arranged as it is to be drawn now. */
export function layoutNow(world: World, place: string, room: string): RoomLayoutNow | null {
  const draft = drafts.get(world);
  const falls = tumblingIn(world, place, room);
  const mine = draft && draft.place === place && draft.room === room ? draft : undefined;
  if (mine && !falls) return mine;
  const arrangement = mine?.arrangement ?? roomLayout(world, place, room) ?? falls?.arrangement;
  return arrangement ? { arrangement, lifted: liftedNow(world, place, room) } : null;
}
/** What is on the move in a room, pushed about or falling, and where it is. */
export function liftedNow(world: World, place: string, room: string): ReadonlyMap<string, Pose> {
  const draft = drafts.get(world);
  const falls = tumblingIn(world, place, room);
  const mine = draft && draft.place === place && draft.room === room ? draft.lifted : NONE;
  return falls ? new Map([...mine, ...falls.poses]) : mine;
}

/** Everything somebody has in a place, out of the game. */
export function belongingsOf(game: Game, place: string, kit?: WorldKitId | null): Belongings {
  const def = (id: string): ThingDef | undefined => {
    const known = furnitureDefOf<ThingDef>(game, id);
    const design = known ? undefined : draftIn(game.world)?.extra?.get(id);
    return known ?? (design && { id, slot: 'design', name: design.name, design });
  };
  return belongings(
    game.world,
    place,
    roomFurniture<ThingDef>(game, place),
    (id) => {
      const it = def(id);
      return it && { id, label: furnitureLabel(game, id, it.name), roomId: '', def: it };
    },
    furnitureBookOf(game.content),
    kit,
  );
}
/** Changes with what there is in a place and where it stands. Empty when there is nothing of anybody's in it. */
export function belongingsStamp(game: Game, place: string): string {
  const has = (game.world.flags.furniture as Record<string, string[]> | undefined)?.[place]?.length;
  const rows = has
    ? roomFurniture<ThingDef>(game, place).map((f) => `${f.id}:${f.roomId}${f.def.design ? `:${designStamp(f.def.design)}` : ''}`)
    : [];
  return `${rows.join()}${layoutStamp(game.world, place)}`;
}

const marks = new WeakMap<object, number>();
let last = 0;
const markOf = (o: object): number => {
  let n = marks.get(o);
  if (!n) marks.set(o, (n = ++last));
  return n;
};
/** Changes whenever a room, or any room of a place, has to be drawn again. Arrangements are never changed in place. */
export function layoutStamp(world: World, place: string, room?: string): string {
  const draft = drafts.get(world);
  const saved = (world.flags.roomLayouts as unknown as Record<string, Record<string, RoomArrangement>> | undefined)?.[place];
  const own = room === undefined ? saved : saved?.[room];
  const mine = draft && draft.place === place && (room === undefined || draft.room === room) ? draft : undefined;
  const falls = tumblingIn(world, place, room);
  const fell = falls ? `^${own || mine ? '' : markOf(falls.arrangement)}:${[...falls.poses.keys()].join()}` : '';
  return `${own ? markOf(own) : ''}${fell}${mine ? `~${markOf(mine.arrangement)}:${[...mine.lifted.keys()].join()}` : ''}${smallStamp(world, place)}`;
}

/** The same for all places together. */
export function allLayoutsStamp(world: World): string {
  const [saved, draft] = [world.flags.roomLayouts as unknown as object | undefined, drafts.get(world)];
  const falls = tumbling.get(world);
  const of = (at: { place: string; room: string } | undefined) => (at ? `~${layoutStamp(world, at.place, at.room)}` : '');
  return `${saved ? markOf(saved) : ''}${of(draft)}${of(falls)}${smallStamp(world)}`;
}
