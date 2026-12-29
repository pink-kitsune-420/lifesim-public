// World kits: what towns of a certain age are laid out like. A setting picks one by setting the `worldKit` flag when
// a life begins, so it is saved with the world. Without one a town is modern. Each district says which plan it
// follows (`District.layout`); a plan is roads, rows to build along, ground kept for particular places, and landmarks.
// How things of a kit look is up to the views.

import type { Id, World } from '@lifesim/engine';
import { groundOfDistrict } from '@lifesim/mod-core-life';
import { METRES_PER_UNIT } from './land';
import { ROAD_KINDS, roadWidth, type RoadKindId } from './roads';
import { RUINED } from './ruined-kit';
import { FEY, LUNAR, MARTIAN, OTHERWORLD, STATION } from './space-kits';
import type { ChunkInfillBuilding, ChunkLandmark, ChunkRoadSegment } from './world-map-chunks';

export type WorldKitId =
  | 'medieval'
  | 'primitive'
  | 'industrial'
  | 'steampunk'
  | 'solarpunk'
  | 'arcane'
  | 'sci-fi'
  | 'ruined'
  | 'station'
  | 'otherworld'
  | 'lunar'
  | 'martian'
  | 'fey';

export type TrafficMode = 'none' | 'modern' | 'vintage' | 'steam-carriage' | 'steampunk' | 'solarpunk' | 'medieval-cart' | 'arcane' | 'scifi';

/** A line houses stand along: their fronts are at `base`, between the `spans`. */
export interface BuildingRow {
  base: number;
  front: 'south' | 'north';
  spans: readonly (readonly [number, number])[];
  /** Only ordinary houses here: no named place is ever put on it. */
  houses?: true;
}
export interface PlotSpace {
  x: number;
  y: number;
  w: number;
  h: number;
  front: 'south' | 'north';
}
export interface DistrictPlan {
  roads: ChunkRoadSegment[];
  /** The edges of the tile where the main road goes on into the country. */
  open: { n: boolean; e: boolean; s: boolean; w: boolean };
  /** The best rows first. Named places take the first free ground, ordinary houses the rest. */
  rows: BuildingRow[];
  /** Ground kept for a kind of place. */
  kept: Record<string, PlotSpace>;
  landmarks: ChunkLandmark[];
  /** The part of it somebody still looks after, in a kit where most of it is left to itself. */
  tended?: { x: number; y: number; w: number; h: number };
  /** The only floor there is, where a town hangs in space. Past its edge there is nothing. */
  deck?: { x: number; y: number; w: number; h: number }[];
  /** Ground nobody builds on. */
  clear: { x: number; y: number; w: number; h: number }[];
  /** Optional oversized landmark dimensions & plaza setbacks keyed by place kind. */
  landmarkSizes?: Record<string, { w: number; h: number; setback?: number }>;
  venue: { w: number; h: number };
  house: { w: [number, number]; h: [number, number]; floors: [number, number]; gap: [number, number]; setback: number };
}
export interface WorldKit {
  id: WorldKitId;
  label: string;
  /** Cars or period movers on the roads. */
  traffic: boolean;
  /** Era-specific street traffic style. */
  trafficMode?: TrafficMode;
  /** Optional countryside road surface & era-authentic name for non-modern kits. */
  countryRoad?: RoadKindId;
  roadName?: string;
}
/** One that lays its towns out by plans of its own, instead of the usual grid of a city. */
export interface PlannedKit extends WorldKit {
  /** What leads from town to town. */
  countryRoad: RoadKindId;
  roadName: string;
  plans: Record<string, DistrictPlan>;
  /** Plan for districts that don't name one. */
  usual: string;
}

const half = (id: RoadKindId) => roadWidth(ROAD_KINDS[id]) / 2 / METRES_PER_UNIT;
const STEP = 1;
/** A road along a line, from one coordinate to another. */
const ew = (road: RoadKindId, y: number, x1: number, x2: number, name?: string): ChunkRoadSegment => ({
  x1,
  y1: y,
  x2,
  y2: y,
  road,
  ...(name ? { name } : {}),
});
const ns = (road: RoadKindId, x: number, y1: number, y2: number): ChunkRoadSegment => ({ x1: x, y1, x2: x, y2, road });
/** The two rows of houses along an east-west road. */
const along = (road: RoadKindId, y: number, spans: BuildingRow['spans'], south = spans): BuildingRow[] => [
  { base: y - half(road) - STEP, front: 'south', spans },
  { base: y + half(road) + STEP, front: 'north', spans: south },
];
const prop = (what: string, x: number, y: number, o: Partial<ChunkLandmark> = {}): ChunkLandmark => ({
  id: `${what}-${x}-${y}`,
  kind: 'prop',
  what,
  x,
  y,
  ...o,
});

/** The town wall: a square of it with a gate wherever the high streets run out, and towers at the corners. */
function wallRound(x0: number, y0: number, x1: number, y1: number, gates: { x: number; y: number }[]): ChunkLandmark[] {
  const out: ChunkLandmark[] = [];
  const GATE = 17;
  const side = (from: number, to: number, line: number, across: boolean) => {
    const cuts = gates.filter((g) => Math.abs((across ? g.y : g.x) - line) < 1).map((g) => (across ? g.x : g.y));
    let at = from;
    for (const cut of [...cuts.sort((a, b) => a - b), null]) {
      const end = cut === null ? to : cut - GATE;
      // In lengths of about a dozen metres, so each piece hides only what is behind it.
      const n = Math.max(1, Math.round((end - at) / 34));
      for (let i = 0; i < n; i++) {
        const mid = at + ((i + 0.5) / n) * (end - at);
        const long = (end - at) / n;
        out.push({
          id: `wall-${across ? 'x' : 'y'}${line}-${Math.round(mid)}`,
          kind: 'town-wall',
          x: across ? mid : line,
          y: across ? line : mid,
          w: across ? long : 4.4,
          h: across ? 4.4 : long,
        });
      }
      if (cut !== null) {
        out.push({
          id: `gate-${across ? cut : line}-${across ? line : cut}`,
          kind: 'gatehouse',
          x: across ? cut : line,
          y: across ? line : cut,
          w: GATE * 2,
          h: 16,
          across,
        });
        at = cut + GATE;
      }
    }
  };
  side(x0, x1, y0, true);
  side(x0, x1, y1, true);
  side(y0, y1, x0, false);
  side(y0, y1, x1, false);
  for (const x of [x0, x1]) for (const y of [y0, y1]) out.push({ id: `tower-${x}-${y}`, kind: 'tower', x, y, r: 9 });
  return out;
}

const HIGH = half('high-street') + STEP;
const LANE = half('cobbled') + STEP;

const walledTown = (): DistrictPlan => {
  const outer: BuildingRow['spans'] = [
    [150 + 1, 244],
    [268, 361],
    [62, 129],
    [383, 450],
  ];
  const beside: BuildingRow['spans'] = [
    [151, 204],
    [308, 361],
    [62, 129],
    [383, 450],
  ];
  return {
    open: { n: true, e: true, s: true, w: true },
    roads: [
      ew('high-street', 256, 44, 468, 'High Street'),
      ns('high-street', 256, 44, 468),
      ew('cobbled', 150, 84, 428, 'Tanner’s Lane'),
      ew('cobbled', 362, 84, 428, 'Candle Lane'),
      ns('cobbled', 140, 84, 428),
      ns('cobbled', 372, 84, 428),
      ew('dirt-road', 256, 0, 44),
      ew('dirt-road', 256, 468, 512),
      ns('dirt-road', 256, 0, 44),
      ns('dirt-road', 256, 468, 512),
    ],
    rows: [
      ...along('high-street', 256, beside),
      {
        base: 211,
        front: 'south',
        spans: [
          [208, 243],
          [269, 304],
        ],
      },
      {
        base: 301,
        front: 'north',
        spans: [
          [208, 243],
          [269, 304],
        ],
      },
      ...along('cobbled', 150, outer),
      ...along('cobbled', 362, outer),
    ],
    kept: {
      'market-square': { x: 256, y: 256, w: 94, h: 82, front: 'south' },
      chapel: { x: 196, y: 150 - LANE - 26, w: 42, h: 52, front: 'south' },
    },
    clear: [{ x: 256, y: 256, w: 2 * HIGH, h: 424 }],
    landmarks: [
      { id: 'town-ground', kind: 'paving', what: 'earth', x: 256, y: 256, w: 424, h: 424 },
      { id: 'market-paving', kind: 'paving', x: 256, y: 256, w: 94, h: 82 },
      ...wallRound(44, 44, 468, 468, [
        { x: 256, y: 44 },
        { x: 256, y: 468 },
        { x: 44, y: 256 },
        { x: 468, y: 256 },
      ]),
      prop('well', 278, 278),
      prop('market-cross', 234, 234),
      ...[
        [220, 226, 0],
        [236, 219, 0],
        [276, 220, 0],
        [292, 226, 0],
        [220, 286, 2],
        [236, 293, 2],
        [292, 288, 2],
      ].map(([x, y, turns]) => prop('market-stall', x!, y!, { turns })),
    ],
    venue: { w: 33, h: 25 },
    house: { w: [21, 29], h: [21, 24], floors: [2, 3], gap: [0.6, 3], setback: 0 },
  };
};

const castle = (): DistrictPlan => ({
  open: { n: false, e: true, s: true, w: true },
  roads: [ew('dirt-road', 256, 0, 512, 'Castle Road'), ns('dirt-road', 256, 256, 512), ew('cart-track', 400, 120, 392)],
  rows: [
    {
      base: 256 + half('dirt-road') + STEP + 1,
      front: 'north',
      spans: [
        [262 + 2, 296],
        [20, 130],
        [388, 492],
      ],
    },
    ...along('cart-track', 400, [
      [130, 244],
      [268, 382],
    ]),
  ],
  kept: {
    castle: { x: 256, y: 92, w: 148, h: 104, front: 'south' },
    stable: { x: 190, y: 256 + half('dirt-road') + STEP + 15, w: 60, h: 28, front: 'north' },
    yard: { x: 342, y: 256 + half('dirt-road') + STEP + 32, w: 78, h: 62, front: 'north' },
  },
  clear: [{ x: 256, y: 384, w: 2 * half('dirt-road') + 4, h: 256 }],
  landmarks: [
    { id: 'bailey', kind: 'paving', x: 256, y: 180, w: 44, h: 140, what: 'gravel' },
    ...wallRound(82, 22, 430, 218, [{ x: 256, y: 218 }]),
    prop('well', 352, 164),
    prop('hay-rick', 150, 170),
    prop('cart', 372, 176, { turns: 1 }),
    prop('wood-pile', 392, 96),
    prop('banner-pole', 222, 236),
    prop('banner-pole', 290, 236),
  ],
  venue: { w: 33, h: 25 },
  house: { w: [24, 32], h: [20, 24], floors: [1, 2], gap: [8, 24], setback: 6 },
});

const village = (): DistrictPlan => ({
  open: { n: true, e: true, s: true, w: true },
  roads: [ew('dirt-road', 256, 0, 512, 'Mill Road'), ns('dirt-road', 256, 0, 512), ew('cart-track', 136, 100, 452), ew('cart-track', 384, 50, 412)],
  rows: [
    ...along(
      'dirt-road',
      256,
      [
        [96, 160],
        [270, 420],
      ],
      [
        [100, 242],
        [360, 440],
      ],
    ),
    ...along('cart-track', 136, [
      [116, 242],
      [270, 390],
    ]),
    {
      base: 384 - half('cart-track') - STEP,
      front: 'south',
      spans: [
        [84, 242],
        [270, 400],
      ],
    },
    {
      base: 384 + half('cart-track') + STEP,
      front: 'north',
      spans: [
        [176, 242],
        [270, 380],
      ],
    },
  ],
  kept: {
    park: { x: 312, y: 302, w: 84, h: 62, front: 'north' },
    mill: { x: 430, y: 112, w: 32, h: 32, front: 'south' },
    farm: { x: 108, y: 436, w: 120, h: 86, front: 'north' },
    camp: { x: 470, y: 338, w: 60, h: 46, front: 'north' },
  },
  clear: [
    { x: 206, y: 204, w: 76, h: 64 },
    { x: 256, y: 256, w: 2 * half('dirt-road') + 4, h: 512 },
  ],
  landmarks: [
    {
      id: 'village-pond',
      kind: 'lake',
      x: 206,
      y: 204,
      r: 26,
      path: 'M 180 204 Q 180 184 204 183 Q 230 182 233 203 Q 235 224 208 225 Q 181 225 180 204 Z',
    },
    { id: 'strips-ne', kind: 'field', x: 330, y: 52, w: 116, h: 70 },
    { id: 'strips-nw', kind: 'field', x: 150, y: 52, w: 150, h: 70 },
    { id: 'strips-se', kind: 'field', x: 440, y: 452, w: 116, h: 92 },
    { id: 'strips-e', kind: 'field', x: 476, y: 190, w: 58, h: 88 },
    { id: 'strips-s', kind: 'field', x: 318, y: 464, w: 92, h: 60 },
    prop('well', 284, 286),
    prop('hay-rick', 398, 418),
    prop('hay-rick', 206, 100),
    prop('cart', 470, 246, { turns: 1 }),
    prop('wood-pile', 86, 288),
    prop('scarecrow', 440, 446),
    prop('scarecrow', 150, 48),
  ],
  venue: { w: 32, h: 23 },
  house: { w: [25, 32], h: [18, 22], floors: [1, 1], gap: [12, 30], setback: 11 },
});

const primitiveCamp = (): DistrictPlan => ({
  open: { n: true, e: true, s: true, w: true },
  roads: [ew('cart-track', 256, 0, 512, 'River Trail'), ns('cart-track', 256, 0, 512)],
  rows: [
    {
      base: 224,
      front: 'south',
      spans: [
        [72, 224],
        [288, 440],
      ],
    },
    {
      base: 288,
      front: 'north',
      spans: [
        [72, 224],
        [288, 440],
      ],
    },
    {
      base: 136,
      front: 'south',
      spans: [[110, 400]],
      houses: true,
    },
    {
      base: 382,
      front: 'north',
      spans: [[110, 400]],
      houses: true,
    },
  ],
  kept: {
    park: { x: 256, y: 256, w: 68, h: 68, front: 'north' },
    camp: { x: 356, y: 184, w: 56, h: 44, front: 'south' },
  },
  clear: [{ x: 256, y: 256, w: 72, h: 72 }],
  landmarks: [prop('wood-pile', 238, 240), prop('wood-pile', 274, 272), prop('hay-rick', 176, 178), prop('hay-rick', 348, 338)],
  landmarkSizes: {
    'council-lodge': { w: 30, h: 30, setback: 4 },
    'drying-canopy': { w: 24, h: 18, setback: 2 },
  },
  venue: { w: 20, h: 20 },
  house: { w: [16, 20], h: [16, 20], floors: [1, 1], gap: [22, 42], setback: 14 },
});

const PRIMITIVE: PlannedKit = {
  id: 'primitive',
  label: 'Primitive',
  countryRoad: 'cart-track',
  roadName: 'River Trail',
  traffic: false,
  trafficMode: 'none',
  plans: { camp: primitiveCamp(), village: primitiveCamp() },
  usual: 'camp',
};
const MEDIEVAL: PlannedKit = {
  id: 'medieval',
  label: 'Medieval',
  countryRoad: 'dirt-road',
  roadName: 'King’s Road',
  traffic: true,
  trafficMode: 'medieval-cart',
  plans: { 'walled-town': walledTown(), castle: castle(), village: village() },
  usual: 'village',
};
const INDUSTRIAL: WorldKit = {
  id: 'industrial',
  label: 'First Industrial Revolution',
  traffic: true,
  trafficMode: 'steam-carriage',
  countryRoad: 'cobbled',
  roadName: 'Turnpike Road',
};
const STEAMPUNK: WorldKit = {
  id: 'steampunk',
  label: 'Steampunk',
  traffic: true,
  trafficMode: 'steampunk',
  countryRoad: 'cobbled',
  roadName: 'Steam Turnpike',
};
const SOLARPUNK: WorldKit = {
  id: 'solarpunk',
  label: 'Solarpunk',
  traffic: true,
  trafficMode: 'solarpunk',
  countryRoad: 'walkway',
  roadName: 'Greenway Cycle-Path',
};
const ARCANE: WorldKit = {
  id: 'arcane',
  label: 'Arcane-Industrial',
  traffic: true,
  trafficMode: 'arcane',
  countryRoad: 'high-street',
  roadName: 'Ley-Stone Way',
};
/** A city as it might be later: the same grid of streets, with everything on it built differently. */
const SCI_FI: WorldKit = {
  id: 'sci-fi',
  label: 'Science fiction',
  traffic: true,
  trafficMode: 'scifi',
  roadName: 'Mag-Transit Ring',
};
export const WORLD_KITS: Record<WorldKitId, WorldKit> = {
  medieval: MEDIEVAL,
  primitive: PRIMITIVE,
  industrial: INDUSTRIAL,
  steampunk: STEAMPUNK,
  solarpunk: SOLARPUNK,
  arcane: ARCANE,
  'sci-fi': SCI_FI,
  ruined: RUINED,
  station: STATION,
  otherworld: OTHERWORLD,
  lunar: LUNAR,
  martian: MARTIAN,
  fey: FEY,
};

/** Resolve the active street traffic mode for a world. */
export function trafficModeOf(world: World): TrafficMode {
  const kit = worldKitOf(world);
  if (kit?.traffic === false) return 'none';
  if (kit?.id === 'industrial' && world.flags.techAge === 'electric') return 'vintage';
  if (kit?.trafficMode) return kit.trafficMode;
  if (!kit && world.flags.techAge === 'digital') return 'vintage';
  return 'modern';
}

export const isPlanned = (kit: WorldKit | null | undefined): kit is PlannedKit => !!kit && 'plans' in kit;

/** The kit a district is built from, or null for a modern one. */
export const districtKitOf = (world: World, district: Id | undefined): WorldKit | null =>
  WORLD_KITS[(groundOfDistrict(world, district)?.kit ?? world.flags.worldKit) as WorldKitId] ?? null;
/** The kit that what is around the player is built from, or null for a modern one. */
export const worldKitOf = (world: World): WorldKit | null =>
  districtKitOf(world, world.places[world.characters[world.playerId]?.location ?? '']?.district);

/** What the rooms of a place are built like. A ship tagged `built:station` stays what it is wherever it lands. */
export function roomKitOf(world: World, place: { district: Id; tags: readonly string[] }): WorldKit | null {
  const own = place.tags.find((t) => t.startsWith('built:'))?.slice(6);
  return own && Object.hasOwn(WORLD_KITS, own) ? WORLD_KITS[own as WorldKitId]! : districtKitOf(world, place.district);
}

type Box = { x: number; y: number; w: number; h: number };
/** Exactly as far apart as they should be is far enough, whatever the last decimal says. */
const HAIR = 1e-6;
const overlaps = (a: Box, b: Box, gap: number) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap - HAIR && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap - HAIR;
const onRow = (row: BuildingRow, x: number, w: number, h: number, back = 0): PlotSpace => ({
  x,
  y: row.front === 'south' ? row.base - back - h / 2 : row.base + back + h / 2,
  w,
  h,
  front: row.front,
});

const COURT = { w: 56, h: 36 };
/** With its cells away from the street, so that they are seen across the yard. */
const PRISON = { w: 88, h: 48 };

/** Find ground for each named place, then fill the rows with ordinary houses. */
export function settleDistrict<P extends { id: string; kind: string }>(
  plan: DistrictPlan,
  places: readonly P[],
  standing: Readonly<Record<string, PlotSpace>>,
  /** Ground kept for places that are closed or hidden for now. */
  reserved: readonly PlotSpace[],
  rnd: () => number,
): { plots: { place: P; at: PlotSpace }[]; infill: ChunkInfillBuilding[] } {
  const taken: Box[] = [...reserved, ...plan.clear];
  const plots: { place: P; at: PlotSpace }[] = [];
  const put = (place: P, at: PlotSpace) => {
    taken.push(at);
    plots.push({ place, at });
  };
  const kept = new Map(Object.entries(plan.kept));
  for (const p of places) {
    const had = standing[p.id];
    const own = kept.get(p.kind);
    if (!had && !own) continue;
    if (own) kept.delete(p.kind);
    put(p, had ?? own!);
  }
  // Nobody builds on ground meant for a place this town doesn't have yet.
  taken.push(...kept.values());
  const free = (at: Box) => !taken.some((t) => overlaps(at, t, 1));
  const { w, h } = plan.venue;
  const sizes = plan.landmarkSizes ?? {};
  const sites = plan.rows.flatMap((row) =>
    (row.houses ? [] : row.spans).flatMap(([a, b]) => {
      const n = Math.max(1, Math.floor((b - a) / (w + 4)));
      return Array.from({ length: n }, (_, i) => onRow(row, a + ((i + 0.5) / n) * (b - a), w, h));
    }),
  );
  // Spread over the rows rather than side by side.
  const spread = [...sites].map((s, i) => [((i * 7) % sites.length) + (i % 2) * 0.5, s] as const).sort((a, b) => a[0] - b[0]);
  /** Room for a court and its cells, with its front where everybody else's is, on a street that has that much. */
  const roomy = (size: { w: number; h: number }, front?: 'south'): PlotSpace | undefined =>
    spread
      .map(([, s]) => ({ ...s, ...size, y: s.y + ((s.front === 'south' ? -1 : 1) * (size.h - h)) / 2 }))
      .find((s) => {
        const [lo, hi] = [s.x - s.w / 2, s.x + s.w / 2];
        return (!front || s.front === front) && free(s) && plan.rows.some((r) => r.front === s.front && r.spans.some(([a, b]) => lo >= a && hi <= b));
      });
  for (const p of places) {
    if (plots.some((q) => q.place === p)) continue;
    const custom = sizes[p.kind];
    const court = custom ? undefined : p.kind === 'prison' ? roomy(PRISON, 'south') : p.kind === 'courthouse' ? roomy(COURT) : undefined;
    if (court) {
      put(p, court);
      continue;
    }
    const picked = spread.find(([, s]) => free(custom ? { ...s, w: custom.w, h: custom.h } : s))?.[1];
    if (picked) {
      put(p, custom ? { ...picked, w: custom.w, h: custom.h } : picked);
    } else {
      put(p, { ...sites[0]!, x: sites[0]!.x + plots.length });
    }
  }
  const infill: ChunkInfillBuilding[] = [];
  const { house } = plan;
  const between = ([a, b]: readonly [number, number]) => a + rnd() * (b - a);
  for (const row of plan.rows)
    for (const [a, b] of row.spans) {
      let x = a;
      while (x < b - house.w[0]) {
        const [bw, bh] = [Math.round(Math.min(between(house.w), b - x)), Math.round(between(house.h))];
        const at = onRow(row, x + bw / 2, bw, bh, Math.round(rnd() * house.setback));
        if (free(at)) {
          taken.push(at);
          infill.push({ ...at, floors: Math.round(between(house.floors)) });
          x += bw + between(house.gap);
        } else x += 3;
      }
    }
  return { plots, infill };
}
