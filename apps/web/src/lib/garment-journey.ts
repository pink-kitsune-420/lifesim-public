import type { Game } from '@lifesim/engine';
import {
  currentRoomOf,
  floorplanOfPlace,
  garmentRooms,
  garmentDoorRoutes,
  garmentPieces,
  visualSpecFromCharacter,
  type FloorplanRoom,
  type FloorplanDoor,
} from '@lifesim/bundled';
import { garmentTargets } from './garment-room';
import { roomDimensions, garmentSpace, type GarmentSpace, type GarmentAnchor } from './garment-space';
import { carryRadius, stance, roomObstacles, planCarryPath, itinerary } from './garment-route';

type Point = { x: number; z: number };
type Opening = Point & { dx: number; dz: number };
export type JourneyRoom = Point & { space: GarmentSpace; openings: Opening[] };
export interface Journey {
  alternative: boolean;
  roomIds: string[];
  rooms: JourneyRoom[];
  points: Point[];
  radius: number;
  startYaw: number;
  dest: GarmentAnchor;
}
export const halfDoor = 0.69;
const inset = 0.61;
const shift = (p: Point, offset: Point) => ({ x: p.x + offset.x, z: p.z + offset.z });
export function journeyRoute(journey: Journey, stepLength = 0.39) {
  return { ...itinerary(journey.points, journey.startYaw, journey.dest.yaw, stepLength), radius: journey.radius };
}

// Slide the opening along its original wall only as far as necessary
// to clear the approach, since each room has its own scale in the plan.
function* openings(room: JourneyRoom, plan: FloorplanRoom, door: FloorplanDoor, dx: number, dz: number) {
  const { space } = room;
  const span = dx ? space.depth : space.width;
  const preferred = span * ((dx ? (door.y - plan.y) / plan.h : (door.x - plan.x) / plan.w) - 0.5);
  const props = roomObstacles(space);
  const limit = span / 2 - halfDoor - 0.1;
  const tested = new Set<number>();
  for (let i = 0; i < (2 * span) / 0.12; i++) {
    const t = Math.min(limit, Math.max(-limit, preferred + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.12));
    if (tested.has(t)) continue;
    tested.add(t);
    const x = dx ? (dx * space.width) / 2 : t,
      z = dz ? (dz * space.depth) / 2 : t;
    if (room.openings.some((o) => o.dx === dx && o.dz === dz && Math.hypot(x - o.x, z - o.z) < 2 * halfDoor + 0.14)) continue;
    if (
      props.some(
        (p) =>
          Math.abs(p.x - x + (dx * inset) / 2) < p.w / 2 + (dx ? inset / 2 + carryRadius : halfDoor) &&
          Math.abs(p.z - z + (dz * inset) / 2) < p.d / 2 + (dz ? inset / 2 + carryRadius : halfDoor),
      )
    )
      continue;
    yield { x, z, dx, dz };
  }
}
// Keep the first fitting pair on ordinary routes. As a final retry,
// slide along the original wall until the rooms clear the inside corner.
function align(
  rooms: JourneyRoom[],
  next: JourneyRoom,
  a: FloorplanRoom,
  b: FloorplanRoom,
  door: FloorplanDoor,
  dx: number,
  dz: number,
  slide: boolean,
) {
  const room = rooms.at(-1)!;
  const exits = openings(room, a, door, dx, dz),
    entries = openings(next, b, door, -dx, -dz);
  const exit = exits.next().value,
    entry = entries.next().value;
  if (!exit || !entry) return 'Doorway obstructed in ' + (!exit ? a : b).room.name;
  function fits(out: Opening, into: Opening) {
    next.x = room.x + out.x - into.x;
    next.z = room.z + out.z - into.z;
    return !rooms.some(
      (r) =>
        r !== room &&
        Math.abs(r.x - next.x) < (r.space.width + next.space.width) / 2 - 1e-6 &&
        Math.abs(r.z - next.z) < (r.space.depth + next.space.depth) / 2 - 1e-6,
    );
  }
  if (fits(exit, entry)) return { exit, entry };
  if (slide) {
    const candidates = [entry, ...entries];
    for (const out of [exit, ...exits])
      for (const into of candidates) {
        if (fits(out, into)) return { exit: out, entry: into };
      }
  }
  return 'Room layout overlaps at ' + b.room.name;
}
function approach(o: Opening, yaw: number) {
  return { x: o.x - inset * o.dx, z: o.z - inset * o.dz, yaw };
}

// Return solid wall intervals in room coordinates for the map, render
// cutaways and the swept clearance check.
export function wallRuns(room: JourneyRoom, dx: number, dz: number) {
  const half = (dx ? room.space.depth : room.space.width) / 2;
  const centers = room.openings
    .filter((o) => o.dx === dx && o.dz === dz)
    .map((o) => (dx ? o.z : o.x))
    .sort((a, b) => a - b);
  let from = -half;
  const runs = [];
  for (const end of [...centers.map((v) => v - halfDoor), half]) {
    const mid = (from + end) / 2;
    runs.push({
      x: dx ? (dx * room.space.width) / 2 : mid,
      z: dz ? (dz * room.space.depth) / 2 : mid,
      w: dx ? 0.1 : end - from,
      d: dz ? 0.1 : end - from,
      height: 2.24,
      label: 'wall',
    });
    from = end + 2 * halfDoor;
  }
  return runs;
}
export function journeyObstacles(r: JourneyRoom) {
  const walls = [1, -1].flatMap((s) => [...wallRuns(r, s, 0), ...wallRuns(r, 0, s)]);
  return [...roomObstacles(r.space), ...walls].map((p) => ({ ...p, ...shift(p, r), label: p.label + ' in ' + r.space.name }));
}

/** Project only the rooms on the chosen door chain. The same in-room
 * planner runs on either side of every aligned, straight crossing. */
export function projectHome(game: Game, source: GarmentSpace) {
  const layout = floorplanOfPlace(game.place(game.player.location)),
    start = currentRoomOf(game);
  const destinations = garmentRooms(game);
  const pieces = garmentPieces(game);
  const spaces = new Map<string, GarmentSpace>();
  const color = visualSpecFromCharacter(game.player).outfitColor;
  const alternatives = new Map<string, FloorplanDoor[][]>();
  const byId = new Map(layout?.rooms.map((r) => [r.room.id, r]));
  const targets = new Map(destinations.map((d) => [d.id, d]));
  function plan(from: string, to: string, doors: FloorplanDoor[], expand: boolean, alternative: boolean, slide = false): Journey | string {
    const origin = source.anchors.find((a) => a.id === from);
    if (!layout || !start || !origin) return 'Pickup point unavailable';
    const roomIds = [start.id];
    const rooms: JourneyRoom[] = [];
    const points: Point[] = [];
    let id = start.id,
      room: JourneyRoom = { x: 0, z: 0, space: source, openings: [] },
      pose = stance(origin),
      radius = carryRadius;
    rooms.push(room);
    function leg(end: typeof pose) {
      const path = planCarryPath(room.space, pose, end);
      if (!path) return false;
      radius = Math.min(radius, path.radius);
      points.push(...path.points.map((p) => shift(p, room)));
      return true;
    }
    for (const [index, door] of doors.entries()) {
      const nextId = door.a === id ? door.b : door.a;
      const a = byId.get(id),
        b = byId.get(nextId);
      const target = targets.get(nextId);
      if (!a || !b || !target) return 'Room unavailable';
      roomIds.push(nextId);
      // A through-room can span two neighbours on one wall. If compact
      // projections overlap, retry using the floorplan proportions along
      // that wall, allowing a clear doorway on either side of the split.
      const onward = doors[index + 1];
      const minimum: { width?: number; depth?: number } = {};
      if (expand && onward) {
        for (const passage of [door, onward]) {
          const neighbour = byId.get(passage.a === nextId ? passage.b : passage.a);
          if (!neighbour) continue;
          const size = roomDimensions(neighbour.aspect ?? neighbour.w / neighbour.h);
          const margin = 2 * (halfDoor + inset);
          if (passage.horizontal && b.w > 1.25 * neighbour.w) minimum.width = Math.max(minimum.width ?? 0, (size.width * b.w) / neighbour.w + margin);
          if (!passage.horizontal && b.h > 1.25 * neighbour.h)
            minimum.depth = Math.max(minimum.depth ?? 0, (size.depth * b.h) / neighbour.h + margin);
        }
      }
      const key = JSON.stringify([nextId, minimum]);
      let space = spaces.get(key);
      if (!space) {
        const local = pieces
          .filter((p) => p.kind === 'floor' && p.at === game.player.location && p.interior === nextId)
          .map((p) => ({ ...p, here: true }));
        space = garmentSpace(b.room.name, b.room.kind, b.aspect ?? b.w / b.h, garmentTargets(target.targets, local, b.room, b), color, minimum);
        if (!space) return 'No room for a 3D layout in ' + b.room.name;
        spaces.set(key, space);
      }
      const dx = door.horizontal ? 0 : Math.sign(b.x - a.x),
        dz = door.horizontal ? Math.sign(b.y - a.y) : 0;
      const yaw = Math.atan2(dx, dz);
      const next: JourneyRoom = { space, x: 0, z: 0, openings: [] };
      const pair = align(rooms, next, a, b, door, dx, dz, slide);
      if (typeof pair === 'string') return pair;
      const { exit, entry } = pair;
      if (!leg(approach(exit, yaw))) return 'No clear approach in ' + a.room.name;
      room.openings.push(exit);
      next.openings.push(entry);
      rooms.push(next);
      room = next;
      pose = approach(entry, yaw);
      id = nextId;
    }
    const dest = room.space.anchors.find((a) => a.id === to);
    if (!dest) return 'Destination removed';
    if (dest.height && dest.copies.length) return 'Surface occupied';
    if (!leg(stance(dest))) return 'No clear approach to ' + dest.label;
    return { rooms, points, dest, radius, startYaw: origin.yaw, alternative, roomIds };
  }
  // Preserve the original route whenever it fits. Resolve alternate chains
  // only on failure, sharing the bounded candidate list across fixtures.
  function inspect(from: string, destination: string, to: string): { journey?: Journey; reason?: string } {
    const target = targets.get(destination);
    if (!target?.doors?.length) return { reason: 'No open doorway route' };
    if (to && !target.targets.some((t) => t.id === to)) return { reason: 'Destination removed' };
    if (target.targets.some((t) => t.id === to && t.occupied)) return { reason: 'Surface occupied' };
    function attempt(doors: FloorplanDoor[], alternative: boolean) {
      const first = plan(from, to, doors, false, alternative);
      if (typeof first !== 'string' || doors.length === 1) return first;
      return plan(from, to, doors, true, alternative);
    }
    const primary = attempt(target.doors, false);
    if (typeof primary !== 'string') return { journey: primary };
    let paths = alternatives.get(destination);
    if (!paths) {
      paths = [];
      for (const doors of garmentDoorRoutes(game, destination)) {
        if (doors.every((d, i) => d.a === target.doors?.[i]?.a && d.b === target.doors[i]?.b)) continue;
        paths.push(doors);
        if (paths.length === 11) break;
      }
      alternatives.set(destination, paths);
    }
    for (const doors of paths) {
      const result = attempt(doors, true);
      if (typeof result !== 'string') return { journey: result };
    }
    for (const doors of [target.doors, ...paths]) {
      const result = plan(from, to, doors, false, doors !== target.doors, true);
      if (typeof result !== 'string') return { journey: result };
    }
    return { reason: primary };
  }
  return Object.assign((from: string, destination: string, to: string) => inspect(from, destination, to).journey, { inspect });
}
