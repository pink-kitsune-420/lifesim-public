// A house somebody is having built or has built: where its peg sits, the pieces standing right now, the blueprint pieces still
// to come, and optional house-wide fittings. Everything (structure, cost, work, rooms, maps and views) reads these same pieces.
import { type Content, type Game, type Id, type ModApi, type Place, type RoomDef, type World } from '@lifesim/engine';
import {
  BUILTIN_SCALE_TRADITIONS,
  OWN_HOUSE,
  resolveDistrictTraditionForWorld,
  timelineTagsOf,
  trackAgeIdOf,
  WILD_PLACE,
  type ScaleTraditionDef,
} from '@lifesim/mod-core-life';
import {
  besideEdge,
  frameBounds,
  frameBox,
  framed,
  frameId,
  holdsUp,
  homely,
  inOrder,
  planUses,
  roomsIn,
  stillUp,
  UNIT,
  type Frame,
  type FrameKind,
  type Placed,
} from './frame';
import { hoursBy, methodNeedsMachines, methodsFor, type BuildMethod } from './methods';
import type { SiteMachine } from './machines';
import { classCaps, type BuildingClass } from './classes';
import type { TradeFaults } from './trades';
import { fittingNeeds, kitOf, partBook, partsFor, placedHours, placedNeeds, reachOf, SOLD, type PartBook, type PartNeed } from './parts';
import type { Furnishing } from './furnishing';
import { CELL, EXTRAS, SLOTS_ALL, type ExtraSlot, type HousePlan, type RoomUse, type Slot } from './plan';

export interface Fitting {
  part: Id;
  done: boolean;
}

/** A house before it is started, or while being edited on the drawing board. */
export interface HouseDraft {
  frame: Frame;
  fittings?: Partial<Record<ExtraSlot, Id>>;
  /** Room use by 1.5 m square `${level}:${x}:${z}`. */
  uses?: Record<string, RoomUse>;
  /** Structural class controlling reach/storey/crew limits and completed utility hooks. */
  buildingClass?: BuildingClass;
  /** Optional founding physical scale tradition id (omitted for legacy `'standard'`). */
  scaleTradition?: string;
  /** Furniture that came with it, and waits until the house stands. */
  furnish?: Furnishing;
}

export interface House {
  id: string;
  own: Id;
  name: string;
  /** World position of grid corner (0, 0) (the peg). East is +x, south is +z. */
  at: { x: number; z: number };
  district: Id;
  /** Structural class (defaults to `house`). */
  buildingClass?: BuildingClass;
  /** Optional founding physical scale tradition id (omitted for legacy `'standard'`). */
  scaleTradition?: string;
  /** Pieces standing right now. */
  frame: Frame;
  /** Blueprint pieces still to be built. */
  draft: Frame;
  /** Optional house-wide fittings (gutters, chimney, wiring, plumbing). */
  fittings?: Partial<Record<ExtraSlot, Fitting>>;
  /** Room uses by 1.5 m square `${level}:${x}:${z}`. */
  uses?: Record<string, RoomUse>;
  /** Active work item (`frameId` or `fit:<slot>`) and hours already put into it. */
  working?: string;
  into: number;
  /** Furniture that came with the drawing: it is set up once all of it stands. */
  furnish?: Furnishing;
  /** Building material lying beside it. */
  stock: Record<Id, number>;
  coming?: { at: number; items: Record<Id, number> }[];
  /** Hired builders, and what they have not been paid yet. */
  crew?: { since: number; bill: number };
  /** Construction machines currently parked on the site. */
  machines?: SiteMachine[];
  /** Last game time a material delivery arrived (shows the delivery vehicle briefly). */
  deliveredAt?: number;
  /** Active electrical or plumbing faults discovered on inspection/pressure-test. */
  tradeFaults?: TradeFaults;
  /** Passed final structural & trade code inspection. */
  inspected?: boolean;
  /** True once a completed utility building has wired itself into the town grid/water net. */
  utilityOnline?: boolean;
  /** Per-piece dampness (0 to 100) accumulated during rain when soakable or gutters are blocked. */
  damp?: Record<string, number>;
  /** True when debris has blocked the building's gutters during rain/storms. */
  gutterBlocked?: boolean;
  /** Actively burning standing pieces keyed by frameId -> intensity (1 to 100). */
  fire?: Record<string, number>;
  /** Active dispatched fire brigade responding to a fire at this house. */
  brigade?: {
    style: 'fire-engine' | 'steam-pumper' | 'bucket-cart' | 'arcane-ward' | 'foam-rover';
    calledAt: number;
    arrivesAt: number;
    hydrant: boolean;
    clearsAt: number;
  };
  /** Active off-world pressure breach affecting a pressurized habitat dome. */
  breach?: { pieceId: string; cause: 'micrometeoroid' | 'thermal' | 'seal'; severity: number; at: number };
  /** Pieces that aren't as good as new, 0 to 100. */
  worn: Record<string, number>;
  at0: number;
  /** The home it became. */
  place?: Id;
}

export type WorkItem = { id: string; kind: 'piece'; piece: Placed } | { id: string; kind: 'fitting'; slot: ExtraSlot; part: Id };

export const housesOf = (world: World): Record<string, House> => (world.flags.houses as unknown as Record<string, House> | undefined) ?? {};
export const houseOfPlace = (world: World, place: Id): House | undefined =>
  place.startsWith('house.') ? Object.values(housesOf(world)).find((h) => h.place === place) : undefined;
/** Somebody's own house, or one that belongs to whoever they live with. */
export const worksOn = (game: Game, who: Id, h: House): boolean => h.own === who || (!!h.place && game.char(who).homeId === h.place);
/** What a view passes on about a house within reach, and about ground that one could stand on. */
export const houseToken = (id: string): string => `house:${id}`;
export const landToken = (s: LandSpot): string => ['land', Math.round(s.x * 10), Math.round(s.z * 10), s.w, s.d, s.district].join(':');
export interface LandSpot {
  x: number;
  z: number;
  /** The most 3 m squares there is room for. */
  w: number;
  d: number;
  district: Id;
}
export const readLand = (token: string): LandSpot | null => {
  const [what, x, z, w, d, ...district] = token.split(':');
  const s = { x: Number(x) / 10, z: Number(z) / 10, w: Number(w), d: Number(d), district: district.join(':') };
  return what === 'land' && [s.x, s.z, s.w, s.d].every(Number.isFinite) && s.district ? s : null;
};

export type LandFinder = (world: World, district: Id, w: number, d: number) => LandSpot | null;
let finder: LandFinder | null = null;
/** Whoever knows the lie of the land says here where there is room. Without that, houses can only be started from a view. */
export const setLandFinder = (f: LandFinder): void => void (finder = f);
export const findLand: LandFinder = (world, district, w, d) => finder?.(world, district, w, d) ?? null;

export const wholeFrame = (h: Pick<House, 'frame' | 'draft'>): Frame => ({ ...h.draft, ...h.frame });

export function houseBox(h: Pick<House, 'at' | 'frame' | 'draft'>) {
  const b = frameBounds(wholeFrame(h));
  const [minX, maxX] = [h.at.x + b.x0 * UNIT, h.at.x + b.x1 * UNIT];
  const [minZ, maxZ] = [h.at.z + b.z0 * UNIT, h.at.z + b.z1 * UNIT];
  return { ...b, minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ };
}

/** A legacy 3 m drawing turned into a 1.5 m piece draft. */
export function draftFromPlan(plan: HousePlan): HouseDraft {
  const fittings: Partial<Record<ExtraSlot, Id>> = {};
  for (const slot of EXTRAS) if (plan.parts[slot]) fittings[slot] = plan.parts[slot]!;
  return {
    frame: framed(plan),
    ...(Object.keys(fittings).length ? { fittings } : {}),
    uses: planUses(plan),
  };
}

export function houseScaleTraditionOf(
  world: World,
  h: Pick<House, 'district' | 'scaleTradition'>,
  traditions: readonly ScaleTraditionDef[] = BUILTIN_SCALE_TRADITIONS,
): ScaleTraditionDef {
  if (h.scaleTradition) {
    const found = traditions.find((t) => t.id === h.scaleTradition);
    if (found) return found;
  }
  return resolveDistrictTraditionForWorld(world, h.district, traditions);
}

export function draftOfHouse(h: Pick<House, 'frame' | 'draft' | 'fittings' | 'uses' | 'buildingClass' | 'scaleTradition'>): HouseDraft {
  const fittings: Partial<Record<ExtraSlot, Id>> = {};
  for (const slot of EXTRAS) if (h.fittings?.[slot]) fittings[slot] = h.fittings[slot]!.part;
  return {
    frame: structuredClone(wholeFrame(h)),
    ...(Object.keys(fittings).length ? { fittings } : {}),
    ...(h.uses ? { uses: { ...h.uses } } : {}),
    ...(h.buildingClass ? { buildingClass: h.buildingClass } : {}),
    ...(h.scaleTradition ? { scaleTradition: h.scaleTradition } : {}),
  };
}

export const workRemaining = (h: Pick<House, 'draft' | 'fittings'>): number =>
  Object.keys(h.draft).length + EXTRAS.filter((s) => h.fittings?.[s] && !h.fittings[s]!.done).length;
export const totalPieces = (h: Pick<House, 'frame' | 'draft' | 'fittings'>): number => Object.keys(h.frame).length + workRemaining(h);
/** Whether it has a closed, covered room with a door: somebody could live in it. */
export const livable = (h: Pick<House, 'frame'>): boolean => homely(h.frame);

/** How much work goes into a house, against the real thing. */
export const PACES: Record<string, number> = { quick: 0.12, usual: 0.35, real: 1 };
export const paceOf = (game: Game): number => PACES[String(game.option('building.pace'))] ?? 0.35;
const COSTS: Record<string, number> = { usual: 1, cheap: 0.3, free: 0 };
export const costOf = (game: Game): number => COSTS[String(game.option('building.cost'))] ?? 1;

/** What a world of this kind asks for land and for a day's work. Without `hire`, there is nobody to be had for money. */
interface Trade {
  land: number;
  /** For an hour of one builder. */
  hire: number;
  /** Whether somebody sells material, and what it costs against its usual price. */
  goods: number;
  /** Who they are. */
  crew: string;
  /** One of them. */
  hand: string;
}
const TRADES: Record<string, Trade> = {
  modern: { land: 1800, hire: 22, goods: 1, crew: 'Builders', hand: 'Builder' },
  'sci-fi': { land: 2600, hire: 28, goods: 1, crew: 'Fabricators', hand: 'Fabricator' },
  medieval: { land: 40, hire: 1.5, goods: 0.35, crew: 'Carpenters and masons', hand: 'Carpenter' },
  station: { land: 900, hire: 26, goods: 1, crew: 'A dock crew', hand: 'Dock hand' },
  otherworld: { land: 600, hire: 26, goods: 1, crew: 'A settlement crew', hand: 'Settler' },
  lunar: { land: 750, hire: 28, goods: 1.2, crew: 'An outpost crew', hand: 'Engineer' },
  martian: { land: 750, hire: 28, goods: 1.2, crew: 'An outpost crew', hand: 'Engineer' },
  fey: { land: 60, hire: 2, goods: 0.4, crew: 'Glade artisans', hand: 'Artisan' },
};
export const tradeIn = (world: World): Trade | null => (kitOf(world) === 'ruined' ? null : (TRADES[kitOf(world)] ?? TRADES.modern!));
const round = (n: number) => (n < 50 ? Math.round(n) : Math.round(n / 5) * 5);
export const landPrice = (game: Game): number => round((tradeIn(game.world)?.land ?? 0) * costOf(game));

/** What the merchant would send for a need, and what it costs. */
export function goodsFor(game: Game, n: PartNeed): { item: Id; price: number } | null {
  const item = n.item ?? SOLD[n.tag ?? ''];
  const def = item ? game.content.items.get(item) : undefined;
  return def ? { item: def.id, price: (def.price ?? 1) * (tradeIn(game.world)?.goods ?? 1) * costOf(game) } : null;
}

export const itemNeeds = (game: Game, item: WorkItem): PartNeed[] =>
  item.kind === 'piece' ? placedNeeds(item.piece, partBook(game), kitOf(game.world)) : fittingNeeds(item.part, partBook(game));

const sumNeeds = (lists: PartNeed[][]): PartNeed[] => {
  const all = new Map<string, PartNeed>();
  for (const n of lists.flat()) {
    const key = n.item ?? n.tag!;
    const was = all.get(key);
    all.set(key, { ...n, n: n.n + (was?.n ?? 0), label: was && was.label !== n.label ? was.label : n.label });
  }
  return [...all.values()];
};

/** The pieces and fittings still to come, in build order respecting structural support. */
export function toCome(game: Game, h: Pick<House, 'frame' | 'draft' | 'fittings' | 'working'>): WorkItem[] {
  const reach = reachOf(partBook(game));
  const sim: Record<string, Placed> = { ...h.frame };
  let left = inOrder(h.draft);
  const out: WorkItem[] = [];
  if (h.working && h.draft[h.working] && holdsUp(sim, h.draft[h.working]!, reach).length) {
    const first = h.draft[h.working]!;
    out.push({ id: h.working, kind: 'piece', piece: first });
    sim[h.working] = first;
    left = left.filter(([id]) => id !== h.working);
  }
  while (left.length) {
    const next: [string, Placed][] = [];
    let progressed = false;
    for (const entry of left) {
      const [id, p] = entry;
      if (holdsUp(sim, p, reach).length) {
        out.push({ id, kind: 'piece', piece: p });
        sim[id] = p;
        progressed = true;
      } else next.push(entry);
    }
    if (!progressed) {
      for (const [id, p] of next) out.push({ id, kind: 'piece', piece: p });
      break;
    }
    left = next;
  }
  for (const slot of EXTRAS) {
    const fit = h.fittings?.[slot];
    if (fit && !fit.done) out.push({ id: `fit:${slot}`, kind: 'fitting', slot, part: fit.part });
  }
  if (h.working?.startsWith('fit:')) {
    const idx = out.findIndex((i) => i.id === h.working);
    if (idx > 0 && !out.slice(0, idx).some((i) => i.kind === 'piece')) {
      const [picked] = out.splice(idx, 1);
      out.unshift(picked!);
    }
  }
  return out;
}

export const neededFor = (game: Game, h: Pick<House, 'into' | 'working'>, items: readonly WorkItem[]): PartNeed[] =>
  sumNeeds(items.filter((item, i) => !(i === 0 && h.into > 0 && (!h.working || h.working === item.id))).map((item) => itemNeeds(game, item)));

const answers = (game: Game, id: Id, n: PartNeed): boolean => (n.item ? id === n.item : !!game.content.items.get(id)?.tags.includes(n.tag!));
export const heldFor = (game: Game, from: Readonly<Record<Id, number>>, n: PartNeed): number =>
  Object.entries(from).reduce((sum, [id, k]) => sum + (k > 0 && answers(game, id, n) ? k : 0), 0);
/** Exactly what would be taken from a heap for these needs, or what is short. */
export function takeFrom(game: Game, from: Readonly<Record<Id, number>>, needs: readonly PartNeed[]): { use: Record<Id, number>; short: PartNeed[] } {
  const use: Record<Id, number> = {};
  const short: PartNeed[] = [];
  for (const n of needs) {
    let left = n.n;
    for (const [id, k] of Object.entries(from)) {
      if (!answers(game, id, n)) continue;
      const take = Math.max(0, Math.min(left, k - (use[id] ?? 0)));
      if (take) use[id] = (use[id] ?? 0) + take;
      left -= take;
    }
    if (left > 0) short.push({ ...n, n: left });
  }
  return { use, short };
}

/** The fastest eligible method for a piece: crew brings era machines, otherwise machine methods need matching site machines. */
export function methodForItem(game: Game, p: Placed, opts: boolean | { crew?: boolean; machines?: readonly Id[] } = false): BuildMethod | undefined {
  const all = methodsFor(game, p);
  const crew = typeof opts === 'boolean' ? opts : !!opts.crew;
  if (crew) return all[0];
  const have = new Set(typeof opts === 'boolean' ? [] : (opts.machines ?? []));
  const eligible = all.filter((m) => m.by !== 'machine' || methodNeedsMachines(m).every((id) => have.has(id)));
  return eligible[0] ?? all.find((m) => m.by !== 'machine') ?? all[0];
}

/** Unscaled base hours of a piece or fitting (used for hire billing). */
export const itemBaseHours = (game: Game, item: WorkItem): number =>
  item.kind === 'piece' ? placedHours(item.piece, partBook(game)) : (partBook(game)(item.part)?.hours ?? 4);

/** Hours one work item takes in this world, for somebody who knows how (or a crew, or with site machines). */
export function itemHours(game: Game, item: WorkItem, opts?: { crew?: boolean; people?: number; machines?: readonly Id[] }): number {
  const base = itemBaseHours(game, item);
  const byMethod =
    item.kind === 'piece'
      ? (() => {
          const m = methodForItem(game, item.piece, { crew: opts?.crew, machines: opts?.machines });
          return m ? hoursBy(m, base, opts?.people ?? 1) : base;
        })()
      : base;
  return Math.max(0.02, Math.round(byMethod * paceOf(game) * 100) / 100);
}

export const hoursLeft = (game: Game, h: House): number => Math.max(0, toCome(game, h).reduce((n, item) => n + itemHours(game, item), 0) - h.into);

export interface Estimate {
  /** Of one person's work. */
  hours: number;
  goods: number;
  hire: number;
  needs: PartNeed[];
}
/** What the rest of a house comes to. Work is paid by what it is, not by how long this game makes it take. */
export function estimate(game: Game, h: House): Estimate {
  const left = toCome(game, h);
  const needs = neededFor(game, h, left);
  const goods = needs.reduce((n, k) => n + k.n * (goodsFor(game, k)?.price ?? 0), 0);
  const real = left.reduce((n, item) => n + itemBaseHours(game, item), 0);
  return { hours: hoursLeft(game, h), goods: round(goods), hire: round(real * (tradeIn(game.world)?.hire ?? 0) * costOf(game)), needs };
}

/** The stages people talk about. */
const STAGE_FRAME: Record<FrameKind, string> = {
  footing: 'the foundation',
  floor: 'the floors',
  post: 'the posts',
  wall: 'the walls',
  low: 'the low walls',
  beam: 'the beams',
  stairs: 'the stairs',
  ladder: 'the ladders',
  roof: 'the roof',
};
const STAGE_FIT: Record<ExtraSlot, string> = {
  gutter: 'the gutters',
  chimney: 'the chimney',
  wiring: 'the wiring',
  plumbing: 'the plumbing',
};
export const stageOf = (item: WorkItem): string => (item.kind === 'piece' ? STAGE_FRAME[item.piece.kind] : STAGE_FIT[item.slot]);

const USES: Record<RoomUse, { name: string; kind: string; tags: string[]; text: string }> = {
  living: { name: 'Living room', kind: 'living', tags: ['relax', 'social'], text: 'You know what is behind every wall of it.' },
  kitchen: { name: 'Kitchen', kind: 'kitchen', tags: ['kitchen', 'cook', 'food'], text: 'The worktop is exactly as high as you wanted it.' },
  bedroom: { name: 'Bedroom', kind: 'bedroom', tags: ['bed', 'sleep', 'clothes'], text: 'It still smells faintly of new wood.' },
  bathroom: { name: 'Bathroom', kind: 'bathroom', tags: ['shower', 'bath'], text: 'Small, tiled and all your own.' },
  study: { name: 'Study', kind: 'study', tags: ['desk', 'quiet'], text: 'A room for one chair and a door that shuts.' },
  workshop: { name: 'Workshop', kind: 'workshop', tags: ['workshop'], text: 'Everything has its hook. Most of it hangs on somebody else’s.' },
  hall: { name: 'Hall', kind: 'hall', tags: [], text: 'Coats, boots, and the way to everywhere else.' },
};
export const USE_NAMES = Object.fromEntries(Object.entries(USES).map(([k, v]) => [k, v.name])) as Record<RoomUse, string>;

/** A ground-floor exterior door (between a closed room and outdoors or an open porch), preferring one facing south. */
export function exteriorDoor(f: Frame): Placed | null {
  const closed = new Set<string>();
  for (const r of roomsIn(f)) if (r.level === 0 && r.closed) for (const [x, z] of r.squares) closed.add(`${x}:${z}`);
  const inside = (x: number, z: number) => (closed.size ? closed.has(`${x}:${z}`) : !!f[`floor:0:${x}:${z}`] || !!f[`footing:0:${x}:${z}`]);
  const doors = Object.values(f).filter((p) => {
    if (p.kind !== 'wall' || p.level !== 0 || p.opening !== 'door') return false;
    const [[ax, az], [bx, bz]] = besideEdge(p.x, p.z, p.axis ?? 'x') as [[number, number], [number, number]];
    return inside(ax, az) !== inside(bx, bz);
  });
  if (!doors.length) return null;
  const south = doors.find((p) => p.axis === 'x' && inside(p.x, p.z - 1) && !inside(p.x, p.z));
  return south ?? doors[0]!;
}

/** The rooms of a house, found from its walls: the one behind the front door first. */
export function roomsOfHouse(
  h: Pick<House, 'frame' | 'uses'>,
): { def: RoomDef & { at: NonNullable<RoomDef['at']> }; level: number; squares: readonly (readonly [number, number])[] }[] {
  const found = roomsIn(h.frame).filter((r) => r.closed && r.covered);
  const b = frameBounds(h.frame);
  const door = exteriorDoor(h.frame);
  const doorSides = door ? besideEdge(door.x, door.z, door.axis ?? 'x') : [];
  const isEntry = (r: (typeof found)[number]) =>
    r.level === 0 && (doorSides.some(([dx, dz]) => r.squares.some(([x, z]) => x === dx && z === dz)) || r.doors > 0);
  const firstIdx = Math.max(0, found.findIndex(isEntry));
  const sorted = [...found].sort((a, c) => {
    const aFirst = a === found[firstIdx] ? 1 : 0;
    const cFirst = c === found[firstIdx] ? 1 : 0;
    return a.level - c.level || cFirst - aFirst;
  });
  const count: Partial<Record<RoomUse, number>> = {};
  return sorted.map((r) => {
    const tally = new Map<RoomUse, number>();
    for (const [x, z] of r.squares) {
      const use = h.uses?.[`${r.level}:${x}:${z}`];
      if (use) tally.set(use, (tally.get(use) ?? 0) + 1);
    }
    const use: RoomUse = [...tally.entries()].sort((a, c) => c[1] - a[1])[0]?.[0] ?? (r.level ? 'bedroom' : 'living');
    const u = USES[use];
    const n = (count[use] = (count[use] ?? 0) + 1);
    const xs = r.squares.map(([x]) => x);
    const zs = r.squares.map(([, z]) => z);
    const [rx0, rx1, rz0, rz1] = [Math.min(...xs), Math.max(...xs) + 1, Math.min(...zs), Math.max(...zs) + 1];
    const def = {
      id: n > 1 ? `${use}-${n}` : use,
      name: n > 1 ? `${u.name} ${n}` : u.name,
      kind: u.kind,
      description: u.text,
      tags: u.tags,
      ...(r.level ? { level: r.level } : {}),
      at: { x: (rx0 - b.x0) * UNIT, z: (rz0 - b.z0) * UNIT, w: (rx1 - rx0) * UNIT, d: (rz1 - rz0) * UNIT },
    };
    return { def, level: r.level, squares: r.squares };
  });
}

/** The home a finished house is. */
export function placeOfHouse(game: Game, h: House): Place {
  const rooms: RoomDef[] = roomsOfHouse(h).map((r) => r.def);
  const uses = new Set(rooms.map((r) => r.kind as RoomUse));
  const kit = kitOf(game.world);
  const wired = kit !== 'medieval';
  const fitDone = (slot: ExtraSlot) => !!h.fittings?.[slot]?.done;
  const cls = classCaps(h.buildingClass);
  const classTag = h.buildingClass && h.buildingClass !== 'house' ? [cls.placeKind, h.buildingClass] : [];
  return {
    id: `house.${h.id}`,
    name: h.name,
    district: h.district,
    kind: cls.placeKind,
    viewpoint: 'interior',
    tags: [
      WILD_PLACE,
      OWN_HOUSE,
      'home',
      'cottage',
      ...classTag,
      ...(h.buildingClass === 'habitat-dome' ? [h.breach ? 'depressurized' : 'pressurized', 'safe-house', 'breathers'] : []),
      ...(h.buildingClass === 'launch-pad' ? ['launch-site', 'safe-house', 'breathers'] : []),
      ...(h.buildingClass === 'realm-portal' ? ['realm-portal', 'launch-site', 'safe-house', 'breathers'] : []),
      ...(uses.has('kitchen') ? ['kitchen'] : []),
      ...(uses.has('bedroom') || uses.has('living') ? ['bed'] : []),
      ...(uses.has('bathroom') ? ['shower'] : []),
      ...(uses.has('workshop') ? ['workshop'] : []),
      ...(wired && fitDone('wiring') ? ['tv'] : wired ? ['no-wiring'] : []),
      ...(wired && !fitDone('plumbing') ? ['no-pipes'] : []),
    ],
    description: 'A building of your own, and you were there for every bit of it.',
    public: false,
    owner: h.own,
    rooms,
  };
}

/** Ready-made drawings. Any mod can add one; `parts` says what it is made of where that isn't what is usual. */
export interface ReadyPlan {
  id: Id;
  label: string;
  description: string;
  kits?: readonly string[];
  plan: Omit<HousePlan, 'parts'>;
  parts?: Partial<Record<Slot, Id>>;
}
export const READY: readonly ReadyPlan[] = [
  {
    id: 'cabin',
    label: 'One-room cabin',
    description: 'A room, a stove and a corner to wash in. Six metres by six.',
    plan: { w: 2, d: 2, floors: [['kt', 'aa']], rooms: { a: 'living', k: 'kitchen', t: 'bathroom' }, open: { '0:s:0': 'door', '0:s:1': 'window', '0:n:0': 'window', '0:w:1': 'window', '0:e:1': 'window' } },
  },
  {
    id: 'cottage',
    label: 'Cottage',
    description: 'Four rooms on one floor, with the kitchen at the back.',
    plan: { w: 4, d: 2, floors: [['kkbb', 'aatt']], rooms: { a: 'living', k: 'kitchen', b: 'bedroom', t: 'bathroom' }, open: { '0:s:0': 'window', '0:s:1': 'door', '0:s:3': 'window', '0:n:0': 'window', '0:n:2': 'window', '0:n:3': 'window', '0:w:1': 'window', '0:e:0': 'window' } },
  },
  {
    id: 'two-storey',
    label: 'Two-storey house',
    description: 'Living downstairs, sleeping upstairs, and a room to spare.',
    plan: { w: 3, d: 3, floors: [['kkt', 'aah', 'aah'], ['bbc', 'bbc', 'ddd']], rooms: { a: 'living', k: 'kitchen', t: 'bathroom', h: 'hall', b: 'bedroom', c: 'study', d: 'bedroom' }, open: { '0:s:0': 'wide', '0:s:2': 'door', '0:n:0': 'window', '0:n:2': 'window', '0:w:1': 'window', '1:s:0': 'window', '1:s:2': 'window', '1:n:0': 'window', '1:e:0': 'window', '1:w:1': 'window' } },
  },
  {
    id: 'workshop-house',
    label: 'House with a workshop',
    description: 'A big room to make things in, and a smaller one to sleep in.',
    plan: { w: 4, d: 3, floors: [['kkbb', 'aabb', 'aaww']], rooms: { a: 'living', k: 'kitchen', b: 'bedroom', w: 'workshop' }, open: { '0:s:0': 'window', '0:s:1': 'door', '0:s:2': 'wide', '0:s:3': 'window', '0:n:1': 'window', '0:n:2': 'window', '0:e:0': 'window', '0:w:1': 'window' } },
  },
]; // prettier-ignore

/** What people here would usually build it of: the first of every kind, unless the drawing says otherwise. */
export function usualParts(game: Game, asked: Partial<Record<Slot, Id>> = {}): HousePlan['parts'] {
  const kit = kitOf(game.world);
  const age = trackAgeIdOf(game.world, 'building', game);
  const tags = timelineTagsOf(game.world, game);
  const preferred: Partial<Record<Slot, Id>> = {
    ...(USUAL[kit] ?? {}),
    ...(age === 'primitive'
      ? { footing: 'footing.rammed-earth', wall: 'wall.adobe', roof: 'roof.hide', chimney: 'chimney.firepit' }
      : age === 'steam'
        ? { wall: 'wall.mill-brick', post: 'post.cast-iron', beam: 'beam.wrought-iron', chimney: 'chimney.boiler' }
        : age === 'electric'
          ? { wall: 'wall.reinforced-concrete', wiring: 'wiring.knob-tube' }
          : {}),
    ...(tags.includes('steampunk')
      ? { wall: 'wall.brass-riveted', post: 'post.brass-clockwork', beam: 'beam.brass-truss', roof: 'roof.copper-dome', wiring: 'wiring.pneumatic' }
      : tags.includes('solarpunk')
        ? { wall: 'wall.mass-timber', post: 'post.glulam', beam: 'beam.glulam', roof: 'roof.living', wiring: 'wiring.microgrid' }
        : tags.includes('arcane')
          ? {
              wall: 'wall.rune-stone',
              post: 'post.crystal-pillar',
              roof: 'roof.slate-spire',
              wiring: 'wiring.crystal-conduit',
              plumbing: 'plumbing.alchemy-cistern',
            }
          : {}),
  };
  const out: HousePlan['parts'] = {};
  for (const slot of SLOTS_ALL) {
    const all = partsFor(game, slot);
    const usual = all.find((p) => p.id === asked[slot]) ?? all.find((p) => p.id === preferred[slot]) ?? all[0];
    if (usual) out[slot] = usual.id;
  }
  if (kit === 'medieval' || age === 'primitive') delete out.gutter;
  return out;
}
const USUAL: Record<string, Partial<Record<Slot, Id>>> = {
  modern: { wall: 'wall.frame', roof: 'roof.tiles', post: 'post.wood', beam: 'beam.wood', ladder: 'ladder.wood' },
  medieval: {
    footing: 'footing.stone',
    wall: 'wall.wattle',
    roof: 'roof.thatch',
    inner: 'inner.boards',
    post: 'post.wood',
    beam: 'beam.wood',
    ladder: 'ladder.wood',
  },
  ruined: {
    footing: 'footing.posts',
    wall: 'wall.salvage',
    roof: 'roof.sheet',
    inner: 'inner.boards',
    post: 'post.wood',
    beam: 'beam.wood',
    ladder: 'ladder.wood',
  },
  'sci-fi': { post: 'post.hull', beam: 'beam.hull', ladder: 'ladder.metal' },
  station: { post: 'post.hull', beam: 'beam.hull', ladder: 'ladder.metal' },
  otherworld: { post: 'post.hull', beam: 'beam.hull', ladder: 'ladder.metal' },
  lunar: { post: 'post.hull', beam: 'beam.hull', ladder: 'ladder.metal' },
  martian: { post: 'post.hull', beam: 'beam.hull', ladder: 'ladder.metal' },
  fey: { post: 'post.wood', beam: 'beam.wood', ladder: 'ladder.wood' },
};
export const readyPlans = (game: Game): { ready: ReadyPlan; plan: HousePlan; draft: HouseDraft }[] =>
  (game.content.customRegistry<ReadyPlan>('house-plans')?.all() ?? [])
    .filter((r) => !r.kits || r.kits.includes(kitOf(game.world)))
    .map((ready) => {
      const plan: HousePlan = { ...structuredClone(ready.plan), parts: usualParts(game, ready.parts) };
      return { ready, plan, draft: draftFromPlan(plan) };
    });

/** Maps a 1.5 m framed piece back to its legacy 3 m piece id for `0.1.0 -> 0.2.0` migration. */
function legacyIdOf(p: Placed, plan: HousePlan): string | null {
  const [W, D] = [plan.w * (CELL / UNIT), plan.d * (CELL / UNIT)];
  if (p.kind === 'footing') return `f:${Math.floor(p.x / 2)}:${Math.floor(p.z / 2)}`;
  if (p.kind === 'floor') return `d:${p.level}:${Math.floor(p.x / 2)}:${Math.floor(p.z / 2)}`;
  if (p.kind === 'roof') return `r:${Math.floor(p.x / 2)}:${Math.floor(p.z / 2)}`;
  if (p.kind === 'stairs') return `s:${p.level + 1}`;
  if (p.kind === 'wall') {
    if (p.axis === 'x' && p.z === 0) return `w:${p.level}:n:${Math.floor(p.x / 2)}`;
    if (p.axis === 'x' && p.z === D) return `w:${p.level}:s:${Math.floor(p.x / 2)}`;
    if (p.axis === 'z' && p.x === 0) return `w:${p.level}:w:${Math.floor(p.z / 2)}`;
    if (p.axis === 'z' && p.x === W) return `w:${p.level}:e:${Math.floor(p.z / 2)}`;
    if (p.axis === 'x') return `i:${p.level}:${Math.floor(p.x / 2)}:${Math.floor((p.z - 1) / 2)}:s`;
    return `i:${p.level}:${Math.floor((p.x - 1) / 2)}:${Math.floor(p.z / 2)}:e`;
  }
  return null;
}

const isLegacyHouse = (raw: unknown): raw is Record<string, unknown> & { plan: HousePlan; todo?: string[]; at: { x: number; z: number } } =>
  !!raw && typeof raw === 'object' && 'plan' in raw && !('frame' in raw);

/** Convert a `0.1.0` drawing-based house into a `0.2.0` piece-based house. Idempotent for already-migrated houses. */
export function migrateHouse(raw: unknown, book: PartBook): House {
  if (!isLegacyHouse(raw)) return raw as House;
  const plan = raw.plan;
  const todo = new Set<string>(Array.isArray(raw.todo) ? raw.todo : []);
  const all = framed(plan);
  const frame: Record<string, Placed> = {};
  const draft: Record<string, Placed> = {};
  const oldWorn = (raw.worn as Record<string, number> | undefined) ?? {};
  const worn: Record<string, number> = {};
  for (const [id, piece] of Object.entries(all)) {
    const oldId = legacyIdOf(piece, plan);
    if (oldId && !todo.has(oldId)) {
      frame[id] = piece;
      if (oldWorn[oldId] !== undefined) worn[id] = oldWorn[oldId]!;
    } else draft[id] = piece;
  }
  // Ensure the built frame is self-supporting.
  const up = stillUp(frame, reachOf(book));
  for (const [id, piece] of Object.entries(frame)) {
    if (!up.has(id)) {
      delete frame[id];
      draft[id] = piece;
      delete worn[id];
    }
  }
  const fittings: Partial<Record<ExtraSlot, Fitting>> = {};
  const fitId: Record<ExtraSlot, string> = { gutter: 'g:n', chimney: 'c', wiring: 'e', plumbing: 'p' };
  for (const slot of EXTRAS) {
    const part = plan.parts[slot];
    if (!part) continue;
    const done = slot === 'gutter' ? !todo.has('g:n') && !todo.has('g:s') : !todo.has(fitId[slot]);
    fittings[slot] = { part, done };
  }
  const out: House = {
    id: String(raw.id),
    own: String(raw.own),
    name: String(raw.name),
    at: { x: raw.at.x - (plan.w * CELL) / 2, z: raw.at.z - (plan.d * CELL) / 2 },
    district: String(raw.district),
    frame,
    draft,
    ...(Object.keys(fittings).length ? { fittings } : {}),
    uses: planUses(plan),
    into: 0,
    stock: structuredClone((raw.stock as Record<Id, number> | undefined) ?? {}),
    ...(raw.coming ? { coming: structuredClone(raw.coming as House['coming']) } : {}),
    ...(raw.crew ? { crew: structuredClone(raw.crew as House['crew']) } : {}),
    worn,
    at0: Number(raw.at0 ?? 0),
    ...(raw.place ? { place: String(raw.place) } : {}),
  };
  return out;
}

/** Migrate all saved `0.1.0` houses and drawings in a world. */
export function migrateHouses(world: World, content: Content): void {
  const reg = content.customRegistry<{ id: Id; spans?: number; slot: Slot }>('building-parts');
  const book: PartBook = (id) => (id ? (reg?.get(id) as ReturnType<PartBook>) : undefined);
  const rawHouses = world.flags.houses as unknown as Record<string, unknown> | undefined;
  if (rawHouses && typeof rawHouses === 'object') {
    const next: Record<string, House> = {};
    for (const [id, h] of Object.entries(rawHouses)) next[id] = migrateHouse(h, book);
    world.flags.houses = next as never;
  }
  for (const ch of Object.values(world.characters)) {
    const drawn = ch.flags.houseDrawing as unknown;
    if (drawn && typeof drawn === 'object' && 'floors' in drawn && !('frame' in drawn)) {
      ch.flags.houseDrawing = draftFromPlan(drawn as HousePlan) as never;
    }
  }
}

type Saved =
  | { house: House }
  | { gone: string }
  | { id: string; patch: Partial<House>; drop?: (keyof House)[] }
  | { id: string; put: Placed; built?: boolean }
  | { id: string; remove: string[] }
  | { id: string; paint: { piece: string; c?: string } }
  | Step;

/** Work that was done: which pieces/fittings are finished, how far the next one is, and what was used up. */
export interface Step {
  id: string;
  done: string[];
  into: number;
  working?: string;
  use: Record<Id, number>;
  worn?: Record<string, number>;
  bill?: number;
}
export function registerHouses(api: ModApi): void {
  api.event<Saved>({
    id: 'building.house',
    noise: true,
    reduce(world, d) {
      const all = { ...housesOf(world) };
      if ('house' in d) all[d.house.id] = structuredClone(d.house);
      else if ('gone' in d) delete all[d.gone];
      else {
        const h = all[d.id];
        if (!h) return;
        if ('patch' in d) {
          const next = { ...h, ...structuredClone(d.patch) };
          for (const k of d.drop ?? []) delete next[k];
          all[d.id] = next;
        } else if ('put' in d) {
          const fid = frameId(d.put);
          const frame = { ...h.frame };
          const draft = { ...h.draft };
          if (d.built) {
            frame[fid] = structuredClone(d.put);
            delete draft[fid];
          } else {
            draft[fid] = structuredClone(d.put);
            delete frame[fid];
          }
          all[d.id] = { ...h, frame, draft };
        } else if ('remove' in d) {
          const frame = { ...h.frame };
          const draft = { ...h.draft };
          const worn = { ...h.worn };
          let { working, into } = h;
          for (const rid of d.remove) {
            delete frame[rid];
            delete draft[rid];
            delete worn[rid];
            if (working === rid) {
              working = undefined;
              into = 0;
            }
          }
          const next: House = { ...h, frame, draft, worn, into };
          if (working) next.working = working;
          else delete next.working;
          all[d.id] = next;
        } else if ('paint' in d) {
          const { piece, c } = d.paint;
          const apply = (src: Frame): Frame => {
            const p = src[piece];
            if (!p) return src;
            const copy: Placed = { ...p };
            if (c) copy.c = c;
            else delete copy.c;
            return { ...src, [piece]: copy };
          };
          all[d.id] = { ...h, frame: apply(h.frame), draft: apply(h.draft) };
        } else {
          const frame = { ...h.frame };
          const draft = { ...h.draft };
          const fittings = h.fittings ? { ...h.fittings } : undefined;
          for (const doneId of d.done) {
            if (doneId.startsWith('fit:') && fittings) {
              const slot = doneId.slice(4) as ExtraSlot;
              if (fittings[slot]) fittings[slot] = { ...fittings[slot]!, done: true };
            } else if (draft[doneId]) {
              frame[doneId] = draft[doneId]!;
              delete draft[doneId];
            }
          }
          const stock = { ...h.stock };
          for (const [id, n] of Object.entries(d.use)) if ((stock[id] = (stock[id] ?? 0) - n) <= 0) delete stock[id];
          const next: House = {
            ...h,
            frame,
            draft,
            ...(fittings ? { fittings } : {}),
            into: d.into,
            stock,
            worn: { ...h.worn, ...d.worn },
            ...(h.crew && d.bill ? { crew: { ...h.crew, bill: h.crew.bill + d.bill } } : {}),
          };
          if (d.into > 0 && d.working) next.working = d.working;
          else delete next.working;
          all[d.id] = next;
        }
      }
      world.flags.houses = all as never;
    },
  });
  /** The drawing somebody has on their table. Accepts legacy `{ plan }` so old logs still replay. */
  api.event<{ who: Id; draft?: HouseDraft; plan?: HousePlan }>({
    id: 'building.drawing',
    noise: true,
    reduce(world, d) {
      const c = world.characters[d.who];
      if (!c) return;
      const saved = d.draft ? structuredClone(d.draft) : d.plan ? draftFromPlan(d.plan) : undefined;
      if (saved) c.flags.houseDrawing = saved as never;
    },
  });
}
export const patchHouse = (game: Game, id: string, patch: Partial<House>, drop: (keyof House)[] = []): void => {
  game.emit('building.house', { id, patch, ...(drop.length ? { drop } : {}) });
};
export const drawingOf = (game: Game, who: Id): HouseDraft | null => {
  const raw = game.char(who).flags.houseDrawing as unknown;
  if (!raw || typeof raw !== 'object') return null;
  if ('frame' in raw) return raw as HouseDraft;
  if ('floors' in raw) return draftFromPlan(raw as HousePlan);
  return null;
};

export function newHouse(game: Game, who: Id, spot: { x: number; z: number; district: Id }, draft: HouseDraft): House {
  const first = game.char(who).name.split(' ')[0]!;
  const b = frameBounds(draft.frame);
  const at = { x: spot.x - ((b.x0 + b.x1) * UNIT) / 2, z: spot.z - ((b.z0 + b.z1) * UNIT) / 2 };
  const fittings: Partial<Record<ExtraSlot, Fitting>> = {};
  for (const slot of EXTRAS) if (draft.fittings?.[slot]) fittings[slot] = { part: draft.fittings[slot]!, done: false };
  const distTrad = resolveDistrictTraditionForWorld(game.world, spot.district);
  const explicitTrad = draft.scaleTradition && (draft.scaleTradition !== 'standard' || distTrad.id !== 'standard') ? draft.scaleTradition : undefined;
  return {
    id: `${Math.round(spot.x * 10)}.${Math.round(spot.z * 10)}`,
    own: who,
    name: `${first}${first.endsWith('s') ? '’' : '’s'} ${draft.buildingClass && draft.buildingClass !== 'house' ? classCaps(draft.buildingClass).label.toLowerCase() : 'house'}`,
    at,
    district: spot.district,
    ...(draft.buildingClass ? { buildingClass: draft.buildingClass } : {}),
    ...(explicitTrad ? { scaleTradition: explicitTrad } : {}),
    frame: {},
    draft: structuredClone(draft.frame),
    ...(Object.keys(fittings).length ? { fittings } : {}),
    ...(draft.uses ? { uses: { ...draft.uses } } : {}),
    ...(draft.furnish ? { furnish: structuredClone(draft.furnish) } : {}),
    into: 0,
    stock: {},
    worn: {},
    at0: game.world.time,
  };
}

const samePiece = (a: Placed, b: Placed): boolean =>
  a.kind === b.kind && a.part === b.part && a.opening === b.opening && a.to === b.to && a.step === b.step && a.c === b.c;

/** The same house by another draft: standing pieces that stay unchanged stay up, and the rest becomes blueprint work. */
export function altered(
  game: Game,
  h: House,
  next: HouseDraft,
): Pick<House, 'frame' | 'draft' | 'fittings' | 'uses' | 'into' | 'worn' | 'buildingClass' | 'scaleTradition' | 'furnish'> {
  const kept: Record<string, Placed> = {};
  for (const [id, p] of Object.entries(next.frame)) {
    const old = h.frame[id];
    if (old && samePiece(old, p)) kept[id] = old;
  }
  const up = stillUp(kept, reachOf(partBook(game)));
  const frame: Record<string, Placed> = {};
  const draft: Record<string, Placed> = {};
  for (const [id, p] of Object.entries(next.frame)) {
    if (up.has(id)) frame[id] = kept[id]!;
    else draft[id] = structuredClone(p);
  }
  const fittings: Partial<Record<ExtraSlot, Fitting>> = {};
  for (const slot of EXTRAS) {
    const part = next.fittings?.[slot];
    if (!part) continue;
    const prev = h.fittings?.[slot];
    fittings[slot] = { part, done: !!prev && prev.done && prev.part === part };
  }
  // Rooms somebody lives in already stay the way they are.
  const lived = h.place ? roomsOfHouse(h) : [];
  const furnish = next.furnish?.rooms.filter((r) => !lived.some((q) => q.level === r.level && q.squares.some(([x, z]) => x === r.x && z === r.z)));
  const cls = next.buildingClass ?? h.buildingClass;
  const distTrad = resolveDistrictTraditionForWorld(game.world, h.district);
  const rawTrad = next.scaleTradition;
  const explicitTrad = rawTrad && (rawTrad !== 'standard' || distTrad.id !== 'standard') ? rawTrad : undefined;
  return {
    frame,
    draft,
    ...(cls ? { buildingClass: cls } : {}),
    ...(explicitTrad ? { scaleTradition: explicitTrad } : {}),
    ...(Object.keys(fittings).length ? { fittings } : {}),
    ...(next.uses ? { uses: { ...next.uses } } : {}),
    ...(furnish?.length ? { furnish: { ...structuredClone(next.furnish!), rooms: structuredClone(furnish) } } : {}),
    into: 0,
    worn: Object.fromEntries(Object.entries(h.worn).filter(([id]) => id in frame)),
  };
}
