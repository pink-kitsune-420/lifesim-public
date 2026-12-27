// Roads as rows of strips. The town plan leaves room for them, the map and every view draw them, residents keep to
// their pavements and traffic to their lanes, all from the same description. A new kind of road is one entry here.

import { METRES_PER_UNIT, WORLD_CHUNK_SIZE } from './land';
import type { ChunkRoadSegment, WorldMapChunk } from './world-map-chunks';

export interface RoadStrip {
  use: 'pavement' | 'parking' | 'lane' | 'median' | 'verge';
  /** Metres across. */
  w: number;
  /** Which way a lane runs: 1 along the road (east or south), -1 back. */
  dir?: 1 | -1;
}
export interface RoadKind {
  id: string;
  label: string;
  /** From left to right for someone going along it, east or south. */
  strips: readonly RoadStrip[];
  /** What it is made of. */
  surface: string;
  /** The colour of its pavement, verge or median. */
  side: string;
  /** Painted lines, if it has them. */
  line?: string;
  /** Metres per second people drive here. */
  speed: number;
  /** Lamps and trees along the pavement, and zebra crossings at corners. */
  city?: boolean;
  /** Has the right of way, and lights where two of them cross. */
  main?: boolean;
}

const both = (half: readonly RoadStrip[]): RoadStrip[] => [
  ...half.map((s): RoadStrip => (s.use === 'lane' ? { ...s, dir: -1 } : s)),
  ...[...half].reverse().map((s): RoadStrip => (s.use === 'lane' ? { ...s, dir: 1 } : s)),
];
const PAVED = '#cfc6ba';
const ASPHALT = '#5d6470';

export const ROAD_KINDS = {
  avenue: {
    id: 'avenue',
    label: 'Avenue',
    strips: both([
      { use: 'pavement', w: 3.2 },
      { use: 'parking', w: 2.2 },
      { use: 'lane', w: 3.1 },
      { use: 'lane', w: 3.1 },
    ]),
    surface: ASPHALT,
    side: PAVED,
    line: '#f0e3bb',
    speed: 11,
    city: true,
    main: true,
  },
  street: {
    id: 'street',
    label: 'Street',
    strips: both([
      { use: 'pavement', w: 2.6 },
      { use: 'parking', w: 2.1 },
      { use: 'lane', w: 2.9 },
    ]),
    surface: ASPHALT,
    side: PAVED,
    line: '#e4dcc6',
    speed: 8,
    city: true,
  },
  highway: {
    id: 'highway',
    label: 'Country road',
    strips: both([
      { use: 'verge', w: 0.8 },
      { use: 'lane', w: 3.5 },
    ]),
    surface: ASPHALT,
    side: '#a39f86',
    line: '#f0e3bb',
    speed: 15,
    main: true,
  },
  cobbled: {
    id: 'cobbled',
    label: 'Cobbled lane',
    strips: both([
      { use: 'pavement', w: 1.2 },
      { use: 'lane', w: 2.3 },
    ]),
    surface: '#a59c8f',
    side: '#bdb3a2',
    speed: 4,
  },
  'high-street': {
    id: 'high-street',
    label: 'Cobbled high street',
    strips: both([
      { use: 'pavement', w: 1.7 },
      { use: 'lane', w: 2.7 },
    ]),
    surface: '#a39a8c',
    side: '#b9ae9b',
    speed: 4,
  },
  'dirt-road': {
    id: 'dirt-road',
    label: 'Dirt road',
    strips: both([
      { use: 'verge', w: 0.5 },
      { use: 'lane', w: 2.2 },
    ]),
    surface: '#b89a6d',
    side: '#a99a6b',
    speed: 5,
  },
  'cart-track': {
    id: 'cart-track',
    label: 'Cart track',
    strips: [
      { use: 'lane', w: 0.75, dir: 1 },
      { use: 'median', w: 0.9 },
      { use: 'lane', w: 0.75, dir: 1 },
    ],
    surface: '#b3956a',
    side: '#8fae6c',
    speed: 4,
  },
  walkway: {
    id: 'walkway',
    label: 'Walkway',
    strips: both([
      { use: 'pavement', w: 2.2 },
      { use: 'lane', w: 2 },
    ]),
    surface: '#aab6c0',
    side: '#c3ccd3',
    line: '#46d3ff',
    speed: 3,
    city: true,
  },
  trail: { id: 'trail', label: 'Footpath', strips: [{ use: 'lane', w: 1.9 }], surface: '#c2a77c', side: '#c2a77c', speed: 0 },
  alley: {
    id: 'alley',
    label: 'Pedestrian alley',
    strips: [{ use: 'pavement', w: 2.6 }],
    surface: '#9c9286',
    side: '#b5aa9d',
    speed: 0,
  },
  promenade: {
    id: 'promenade',
    label: 'Civic promenade',
    strips: [
      { use: 'verge', w: 0.6 },
      { use: 'pavement', w: 3.6 },
      { use: 'verge', w: 0.6 },
    ],
    surface: '#c4b8a6',
    side: '#7fa16d',
    speed: 0,
  },
  greenway: {
    id: 'greenway',
    label: 'Greenway path',
    strips: [
      { use: 'verge', w: 0.9 },
      { use: 'pavement', w: 2.2 },
      { use: 'verge', w: 0.9 },
    ],
    surface: '#c2a882',
    side: '#6d9b58',
    speed: 0,
  },
} as const satisfies Record<string, RoadKind>;
export type RoadKindId = keyof typeof ROAD_KINDS;
export const roadKind = (id: RoadKindId): RoadKind => ROAD_KINDS[id];

/** Each strip with where its middle lies, in metres right of the centre line. */
export function stripsOf(kind: RoadKind): (RoadStrip & { at: number })[] {
  let edge = -roadWidth(kind) / 2;
  return kind.strips.map((s) => {
    edge += s.w;
    return { ...s, at: edge - s.w / 2 };
  });
}
/** From building line to building line, in metres. */
export const roadWidth = (kind: RoadKind): number => kind.strips.reduce((n, s) => n + s.w, 0);
/** From kerb to kerb. */
export const carriageWidth = (kind: RoadKind): number => kind.strips.reduce((n, s) => n + (s.use === 'pavement' ? 0 : s.w), 0);
export const lanesOf = (kind: RoadKind) => stripsOf(kind).filter((s): s is RoadStrip & { at: number; dir: 1 | -1 } => s.use === 'lane' && !!s.dir);
/** Where people walk, in metres from the centre line: the middle of the pavement, nearer the walls than the lamps. */
export const walkLine = (kind: RoadKind): number => carriageWidth(kind) / 2 + ((roadWidth(kind) - carriageWidth(kind)) / 2) * 0.6;

/** The joined-up bands people drive on, as [from, to] across the road. */
export function drivenBands(kind: RoadKind): [number, number][] {
  const bands: [number, number][] = [];
  for (const s of stripsOf(kind)) {
    if (s.use !== 'lane' && s.use !== 'parking') continue;
    const last = bands.at(-1);
    if (last && Math.abs(last[1] - (s.at - s.w / 2)) < 1e-6) last[1] = s.at + s.w / 2;
    else bands.push([s.at - s.w / 2, s.at + s.w / 2]);
  }
  return bands;
}

/** A straight road of one map tile in world metres. */
export interface RoadRun {
  kind: RoadKind;
  /** Runs along x (east) or z (south). */
  axis: 'x' | 'z';
  /** Where its centre line lies on the other axis. */
  line: number;
  from: number;
  to: number;
  /** The narrower road it turns into at either end. */
  narrows: { start?: RoadKind; end?: RoadKind };
  /** What is left of it between junctions. */
  spans: { from: number; to: number }[];
}
export interface Junction {
  x: number;
  z: number;
  /** Half the box where the two carriageways meet. */
  hx: number;
  hz: number;
  /** Which ways lead out of it. */
  arms: { e: boolean; w: boolean; s: boolean; n: boolean };
  across: RoadKind;
  down: RoadKind;
  /** Two main roads crossing: traffic lights. */
  lights: boolean;
}

/** A point `along` a road and `at` metres right of its centre line, for someone going east or south. */
export const onRoad = (r: Pick<RoadRun, 'axis' | 'line'>, along: number, at: number): { x: number; z: number } =>
  r.axis === 'x' ? { x: along, z: r.line + at } : { x: r.line - at, z: along };
/** The way a lane faces: 0 = south, a quarter turn = east. */
export const laneYaw = (axis: 'x' | 'z', dir: 1 | -1): number => (axis === 'x' ? (dir * Math.PI) / 2 : dir === 1 ? 0 : Math.PI);

const known = new WeakMap<WorldMapChunk, { runs: RoadRun[]; junctions: Junction[] }>();

/** The straight roads of a map tile and where they meet. */
export function roadsOf(chunk: WorldMapChunk): { runs: RoadRun[]; junctions: Junction[] } {
  const had = known.get(chunk);
  if (had) return had;
  const U = METRES_PER_UNIT;
  const [ox, oz] = [chunk.cx * WORLD_CHUNK_SIZE, chunk.cy * WORLD_CHUNK_SIZE];
  const run = (r: ChunkRoadSegment): RoadRun => {
    const axis = r.y1 === r.y2 ? 'x' : 'z';
    const [a, b, line] = axis === 'x' ? [ox + r.x1, ox + r.x2, oz + r.y1] : [oz + r.y1, oz + r.y2, ox + r.x1];
    return {
      kind: roadKind(r.road),
      axis,
      line: line * U,
      from: Math.min(a, b) * U,
      to: Math.max(a, b) * U,
      narrows: { ...(r.narrows?.start ? { start: roadKind(r.narrows.start) } : {}), ...(r.narrows?.end ? { end: roadKind(r.narrows.end) } : {}) },
      spans: [],
    };
  };
  const runs = chunk.roads.map(run);
  const junctions: Junction[] = [];
  for (const across of runs.filter((r) => r.axis === 'x'))
    for (const down of runs.filter((r) => r.axis === 'z')) {
      const [hx, hz] = [carriageWidth(down.kind) / 2, carriageWidth(across.kind) / 2];
      const [x, z] = [down.line, across.line];
      if (x < across.from - hx || x > across.to + hx || z < down.from - hz || z > down.to + hz) continue;
      junctions.push({
        x,
        z,
        hx,
        hz,
        arms: { w: across.from < x - hx, e: across.to > x + hx, n: down.from < z - hz, s: down.to > z + hz },
        across: across.kind,
        down: down.kind,
        lights: !!across.kind.main && !!down.kind.main && !!across.kind.city,
      });
    }
  for (const r of runs) {
    let at = r.from;
    const met = junctions
      // A road can change along its way: only the corners on this stretch of it count.
      .filter((j) =>
        r.axis === 'x' ? j.z === r.line && j.x >= r.from - j.hx && j.x <= r.to + j.hx : j.x === r.line && j.z >= r.from - j.hz && j.z <= r.to + j.hz,
      )
      .map((j) => (r.axis === 'x' ? ([j.x, j.hx] as const) : ([j.z, j.hz] as const)))
      .sort((p, q) => p[0] - q[0]);
    for (const [mid, half] of met) {
      if (mid - half - at > 0.5) r.spans.push({ from: at, to: mid - half });
      at = Math.max(at, mid + half);
    }
    if (r.to - at > 0.5) r.spans.push({ from: at, to: r.to });
  }
  const out = { runs, junctions };
  known.set(chunk, out);
  return out;
}
