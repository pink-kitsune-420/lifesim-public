// Where the water is, on the map: a waterworks and a sewage works with land of their own, a tower at the edge of town, or a
// conduit house and a cistern where it runs downhill by itself. Like the high lines, all of it follows from the plan.

import type { Id, World } from '@lifesim/engine';
import { houseBox, housesOf } from '@lifesim/mod-building';
import {
  netOf as waterNetOf,
  netsOf as waterNetsOf,
  waterOf,
  type SewerFlowDir,
  type SewerLateral,
  type SewerStreetMap,
  type WaterDef,
} from '@lifesim/mod-water';
import { distanceTo, CHUNK_METRES, METRES_PER_UNIT, samplePath, WORLD_CHUNK_SIZE } from './land';
import { outlineOf, standsClear, type PowerMap, type PowerSpot, type Site } from './power-lines';
import { ROAD_KINDS, roadWidth, type RoadKindId, type RoadRun } from './roads';
import type { ChunkLandmark, ChunkRoadSegment, TownLayout, WorldMapChunk } from './world-map-chunks';

export interface WaterThing extends PowerSpot {
  what: 'water-tower' | 'cistern' | 'conduit-house';
  net: WaterDef;
}
export interface WaterMap {
  things: WaterThing[];
}
export const worksId = (net: Id): Id => `water:${net}`;
export const sewageId = (net: Id): Id => `sewage:${net}`;

const open = (n: WaterDef) => !n.inside && n.districts.length > 0;
const upper = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** What of the water needs a tile to itself. */
export const waterSites = (world: World): Site[] =>
  waterNetsOf(world).flatMap((net): Site[] => {
    if (!open(net)) return [];
    const beside = (d?: Id) => (d && net.districts.includes(d) ? d : net.districts[0]!);
    return [
      ...(net.works.powered ? [{ id: worksId(net.id), name: upper(net.works.name), beside: beside(net.works.powered), water: { net, what: 'works' as const } }] : []),
      ...(net.sewage ? [{ id: sewageId(net.id), name: upper(net.sewage.name), beside: beside(net.sewage.powered), far: 3, water: { net, what: 'sewage' as const } }] : []),
    ];
  }); // prettier-ignore

/** Metres from the last street. The high lines keep further out. */
const OUT = 13;
const known = new WeakMap<TownLayout, { nets: unknown; map: WaterMap }>();
/** What of it stands at the edge of a town. */
export function waterMap(world: World, layout: TownLayout, power: PowerMap, chunkAt: (cx: number, cy: number) => WorldMapChunk): WaterMap {
  const { nets } = waterOf(world);
  const had = known.get(layout);
  if (had && had.nets === nets) return had.map;
  const map: WaterMap = { things: [] };
  const lines = [...power.pylons, ...power.substations];
  for (const net of waterNetsOf(world)) {
    const cities = [...layout.cities.values()];
    const home = layout.cities.get(net.tower.at ?? net.districts[0] ?? '');
    if (!open(net) || !home) continue;
    const near = cities.filter((t) => Math.abs(t.cx - home.cx) + Math.abs(t.cy - home.cy) <= 1);
    const inTown = (p: PowerSpot) => near.some((t) => Math.floor(p.x / CHUNK_METRES) === t.cx && Math.floor(p.z / CHUNK_METRES) === t.cy);
    const ring = outlineOf({
      x0: home.cx * CHUNK_METRES - OUT,
      z0: home.cy * CHUNK_METRES - OUT,
      x1: (home.cx + 1) * CHUNK_METRES + OUT,
      z1: (home.cy + 1) * CHUNK_METRES + OUT,
    });
    const fits = (p: PowerSpot, r: number) =>
      !inTown(p) &&
      [...lines, ...map.things].every((q) => Math.hypot(q.x - p.x, q.z - p.z) > r + 11) &&
      [-r, 0, r].every((a) =>
        [-r, 0, r].every((b) => {
          const q = { x: p.x + a, z: p.z + b };
          return standsClear(chunkAt(Math.floor(q.x / CHUNK_METRES), Math.floor(q.z / CHUNK_METRES)), q) === 'clear';
        }),
      );
    const stand = (what: WaterThing['what'], r: number, from: number) => {
      for (let i = 0; i * 9 < ring.long; i++) {
        const p = ring.at(from + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 9);
        if (fits(p, r)) return void map.things.push({ what, net, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 });
      }
    };
    // By the north road out of it, for as long as there is room there.
    const north = CHUNK_METRES / 2 + OUT + 26;
    stand(net.works.powered ? 'water-tower' : 'cistern', net.works.powered ? 5 : 3, north);
    if (!net.works.powered) stand('conduit-house', 3, north + 22);
  }
  known.set(layout, { nets, map });
  return map;
}

/** What stands on the land of a works. `shore` is the path of a river or the sea along it. */
export function worksLayout(site: Site, roads: readonly ChunkRoadSegment[], shore?: string): ChunkLandmark[] {
  const M = 1 / METRES_PER_UNIT;
  const road = roads[0];
  const ns = !!road && road.x1 === road.x2;
  const half = road ? roadWidth(ROAD_KINDS[(road.road ?? 'highway') as RoadKindId]) / 2 : 0;
  // Between the road and the water where there is any, and north or west of the road where there isn't.
  const side = shore ? 1 : -1;
  const at = (u: number, v: number) => (ns ? { x: 256 + side * (half + v) * M, y: 256 + u * M } : { x: 256 + u * M, y: 256 + side * (half + v) * M });
  let n = 0;
  const thing = (what: string, u: number, v: number, turned = false): ChunkLandmark => ({
    id: `${site.id}-${what}-${n++}`,
    kind: 'prop',
    what,
    ...at(u, v),
    turns: ns !== turned ? 1 : 0,
  });
  const ground = (what: string, u: number, v: number, w: number, d: number): ChunkLandmark => ({
    id: `${site.id}-ground-${n++}`,
    kind: 'paving',
    what,
    ...at(u, v),
    w: (ns ? d : w) * M,
    h: (ns ? w : d) * M,
  });
  /** Where the bank is, as metres from the road, `u` along it. */
  const bank = (u: number): number => {
    if (!shore) return 0;
    const x = 256 + u * M;
    const pts = samplePath(shore);
    const y = pts.filter((p) => p[1] < 500).reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a))[1];
    // A river is as wide as its two banks; the sea begins at the line.
    let edge = y;
    if (!shore.endsWith('Z')) while (distanceTo(pts, x, edge, false) < 14) edge -= 1;
    return (edge - 256) * METRES_PER_UNIT - half;
  };
  const works = site.water!.what === 'works';
  const drive = ground('apron', 34, 4, 7, 8.6);
  if (works)
    return [
      ground('apron', 24, 22, 48, 30),
      drive,
      thing('pump-house', 22, 24),
      thing('water-tank-round', 42, 30),
      ...[0, 1, 2].flatMap((i) => [0, 1].map((j) => thing('filter-bed', -54 + i * 19, 14 + j * 15))),
      ...(shore ? [thing('water-intake', 10, bank(10) - 1.4)] : []),
    ];
  return [
    ground('apron', 24, 22, 44, 30),
    drive,
    thing('pump-house', 22, 24),
    thing('digester', 44, 30),
    ...[0, 1, 2].map((i) => thing('settling-tank', -58 + i * 21, 16)),
    ...[0, 1].map((i) => thing('settling-tank', -48 + i * 21, 35)),
    ...(shore ? [thing('outfall', 8, bank(8) - 1.2)] : []),
  ];
}

const SKIP_LATERAL = new Set(['park', 'quay', 'yard', 'pasture', 'camp']);
const clampAlong = (v: number) => Math.max(0.14, Math.min(0.86, Math.round(v * 100) / 100));

/** What the streets are called that the sewers of a town tile run under. */
export function streetsOver(chunk: Pick<WorldMapChunk, 'roads'>): { northName: string; southName: string; crossName: string } {
  const along = (y: number) => chunk.roads.find((r) => r.y1 === r.y2 && Math.abs(r.y1 - y) < 40)?.name;
  return {
    northName: along(120) ?? 'North Street',
    southName: along(382) ?? 'South Street',
    crossName: chunk.roads.find((r) => r.x1 === r.x2 && Math.abs(r.x1 - 256) < 40)?.name ?? 'Cross Avenue',
  };
}

/** Maps any straight street road run in a district tile to its corresponding walkable sewer tunnel room. */
export function sewerRoomForRoad(
  r: Pick<RoadRun, 'axis' | 'line'>,
  chunkCx: number,
  chunkCy: number,
  names: { aveName?: string; northName?: string; southName?: string; crossName?: string } = {},
): { roomId: Id; street: string } {
  const aveName = names.aveName ?? 'Main Avenue';
  const northName = names.northName ?? 'North Street';
  const southName = names.southName ?? 'South Street';
  const crossName = names.crossName ?? 'Cross Avenue';
  if (r.axis === 'x') {
    const localY = r.line / METRES_PER_UNIT - chunkCy * WORLD_CHUNK_SIZE;
    if (Math.abs(localY - 120) < 40) return { roomId: 'north-street', street: northName };
    if (Math.abs(localY - 382) < 40) return { roomId: 'south-street', street: southName };
    return { roomId: 'tunnel', street: aveName };
  }
  const localX = r.line / METRES_PER_UNIT - chunkCx * WORLD_CHUNK_SIZE;
  if (Math.abs(localX - 256) < 40) return { roomId: 'cross-main', street: crossName };
  return { roomId: 'cross-main', street: crossName };
}

/** Build the street-to-sewer mapping for a piped district, connecting real buildings and modular houses to their fronting street tunnel. */
export function sewerMapForDistrict(world: World, chunk: WorldMapChunk, layout: TownLayout): SewerStreetMap | null {
  const district = chunk.districtId;
  if (!district) return null;
  const net = waterNetOf(world, district);
  if (!net?.sewage || net.inside || !net.districts.includes(district)) return null;
  const here = layout.cities.get(district);
  const works = layout.works.get(sewageId(net.id));
  let flowDir: SewerFlowDir = 'east';
  if (here && works) {
    const dx = works.cx - here.cx;
    const dz = works.cy - here.cy;
    if (dx !== 0 || dz !== 0) flowDir = Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 'east' : 'west') : dz > 0 ? 'south' : 'north';
  }
  const aveRoad = chunk.roads.find((r) => r.y1 === 256 && r.y2 === 256);
  const aveName = aveRoad?.name ?? `${chunk.title} Ave`;
  const { northName, southName, crossName } = streetsOver(chunk);
  const laterals: SewerLateral[] = [];
  const addFor = (placeId: Id, label: string, localX: number, localY: number, front?: 'south' | 'north') => {
    const dNorth = Math.abs(localY - 120);
    const dAve = Math.abs(localY - 256);
    const dSouth = Math.abs(localY - 382);
    const [roomId, lineY] =
      dNorth <= dAve && dNorth <= dSouth ? ['north-street', 120] : dSouth < dAve && dSouth < dNorth ? ['south-street', 382] : ['tunnel', 256];
    const side: 'back' | 'front' = front ? (front === 'south' ? 'back' : 'front') : localY <= lineY ? 'back' : 'front';
    laterals.push({
      placeId,
      label,
      roomId,
      side,
      along: clampAlong(localX / WORLD_CHUNK_SIZE),
    });
  };
  for (const plot of chunk.plots) {
    if (SKIP_LATERAL.has(plot.kind)) continue;
    addFor(plot.placeId, plot.shortName || plot.name, plot.x, plot.y, plot.front);
  }
  for (const h of Object.values(housesOf(world))) {
    if (h.district !== district || !h.place) continue;
    const b = houseBox(h);
    const localX = b.cx / METRES_PER_UNIT - chunk.cx * WORLD_CHUNK_SIZE;
    const localY = b.cz / METRES_PER_UNIT - chunk.cy * WORLD_CHUNK_SIZE;
    addFor(h.place, h.name, localX, localY);
  }
  // Spread laterals slightly when two buildings on the same wall round to identical fractions.
  const used = new Map<string, number>();
  for (const lat of laterals) {
    const key = `${lat.roomId}:${lat.side}:${Math.round(lat.along * 10)}`;
    const count = used.get(key) ?? 0;
    used.set(key, count + 1);
    if (count > 0) lat.along = clampAlong(lat.along + (count % 2 ? 0.08 : -0.08) * Math.ceil(count / 2));
  }
  return { district, flowDir, aveName, northName, southName, crossName, laterals };
}
