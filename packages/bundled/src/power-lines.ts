// Where the electricity is, on the map: a piece of land for each power station, a substation at the edge of each district,
// and the high lines between them. All of it follows from the grid and the town plan, so every view and the map agree.

import type { Id, World } from '@lifesim/engine';
import type { GasDef } from '@lifesim/mod-power';
import type { WaterDef } from '@lifesim/mod-water';
import { comesInAt, gridsOf, linesOf, powerOf, type GridDef, type StationDef } from '@lifesim/mod-power';
import { CHUNK_METRES, METRES_PER_UNIT, distanceTo, samplePath } from './land';
import { ROAD_KINDS, roadWidth, type RoadKindId } from './roads';
import { gasSites } from './gas-lines';
import { waterSites } from './water-lines';
import type { ChunkLandmark, ChunkRoadSegment, TownLayout, WorldMapChunk } from './world-map-chunks';

export interface PowerSpot {
  x: number;
  z: number;
}
export interface Pylon extends PowerSpot {
  /** `pylon` in the open, `end` where a line goes to earth, `yard` where it comes into a station or substation. */
  kind: 'pylon' | 'end' | 'yard';
  /** Whether the line runs east to west there. */
  alongX: boolean;
}
export interface HighSpan {
  /** The line it is part of, as in `linesOf`. */
  line: string;
  a: Pylon;
  b: Pylon;
  /** How far along its line, 0 to 1, at either end. */
  from: number;
  to: number;
}
export interface PowerMap {
  spans: HighSpan[];
  pylons: Pylon[];
  substations: ({ district: Id; grid: GridDef } & PowerSpot)[];
}

/** How far out of town the ring of high lines runs, in metres. */
const OUTSIDE = 27;
const APART = 46;
const NONE: PowerMap = { spans: [], pylons: [], substations: [] };

export interface TownBox {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}
/** A point on the outline of a box as a distance round it, clockwise from the north-west corner, and back. */
export const outlineOf = (b: TownBox) => {
  const [w, d] = [b.x1 - b.x0, b.z1 - b.z0];
  const long = 2 * (w + d);
  return {
    long,
    at(s: number): PowerSpot {
      const t = ((s % long) + long) % long;
      if (t < w) return { x: b.x0 + t, z: b.z0 };
      if (t < w + d) return { x: b.x1, z: b.z0 + t - w };
      if (t < 2 * w + d) return { x: b.x1 - (t - w - d), z: b.z1 };
      return { x: b.x0, z: b.z1 - (t - 2 * w - d) };
    },
    nearest(p: PowerSpot): number {
      const x = Math.max(b.x0, Math.min(b.x1, p.x));
      const z = Math.max(b.z0, Math.min(b.z1, p.z));
      const sides: [number, number][] = [
        [Math.abs(p.z - b.z0), x - b.x0],
        [Math.abs(p.x - b.x1), w + z - b.z0],
        [Math.abs(p.z - b.z1), w + d + (b.x1 - x)],
        [Math.abs(p.x - b.x0), 2 * w + d + (b.z1 - z)],
      ];
      return sides.sort((q, r) => q[0] - r[0])[0]![1];
    },
    /** The corners passed on the way from one to the other, the shorter way about. */
    way(from: number, to: number): PowerSpot[] {
      const ahead = (((to - from) % long) + long) % long;
      const back = ahead > long / 2;
      const goes = back ? long - ahead : ahead;
      const corners = [0, w, w + d, 2 * w + d]
        .map((c) => (((back ? from - c : c - from) % long) + long) % long)
        .filter((c) => c > 0.5 && c < goes - 0.5)
        .sort((p, q) => p - q);
      return [0, ...corners, goes].map((k) => this.at(back ? from - k : from + k));
    },
  };
};

/** What takes up more ground than most. */
const WIDE = new Set(['filter-bed', 'settling-tank']);
/** Whether nothing should stand on a spot out of town: a road, water, a rock or somebody's field of runway. */
export function standsClear(chunk: WorldMapChunk, p: PowerSpot): 'clear' | 'shift' | 'under' {
  if (chunk.kind === 'water' || (chunk.curated && !chunk.works)) return 'under';
  const [x, y] = [(p.x - chunk.cx * CHUNK_METRES) / METRES_PER_UNIT, (p.z - chunk.cy * CHUNK_METRES) / METRES_PER_UNIT];
  const M = 1 / METRES_PER_UNIT;
  for (const r of chunk.roads) {
    const half = roadWidth(ROAD_KINDS[r.road ?? 'highway']) / 2 / METRES_PER_UNIT + 3.4 * M;
    if (r.y1 === r.y2 ? Math.abs(y - r.y1) < half : Math.abs(x - r.x1) < half) return 'shift';
  }
  for (const l of chunk.landmarks) {
    if (l.path && (l.kind === 'water-body' || l.kind === 'lake')) {
      const pts = samplePath(l.path);
      const closed = l.kind === 'lake' || chunk.biome !== 'river-city';
      if (distanceTo(pts, x, y, closed) < (closed ? 4 : 8) * M) return 'shift';
    } else if (l.kind === 'path' && l.path) {
      if (distanceTo(samplePath(l.path), x, y, false) < 4 * M) return 'shift';
    } else if (l.kind === 'prop') {
      if (Math.hypot(l.x - x, l.y - y) < (WIDE.has(l.what ?? '') ? 19 : 11) * M) return 'shift';
    } else if (['crag', 'cave', 'stones', 'ruin', 'lighthouse'].includes(l.kind)) {
      if (Math.hypot(l.x - x, l.y - y) < Math.max(l.w ?? 24, l.h ?? 24) / 2 + 5 * M) return 'shift';
    }
  }
  return 'clear';
}

const known = new WeakMap<TownLayout, { grids: unknown; map: PowerMap }>();

/** Every pylon and wire outside the towns. `chunkAt` gives the map data of a tile. */
export function powerMap(world: World, layout: TownLayout, chunkAt: (cx: number, cy: number) => WorldMapChunk): PowerMap {
  const { grids } = powerOf(world);
  const had = known.get(layout);
  if (had && had.grids === grids) return had.map;
  const map: PowerMap = { spans: [], pylons: [], substations: [] };
  // Only the plan matters here, not what is broken; the plan is the same object until it changes.
  const drawn = gridsOf(world).filter((g) => !g.inside && g.districts.every((d) => layout.cities.has(d)));
  for (const grid of drawn) layGrid(grid, layout, chunkAt, map);
  const done = drawn.length ? map : NONE;
  known.set(layout, { grids, map: done });
  return done;
}

function layGrid(grid: GridDef, layout: TownLayout, chunkAt: (cx: number, cy: number) => WorldMapChunk, map: PowerMap): void {
  const tiles = grid.districts.map((d) => layout.cities.get(d)!);
  const box: TownBox = {
    x0: Math.min(...tiles.map((t) => t.cx)) * CHUNK_METRES - OUTSIDE,
    x1: (Math.max(...tiles.map((t) => t.cx)) + 1) * CHUNK_METRES + OUTSIDE,
    z0: Math.min(...tiles.map((t) => t.cy)) * CHUNK_METRES - OUTSIDE,
    z1: (Math.max(...tiles.map((t) => t.cy)) + 1) * CHUNK_METRES + OUTSIDE,
  };
  const ring = outlineOf(box);
  const tileOf = (p: PowerSpot) => chunkAt(Math.floor(p.x / CHUNK_METRES), Math.floor(p.z / CHUNK_METRES));
  const test = (p: PowerSpot) => standsClear(tileOf(p), p);
  const subs = new Map<Id, { s: number; at: PowerSpot }>();
  for (const [i, d] of grid.districts.entries()) {
    const t = tiles[i]!;
    // Off to one side of the middle, where the roads leave town, and on the first side with dry ground.
    const mid = { x: (t.cx + 0.5) * CHUNK_METRES, z: (t.cy + 0.5) * CHUNK_METRES };
    const sides = [
      { x: mid.x, z: box.z0 },
      { x: box.x1, z: mid.z },
      { x: mid.x, z: box.z1 },
      { x: box.x0, z: mid.z },
    ]
      .map((p) => ({ s: ring.nearest(p), off: Math.hypot(p.x - mid.x, p.z - mid.z) }))
      .sort((p, q) => p.off - q.off);
    const tries = [0, 24, -24, 40, -40, 58, -58, 76, -76].flatMap((o) => sides.map((q) => ({ s: q.s + o, worse: q.off + Math.abs(o) * 0.5 })));
    const fits = (s: number) => {
      const p = ring.at(s);
      return [-7, 0, 7].every((a) => [-7, 0, 7].every((b) => test({ x: p.x + a, z: p.z + b }) === 'clear'));
    };
    const best = tries
      .filter((q) => fits(q.s) && ![...subs.values()].some((o) => Math.hypot(ring.at(q.s).x - o.at.x, ring.at(q.s).z - o.at.z) < 30))
      .sort((a, b) => a.worse - b.worse)[0];
    const s = best?.s ?? ring.nearest(mid);
    subs.set(d, { s, at: ring.at(s) });
    if (best) map.substations.push({ district: d, grid, ...ring.at(s) });
  }
  const lay = (line: string, way: PowerSpot[], last: 'yard') => {
    const legs = way.slice(1).map((p, i) => ({ a: way[i]!, b: p, long: Math.hypot(p.x - way[i]!.x, p.z - way[i]!.z) }));
    const all = legs.reduce((n, l) => n + l.long, 0);
    if (all < 12) return;
    const stops: (Pylon & { k: number })[] = [];
    let gone = 0;
    for (const [i, l] of legs.entries()) {
      const alongX = Math.abs(l.b.x - l.a.x) > Math.abs(l.b.z - l.a.z);
      const n = Math.max(1, Math.round(l.long / APART));
      for (let j = i ? 1 : 0; j <= n; j++) {
        const end = (i === 0 && j === 0) || (i === legs.length - 1 && j === n);
        // A step along if it would stand in a road.
        const spot = [0, 7, -7, 13, -13, 19, -19]
          .map((o) => {
            const t = Math.max(0, Math.min(1, j / n + (end || j === n ? 0 : o / l.long)));
            return { x: l.a.x + (l.b.x - l.a.x) * t, z: l.a.z + (l.b.z - l.a.z) * t, t };
          })
          .find((p) => end || test(p) === 'clear');
        if (!spot) continue;
        stops.push({
          x: Math.round(spot.x * 10) / 10,
          z: Math.round(spot.z * 10) / 10,
          alongX,
          kind: end ? last : 'pylon',
          k: (gone + spot.t * l.long) / all,
        });
      }
      gone += l.long;
    }
    stops.forEach((p, i) => {
      const [before, next] = [stops[i - 1], stops[i + 1]];
      // Too far between two of them: whatever lies there, the line goes under it.
      const gap = (q?: Pylon) => !!q && Math.hypot(q.x - p.x, q.z - p.z) > APART * 1.9;
      if (p.kind === 'pylon' && (gap(before) || gap(next))) p.kind = 'end';
    });
    for (const p of stops) if (p.kind !== 'yard') map.pylons.push(p);
    stops.slice(1).forEach((b, i) => {
      const a = stops[i]!;
      if (Math.hypot(b.x - a.x, b.z - a.z) <= APART * 1.9) map.spans.push({ line: b.kind && line, a, b, from: a.k, to: b.k });
    });
  };
  for (const l of linesOf(grid)) {
    if (l.what === 'mains') continue;
    const to = subs.get(l.b.slice(4))!;
    if (l.what === 'high') lay(l.id, ring.way(subs.get(l.a.slice(4))!.s, to.s), 'yard');
    else {
      // Straight to the ring, and round it a little further out than the lines already there.
      const st = grid.stations.find((s) => `from:${s.id}` === l.id);
      const tile = st && layout.works.get(st.id);
      const from = tile ? yardOf(chunkAt(tile.cx, tile.cy)) : { x: box.x0 - CHUNK_METRES * 1.5, z: ring.at(subs.get(grid.districts[0]!)!.s).z };
      if (!tile && st) continue;
      const out = 11 + 9 * (st ? grid.stations.indexOf(st) : grid.stations.length);
      const wide = outlineOf({ x0: box.x0 - out, z0: box.z0 - out, x1: box.x1 + out, z1: box.z1 + out });
      const way = wide.way(wide.nearest(from), wide.nearest(to.at));
      const [first, end] = [way[0]!, way.at(-1)!];
      // Square to the ring, then on to the yard.
      const elbow = Math.abs(from.x - first.x) < 1 || Math.abs(from.z - first.z) < 1 ? [] : [first.x === box.x0 - out || first.x === box.x1 + out ? { x: from.x, z: first.z } : { x: first.x, z: from.z }]; // prettier-ignore
      lay(l.id, [from, ...elbow, ...way.filter((p) => Math.hypot(p.x - from.x, p.z - from.z) > 1), ...(Math.hypot(end.x - to.at.x, end.z - to.at.z) > 1 ? [to.at] : [])], 'yard'); // prettier-ignore
    }
  }
}

/** Where the lines leave a station. */
export function yardOf(chunk: WorldMapChunk): PowerSpot {
  const l = chunk.landmarks.find((q) => q.what === 'switchyard') ?? { x: 256, y: 200 };
  return { x: chunk.cx * CHUNK_METRES + l.x * METRES_PER_UNIT, z: chunk.cy * CHUNK_METRES + l.y * METRES_PER_UNIT };
}

/**
 * What stands on a station's land, beside a road. `u` runs along the road and `v` away from it, both in map units; a road
 * running north to south has everything on its west side.
 */
export function stationLayout(station: StationDef, roads: readonly ChunkRoadSegment[]): ChunkLandmark[] {
  const road = roads[0];
  const ns = !!road && road.x1 === road.x2;
  const half = road ? roadWidth(ROAD_KINDS[(road.road ?? 'highway') as RoadKindId]) / 2 / METRES_PER_UNIT : 0;
  const M = 1 / METRES_PER_UNIT;
  const spot = (u: number, v: number) => {
    const off = (road ? 256 - half : 300) - v * M;
    return ns ? { x: off, y: 256 + u * M } : { x: 256 + u * M, y: off };
  };
  const far = (u: number, v: number) => {
    const off = 256 + half + v * M;
    return ns ? { x: off, y: 256 + u * M } : { x: 256 + u * M, y: off };
  };
  let n = 0;
  const thing = (what: string, at: { x: number; y: number }, turned = false): ChunkLandmark => ({
    id: `${station.id}-${what}-${n++}`,
    kind: 'prop',
    what,
    ...at,
    turns: ns !== turned ? 1 : 0,
  });
  const ground = (what: string, u: number, v: number, w: number, d: number): ChunkLandmark => ({
    id: `${station.id}-ground-${n++}`,
    kind: 'paving',
    what,
    ...spot(u, v),
    w: (ns ? d : w) * M,
    h: (ns ? w : d) * M,
  });
  const yard = thing('switchyard', spot(66, 14));
  const drive = ground('apron', 40, 4, 7, 8.6);
  switch (station.kind) {
    case 'wind':
      return [
        yard,
        ...([[-72, 30], [-30, 62], [14, 30], [50, 64]] as const).map(([u, v]) => thing('wind-turbine', spot(u, v))),
        ...([[-52, 34], [0, 58], [58, 36]] as const).map(([u, v]) => thing('wind-turbine', far(u, v))),
      ]; // prettier-ignore
    case 'solar':
      return [
        yard,
        ...Array.from({ length: 30 }, (_, i) => thing('solar-row', spot(-78 + (i % 6) * 21.5, 26 + Math.floor(i / 6) * 11.5))),
        ...Array.from({ length: 12 }, (_, i) => thing('solar-row', far(-78 + (i % 6) * 21.5, 18 + Math.floor(i / 6) * 11.5))),
      ];
    case 'coal':
      return [
        ground('apron', -10, 38, 118, 62),
        drive,
        yard,
        thing('boiler-house', spot(-18, 40)),
        thing('chimney', spot(-46, 58)),
        thing('chimney', spot(-58, 58)),
        thing('cooling-tower', spot(28, 58)),
        thing('coal-heap', spot(-62, 22)),
        thing('coal-heap', spot(-44, 20)),
        thing('conveyor', spot(-40, 36)),
      ];
    case 'nuclear':
      return [
        ground('apron', -4, 38, 130, 62),
        drive,
        yard,
        thing('reactor-dome', spot(-46, 42)),
        thing('turbine-hall', spot(-14, 38)),
        thing('cooling-tower', spot(26, 54)),
        thing('cooling-tower', spot(-74, 66)),
      ];
    case 'hydro':
      return [yard, thing('turbine-hall', spot(20, 34))];
    case 'ley-spire':
      return [
        ground('apron', 0, 36, 92, 52),
        yard,
        thing('ley-spire', spot(0, 38)),
        thing('ley-spire', spot(-28, 32)),
        thing('ley-spire', spot(28, 32)),
      ];
    default:
      return [ground('apron', 0, 34, 70, 44), drive, yard, thing('turbine-hall', spot(-4, 34))];
  }
}
/** A weir across the river, with the turbine hall on the bank beside it. */
export function weirLayout(station: StationDef, river: string): ChunkLandmark[] {
  const pts = samplePath(river);
  const M = 1 / METRES_PER_UNIT;
  const x = 372;
  const at = pts.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a));
  return [
    { id: `${station.id}-weir`, kind: 'prop', what: 'weir', x, y: at[1], turns: 0 },
    { id: `${station.id}-hall`, kind: 'prop', what: 'turbine-house', x: x + 4 * M, y: at[1] - 11 * M, turns: 0 },
    { id: `${station.id}-yard`, kind: 'prop', what: 'switchyard', x: x - 22 * M, y: at[1] - 16 * M, turns: 0 },
  ];
}

/** Something with a tile of its own out of town: a power station, a waterworks, a sewage works. */
export interface Site {
  id: Id;
  name: string;
  /** The district it belongs beside. */
  beside: Id;
  /** Tiles out of town, or 2. */
  far?: number;
  station?: StationDef;
  water?: { net: WaterDef; what: 'works' | 'sewage' };
  gas?: { net: GasDef };
}
/** Every one there should be. Power comes first, then water, then gas so older saved tiles never shift. */
export const sitesOf = (world: World): Site[] => [
  ...gridsOf(world).flatMap((g) =>
    g.inside
      ? []
      : g.stations
          .filter((s) => !s.id.startsWith('built:'))
          .map((s): Site => ({ id: s.id, name: s.name, beside: comesInAt(g, s), far: s.far, station: s })),
  ),
  ...waterSites(world),
  ...gasSites(world),
];

/** Which tile each stands on. `fit` says how good a tile is, or null when it is no use. */
export function placeSites(
  sites: readonly Site[],
  cities: ReadonlyMap<string, { cx: number; cy: number }>,
  saved: Readonly<Record<string, { cx: number; cy: number }>>,
  fit: (cx: number, cy: number, site: Site) => number | null,
  take: (site: Site, at: { cx: number; cy: number }) => void,
): void {
  const used = new Set<string>();
  const towns = [...cities.values()];
  for (const s of sites) {
    const home = cities.get(s.beside);
    if (!home) continue;
    let best: { at: { cx: number; cy: number }; cost: number } | null = null;
    const had = saved[s.id];
    const want = s.far ?? 2;
    if (had && !used.has(`${had.cx}:${had.cy}`) && fit(had.cx, had.cy, s) !== null) best = { at: had, cost: 0 };
    else
      for (let dy = -6; dy <= 6; dy++)
        for (let dx = -6; dx <= 6; dx++) {
          const at = { cx: home.cx + dx, cy: home.cy + dy };
          if (used.has(`${at.cx}:${at.cy}`)) continue;
          const off = Math.min(...towns.map((t) => Math.max(Math.abs(t.cx - at.cx), Math.abs(t.cy - at.cy))));
          if (off < 1) continue;
          const worse = fit(at.cx, at.cy, s);
          if (worse === null) continue;
          const cost = worse * 100 + Math.abs(off - want) * 12 + Math.hypot(dx, dy) + (dx > 0 ? 0 : 0.1) + (dy < 0 ? 0 : 0.05);
          if (!best || cost < best.cost) best = { at, cost };
        }
    if (!best) continue;
    used.add(`${best.at.cx}:${best.at.cy}`);
    take(s, best.at);
  }
}
