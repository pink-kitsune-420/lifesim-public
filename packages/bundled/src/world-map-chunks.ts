// Chunked Infinite-World Map Database (`(cx, cy)` tiles of 512×512 world units).
// Curated cities & towns occupy contiguous chunks around `(0, 0)`, while panning outward
// seamlessly generates & caches deterministic highway, countryside, river, and coastal frontier chunks.

import type { Game, Place, World } from '@lifesim/engine';
import { hash32 } from '@lifesim/images';
import { savedTownPlan, type SavedPlot, type SavedTownPlan } from '@lifesim/mod-core-life';

export const WORLD_CHUNK_SIZE = 512;
const CHUNK_STORAGE_PREFIX = 'lifesim.mapchunks.v1.';

export type TownMapBiome = 'river-city' | 'harbour-town' | 'generic';
export type MapChunkKind = 'city-district' | 'suburb' | 'highway' | 'water' | 'countryside' | 'coast';

export interface ChunkRoadSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  kind: 'arterial' | 'street' | 'trail';
  name?: string;
}

export interface ChunkLandmark {
  id: string;
  kind: 'park' | 'water-body' | 'bridge' | 'grove' | 'pier' | 'lighthouse' | 'field' | 'hill' | 'signpost';
  x: number;
  y: number;
  w?: number;
  h?: number;
  r?: number;
  label?: string;
  path?: string;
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

export interface WorldMapChunk {
  key: string;
  worldId: string;
  cx: number;
  cy: number;
  kind: MapChunkKind;
  biome: TownMapBiome;
  districtId?: string;
  title: string;
  seed: number;
  roads: ChunkRoadSegment[];
  landmarks: ChunkLandmark[];
  plots: ChunkBuildingPlot[];
  infill: ChunkInfillBuilding[];
  /** Curated city/town chunks vs. procedurally generated outer frontier chunks. */
  curated: boolean;
}

export function visibleMapPlaces(world: World, currentPlaceId?: string): Place[] {
  const me = world.characters[world.playerId];
  const curId = currentPlaceId ?? me?.location;
  return Object.values(world.places).filter((p) => {
    const isPlayerOwned = p.id === me?.homeId || p.owner === world.playerId || p.id === curId;
    if (p.hidden && !isPlayerOwned) return false;
    if (p.tags.includes('private-npc') && !isPlayerOwned) return false;
    return true;
  });
}

export function detectWorldBiome(world: World): TownMapBiome {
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
    const known = KNOWN_CITY_CHUNKS[d.id];
    if (known) {
      const coord = `${known.cx}:${known.cy}`;
      if (!used.has(coord)) {
        used.add(coord);
        out.set(d.id, { districtId: d.id, ...known });
      }
    }
  }

  // Fallback for any custom / World Forge / Pack v2 districts: normalize (d.x, -d.y) into collision-free grid
  const unplaced = raw.filter((d) => !out.has(d.id));
  if (unplaced.length) {
    unplaced.sort((a, b) => (Math.abs(b.y - a.y) > 0.5 ? b.y - a.y : a.x - b.x));
    const cols = Math.max(1, Math.min(3, Math.ceil(Math.sqrt(unplaced.length))));
    unplaced.forEach((d, i) => {
      let cx = i % cols;
      let cy = -Math.floor(i / cols);
      while (used.has(`${cx}:${cy}`)) {
        cx++;
        if (cx >= cols + 2) {
          cx = 0;
          cy--;
        }
      }
      used.add(`${cx}:${cy}`);
      out.set(d.id, { districtId: d.id, cx, cy });
    });
  }
  return out;
}

const SIDEWALK = 10;
/** East-west streets that buildings front, as [y, half width]; the avenue first so the main venues sit on it. */
const FRONTAGES: readonly (readonly [number, number])[] = [
  [256, 9],
  [120, 5],
  [382, 5],
];
/** Buildable ground between the north-south streets, as [centre x, width]. */
const BLOCKS: readonly (readonly [number, number])[] = [
  [60, 84],
  [184, 124],
  [328, 124],
  [452, 84],
];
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
  const put = (pl: Place, x: number, y: number, w: number, h: number, front: 'south' | 'north') => {
    const shortName = pl.name.length > maxLen ? pl.name.slice(0, maxLen - 2).trimEnd() + '…' : pl.name;
    plots.push({ placeId: pl.id, name: pl.name, shortName, kind: pl.kind, districtId, x, y, w, h, front });
  };

  // Crowded districts use half blocks, then the far side of each street.
  const half: { x: number; y: number; w: number; h: number; front: 'south' | 'north' }[] = [];
  for (const front of ['south', 'north'] as const)
    for (const [road, halfW] of FRONTAGES) {
      if (front === 'north' && road === 382) continue; // the river or coast runs just below
      for (const [bx, bw] of BLOCKS) {
        const h = 34;
        const y = front === 'south' ? road - halfW - SIDEWALK - h / 2 : road + halfW + SIDEWALK + h / 2;
        for (const x of bw > 100 ? [bx - 31, bx + 31] : [bx]) half.push({ x, y, w: 52, h, front });
      }
    }

  /** The usual size and spot for the i-th best building slot. */
  const bigSlot = (i: number, p: Place) => {
    const [r, b] = SLOT_ORDER[i]!;
    const [road, halfW] = FRONTAGES[r]!;
    const [x, blockW] = BLOCKS[b]!;
    const open = p.viewpoint === 'exterior' || p.kind === 'park';
    const h = open ? 80 : 40;
    return { x, y: road - halfW - SIDEWALK - h / 2, w: open ? blockW - 12 : 62, h, front: 'south' as const };
  };

  // Everything already standing in this life stays exactly where it is; newcomers get free ground.
  const standing = Object.entries(saved).filter(([, s]) => s.district === districtId);
  if (standing.length) {
    const taken: { x: number; y: number; w: number; h: number }[] = standing.map(([, s]) => s);
    for (const p of places) {
      const at = saved[p.id];
      if (at?.district === districtId) put(p, at.x, at.y, at.w, at.h, at.front);
    }
    for (const p of places) {
      if (saved[p.id]?.district === districtId) continue;
      const options =
        p.kind === 'quay'
          ? [210, 300, 390, 120].map((x) => ({ x, y: 402, w: 70, h: 14, front: 'north' as const }))
          : [...SLOT_ORDER.map((_, i) => bigSlot(i, p)), ...half];
      const spare = half[plots.length % half.length]!;
      const slot = options.find((o) => !taken.some((t) => overlaps(o, t, 4))) ?? { ...spare, x: spare.x + 7 };
      taken.push(slot);
      put(p, slot.x, slot.y, slot.w, slot.h, slot.front);
    }
    return { plots, infill: fillGaps(half, taken, rnd) };
  }

  const quays = places.filter((p) => p.kind === 'quay');
  const land = places.filter((p) => p.kind !== 'quay');
  quays.forEach((p, i) => put(p, 210 + i * 90, 402, 70, 14, 'north'));

  if (land.length <= SLOT_ORDER.length) {
    land.forEach((p, i) => {
      const s = bigSlot(i, p);
      put(p, s.x, s.y, s.w, s.h, s.front);
    });
  } else {
    land.forEach((p, i) => {
      const slot = half[i % half.length]!;
      const lap = Math.floor(i / half.length);
      put(p, slot.x + lap * 7, slot.y, slot.w, slot.h, slot.front);
    });
  }

  return { plots, infill: fillGaps(half, plots, rnd) };
}

/** Ordinary buildings wherever a street front is still empty. */
function fillGaps(
  slots: readonly { x: number; y: number; w: number; h: number; front: 'south' | 'north' }[],
  taken: readonly { x: number; y: number; w: number; h: number }[],
  rnd: () => number,
): ChunkInfillBuilding[] {
  const infill: ChunkInfillBuilding[] = [];
  for (const slot of slots) {
    const w = 36 + Math.round(rnd() * 16);
    const h = 26 + Math.round(rnd() * 8);
    const building = {
      x: slot.x + Math.round((rnd() - 0.5) * (52 - w)),
      // Keep the front on the pavement line whatever the depth.
      y: slot.front === 'south' ? slot.y + (slot.h - h) / 2 : slot.y - (slot.h - h) / 2,
      w,
      h,
      floors: 2 + Math.floor(rnd() * 3),
      front: slot.front,
    };
    if (rnd() < 0.1 || [...taken, ...infill].some((b) => overlaps(building, b, 5))) continue;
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

  // Clean street grid connecting across all 4 edges at x=256 and y=256 so adjacent chunks stitch seamlessly.
  // Where water runs along the south, side streets stop at the last road; only the bridged avenue crosses the river.
  const hasSouthWater = (biome === 'river-city' || biome === 'harbour-town') && cy === 0;
  const sideEnd = hasSouthWater ? 382 : 464;
  const roads: ChunkRoadSegment[] = [
    { x1: 0, y1: 256, x2: 512, y2: 256, width: 18, kind: 'arterial', name: dist?.name ? `${dist.name} Ave` : 'Main Avenue' },
    { x1: 256, y1: 0, x2: 256, y2: hasSouthWater && biome === 'harbour-town' ? 382 : 512, width: 18, kind: 'arterial' },
    { x1: 48, y1: 120, x2: 464, y2: 120, width: 10, kind: 'street' },
    { x1: 48, y1: 382, x2: 464, y2: 382, width: 10, kind: 'street' },
    { x1: 112, y1: 48, x2: 112, y2: sideEnd, width: 9, kind: 'street' },
    { x1: 400, y1: 48, x2: 400, y2: sideEnd, width: 9, kind: 'street' },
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
    landmarks.push({ id: `bridge-${cx}-${cy}`, kind: 'bridge', x: 256, y: (yLeft + yRight) / 2, w: 28, h: 36 });
  } else if (biome === 'harbour-town' && cy === 0) {
    // Southern sea coast across (0,0), (1,0), (2,0)
    landmarks.push({
      id: `coast-${cx}-${cy}`,
      kind: 'water-body',
      x: 0,
      y: 416,
      path: `M -6 418 Q 160 398, 320 422 T 518 414 L 518 520 L -6 520 Z`,
    });
    if (districtId === 'harbour') {
      landmarks.push({ id: 'harbour-pier', kind: 'pier', x: 210, y: 404, w: 86, h: 16 });
    }
    if (districtId === 'cliffs') {
      landmarks.push({ id: 'cliffs-light', kind: 'lighthouse', x: 434, y: 120, r: 14, label: 'Lighthouse' });
    }
  }

  const seed = hash32(`${worldId}|chunk|${cx}|${cy}|${townSeed(world)}`);
  const { plots, infill } = layOutDistrict(sortedPlaces, districtId, seed, savedTownPlan(world).places);
  for (const plot of plots)
    if (plot.kind === 'park') landmarks.push({ id: `park-${plot.placeId}`, kind: 'park', x: plot.x, y: plot.y, w: plot.w, h: plot.h });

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

function buildOuterFrontierChunk(world: World, worldId: string, biome: TownMapBiome, cx: number, cy: number): WorldMapChunk {
  const seed = hash32(`${worldId}|outer|${cx}|${cy}|${townSeed(world)}`);
  const rnd = prng(seed);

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
        ...(rnd() > 0.45 ? [{ id: `sail-${cx}-${cy}`, kind: 'pier' as const, x: boatX, y: boatY, w: 28, h: 10, label: 'Fishing boat' }] : []),
      ],
      plots: [],
      infill: [],
      curated: false,
    };
  }

  const distKm = Math.round(Math.hypot(cx, cy) * 1.4);
  const roads: ChunkRoadSegment[] = [];
  const landmarks: ChunkLandmark[] = [];

  // Continue major NS/EW highways cleanly through bordering columns/rows
  const onNsAxis = cx === 0 || cx === 1;
  const onEwAxis = cy === 0 || cy === -1;
  if (onNsAxis) {
    roads.push({
      x1: 256,
      y1: 0,
      x2: 256,
      y2: 512,
      width: 16,
      kind: 'arterial',
      name: cy < 0 ? `North Hwy · ${distKm}km` : `South Rd · ${distKm}km`,
    });
  }
  if (onEwAxis) {
    roads.push({
      x1: 0,
      y1: 256,
      x2: 512,
      y2: 256,
      width: 16,
      kind: 'arterial',
      name: cx < 0 ? `West Rd · ${distKm}km` : `Ring Rd · ${distKm}km`,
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
    if (onNsAxis) landmarks.push({ id: `br-ext-${cx}-${cy}`, kind: 'bridge', x: 256, y: 438, w: 24, h: 32 });
  } else if (biome === 'harbour-town' && cy === 0) {
    landmarks.push({
      id: `coast-ext-${cx}-${cy}`,
      kind: 'water-body',
      x: 0,
      y: 416,
      path: `M -6 416 Q 240 402, 518 416 L 518 520 L -6 520 Z`,
    });
  }

  // Procedural hills, fields, woodland groves & scenic rural lane
  const isHighway = roads.length > 0;
  const kind: MapChunkKind =
    biome === 'harbour-town' && cy === 0 ? 'coast' : isHighway ? 'highway' : Math.abs(cx) + Math.abs(cy) <= 2 ? 'suburb' : 'countryside';

  const treeCount = 2 + Math.floor(rnd() * 3);
  for (let i = 0; i < treeCount; i++) {
    landmarks.push({
      id: `grove-${cx}-${cy}-${i}`,
      kind: 'grove',
      x: Math.round(64 + rnd() * 384),
      y: Math.round(64 + rnd() * 310),
      r: Math.round(18 + rnd() * 22),
    });
  }
  if (!isHighway) {
    landmarks.push({
      id: `field-${cx}-${cy}`,
      kind: rnd() > 0.45 ? 'field' : 'hill',
      x: Math.round(110 + rnd() * 260),
      y: Math.round(100 + rnd() * 220),
      w: Math.round(110 + rnd() * 70),
      h: Math.round(74 + rnd() * 44),
    });
    roads.push({
      x1: Math.round(rnd() * 140),
      y1: Math.round(180 + rnd() * 160),
      x2: Math.round(360 + rnd() * 150),
      y2: Math.round(140 + rnd() * 180),
      width: 7,
      kind: 'trail',
    });
  }

  const labelDir = cy < -1 ? 'Northern Uplands' : cx < 0 ? 'Western Meadows' : cx > 1 ? 'Eastern Flats' : 'Outer Valley';
  const title = isHighway ? `${labelDir} · Hwy (${cx}, ${cy})` : `${labelDir} (${cx}, ${cy})`;
  landmarks.push({ id: `sign-${cx}-${cy}`, kind: 'signpost', x: 256, y: 242, label: `${labelDir} · ${distKm} km` });

  return {
    key: chunkKey(worldId, cx, cy),
    worldId,
    cx,
    cy,
    kind,
    biome,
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
}

/** In-memory + optional localStorage-backed spatial chunk database for an infinite pannable world map. */
export class WorldMapChunkDb {
  // Kept per life, not per seed: two lives from the same seed can have different places in them.
  private readonly layouts = new WeakMap<World, { signature: string; plan: unknown; layout: TownLayout }>();

  private worldIdOf(world: World): string {
    return `${world.scenario || 'world'}:${townSeed(world)}`;
  }

  private persistOuterChunk(chunk: WorldMapChunk): void {
    if (chunk.curated || typeof localStorage === 'undefined') return;
    try {
      const storageKey = `${CHUNK_STORAGE_PREFIX}${chunk.worldId}`;
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? (JSON.parse(raw) as Record<string, { seed: number }>) : {};
      const keys = Object.keys(parsed);
      if (keys.length >= 64) {
        delete parsed[keys[0]!];
      }
      parsed[chunk.key] = { seed: chunk.seed };
      localStorage.setItem(storageKey, JSON.stringify(parsed));
    } catch {
      // Ignore storage quota / private mode failures cleanly
    }
  }

  /** The town as it stands, laid out again only when its places changed. */
  layout(world: World): TownLayout {
    const places = visibleMapPlaces(world);
    const signature = `${this.worldIdOf(world)}|${world.characters[world.playerId]?.homeId}|${Object.keys(world.districts)}|${places.map((p) => `${p.id}:${p.name}:${p.kind}:${p.district}`)}`;
    const plan = world.flags.townPlan;
    const known = this.layouts.get(world);
    if (known?.signature === signature && known.plan === plan) return known.layout;

    const worldId = this.worldIdOf(world);
    const biome = detectWorldBiome(world);
    const layout: TownLayout = { worldId, biome, chunks: new Map(), cities: new Map(), places: new Map() };
    for (const [distId, coord] of mapDistrictChunks(world)) {
      layout.cities.set(distId, { cx: coord.cx, cy: coord.cy });
      const inDistrict = places.filter((p) => p.district === distId);
      const chunk = buildCityDistrictChunk(world, worldId, biome, distId, coord.cx, coord.cy, inDistrict);
      layout.chunks.set(chunk.key, chunk);
      for (const plot of chunk.plots) {
        layout.places.set(plot.placeId, {
          cx: chunk.cx,
          cy: chunk.cy,
          x: chunk.cx * WORLD_CHUNK_SIZE + plot.x,
          y: chunk.cy * WORLD_CHUNK_SIZE + plot.y,
        });
      }
    }
    this.layouts.set(world, { signature, plan, layout });
    return layout;
  }

  /** Synchronize curated city/town districts & visible places into their `(cx, cy)` world chunks. */
  syncWorld(world: World): { worldId: string; biome: TownMapBiome } {
    const { worldId, biome } = this.layout(world);
    return { worldId, biome };
  }

  /** Return a curated or deterministic outer frontier chunk at `(cx, cy)`. */
  getChunk(world: World, cx: number, cy: number): WorldMapChunk {
    const { worldId, biome, chunks } = this.layout(world);
    const key = chunkKey(worldId, cx, cy);
    const hit = chunks.get(key);
    if (hit) return hit;

    const generated = buildOuterFrontierChunk(world, worldId, biome, cx, cy);
    chunks.set(key, generated);
    this.persistOuterChunk(generated);
    return generated;
  }

  /** Return all curated city/town chunks for `world` cleanly sorted. */
  curatedChunks(world: World): WorldMapChunk[] {
    const { worldId, cities, chunks } = this.layout(world);
    const list: WorldMapChunk[] = [];
    for (const { cx, cy } of cities.values()) {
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
    return this.layout(world).places.get(placeId);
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
  for (const [id, at] of layout.cities) if (!now.districts[id]) add.districts[id] = at;
  for (const chunk of layout.chunks.values())
    for (const p of chunk.plots)
      if (!now.places[p.placeId]) add.places[p.placeId] = { district: p.districtId, x: p.x, y: p.y, w: p.w, h: p.h, front: p.front };
  if (Object.keys(add.districts).length || Object.keys(add.places).length) game.emit('world.town-plan', add);
}
