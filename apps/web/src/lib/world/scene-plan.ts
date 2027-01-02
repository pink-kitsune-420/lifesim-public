import {
  parseLateralTag,
  sewerFlowOf,
  type ArchitectureMetrics,
  type FurnitureBook,
  type FurnitureDesign,
  type FurnitureFitTag,
  type RoomArrangement,
  type RoomPiece,
  type WorldKitId,
} from '@lifesim/bundled';
import { freeKey, fromPiece, toPiece } from '@lifesim/bundled';
import type { Place, RoomDef } from '@lifesim/engine';
import type { ActivityStation } from './activity-stations';
import {
  designGlow,
  drawDesign,
  placeDesign,
  frontsOf,
  standDesign,
  standsInFor,
  servesAs,
  unplaced,
  type FloorBox,
  type PlacedDesign,
  type Unplaced,
} from './furniture-parts';
import { CELL_D, cellRow, cellsAmong, cellsIn, type Cell } from './cells';
import {
  DEFAULT_PROP_COLORS,
  buildProp,
  hashText,
  propHorizontalScale,
  propVerticalScale,
  rugParts,
  scalePropParts,
  seededRandom,
  turnParts,
  type PropColors,
  type PropKind,
  type PropPart,
  isOwnableShape,
} from './prop-parts';
import { derelictTheme, roomTheme, resolveRoomTemplateKind, type RoomTemplateKind, type RoomThemePalette } from './room-themes';
import {
  awayPieces,
  collidersOf,
  familyOf,
  givesWay,
  inTheWay,
  lookOf,
  looseOf,
  mobility,
  piecesOf,
  plainShape,
  shapeLabel,
  shapeOfThing,
  standOwn,
  standProp,
  turnedTo,
  pairsOf,
  standArrangement,
  type OwnThing,
  type RoomLayoutNow,
  type StandingPiece,
} from './arranged-room';
import { fallenSolids } from './fallen-pieces';
import { without } from './small-parts';
import { boundsOf, onPiece, splitTurn } from './facing';
import { approachOf, guardsOf, openingOf, stairPieces, type Flight } from './stairs';
import type { WorldAABB, WorldPortal } from './world-interfaces';

/** Interior wall height in metres, shared by every view. */
export const WALL_HEIGHT = 2.75;
export const wallHeightOf = (plan?: Pick<ScenePlan, 'wallHeight'> | null): number => plan?.wallHeight ?? WALL_HEIGHT;

export interface PlacedProp {
  id: string;
  kind: PropKind;
  x: number;
  /** Height of the prop's base; above zero for things on walls or ceilings. */
  y: number;
  z: number;
  /** Footprint after turning. */
  w: number;
  d: number;
  h: number;
  turns: number;
  /** Further round than the quarter turns, in radians. Its parts are turned already; `w` and `d` aren't. See `facing.ts`. */
  spin?: number;
  parts: PropPart[];
  /** Blocks walking. */
  solid: boolean;
  /** Which wall it hangs on. The front wall is cut away in most views. */
  wall?: 'back' | 'left' | 'right' | 'front';
  stationId?: string;
  portalId?: string;
  /** Somebody's own design: what it is and what its parts are for. */
  design?: PlacedDesign;
  /** Put here by hand: as the arrangement of the room has it. */
  piece?: RoomPiece;
  /** One of somebody's own things, by its id, where nobody has arranged the room. */
  own?: string;
  /** Which of its variations it is. */
  look?: number;
  /** Small things somebody has taken from it, for whoever draws it in a way of their own. */
  gone?: readonly string[];
  /** The small things on it, where its own parts aren't at hand to look them up in. */
  small?: Pick<StandingPiece, 'small' | 'boards'>;
  /** What it is drawn with, unturned, where its own parts are drawn as part of the building. */
  made?: () => readonly PropPart[];
}

/** A step or a railing. `tread`: how high whoever stands on it is. `sunk`: below the floor, so only seen through the opening. */
export type StairProp = PlacedProp & { tread?: number; sunk?: boolean };

export interface ScenePlan {
  templateKind: RoomTemplateKind;
  theme: RoomThemePalette;
  /** What the world it is in is built from. */
  kit?: WorldKitId;
  props: PlacedProp[];
  /** Flights of stairs along the sides, and for those going down, the opening in the floor they are seen through. */
  stairs: { pieces: StairProp[]; hole: { x: number; z: number; w: number; d: number } | null }[];
  rug: { x: number; z: number; w: number; d: number; color: string; own?: string; piece?: RoomPiece } | null;
  /** Where somebody can be locked up in here. */
  cells?: Cell[];
  /** Pieces that belong in here but find no room. */
  unplaced?: Unplaced[];
  colliders: WorldAABB[];
  /** The middle of the floor, and its size. */
  floor: { x: number; z: number; w: number; d: number };
  /** Where things are done, and spots people go to, when what they belong to has been moved. `null`: it is gone. */
  moved?: ReadonlyMap<string, { x: number; z: number; yaw?: number } | null>;
  /** What was put away in here, or finds no room: it can be put back. */
  away?: RoomPiece[];
  /** What is being moved about right now: drawn by itself. */
  lifted?: PlacedProp[];
  colors: PropColors;
  /** Quarter turns it is seen at, when it isn't seen from the front. */
  turned?: 0 | 1 | 2 | 3;
  /** Optional room wall height for non-standard scaled buildings (defaults to `WALL_HEIGHT`). */
  wallHeight?: number;
  /** Optional non-standard physical architecture profile used to build this room. */
  architecture?: ArchitectureMetrics;
}

/** How the room is, said the same way as what stands in it: the heating is on, the drain has backed up. */
const STATE = /^(climate:|sewer-lateral|drain-backup|boiler-cold)/;

/** Things that light up what is round them in the dark: how far, and in what colour (r, g, b). */
const PROP_GLOW: Partial<Record<PropKind, { r: number; c?: string; up?: number }>> = {
  'floor-lamp': { r: 2.4 },
  pendant: { r: 2.4 },
  'cave-exit': { r: 3.2, c: '176, 208, 224', up: 0.5 },
  crystals: { r: 1.9, c: '176, 146, 240', up: 0.4 },
  glowcaps: { r: 1.8, c: '110, 226, 170', up: 0.4 },
  'glow-worms': { r: 2.6, c: '104, 208, 226', up: 0.5 },
  forge: { r: 3.2, c: '255, 158, 84', up: 0.35 },
  altar: { r: 2, up: 0.8 },
  lantern: { r: 3.4, c: '255, 176, 96', up: 0.2 },
  'stained-glass': { r: 2.4, c: '214, 190, 232', up: 0.5 },
  'fireplace-lit': { r: 3.6, c: '255, 162, 78', up: 0.35 },
  'woodstove-lit': { r: 3.2, c: '255, 152, 68', up: 0.35 },
  'brazier-lit': { r: 3.0, c: '255, 164, 80', up: 0.4 },
  'space-heater-on': { r: 2.1, c: '255, 148, 84', up: 0.22 },
  'env-climate': { r: 1.6, c: '104, 214, 240', up: 0.3 },
};
/** Fires and candles, where a modern room has none. */
const FIRELIGHT: typeof PROP_GLOW = {
  stove: { r: 2.8, c: '255, 170, 92', up: 0.14 },
  tv: { r: 3.2, c: '255, 170, 92', up: 0.14 },
  desk: { r: 1.3, up: 0.9 },
  nightstand: { r: 1.5, up: 0.9 },
  'bar-counter': { r: 1.5, up: 0.9 },
};
export const glowOf = (
  p: Pick<PlacedProp, 'kind'> & Partial<Pick<PlacedProp, 'h' | 'design'>>,
  plan: Pick<ScenePlan, 'kit'>,
): { r: number; c?: string; up?: number } | undefined =>
  p.design
    ? designGlow(p.design, p.h ?? 1)
    : (PROP_GLOW[p.kind] ?? (plan.kit === 'medieval' || plan.kit === 'primitive' ? FIRELIGHT[p.kind] : undefined));

export interface ScenePlanInput {
  kit?: WorldKitId | null;
  place: Place;
  room: RoomDef;
  bounds: WorldAABB;
  portals: readonly WorldPortal[];
  /** Stairs along the sides, beyond `bounds`. */
  flights?: readonly Flight[];
  stations: readonly ActivityStation[];
  /** Furniture the room layout already reserves floor for. */
  fixtures: readonly { type: string; x: number; z: number; w: number; d: number }[];
  /** Furniture the player owns and placed in this room. */
  owned?: readonly {
    id: string;
    slot: string;
    name: string;
    key?: string;
    label?: string;
    def?: { look?: { shape: string; w: number; d: number }; design?: FurnitureDesign };
  }[];
  /** How somebody has arranged the room, if anybody has, and what of it is being moved right now. */
  layout?: RoomLayoutNow | null;
  /** What one of the player's own things is, by its id, for an arrangement. */
  thing?: (id: string) => OwnThing | undefined;
  /** The spots of the room, which go along with the furniture they belong to. */
  spots?: readonly { id: string; x: number; z: number }[];
  /** What designs can be made of here; left out: what comes with the game. */
  book?: FurnitureBook;
  /** The colours of the groups who meet here. */
  banners?: readonly { main: string; trim: string }[];
  /** Live shop stockroom fullness (0..1) from the industry supply-chain module. */
  stockRatio?: number;
  /** Optional non-standard physical architecture metrics (omitted for `'standard'`). */
  architecture?: ArchitectureMetrics;
  /** Optional multi-species fit tags stocked in this room (omitted for `'standard'`). */
  acceptedFits?: readonly FurnitureFitTag[];
  /** True for inclusive venues that stock multi-fit seating and standing work stations. */
  inclusive?: boolean;
}

const THEME_COLORS: Partial<Record<RoomTemplateKind, Partial<PropColors>>> = {
  bedroom: { fabric: '#8d6e82', accent: '#d8a48f' },
  living: { fabric: '#5c7c89', accent: '#d9925b' },
  kitchen: { fabric: '#7d9a8c', accent: '#7fa39a', wood: '#c19a6b' },
  bathroom: { fabric: '#6fa4b2', accent: '#6fa4b2', wood: '#b88d63' },
  study: { fabric: '#7b4650', accent: '#b88a4a', wood: '#8a5f3f', woodDark: '#54382a' },
  cafe: { fabric: '#7f9a78', accent: '#c96f4a', wood: '#9a6844' },
  bar: { fabric: '#8c3f3f', accent: '#c78f45', wood: '#7a4f34', woodDark: '#40291e' },
  gym: { fabric: '#3f6f8f', accent: '#e2704a' },
  dojo: { fabric: '#7c5a3c', accent: '#a8503f' },
  clinic: { fabric: '#6fb0b8', accent: '#7bbfc4', wood: '#c9d6dc', woodDark: '#8ca3ae' },
  office: { fabric: '#4c6785', accent: '#5f8fb8', wood: '#b0895f' },
  library: { fabric: '#426b69', accent: '#b88a4a', wood: '#8a5f3f', woodDark: '#54382a' },
  store: { fabric: '#5f8f8a', accent: '#e08a4f', wood: '#c09a6d' },
};

export function propColorsFor(kind: RoomTemplateKind, kit?: WorldKitId | null): PropColors {
  return {
    ...DEFAULT_PROP_COLORS,
    trim: roomTheme(kind, kit).trimHex,
    ...THEME_COLORS[kind],
    ...(kit ? { kit, room: kind, ...KIT_COLORS[kit](kind) } : {}),
  };
}
/** Brushed metal and moulded white where there would be wood. */
const METAL: Partial<PropColors> = { wood: '#cbd5dd', woodDark: '#57667a' };
/** Wool, linen and oak. */
const EARTHY: Partial<Record<RoomTemplateKind, Partial<PropColors>>> = {
  living: { fabric: '#8a5a48', wood: '#8a6544', woodDark: '#4f3827' },
  bedroom: { fabric: '#6f7f63', accent: '#b98a5a', wood: '#8a6544', woodDark: '#4f3827' },
  hall: { fabric: '#8c2f35' },
  chapel: { fabric: '#5a6f8c' },
};

/** Reclaimed wood and army blankets. */
const SALVAGED: Partial<Record<RoomTemplateKind, Partial<PropColors>>> = {
  living: { fabric: '#7a6552' },
  bedroom: { fabric: '#66705a' },
  clinic: { fabric: '#7d9a94', wood: '#b9b7a6', woodDark: '#77796e' },
};
const KIT_COLORS: Record<WorldKitId, (kind: RoomTemplateKind) => Partial<PropColors> | undefined> = {
  medieval: (kind) => EARTHY[kind],
  primitive: () => ({ wood: '#8c6b43', woodDark: '#5a3d24', fabric: '#a47e58' }),
  industrial: () => ({ wood: '#6b4735', woodDark: '#3f2e26', fabric: '#7c2d12' }),
  steampunk: () => ({ wood: '#8b5e34', woodDark: '#4a3525', fabric: '#155e75' }),
  solarpunk: () => ({ wood: '#b48352', woodDark: '#805731', fabric: '#10b981' }),
  arcane: () => ({ wood: '#4b4e6d', woodDark: '#2e2b52', fabric: '#6d28d9' }),
  'sci-fi': () => METAL,
  ruined: (kind) => ({ wood: '#957250', woodDark: '#5d4736', ...SALVAGED[kind] }),
  station: () => METAL,
  otherworld: () => ({ wood: '#b08a78', woodDark: '#6b4f66', fabric: '#3f8f8c' }),
  lunar: () => METAL,
  martian: () => ({ wood: '#b98d73', woodDark: '#6e4535', fabric: '#9c5a40' }),
  fey: () => ({ wood: '#6e8c88', woodDark: '#3f525e', fabric: '#47b8a8' }),
};

const overlap = (ax: number, az: number, aw: number, ad: number, bx: number, bz: number, bw: number, bd: number, gap = 0) =>
  Math.abs(ax - bx) < (aw + bw) / 2 + gap && Math.abs(az - bz) < (ad + bd) / 2 + gap;

const partsHeight = (parts: readonly PropPart[]) => parts.reduce((m, p) => Math.max(m, p.y + p.h), 0);

/** Furnish one room. Pure and deterministic: every view asks for the same plan and gets the same room. */
/** What stands in the way of the water in a sewer, among what a room holds. */
export const BLOCKAGE = 'sewer-blockage';
export function buildScenePlan(input: ScenePlanInput): ScenePlan {
  if (input.layout) return arrangedPlan(input, input.layout);
  const { kit, place, room, bounds, flights = [], stations, fixtures, owned = [], banners = [], stockRatio } = input;
  const portals = [
    ...input.portals.filter((p) => p.kind !== 'stairs'),
    // The way to the stairs stays clear too.
    ...flights.map((f) => ({ id: f.portalId, kind: 'stairs' as const, ...approachOf(f) })),
  ];
  const templateKind = resolveRoomTemplateKind(place, room);
  /** Nobody has looked after it for months. */
  const derelict = place.tags.includes('derelict');
  const theme = derelict ? derelictTheme(roomTheme(templateKind, kit)) : roomTheme(templateKind, kit);
  const colors = {
    ...propColorsFor(templateKind, kit),
    ...(derelict ? { trim: theme.trimHex, picked: true } : {}),
    ...(stockRatio !== undefined ? { stockRatio } : {}),
  };
  const below = templateKind === 'cellar' || templateKind === 'dungeon';
  /** Rooms with nothing in them but what they are for. */
  const special =
    templateKind === 'smithy' ||
    templateKind === 'hall' ||
    templateKind === 'chapel' ||
    templateKind === 'stable' ||
    below ||
    templateKind === 'loft' ||
    room.kind === 'helm';
  const seed = hashText(`${place.id}:${room.id}`);
  const rnd = seededRandom(seed);
  const { minX, maxX, minZ, maxZ } = bounds;
  const W = maxX - minX;
  const D = maxZ - minZ;
  const props: PlacedProp[] = [];

  const arch = input.architecture;
  const wallH = arch ? Math.max(2.05, Math.min(4.8, arch.storeyHeightM - 0.05)) : WALL_HEIGHT;
  const hScale = arch ? propHorizontalScale(arch) : 1;
  const make = (
    kind: PropKind,
    x: number,
    z: number,
    w: number,
    d: number,
    o: Partial<Pick<PlacedProp, 'y' | 'turns' | 'solid' | 'wall' | 'stationId' | 'portalId'>> & { flag?: PropColors['flag'] } = {},
  ): PlacedProp => {
    const turns = o.turns ?? 0;
    const sw = arch ? w * hScale : w;
    const sd = arch ? d * hScale : d;
    const vScale = arch ? propVerticalScale(kind, arch) : 1;
    const raw = scalePropParts(buildProp(kind, sw, sd, o.flag ? { ...colors, flag: o.flag } : colors, seed + props.length * 131), 1, vScale, 1);
    const parts = turnParts(raw, turns);
    const swap = turns % 2 !== 0;
    return {
      id: `${kind}:${props.length}`,
      kind,
      x,
      y: o.y !== undefined ? (arch && o.wall ? o.y * (wallH / WALL_HEIGHT) : o.y) : 0,
      z,
      w: swap ? sd : sw,
      d: swap ? sw : sd,
      h: partsHeight(parts),
      turns,
      parts,
      look: props.length % 1000,
      solid: o.solid ?? true,
      ...(o.wall ? { wall: o.wall } : {}),
      ...(o.stationId ? { stationId: o.stationId } : {}),
      ...(o.portalId ? { portalId: o.portalId } : {}),
    };
  };
  const add = (...args: Parameters<typeof make>) => {
    const p = make(...args);
    props.push(p);
    return p;
  };

  // Doors sit on the wall nearest their trigger.
  const doors: { x: number; z: number; wall: NonNullable<PlacedProp['wall']> }[] = [];
  for (const p of portals) {
    if (p.kind === 'stairs') continue;
    const gaps = [
      { wall: 'back' as const, d: p.z - minZ },
      { wall: 'left' as const, d: p.x - minX },
      { wall: 'right' as const, d: maxX - p.x },
      { wall: 'front' as const, d: maxZ - p.z },
    ].sort((a, b) => a.d - b.d);
    const wall = gaps[0]!.wall;
    const x = wall === 'left' ? minX : wall === 'right' ? maxX : Math.max(minX + 0.6, Math.min(maxX - 0.6, p.x));
    const z = wall === 'back' ? minZ : wall === 'front' ? maxZ : Math.max(minZ + 0.6, Math.min(maxZ - 0.6, p.z));
    doors.push({ x, z, wall });
    const [way, out] = ({ cave: ['cave-opening', 'cave-exit'], sewer: ['sewer-arch', 'sewer-ladder'] } as Partial<Record<string, [PropKind, PropKind]>>)[templateKind] ?? ['door', 'door']; // prettier-ignore
    const kind: PropKind = p.kind === 'exit' ? out : way;
    add(kind, x, z, kind === 'door' ? 0.92 : kind === 'sewer-ladder' ? 0.62 : 1.5, kind === 'door' ? 0.1 : 0.24, {
      turns: { back: 0, left: 1, front: 2, right: 3 }[wall],
      solid: false,
      wall,
      portalId: p.id,
    });
  }

  // Keep a walkway from the middle of the room to every door.
  const inWalkway = (p: PlacedProp) =>
    portals.some((t) => {
      for (let i = 0; i <= 10; i++) {
        const k = i / 10;
        if (overlap(p.x, p.z, p.w, p.d, t.x * k, (minZ + D * 0.56) * (1 - k) + t.z * k, 0.76, 0.76)) return true;
      }
      return false;
    });
  const overlapsZ = (p: PlacedProp, f: Flight) => p.z + p.d / 2 > f.zTop - 0.6 && p.z - p.d / 2 < f.zFoot + 0.6;
  const clear = (p: PlacedProp, ownStation?: string, walkways = true) => {
    if (p.x - p.w / 2 < minX - 0.01 || p.x + p.w / 2 > maxX + 0.01 || p.z - p.d / 2 < minZ - 0.01 || p.z + p.d / 2 > maxZ + 0.01) return false;
    if (portals.some((t) => overlap(p.x, p.z, p.w, p.d, t.x, t.z, 0.9, 0.9))) return false;
    if (doors.some((t) => overlap(p.x, p.z, p.w, p.d, t.x, t.z, 1.1, 1.1))) return false;
    if (walkways && p.solid && inWalkway(p)) return false;
    // Nothing tall beside the stairs, where it would hide whoever is on them.
    if (p.h > 1.3 && flights.some((f) => (f.side === 'left' ? p.x - p.w / 2 - minX : maxX - p.x - p.w / 2) < 1.3 && overlapsZ(p, f))) return false;
    if (stations.some((s) => s.id !== ownStation && overlap(p.x, p.z, p.w, p.d, s.x, s.z, 0.7, 0.7))) return false;
    return !props.some((q) => !q.wall && q.y === 0 && overlap(p.x, p.z, p.w, p.d, q.x, q.z, q.w, q.d, 0.02));
  };
  /** Place only where it fits. */
  const fit = (...args: Parameters<typeof make>) => {
    const p = make(...args);
    if (!clear(p)) return null;
    props.push(p);
    return p;
  };

  /** Place it as near to a spot as the room allows. */
  const fitNear = (kind: PropKind, x: number, z: number, w: number, d: number, o?: Parameters<typeof make>[5]): PlacedProp | null => {
    let best: PlacedProp | null = null;
    let least = Infinity;
    for (let pz = minZ + d / 2 + 0.3; pz <= maxZ - d / 2 - 0.1; pz += 0.2)
      for (let px = minX + w / 2 + 0.3; px <= maxX - w / 2 - 0.3; px += 0.2) {
        const far = Math.hypot(px - x, pz - z);
        if (far >= least) continue;
        const p = make(kind, px, pz, w, d, o);
        if (clear(p, o?.stationId)) [best, least] = [p, far];
      }
    if (best) props.push(best);
    return best;
  };

  /** Cells along the back wall, as many as the doors and the stairs leave room for, with one of them for you. */
  let cells: Cell[] | undefined;
  const lockUp = (): boolean => {
    const rows = Array.from({ length: cellsIn(W - 0.1) }, (_, i) => cellsIn(W - 0.1) - i).flatMap((n) =>
      [Math.min(3.1, (W - 0.1) / n), 2.7, 2.4, 2.05].filter((wide) => wide * n <= W - 0.09).map((wide) => ({ n, w: wide * n })),
    );
    // From one side wall or the other, so that a row does not begin in the middle of the floor. Between two doors it has to.
    const ends = rows.flatMap(({ n, w }) => [maxX - 0.05 - w / 2, minX + 0.05 + w / 2].map((x) => ({ n, w, x })));
    const between = rows.flatMap(({ n, w }) => [0, 0.4, -0.4, 0.8, -0.8].map((o) => ({ n, w, x: (minX + maxX) / 2 + o })));
    for (const { n, w, x } of [...ends, ...between]) {
      const z = minZ + CELL_D / 2 + 0.05;
      const made = cellRow(w, n).map((p) => ({ id: p.id, prop: make(p.shape, x + p.x, z + p.z, p.w, p.d, { turns: p.turns ?? 0 }) }));
      if (!made.every(({ prop }) => clear(prop))) continue;
      for (const { prop } of made) props.push({ ...prop, id: `${prop.kind}:${props.length}` });
      const mid = (minX + maxX) / 2;
      const off = (c: Cell) => Math.abs((c.minX + c.maxX) / 2 - mid);
      cells = cellsAmong(
        made.map(({ id, prop: q }) => ({ id, minX: q.x - q.w / 2, maxX: q.x + q.w / 2, minZ: q.z - q.d / 2, maxZ: q.z + q.d / 2 })),
      ).sort((a, b) => off(a) - off(b));
      return true;
    }
    return false;
  };

  const kitchen = templateKind === 'kitchen';
  const court = templateKind === 'hall' && !!room.tags?.includes('court');
  const locked = templateKind === 'dungeon';
  const seat = stations.find((s) => s.furnitureType === 'couch');
  const rest = stations.find((s) => s.furnitureType === 'bed');
  for (const f of theme.bare || special ? [] : fixtures) {
    if (kitchen && f.type === 'cabinet') continue; // part of the counter run below
    if (locked && f.type === 'cabinet') continue;
    if (f.type === 'sofa') add('sofa', f.x, f.z, f.w, f.d, { stationId: seat?.id });
    else if (f.type === 'bed') add('bed', f.x, f.z, f.w, f.d, { stationId: rest?.id });
    else if (f.type === 'plant') {
      if (!kitchen && templateKind !== 'bathroom') add('plant', f.x, f.z, f.w, f.d);
    } else add('cabinet', f.x, f.z, f.w, f.d);
  }

  if (room.tags?.includes('roof')) fitNear('ladder', minX + W * 0.62, minZ + 0.5, 0.56, 0.3);

  const backZ = (d: number) => minZ + d / 2 + 0.03;
  if (locked) for (const f of [0.18, 0.82]) add('lantern', minX + W * f, minZ, 0.24, 0.3, { y: 1.45, solid: false, wall: 'back' });

  // Interactive furniture. The station marks where you stand or sit; the furniture goes beside that spot.
  const tablesLast = [...stations].sort((a, b) => Number(a.furnitureType.endsWith('-table')) - Number(b.furnitureType.endsWith('-table')));
  for (const s of tablesLast) {
    if (props.some((p) => p.stationId === s.id)) continue;
    const o = { stationId: s.id };
    switch (s.furnitureType) {
      case 'stove':
        add('stove', s.x, backZ(0.64), 0.66, 0.64, o);
        break;
      case 'fridge': {
        const existing = props.find((p) => p.kind === 'fridge' && !p.stationId);
        if (existing) existing.stationId = s.id;
        else fitNear('fridge', s.x, backZ(0.68), 0.78, 0.68, o);
        break;
      }
      case 'sink':
        if (templateKind === 'bathroom') {
          add('vanity', s.x, backZ(0.5), 1.1, 0.5, o);
          add('mirror', s.x, minZ, 0.8, 0.05, { y: 1.15, solid: false, wall: 'back' });
        } else add('sink', s.x, backZ(0.64), 0.86, 0.64, o);
        break;
      case 'counter': {
        const kind = templateKind === 'bar' ? 'bar-counter' : templateKind === 'cafe' ? 'cafe-counter' : 'shop-counter';
        const cz = Math.max(minZ + 1.05, s.z - 0.72);
        const existing = props.find((p) => p.kind === kind && Math.abs(p.z - cz) < 0.8);
        if (existing) add(kind, s.x, existing.z, 0.36, 0.3, { ...o, y: existing.h, solid: false });
        else add(kind, s.x, cz, Math.min(2.9, W * 0.5), 0.62, o);
        break;
      }
      case 'desk':
        if (templateKind === 'clinic') add('exam-bed', s.x + 1.1, Math.max(minZ + 1.05, s.z - 0.3), 0.75, 1.9, o);
        else {
          fitNear('desk', s.x, Math.max(minZ + 0.36, s.z - 0.66), 1.3, 0.62, o);
          if (s.posture === 'sit') add('chair', s.x, s.z, 0.44, 0.44, { turns: 2, solid: false });
        }
        break;
      case 'game-table':
      case 'card-table': {
        const size = s.furnitureType === 'card-table' ? 1.05 : 0.8;
        // Beside the seat, on whichever side has room: toward the nearer side wall first.
        const out = Math.sign(s.x) || 1;
        const reach = 0.36 + 0.3;
        const options = [
          { dx: out * (reach + size / 2 - 0.36), dz: 0, turns: out > 0 ? 1 : 3 },
          { dx: 0, dz: -reach, turns: 2 },
          { dx: 0, dz: reach, turns: 0 },
          { dx: -out * (reach + size / 2 - 0.36), dz: 0, turns: out > 0 ? 3 : 1 },
        ];
        const fits = (walkways: boolean) =>
          options.find((q) => clear(make(s.furnitureType as PropKind, s.x + q.dx, s.z + q.dz, size, 0.72, o), s.id, walkways));
        const pick = fits(true) ?? fits(false) ?? options[1]!;
        const table = add(s.furnitureType, s.x + pick.dx, s.z + pick.dz, size, 0.72, o);
        add('chair', s.x, s.z, 0.42, 0.42, { turns: pick.turns, solid: false });
        fit('chair', table.x + pick.dx * 0.98, table.z + pick.dz * 0.98, 0.42, 0.42, { turns: (pick.turns + 2) % 4, solid: false });
        break;
      }
      case 'console':
        add('console', s.x, Math.max(minZ + 0.5, s.z - 0.8), Math.min(2.6, W * 0.6), 0.8, o);
        for (const x of [s.x, s.x + 1.1]) add('chair', x, s.z, 0.5, 0.5, { turns: 2, solid: false });
        break;
      case 'mat':
        add('mat', s.x, s.z, 1.8, 0.8, { ...o, solid: false });
        break;
      case 'couch':
        if (theme.bare) {
          add(templateKind === 'sewer' ? 'sewer-ledge' : 'flat-rock', s.x, s.z - 0.1, 1.2, 0.75, { ...o, solid: false });
          break;
        }
        if (kit === 'primitive') {
          add('stool', s.x, s.z - 0.1, 0.42, 0.42, { ...o, solid: false });
          break;
        }
        if (below) for (const f of [0.32, 0.68]) add('lantern', minX + W * f, minZ, 0.24, 0.3, { y: 1.45, solid: false, wall: 'back' });
        if (templateKind === 'loft')
          for (const f of [0.12, 0.5, 0.9]) add('arrow-slit', minX + W * f, minZ, 0.5, 0.05, { y: 1.05, solid: false, wall: 'back' });
        if (special) {
          add('bench', s.x, s.z - 0.1, 1.5, 0.45, { ...o, solid: false });
          break;
        }
        add(theme.isOutdoor ? 'bench' : 'armchair', s.x, s.z - 0.1, theme.isOutdoor ? 1.6 : 0.95, theme.isOutdoor ? 0.5 : 0.85, {
          ...o,
          solid: false,
        });
        break;
      case 'bed':
        add(kit === 'primitive' ? 'straw-bed' : 'bed', s.x, minZ + 1.05, 1.5, kit === 'primitive' ? 0.85 : 2, { ...o, solid: false });
        break;
    }
  }

  // What people designed themselves goes in next, at its real size, while there is room: the rest of the room fits in round it.
  const noRoom: Unplaced[] = [];
  const designed = owned.flatMap(({ def }) => (def?.design ? [drawDesign(def.design, input.book, kit)] : [])).sort((a, b) => b.w * b.d - a.w * a.d);
  for (const drawn of designed) {
    const usual = standsInFor(drawn);
    const old = usual ? props.findIndex((p) => p.kind === usual && !p.wall) : -1;
    const was = old >= 0 ? props[old]! : undefined;
    if (was) props.splice(old, 1);
    const piece = placeDesign(drawn, 0, 0, 0);
    const as = (b: FloorBox, h: number): PlacedProp => ({
      ...piece,
      x: (b.minX + b.maxX) / 2,
      z: (b.minZ + b.maxZ) / 2,
      w: b.maxX - b.minX,
      d: b.maxZ - b.minZ,
      h,
    });
    const floor = { minX, maxX, minZ, maxZ, free: (b: FloorBox, h: number) => clear(as(b, h), was?.stationId, false) };
    const fronts = props.flatMap(frontsOf);
    const at =
      standDesign({ ...floor, passable: (b, h) => clear(as(b, h), was?.stationId) }, drawn, was, fronts) ?? standDesign(floor, drawn, was, fronts);
    if (at) props.push({ ...placeDesign(drawn, at.x, at.z, at.turns), ...(was?.stationId ? { stationId: was.stationId } : {}) });
    else {
      noRoom.push(unplaced(drawn));
      if (was) props.splice(old, 0, was);
    }
  }

  // Signature furniture for each kind of room.
  const back = (kind: PropKind, frac: number, w: number, d: number) => fit(kind, minX + W * frac, backZ(d), w, d);
  const side = (kind: PropKind, which: 'left' | 'right', frac: number, w: number, d: number) =>
    fit(kind, which === 'left' ? minX + d / 2 + 0.03 : maxX - d / 2 - 0.03, minZ + D * frac, w, d, { turns: which === 'left' ? 1 : 3 });
  const seating = (n: number) => {
    const spots: [number, number][] = [
      [0.8, 0.5],
      [0.22, 0.72],
      [0.8, 0.8],
      [0.5, 0.74],
      [0.2, 0.45],
    ];
    for (const [fx, fz] of spots.slice(0, n)) {
      const x = minX + W * fx;
      const z = minZ + D * fz;
      if (fit('table', x, z, 0.72, 0.72)) {
        fit('chair', x - 0.62, z, 0.42, 0.42, { turns: 1, solid: false });
        fit('chair', x + 0.62, z, 0.42, 0.42, { turns: 3, solid: false });
      }
    }
  };
  // Somewhere to eat, play or put things down.
  const homely = templateKind === 'living' && room.kind !== 'helm' && (place.kind === 'home' || place.tags.includes('home'));
  const starterTable = () => {
    for (const [fx, fz] of [
      [0.8, 0.46],
      [0.2, 0.46],
      [0.82, 0.62],
      [0.18, 0.66],
      [0.78, 0.78],
      [0.24, 0.8],
    ] as const) {
      // prettier-ignore
      const t = fit('table', minX + W * fx, minZ + D * fz, 0.8, 0.8);
      if (!t) continue;
      // Front and back, or at the sides where that's where the room is.
      const ends = [-1, 1].filter((out) => fit('chair', t.x, t.z + out * 0.64, 0.42, 0.42, { turns: out > 0 ? 2 : 0, solid: false }));
      if (ends.length < 2) for (const out of [-1, 1]) fit('chair', t.x + out * 0.64, t.z, 0.42, 0.42, { turns: out > 0 ? 3 : 1, solid: false });
      return;
    }
  };
  const k = room.kind;
  const furnishKit = () => {
    if (templateKind === 'smithy') {
      side('forge', 'left', 0.42, 1.5, 1) ?? back('forge', 0.24, 1.5, 0.9);
      fit('anvil', minX + W * 0.4, minZ + D * 0.52, 0.9, 0.5);
      side('barrels', 'right', 0.62, 1.1, 0.7);
      add('tool-wall', minX + W * 0.8, minZ + 0.03, 1.5, 0.08, { solid: false, wall: 'back' });
      side('wood-pile', 'left', 0.84, 1.1, 0.5);
    } else if (templateKind === 'hall') {
      back('high-seat', 0.5, 1.5, 1.1);
      for (const [fx, fz] of [
        [0.72, 0.5],
        [0.72, 0.86],
        [0.3, 0.86],
      ] as const) {
        const t = fitNear('long-table', minX + W * fx, minZ + D * fz, 1.7, 0.66);
        if (t) for (const out of [-1, 1]) fit('bench', t.x, t.z + out * 0.58, 1.6, 0.32, { solid: false });
      }
      side('tv', 'left', 0.36, 1.6, 0.5);
    } else if (templateKind === 'chapel') {
      back('altar', 0.5, 1.6, 0.7);
      for (const f of [0.14, 0.86]) back('floor-lamp', f, 0.34, 0.34);
      for (const fz of [0.48, 0.66, 0.84]) for (const f of [0.25, 0.75]) fit('pew', minX + W * f, minZ + D * fz, W * 0.32, 0.5, { solid: false });
    } else if (templateKind === 'stable') {
      const n = Math.max(2, Math.floor(W / 1.8));
      for (let i = 0; i < n; i++) back('stall', (i + 0.5) / n, W / n - 0.12, 1.7);
      side('hay', 'left', 0.76, 1.4, 1);
      side('barrels', 'right', 0.74, 1, 0.66);
      fit('hay', minX + W * 0.72, minZ + D * 0.84, 1, 0.7);
    } else if (templateKind === 'bar') {
      side('tv', 'left', 0.5, 1.5, 0.5);
      side('barrels', 'right', 0.86, 1.1, 0.7);
    } else if (place.kind === 'mill') side('sacks', 'left', 0.7, 1.2, 0.8) ?? back('sacks', 0.5, 1.2, 0.8);
  };
  if (kitchen) {
    if (!props.some((p) => p.kind === 'fridge')) fit('fridge', maxX - 0.42, backZ(0.7), 0.76, 0.7);
    // Fill every free stretch of the back wall with cupboards.
    const taken = props.filter((p) => p.y === 0 && !p.wall && p.z - p.d / 2 < minZ + 0.2).map((p) => [p.x - p.w / 2, p.x + p.w / 2] as const);
    let x = minX + 0.02;
    for (const [a, b] of [...taken.sort((p, q) => p[0] - q[0]), [maxX - 0.02, maxX] as const]) {
      if (a - x > 0.35) fit('kitchen-unit', (x + a) / 2, backZ(0.62), a - x - 0.02, 0.62);
      x = Math.max(x, b);
    }
  } else if (k === 'helm') {
    side('cabinet', 'left', 0.7, 1.1, 0.42);
    side('locker', 'right', 0.66, 1.2, 0.45);
  } else if (templateKind === 'living') {
    if (kit === 'primitive') {
      fitNear('brazier-lit', minX + W * 0.5, minZ + D * 0.52, 0.72, 0.72) ?? add('brazier-lit', minX + W * 0.5, minZ + D * 0.52, 0.72, 0.72);
      back('barrels', 0.2, 0.9, 0.6);
      back('crates', 0.8, 0.9, 0.6);
      fit('stool', minX + W * 0.34, minZ + D * 0.62, 0.4, 0.4, { solid: false });
      fit('stool', minX + W * 0.66, minZ + D * 0.62, 0.4, 0.4, { solid: false });
    } else {
      side('tv', 'left', 0.42, 1.4, 0.4);
      back('bookcase', 0.72, 1.1, 0.32) ?? back('bookcase', 0.8, 0.8, 0.32);
      back('floor-lamp', 0.17, 0.3, 0.3);
      fit('coffee-table', minX + W * 0.5, minZ + D * 0.62, 1, 0.55);
      if (homely) starterTable();
    }
  } else if (templateKind === 'bedroom') {
    if (kit === 'primitive') {
      fit('straw-bed', minX + W * 0.34, backZ(0.85), 1.6, 0.85);
      back('barrels', 0.78, 0.9, 0.6);
      fit('brazier-lit', minX + W * 0.65, minZ + D * 0.64, 0.6, 0.6);
    } else {
      const bed = props.find((p) => p.kind === 'bed');
      if (bed) fit('nightstand', bed.x - bed.w / 2 - 0.3, backZ(0.4), 0.44, 0.4);
      back('wardrobe', 0.34, 1.2, 0.56) ?? side('wardrobe', 'left', 0.62, 1.2, 0.56);
      back('bookcase', 0.5, 0.8, 0.32);
    }
  } else if (templateKind === 'bathroom') {
    if (kit === 'primitive') {
      side('bath', 'left', 0.5, 1.4, 0.72);
      back('barrels', 0.78, 0.8, 0.6);
    } else if (k === 'locker') {
      back('locker', 0.72, 1.9, 0.45);
      side('locker', 'right', 0.6, 1.5, 0.45);
      fit('bench', minX + W * 0.5, minZ + D * 0.6, 1.5, 0.45);
    } else {
      back('toilet', 0.52, 0.42, 0.62);
      back('shower', 0.84, 0.95, 0.95);
      side('bath', 'left', 0.66, 1.65, 0.75);
    }
  } else if (templateKind === 'cafe' || templateKind === 'bar') {
    back(templateKind === 'bar' ? 'bookcase' : 'goods-shelf', 0.5, 1.6, 0.34);
    if (templateKind === 'bar') {
      const c = props.find((p) => p.kind === 'bar-counter');
      if (c) for (const dx of [-1, 1]) fit('stool', c.x + dx, c.z + 0.62, 0.36, 0.36, { solid: false });
    }
    seating(5);
  } else if (templateKind === 'gym') {
    back('weights', 0.26, 1.7, 0.5);
    for (const f of [0.6, 0.78]) fit('treadmill', minX + W * f, minZ + 1.05, 0.74, 1.6);
    side('bench', 'left', 0.72, 1.3, 0.45);
  } else if (templateKind === 'dojo') {
    back('weights', 0.2, 1.3, 0.45);
    back('cabinet', 0.8, 1.2, 0.4);
    fit('mat', 0, minZ + D * 0.55, W * 0.62, D * 0.45, { solid: false });
  } else if (templateKind === 'clinic') {
    if (!props.some((p) => p.kind === 'exam-bed')) fit('exam-bed', W * 0.16, minZ + 1.5, 0.75, 1.9);
    back('cabinet', 0.28, 1.2, 0.42);
    side('chair', 'left', 0.55, 0.48, 0.48);
    side('chair', 'left', 0.72, 0.48, 0.48);
  } else if (templateKind === 'office') {
    for (const [fx, fz] of [
      [0.27, 0.36],
      [0.7, 0.36],
      [0.27, 0.72],
      [0.7, 0.72],
    ] as const) {
      const desk = fit('desk', minX + W * fx, minZ + D * fz, 1.3, 0.62);
      if (desk) fit('chair', desk.x, desk.z + 0.55, 0.44, 0.44, { turns: 2, solid: false });
    }
    back('cabinet', 0.5, 1.1, 0.42);
    back('bookcase', 0.8, 1, 0.32);
  } else if (templateKind === 'library' || templateKind === 'study') {
    for (const f of [0.14, 0.34, 0.54, 0.74, 0.88]) back('bookcase', f, W * 0.18, 0.34);
    side('bookcase', 'right', 0.66, 1.3, 0.34);
    side('bookcase', 'left', 0.66, 1.3, 0.34);
    fit('armchair', minX + W * 0.76, minZ + D * 0.74, 0.9, 0.85, { turns: 3 });
  } else if (templateKind === 'store') {
    const kind: PropKind =
      place.kind === 'clothes-shop' || k === 'fitting'
        ? 'clothes-rack'
        : k === 'laundry'
          ? 'washer'
          : k === 'warehouse'
            ? 'pallet-rack'
            : 'goods-shelf';
    back(kind, 0.18, 1.5, 0.42);
    back(kind, 0.82, 1.5, 0.42);
    side('pallet-rack', 'right', 0.36, 1.4, 0.62);
    for (const [fx, fz] of [
      [0.24, 0.56],
      [0.76, 0.56],
      [0.24, 0.8],
      [0.76, 0.8],
    ] as const)
      fit(kind, minX + W * fx, minZ + D * fz, 1.5, 0.5);
  }
  if (templateKind === 'dungeon') {
    if (!lockUp()) {
      fit('straw-bed', minX + W * 0.2, backZ(0.75), 1.7, 0.75) ?? back('straw-bed', 0.3, 1.5, 0.7);
      for (const f of [0.2, 0.74]) fitNear('cell-bars', minX + W * f, minZ + D * 0.44, Math.min(1.8, W * 0.3), 0.1);
    }
    if (!['sci-fi', 'station', 'modern'].includes(kit ?? 'modern')) back('barrels', 0.88, 0.9, 0.6);
  } else if (templateKind === 'cellar' && k === 'crypt') {
    for (const [fx, fz] of [
      [0.24, 0.3],
      [0.72, 0.3],
      [0.24, 0.7],
    ] as const)
      fitNear('tomb', minX + W * fx, minZ + D * fz, 1.7, 0.72);
  } else if (templateKind === 'cellar') {
    const cask: PropKind = kit === 'medieval' ? 'barrels' : 'kegs';
    for (const f of [0.18, 0.46, 0.74]) back(cask, f, 1.2, 0.7);
    fitNear('chest', minX + W * 0.2, minZ + D * 0.66, 0.9, 0.5);
    side('crates', 'right', 0.36, 1.1, 0.7) ?? side('crates', 'left', 0.36, 1.1, 0.7);
  } else if (templateKind === 'loft') {
    if (/ring|bell/i.test(room.name)) fitNear('bell-ropes', minX + W * 0.5, minZ + D * 0.5, 1.4, 0.5);
    back('chest', 0.24, 0.9, 0.5);
    back('barrels', 0.78, 1, 0.64);
  }
  if (court) {
    // Whoever decides at the back, those it is about in front of them, and benches for everybody else.
    fit('armchair', minX + W * 0.5, backZ(0.8) + 0.1, 0.9, 0.8);
    fit('long-table', minX + W * 0.5, minZ + 1.5, Math.min(3, W * 0.36), 0.75);
    for (const f of [0.24, 0.76]) {
      const t = fit('table', minX + W * f, minZ + D * 0.52, 1.3, 0.66);
      if (t) fit('chair', t.x, t.z + 0.6, 0.44, 0.44, { turns: 2, solid: false });
    }
    for (const fz of [0.78, 0.92]) for (const f of [0.24, 0.76]) fit('bench', minX + W * f, minZ + D * fz, Math.min(2.2, W * 0.3), 0.36);
    back('bookcase', 0.12, 1.2, 0.34);
    back('bookcase', 0.88, 1.2, 0.34);
  }
  if (kit === 'medieval' && !court) furnishKit();
  if (place.kind === 'laundrette') for (const f of [0.2, 0.55, 0.85]) back('washer', f, 1.4, 0.6);
  if (place.kind === 'warehouse' || k === 'warehouse' || k === 'workshop') {
    back('pallet-rack', 0.2, 1.6, 0.8);
    back('pallet-rack', 0.8, 1.6, 0.8);
    side('crates', 'left', 0.6, 1.2, 0.8);
  }

  if (templateKind === 'sewer') {
    const has = (f: string) => !!room.tags?.includes(f);
    // The channel runs through every one of them, low down along the back, and the walkway beside it.
    const deep = has('overflow') ? D * 0.46 : Math.min(1.5, D * 0.3);
    const mid = minZ + 0.7 + deep / 2;
    add('sewer-channel', 0, mid, W, deep, { solid: false });
    const flow = sewerFlowOf(room);
    const flowTurns = flow === 'east' ? 0 : flow === 'south' ? 1 : flow === 'west' ? 2 : 3;
    add('sewer-flow-arrow', 0, mid, 0.9, 0.28, { y: 0.032, turns: flowTurns, solid: false });
    if (owned.some((o) => o.slot === BLOCKAGE)) add('sewer-blockage', minX + W * 0.4, mid, Math.min(2, W * 0.4), deep * 0.9);
    const clearOf = (x: number, by: number) => !doors.some((t) => t.wall === 'back' && Math.abs(t.x - x) < by);
    // Connected building lateral pipes visibly entering the brick tunnel wall above the channel.
    for (const tag of room.tags ?? []) {
      const lat = parseLateralTag(tag);
      if (!lat) continue;
      const lx = Math.max(minX + 0.75, Math.min(maxX - 0.75, minX + W * lat.along));
      if (!clearOf(lx, 0.8)) continue;
      const isBlocked = owned.some((o) => o.slot === `sewer-lateral-blocked:${lat.placeId}`);
      add(isBlocked ? 'sewer-lateral-blocked' : 'sewer-lateral', lx, minZ + 0.22, isBlocked ? 0.64 : 0.46, isBlocked ? 0.48 : 0.36, {
        y: 0.72,
        solid: false,
        wall: 'back',
        stationId: `lateral:${lat.placeId}`,
      });
    }
    if (has('pipes') || has('tunnel'))
      for (const f of has('pipes') ? [0.17, 0.5, 0.83] : [0.24]) {
        const x = minX + W * f;
        if (clearOf(x, W / 6 + 0.8)) add('sewer-pipes', x, minZ + 0.18, W / 3.02, 0.3, { solid: false, wall: 'back' });
      }
    for (const f of [0.3, 0.72]) {
      const x = minX + W * f;
      if (clearOf(x, 1)) add('sewer-lamp', x, minZ + 0.06, 0.26, 0.16, { y: 2, solid: false, wall: 'back' });
    }
    if (has('overflow')) for (const [fx, fz] of [[0.14, 0.8], [0.86, 0.82]] as const) fit('barrels', minX + W * fx, minZ + D * fz, 0.8, 0.6); // prettier-ignore
  }
  // Connected indoor water supply headers (cold/hot copper), combi-boiler, and drain-backup marker.
  if (
    kit !== 'medieval' &&
    kit !== 'primitive' &&
    !place.tags.includes('no-pipes') &&
    (templateKind === 'kitchen' || templateKind === 'bathroom' || room.kind === 'laundry')
  ) {
    const runW = Math.min(2.6, Math.max(1.4, W * 0.52));
    const px = Math.max(minX + runW / 2 + 0.2, Math.min(maxX - runW / 2 - 0.2, 0));
    add('pipe-run', px, minZ + 0.08, runW, 0.14, { y: 0.96, solid: false, wall: 'back' });
    const hasKitchen = !!place.rooms?.some((r) => r.kind === 'kitchen');
    if (templateKind === 'kitchen' || (templateKind === 'bathroom' && !hasKitchen)) {
      const bx = [0.2, 0.8, 0.5]
        .map((f) => minX + W * f)
        .find(
          (x) =>
            !doors.some((t) => t.wall === 'back' && Math.abs(t.x - x) < 0.9) && !props.some((p) => p.kind === 'mirror' && Math.abs(p.x - x) < 0.8),
        );
      if (bx !== undefined) {
        const boiler = add('water-boiler', bx, minZ + 0.18, 0.54, 0.34, { y: 1.26, solid: false, wall: 'back' });
        if (owned.some((o) => o.slot === 'boiler-cold')) {
          boiler.parts = boiler.parts.map((pt) => (pt.glow ? { ...pt, glow: false, c: '#50575e' } : pt));
        }
      }
    }
    if (owned.some((o) => o.slot === 'drain-backup')) {
      const target = props.find((p) => p.kind === 'sink' || p.kind === 'vanity' || p.kind === 'shower');
      add('drain-backup', target ? target.x : 0, target ? Math.min(maxZ - 0.6, target.z + target.d / 2 + 0.45) : minZ + 1.2, 1.05, 0.72, {
        solid: false,
      });
    }
  }
  // Indoor climate fixtures: fireplaces/woodstoves/braziers, radiators, air ducts, thermostats, space heaters, window AC & env panels.
  if (templateKind !== 'sewer' && templateKind !== 'cave' && templateKind !== 'outdoors' && templateKind !== 'stable') {
    const hasTag = (slot: string) => owned.some((o) => o.slot === slot);
    const fireLit = hasTag('climate:fire-lit');
    const clearWallX = (pref: number[], pad: number, checkFloor = true) =>
      pref
        .map((f) => minX + W * f)
        .find(
          (x) =>
            x - pad * 0.6 >= minX &&
            x + pad * 0.6 <= maxX &&
            !doors.some((t) => t.wall === 'back' && Math.abs(t.x - x) < pad) &&
            !props.some(
              (p) =>
                (p.kind === 'mirror' ||
                  p.kind === 'water-boiler' ||
                  p.kind === 'bookcase' ||
                  (checkFloor && p.y < 1.2 && p.z - p.d / 2 < minZ + 0.85)) &&
                Math.abs(p.x - x) < p.w / 2 + pad * 0.55,
            ),
        );
    const clearSideZ = (wall: 'left' | 'right', pref: number[], pad: number) =>
      pref
        .map((f) => minZ + D * f)
        .find(
          (z) =>
            z - pad * 0.6 >= minZ &&
            z + pad * 0.6 <= maxZ &&
            !doors.some((t) => t.wall === wall && Math.abs(t.z - z) < pad) &&
            !props.some((p) => {
              const near = wall === 'left' ? p.x - p.w / 2 < minX + 0.85 : p.x + p.w / 2 > maxX - 0.85;
              return near && p.y < 1.4 && Math.abs(p.z - z) < p.d / 2 + pad * 0.55;
            }),
        );
    const isSciFi = kit === 'sci-fi' || kit === 'station';
    const isMedieval = kit === 'medieval';
    const isPrimitive = kit === 'primitive';
    const isRuined = kit === 'ruined';
    const wantHearth =
      !isSciFi &&
      !isPrimitive &&
      ((templateKind === 'living' && (place.kind === 'home' || isMedieval || isRuined)) ||
        templateKind === 'hall' ||
        (templateKind === 'kitchen' && isMedieval) ||
        (templateKind === 'dungeon' && isMedieval));
    if (wantHearth) {
      const hKind: PropKind =
        templateKind === 'dungeon'
          ? fireLit
            ? 'brazier-lit'
            : 'brazier'
          : isRuined
            ? fireLit
              ? 'woodstove-lit'
              : 'woodstove'
            : fireLit
              ? 'fireplace-lit'
              : 'fireplace';
      const [hw, hd] = hKind.startsWith('woodstove') ? [0.68, 0.62] : hKind.startsWith('brazier') ? [0.58, 0.58] : [1.35, 0.56];
      const hx = hKind.startsWith('woodstove')
        ? clearWallX([0.65, 0.22, 0.78, 0.36, 0.64, 0.5, 0.14, 0.86], hw * 0.65)
        : clearWallX([0.22, 0.78, 0.36, 0.64, 0.5, 0.14, 0.86], hw * 0.85);
      if (hx !== undefined) {
        add(hKind, hx, minZ + hd / 2 + 0.04, hw, hd, { solid: false, wall: 'back', stationId: 'climate:hearth' });
      } else {
        const lz = clearSideZ('left', [0.55, 0.35, 0.75, 0.25], hw * 0.8);
        const rz = lz === undefined ? clearSideZ('right', [0.55, 0.35, 0.75, 0.25], hw * 0.8) : undefined;
        if (lz !== undefined) add(hKind, minX + hd / 2 + 0.04, lz, hw, hd, { turns: 1, solid: false, wall: 'left', stationId: 'climate:hearth' });
        else if (rz !== undefined)
          add(hKind, maxX - hd / 2 - 0.04, rz, hw, hd, { turns: 3, solid: false, wall: 'right', stationId: 'climate:hearth' });
        else {
          const fx = minX + W * 0.18;
          add(hKind, fx, minZ + hd / 2 + 0.04, hw, hd, { solid: false, wall: 'back', stationId: 'climate:hearth' });
        }
      }
    }
    if (isSciFi) {
      const ex = clearWallX([0.84, 0.16, 0.72, 0.28, 0.5], 0.55);
      if (ex !== undefined) add('env-climate', ex, minZ + 0.07, 0.46, 0.1, { y: 1.15, solid: false, wall: 'back', stationId: 'climate:thermostat' });
      else {
        const rx = minX + W * 0.86;
        add('env-climate', rx, minZ + 0.07, 0.46, 0.1, { y: 1.15, solid: false, wall: 'back', stationId: 'climate:thermostat' });
      }
    } else if (!isMedieval && !isPrimitive && !isRuined && !place.tags.includes('no-pipes')) {
      const rx = clearWallX([0.82, 0.18, 0.72, 0.28, 0.5], 0.7);
      if (rx !== undefined && templateKind !== 'bathroom') {
        add('radiator', rx, minZ + 0.1, Math.min(1.1, W * 0.24), 0.16, { y: 0.14, solid: false, wall: 'back' });
      } else if (templateKind !== 'bathroom') {
        const rz = clearSideZ('right', [0.5, 0.28, 0.72], 0.65);
        const lz = rz === undefined ? clearSideZ('left', [0.72, 0.24, 0.5], 0.65) : undefined;
        if (rz !== undefined) add('radiator', maxX - 0.1, rz, Math.min(1.1, D * 0.24), 0.16, { y: 0.14, turns: 3, solid: false, wall: 'right' });
        else if (lz !== undefined) add('radiator', minX + 0.1, lz, Math.min(1.1, D * 0.24), 0.16, { y: 0.14, turns: 1, solid: false, wall: 'left' });
      }
      const dx = clearWallX([0.62, 0.38, 0.82, 0.18, 0.5], 0.4, false);
      if (dx !== undefined) add('air-duct', dx, minZ + 0.05, 0.52, 0.06, { y: 2.15, solid: false, wall: 'back' });
      if (templateKind === 'living' || templateKind === 'office' || templateKind === 'hall' || templateKind === 'store') {
        const tx = clearWallX([0.86, 0.14, 0.74, 0.26, 0.65], 0.35, false);
        if (tx !== undefined)
          add('thermostat', tx, minZ + 0.05, 0.18, 0.06, { y: 1.38, solid: false, wall: 'back', stationId: 'climate:thermostat' });
      }
      if (hasTag('climate:window-ac')) {
        const wx = clearWallX([0.16, 0.84], 0.55, false);
        if (wx !== undefined) add('window-ac', wx, minZ + 0.2, 0.68, 0.42, { y: 1.25, solid: false, wall: 'back' });
      }
    }
    if (hasTag('climate:space-heater')) {
      fitNear('space-heater-on', minX + W * 0.72, minZ + D * 0.72, 0.42, 0.24) ??
        add('space-heater-on', Math.max(minX + 0.5, maxX - 0.8), Math.min(maxZ - 0.5, minZ + 1.2), 0.42, 0.24, { solid: false });
    }
  }
  if (templateKind === 'cave') {
    // Rough stone all round, but not across a way out.
    for (const [wall, long] of [
      ['back', W],
      ['left', D],
      ['right', D],
    ] as const) {
      const n = Math.floor(long / 1.5);
      for (let i = 0; i < n; i++) {
        const at = ((i + 0.5) / n - 0.5) * long;
        const [x, z] = wall === 'back' ? [at, minZ + 0.12] : [wall === 'left' ? minX + 0.12 : maxX - 0.12, at];
        if (doors.some((t) => t.wall === wall && Math.abs((wall === 'back' ? t.x : t.z) - at) < 1.55)) continue;
        add('cave-wall', x, z, long / n, 0.34, { turns: { back: 0, left: 1, right: 3 }[wall], wall });
      }
    }
    const tags = room.tags ?? [];
    const has = (f: string) => tags.includes(f);
    if (has('cave-pool')) fitNear('cave-pool', minX + W * 0.72, minZ + D * 0.3, 2.1, 1.35) ?? fitNear('cave-pool', 0, minZ, 1.5, 1);
    if (has('old-camp')) fitNear('old-camp', minX + W * 0.68, minZ + D * 0.36, 1.2, 1.2) ?? fitNear('old-camp', 0, minZ, 0.9, 0.9);
    if (has('crystals'))
      for (const [fx, fz, size] of [
        [0.16, 0.2, 1],
        [0.84, 0.24, 1.2],
        [0.5, 0.16, 0.9],
        [0.14, 0.8, 0.8],
        [0.88, 0.78, 0.9],
      ] as const)
        fit('crystals', minX + W * fx, minZ + D * fz, size, size * 0.8);
    if (has('glowcaps'))
      for (const [fx, fz] of [
        [0.2, 0.24],
        [0.76, 0.2],
        [0.86, 0.7],
        [0.48, 0.3],
        [0.14, 0.72],
      ] as const)
        fit('glowcaps', minX + W * fx, minZ + D * fz, 1, 0.8, { solid: false });
    if (has('glow-worms'))
      for (const [fx, fz] of [
        [0.22, 0.24],
        [0.52, 0.14],
        [0.8, 0.3],
      ] as const)
        add('glow-worms', minX + W * fx, minZ + D * fz, 1.6, 0.8, { y: wallH - 0.7, solid: false });
    if (!props.some((p) => p.kind === 'flat-rock'))
      fit('flat-rock', minX + W * 0.72, minZ + D * 0.32, 1.1, 0.7) ?? fit('flat-rock', minX + W * 0.28, minZ + D * 0.32, 1.1, 0.7);
    for (const [fx, fz] of [
      [0.1, 0.44],
      [0.9, 0.5],
      [0.4, 0.12],
      [0.62, 0.12],
      [0.08, 0.88],
    ] as const)
      if (rnd() < 0.75) fit('stalagmite', minX + W * fx, minZ + D * fz, 0.4 + rnd() * 0.25, 0.4);
    if (!has('glow-worms'))
      for (const f of [0.18, 0.44, 0.82]) add('stalactites', minX + W * f, minZ + 0.5 + rnd() * 0.6, 0.9, 0.3, { y: wallH - 1.1, solid: false });
    if (has('cave-mouth')) for (const f of [0.35, 0.7]) fit('grass', minX + W * f, minZ + D * 0.82, 0.5, 0.4, { solid: false });
  }

  // Tables, counters and whatever else says what it looks like: near a wall if it can, otherwise out in the room.
  const stand = (kind: PropKind, w: number, d: number): PlacedProp | null => {
    const chairs = kind === 'long-table';
    let best: PlacedProp | null = null;
    let most = -1;
    for (const turns of [0, 1])
      for (let fz = 0.12; fz <= 0.9; fz += 0.06)
        for (let fx = 0.08; fx <= 0.93; fx += 0.05) {
          const p = make(kind, minX + W * fx, minZ + D * fz, w, d, { turns });
          // A gap to walk through, or flat against the wall.
          const wide = make(kind, p.x, p.z, w + 0.5, d + (chairs ? 0.9 : 0.5), { turns });
          const roomy = !props.some((q) => !q.wall && q.y === 0 && q.solid && overlap(wide.x, wide.z, wide.w, wide.d, q.x, q.z, q.w, q.d));
          const atWall = Math.min(p.x - p.w / 2 - minX, maxX - p.x - p.w / 2, p.z - p.d / 2 - minZ);
          const score = (roomy ? 2 : 0) + (kind === 'side-table' ? 1 - Math.min(1, atWall) : 1 - Math.hypot(fx - 0.5, fz - 0.6));
          if (score > most && clear(p)) [best, most] = [p, score];
        }
    if (!best) return null;
    props.push(best);
    if (chairs)
      for (const [along, out] of [
        [-0.24, -1],
        [0.24, -1],
        [-0.24, 1],
        [0.24, 1],
      ] as const) {
        // prettier-ignore
        const [dx, dz] = [along * w, out * (d / 2 + 0.24)];
        if (best.turns) fit('chair', best.x + dz, best.z + dx, 0.42, 0.42, { turns: out > 0 ? 3 : 1, solid: false });
        else fit('chair', best.x + dx, best.z + dz, 0.42, 0.42, { turns: out > 0 ? 2 : 0, solid: false });
      }
    return best;
  };
  // The biggest first, while there is most room.
  const looks = owned
    .flatMap(({ id, name, label, def }) => (def?.look && !def.design ? [{ ...def.look, id, name: label ?? name }] : []))
    .sort((a, b) => b.w * b.d - a.w * a.d);
  for (const { id, name, shape, w, d } of looks)
    if (isOwnableShape(shape)) {
      const p = stand(shape, w, d);
      if (p) p.own = id;
      else noRoom.push({ id, name, w, d });
    }
  // A second small table, until there is a proper one.
  if (homely && !props.some((p) => p.kind === 'long-table')) starterTable();

  // Inclusive multi-species furniture stocked when a room belongs to a mixed/non-biped tradition.
  if (
    !theme.isOutdoor &&
    !theme.bare &&
    (input.inclusive || input.acceptedFits?.some((t) => t === 'quadruped' || t === 'serpentine' || t === 'winged' || t === 'aquatic'))
  ) {
    const has = (tag: FurnitureFitTag) => (input.acceptedFits?.length ? input.acceptedFits.includes(tag) : !!input.inclusive);
    if (has('quadruped')) fitNear('resting-stall', minX + W * 0.25, minZ + D * 0.65, 1.9, 1.25);
    if (has('tailed') || has('winged') || has('aquatic')) fitNear('backless-bench', minX + W * 0.72, minZ + D * 0.68, 1.5, 0.55);
    if (has('serpentine')) fitNear('coil-cushion', minX + W * 0.18, minZ + D * 0.35, 1.2, 1.2);
    if (has('winged')) fitNear('wide-perch', minX + W * 0.82, minZ + D * 0.35, 1.25, 0.65);
    if (has('aquatic') && (templateKind === 'bathroom' || !input.inclusive)) fitNear('water-basin', minX + W * 0.5, minZ + D * 0.55, 1.7, 1.2);
    if ((input.inclusive || has('quadruped')) && ['study', 'office', 'library'].includes(templateKind))
      fitNear('standing-desk', minX + W * 0.5, minZ + D * 0.42, 1.15, 0.6);
  }

  // Other things the player bought: always shown, in the first free stretch of wall.
  const posters: string[] = [];
  let rugOwn: string | undefined;
  for (const item of owned) {
    if (item.def?.design || (item.def?.look && isOwnableShape(item.def.look.shape)) || item.slot === BLOCKAGE || STATE.test(item.slot)) continue;
    const as = shapeOfThing(item);
    if (!as) continue;
    const { shape: kind, w, d } = as;
    if (kind === 'picture') {
      posters.push(item.id);
      continue;
    }
    if (kind === 'rug') {
      if (theme.rugHex && !theme.isOutdoor) rugOwn ??= item.id;
      else if (!props.some((p) => p.kind === 'rug'))
        add('rug', (minX + maxX) / 2, minZ + D * 0.55, Math.min(w, W * 0.5), Math.min(d, D * 0.4), { solid: false }).own = item.id;
      continue;
    }
    const existing = props.find((p) => p.kind === kind && !p.wall);
    // The room already shows one: that is the one.
    if (existing) {
      if (!existing.design) existing.own ??= item.id;
      continue;
    }
    const found = [0.5, 0.3, 0.7, 0.16, 0.84].reduce<PlacedProp | null>((p, f) => p ?? back(kind, f, w, d), null);
    if (found) found.own = item.id;
    else noRoom.push({ id: item.id, name: item.label ?? item.name, w, d });
  }

  // On the walls: windows and pictures go where nothing tall stands in front.
  if (!theme.isOutdoor && !theme.bare) {
    const wallFree = (x: number, w: number, y: number, h: number) =>
      !props.some((p) => Math.abs(p.x - x) < (p.w + w) / 2 + 0.06 && p.z - p.d / 2 < minZ + 0.5 && p.y < y + h && p.y + p.h > y) &&
      x - w / 2 > minX + 0.15 &&
      x + w / 2 < maxX - 0.15;
    if (theme.hasWindow)
      for (const f of [0.3, 0.7, 0.5]) {
        const x = minX + W * f;
        if (props.filter((p) => p.kind === 'window').length < 2 && wallFree(x, 1.95, 1.08, 1.35))
          add('window', x, minZ, 1.35, 0.06, { y: 1.08, solid: false, wall: 'back' });
      }
    const hang = (kind: PropKind, w: number, y: number, h: number, fracs: number[]) => {
      for (const f of fracs)
        if (wallFree(minX + W * f, w, y, h)) {
          add(kind, minX + W * f, minZ, w, 0.05, { y, solid: false, wall: 'back' });
          return;
        }
    };
    if (special) {
      // High up, over the altar.
      if (templateKind === 'chapel')
        for (const f of [0.28, 0.5, 0.72]) add('stained-glass', minX + W * f, minZ, 0.9, 0.05, { y: 1.42, solid: false, wall: 'back' });
      if (templateKind === 'hall')
        for (const f of [0.14, 0.32, 0.68, 0.86])
          if (wallFree(minX + W * f, 0.7, 0.85, 1.7)) add('banner', minX + W * f, minZ, 0.7, 0.05, { y: 0.85, solid: false, wall: 'back' });
    } else if (templateKind === 'cafe' || templateKind === 'bar') hang('menu-board', 1.3, 1.8, 0.72, [0.5, 0.3, 0.7]);
    else if (templateKind === 'gym' || templateKind === 'clinic' || templateKind === 'office' || templateKind === 'store')
      hang('clock', 0.34, 2.1, 0.34, [0.5, 0.42, 0.6]);
    else if (templateKind !== 'bathroom') hang('picture', 0.72, 1.55, 0.52, [0.5, 0.45, 0.58, 0.14]);
    for (const id of posters) {
      const bare = props.find((p) => p.kind === 'picture' && !p.own);
      const f = bare ? 0 : [0.3, 0.7, 0.2, 0.8, 0.4, 0.6, 0.1, 0.9].find((x) => wallFree(minX + W * x, 0.6, 1.55, 0.52));
      if (bare) bare.own = id;
      else if (f !== undefined) add('picture', minX + W * f, minZ, 0.6, 0.05, { y: 1.55, solid: false, wall: 'back' }).own = id;
    }
    if (['cafe', 'bar', 'kitchen', 'store', 'library', 'hall', 'smithy'].includes(templateKind))
      for (const f of [0.28, 0.72]) add('pendant', minX + W * f, minZ + D * 0.45, 0.36, 0.36, { y: wallH - 0.86, solid: false });
    // Whoever meets here has hung something up. A hall has banners already: theirs go in place of those.
    const plain = props.filter((p) => p.kind === 'banner');
    banners.forEach((flag, i) => {
      if (plain.length)
        return plain
          .filter((_, j) => j % banners.length === i)
          .forEach((p) => {
            const at = props.indexOf(p);
            props[at] = { ...make('banner', p.x, p.z, p.w, p.d, { y: p.y, solid: false, wall: 'back', flag }), id: p.id };
          });
      const f = [0.5, 0.2, 0.8, 0.35, 0.65, 0.12, 0.88, 0.27, 0.73, 0.42, 0.58].find((x) => wallFree(minX + W * x, 0.5, 0.95, 1.7));
      const picture = props.findIndex((p) => p.kind === 'picture');
      if (f !== undefined) add('banner', minX + W * f, minZ, 0.5, 0.05, { y: 0.95, solid: false, wall: 'back', flag });
      else if (picture >= 0) props[picture] = make('banner', props[picture]!.x, minZ, 0.5, 0.05, { y: 1, solid: false, wall: 'back', flag });
    });
  }

  if (derelict && !theme.isOutdoor && !theme.bare) {
    // No lights, half the furniture carried off, and what came down from the ceiling. Whatever there is to use stays.
    const gone = (p: PlacedProp) =>
      p.kind === 'pendant' ||
      p.kind === 'floor-lamp' ||
      p.kind === 'plant' ||
      (p.kind !== 'exam-bed' && !p.design && !p.wall && !p.stationId && !p.portalId && rnd() < 0.34);
    for (let i = props.length - 1; i >= 0; i--) {
      const p = props[i]!;
      if (gone(p)) props.splice(i, 1);
      else if (p.kind === 'window') props[i] = { ...make('boarded-window', p.x, p.z, p.w, p.d, { y: p.y, solid: false, wall: 'back' }), id: p.id };
    }
    for (let i = 0; i < 14 && props.filter((p) => p.kind === 'rubble').length < 3; i++) {
      const p = make('rubble', minX + 0.6 + rnd() * (W - 1.2), minZ + 0.5 + rnd() * (D - 1), 0.9 + rnd() * 0.5, 0.7 + rnd() * 0.3);
      if (clear(p)) props.push({ ...p, id: `rubble:fallen-${i}` });
    }
    for (let i = 0; i < 4; i++) {
      const p = make('litter', minX + 0.8 + rnd() * (W - 1.6), minZ + 0.8 + rnd() * (D - 1.6), 1.3, 1, { solid: false });
      props.push({ ...p, id: `litter:${i}` });
    }
  }

  const rug =
    theme.rugHex && !theme.isOutdoor
      ? {
          x: 0,
          z: minZ + D * (0.55 + rnd() * 0.02),
          w: Math.min(2.8, W * 0.52),
          d: Math.min(1.9, D * 0.42),
          color: theme.rugHex,
          ...(rugOwn ? { own: rugOwn } : {}),
        }
      : null;

  return {
    templateKind,
    theme,
    ...(kit ? { kit } : {}),
    props,
    stairs: flights.map((f) => {
      const o = openingOf(f);
      return {
        pieces: stairPieces(f).map((p) => ({ ...p, kind: 'stairs' as const, y: 0, turns: 0, solid: false })),
        hole: f.up ? null : { x: (o.minX + o.maxX) / 2, z: (o.minZ + o.maxZ) / 2, w: o.maxX - o.minX, d: o.maxZ - o.minZ },
      };
    }),
    rug,
    ...(arch ? { wallHeight: wallH, architecture: arch } : {}),
    ...(cells ? { cells } : {}),
    ...(noRoom.length ? { unplaced: noRoom } : {}),
    floor: { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, w: W, d: D },
    colors,
    colliders: [...props.filter((p) => p.solid).flatMap(collidersOf), ...flights.flatMap((f) => guardsOf(f, bounds))],
  };
}

// ------------------------------------------------------------------------------------------------ as somebody arranged it

/** What stands in a room, as an arrangement counts it: what anybody who arranges it starts from. */
export function standingIn(plan: ScenePlan, labelOf?: (own: string) => string | undefined): StandingPiece[] {
  const { floor, rug } = plan;
  const list = piecesOf([...plan.props, ...(plan.lifted ?? [])], floor, labelOf, plan.kit);
  if (rug) {
    const own = rug.piece?.own ? rug.piece.of : rug.own;
    const piece = rug.piece ?? {
      key: freeKey(own ?? 'rug', new Set(list.map((p) => p.key))),
      of: own ?? 'rug',
      ...(own ? { own: true as const } : {}),
      x: rug.x - floor.x,
      z: rug.z - floor.z,
      turn: 0,
      w: rug.w,
      d: rug.d,
    };
    list.push({ ...piece, h: 0.02, label: (own && labelOf?.(own)) || 'Rug' });
  }
  return [...list, ...awayPieces(plan.away ?? [], labelOf)];
}

/** The room without what somebody has taken from its furniture. */
export function planWithout(plan: ScenePlan, gone: Readonly<Record<string, readonly string[]>> | undefined): ScenePlan {
  if (!gone) return plan;
  const key = new Map(pairsOf([...plan.props, ...(plan.lifted ?? [])], plan.floor, undefined, plan.kit).map(({ piece, it }) => [it, piece.key]));
  const clear = (p: PlacedProp): PlacedProp => {
    const bits = gone[key.get(p) ?? ''];
    return bits?.length ? { ...p, parts: [...without(p.parts, bits)], gone: bits } : p;
  };
  return { ...plan, props: plan.props.map(clear), ...(plan.lifted ? { lifted: plan.lifted.map(clear) } : {}) };
}

const clampTo = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const stays = (p: PlacedProp, kit?: string | null): boolean => mobility(p, kit) === 'fixed' || mobility(p, kit) === 'passing';
const isState = (o: { slot: string }) => o.slot === BLOCKAGE || STATE.test(o.slot);

/** The room as it has been arranged. */
function arrangedPlan(input: ScenePlanInput, layout: RoomLayoutNow): ScenePlan {
  const { owned = [], bounds, place, room } = input;
  const base = buildScenePlan({ ...input, layout: null, owned: owned.filter(isState) });
  const { floor: mid, colors } = base;
  const seed = hashText(`${place.id}:${room.id}`);
  const arch = input.architecture;
  const made = (kind: PropKind, w: number, d: number, look: number): PropPart[] =>
    kind === 'rug'
      ? rugParts(w, d, base.rug?.color ?? colors.fabric)
      : scalePropParts(buildProp(kind, w, d, colors, seed + look * 131) ?? [], 1, arch ? propVerticalScale(kind, arch) : 1, 1);

  const usual = pairsOf(base.props, mid, undefined, base.kit);
  const ways = [...input.portals, ...(input.flights ?? []).map(approachOf)];
  const { stood, away, noRoom } = standArrangement<PlacedProp>({
    ...layout,
    mid,
    w: mid.w,
    d: mid.d,
    usual,
    things: owned.flatMap((o) => (isState(o) ? [] : [input.thing?.(o.id)].flatMap((t) => t ?? []))),
    thing: (id) => input.thing?.(id),
    tall: (t) => made(t.shape, t.w, t.d, 0).reduce((m, q) => Math.max(m, q.y + q.h), 0),
    floor: bounds,
    open: (b) => !ways.some((w) => b.minX < w.x + 0.55 && b.maxX > w.x - 0.55 && b.minZ < w.z + 0.55 && b.maxZ > w.z - 0.55),
  });

  const props = base.props.filter((p) => mobility(p) === 'passing');
  const lifted: PlacedProp[] = [];
  let rug: ScenePlan['rug'] = null;
  for (const { piece: p, thing, usual: was, like, lifted: held } of stood) {
    const at = { x: mid.x + p.x, z: mid.z + p.z };
    const from = was ?? like;
    if (p.fixed && from) {
      const size = from.turns % 2 ? { w: from.d, d: from.w } : { w: from.w, d: from.d };
      const { turns, spin } = splitTurn(p.turn);
      const as = { ...from, ...at, ...(p.wall ? { wall: p.wall } : {}), ...(like ? { id: `${from.id}:${p.key}`, stationId: undefined } : {}) };
      if (turns === from.turns && !spin) props.push(as);
      else
        props.push({
          ...as,
          turns,
          parts: turnedTo(turnParts(from.parts, -from.turns), p.turn),
          w: turns % 2 ? size.d : size.w,
          d: turns % 2 ? size.w : size.d,
        });
      continue;
    }
    const kind = thing?.shape ?? plainShape(p.of);
    if (!held && kind === 'rug' && p.turn % 90 === 0 && !rug && base.rug) {
      const swap = p.turn % 180 !== 0;
      rug = { ...at, w: swap ? p.d : p.w, d: swap ? p.w : p.d, color: base.rug.color, piece: p };
      continue;
    }
    const parts = thing?.drawn ? [] : made(kind, p.w, p.d, lookOf(p));
    if (!thing?.drawn && !parts.length) continue;
    const it = thing?.drawn ? standOwn(thing.drawn, p, at) : standProp(kind, parts, p, at);
    // What one could walk through before, one still can.
    (held ? lifted : props).push(from && !from.solid && !thing ? { ...it, solid: false } : it);
  }

  // A drain backs up where the sink is now.
  const wet = props.find((p) => p.kind === 'sink' || p.kind === 'vanity' || p.kind === 'shower');
  const puddle = props.findIndex((p) => p.kind === 'drain-backup');
  if (wet?.piece && puddle >= 0) {
    const out = fromPiece({ x: wet.x, z: wet.z, turn: wet.piece.turn }, 0, wet.piece.d / 2 + 0.45);
    const keep = (v: number, lo: number, hi: number) => clampTo(v, lo + 0.6, hi - 0.6);
    props[puddle] = { ...props[puddle]!, x: keep(out.x, bounds.minX, bounds.maxX), z: keep(out.z, bounds.minZ, bounds.maxZ) };
  }

  // What has fallen over is no use to anybody until it stands again.
  const moved = followed(input, base, [...props, ...lifted.filter((p) => !p.piece?.fallen)]);
  return {
    ...base,
    props,
    rug,
    moved,
    away,
    ...(lifted.length ? { lifted } : {}),
    unplaced: noRoom.length ? noRoom : undefined,
    colliders: [
      ...props.filter((p) => p.solid).flatMap(collidersOf),
      ...lifted.flatMap((p) => fallenSolids(p)),
      ...(input.flights ?? []).flatMap((f) => guardsOf(f, bounds)),
    ],
  };
}

/** What was done at a piece is done where it stands now, from the same side of it. */
function followed(input: ScenePlanInput, base: ScenePlan, props: PlacedProp[]): NonNullable<ScenePlan['moved']> {
  const out = new Map<string, { x: number; z: number; yaw?: number } | null>();
  const pairs = pairsOf(base.props, base.floor, undefined, base.kit).filter(({ it }) => !stays(it, base.kit));
  const was = pairs.map(({ it }) => it);
  const taken = new Set<PlacedProp>();
  const now = new Map<PlacedProp, PlacedProp | null>();
  const successor = (p: PlacedProp): PlacedProp | null => {
    if (now.has(p)) return now.get(p)!;
    const key = pairs[was.indexOf(p)]?.piece.key;
    const free = props.filter((q) => q.piece && !taken.has(q));
    const it =
      free.find((q) => q.piece!.key === key && servesAs(q, [p.kind])) ??
      free.find((q) => q.kind === p.kind) ??
      free.find((q) => servesAs(q, [p.kind])) ??
      null;
    if (it) taken.add(it);
    now.set(p, it);
    return it;
  };
  const apart = (p: PlacedProp, s: { x: number; z: number }) =>
    Math.hypot(Math.max(0, Math.abs(s.x - p.x) - p.w / 2), Math.max(0, Math.abs(s.z - p.z) - p.d / 2));
  const keep = (v: number, lo: number, hi: number) => clampTo(v, lo + 0.25, hi - 0.25);
  const follow = (id: string, s: { x: number; z: number; yaw?: number }, host: PlacedProp | undefined, needed: boolean) => {
    if (!host) return;
    const to = successor(host);
    if (!to) {
      if (needed) out.set(id, null);
      return;
    }
    const turnWas = host.turns * 90;
    const turnNow = to.piece!.turn;
    const off = toPiece({ x: host.x, z: host.z, turn: turnWas }, s.x, s.z);
    const spot = fromPiece({ x: to.x, z: to.z, turn: turnNow }, off.x, off.z);
    const b = input.bounds;
    out.set(id, {
      x: keep(spot.x, b.minX, b.maxX),
      z: keep(spot.z, b.minZ, b.maxZ),
      ...(s.yaw !== undefined ? { yaw: s.yaw + ((turnNow - turnWas) * Math.PI) / 180 } : {}),
    });
    if (needed && !to.stationId) to.stationId = id;
  };
  const nearest = (s: { x: number; z: number }, within: number) =>
    was.filter((p) => !p.wall && p.y < 0.1 && apart(p, s) < within).sort((a, b) => apart(a, s) - apart(b, s))[0];
  for (const s of input.stations) follow(s.id, s, was.find((p) => p.stationId === s.id) ?? nearest(s, 0.7), true);
  for (const s of input.spots ?? []) follow(`spot:${s.id}`, s, nearest(s, 0.5), false);
  return out;
}
