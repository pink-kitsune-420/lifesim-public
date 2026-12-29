// Chunked Infinite-World Map Database (`(cx, cy)` tiles of 512×512 world units).
// Curated cities & towns occupy contiguous chunks around `(0, 0)`, while panning outward
// seamlessly generates & caches deterministic highway, countryside, river, and coastal frontier chunks.

import { owns } from '@lifesim/engine';
import type { Game, Id, Place, World } from '@lifesim/engine';
import { hash32 } from '@lifesim/images';
import { mainStreetName, withNames } from './place-names';
import { AIRFIELD_KIND, airfieldLayout, airfieldTile, type Tile } from './airfields';
import { ARENAS, arenaLayout } from './arenas';
import type { BuildingArchetypeId } from './building-blueprint';
import { caveId, cavePlace, wildTileOf } from './caves';
import { countryside, inMountains, type Countryside } from './countryside';
import { CHUNK_METRES, METRES_PER_UNIT, WORLD_CHUNK_SIZE } from './land';
import { addMoorings, addSunken } from './waterside';
import { ROAD_KINDS, roadWidth, type RoadKindId } from './roads';
import { districtKitOf, isPlanned, settleDistrict, WORLD_KITS, type PlannedKit, type PlotSpace, type WorldKit, type WorldKitId } from './world-kits';
import { OPEN_SPACE } from '@lifesim/mod-spacecraft';
import { powerOf, type StationDef } from '@lifesim/mod-power';
import { placeSites, powerMap, sitesOf, stationLayout, weirLayout, type PowerMap, type Site } from './power-lines';
import { houseBox, houseOfPlace, housesOf } from '@lifesim/mod-building';
import { sewerDistrict, sewerPlace, waterOf } from '@lifesim/mod-water';
import { gasLayout, gasMap, type GasMap } from './gas-lines';
import { sewerMapForDistrict, waterMap, worksLayout, type WaterMap } from './water-lines';
import {
  groundsOf,
  savedTownPlan,
  surfaceLandmarksForGround,
  WILD_PLACE,
  type Ground,
  type GroundLand,
  type SavedPlot,
  type SavedTownPlan,
  type SurfaceLandmarkKind,
} from '@lifesim/mod-core-life';

export { WORLD_CHUNK_SIZE };

export type TownMapBiome = 'river-city' | 'harbour-town' | 'generic';
export type MapChunkKind = 'space' | 'city-district' | 'suburb' | 'highway' | 'water' | 'countryside' | 'coast';

export interface ChunkRoadSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Which kind of road, from `ROAD_KINDS`. */
  road: RoadKindId;
  /** Draws in to the width of this kind at its start (west or north) or end. */
  narrows?: { start?: RoadKindId; end?: RoadKindId };
  name?: string;
}

export interface ChunkLandmark {
  id: string;
  kind:
    | 'park'
    | 'water-body'
    | 'bridge'
    | 'grove'
    | 'pier'
    /** Where a boat or an aircraft anyone may take out waits; `what` it is. A `bay` is empty, for one of your own. */
    | 'mooring'
    /** Something lying on the bottom; `what` it is: `wreck`, `ruin` or `boat`. */
    | 'sunken'
    /** A boat at anchor, only to look at. */
    | 'ship'
    | 'lighthouse'
    | 'field'
    | 'hill'
    | 'signpost'
    | 'lake'
    | 'forest'
    | 'path'
    | 'crag'
    | 'cave'
    | 'stones'
    | 'ruin'
    | 'town-wall'
    | 'gatehouse'
    | 'tower'
    | 'paving'
    | 'prop';
  x: number;
  y: number;
  w?: number;
  h?: number;
  r?: number;
  label?: string;
  path?: string;
  /** What a path is made as, from `ROAD_KINDS`. */
  road?: RoadKindId;
  /** How high a hill or crag is, in metres. */
  rise?: number;
  /** A hill that is a mountain: bare rock and snow toward the top. */
  rocky?: boolean;
  /** A `prop` or `paving`: which one. */
  what?: string;
  /** Quarter turns a prop stands at. */
  turns?: number;
  /** A gatehouse in a wall that runs east-west. */
  across?: boolean;
  /** Explorable surface landmark / History Simulator ruin identifier. */
  landmarkId?: string;
  landmarkKind?: SurfaceLandmarkKind;
  discovered?: boolean;
}

export interface ChunkBuildingPlot {
  placeId: string;
  name: string;
  shortName: string;
  kind: string;
  districtId: string;
  /** Chunk-local center X (0..512). */
  x: number;
  /** Chunk-local center Y (0..512). */
  y: number;
  w: number;
  h: number;
  /** Which side its front door (and street) is on. */
  front: 'south' | 'north';
}

/** An unnamed neighbour that fills out a street: part of the scenery, not a venue. */
export interface ChunkInfillBuilding {
  x: number;
  y: number;
  w: number;
  h: number;
  floors: number;
  /** Which side its front door is on. */
  front: 'south' | 'north';
}

/** A building too large for a street, on ground of its own. */
export interface ChunkHall {
  id: Id;
  name: string;
  kind: string;
  archetype: BuildingArchetypeId;
  x: number;
  y: number;
  w: number;
  h: number;
  storeys: number;
}

export interface WorldMapChunk {
  key: string;
  worldId: string;
  cx: number;
  cy: number;
  kind: MapChunkKind;
  /** What grows and lies here, outside the towns. */
  nature?: Countryside;
  biome: TownMapBiome;
  /** What it is built from; a modern town has none. */
  kit?: WorldKitId;
  /** What the planet it is on looks like, where that has been said. */
  land?: GroundLand;
  /** In a town left to itself, the part somebody still looks after. */
  tended?: { x: number; y: number; w: number; h: number };
  /** The only floor there is, on a tile that hangs in space. */
  deck?: { x: number; y: number; w: number; h: number }[];
  districtId?: string;
  title: string;
  seed: number;
  roads: ChunkRoadSegment[];
  landmarks: ChunkLandmark[];
  plots: ChunkBuildingPlot[];
  infill: ChunkInfillBuilding[];
  /** Curated city/town chunks vs. procedurally generated outer frontier chunks. */
  curated: boolean;
  /** Laid out for one place in the open, with no streets or blocks. */
  field?: true;
  halls?: ChunkHall[];
  /** The power station, waterworks or sewage works that stands here. */
  works?: string;
}

export function visibleMapPlaces(world: World, currentPlaceId?: string): Place[] {
  const me = world.characters[world.playerId];
  const curId = currentPlaceId ?? me?.location;
  return Object.values(world.places).filter((p) => {
    const isPlayerOwned = p.id === me?.homeId || owns(p, world.playerId) || p.id === curId;
    if (p.tags.includes(WILD_PLACE) || p.id === OPEN_SPACE) return false;
    if (p.hidden && !isPlayerOwned) return false;
    if (p.tags.includes('private-npc') && !isPlayerOwned) return false;
    return true;
  });
}

/** The kit that lays out this world's towns, if one does. */
const planned = (kit: WorldKit | null): PlannedKit | null => (isPlanned(kit) ? kit : null);
/**
 * Pieces of ground that aren't joined lie this many tiles apart, side by side: far enough that none can be seen or
 * walked to from another, and near enough that places on them are still exact to the millimetre.
 */
const GROUND_SPAN = 64;
const groundOffset = (world: World, ground: Id | undefined): number =>
  ground ? Math.max(0, Object.keys(groundsOf(world)).indexOf(ground)) * GROUND_SPAN : 0;
/** The ground a tile is part of; null in a world that is all one piece. */
export const groundOfTile = (world: World, cx: number): Ground | null =>
  Object.values(groundsOf(world))[Math.max(0, Math.round(cx / GROUND_SPAN))] ?? Object.values(groundsOf(world)).at(-1) ?? null;
/** Whether a tile is a long way out from the ground it belongs to, on the way to where the next one lies. */
export function farOut(world: World, cx: number): boolean {
  const last = Object.keys(groundsOf(world)).length - 1;
  return last > 0 && Math.abs(cx - Math.max(0, Math.min(last, Math.round(cx / GROUND_SPAN))) * GROUND_SPAN) > 12;
}
const tileKitOf = (world: World, cx: number): WorldKit | null =>
  WORLD_KITS[(groundOfTile(world, cx)?.kit ?? world.flags.worldKit) as WorldKitId] ?? null;
const landOf = (world: World, cx: number): { land?: GroundLand } => {
  const land = groundOfTile(world, cx)?.land;
  return land ? { land } : {};
};
/** What a tile of an ordinary city is built from. */
const builtFrom = (world: World, chunk: WorldMapChunk): WorldMapChunk => {
  const kit = tileKitOf(world, chunk.cx);
  return kit && !chunk.kit ? { ...chunk, kit: kit.id } : chunk;
};

export function detectWorldBiome(world: World): TownMapBiome {
  if (isPlanned(WORLD_KITS[world.flags.worldKit as WorldKitId]) || Object.keys(groundsOf(world)).length) return 'generic';
  const districts = Object.values(world.districts);
  const places = Object.values(world.places);
  const hay = `${world.scenario} ${districts.map((d) => `${d.id} ${d.name}`).join(' ')}`.toLowerCase();
  if (hay.includes('harbour') || hay.includes('cliffs') || places.some((p) => p.kind === 'quay' || p.kind === 'market')) {
    return 'harbour-town';
  }
  if (hay.includes('riverside') || hay.includes('oldtown') || hay.includes('northgate')) {
    return 'river-city';
  }
  return 'generic';
}

const KNOWN_CITY_CHUNKS: Record<string, { cx: number; cy: number }> = {
  // Linden City 2×2 core metro chunks
  oldtown: { cx: 0, cy: 0 },
  riverside: { cx: 1, cy: 0 },
  northgate: { cx: 0, cy: -1 },
  eastfield: { cx: 1, cy: -1 },
  // Harrow Bay 3-chunk coastal strip
  harbour: { cx: 0, cy: 0 },
  hightown: { cx: 1, cy: 0 },
  cliffs: { cx: 2, cy: 0 },
};

function chunkKey(worldId: string, cx: number, cy: number): string {
  return `${worldId}:${cx}:${cy}`;
}

/** What the streets grow from. Shared worlds set their own, so everyone gets the same town. */
const townSeed = (world: World): number => (world.flags.townSeed as number | undefined) ?? (world.seed || 0);

function prng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function mapDistrictChunks(world: World): Map<string, { districtId: string; cx: number; cy: number }> {
  const out = new Map<string, { districtId: string; cx: number; cy: number }>();
  const used = new Set<string>();
  const raw = Object.values(world.districts);

  // Where this life already has them comes first, then the canonical city/town coordinates
  const saved = savedTownPlan(world).districts;
  for (const d of raw) {
    const at = saved[d.id];
    if (!at || used.has(`${at.cx}:${at.cy}`)) continue;
    used.add(`${at.cx}:${at.cy}`);
    out.set(d.id, { districtId: d.id, ...at });
  }
  for (const d of raw) {
    if (out.has(d.id)) continue;
    const known = d.tile ?? KNOWN_CITY_CHUNKS[d.id];
    if (known) {
      const cx = known.cx + groundOffset(world, d.ground);
      const coord = `${cx}:${known.cy}`;
      if (!used.has(coord)) {
        used.add(coord);
        out.set(d.id, { districtId: d.id, cx, cy: known.cy });
      }
    }
  }

  // Fallback for any custom / World Forge / Pack v2 districts: keep each ground in its own GROUND_SPAN band
  const unplaced = raw.filter((d) => !out.has(d.id));
  if (unplaced.length) {
    const byGround = new Map<string, typeof unplaced>();
    for (const d of unplaced) {
      const k = d.ground ?? '';
      const list = byGround.get(k) ?? [];
      list.push(d);
      byGround.set(k, list);
    }
    for (const [gKey, list] of byGround) {
      const baseX = groundOffset(world, gKey || undefined);
      list.sort((a, b) => (Math.abs(b.y - a.y) > 0.5 ? b.y - a.y : a.x - b.x));
      const cols = Math.max(1, Math.min(3, Math.ceil(Math.sqrt(list.length))));
      list.forEach((d, i) => {
        let cx = baseX + (i % cols);
        let cy = -Math.floor(i / cols);
        while (used.has(`${cx}:${cy}`)) {
          cx++;
          if (cx >= baseX + cols + 2) {
            cx = baseX;
            cy--;
          }
        }
        used.add(`${cx}:${cy}`);
        out.set(d.id, { districtId: d.id, cx, cy });
      });
    }
  }
  return out;
}

/** Half of each town road with its pavements, in map units. */
const AVENUE = roadWidth(ROAD_KINDS.avenue) / 2 / METRES_PER_UNIT;
const STREET = roadWidth(ROAD_KINDS.street) / 2 / METRES_PER_UNIT;
/** East-west streets that buildings front, as [y, half width]; the avenue first so the main venues sit on it. */
const FRONTAGES: readonly (readonly [number, number])[] = [
  [256, AVENUE],
  [120, STREET],
  [382, STREET],
];
/** The middle of each stretch of ground between the north-south streets. */
const BLOCKS: readonly number[] = [48, 179, 333, 464];
/** Two houses share a block's street front, this far either side of its middle. */
const SHARE = 22;
const HOUSE = { w: 40, h: 28 };
/** From the edge of the pavement to the wall. */
const STEP = 1;
/** Block order per street: a checkerboard first, so neighbouring map labels don't collide. */
const SLOT_ORDER: readonly (readonly [number, number])[] = [
  [0, 1],
  [0, 3],
  [1, 0],
  [1, 2],
  [2, 1],
  [2, 3],
  [0, 2],
  [0, 0],
  [1, 1],
  [1, 3],
  [2, 2],
  [2, 0],
];

interface Slot {
  x: number;
  y: number;
  w: number;
  h: number;
  front: 'south' | 'north';
}
/** Ground on a street front: `row` picks the street and `front` the side of it. */
function slotAt(row: number, x: number, front: 'south' | 'north', size: { w: number; h: number } = HOUSE): Slot {
  const [road, half] = FRONTAGES[row]!;
  return { x, y: front === 'south' ? road - half - STEP - size.h / 2 : road + half + STEP + size.h / 2, ...size, front };
}
const isOpen = (p: Place) => p.viewpoint === 'exterior' || p.kind === 'park';
const QUAY = { w: 70, h: 14 };

/** Every house slot, the best first: one per block along each street, then its neighbour, then across the road. */
const SLOTS: readonly Slot[] = [
  ...SLOT_ORDER.map(([r, b]) => slotAt(r, BLOCKS[b]! + ((r + b) % 2 ? SHARE : -SHARE), 'south')),
  ...SLOT_ORDER.map(([r, b]) => slotAt(r, BLOCKS[b]! - ((r + b) % 2 ? SHARE : -SHARE), 'south')),
  // The river or coast runs just below the last street.
  ...[0, 1].flatMap((r) => BLOCKS.flatMap((b) => [slotAt(r, b - SHARE, 'north'), slotAt(r, b + SHARE, 'north')])),
];

/** Where a saved plot belongs now that roads have their real width: the same street, side and block as before. */
function settled(p: Place, s: SavedPlot, taken: readonly Slot[]): Slot {
  if (p.kind === 'quay') return { x: s.x, y: 424, ...QUAY, front: 'north' };
  const gap = (row: number) => (FRONTAGES[row]![0] - s.y) * (s.front === 'south' ? 1 : -1);
  const row = [0, 1, 2].filter((r) => gap(r) > 0).sort((a, b) => gap(a) - gap(b))[0] ?? 0;
  if (isOpen(p)) return parkSlot(row, [...BLOCKS].sort((a, b) => Math.abs(a - s.x) - Math.abs(b - s.x))[0]!);
  // As large as it was built, whatever such a place would measure today.
  const lmSize = LANDMARK_SIZES[p.kind.toLowerCase()] && { w: s.w, h: s.h };
  // By the line of the pavement: a deep building has its middle further back than a house on the same street.
  const line = (o: Slot) => o.y + (o.front === 'south' ? o.h / 2 : -o.h / 2);
  function far(o: Slot) {
    return Math.abs(line(o) - line(slotAt(row, 0, s.front))) * 4 + Math.abs(o.x - s.x);
  }
  const pool = lmSize ? [...SLOT_ORDER.map(([r, b]) => slotAt(r, BLOCKS[b]!, s.front, lmSize)), ...SLOTS] : SLOTS;
  const near = pool.filter((o) => o.front === s.front).sort((a, b) => far(a) - far(b));
  return [...near, ...SLOTS].find((o) => !taken.some((t) => overlaps(o, t, 3))) ?? near[0]!;
}
const parkSlot = (row: number, x: number): Slot => slotAt(row, x, 'south', { w: 84, h: 72 });

/** What takes most of a block to itself, in map units: real sizes, as far as the streets leave room for them. */
const LANDMARK_SIZES: Readonly<Record<string, { w: number; h: number }>> = {
  stadium: { w: 88, h: 64 },
  arena: { w: 88, h: 64 },
  mansion: { w: 80, h: 60 },
  casino: { w: 88, h: 64 },
  theatre: { w: 88, h: 64 },
  theater: { w: 88, h: 64 },
  courthouse: { w: 74, h: 50 },
  jail: { w: 64, h: 46 },
  prison: { w: 88, h: 50 },
  factory: { w: 88, h: 60 },
  warehouse: { w: 84, h: 54 },
};

const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }, gap: number) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap;

/** Put every venue in a city block with its front door on a street, then fill the gaps with ordinary buildings. */
function layOutDistrict(
  places: readonly Place[],
  districtId: string,
  seed: number,
  saved: Readonly<Record<string, SavedPlot>> = {},
): { plots: ChunkBuildingPlot[]; infill: ChunkInfillBuilding[] } {
  const rnd = prng(seed);
  const maxLen = places.length > 6 ? 18 : 22;
  const plots: ChunkBuildingPlot[] = [];
  const taken: Slot[] = [];
  const put = (pl: Place, at: Slot) => {
    const shortName = pl.name.length > maxLen ? pl.name.slice(0, maxLen - 2).trimEnd() + '…' : pl.name;
    taken.push(at);
    plots.push({ placeId: pl.id, name: pl.name, shortName, kind: pl.kind, districtId, ...at });
  };
  // Everything already standing in this life stays where it is; newcomers get free ground. Parks need a whole block,
  // so they settle first.
  const old = places.filter((p) => saved[p.id]?.district === districtId).sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)));
  for (const p of old) put(p, settled(p, saved[p.id]!, taken));
  // Ground kept for a place that is closed or hidden for now.
  const known = new Set(places.map((p) => p.id));
  for (const [id, s] of Object.entries(saved))
    if (s.district === districtId && !known.has(id)) taken.push({ x: s.x, y: s.y, w: Math.min(s.w, 84), h: Math.min(s.h, 72), front: s.front });

  for (const p of places) {
    if (saved[p.id]?.district === districtId) continue;
    const lmSize = LANDMARK_SIZES[p.kind.toLowerCase()];
    const options: Slot[] =
      p.kind === 'quay'
        ? [210, 300, 390, 120].map((x) => ({ x, y: 424, ...QUAY, front: 'north' as const }))
        : lmSize
          ? [...SLOT_ORDER.map(([r, b]) => slotAt(r, BLOCKS[b]!, 'south', lmSize)), ...SLOTS]
          : [...(isOpen(p) ? SLOT_ORDER.map(([r, b]) => parkSlot(r, BLOCKS[b]!)) : []), ...SLOTS];
    const spare = SLOTS[plots.length % SLOTS.length]!;
    put(p, options.find((o) => !taken.some((t) => overlaps(o, t, 3))) ?? { ...spare, x: spare.x + 7 });
  }
  return { plots, infill: fillGaps(SLOTS, taken, rnd) };
}

/** Ordinary buildings wherever a street front is still empty. */
function fillGaps(
  slots: readonly { x: number; y: number; w: number; h: number; front: 'south' | 'north' }[],
  taken: readonly { x: number; y: number; w: number; h: number }[],
  rnd: () => number,
): ChunkInfillBuilding[] {
  const infill: ChunkInfillBuilding[] = [];
  for (const slot of slots) {
    const w = 30 + Math.round(rnd() * 8);
    const h = 21 + Math.round(rnd() * 6);
    const building = {
      x: slot.x + Math.round((rnd() - 0.5) * (HOUSE.w - w)),
      // Keep the front on the pavement line whatever the depth.
      y: slot.front === 'south' ? slot.y + (slot.h - h) / 2 : slot.y - (slot.h - h) / 2,
      w,
      h,
      floors: 2 + Math.floor(rnd() * 3),
      front: slot.front,
    };
    if (rnd() < 0.1 || [...taken, ...infill].some((b) => overlaps(building, b, 3))) continue;
    infill.push(building);
  }
  return infill;
}

function buildCityDistrictChunk(
  world: World,
  worldId: string,
  biome: TownMapBiome,
  districtId: string,
  cx: number,
  cy: number,
  places: Place[],
  isTown: (cx: number, cy: number) => boolean,
): WorldMapChunk {
  const dist = world.districts[districtId];
  const me = world.characters[world.playerId];
  const sortedPlaces = [...places].sort((a, b) => {
    if (a.id === me?.homeId) return -1;
    if (b.id === me?.homeId) return 1;
    if (a.viewpoint === 'exterior' && b.viewpoint !== 'exterior') return 1;
    if (b.viewpoint === 'exterior' && a.viewpoint !== 'exterior') return -1;
    return a.name.localeCompare(b.name);
  });

  // The avenues cross the middle of every tile, so neighbours always join up. Side streets run on into the next
  // district; at the edge of town they stop at the last corner, or just past the last house.
  const hasSouthWater = (biome === 'river-city' || biome === 'harbour-town') && cy === 0;
  const [west, east] = [isTown(cx - 1, cy) ? 0 : 6, isTown(cx + 1, cy) ? 512 : 506];
  const [north, south] = [isTown(cx, cy - 1) ? 0 : 120, isTown(cx, cy + 1) && !hasSouthWater ? 512 : 382];
  const into = (startsInTown: boolean, endsInTown: boolean): Pick<ChunkRoadSegment, 'narrows'> => ({
    narrows: { ...(startsInTown ? {} : { start: 'highway' }), ...(endsInTown ? {} : { end: 'highway' }) },
  });
  const roads: ChunkRoadSegment[] = [
    {
      ...into(isTown(cx - 1, cy), isTown(cx + 1, cy)),
      x1: 0,
      y1: 256,
      x2: 512,
      y2: 256,
      road: 'avenue',
      name: dist?.name ? mainStreetName(dist.name, districtKitOf(world, districtId)?.id) : 'Main Avenue',
    },
    {
      ...into(isTown(cx, cy - 1), isTown(cx, cy + 1) || (hasSouthWater && biome === 'harbour-town')),
      x1: 256,
      y1: 0,
      x2: 256,
      y2: hasSouthWater && biome === 'harbour-town' ? 382 : 512,
      road: 'avenue',
    },
    { x1: west, y1: 120, x2: east, y2: 120, road: 'street' },
    { x1: west, y1: 382, x2: east, y2: 382, road: 'street' },
    { x1: 112, y1: north, x2: 112, y2: south, road: 'street' },
    { x1: 400, y1: north, x2: 400, y2: south, road: 'street' },
  ];

  const landmarks: ChunkLandmark[] = [];
  if (biome === 'river-city' && cy === 0) {
    // Winding river across the lower band of Old Town (0,0) and Riverside (1,0), bridged cleanly at x=256
    const yLeft = cx === 0 ? 446 : 430;
    const yRight = cx === 0 ? 430 : 444;
    landmarks.push({
      id: `river-${cx}-${cy}`,
      kind: 'water-body',
      x: 0,
      y: yLeft,
      path: `M -8 ${yLeft} C 150 ${yLeft - 26}, 340 ${yRight + 24}, 520 ${yRight}`,
    });
    landmarks.push({ id: `bridge-${cx}-${cy}`, kind: 'bridge', x: 256, y: (yLeft + yRight) / 2, w: 2 * AVENUE, h: 36 });
  } else if (biome === 'harbour-town' && cy === 0) {
    // Southern sea coast across (0,0), (1,0), (2,0)
    landmarks.push({
      id: `coast-${cx}-${cy}`,
      kind: 'water-body',
      x: 0,
      y: 432,
      path: `M -6 432 Q 160 424, 320 434 T 518 432 L 518 520 L -6 520 Z`,
    });
    if (districtId === 'harbour') {
      landmarks.push({ id: 'harbour-pier', kind: 'pier', x: 210, y: 426, w: 86, h: 16 });
    }
    if (districtId === 'cliffs') {
      landmarks.push({ id: 'cliffs-light', kind: 'lighthouse', x: 464, y: 36, r: 14, label: 'Lighthouse' });
    }
  }

  const seed = hash32(`${worldId}|chunk|${cx}|${cy}|${townSeed(world)}`);
  const { plots, infill } = layOutDistrict(sortedPlaces, districtId, seed, savedTownPlan(world).places);
  for (const plot of plots)
    if (plot.kind === 'park') landmarks.push({ id: `park-${plot.placeId}`, kind: 'park', x: plot.x, y: plot.y, w: plot.w, h: plot.h });

  const isPrimaryGroundDistrict = !dist?.ground || Object.values(world.districts).find((d) => d.ground === dist.ground)?.id === districtId;
  if (isPrimaryGroundDistrict && (dist?.ground || (world.flags.worldHistory as { ruins?: unknown[] } | undefined)?.ruins?.length)) {
    for (const lm of surfaceLandmarksForGround(world, dist?.ground ?? null)) {
      if (lm.kind === 'history-ruin' || dist?.ground) {
        landmarks.push({
          id: lm.id,
          kind: 'prop',
          what: lm.prop,
          x: lm.x,
          y: lm.y,
          label: lm.name,
          landmarkId: lm.id,
          landmarkKind: lm.kind,
        });
      }
    }
  }

  return {
    key: chunkKey(worldId, cx, cy),
    worldId,
    cx,
    cy,
    kind: 'city-district',
    biome,
    districtId,
    title: dist?.name ?? districtId,
    seed,
    roads,
    landmarks,
    plots,
    infill,
    curated: true,
  };
}

/** A district of a world built from a kit, following the plan it names. */
function buildKitDistrictChunk(
  world: World,
  worldId: string,
  kit: PlannedKit,
  districtId: string,
  cx: number,
  cy: number,
  places: Place[],
): WorldMapChunk {
  const dist = world.districts[districtId];
  const me = world.characters[world.playerId];
  const plan = planOf(kit, dist?.layout);
  const seed = hash32(`${worldId}|chunk|${cx}|${cy}|${townSeed(world)}`);
  const saved = savedTownPlan(world).places;
  const here = [...places].sort((a, b) => Number(b.id === me?.homeId) - Number(a.id === me?.homeId) || (a.id < b.id ? -1 : 1));
  const standing: Record<string, PlotSpace> = {};
  for (const p of here) {
    const s = saved[p.id];
    if (s?.district === districtId) standing[p.id] = { x: s.x, y: s.y, w: s.w, h: s.h, front: s.front };
  }
  const reserved = Object.entries(saved)
    .filter(([id, s]) => s.district === districtId && !standing[id])
    .map(([, s]) => ({ x: s.x, y: s.y, w: s.w, h: s.h, front: s.front }));
  const { plots, infill } = settleDistrict(plan, here, standing, reserved, prng(seed));
  const landmarks: ChunkLandmark[] = structuredClone(plan.landmarks);
  const isPrimaryGroundDistrict = !dist?.ground || Object.values(world.districts).find((d) => d.ground === dist.ground)?.id === districtId;
  if (isPrimaryGroundDistrict) {
    for (const lm of surfaceLandmarksForGround(world, dist?.ground ?? null)) {
      landmarks.push({
        id: lm.id,
        kind: 'prop',
        what: lm.prop,
        x: lm.x,
        y: lm.y,
        label: lm.name,
        landmarkId: lm.id,
        landmarkKind: lm.kind,
      });
    }
  }
  return {
    key: chunkKey(worldId, cx, cy),
    worldId,
    cx,
    cy,
    kind: 'city-district',
    biome: 'generic',
    kit: kit.id,
    ...landOf(world, cx),
    ...(plan.tended ? { tended: plan.tended } : {}),
    ...(plan.deck ? { deck: plan.deck } : {}),
    districtId,
    title: dist?.name ?? districtId,
    seed,
    roads: structuredClone(plan.roads),
    landmarks,
    plots: plots.map(({ place, at }) => ({
      placeId: place.id,
      name: place.name,
      shortName: place.name.length > 22 ? place.name.slice(0, 20).trimEnd() + '…' : place.name,
      kind: place.kind,
      districtId,
      ...at,
    })),
    infill,
    curated: true,
  };
}
const planOf = (kit: PlannedKit, layout: string | undefined) => kit.plans[layout ?? kit.usual] ?? kit.plans[kit.usual]!;

/** In a kit world, whether a road from the nearest district along this row or column comes through a country tile. */
function roadComesBy(
  world: World,
  kit: PlannedKit,
  cities: ReadonlyMap<string, { cx: number; cy: number }>,
  cx: number,
  cy: number,
  axis: 'ns' | 'ew',
): boolean {
  const ground = groundOfTile(world, cx)?.id;
  const line = [...cities]
    .filter(([id]) => world.districts[id]?.ground === ground)
    .filter(([, c]) => (axis === 'ns' ? c.cx === cx : c.cy === cy))
    .map(([id, c]) => ({ open: planOf(kit, world.districts[id]?.layout).open, off: axis === 'ns' ? c.cy - cy : c.cx - cx }));
  const [before, after] = [
    line.filter((l) => l.off < 0).sort((a, b) => b.off - a.off)[0],
    line.filter((l) => l.off > 0).sort((a, b) => a.off - b.off)[0],
  ];
  return axis === 'ns' ? !!(before?.open.s || after?.open.n) : !!(before?.open.e || after?.open.w);
}

/** What decides the lie of the land outside town, the same whichever tile asks. */
const wilds = (world: World, worldId: string, biome: TownMapBiome, isTown: (cx: number, cy: number) => boolean) => ({
  hash: (name: string) => hash32(`${worldId}|${townSeed(world)}|${name}`),
  closed: (x: number, y: number) => isTown(x, y) || (biome === 'harbour-town' && y >= 1),
  waterSouth: (_x: number, y: number) => y === 0 && (biome === 'river-city' || biome === 'harbour-town'),
});

function buildOuterFrontierChunk(
  world: World,
  worldId: string,
  biome: TownMapBiome,
  cx: number,
  cy: number,
  isTown: (cx: number, cy: number) => boolean,
  cities: ReadonlyMap<string, { cx: number; cy: number }>,
): WorldMapChunk {
  const rawKit = tileKitOf(world, cx);
  const kit = planned(rawKit);
  const seed = hash32(`${worldId}|outer|${cx}|${cy}|${townSeed(world)}`);
  const rnd = prng(seed);
  const ground = groundOfTile(world, cx);
  if (ground?.adrift)
    return {
      key: chunkKey(worldId, cx, cy),
      worldId,
      cx,
      cy,
      kind: 'space',
      biome,
      ...(kit ? { kit: kit.id } : {}),
      title: 'Open space',
      seed,
      roads: [],
      landmarks: [],
      plots: [],
      infill: [],
      deck: [],
      curated: false,
    };

  // Harbour Town: chunks south of coast row (`cy >= 1`) are open sea chunks
  if (biome === 'harbour-town' && cy >= 1) {
    const boatX = Math.round(120 + rnd() * 270);
    const boatY = Math.round(120 + rnd() * 260);
    return {
      key: chunkKey(worldId, cx, cy),
      worldId,
      cx,
      cy,
      kind: 'water',
      biome,
      title: `Open Sea (${cx}, ${cy})`,
      seed,
      roads: [],
      landmarks: [
        { id: `sea-${cx}-${cy}`, kind: 'water-body', x: 0, y: 0, w: 512, h: 512 },
        ...(rnd() > 0.45 ? [{ id: `sail-${cx}-${cy}`, kind: 'ship' as const, x: boatX, y: boatY, w: 28, h: 10, label: 'Fishing boat' }] : []),
      ],
      plots: [],
      infill: [],
      curated: false,
    };
  }

  const middle = groundOffset(world, ground?.id);
  const distKm = Math.round(Math.hypot(cx - middle, cy) * 1.4);
  const roads: ChunkRoadSegment[] = [];
  const landmarks: ChunkLandmark[] = [];

  // Continue major NS/EW roads cleanly through bordering columns/rows using era-authentic names & surfaces.
  const onNsAxis = kit ? roadComesBy(world, kit, cities, cx, cy, 'ns') : cx === 0 || cx === 1;
  const onEwAxis = kit ? roadComesBy(world, kit, cities, cx, cy, 'ew') : cy === 0 || cy === -1;
  const road = kit?.countryRoad ?? rawKit?.countryRoad ?? 'highway';
  const kitRoadName = kit?.roadName ?? rawKit?.roadName;
  if (onNsAxis) {
    roads.push({
      x1: 256,
      y1: 0,
      x2: 256,
      y2: 512,
      road,
      name: kitRoadName ? `${kitRoadName} · ${distKm}km` : cy < 0 ? `North Hwy · ${distKm}km` : `South Rd · ${distKm}km`,
    });
  }
  if (onEwAxis) {
    roads.push({
      x1: 0,
      y1: 256,
      x2: 512,
      y2: 256,
      road,
      name: kitRoadName ? `${kitRoadName} · ${distKm}km` : cx < 0 ? `West Rd · ${distKm}km` : `Ring Rd · ${distKm}km`,
    });
  }

  // Continue winding river east/west across cy === 0 in river-city
  if (biome === 'river-city' && cy === 0) {
    landmarks.push({
      id: `river-ext-${cx}-${cy}`,
      kind: 'water-body',
      x: 0,
      y: 438,
      path: `M -8 438 C 160 ${415 + Math.round(rnd() * 25)}, 350 ${425 + Math.round(rnd() * 25)}, 520 438`,
    });
    if (onNsAxis)
      landmarks.push({ id: `br-ext-${cx}-${cy}`, kind: 'bridge', x: 256, y: 438, w: roadWidth(ROAD_KINDS.highway) / METRES_PER_UNIT + 4, h: 32 });
  } else if (biome === 'harbour-town' && cy === 0) {
    landmarks.push({
      id: `coast-ext-${cx}-${cy}`,
      kind: 'water-body',
      x: 0,
      y: 432,
      path: `M -6 432 Q 240 420, 518 432 L 518 520 L -6 520 Z`,
    });
  }

  if (kit?.id === 'lunar' || kit?.id === 'martian') {
    const isMars = kit.id === 'martian';
    const count = 3 + Math.floor(rnd() * 3);
    for (let i = 0; i < count; i++) {
      const lx = Math.round(64 + rnd() * 384);
      const ly = Math.round(64 + rnd() * 384);
      if ((onNsAxis && Math.abs(lx - 256) < 36) || (onEwAxis && Math.abs(ly - 256) < 36)) continue;
      if (isMars && i % 2 === 0) {
        landmarks.push({ id: `mesa-${cx}-${cy}-${i}`, kind: 'prop', what: 'basalt-mesa', x: lx, y: ly });
      } else {
        landmarks.push({ id: `crater-${cx}-${cy}-${i}`, kind: 'prop', what: 'crater', x: lx, y: ly });
      }
    }
    const title = isMars ? `Red Basin (${cx}, ${cy})` : `Regolith Flats (${cx}, ${cy})`;
    return {
      key: chunkKey(worldId, cx, cy),
      worldId,
      cx,
      cy,
      kind: 'countryside',
      nature: 'hills',
      biome,
      kit: kit.id,
      ...landOf(world, cx),
      title,
      seed,
      roads,
      landmarks,
      plots: [],
      infill: [],
      curated: false,
    };
  }

  const wild = countryside(
    {
      cx,
      cy,
      ...wilds(world, worldId, biome, isTown),
      roadNS: onNsAxis,
      roadEW: onEwAxis,
    },
    rnd,
  );
  const isFey = kit?.id === 'fey';
  if (isFey) {
    for (const lm of wild.landmarks) {
      if (lm.kind === 'field' || lm.kind === 'signpost') continue;
      landmarks.push(lm);
    }
    const crystalCount = 2 + Math.floor(rnd() * 2);
    for (let i = 0; i < crystalCount; i++) {
      const lx = Math.round(72 + rnd() * 368);
      const ly = Math.round(72 + rnd() * 368);
      if ((onNsAxis && Math.abs(lx - 256) < 36) || (onEwAxis && Math.abs(ly - 256) < 36)) continue;
      landmarks.push({
        id: `fey-crystal-${cx}-${cy}-${i}`,
        kind: 'prop',
        what: i % 2 === 0 ? 'standing-crystal' : 'ley-stone',
        x: lx,
        y: ly,
      });
    }
    const treeCount = 3 + Math.floor(rnd() * 2);
    for (let i = 0; i < treeCount; i++) {
      landmarks.push({
        id: `fey-grove-${cx}-${cy}-${i}`,
        kind: 'grove',
        x: Math.round(64 + rnd() * 384),
        y: Math.round(64 + rnd() * 384),
        r: Math.round(18 + rnd() * 20),
      });
    }
    return {
      key: chunkKey(worldId, cx, cy),
      worldId,
      cx,
      cy,
      kind: 'countryside',
      nature: 'forest',
      biome,
      kit: kit.id,
      ...landOf(world, cx),
      title: `Twilight Grove (${cx}, ${cy})`,
      seed,
      roads,
      landmarks,
      plots: [],
      infill: [],
      curated: false,
    };
  }
  landmarks.push(...wild.landmarks);
  const isHighway = roads.length > 0;
  const kind: MapChunkKind =
    biome === 'harbour-town' && cy === 0 ? 'coast' : isHighway ? 'highway' : Math.abs(cx) + Math.abs(cy) <= 2 ? 'suburb' : 'countryside';
  const treeCount = wild.nature === 'mountains' || wild.nature === 'moor' ? 0 : 2 + Math.floor(rnd() * 3);
  for (let i = 0; i < treeCount; i++) {
    landmarks.push({
      id: `grove-${cx}-${cy}-${i}`,
      kind: 'grove',
      x: Math.round(64 + rnd() * 384),
      y: Math.round(64 + rnd() * 310),
      r: Math.round(18 + rnd() * 22),
    });
  }

  const labelDir = `${cy < -1 ? 'Northern' : cx < 0 ? 'Western' : cx > 1 ? 'Eastern' : 'Outer'} ${{ forest: 'Woods', lake: 'Lakes', farm: 'Fields', hills: 'Hills', mountains: 'Mountains', moor: 'Moor', marsh: 'Marsh', meadow: 'Meadows' }[wild.nature]}`;
  const title = isHighway ? `${labelDir} · ${rawKit ? (kitRoadName ?? 'Road') : 'Hwy'} (${cx}, ${cy})` : `${labelDir} (${cx}, ${cy})`;
  landmarks.push({ id: `sign-${cx}-${cy}`, kind: 'signpost', x: 256, y: 242, label: `${labelDir} · ${distKm} km` });

  return {
    key: chunkKey(worldId, cx, cy),
    worldId,
    cx,
    cy,
    kind,
    nature: wild.nature,
    biome,
    ...(kit ? { kit: kit.id } : {}),
    ...landOf(world, cx),
    title,
    seed,
    roads,
    landmarks,
    plots: [],
    infill: [],
    curated: false,
  };
}

/** One life's town as currently laid out. A new object whenever anything in it changes. */
export interface TownLayout {
  readonly worldId: string;
  readonly biome: TownMapBiome;
  readonly chunks: Map<string, WorldMapChunk>;
  readonly cities: Map<string, { cx: number; cy: number }>;
  readonly places: Map<string, { x: number; y: number; cx: number; cy: number }>;
  /** Places with a tile of their own outside town. */
  readonly fields: Map<string, Tile>;
  /** Power stations and waterworks, and the tile each has. */
  readonly works: Map<string, Tile>;
}

/** What a town was laid out from. */
type Signature = readonly (string | undefined)[];
function signatureOf(world: World, worldId: string, places: readonly Place[]): Signature {
  const out: (string | undefined)[] = [worldId, world.characters[world.playerId]?.homeId, `${places.length}`];
  for (const p of places) out.push(p.id, p.name, p.kind, p.district);
  for (const d of Object.values(world.districts)) out.push(d.id, d.ground);
  return out;
}
/** Whether the town would still be laid out from the same. Asked for every tile looked up, so it compares and builds nothing. */
function stillStands(was: Signature, world: World, worldId: string, places: readonly Place[]): boolean {
  if (was[0] !== worldId || was[1] !== world.characters[world.playerId]?.homeId || was[2] !== `${places.length}`) return false;
  let i = 3;
  for (const p of places) if (was[i++] !== p.id || was[i++] !== p.name || was[i++] !== p.kind || was[i++] !== p.district) return false;
  for (const id in world.districts) {
    const d = world.districts[id]!;
    if (was[i++] !== d.id || was[i++] !== d.ground) return false;
  }
  return i === was.length;
}

/** Every tile of an endless map, worked out when first asked for. */
export class WorldMapChunkDb {
  // Kept per life, not per seed: two lives from the same seed can have different places in them.
  private readonly layouts = new WeakMap<World, { signature: Signature; plan: unknown; grids: unknown; nets: unknown; layout: TownLayout }>();

  private worldIdOf(world: World): string {
    return `${world.scenario || 'world'}:${townSeed(world)}`;
  }

  /** The town as it stands, laid out again only when its places changed. */
  layout(world: World): TownLayout {
    const places = visibleMapPlaces(world);
    const plan = world.flags.townPlan;
    const { grids } = powerOf(world);
    const { nets } = waterOf(world);
    const known = this.layouts.get(world);
    const worldId = this.worldIdOf(world);
    if (known && known.plan === plan && known.grids === grids && known.nets === nets && stillStands(known.signature, world, worldId, places))
      return known.layout;

    const biome = detectWorldBiome(world);
    const layout: TownLayout = { worldId, biome, chunks: new Map(), cities: new Map(), places: new Map(), fields: new Map(), works: new Map() };
    const districts = mapDistrictChunks(world);
    const towns = new Set([...districts.values()].map((d) => `${d.cx}:${d.cy}`));
    this.placeFields(world, layout, districts, places);
    for (const [distId, coord] of districts) {
      layout.cities.set(distId, { cx: coord.cx, cy: coord.cy });
      const inDistrict = places.filter((p) => p.district === distId && !layout.fields.has(p.id));
      const kit = planned(districtKitOf(world, distId));
      const chunk = kit
        ? buildKitDistrictChunk(world, worldId, kit, distId, coord.cx, coord.cy, inDistrict)
        : buildCityDistrictChunk(world, worldId, biome, distId, coord.cx, coord.cy, inDistrict, (x, y) => towns.has(`${x}:${y}`));
      layout.chunks.set(chunk.key, withNames(addSunken(addMoorings(builtFrom(world, chunk)))));
      for (const plot of chunk.plots) {
        layout.places.set(plot.placeId, {
          cx: chunk.cx,
          cy: chunk.cy,
          x: chunk.cx * WORLD_CHUNK_SIZE + plot.x,
          y: chunk.cy * WORLD_CHUNK_SIZE + plot.y,
        });
      }
    }
    for (const p of places) if (layout.fields.has(p.id)) this.buildField(world, layout, p);
    this.buildWorks(world, layout, towns);
    this.buildArenas(world, layout, towns);
    this.layouts.set(world, { signature: signatureOf(world, worldId, places), plan, grids, nets, layout });
    return layout;
  }

  /** Where the airfields go, each on level ground beside the district it belongs to. */
  private placeFields(world: World, layout: TownLayout, districts: ReadonlyMap<string, Tile>, places: readonly Place[]): void {
    const { worldId, biome } = layout;
    const used = new Set([...districts.values()].map((d) => `${d.cx}:${d.cy}`));
    const saved = savedTownPlan(world).districts;
    for (const p of places) {
      const home = p.kind === AIRFIELD_KIND && districts.get(p.district);
      if (!home) continue;
      const kit = planned(districtKitOf(world, p.district));
      const ground = groundOfTile(world, home.cx);
      const at =
        saved[p.id] ??
        airfieldTile(home, (cx, cy) => {
          if (used.has(`${cx}:${cy}`) || ground?.adrift || groundOfTile(world, cx)?.id !== ground?.id) return null;
          if (wilds(world, worldId, biome, () => false).closed(cx, cy) || (cy === 0 && biome !== 'generic')) return null;
          // Better beside the road than across it.
          return (!kit && (cx === 0 || cx === 1) ? 2 : 0) + (!kit && cy !== 0 && cy !== -1 ? 1 : 0);
        });
      if (!at) continue;
      used.add(`${at.cx}:${at.cy}`);
      layout.fields.set(p.id, { cx: at.cx, cy: at.cy });
    }
  }

  /** The power stations and the waterworks, on land of their own a little way out, beside a road where there is one. */
  private buildWorks(world: World, layout: TownLayout, towns: ReadonlySet<string>): void {
    const { worldId, biome, cities } = layout;
    const taken = new Set([...layout.chunks.values()].map((c) => `${c.cx}:${c.cy}`));
    const wild = wilds(world, worldId, biome, (x, y) => taken.has(`${x}:${y}`));
    const outer = (cx: number, cy: number) =>
      buildOuterFrontierChunk(
        world,
        worldId,
        biome,
        cx,
        cy,
        (x, y) => towns.has(`${x}:${y}`) || !!layout.chunks.get(chunkKey(worldId, x, y))?.works,
        cities,
      );
    // Every station asks about the same tiles, and each takes a whole countryside to answer.
    const roads = new Map<string, number>();
    const roadsAt = (cx: number, cy: number): number => {
      const key = `${cx}:${cy}`;
      const n = roads.get(key) ?? outer(cx, cy).roads.length;
      roads.set(key, n);
      return n;
    };
    const sites: { at: Tile; s: Site }[] = [];
    const home = [...cities.keys()][0];
    const ground = world.districts[home ?? '']?.ground;
    const last = Math.max(...[...cities.values()].map((c) => c.cx));
    const lived = new Set(
      Object.values(housesOf(world)).map((h) => {
        const b = houseBox(h);
        return `${Math.floor(b.cx / CHUNK_METRES)}:${Math.floor(b.cz / CHUNK_METRES)}`;
      }),
    );
    placeSites(
      sitesOf(world),
      cities,
      savedTownPlan(world).districts,
      (cx, cy, s) => {
        const under = groundOfTile(world, cx);
        if (taken.has(`${cx}:${cy}`) || under?.adrift || under?.id !== ground || wild.closed(cx, cy)) return null;
        // Somebody lives there.
        if (lived.has(`${cx}:${cy}`)) return null;
        if (biome === 'river-city' && s.station?.kind === 'hydro') return cy === 0 ? (cx === 0 || cx === 1 ? 1 : 0) : null;
        // Water is taken from the river before the town, and given back after it.
        if (biome === 'river-city' && s.water && (s.water.what === 'sewage' || s.water.net.from.kind === 'river'))
          return cy === 0 && (s.water.what === 'sewage' ? cx > last : cx < 0) ? 0 : null;
        if (biome === 'harbour-town' && s.water?.what === 'sewage') return cy === 0 ? 0 : null;
        if (cy === 0 && biome !== 'generic') return null;
        return roadsAt(cx, cy) === 1 ? 0 : 3;
      },
      (s, at) => {
        layout.works.set(s.id, at);
        sites.push({ at, s });
      },
    );
    // One on the river keeps its paths, so it comes last: none of them may lead into another station.
    const byRiver = (x: (typeof sites)[number]) => Number(biome === 'river-city' && x.at.cy === 0 && !!x.s.station);
    for (const { at, s } of sites.sort((a, b) => byRiver(a) - byRiver(b))) {
      const { cx, cy } = at;
      const was = outer(cx, cy);
      const { id } = s;
      const shore = cy === 0 && biome !== 'generic' ? was.landmarks.find((l) => l.kind === 'water-body') : undefined;
      const river = biome === 'river-city' && s.station ? shore?.path : undefined;
      const chunk: WorldMapChunk = river
        ? // The river and the country round it stay as they were, less whatever stood where the hall does.
          {
            ...was,
            works: id,
            title: s.name,
            landmarks: [...was.landmarks.filter((l) => l.path || l.kind === 'bridge'), ...weirLayout(s.station!, river)],
          }
        : {
            ...was,
            works: id,
            title: s.name,
            kind: 'suburb',
            nature: undefined,
            field: true,
            curated: true,
            landmarks: s.station
              ? stationLayout(s.station, was.roads)
              : s.gas
                ? gasLayout(s, was.roads, world)
                : [...(shore ? [shore] : []), ...worksLayout(s, was.roads, shore?.path)],
          };
      layout.chunks.set(chunk.key, withNames(builtFrom(world, chunk)));
    }
  }

  /** The arenas, each on the nearest free ground with one road going by. What was there before keeps its place. */
  private buildArenas(world: World, layout: TownLayout, towns: ReadonlySet<string>): void {
    const { worldId, biome, cities } = layout;
    for (const site of ARENAS) {
      const home = cities.get(site.beside);
      if (!home) continue;
      const taken = new Set([...layout.chunks.values()].map((c) => `${c.cx}:${c.cy}`));
      for (const h of Object.values(housesOf(world))) {
        const b = houseBox(h);
        taken.add(`${Math.floor(b.cx / CHUNK_METRES)}:${Math.floor(b.cz / CHUNK_METRES)}`);
      }
      const wild = wilds(world, worldId, biome, (x, y) => taken.has(`${x}:${y}`));
      const ground = groundOfTile(world, home.cx);
      const outer = (cx: number, cy: number) =>
        buildOuterFrontierChunk(
          world,
          worldId,
          biome,
          cx,
          cy,
          (x, y) => towns.has(`${x}:${y}`) || !!layout.chunks.get(chunkKey(worldId, x, y))?.works,
          cities,
        );
      const at = airfieldTile(home, (cx, cy) => {
        if (taken.has(`${cx}:${cy}`) || ground?.adrift || groundOfTile(world, cx)?.id !== ground?.id || wild.closed(cx, cy)) return null;
        if (cy === 0 && biome !== 'generic') return null;
        return outer(cx, cy).roads.length === 1 ? 0 : null;
      });
      if (!at) continue;
      const was = outer(at.cx, at.cy);
      const { hall, landmarks } = arenaLayout(site, was.roads[0]!);
      const chunk: WorldMapChunk = {
        ...was,
        title: site.name,
        kind: 'suburb',
        nature: undefined,
        field: true,
        curated: true,
        plots: [],
        infill: [],
        landmarks,
        halls: [hall],
      };
      layout.chunks.set(chunk.key, withNames(builtFrom(world, chunk)));
    }
  }

  /** The high lines, their pylons and the substations outside town. */
  power(world: World): PowerMap {
    return powerMap(world, this.layout(world), (cx, cy) => this.getChunk(world, cx, cy));
  }

  /** The water towers, and whatever else of the water stands at the edge of town. */
  water(world: World): WaterMap {
    return waterMap(world, this.layout(world), this.power(world), (cx, cy) => this.getChunk(world, cx, cy));
  }

  /** District gas-governor kiosks at the edge of town. */
  gas(world: World): GasMap {
    return gasMap(world, this.layout(world), this.power(world), this.water(world), (cx, cy) => this.getChunk(world, cx, cy));
  }

  /** One airfield, once the town it lies beside is there. */
  private buildField(world: World, layout: TownLayout, p: Place): void {
    const { worldId, biome } = layout;
    const at = layout.fields.get(p.id)!;
    const kit = planned(districtKitOf(world, p.district));
    // The road goes on as it comes out of town.
    const met = ([-1, 1] as const).flatMap((side) =>
      (layout.chunks.get(chunkKey(worldId, at.cx + side, at.cy))?.roads ?? []).filter(
        (r) => r.y1 === 256 && r.y2 === 256 && (r.x1 === (side < 0 ? 512 : 0) || r.x2 === (side < 0 ? 512 : 0)),
      ),
    )[0];
    const road = met?.road ?? kit?.countryRoad ?? 'highway';
    const { plot, landmarks } = airfieldLayout(p, road);
    const key = chunkKey(worldId, at.cx, at.cy);
    const chunk: WorldMapChunk = {
      key,
      worldId,
      ...at,
      kind: 'suburb',
      biome,
      title: p.name,
      seed: hash32(`${worldId}|field|${p.id}`),
      roads: [{ x1: 0, y1: 256, x2: 512, y2: 256, road, name: met?.name ?? kit?.roadName ?? 'Airfield Road' }],
      landmarks,
      plots: [plot],
      infill: [],
      curated: true,
      field: true,
    };
    layout.chunks.set(key, withNames(builtFrom(world, chunk)));
    layout.places.set(p.id, { ...at, x: at.cx * WORLD_CHUNK_SIZE + plot.x, y: at.cy * WORLD_CHUNK_SIZE + plot.y });
  }

  /** Synchronize curated city/town districts & visible places into their `(cx, cy)` world chunks. */
  syncWorld(world: World): { worldId: string; biome: TownMapBiome } {
    const { worldId, biome } = this.layout(world);
    return { worldId, biome };
  }

  /** Whether a tile lies in a mountain range, without working out the rest of it. */
  mountainsAt(world: World, cx: number, cy: number): boolean {
    if (groundOfTile(world, cx)?.adrift) return false;
    const { worldId, biome, chunks } = this.layout(world);
    return inMountains(
      wilds(world, worldId, biome, (x, y) => !!chunks.get(chunkKey(worldId, x, y))?.curated),
      cx,
      cy,
    );
  }

  /** Return a curated or deterministic outer frontier chunk at `(cx, cy)`. */
  getChunk(world: World, cx: number, cy: number): WorldMapChunk {
    const { worldId, biome, chunks, cities } = this.layout(world);
    const key = chunkKey(worldId, cx, cy);
    const hit = chunks.get(key);
    if (hit) return hit;

    const generated = withNames(
      addSunken(
        addMoorings(
          builtFrom(
            world,
            buildOuterFrontierChunk(world, worldId, biome, cx, cy, (x, y) => !!chunks.get(chunkKey(worldId, x, y))?.curated, cities),
          ),
        ),
      ),
    );
    chunks.set(key, generated);
    return generated;
  }

  /** All the town tiles, sorted; only those on one piece of ground when it is given. */
  curatedChunks(world: World, ground?: Ground | null): WorldMapChunk[] {
    const { worldId, cities, chunks, fields } = this.layout(world);
    const list: WorldMapChunk[] = [];
    for (const [id, { cx, cy }] of fields) {
      const ch = chunks.get(chunkKey(worldId, cx, cy));
      if (ch && (!ground || world.districts[world.places[id]!.district]?.ground === ground.id)) list.push(ch);
    }
    for (const [id, { cx, cy }] of cities) {
      if (ground && world.districts[id]?.ground !== ground.id) continue;
      const ch = chunks.get(chunkKey(worldId, cx, cy));
      if (ch) list.push(ch);
    }
    return list.sort((a, b) => (a.cy !== b.cy ? a.cy - b.cy : a.cx - b.cx));
  }

  /** Query all chunks overlapping `[minX, minY, maxX, maxY]` in world space (always capped cleanly). */
  queryViewport(world: World, minX: number, minY: number, maxX: number, maxY: number): WorldMapChunk[] {
    const minCx = Math.floor(minX / WORLD_CHUNK_SIZE);
    const maxCx = Math.floor(maxX / WORLD_CHUNK_SIZE);
    const minCy = Math.floor(minY / WORLD_CHUNK_SIZE);
    const maxCy = Math.floor(maxY / WORLD_CHUNK_SIZE);

    const out: WorldMapChunk[] = [];
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        out.push(this.getChunk(world, cx, cy));
        if (out.length >= 36) return out;
      }
    }
    return out;
  }

  /** Lookup world `(x, y)` center of any visible place. */
  placeWorldCoords(world: World, placeId: string): { x: number; y: number; cx: number; cy: number } | undefined {
    const plot = this.layout(world).places.get(placeId);
    const under = plot ? null : sewerDistrict(placeId);
    if (under) return this.districtWorldCoords(world, under);
    const house = plot ? undefined : houseOfPlace(world, placeId);
    if (house) {
      const [x, y] = [house.at.x / METRES_PER_UNIT, house.at.z / METRES_PER_UNIT];
      return { x, y, cx: Math.floor(x / WORLD_CHUNK_SIZE), cy: Math.floor(y / WORLD_CHUNK_SIZE) };
    }
    const tile = plot ? null : wildTileOf(placeId);
    if (!tile) return plot;
    const cave = this.getChunk(world, tile.cx, tile.cy).landmarks.find((l) => l.kind === 'cave');
    return cave && { ...tile, x: tile.cx * WORLD_CHUNK_SIZE + cave.x, y: tile.cy * WORLD_CHUNK_SIZE + cave.y };
  }

  /** What is behind a way in out of doors that nobody has used yet: a cave, or the sewers. */
  wildPlace(world: World, placeId: Id): Place | null {
    const under = sewerDistrict(placeId);
    if (under) {
      if (world.places[placeId]) return world.places[placeId]!;
      const layout = this.layout(world);
      const tile = layout.cities.get(under);
      const map = tile ? sewerMapForDistrict(world, this.getChunk(world, tile.cx, tile.cy), layout) : null;
      return sewerPlace(world, under, map ?? undefined);
    }
    const tile = wildTileOf(placeId);
    return tile && this.caveAt(world, tile.cx, tile.cy);
  }

  /** The cave that opens on a tile, if one does. It is the saved place once someone has been in. */
  caveAt(world: World, cx: number, cy: number): Place | null {
    if (!this.getChunk(world, cx, cy).landmarks.some((l) => l.kind === 'cave')) return null;
    const known = world.places[caveId(cx, cy)];
    if (known) return known;
    const near = [...this.layout(world).cities].sort((a, b) => Math.hypot(a[1].cx - cx, a[1].cy - cy) - Math.hypot(b[1].cx - cx, b[1].cy - cy))[0];
    return near ? cavePlace(world, cx, cy, near[0]) : null;
  }

  /** Lookup world `(x, y)` center of a curated district chunk. */
  districtWorldCoords(world: World, districtId: string): { x: number; y: number; cx: number; cy: number } | undefined {
    const c = this.layout(world).cities.get(districtId);
    if (!c) return undefined;
    return {
      cx: c.cx,
      cy: c.cy,
      x: c.cx * WORLD_CHUNK_SIZE + WORLD_CHUNK_SIZE / 2,
      y: c.cy * WORLD_CHUNK_SIZE + WORLD_CHUNK_SIZE / 2,
    };
  }
}

export const worldMapChunkDb = new WorldMapChunkDb();

/** Fix the town plan into the save, so adding a venue later never moves the ones already there. */
export function pinTownPlan(game: Game): void {
  const now = savedTownPlan(game.world);
  const layout = worldMapChunkDb.layout(game.world);
  const add: SavedTownPlan = { districts: {}, places: {} };
  for (const [id, at] of [...layout.cities, ...layout.fields, ...layout.works]) if (!now.districts[id]) add.districts[id] = at;
  for (const chunk of layout.chunks.values())
    for (const p of chunk.field ? [] : chunk.plots)
      if (!now.places[p.placeId]) add.places[p.placeId] = { district: p.districtId, x: p.x, y: p.y, w: p.w, h: p.h, front: p.front };
  if (Object.keys(add.districts).length || Object.keys(add.places).length) game.emit('world.town-plan', add);
}
