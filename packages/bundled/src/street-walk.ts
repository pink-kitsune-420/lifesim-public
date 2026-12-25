// Where residents are on the way between places: along the pavements of the same street plan the map and the walkable
// town are drawn from. Worked out from the saved world and the time alone, so every view and any server agree.

import type { Character, Id, World } from '@lifesim/engine';
import { tripOf } from '@lifesim/mod-core-life';
import { METRES_PER_UNIT } from './land';
import { roadsOf, walkLine } from './roads';
import { WORLD_CHUNK_SIZE, worldMapChunkDb, type TownLayout, type WorldMapChunk } from './world-map-chunks';

const U = METRES_PER_UNIT;
/** From a front wall to its doorstep, in metres. */
const DOORSTEP = 0.95;
/** Street metres an unhurried walk covers in a game minute (1.4 m/s at the default clock). */
const PACE = 7;
/** Minutes spent walking to and from the stop on a bus trip. */
const TO_STOP = 4;

export interface StreetPoint {
  x: number;
  z: number;
}
export interface StreetWalker extends StreetPoint {
  yaw: number;
  /** Street metres per game minute. */
  pace: number;
}
export interface StreetDoor extends StreetPoint {
  chunk: WorldMapChunk;
  /** Which way it faces: 1 = south. */
  side: 1 | -1;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h ^ (h >>> 15)) >>> 0;
}

const point = (c: WorldMapChunk, x: number, y: number): StreetPoint => ({
  x: (c.cx * WORLD_CHUNK_SIZE + x) * U,
  z: (c.cy * WORLD_CHUNK_SIZE + y) * U,
});

/** The step in front of a place's door. Homes that aren't on the map get an ordinary house in their district. */
export function streetDoor(world: World, placeId: Id, who: Id): StreetDoor | null {
  const layout = worldMapChunkDb.layout(world);
  const at = layout.places.get(placeId);
  if (at) {
    const chunk = worldMapChunkDb.getChunk(world, at.cx, at.cy);
    const plot = chunk.plots.find((p) => p.placeId === placeId);
    if (plot) {
      const side = plot.front === 'south' ? 1 : -1;
      return { ...point(chunk, plot.x, plot.y + side * (plot.h / 2 + DOORSTEP / U)), chunk, side };
    }
  }
  const district = world.places[placeId]?.district;
  const city = district ? layout.cities.get(district) : undefined;
  const chunk = city && worldMapChunkDb.getChunk(world, city.cx, city.cy);
  if (!chunk?.infill.length) return null;
  // Where only part of a town is lived in, that is where people live.
  const { tended } = chunk;
  const lived = tended ? chunk.infill.filter((b) => Math.abs(b.x - tended.x) < tended.w / 2 && Math.abs(b.y - tended.y) < tended.h / 2) : [];
  const houses = lived.length ? lived : chunk.infill;
  const house = houses[hash(`${who}:${placeId}`) % houses.length]!;
  const side = house.front === 'south' ? 1 : -1;
  return { ...point(chunk, house.x, house.y + side * (house.h / 2 + DOORSTEP / U)), chunk, side };
}

/** The walking line of the pavement a door opens onto, as its z in metres. */
function frontage({ chunk, z, side }: StreetDoor): number | null {
  let best: number | null = null;
  let gap = Infinity;
  for (const r of roadsOf(chunk).runs) {
    if (r.axis !== 'x') continue;
    const away = (r.line - z) * side;
    if (away <= 0 || away >= gap) continue;
    gap = away;
    best = r.line - side * walkLine(r.kind);
  }
  return best;
}

/** North-south streets of a chunk, as [centre, distance to the walking line] in metres. */
function crossStreets(chunk: WorldMapChunk): [number, number][] {
  return roadsOf(chunk)
    .runs.filter((r) => r.axis === 'z')
    .map((r) => [r.line, walkLine(r.kind)]);
}

const lengthOf = (path: readonly StreetPoint[]) => path.slice(1).reduce((n, p, i) => n + Math.hypot(p.x - path[i]!.x, p.z - path[i]!.z), 0);

function tidy(path: StreetPoint[]): StreetPoint[] {
  return path.filter((p, i) => !i || Math.hypot(p.x - path[i - 1]!.x, p.z - path[i - 1]!.z) > 0.05);
}

/** From one door to another in the same district: along the pavement, down a side street, along the next. */
export function streetPath(a: StreetDoor, b: StreetDoor): StreetPoint[] | null {
  if (a.chunk.key !== b.chunk.key) return null;
  const from = frontage(a);
  const to = frontage(b);
  if (from === null || to === null) return null;
  const start = { x: a.x, z: a.z };
  const end = { x: b.x, z: b.z };
  if (Math.abs(from - to) < 0.1) return tidy([start, { x: a.x, z: from }, { x: b.x, z: to }, end]);
  const detour = (x: number) => Math.abs(a.x - x) + Math.abs(b.x - x);
  const street = crossStreets(a.chunk)
    .map(([x, half]) => x + (a.x < x ? -1 : 1) * half)
    .sort((p, q) => detour(p) - detour(q))[0];
  if (street === undefined) {
    // One street and no corners: straight over to the other side of it.
    const shared = roadsOf(a.chunk).runs.some((r) => r.axis === 'x' && Math.abs(r.line * 2 - from - to) < 0.2);
    return shared ? tidy([start, { x: a.x, z: from }, { x: b.x, z: from }, { x: b.x, z: to }, end]) : null;
  }
  return tidy([start, { x: a.x, z: from }, { x: street, z: from }, { x: street, z: to }, { x: b.x, z: to }, end]);
}

/** From a door along its pavement to where the bus stops, by the nearest corner. */
function pathToStop(door: StreetDoor): StreetPoint[] | null {
  const line = frontage(door);
  if (line === null) return null;
  const corner = crossStreets(door.chunk).sort((p, q) => Math.abs(p[0] - door.x) - Math.abs(q[0] - door.x))[0];
  const stop = corner ? corner[0] + (door.x < corner[0] ? -1 : 1) * corner[1] : door.x + 12;
  return tidy([
    { x: door.x, z: door.z },
    { x: door.x, z: line },
    { x: stop, z: line },
  ]);
}

function along(path: readonly StreetPoint[], metres: number): StreetPoint & { yaw: number } {
  let left = Math.max(0, metres);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const step = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= step || i === path.length - 1) {
      const k = Math.min(1, left / step);
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
    }
    left -= step;
  }
  return { ...path[0]!, yaw: 0 };
}

interface Journey {
  layout: TownLayout;
  legs: { path: StreetPoint[]; from: number; until: number; length: number }[];
}
const journeys = new WeakMap<object, Journey>();

function journeyOf(world: World, c: Character): Journey | null {
  const trip = tripOf(c);
  if (!trip) return null;
  const layout = worldMapChunkDb.layout(world);
  const known = journeys.get(trip);
  if (known?.layout === layout) return known;
  const legs: Journey['legs'] = [];
  const add = (path: StreetPoint[] | null, from: number, until: number) => {
    const length = path ? lengthOf(path) : 0;
    if (path && length > 0.1) legs.push({ path, from, until, length });
  };
  const a = streetDoor(world, trip.from, c.id);
  const b = streetDoor(world, trip.to, c.id);
  const whole = trip.mode === 'walk' && a && b ? streetPath(a, b) : null;
  if (whole) {
    // Nobody crawls along to fill the time: a short way is walked at a normal pace, and they're early.
    add(whole, trip.start, Math.min(trip.until, trip.start + lengthOf(whole) / PACE));
  } else {
    const out = a && pathToStop(a);
    const back = b && pathToStop(b)?.reverse();
    const half = (trip.until - trip.start) / 2;
    if (out) add(out, trip.start, trip.start + Math.min(half, Math.max(TO_STOP, lengthOf(out) / PACE)));
    if (back) add(back, trip.until - Math.min(half, Math.max(TO_STOP, lengthOf(back) / PACE)), trip.until);
  }
  const j = { layout, legs };
  journeys.set(trip, j);
  return j;
}

/**
 * Where someone is on the street at time `t` (which may be part-way through a minute), or null when they're not out,
 * already inside, or on the bus.
 */
export function residentOnStreet(world: World, who: Id, t: number): StreetWalker | null {
  const c = world.characters[who];
  const leg = c && journeyOf(world, c)?.legs.find((l) => t >= l.from && t < l.until);
  if (!leg) return null;
  const pace = leg.length / (leg.until - leg.from);
  const at = along(leg.path, (t - leg.from) * pace);
  // Keep to one side, each their own, so people pass each other instead of overlapping.
  const lane = ((hash(who) % 7) - 3) * 0.1;
  return { x: at.x + Math.cos(at.yaw) * lane, z: at.z - Math.sin(at.yaw) * lane, yaw: at.yaw, pace };
}
