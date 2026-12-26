// A house somebody is having built or has built: where it stands, what it is meant to be, and how far it has got.
import { type Game, type Id, type ModApi, type Place, type RoomDef, type World } from '@lifesim/engine';
import { OWN_HOUSE, WILD_PLACE } from '@lifesim/mod-core-life';
import { kitOf, needsOf, partBook, partOf, partsFor, SOLD, spansOf, type PartNeed } from './parts';
import { CELL, entryRoom, NEEDED, piecesOf, roomBoxes, type HousePlan, type Piece, type RoomUse, type Slot } from './plan';

export interface House {
  id: string;
  own: Id;
  name: string;
  /** The middle of it. Its front looks south. */
  at: { x: number; z: number };
  district: Id;
  plan: HousePlan;
  /** Pieces still to come, in the order they are built, and the hours that have gone into the first of them. */
  todo: string[];
  into: number;
  /** Building material lying beside it. */
  stock: Record<Id, number>;
  coming?: { at: number; items: Record<Id, number> }[];
  /** Hired builders, and what they have not been paid yet. */
  crew?: { since: number; bill: number };
  /** Pieces that aren't as good as new, 0 to 100. */
  worn: Record<string, number>;
  at0: number;
  /** The home it became. */
  place?: Id;
}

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
  /** The most squares there is room for. */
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

export const allPieces = (game: Game, plan: HousePlan): Piece[] => piecesOf(plan, spansOf(plan, partBook(game)));
/** The pieces that are up. */
export function madeOf(game: Game, h: House): Set<string> {
  const todo = new Set(h.todo);
  return new Set(
    allPieces(game, h.plan)
      .map((p) => p.id)
      .filter((id) => !todo.has(id)),
  );
}
/** Whether it keeps the rain out and has a door: somebody could live in it. */
export const livable = (game: Game, h: House): boolean => {
  const kinds = new Map(allPieces(game, h.plan).map((p) => [p.id, p.kind]));
  return !h.todo.some((id) => NEEDED.has(kinds.get(id)!));
};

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

export const pieceNeeds = (game: Game, h: Pick<House, 'plan'>, p: Piece): PartNeed[] => needsOf(h.plan, p, partBook(game), kitOf(game.world));
const sumNeeds = (lists: PartNeed[][]): PartNeed[] => {
  const all = new Map<string, PartNeed>();
  for (const n of lists.flat()) {
    const key = n.item ?? n.tag!;
    const was = all.get(key);
    all.set(key, { ...n, n: n.n + (was?.n ?? 0), label: was && was.label !== n.label ? was.label : n.label });
  }
  return [...all.values()];
};
/** The pieces still to come, first to last. The first has its material already once work on it has begun. */
export function toCome(game: Game, h: House): Piece[] {
  const by = new Map(allPieces(game, h.plan).map((p) => [p.id, p]));
  return h.todo.flatMap((id) => by.get(id) ?? []);
}
export const neededFor = (game: Game, h: House, pieces: readonly Piece[]): PartNeed[] =>
  sumNeeds(pieces.filter((p) => !(p.id === h.todo[0] && h.into > 0)).map((p) => pieceNeeds(game, h, p)));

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

/** Hours one piece takes in this world, for somebody who knows how. */
export const hoursFor = (game: Game, plan: HousePlan, p: Piece): number => {
  const hours = (partOf(plan, p, partBook(game))?.hours ?? 1) + (p.opening ? 1.5 : 0);
  return Math.round(hours * paceOf(game) * 100) / 100;
};
export const hoursLeft = (game: Game, h: House): number => Math.max(0, toCome(game, h).reduce((n, p) => n + hoursFor(game, h.plan, p), 0) - h.into);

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
  const real = left.reduce((n, p) => n + (partOf(h.plan, p, partBook(game))?.hours ?? 1), 0);
  return { hours: hoursLeft(game, h), goods: round(goods), hire: round(real * (tradeIn(game.world)?.hire ?? 0) * costOf(game)), needs };
}

/** The stages people talk about. */
const STAGE: Record<Slot, string> = {
  footing: 'the foundation',
  floor: 'the floors',
  wall: 'the walls',
  inner: 'the inner walls',
  stairs: 'the stairs',
  roof: 'the roof',
  gutter: 'the gutters',
  chimney: 'the chimney',
  wiring: 'the wiring',
  plumbing: 'the plumbing',
};
export const stageOf = (p: Pick<Piece, 'kind'>): string => STAGE[p.kind];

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

/** The home a finished house is: its rooms where the plan has them, the one behind the front door first. */
export function placeOfHouse(game: Game, h: House): Place {
  const first = entryRoom(h.plan);
  const boxes = [...(roomBoxes(h.plan) ?? [])].sort((a, b) => a.level - b.level || Number(b.key === first) - Number(a.key === first));
  const count: Partial<Record<RoomUse, number>> = {};
  const rooms: RoomDef[] = boxes.map((b) => {
    const u = USES[b.use];
    const n = (count[b.use] = (count[b.use] ?? 0) + 1);
    return {
      id: n > 1 ? `${b.use}-${n}` : b.use,
      name: n > 1 ? `${u.name} ${n}` : u.name,
      kind: u.kind,
      description: u.text,
      tags: u.tags,
      ...(b.level ? { level: b.level } : {}),
      at: { x: b.x * CELL, z: b.z * CELL, w: b.w * CELL, d: b.d * CELL },
    };
  });
  const uses = new Set(boxes.map((b) => b.use));
  const { parts } = h.plan;
  const done = (slot: Slot) => !!parts[slot] && !toCome(game, h).some((p) => p.kind === slot);
  const kit = kitOf(game.world);
  const wired = kit !== 'medieval';
  return {
    id: `house.${h.id}`,
    name: h.name,
    district: h.district,
    kind: 'home',
    viewpoint: 'interior',
    tags: [
      WILD_PLACE,
      OWN_HOUSE,
      'home',
      'cottage',
      ...(uses.has('kitchen') ? ['kitchen'] : []),
      ...(uses.has('bedroom') || uses.has('living') ? ['bed'] : []),
      ...(uses.has('bathroom') ? ['shower'] : []),
      ...(uses.has('workshop') ? ['workshop'] : []),
      ...(wired && done('wiring') ? ['tv'] : wired ? ['no-wiring'] : []),
      ...(wired && !done('plumbing') ? ['no-pipes'] : []),
    ],
    description: 'A house of your own, and you were there for every bit of it.',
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
  const out: HousePlan['parts'] = {};
  for (const slot of ['footing', 'floor', 'wall', 'inner', 'roof', 'gutter', 'stairs', 'chimney', 'wiring', 'plumbing'] as const) {
    const all = partsFor(game, slot);
    const usual = all.find((p) => p.id === asked[slot]) ?? all.find((p) => p.id === USUAL[kit]?.[slot]) ?? all[0];
    if (usual) out[slot] = usual.id;
  }
  if (kit === 'medieval') delete out.gutter;
  return out;
}
const USUAL: Record<string, Partial<Record<Slot, Id>>> = {
  modern: { wall: 'wall.frame', roof: 'roof.tiles' },
  medieval: { footing: 'footing.stone', wall: 'wall.wattle', roof: 'roof.thatch', inner: 'inner.boards' },
  ruined: { footing: 'footing.posts', wall: 'wall.salvage', roof: 'roof.sheet', inner: 'inner.boards' },
};
export const readyPlans = (game: Game): { ready: ReadyPlan; plan: HousePlan }[] =>
  (game.content.customRegistry<ReadyPlan>('house-plans')?.all() ?? [])
    .filter((r) => !r.kits || r.kits.includes(kitOf(game.world)))
    .map((ready) => ({ ready, plan: { ...structuredClone(ready.plan), parts: usualParts(game, ready.parts) } }));

type Saved = { house: House } | { gone: string } | { id: string; patch: Partial<House>; drop?: (keyof House)[] } | Step;
/** Work that was done: which pieces are finished, how far the next one is, and what was used up. */
export interface Step {
  id: string;
  done: string[];
  into: number;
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
        } else {
          const done = new Set(d.done);
          const stock = { ...h.stock };
          for (const [id, n] of Object.entries(d.use)) if ((stock[id] = (stock[id] ?? 0) - n) <= 0) delete stock[id];
          all[d.id] = {
            ...h,
            todo: h.todo.filter((id) => !done.has(id)),
            into: d.into,
            stock,
            worn: { ...h.worn, ...d.worn },
            ...(h.crew && d.bill ? { crew: { ...h.crew, bill: h.crew.bill + d.bill } } : {}),
          };
        }
      }
      world.flags.houses = all as never;
    },
  });
  /** The drawing somebody has on their table. */
  api.event<{ who: Id; plan: HousePlan }>({
    id: 'building.drawing',
    noise: true,
    reduce(world, d) {
      const c = world.characters[d.who];
      if (c) c.flags.houseDrawing = structuredClone(d.plan) as never;
    },
  });
}
export const patchHouse = (game: Game, id: string, patch: Partial<House>, drop: (keyof House)[] = []): void => {
  game.emit('building.house', { id, patch, ...(drop.length ? { drop } : {}) });
};
export const drawingOf = (game: Game, who: Id): HousePlan | null => (game.char(who).flags.houseDrawing as unknown as HousePlan | undefined) ?? null;

export function newHouse(game: Game, who: Id, spot: { x: number; z: number; district: Id }, plan: HousePlan): House {
  const first = game.char(who).name.split(' ')[0]!;
  return {
    id: `${Math.round(spot.x * 10)}.${Math.round(spot.z * 10)}`,
    own: who,
    name: `${first}${first.endsWith('s') ? '’' : '’s'} house`,
    at: { x: spot.x, z: spot.z },
    district: spot.district,
    plan,
    todo: allPieces(game, plan).map((p) => p.id),
    into: 0,
    stock: {},
    worn: {},
    at0: game.world.time,
  };
}

/** The same house by another drawing: what stays as it was stays up, and the rest is work. West wall and front stay where they are. */
export function altered(game: Game, h: House, plan: HousePlan): Pick<House, 'plan' | 'todo' | 'into' | 'at' | 'worn'> {
  const was = new Map(allPieces(game, h.plan).map((p) => [p.id, p]));
  const up = madeOf(game, h);
  const next = allPieces(game, plan);
  const same = (p: Piece) => {
    const old = was.get(p.id);
    return !!old && up.has(p.id) && old.opening === p.opening && h.plan.parts[p.kind] === plan.parts[p.kind];
  };
  const todo = next.filter((p) => !same(p)).map((p) => p.id);
  const ids = new Set(next.map((p) => p.id));
  return {
    plan,
    todo,
    into: 0,
    at: { x: h.at.x + ((plan.w - h.plan.w) * CELL) / 2, z: h.at.z - ((plan.d - h.plan.d) * CELL) / 2 },
    worn: Object.fromEntries(Object.entries(h.worn).filter(([id]) => ids.has(id) && !todo.includes(id))),
  };
}
