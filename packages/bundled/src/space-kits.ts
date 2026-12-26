// Plans for places away from Earth: a station with nothing under it, the empty space a ship crosses, and towns on
// other people's planets.
import { METRES_PER_UNIT } from './land';
import { ROAD_KINDS, roadWidth, type RoadKindId } from './roads';
import type { ChunkLandmark, ChunkRoadSegment } from './world-map-chunks';
import type { BuildingRow, DistrictPlan, PlannedKit } from './world-kits';

const half = (id: RoadKindId) => roadWidth(ROAD_KINDS[id]) / 2 / METRES_PER_UNIT;
const STEP = 1;
const ew = (road: RoadKindId, y: number, x1: number, x2: number, name?: string): ChunkRoadSegment => ({
  x1,
  y1: y,
  x2,
  y2: y,
  road,
  ...(name ? { name } : {}),
});
const ns = (road: RoadKindId, x: number, y1: number, y2: number): ChunkRoadSegment => ({ x1: x, y1, x2: x, y2, road });
const north = (road: RoadKindId, y: number, spans: BuildingRow['spans']): BuildingRow => ({ base: y - half(road) - STEP, front: 'south', spans });
const south = (road: RoadKindId, y: number, spans: BuildingRow['spans']): BuildingRow => ({ base: y + half(road) + STEP, front: 'north', spans });
const thing = (what: string, x: number, y: number, turns = 0): ChunkLandmark => ({ id: `${what}-${x}-${y}`, kind: 'prop', what, x, y, turns });
const pad = (x: number, y: number, w: number, h: number): ChunkLandmark => ({ id: `pad-${x}-${y}`, kind: 'paving', what: 'pad', x, y, w, h });

/** One to hire, on the pad it goes up from. Between two there is room for a third to come down. */
const skiff = (x: number, y: number): ChunkLandmark => ({ id: `skiff-${x}-${y}`, kind: 'mooring', what: 'skiff', x, y });

/** How much ground a small ship takes up. */
const BERTH = { w: 60, h: 34 };
const W = half('walkway');

const promenade = (): DistrictPlan => {
  const blocks: BuildingRow['spans'] = [
    [120 + W + 2, 392 - W - 2],
    [52, 120 - W - 2],
    [392 + W + 2, 460],
  ];
  return {
    open: { n: false, e: true, s: false, w: false },
    deck: [
      { x: 256, y: 256, w: 424, h: 300 },
      { x: 490, y: 256, w: 44, h: 54 },
    ],
    roads: [
      ew('walkway', 256, 52, 512, 'The Promenade'),
      ew('walkway', 146, 52, 460),
      ew('walkway', 366, 52, 460),
      ns('walkway', 120, 146, 366),
      ns('walkway', 392, 146, 366),
    ],
    rows: [north('walkway', 256, blocks), south('walkway', 256, blocks), south('walkway', 146, blocks), north('walkway', 366, blocks)],
    kept: { park: { x: 256, y: 256 + W + 1 + 26, w: 96, h: 52, front: 'north' } },
    clear: [
      { x: 256, y: 256, w: 512, h: 2 * W },
      { x: 120, y: 256, w: 2 * W + 1, h: 230 },
      { x: 392, y: 256, w: 2 * W + 1, h: 230 },
    ],
    landmarks: [
      thing('field-post', 52, 114),
      thing('field-post', 460, 114),
      thing('field-post', 52, 398),
      thing('field-post', 460, 398),
      thing('field-post', 256, 110),
      thing('field-post', 256, 402),
    ],
    venue: { w: 38, h: 26 },
    house: { w: [24, 34], h: [20, 26], floors: [2, 3], gap: [0.8, 6], setback: 1 },
  };
};

const docks = (): DistrictPlan => ({
  open: { n: false, e: false, s: false, w: true },
  deck: [
    { x: 14, y: 256, w: 28, h: 54 },
    { x: 226, y: 256, w: 400, h: 260 },
  ],
  roads: [ew('walkway', 256, 0, 416, 'Dockside'), ns('walkway', 300, 146, 256)],
  rows: [
    north('walkway', 256, [
      [36, 300 - W - 2],
      [300 + W + 2, 416],
    ]),
  ],
  kept: {
    ship: { x: 250, y: 256 + W + 3 + BERTH.h / 2, ...BERTH, front: 'north' },
    yard: { x: 356, y: 256 + W + 3 + 25, w: 70, h: 50, front: 'north' },
  },
  clear: [
    { x: 226, y: 256, w: 452, h: 2 * W },
    { x: 300, y: 200, w: 2 * W + 1, h: 120 },
    { x: 120, y: 318, w: 190, h: 96 },
  ],
  landmarks: [
    pad(250, 256 + W + 3 + BERTH.h / 2, BERTH.w + 12, BERTH.h + 8),
    pad(150, 256 + W + 3 + BERTH.h / 2, BERTH.w + 12, BERTH.h + 8),
    pad(70, 256 + W + 3 + BERTH.h / 2, BERTH.w + 4, BERTH.h + 8),
    thing('shuttle', 150, 256 + W + 3 + BERTH.h / 2),
    skiff(46, 256 + W + 3 + BERTH.h / 2),
    skiff(94, 256 + W + 3 + BERTH.h / 2),
    thing('cargo-stack', 60, 336),
    thing('cargo-stack', 82, 340, 1),
    thing('cargo-stack', 398, 150),
    thing('cargo-stack', 376, 142, 1),
    thing('field-post', 34, 134),
    thing('field-post', 418, 134),
    thing('field-post', 34, 378),
    thing('field-post', 418, 378),
  ],
  venue: { w: 40, h: 28 },
  house: { w: [28, 36], h: [22, 26], floors: [1, 2], gap: [6, 20], setback: 2 },
});

/** Nothing but the ship. */
const between = (): DistrictPlan => ({
  open: { n: false, e: false, s: false, w: false },
  deck: [],
  roads: [],
  rows: [{ base: 256, front: 'south', spans: [[200, 312]] }],
  kept: { ship: { x: 256, y: 256, ...BERTH, front: 'north' } },
  clear: [],
  landmarks: [],
  venue: { w: 40, h: 28 },
  house: { w: [900, 900], h: [20, 20], floors: [1, 1], gap: [1, 1], setback: 0 },
});

export const STATION: PlannedKit = {
  id: 'station',
  label: 'Space station',
  countryRoad: 'walkway',
  roadName: 'Walkway',
  traffic: false,
  plans: { promenade: promenade(), docks: docks(), 'open-space': between() },
  usual: 'promenade',
};

const T = half('trail');
const D = half('dirt-road');
/** Where ships come down, and what people from elsewhere have put up round it. */
const landing = (): DistrictPlan => ({
  open: { n: false, e: true, s: false, w: false },
  roads: [ew('dirt-road', 256, 70, 512, 'Landing road')],
  rows: [north('dirt-road', 256, [[90, 420]]), south('dirt-road', 256, [[330, 470]])],
  kept: {
    ship: { x: 200, y: 256 + D + 8 + BERTH.h / 2, ...BERTH, front: 'north' },
    yard: { x: 110, y: 256 + D + 6 + 24, w: 60, h: 46, front: 'north' },
    farm: { x: 420, y: 400, w: 130, h: 92, front: 'north' },
  },
  clear: [
    { x: 290, y: 256, w: 450, h: 2 * D + 2 },
    { x: 200, y: 316, w: 120, h: 90 },
  ],
  landmarks: [
    pad(200, 256 + D + 8 + BERTH.h / 2, BERTH.w + 16, BERTH.h + 12),
    pad(200, 384, BERTH.w + 16, BERTH.h + 12),
    skiff(174, 384),
    skiff(226, 384),
    thing('cargo-stack', 262, 290),
    thing('cargo-stack', 262, 384, 1),
    thing('dish', 70, 200),
    thing('dish', 446, 190),
    thing('field-post', 158, 408),
    thing('field-post', 242, 408),
    thing('spire', 60, 420),
    thing('spire', 300, 60),
    thing('spire', 330, 78),
  ],
  venue: { w: 38, h: 26 },
  house: { w: [24, 32], h: [18, 22], floors: [1, 1], gap: [10, 26], setback: 8 },
});

/** Round houses round a pool, with paths between them. */
const grown = (): DistrictPlan => ({
  open: { n: true, e: true, s: true, w: true },
  roads: [
    ew('dirt-road', 256, 0, 512, 'The Long Way'),
    ns('dirt-road', 256, 0, 512),
    ew('trail', 136, 90, 422),
    ew('trail', 376, 90, 422),
    ns('trail', 90, 136, 376),
    ns('trail', 422, 136, 376),
  ],
  rows: [
    north('dirt-road', 256, [
      [98, 200],
      [312, 414],
    ]),
    south('dirt-road', 256, [
      [98, 200],
      [312, 414],
    ]),
    north('trail', 136, [
      [96, 256 - D - 4],
      [256 + D + 4, 416],
    ]),
    south('trail', 376, [
      [96, 256 - D - 4],
      [256 + D + 4, 416],
    ]),
    { houses: true, ...south('trail', 136, [[100, 214], [298, 412]]) }, // prettier-ignore
    { houses: true, ...north('trail', 376, [[100, 214], [298, 412]]) }, // prettier-ignore
  ],
  kept: {
    park: { x: 256, y: 312, w: 78, h: 66, front: 'north' },
    pasture: { x: 460, y: 440, w: 90, h: 100, front: 'north' },
  },
  clear: [
    { x: 256, y: 206, w: 74, h: 74 },
    { x: 256, y: 256, w: 512, h: 2 * D + 1 },
    { x: 256, y: 256, w: 2 * D + 1, h: 512 },
    { x: 90, y: 256, w: 2 * T + 1, h: 244 },
    { x: 422, y: 256, w: 2 * T + 1, h: 244 },
  ],
  landmarks: [
    {
      id: 'moon-pool',
      kind: 'lake',
      x: 218,
      y: 204,
      r: 24,
      path: 'M 194 204 Q 194 184 217 182 Q 243 182 244 203 Q 245 224 219 226 Q 194 225 194 204 Z',
    },
    thing('glow-pod', 246, 234),
    thing('glow-pod', 186, 226),
    thing('glow-pod', 250, 186),
    thing('glow-pod', 300, 236),
    thing('glow-pod', 210, 282),
    thing('spire', 292, 190),
    thing('spire', 306, 206),
    thing('spire', 40, 60),
    thing('spire', 470, 70),
    thing('spire', 62, 448),
    { id: 'terrace-n', kind: 'field', x: 150, y: 60, w: 140, h: 60 },
    { id: 'terrace-s', kind: 'field', x: 140, y: 456, w: 150, h: 66 },
  ],
  venue: { w: 34, h: 26 },
  house: { w: [22, 30], h: [20, 26], floors: [1, 2], gap: [7, 20], setback: 7 },
});

/** A town in a dip, out of the wind: one street through it, and a field of glass at the foot. */
const hollow = (): DistrictPlan => {
  const blocks: BuildingRow['spans'] = [
    [60, 130 - T - 3],
    [130 + T + 3, 382 - T - 3],
    [382 + T + 3, 452],
  ];
  return {
    open: { n: false, e: true, s: false, w: true },
    roads: [
      ew('dirt-road', 226, 0, 512, 'The Hollow'),
      ew('trail', 128, 130, 382),
      ew('trail', 356, 130, 382),
      ns('trail', 130, 128, 356),
      ns('trail', 382, 128, 356),
    ],
    rows: [
      north('dirt-road', 226, blocks),
      south('dirt-road', 226, blocks),
      { houses: true, ...north('trail', 128, [[136, 376]]) },
      {
        houses: true,
        ...south('trail', 356, [
          [60, 150],
          [362, 452],
        ]),
      },
    ],
    kept: { park: { x: 256, y: 356 + T + 4 + 38, w: 150, h: 74, front: 'north' } },
    clear: [
      { x: 256, y: 226, w: 512, h: 2 * D },
      { x: 130, y: 242, w: 2 * T + 1, h: 232 },
      { x: 382, y: 242, w: 2 * T + 1, h: 232 },
    ],
    landmarks: [
      ...[84, 172, 214, 298, 340, 428].map((x, i) => thing('glow-pod', x, 226 + (i % 2 ? 1 : -1) * (D + 2))),
      thing('spire', 40, 60),
      thing('spire', 58, 74),
      thing('spire', 470, 90),
      thing('spire', 452, 452),
      thing('spire', 476, 440),
      thing('spire', 62, 440),
      ...(
        [
          [40, 160, 20],
          [472, 330, 22],
          [90, 60, 26],
          [330, 56, 22],
          [430, 400, 18],
          [100, 430, 24],
        ] as const
      ).map(([x, y, r]) => ({ id: `caps-${x}`, kind: 'grove' as const, x, y, r })),
    ],
    venue: { w: 34, h: 26 },
    house: { w: [22, 30], h: [20, 25], floors: [1, 2], gap: [6, 16], setback: 5 },
  };
};

export const OTHERWORLD: PlannedKit = {
  id: 'otherworld',
  label: 'Another planet',
  countryRoad: 'dirt-road',
  roadName: 'Old way',
  traffic: false,
  plans: { landing: landing(), 'grown-town': grown(), hollow: hollow() },
  usual: 'grown-town',
};

const lunarOutpost = (): DistrictPlan => ({
  open: { n: false, e: true, s: false, w: false },
  roads: [ew('trail', 256, 76, 512, 'Rover Track')],
  rows: [north('trail', 256, [[118, 360]])],
  kept: {
    park: { x: 224, y: 294, w: 74, h: 52, front: 'north' },
    ship: { x: 332, y: 294, ...BERTH, front: 'north' },
  },
  clear: [
    { x: 294, y: 256, w: 440, h: 2 * T + 4 },
    { x: 224, y: 294, w: 94, h: 74 },
    { x: 332, y: 294, w: BERTH.w + 18, h: BERTH.h + 18 },
  ],
  landmarks: [
    pad(224, 294, 80, 56),
    thing('floodlight', 184, 266),
    thing('floodlight', 264, 266),
    thing('floodlight', 184, 322),
    thing('floodlight', 264, 322),
    thing('dish', 148, 212),
    thing('antenna-tower', 352, 204),
    thing('solar-array', 366, 332),
    thing('solar-array', 400, 332),
    thing('cargo-stack', 146, 308),
    thing('isru-refinery', 114, 294),
    thing('crater', 68, 86),
    thing('crater', 446, 76),
    thing('crater', 66, 444),
    thing('crater', 448, 446),
  ],
  venue: { w: 34, h: 24 },
  house: { w: [24, 30], h: [18, 22], floors: [1, 1], gap: [24, 46], setback: 10 },
});

export const LUNAR: PlannedKit = {
  id: 'lunar',
  label: 'Lunar outpost',
  countryRoad: 'trail',
  roadName: 'Rover track',
  traffic: false,
  plans: { outpost: lunarOutpost() },
  usual: 'outpost',
};

const martianOutpost = (): DistrictPlan => ({
  open: { n: false, e: true, s: false, w: false },
  roads: [ew('trail', 256, 76, 512, 'Dust Track')],
  rows: [north('trail', 256, [[118, 360]])],
  kept: {
    park: { x: 224, y: 294, w: 74, h: 52, front: 'north' },
    ship: { x: 332, y: 294, ...BERTH, front: 'north' },
  },
  clear: [
    { x: 294, y: 256, w: 440, h: 2 * T + 4 },
    { x: 224, y: 294, w: 94, h: 74 },
    { x: 332, y: 294, w: BERTH.w + 18, h: BERTH.h + 18 },
  ],
  landmarks: [
    pad(224, 294, 80, 56),
    thing('floodlight', 184, 266),
    thing('floodlight', 264, 266),
    thing('floodlight', 184, 322),
    thing('floodlight', 264, 322),
    thing('dish', 148, 212),
    thing('antenna-tower', 352, 204),
    thing('solar-array', 366, 332),
    thing('solar-array', 400, 332),
    thing('cargo-stack', 146, 308),
    thing('isru-refinery', 114, 294),
    thing('basalt-mesa', 64, 84),
    thing('basalt-mesa', 452, 74),
    thing('crater', 68, 444),
    thing('basalt-mesa', 446, 448),
  ],
  venue: { w: 34, h: 24 },
  house: { w: [24, 30], h: [18, 22], floors: [1, 1], gap: [24, 46], setback: 10 },
});

export const MARTIAN: PlannedKit = {
  id: 'martian',
  label: 'Martian outpost',
  countryRoad: 'trail',
  roadName: 'Dust track',
  traffic: false,
  plans: { outpost: martianOutpost() },
  usual: 'outpost',
};

const feyGlade = (): DistrictPlan => ({
  open: { n: true, e: true, s: true, w: true },
  roads: [ew('trail', 256, 0, 512, 'Moss Trail'), ns('trail', 256, 0, 512)],
  rows: [
    north('trail', 256, [
      [88, 200],
      [312, 424],
    ]),
    south('trail', 256, [
      [88, 200],
      [312, 424],
    ]),
  ],
  kept: {
    park: { x: 256, y: 256, w: 84, h: 72, front: 'north' },
  },
  clear: [
    { x: 256, y: 256, w: 512, h: 2 * T + 2 },
    { x: 256, y: 256, w: 2 * T + 2, h: 512 },
    { x: 256, y: 256, w: 94, h: 82 },
    { x: 154, y: 174, w: 66, h: 66 },
  ],
  landmarks: [
    {
      id: 'moon-pool',
      kind: 'lake',
      x: 154,
      y: 174,
      r: 22,
      path: 'M 132 174 Q 132 154 154 152 Q 176 154 176 174 Q 176 194 154 196 Q 132 194 132 174 Z',
    },
    thing('standing-crystal', 202, 212),
    thing('standing-crystal', 312, 210),
    thing('standing-crystal', 204, 304),
    thing('standing-crystal', 310, 306),
    thing('ley-stone', 184, 152),
    thing('ley-stone', 332, 336),
    thing('glow-pod', 228, 232),
    thing('glow-pod', 284, 232),
    thing('glow-pod', 228, 282),
    thing('glow-pod', 284, 282),
    thing('aether-crucible', 326, 276),
    ...(
      [
        [72, 82, 24],
        [438, 88, 26],
        [78, 434, 26],
        [436, 428, 24],
        [152, 74, 20],
        [360, 440, 20],
      ] as const
    ).map(([x, y, r]) => ({ id: `fey-grove-${x}-${y}`, kind: 'grove' as const, x, y, r })),
  ],
  venue: { w: 32, h: 24 },
  house: { w: [20, 26], h: [18, 22], floors: [1, 1], gap: [28, 52], setback: 10 },
});

export const FEY: PlannedKit = {
  id: 'fey',
  label: 'Fey twilight glade',
  countryRoad: 'trail',
  roadName: 'Moss trail',
  traffic: false,
  plans: { glade: feyGlade() },
  usual: 'glade',
};
