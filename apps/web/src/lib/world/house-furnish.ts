import {
  architectureForTradition,
  besideEdge,
  districtKitOf,
  frameBounds,
  homely,
  HOUSE_UNIT as UNIT,
  houseScaleTraditionOf,
  indoorClimate,
  isStandardTradition,
  roomsIn,
  STOREY,
  underFlight,
  worldKitOf,
  type FurnitureFitTag,
  type House,
  type RoomPiece,
} from '@lifesim/bundled';
import type { World } from '@lifesim/engine';
import type { ActivityStation } from './activity-stations';
import {
  designStations,
  placeDesign,
  frontsOf,
  standDesign,
  standsInFor,
  type FloorBox,
  unplaced,
  waysThrough,
  type DrawnDesign,
  type Unplaced,
} from './furniture-parts';
import {
  awayPieces,
  collidersOf,
  pairsOf,
  plainShape,
  standArrangement,
  standOwn,
  standProp,
  stationOfShape,
  WALL_SPOTS,
  type Belongings,
  type OwnThing,
  type StandingPiece,
  type BuiltIn,
} from './arranged-room';
import { facingOf, madeSize } from './facing';
import { fallenSolids } from './fallen-pieces';
import { plinthOf, houseStorey, type HouseLook } from './house-parts';
import {
  box,
  buildProp,
  furnitureFitsOf,
  hashText,
  propEraForKit,
  propHorizontalScale,
  propVerticalScale,
  rugParts,
  scalePropParts,
  turnParts,
  type PropKind,
  type PropPart,
} from './prop-parts';
import { createRoomOccupancy, findWallSlot, overlaps2D, type RoomAABB2D } from './room-slot-solver';
import { roomTheme, type RoomTemplateKind } from './room-themes';
import { propColorsFor, type PlacedProp } from './scene-plan';
import type { WorldAABB } from './world-interfaces';

// Deterministically furnishes closed, covered rooms of a modular house directly in the open world so players can see furniture
// through clear windows and walk straight inside to live without loading a separate indoor room scene.

export interface HouseRoomZone {
  houseId: string;
  placeId?: string;
  roomId: string;
  roomName: string;
  kind: string;
  level: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
}

export interface HouseFurnished {
  parts: PropPart[];
  solids: WorldAABB[];
  stations: ActivityStation[];
  rooms: HouseRoomZone[];
  hydroSpots: { id: string; label: string; arcane: boolean; x: number; z: number }[];
  /** Pieces that belong in one of the rooms but find no room there. */
  unplaced?: (Unplaced & { roomId: string })[];
  /** What stands in each room, as an arrangement counts it. */
  standing?: (StandingPiece & { roomId: string })[];
  /** What the house itself takes up of each room, in world metres. */
  builtIn?: (BuiltIn & { roomId: string })[];
  /** What is being moved about right now: drawn by itself, in world metres. */
  lifted?: (PlacedProp & { roomId: string; floorY: number })[];
}

const USE_LABEL: Record<string, string> = {
  living: 'Living room',
  kitchen: 'Kitchen',
  bedroom: 'Bedroom',
  bathroom: 'Bathroom',
  study: 'Study',
  workshop: 'Workshop',
  hall: 'Hall',
};

/** Resolve closed, covered rooms of a modular house in world metres (matching `placeOfHouse` when a place exists). */
export function roomListOfHouse(world: World, h: House, groundLowY: number, fall: number): HouseRoomZone[] {
  const b = frameBounds(h.frame);
  if (!Number.isFinite(b.x0)) return [];
  const baseY = groundLowY + plinthOf(fall);
  const trad = houseScaleTraditionOf(world, h);
  const storeyH = isStandardTradition(trad) ? STOREY : houseStorey({ architecture: architectureForTradition(trad) });
  const place = h.place ? world.places[h.place] : undefined;
  if (place?.rooms?.length) {
    return place.rooms.flatMap((r): HouseRoomZone[] => {
      if (!r.at) return [];
      const level = r.level ?? 0;
      const minX = h.at.x + b.x0 * UNIT + r.at.x;
      const minZ = h.at.z + b.z0 * UNIT + r.at.z;
      return [
        {
          houseId: h.id,
          placeId: place.id,
          roomId: r.id,
          roomName: r.name,
          kind: r.kind,
          level,
          minX,
          maxX: minX + r.at.w,
          minZ,
          maxZ: minZ + r.at.d,
          floorY: baseY + level * storeyH,
        },
      ];
    });
  }
  if (!homely(h.frame)) return [];
  const found = roomsIn(h.frame).filter((r) => r.closed && r.covered);
  const count: Record<string, number> = {};
  return found.map((r) => {
    const tally = new Map<string, number>();
    for (const [x, z] of r.squares) {
      const use = h.uses?.[`${r.level}:${x}:${z}`];
      if (use) tally.set(use, (tally.get(use) ?? 0) + 1);
    }
    const kind = [...tally.entries()].sort((a, c) => c[1] - a[1])[0]?.[0] ?? (r.level ? 'bedroom' : 'living');
    const n = (count[kind] = (count[kind] ?? 0) + 1);
    const xs = r.squares.map(([x]) => x);
    const zs = r.squares.map(([, z]) => z);
    const [rx0, rx1, rz0, rz1] = [Math.min(...xs), Math.max(...xs) + 1, Math.min(...zs), Math.max(...zs) + 1];
    return {
      houseId: h.id,
      ...(h.place ? { placeId: h.place } : {}),
      roomId: n > 1 ? `${kind}-${n}` : kind,
      roomName: n > 1 ? `${USE_LABEL[kind] ?? kind} ${n}` : (USE_LABEL[kind] ?? kind),
      kind,
      level: r.level,
      minX: h.at.x + rx0 * UNIT,
      maxX: h.at.x + rx1 * UNIT,
      minZ: h.at.z + rz0 * UNIT,
      maxZ: h.at.z + rz1 * UNIT,
      floorY: baseY + r.level * storeyH,
    };
  });
}

interface ClearBox {
  level: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const overlaps = (
  a: { minX: number; maxX: number; minZ: number; maxZ: number },
  b: { minX: number; maxX: number; minZ: number; maxZ: number },
  pad = 0,
) => a.minX < b.maxX + pad && a.maxX > b.minX - pad && a.minZ < b.maxZ + pad && a.maxZ > b.minZ - pad;

/** Clearance boxes around every doorway, stair flight, and ladder so furniture never blocks movement. */
function clearancesOf(h: House): ClearBox[] {
  const out: ClearBox[] = [];
  for (const p of Object.values(h.frame)) {
    if (p.kind === 'wall' && p.opening === 'door') {
      const axis = p.axis ?? 'x';
      const wx = h.at.x + (p.x + (axis === 'x' ? 0.5 : 0)) * UNIT;
      const wz = h.at.z + (p.z + (axis === 'z' ? 0.5 : 0)) * UNIT;
      const rx = axis === 'x' ? 0.72 : 1.05;
      const rz = axis === 'x' ? 1.05 : 0.72;
      out.push({ level: p.level, minX: wx - rx, maxX: wx + rx, minZ: wz - rz, maxZ: wz + rz });
    } else if (p.kind === 'stairs') {
      for (const [sx, sz] of underFlight(p)) {
        const minX = h.at.x + sx * UNIT - 0.2;
        const minZ = h.at.z + sz * UNIT - 0.2;
        out.push({ level: p.level, minX, maxX: minX + UNIT + 0.4, minZ, maxZ: minZ + UNIT + 0.4 });
        out.push({ level: p.level + 1, minX, maxX: minX + UNIT + 0.4, minZ, maxZ: minZ + UNIT + 0.4 });
      }
    } else if (p.kind === 'ladder') {
      const axis = p.axis ?? 'x';
      const wx = h.at.x + (p.x + (axis === 'x' ? 0.5 : 0)) * UNIT;
      const wz = h.at.z + (p.z + (axis === 'z' ? 0.5 : 0)) * UNIT;
      out.push({ level: p.level, minX: wx - 0.65, maxX: wx + 0.65, minZ: wz - 0.65, maxZ: wz + 0.65 });
      out.push({ level: p.level + 1, minX: wx - 0.65, maxX: wx + 0.65, minZ: wz - 0.65, maxZ: wz + 0.65 });
    }
  }
  return out;
}

/** The stairs and ladders that take up part of a room, and the floor one steps off them on. */
function builtInto(h: House, r: HouseRoomZone): (BuiltIn & { roomId: string })[] {
  const out: (BuiltIn & { roomId: string })[] = [];
  const add = (label: string, x0: number, z0: number, x1: number, z1: number, way = false) => {
    const box = { minX: Math.max(r.minX, x0), maxX: Math.min(r.maxX, x1), minZ: Math.max(r.minZ, z0), maxZ: Math.min(r.maxZ, z1) };
    if (box.maxX - box.minX > 0.05 && box.maxZ - box.minZ > 0.05) out.push({ ...box, label, ...(way ? { way } : {}), roomId: r.roomId });
  };
  for (const p of Object.values(h.frame)) {
    if (p.level !== r.level && p.level + 1 !== r.level) continue;
    if (p.kind === 'stairs') {
      const squares = underFlight(p);
      const [xs, zs] = [squares.map(([x]) => h.at.x + x * UNIT), squares.map(([, z]) => h.at.z + z * UNIT)];
      add('Stairs', Math.min(...xs), Math.min(...zs), Math.max(...xs) + UNIT, Math.max(...zs) + UNIT);
      // Below one steps on at the foot, above one steps off past the head.
      const [[ax, az], [bx, bz]] =
        p.level === r.level ? [squares[0]!, squares[1] ?? squares[0]!] : [squares.at(-1)!, squares.at(-2) ?? squares.at(-1)!];
      const [x, z] = [h.at.x + (2 * ax - bx) * UNIT, h.at.z + (2 * az - bz) * UNIT];
      if (ax !== bx || az !== bz) add('Stairs', x, z, x + UNIT, z + UNIT, true);
    } else if (p.kind === 'ladder') {
      const axis = p.axis ?? 'x';
      const [x, z] = [h.at.x + (p.x + (axis === 'x' ? 0.5 : 0)) * UNIT, h.at.z + (p.z + (axis === 'z' ? 0.5 : 0)) * UNIT];
      add('Ladder', x - 0.35, z - 0.35, x + 0.35, z + 0.35);
    }
  }
  return out;
}

/** Which of the usual things one's own does the work of. */
const COVERS: Partial<Record<PropKind, string>> = {
  bed: 'bed',
  sofa: 'seating',
  armchair: 'seating',
  desk: 'desk',
  'standing-desk': 'desk',
  wardrobe: 'storage',
  tv: 'tv',
  'floor-lamp': 'lighting',
};

interface Spec {
  id: string;
  /** One of somebody's own. */
  own?: OwnThing;
  shape: PropKind;
  w: number;
  d: number;
  slot: string;
  solid?: boolean;
  wall?: 'n' | 'w' | 'e' | 's' | 'center';
  station?: {
    label: string;
    kind: ActivityStation['kind'];
    furnitureType: ActivityStation['furnitureType'];
    posture: ActivityStation['posture'];
  };
}

/** One thing in a room of a house: where it stands in the world, and what is done there. */
interface HousePiece extends PlacedProp {
  name: string;
  /** What it is called among the usual furniture of the room. */
  spec?: string;
  station?: Spec['station'];
}

const roomKindToTemplate = (k: string): RoomTemplateKind => {
  const valid: readonly string[] = ['living', 'kitchen', 'bedroom', 'bathroom', 'study', 'workshop', 'hall'];
  return (valid.includes(k) ? k : 'living') as RoomTemplateKind;
};

/** Safe standing point just inside the front door of a livable modular house (used for fast-travel / load). */
export function houseEntrySpot(world: World, h: House, groundLowY: number, fall: number): { x: number; z: number; y: number } | null {
  const baseY = groundLowY + plinthOf(fall);
  const closed = new Set<string>();
  for (const r of roomsIn(h.frame)) if (r.level === 0 && r.closed) for (const [x, z] of r.squares) closed.add(`${x}:${z}`);
  const door = Object.values(h.frame).find((p) => {
    if (p.kind !== 'wall' || p.level !== 0 || p.opening !== 'door') return false;
    const [[ax, az], [bx, bz]] = besideEdge(p.x, p.z, p.axis ?? 'x') as [[number, number], [number, number]];
    return closed.has(`${ax}:${az}`) !== closed.has(`${bx}:${bz}`);
  });
  if (door) {
    const [[ax, az], [bx, bz]] = besideEdge(door.x, door.z, door.axis ?? 'x') as [[number, number], [number, number]];
    const [ix, iz] = closed.has(`${ax}:${az}`) ? [ax, az] : [bx, bz];
    return { x: h.at.x + (ix + 0.5) * UNIT, z: h.at.z + (iz + 0.5) * UNIT, y: baseY };
  }
  const rooms = roomListOfHouse(world, h, groundLowY, fall);
  const first = rooms[0];
  return first ? { x: (first.minX + first.maxX) / 2, z: (first.minZ + first.maxZ) / 2, y: first.floorY } : null;
}

/** Generate furniture parts, solid colliders, and interactive stations for every closed room of a livable modular house. */
export function furnishHouse(
  world: World,
  h: House,
  look: HouseLook,
  groundLowY: number,
  /** What the people who live here have, and how they have arranged it. */
  belongs?: Belongings,
): HouseFurnished {
  const b = frameBounds(h.frame);
  if (!Number.isFinite(b.x0)) return { parts: [], solids: [], stations: [], rooms: [], hydroSpots: [] };
  const hcx = h.at.x + ((b.x0 + b.x1) * UNIT) / 2;
  const hcz = h.at.z + ((b.z0 + b.z1) * UNIT) / 2;
  const rooms = roomListOfHouse(world, h, groundLowY, look.fall);
  if (!rooms.length) return { parts: [], solids: [], stations: [], rooms: [], hydroSpots: [] };

  const kit = districtKitOf(world, h.district)?.id ?? worldKitOf(world)?.id;
  const wired = kit !== 'medieval' && !!h.fittings?.wiring?.done;
  const clears = clearancesOf(h);
  const parts: PropPart[] = [];
  const solids: WorldAABB[] = [];
  const stations: ActivityStation[] = [];
  const hydroSpots: HouseFurnished['hydroSpots'] = [];
  const noRoom: NonNullable<HouseFurnished['unplaced']> = [];
  const standing: NonNullable<HouseFurnished['standing']> = [];
  const held: NonNullable<HouseFurnished['lifted']> = [];
  const labelOf = (id: string) => belongs?.thing(id)?.label;
  let hydroPlaced = false;
  const distGround = world.districts[h.district]?.ground;
  const domeGround = distGround
    ? (world.flags.grounds as Record<string, { kit?: string; land?: { grows?: string } }> | undefined)?.[distGround]
    : undefined;
  const arcaneDome = domeGround?.kit === 'fey' || domeGround?.land?.grows === 'crystals';

  for (const r of rooms) {
    const rw = r.maxX - r.minX;
    const rd = r.maxZ - r.minZ;
    if (rw < 1.2 || rd < 1.2) continue;
    const tmpl = roomKindToTemplate(r.kind);
    const colors = propColorsFor(tmpl, kit);
    const theme = roomTheme(tmpl, kit);
    const rClears = clears.filter((c) => c.level === r.level);
    const pad = 0.24;
    const yOff = r.floorY - groundLowY;
    const layer = { level: r.level, role: 'floor' as const };
    const mid = { x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 };
    const layout = belongs?.layout(r.roomId) ?? null;
    const mine = (belongs?.things ?? []).filter((t) => t.roomId === r.roomId);
    let placed: HousePiece[] = [];
    const lay = (
      name: string,
      made: readonly PropPart[],
      at: { x: number; z: number; y?: number },
      w: number,
      d: number,
      turns = 0,
      more: Partial<HousePiece> = {},
    ) =>
      placed.push({
        id: `${r.roomId}:${name}`,
        name,
        kind: name as PropKind,
        y: 0,
        ...at,
        w: turns % 2 ? d : w,
        d: turns % 2 ? w : d,
        h: made.reduce((m, p) => Math.max(m, p.y + p.h), 0),
        turns,
        solid: false,
        parts: turnParts(made, turns),
        ...more,
      });
    const hScale = look.architecture ? propHorizontalScale(look.architecture) : 1;
    /** A usual piece as it is made here. `spec` decides which of its looks it has. */
    const madeOf = (kind: PropKind, w: number, d: number, spec: string): PropPart[] =>
      kind === 'rug'
        ? rugParts(w, d, theme.trimHex)
        : scalePropParts(
            buildProp(kind, w * hScale, d * hScale, colors, hashText(`${h.id}:${r.roomId}:${spec}`)) ?? [],
            1,
            look.architecture ? propVerticalScale(kind, look.architecture) : 1,
            1,
          );
    const tallOf = (t: OwnThing) => madeOf(t.shape, t.w, t.d, t.id).reduce((m, p) => Math.max(m, p.y + p.h), 0);

    // Soft area rug in living rooms & bedrooms (non-solid, sits just above the floor slab).
    if ((r.kind === 'living' || r.kind === 'bedroom') && rw >= 2.6 && rd >= 2.6) {
      const rugW = Math.min(2.6, rw - 1.1);
      const rugD = Math.min(1.8, rd - 1.1);
      const mat = layout ? undefined : mine.find((t) => t.shape === 'rug');
      if (mat)
        lay('rug', madeOf('rug', Math.min(mat.w, rugW), Math.min(mat.d, rugD), mat.id), mid, Math.min(mat.w, rugW), Math.min(mat.d, rugD), 0, {
          own: mat.id,
        });
      else lay('rug', [box(0, 0.008, 0, rugW, 0.014, rugD, theme.trimHex)], mid, rugW, rugD);
    }

    const ownedHere: Spec[] = [];
    const designed: DrawnDesign[] = [];
    const coveredSlots = new Set<string>();
    const posters: OwnThing[] = [];
    for (const t of layout ? [] : mine) {
      if (t.drawn) designed.push(t.drawn);
      else if (t.shape === 'picture') posters.push(t);
      else if (t.shape !== 'rug' || !placed.length) {
        const covers = COVERS[t.shape];
        if (covers) coveredSlots.add(covers);
        const station = stationOfShape(t.shape, r.kind);
        ownedHere.push({
          id: `own:${t.id}`,
          own: t,
          shape: t.shape,
          w: Math.min(t.w, rw - 0.6),
          d: Math.min(t.d, rd - 0.6),
          slot: t.shape,
          ...(t.shape === 'rug' ? { wall: 'center' as const, solid: false } : {}),
          ...(station ? { station } : {}),
        });
      }
    }

    const defaults: Spec[] = [];
    if (h.buildingClass === 'habitat-dome' && r.level === 0 && !hydroPlaced) {
      hydroPlaced = true;
      defaults.push({
        id: arcaneDome ? 'ley-garden' : 'hydro-bay',
        shape: arcaneDome ? 'ley-garden' : 'hydro-bay',
        w: 2.0,
        d: arcaneDome ? 1.2 : 1.1,
        slot: 'hydro',
        wall: 'n',
      });
    }
    if (r.kind === 'bedroom') {
      if (!coveredSlots.has('bed'))
        defaults.push({
          id: 'bed',
          shape: 'bed',
          w: 1.5,
          d: 1.9,
          slot: 'bed',
          wall: 'n',
          station: { label: 'Rest on bed', kind: 'sleep', furnitureType: 'bed', posture: 'lie' },
        });
      defaults.push({ id: 'nightstand', shape: 'nightstand', w: 0.5, d: 0.45, slot: 'side', wall: 'n' });
      if (!coveredSlots.has('storage'))
        defaults.push({
          id: 'wardrobe',
          shape: 'wardrobe',
          w: 1.05,
          d: 0.55,
          slot: 'storage',
          wall: 'w',
          station: { label: 'Wardrobe & Closet', kind: 'wardrobe', furnitureType: 'console', posture: 'stand' },
        });
    } else if (r.kind === 'kitchen') {
      defaults.push({
        id: 'stove',
        shape: 'stove',
        w: 0.84,
        d: 0.66,
        slot: 'stove',
        wall: 'n',
        station: {
          label: kit === 'medieval' || kit === 'primitive' ? 'Cook at hearth' : 'Cook at stove',
          kind: 'cooking',
          furnitureType: 'stove',
          posture: 'stand',
        },
      });
      defaults.push({
        id: 'sink',
        shape: 'sink',
        w: 0.82,
        d: 0.62,
        slot: 'sink',
        wall: 'n',
        station: { label: 'Wash dishes', kind: 'dishwash', furnitureType: 'sink', posture: 'stand' },
      });
      defaults.push({ id: 'unit', shape: 'kitchen-unit', w: 0.95, d: 0.6, slot: 'kitchen', wall: 'w' });
      if (wired && kit !== 'ruined' && kit !== 'primitive')
        defaults.push({ id: 'fridge', shape: 'fridge', w: 0.7, d: 0.66, slot: 'fridge', wall: 'e' });
    } else if (r.kind === 'bathroom') {
      defaults.push({
        id: 'bath',
        shape: kit === 'medieval' || kit === 'primitive' ? 'bath' : 'shower',
        w: 1.05,
        d: 0.76,
        slot: 'bath',
        wall: 'n',
        station: {
          label: kit === 'medieval' || kit === 'primitive' ? 'Washtub' : 'Shower & Bath',
          kind: 'wash',
          furnitureType: 'sink',
          posture: 'stand',
        },
      });
      defaults.push({
        id: 'sink',
        shape: 'sink',
        w: 0.72,
        d: 0.54,
        slot: 'sink',
        wall: 'w',
        station: { label: 'Sink & grooming', kind: 'grooming', furnitureType: 'sink', posture: 'stand' },
      });
      if (kit !== 'medieval' && kit !== 'primitive') defaults.push({ id: 'toilet', shape: 'toilet', w: 0.52, d: 0.64, slot: 'toilet', wall: 'e' });
    } else if (r.kind === 'study') {
      if (!coveredSlots.has('desk'))
        defaults.push({
          id: 'desk',
          shape: 'desk',
          w: 1.2,
          d: 0.64,
          slot: 'desk',
          wall: 'n',
          station: { label: 'Study desk', kind: 'minigame', furnitureType: 'desk', posture: 'sit' },
        });
      defaults.push({ id: 'bookcase', shape: 'bookcase', w: 1.0, d: 0.4, slot: 'storage', wall: 'w' });
      if (look.light) defaults.push({ id: 'lamp', shape: 'floor-lamp', w: 0.42, d: 0.42, slot: 'lighting', wall: 'e' });
    } else if (r.kind === 'workshop') {
      defaults.push({
        id: 'bench',
        shape: 'table',
        w: 1.35,
        d: 0.72,
        slot: 'desk',
        wall: 'n',
        station: { label: 'Workshop bench', kind: 'workstation', furnitureType: 'desk', posture: 'stand' },
      });
      defaults.push({ id: 'crates', shape: 'crates', w: 0.75, d: 0.6, slot: 'storage', wall: 'w' });
      defaults.push({ id: 'stool', shape: 'stool', w: 0.4, d: 0.4, slot: 'seat', wall: 'center' });
    } else if (r.kind === 'hall') {
      defaults.push({ id: 'side', shape: 'side-table', w: 0.75, d: 0.42, slot: 'table', wall: 'w' });
      defaults.push({ id: 'plant', shape: 'plant', w: 0.42, d: 0.42, slot: 'decor', wall: 'e' });
    } else {
      // living room
      if (!coveredSlots.has('seating'))
        defaults.push({
          id: 'sofa',
          shape: 'sofa',
          w: 1.85,
          d: 0.82,
          slot: 'seating',
          wall: 'n',
          station: { label: 'Relax on sofa', kind: 'couch', furnitureType: 'couch', posture: 'sit' },
        });
      defaults.push({ id: 'coffee', shape: 'coffee-table', w: 0.96, d: 0.56, slot: 'table', wall: 'center' });
      if (wired && !coveredSlots.has('tv')) defaults.push({ id: 'tv', shape: 'tv', w: 1.05, d: 0.38, slot: 'tv', wall: 'e' });
      if (look.light && !coveredSlots.has('lighting'))
        defaults.push({ id: 'lamp', shape: 'floor-lamp', w: 0.42, d: 0.42, slot: 'lighting', wall: 'w' });
      const fits = look.acceptedFits;
      const hasFit = (tag: FurnitureFitTag) => (fits?.length ? fits.includes(tag) : !!look.architecture?.needsRamp);
      if (hasFit('quadruped')) {
        defaults.push({
          id: 'resting-stall',
          shape: 'resting-stall',
          w: 1.9,
          d: 1.25,
          slot: 'seating',
          wall: 's',
          station: { label: 'Rest in stall', kind: 'sleep', furnitureType: 'bed', posture: 'lie' },
        });
      }
      if (hasFit('serpentine') && fits?.includes('serpentine')) {
        defaults.push({
          id: 'coil-cushion',
          shape: 'coil-cushion',
          w: 1.25,
          d: 1.25,
          slot: 'seating',
          wall: 's',
          station: { label: 'Coil on cushion', kind: 'sleep', furnitureType: 'bed', posture: 'lie' },
        });
      }
      if (hasFit('winged') && fits?.includes('winged')) {
        defaults.push({
          id: 'wide-perch',
          shape: 'wide-perch',
          w: 1.3,
          d: 0.68,
          slot: 'seat',
          wall: 'e',
          station: { label: 'Rest on perch', kind: 'minigame', furnitureType: 'couch', posture: 'sit' },
        });
      }
      if (hasFit('aquatic') && fits?.includes('aquatic')) {
        defaults.push({ id: 'water-basin', shape: 'water-basin', w: 1.7, d: 1.2, slot: 'table', wall: 's' });
      }
      if (
        (fits?.length && (fits.includes('tailed') || fits.includes('winged') || fits.includes('aquatic'))) ||
        (!fits?.length && look.architecture?.needsRamp)
      ) {
        defaults.push({ id: 'backless-bench', shape: 'backless-bench', w: 1.5, d: 0.55, slot: 'seat', wall: 'w' });
      }
    }

    // Wall-mounted copper supply headers and combi-boiler on the north wall (never takes floor slots).
    if (h.fittings?.plumbing?.done && kit !== 'medieval' && (r.kind === 'kitchen' || r.kind === 'bathroom')) {
      const pipeW = Math.min(2.2, Math.max(1.2, rw - 1.0));
      const pipeParts = buildProp('pipe-run', pipeW, 0.14, colors, hashText(`${h.id}:${r.roomId}:pipes`));
      lay('pipe-run', pipeParts, { x: mid.x, y: 0.96, z: r.minZ + 0.12 }, pipeW, 0.14, 0, { wall: 'back' });
      if (r.kind === 'kitchen' || !rooms.some((o) => o.kind === 'kitchen')) {
        const boilerParts = buildProp('water-boiler', 0.54, 0.34, colors, hashText(`${h.id}:${r.roomId}:boiler`));
        const bx = r.minX + Math.min(rw * 0.25, 0.9);
        lay('water-boiler', boilerParts, { x: bx, y: 1.26, z: r.minZ + 0.2 }, 0.54, 0.34, 0, { wall: 'back' });
      }
    }
    const occBounds = { minX: r.minX + 0.12, maxX: r.maxX - 0.12, minZ: r.minZ + 0.12, maxZ: r.maxZ - 0.12 };
    const occ = createRoomOccupancy(occBounds, [], [], 0.72);
    for (const c of rClears) {
      occ.doorZones.push({ id: `clear:${r.roomId}:${occ.doorZones.length}`, minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ });
    }
    // Climate fixtures: fireplace/woodstove when chimney fitted, plus radiator & thermostat or env-climate when wired.
    const climateStatus = h.place ? indoorClimate(world, h.place) : null;
    if (h.fittings?.chimney?.done && r.level === 0 && (r.kind === 'living' || (r.kind === 'kitchen' && !rooms.some((o) => o.kind === 'living')))) {
      const useStove = h.fittings.chimney.part === 'chimney.flue' || kit === 'ruined';
      const hearthKind = useStove ? (climateStatus?.fireLit ? 'woodstove-lit' : 'woodstove') : climateStatus?.fireLit ? 'fireplace-lit' : 'fireplace';
      const hw = useStove ? 0.68 : Math.min(1.35, rd - 0.8);
      const hd = useStove ? 0.62 : 0.52;
      const raw = buildProp(hearthKind, hw, hd, colors, hashText(`${h.id}:${r.roomId}:hearth`));
      const hz = (r.minZ + r.maxZ) / 2;
      const hx = r.minX + hd / 2 + 0.04;
      lay(useStove ? 'woodstove' : 'fireplace', raw, { x: hx, z: hz }, hw, hd, 1);
      // Register fireplace footprint into RoomSlotSolver so furniture never clips the hearth.
      occ.obstacles.push({
        id: `hearth:${r.roomId}`,
        minX: r.minX + 0.04,
        maxX: r.minX + hd + 0.14,
        minZ: hz - hw / 2 - 0.1,
        maxZ: hz + hw / 2 + 0.1,
      });
    }
    if (wired && (r.kind === 'living' || r.kind === 'bedroom' || r.kind === 'study')) {
      const propEra = propEraForKit(kit);
      if (propEra === 'scifi') {
        const panel = buildProp('env-climate', 0.46, 0.1, colors, hashText(`${h.id}:${r.roomId}:env`));
        lay('env-climate', panel, { x: r.maxX - 0.65, y: 1.15, z: r.minZ + 0.1 }, 0.46, 0.1, 0, { wall: 'back' });
      } else if (propEra === 'industrial' || propEra === 'modern') {
        const rad = buildProp('radiator', Math.min(1.1, rw - 1.2), 0.16, colors, hashText(`${h.id}:${r.roomId}:rad`));
        lay('radiator', rad, { x: r.maxX - 0.9, y: 0.14, z: r.minZ + 0.12 }, Math.min(1.1, rw - 1.2), 0.16, 0, { wall: 'back' });
        if (propEra === 'modern' && r.kind === 'living') {
          const tstat = buildProp('thermostat', 0.18, 0.06, colors, hashText(`${h.id}:${r.roomId}:tstat`));
          lay('thermostat', tstat, { x: r.maxX - 0.4, y: 1.38, z: r.minZ + 0.08 }, 0.18, 0.06, 0, { wall: 'back' });
        }
      }
    }

    // What people designed themselves first, at its real size; the rest stands round it.
    const replaced = new Set<string>();
    const fronts: FloorBox[] = [];
    for (const drawn of designed.sort((a, b) => b.w * b.d - a.w * a.d)) {
      const floor = {
        ...occBounds,
        free: (q: Omit<RoomAABB2D, 'id'>) => ![...occ.doorZones, ...occ.obstacles].some((o) => overlaps2D({ ...q, id: '' }, o, 0.02)),
      };
      const at = standDesign({ ...floor, passable: waysThrough(occ) }, drawn, undefined, fronts) ?? standDesign(floor, drawn, undefined, fronts);
      if (!at) {
        noRoom.push({ ...unplaced(drawn), roomId: r.roomId });
        continue;
      }
      const usual = standsInFor(drawn);
      if (usual) replaced.add(usual);
      const p = placeDesign(drawn, at.x, at.z, at.turns);
      fronts.push(...frontsOf(p));
      const aabb = { minX: p.x - p.w / 2, maxX: p.x + p.w / 2, minZ: p.z - p.d / 2, maxZ: p.z + p.d / 2 };
      occ.obstacles.push({ id: p.id, ...aabb });
      placed.push({ ...p, name: drawn.name, own: drawn.id });
    }
    fronts.forEach((f, i) => occ.doorZones.push({ ...f, id: `${r.roomId}:front:${i}` }));
    const specs = [...ownedHere, ...defaults.filter((s) => !replaced.has(s.shape))];
    const tryPlace = (spec: Spec): { x: number; z: number; turns: number; fw: number; fd: number; aabb: RoomAABB2D } | null => {
      if (spec.w > rw - pad * 2 && spec.d > rw - pad * 2) return null;
      const wallMap: Record<string, 'back' | 'left' | 'right' | 'front'> = { n: 'back', w: 'left', e: 'right', s: 'front' };
      const preferWalls: ('back' | 'left' | 'right' | 'front')[] =
        spec.wall && spec.wall !== 'center' ? [wallMap[spec.wall]!, 'back', 'left', 'right', 'front'] : ['back', 'left', 'right', 'front'];
      const before = occ.obstacles.length;
      const slot = findWallSlot(occ, `${r.roomId}:${spec.id}`, spec.w, spec.d, {
        preferWalls: [...new Set(preferWalls)],
        wallInset: 0.12,
        pad: 0.12,
      });
      // Reject fallback if it collided with any obstacle, door clearance, or room bound.
      const collides =
        slot.aabb.minX < r.minX + 0.06 ||
        slot.aabb.maxX > r.maxX - 0.06 ||
        slot.aabb.minZ < r.minZ + 0.06 ||
        slot.aabb.maxZ > r.maxZ - 0.06 ||
        occ.doorZones.some((d) => overlaps2D(slot.aabb, d, 0.02)) ||
        occ.obstacles.slice(0, before).some((o) => overlaps2D(slot.aabb, o, 0.02));
      if (collides) {
        occ.obstacles.length = before;
        return null;
      }
      const turns = (((Math.round(slot.yaw / (Math.PI / 2)) % 4) + 4) % 4) as 0 | 1 | 2 | 3;
      return { x: slot.x, z: slot.z, turns, fw: slot.w, fd: slot.d, aabb: slot.aabb };
    };

    for (const spec of specs) {
      const slot = tryPlace(spec);
      if (!slot) {
        if (spec.own) noRoom.push({ id: spec.own.id, name: spec.own.label, w: spec.own.w, d: spec.own.d, roomId: r.roomId });
        continue;
      }
      lay(spec.shape, madeOf(spec.shape, spec.w, spec.d, spec.id), slot, spec.w, spec.d, slot.turns, {
        spec: spec.id,
        solid: spec.solid !== false,
        ...(spec.own ? { own: spec.own.id } : {}),
        ...(spec.station ? { station: spec.station } : {}),
      });
    }
    // Nothing that hangs there covers a window.
    const panes = Object.values(h.frame).flatMap((p) => {
      if (p.kind !== 'wall' || p.level !== r.level || !p.opening || p.opening === 'door' || (p.axis ?? 'x') !== 'x') return [];
      const [x, z] = [h.at.x + p.x * UNIT, h.at.z + p.z * UNIT];
      return Math.abs(z - r.minZ) < 0.3 ? [{ minX: x, maxX: x + UNIT, minZ: z, maxZ: z + 0.5 }] : [];
    });
    for (const t of posters) {
      const f = WALL_SPOTS.find((at) => {
        const q = { minX: mid.x + at * rw - t.w / 2, maxX: mid.x + at * rw + t.w / 2, minZ: r.minZ, maxZ: r.minZ + 0.4 };
        return (
          ![...rClears, ...panes].some((c) => overlaps(q, c)) &&
          !placed.some(
            (p) =>
              p.y + p.h > 1.5 && p.y < 2.1 && overlaps(q, { minX: p.x - p.w / 2, maxX: p.x + p.w / 2, minZ: p.z - p.d / 2, maxZ: p.z + p.d / 2 }),
          )
        );
      });
      if (f === undefined) noRoom.push({ id: t.id, name: t.label, w: t.w, d: t.d, roomId: r.roomId });
      else
        lay('picture', madeOf('picture', t.w, t.d, t.id), { x: mid.x + f * rw, y: 1.55, z: r.minZ + 0.12 }, t.w, t.d, 0, { wall: 'back', own: t.id });
    }

    // As it has been arranged: everything that isn't the building's own stands where the arrangement says.
    let away: RoomPiece[] = [];
    if (layout && belongs) {
      const made = standArrangement<HousePiece>({
        ...layout,
        mid,
        w: rw,
        d: rd,
        usual: pairsOf(placed, mid, undefined, kit),
        things: mine,
        thing: (id) => belongs.thing(id),
        tall: tallOf,
        floor: occBounds,
        open: (q, high) => ![...rClears, ...(high > 1.1 ? panes : [])].some((c) => overlaps(q, c)),
      });
      ({ away } = made);
      noRoom.push(...made.noRoom.map((u) => ({ ...u, roomId: r.roomId })));
      placed = made.stood.flatMap(({ piece: p, thing, usual, like, lifted, h: tall }): HousePiece[] => {
        const at = { x: mid.x + p.x, z: mid.z + p.z + (p.wall === 'back' && !p.fixed ? 0.12 : 0) };
        const from = usual ?? like;
        const kind = thing?.shape ?? (from && !p.own ? from.kind : plainShape(p.of));
        // What is the building's own is already as it is made here, only perhaps somewhere else.
        const own = from && !p.own;
        const raw = thing?.drawn
          ? []
          : own && (p.fixed || kind === 'rug')
            ? turnParts(from.parts, -from.turns)
            : madeOf(kind, p.w, p.d, (usual && !p.own && from?.spec) || p.key);
        if (!thing?.drawn && !raw.length) return [];
        const it = thing?.drawn ? standOwn(thing.drawn, p, at) : standProp(kind, raw, p, at);
        const station = own ? from.station : thing?.drawn ? undefined : stationOfShape(kind, r.kind);
        const piece: HousePiece = {
          ...it,
          h: thing?.drawn || !own ? it.h : Math.max(it.h, tall),
          name: thing?.drawn?.name ?? (own ? from.name : kind),
          solid: own ? from.solid : it.solid,
          spec: (own && usual && from.spec) || p.key,
          ...(station ? { station } : {}),
        };
        if (!lifted) return [piece];
        held.push({ ...piece, roomId: r.roomId, floorY: r.floorY });
        solids.push(...fallenSolids(piece, r.floorY));
        return [];
      });
    }

    const up = held.filter((p) => p.roomId === r.roomId);
    const pairs = pairsOf<PlacedProp>([...placed, ...up], mid, labelOf, kit);
    const keys = new Map(pairs.map(({ it, piece }) => [it, piece.key]));
    for (const p of placed) {
      const of = {
        name: p.name,
        ...(keys.has(p) ? { key: keys.get(p) } : {}),
        room: r.roomId,
        turns: p.turns,
        ...(p.spin ? { spin: p.spin } : {}),
        ...(p.design ? { design: p.design.id } : {}),
        foot: { x: p.x - hcx, z: p.z - hcz, ...madeSize(p), ...(p.y > 0.001 ? { y: p.y } : {}), ...(p.wall ? { wall: p.wall } : {}) },
      };
      for (const q of p.parts) parts.push({ ...q, of, x: q.x + p.x - hcx, y: q.y + p.y + yOff, z: q.z + p.z - hcz, houseLayer: layer });
      if (p.solid) solids.push(...collidersOf(p).map((c) => ({ ...c, baseM: r.floorY, heightM: Math.max(0.4, p.h) })));
      if (p.design) stations.push(...designStations(p, r.roomId, `house:${h.id}:`, r.floorY));
      if (p.kind === 'hydro-bay' || p.kind === 'ley-garden') {
        const arcane = p.kind === 'ley-garden';
        const label = arcane ? 'Moonlit Ley-Terrarium' : 'Hydroponic Grow Bay';
        hydroSpots.push({ id: `${h.id}:${r.roomId}:${p.kind}`, label, arcane, x: p.x, z: p.z });
      }
      if (!p.station) continue;
      const yaw = facingOf(p);
      const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
      const out = madeSize(p).d / 2 + 0.55;
      const { posture } = p.station;
      stations.push({
        id: `house:${h.id}:${r.roomId}:${p.spec}`,
        roomId: r.roomId,
        label: p.station.label,
        kind: p.station.kind,
        furnitureType: p.station.furnitureType,
        x: p.x + fx * out,
        y: r.floorY,
        z: p.z + fz * out,
        radiusM: 1.4,
        posture,
        ...(look.architecture && (posture === 'sit' || posture === 'lie') ? { seatHeightM: look.architecture.seatHeightM } : {}),
        fits: furnitureFitsOf(p.kind),
        seats: 1,
        yaw: Math.atan2(-fx, -fz),
      });
    }
    standing.push(...[...pairs.map((q) => q.piece), ...awayPieces(away, labelOf)].map((p) => ({ ...p, roomId: r.roomId })));
  }

  return {
    parts,
    solids,
    stations,
    rooms,
    hydroSpots,
    standing,
    builtIn: rooms.flatMap((r) => builtInto(h, r)),
    ...(noRoom.length ? { unplaced: noRoom } : {}),
    ...(held.length ? { lifted: held } : {}),
  };
}
