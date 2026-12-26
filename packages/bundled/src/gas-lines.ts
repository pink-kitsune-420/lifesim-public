// Where the gas network stands on the map: gasworks / gasometers (coal-gas era) or natural-gas regulator stations
// (modern era) on dedicated tiles appended AFTER power & water sites so existing tiles never shift, plus compact
// district gas-governor kiosks placed at the edge of town.

import type { Id, World } from '@lifesim/engine';
import { gasEraOf, type GasEra } from '@lifesim/mod-core-life';
import { gasNetStateOf, gasNetsOf, type GasDef } from '@lifesim/mod-power';
import { CHUNK_METRES, METRES_PER_UNIT } from './land';
import { outlineOf, standsClear, type PowerMap, type PowerSpot, type Site } from './power-lines';
import { ROAD_KINDS, roadWidth, type RoadKindId } from './roads';
import type { WaterMap } from './water-lines';
import type { ChunkLandmark, ChunkRoadSegment, TownLayout, WorldMapChunk } from './world-map-chunks';

export interface GasThing extends PowerSpot {
  what: 'gas-governor';
  net: GasDef;
}

export interface GasMap {
  things: GasThing[];
}

export const gasSiteId = (netId: Id): Id => `gas:${netId}`;

const open = (n: GasDef) => !n.inside && n.districts.length > 0;
const upper = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Dedicated works tiles for piped gas networks. Appended after power & water sites. */
export const gasSites = (world: World): Site[] =>
  gasNetsOf(world).flatMap((net): Site[] => {
    if (!open(net)) return [];
    const beside = net.source.at && net.districts.includes(net.source.at) ? net.source.at : net.districts[0]!;
    return [
      {
        id: gasSiteId(net.id),
        name: upper(net.source.name),
        beside,
        far: net.source.far ?? 2,
        gas: { net },
      },
    ];
  });

const OUT = 16;
const known = new WeakMap<TownLayout, { nets: unknown; map: GasMap }>();

/** District edge gas-governor stations clear of power & water objects. */
export function gasMap(
  world: World,
  layout: TownLayout,
  power: PowerMap,
  water: WaterMap,
  chunkAt: (cx: number, cy: number) => WorldMapChunk,
): GasMap {
  const { nets } = gasNetStateOf(world);
  const had = known.get(layout);
  if (had && had.nets === nets) return had.map;
  const map: GasMap = { things: [] };
  const taken = [...power.pylons, ...power.substations, ...water.things];
  for (const net of gasNetsOf(world)) {
    const cities = [...layout.cities.values()];
    const home = layout.cities.get(net.source.at ?? net.districts[0] ?? '');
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
      [...taken, ...map.things].every((q) => Math.hypot(q.x - p.x, q.z - p.z) > r + 10) &&
      [-r, 0, r].every((a) =>
        [-r, 0, r].every((b) => {
          const q = { x: p.x + a, z: p.z + b };
          return standsClear(chunkAt(Math.floor(q.x / CHUNK_METRES), Math.floor(q.z / CHUNK_METRES)), q) === 'clear';
        }),
      );
    const east = CHUNK_METRES + OUT + 24;
    for (let i = 0; i * 9 < ring.long; i++) {
      const p = ring.at(east + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 9);
      if (fits(p, 3.5)) {
        map.things.push({ what: 'gas-governor', net, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 });
        break;
      }
    }
  }
  known.set(layout, { nets, map });
  return map;
}

/** Layout of a gasworks (coal-gas era) or natural-gas regulator station (modern era) on its dedicated works tile. */
export function gasLayout(site: Site, roads: readonly ChunkRoadSegment[], world: World, era: GasEra = gasEraOf(world)): ChunkLandmark[] {
  const M = 1 / METRES_PER_UNIT;
  const road = roads[0];
  const ns = !!road && road.x1 === road.x2;
  const half = road ? roadWidth(ROAD_KINDS[(road.road ?? 'highway') as RoadKindId]) / 2 : 0;
  const at = (u: number, v: number) => (ns ? { x: 256 - (half + v) * M, y: 256 + u * M } : { x: 256 + u * M, y: 256 - (half + v) * M });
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
  const isCoalGas = era === 'coal-gas' || site.gas?.net.source.kind === 'gasworks';
  if (isCoalGas) {
    return [ground('apron', 18, 22, 46, 30), thing('retort-house', 6, 20), thing('gas-holder', 28, 22), thing('coal-heap', -10, 26)];
  }
  return [ground('apron', 12, 18, 32, 24), thing('gas-regulator', 10, 18), thing('gas-governor', 24, 12)];
}
