// Plans for a town after the end of ordinary life: a street that was walled off in a hurry and is still lived in, the
// town round it that nobody looks after, and the road out past the hospital.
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

/** The lived-in part: x from, y from, x to, y to. */
const FOLD = [96, 134, 416, 392] as const;
/** Half the gap a gate leaves, posts and all. */
const GATE = 17;

/** Whatever was heavy and to hand, end to end, with a gate where the street runs out at either side. */
function wallOfScrap([x0, y0, x1, y1]: typeof FOLD, street: number): ChunkLandmark[] {
  const out: ChunkLandmark[] = [];
  const run = (from: number, to: number, line: number, across: boolean) => {
    const n = Math.max(1, Math.round((to - from) / 32));
    const long = (to - from) / n;
    for (let i = 0; i < n; i++) {
      const mid = from + (i + 0.5) * long;
      out.push({
        id: `wall-${across ? 'x' : 'y'}${line}-${Math.round(mid)}`,
        kind: 'town-wall',
        x: across ? mid : line,
        y: across ? line : mid,
        w: across ? long : 6.6,
        h: across ? 6.6 : long,
      });
    }
  };
  run(x0, x1, y0, true);
  run(x0, x1, y1, true);
  for (const x of [x0, x1]) {
    run(y0, street - GATE, x, false);
    run(street + GATE, y1, x, false);
    out.push({ id: `gate-${x}`, kind: 'gatehouse', x, y: street, w: GATE * 2, h: 14 });
    for (const y of [y0, y1]) out.push({ id: `tower-${x}-${y}`, kind: 'tower', x, y, r: 5.4 });
  }
  return out;
}

const ST = half('street');
const holdfast = (): DistrictPlan => ({
  open: { n: false, e: true, s: false, w: true },
  tended: { x: (FOLD[0] + FOLD[2]) / 2, y: (FOLD[1] + FOLD[3]) / 2, w: FOLD[2] - FOLD[0], h: FOLD[3] - FOLD[1] },
  roads: [ew('street', 256, 0, 512, 'Kestrel Row')],
  rows: [
    north('street', 256, [[108, 404]]),
    south('street', 256, [[108, 216]]),
    // Outside, where nobody lives any more.
    {
      houses: true,
      ...north('street', 256, [
        [6, 84],
        [430, 506],
      ]),
    },
    {
      houses: true,
      ...south('street', 256, [
        [6, 84],
        [430, 506],
      ]),
    },
  ],
  kept: {
    farm: { x: 292, y: 330, w: 130, h: 92, front: 'north' },
    yard: { x: 386, y: 256 + ST + 2 + 21, w: 46, h: 40, front: 'north' },
  },
  clear: [{ x: 256, y: 256, w: 512, h: 2 * ST - 1 }],
  landmarks: [
    { id: 'fold', kind: 'paving', what: 'earth', x: 256, y: (FOLD[1] + FOLD[3]) / 2, w: FOLD[2] - FOLD[0], h: FOLD[3] - FOLD[1] },
    ...wallOfScrap(FOLD, 256),
    thing('water-tank', 128, 150),
    thing('water-tank', 142, 150),
    thing('hand-pump', 238, 170),
    thing('planter', 186, 158),
    thing('planter', 206, 158),
    thing('planter', 226, 158),
    thing('planter', 186, 170),
    thing('planter', 206, 170),
    thing('planter', 226, 170),
    thing('wood-pile', 270, 150),
    thing('container', 340, 150),
    thing('fire-barrel', 256, 166),
    thing('bench', 248, 160),
    thing('bench', 264, 160),
    thing('wood-pile', 124, 372),
    thing('container', 160, 374),
    thing('water-tank', 200, 372),
    thing('sandbags', 396, 300, 1),
    thing('barricade', 70, 252, 1),
    thing('barricade', 446, 262, 1),
    thing('dead-bus', 476, 252, 1),
  ],
  venue: { w: 38, h: 28 },
  house: { w: [28, 36], h: [22, 26], floors: [2, 3], gap: [0.8, 3], setback: 0 },
});

const AV = half('avenue');
const city = (): BuildingRow['spans'] => [
  [112 + ST + 2, 256 - AV - 2],
  [256 + AV + 2, 400 - ST - 2],
  [8, 112 - ST - 2],
  [400 + ST + 2, 504],
];
const ruinedTown = (): DistrictPlan => ({
  open: { n: true, e: true, s: false, w: true },
  roads: [
    ew('avenue', 256, 0, 512, 'Market Street'),
    ns('avenue', 256, 0, 512),
    ew('street', 120, 6, 506),
    ew('street', 392, 6, 506),
    ns('street', 112, 120, 392),
    ns('street', 400, 120, 392),
  ],
  rows: [
    north('avenue', 256, city()),
    south('avenue', 256, city()),
    north('street', 120, city()),
    south('street', 120, city()),
    north('street', 392, city()),
    south('street', 392, city()),
  ],
  kept: { park: { x: 184, y: 256 + AV + 1 + 33, w: 78, h: 64, front: 'north' } },
  clear: [
    { x: 256, y: 256, w: 2 * AV + 1, h: 512 },
    { x: 112, y: 256, w: 2 * ST + 1, h: 276 },
    { x: 400, y: 256, w: 2 * ST + 1, h: 276 },
  ],
  landmarks: [
    thing('dead-bus', 330, 250, 1),
    thing('barricade', 262, 176),
    thing('barricade', 246, 180),
    thing('rubble', 300, 292),
    thing('rubble', 420, 226),
    thing('rubble', 86, 150),
    thing('rubble', 226, 100),
    thing('rubble', 330, 372),
    thing('rubble', 140, 410),
    thing('container', 470, 402, 1),
  ],
  venue: { w: 40, h: 29 },
  house: { w: [28, 38], h: [22, 28], floors: [2, 4], gap: [1, 9], setback: 1 },
});

const HW = half('highway');
const hollowRoad = (): DistrictPlan => ({
  open: { n: false, e: true, s: true, w: true },
  roads: [ew('highway', 256, 0, 512, 'Hollow Road'), ns('highway', 256, 256, 512), ew('street', 392, 60, 452)],
  rows: [
    north('highway', 256, [
      [20, 150],
      [366, 492],
    ]),
    south('highway', 256, [
      [20, 236],
      [276, 500],
    ]),
    north('street', 392, [
      [70, 238],
      [274, 440],
    ]),
    south('street', 392, [
      [70, 238],
      [274, 440],
    ]),
  ],
  kept: {
    hospital: { x: 256, y: 256 - HW - 1 - 40, w: 124, h: 46, front: 'south' },
    camp: { x: 428, y: 300, w: 70, h: 54, front: 'north' },
    farm: { x: 104, y: 456, w: 120, h: 86, front: 'north' },
  },
  clear: [
    { x: 256, y: 226, w: 128, h: 40 },
    { x: 256, y: 384, w: 2 * HW + 4, h: 256 },
  ],
  landmarks: [
    { id: 'forecourt', kind: 'paving', what: 'tarmac', x: 256, y: 256 - HW - 9, w: 124, h: 16 },
    thing('barricade', 380, 252, 1),
    thing('barricade', 384, 266, 1),
    thing('sandbags', 372, 276),
    thing('dead-bus', 206, 238),
    thing('rubble', 330, 420),
    thing('rubble', 120, 236),
    { id: 'field-n', kind: 'field', x: 92, y: 90, w: 140, h: 100 },
    { id: 'field-e', kind: 'field', x: 430, y: 96, w: 130, h: 110 },
    thing('scarecrow', 100, 82),
  ],
  venue: { w: 40, h: 28 },
  house: { w: [26, 34], h: [20, 25], floors: [1, 2], gap: [8, 26], setback: 6 },
});

export const RUINED: PlannedKit = {
  id: 'ruined',
  label: 'After the end',
  countryRoad: 'highway',
  roadName: 'Old road',
  traffic: false,
  plans: { holdfast: holdfast(), 'ruined-town': ruinedTown(), 'ruined-outskirts': hollowRoad() },
  usual: 'ruined-town',
};
