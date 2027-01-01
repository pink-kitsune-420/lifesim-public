import {
  BUILTIN_FURNITURE,
  boxOfSolids,
  designSolids,
  designUses,
  placesOn,
  slotsInWorld,
  type DesignSolid,
  type FurnitureBook,
  type FurnitureDesign,
  type FurnitureFitTag,
  type FurnitureSlot,
  type FurnitureUse,
  type FurnitureUseKind,
  type Surface,
  type Turns,
  type WorldKitId,
} from '@lifesim/bundled';
import { offPiece, onPiece, rotated } from './facing';
import { minigameForMechanic, type ActivityStation } from './activity-stations';
import { DEFAULT_PROP_COLORS, buildProp, scalePropParts, shade, turnParts, type PropKind, type PropPart } from './prop-parts';
import type { PlacedProp } from './scene-plan';
import { floodFromDoors, type RoomOccupancy } from './room-slot-solver';
import { quarter, turnBox } from './view-turn';

// Furniture put together from parts, as every view draws it and everybody uses it. Rooms, walk-in buildings and houses
// people built all come here, so that a piece looks, stands and works the same wherever it is.

/** What a placed piece knows about itself: what it is, and where on it one sits, lies or puts things, from its middle. */
export interface PlacedDesign {
  id: string;
  name: string;
  uses: readonly FurnitureUse[];
  fits?: readonly FurnitureFitTag[];
}

/** A design worked out for one world: its parts round the middle of its footprint, and how much room it takes. */
export interface DrawnDesign extends PlacedDesign {
  parts: PropPart[];
  w: number;
  d: number;
  h: number;
}

type Surfacing = Partial<Pick<PropPart, 'finish' | 'glass' | 'glow'>>;
/** How the surface a material names is drawn. One that isn't known here is plain colour. */
const SURFACES: Record<string, Surfacing> = {
  wood: { finish: 'grain' },
  metal: { finish: 'metal' },
  iron: { finish: 'iron' },
  glass: { glass: 0.34 },
  stone: { finish: 'marble' },
  ceramic: { finish: 'glaze' },
  plastic: { finish: 'glaze' },
  fabric: { finish: 'weave' },
  leather: { finish: 'leather' },
  glow: { glow: true },
};

const PLAIN: FurnitureSlot = { label: '', material: 'painted', color: '#b9b2a6' };

function partsOf(s: DesignSolid, slot: FurnitureSlot, surface: Surfacing, kit?: WorldKitId | null): PropPart[] {
  if (s.s === 'prop') {
    const turns = s.turns ?? 0;
    const [w, d] = turns % 2 ? [s.d, s.w] : [s.w, s.d];
    const colors = { ...DEFAULT_PROP_COLORS, fabric: slot.color, accent: shade(slot.color, 0.25), ...(kit ? { kit } : {}) };
    // A prop from a newer version or another mod is a block of the same size.
    const raw = buildProp(s.prop as PropKind, w, d, colors) ?? [];
    const tall = raw.reduce((m, p) => Math.max(m, p.y + p.h), 0);
    if (tall > 0) return turnParts(scalePropParts(raw, 1, s.h / tall, 1), turns).map((p) => ({ ...p, x: p.x + s.x, y: p.y + s.y, z: p.z + s.z }));
  }
  const round = s.s === 'cyl' || s.s === 'ball';
  return [
    {
      s: round ? (s.s as 'cyl' | 'ball') : 'box',
      x: s.x,
      y: s.y,
      z: s.z,
      w: s.w,
      h: s.h,
      d: s.d,
      c: s.shade ? shade(slot.color, s.shade) : slot.color,
      ...(s.taper !== undefined
        ? s.s === 'cyl'
          ? { taper: s.taper }
          : s.s === 'box'
            ? { top: [s.w * s.taper, s.d * s.taper] as [number, number] }
            : {}
        : {}),
      ...surface,
    },
  ];
}

/** A design's parts as they stand in its own space, with which of its parts each belongs to. */
export function designParts(
  design: FurnitureDesign,
  book: FurnitureBook = BUILTIN_FURNITURE,
  kit?: WorldKitId | null,
): { part: string; slot: string; drawn: PropPart[] }[] {
  const slots = slotsInWorld(design, kit, book);
  return designSolids(design, book).map((s) => {
    const slot = Object.hasOwn(slots, s.slot) ? slots[s.slot]! : PLAIN;
    const name = book.material(slot.material)?.surface ?? '';
    return { part: s.part, slot: s.slot, drawn: partsOf(s, slot, Object.hasOwn(SURFACES, name) ? SURFACES[name]! : {}, kit) };
  });
}

const drawings = new WeakMap<FurnitureDesign, { book: FurnitureBook; kit: string; drawn: DrawnDesign }>();
export function drawDesign(design: FurnitureDesign, book: FurnitureBook = BUILTIN_FURNITURE, kit?: WorldKitId | null): DrawnDesign {
  const known = drawings.get(design);
  if (known && known.book === book && known.kit === (kit ?? '')) return known.drawn;
  const b = boxOfSolids(designSolids(design, book));
  const [mx, mz] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
  const drawn: DrawnDesign = {
    id: design.id,
    name: design.name,
    uses: designUses(design, book).map((u) => ({ ...u, x: u.x - mx, z: u.z - mz })),
    ...(design.fits?.length ? { fits: design.fits } : {}),
    parts: designParts(design, book, kit).flatMap((p) => p.drawn.map((q) => ({ ...q, x: q.x - mx, z: q.z - mz }))),
    w: b.maxX - b.minX,
    d: b.maxZ - b.minZ,
    h: b.maxY,
  };
  drawings.set(design, { book, kit: kit ?? '', drawn });
  return drawn;
}

export const turnUses = (uses: readonly FurnitureUse[], t: number): FurnitureUse[] =>
  uses.map((u) => ({ ...turnBox(u, quarter(t)), turns: quarter((u.turns ?? 0) + t) }));
export const turnDesign = (d: PlacedDesign, t: number): PlacedDesign => ({ ...d, uses: turnUses(d.uses, t) });

/** The piece where it stands. */
export function placeDesign(drawn: DrawnDesign, x: number, z: number, turns: number, y = 0): PlacedProp {
  const t = quarter(turns);
  const { parts, w, d, h, ...design } = drawn;
  return {
    id: `design:${drawn.id}`,
    kind: 'design',
    x,
    y,
    z,
    w: t % 2 ? d : w,
    d: t % 2 ? w : d,
    h,
    turns: t,
    parts: turnParts(parts, t),
    // Something as flat as a mat is walked over.
    solid: h > 0.12,
    design: turnDesign(design, t),
  };
}

// ------------------------------------------------------------------------------------------------- finding room for it

export interface FloorBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
export interface Floor extends FloorBox {
  /** Nothing else is there. */
  free(box: FloorBox, height: number): boolean;
  /** People can still get about with it there. */
  passable?(box: FloorBox, height: number): boolean;
}
export const boxAt = (x: number, z: number, w: number, d: number): FloorBox => ({
  minX: x - w / 2,
  maxX: x + w / 2,
  minZ: z - d / 2,
  maxZ: z + d / 2,
});

const GAP = 0.03;
const overlap = (a: FloorBox, b: FloorBox) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
/** The floor before what one sits on, opens or works at, which is no use with something standing there. */
export function frontsOf(p: PlacedProp): FloorBox[] {
  return (p.design?.uses ?? []).flatMap((u) => {
    if (u.kind === 'lie' || u.kind === 'light' || u.kind === 'surface') return [];
    const t = u.turns ?? 0;
    const [fx, fz] = [t === 1 ? 1 : t === 3 ? -1 : 0, t === 0 ? 1 : t === 2 ? -1 : 0];
    const deep = (fx ? u.w : u.d) / 2 + 0.3;
    return [boxAt(p.x + u.x + fx * deep, p.z + u.z + fz * deep, fx ? 0.55 : u.w * 0.9, fz ? 0.55 : u.d * 0.9)];
  });
}
/** What people do from the front of it, so that its back can go to a wall. */
const BACKED: readonly FurnitureUseKind[] = ['lie', 'store', 'work', 'wash'];

/**
 * The best free place for a piece at its real size: what one uses from the front with its back to a wall, a table out
 * in the room. Null when there is none; nothing is ever shrunk to fit.
 */
export function standDesign(
  floor: Floor,
  drawn: DrawnDesign,
  near?: { x: number; z: number },
  /** Where people sit down or stand at other pieces: only taken when there is nowhere else. */
  fronts: readonly FloorBox[] = [],
): { x: number; z: number; turns: Turns } | null {
  const kinds = new Set(drawn.uses.map((u) => u.kind));
  const backed = BACKED.some((k) => kinds.has(k)) || drawn.h > 1.1 || (kinds.has('sit') && drawn.w > 1.1);
  const [W, D] = [floor.maxX - floor.minX, floor.maxZ - floor.minZ];
  const spots: { x: number; z: number; turns: Turns; box: FloorBox; score: number }[] = [];
  for (const turns of [0, 1, 3, 2] as const) {
    const [w, d] = turns % 2 ? [drawn.d, drawn.w] : [drawn.w, drawn.d];
    const [x0, x1] = [floor.minX + w / 2 + GAP, floor.maxX - w / 2 - GAP];
    const [z0, z1] = [floor.minZ + d / 2 + GAP, floor.maxZ - d / 2 - GAP];
    if (x0 > x1 + 1e-6 || z0 > z1 + 1e-6) continue;
    const steps = (a: number, b: number) => {
      const n = Math.max(1, Math.ceil((b - a) / 0.15));
      return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
    };
    for (const x of steps(x0, x1))
      for (const z of steps(z0, z1)) {
        const box = boxAt(x, z, w, d);
        if (!floor.free(box, drawn.h)) continue;
        // How far its back is from the wall behind it, and whether there is floor to stand on before it.
        const behind = turns === 0 ? z - z0 : turns === 2 ? z1 - z : turns === 1 ? x - x0 : x1 - x;
        const [fx, fz] = [turns === 1 ? 1 : turns === 3 ? -1 : 0, turns === 0 ? 1 : turns === 2 ? -1 : 0];
        const front = boxAt(x + fx * (w / 2 + 0.35), z + fz * (d / 2 + 0.35), fx ? 0.6 : w * 0.8, fz ? 0.6 : d * 0.8);
        const open = front.minX > floor.minX && front.maxX < floor.maxX && front.minZ > floor.minZ && front.maxZ < floor.maxZ && floor.free(front, 1);
        const far = near ? Math.hypot(x - near.x, z - near.z) / Math.hypot(W, D) : 0;
        const middle = 1 - Math.hypot((x - floor.minX) / W - 0.5, (z - floor.minZ) / D - 0.55);
        // The front wall is cut away in most views, where one would only see its back.
        const score = (open ? 2 : 0) + (backed ? 1.6 - Math.min(1.6, behind * 2) : middle) - far * 3 - (turns === 2 ? 0.6 : 0) - (turns ? 0.05 : 0);
        spots.push({ x, z, turns, box, score: fronts.some((f) => overlap(f, box)) ? score - 4 : score });
      }
  }
  spots.sort((a, b) => b.score - a.score);
  const { passable } = floor;
  const best = passable ? spots.slice(0, 400).find((s) => passable(s.box, drawn.h)) : spots[0];
  return best ? { x: best.x, z: best.z, turns: best.turns } : null;
}

/** Whether one still gets from every door to every other, and up to the piece, past everything that stands there. */
export const waysThrough =
  (occ: RoomOccupancy, doors = occ.doorZones.map((z) => ({ x: (z.minX + z.maxX) / 2, z: (z.minZ + z.maxZ) / 2 }))) =>
  (box: FloorBox): boolean => {
    if (!doors.length) return true;
    const it = { ...box, id: 'it' };
    const walk = floodFromDoors(occ.bounds, [...occ.obstacles, it], doors.slice(0, 1), 0.6);
    return doors.every((d) => walk.at(d.x, d.z)) && walk.beside(it);
  };

/** A piece that is in a room but couldn't be stood anywhere, and the floor it would take. */
export interface Unplaced {
  id: string;
  name: string;
  w: number;
  d: number;
}
export const unplaced = (drawn: DrawnDesign): Unplaced => ({ id: drawn.id, name: drawn.name, w: drawn.w, d: drawn.d });
export const needsRoom = (u: Unplaced): string =>
  `${u.name} doesn’t fit in this room as it is. It needs ${Math.ceil(u.w * 10) / 10} × ${Math.ceil(u.d * 10) / 10} m of free floor.`;

/** The usual piece that one's own takes the place of: nobody needs the old bed beside the new one. */
export const standsInFor = (drawn: Pick<DrawnDesign, 'uses'>): PropKind | null =>
  drawn.uses.some((u) => u.kind === 'lie') ? 'bed' : drawn.uses.some((u) => u.kind === 'sit' && placesOn(u) > 1) ? 'sofa' : null;

// ------------------------------------------------------------------------------------------------------- using it

/** Which of the usual furniture a part of it does the work of. */
function usesAs(u: FurnitureUse): readonly PropKind[] {
  switch (u.kind) {
    case 'sit':
      return placesOn(u) > 1 ? ['sofa', 'bench', 'backless-bench'] : ['chair', 'armchair', 'stool'];
    case 'lie':
      return ['bed'];
    case 'work':
      return ['desk', 'table'];
    case 'store':
      return ['wardrobe', 'bookcase'];
    case 'wash':
      return ['sink', 'vanity'];
    case 'surface':
      return ['table'];
    default:
      return [];
  }
}
type Asked = Pick<PlacedProp, 'kind' | 'design'>;
/** The parts of a piece that do what one of these kinds of furniture does. */
export const usesFor = (p: Asked, kinds: readonly PropKind[]): readonly FurnitureUse[] =>
  p.design ? p.design.uses.filter((u) => usesAs(u).some((k) => kinds.includes(k))) : [];
export const servesAs = (p: Asked, kinds: readonly PropKind[]): boolean => kinds.includes(p.kind) || usesFor(p, kinds).length > 0;
export const kindOfUse = (u: FurnitureUse): PropKind => usesAs(u)[0] ?? 'design';

/** How high one sits or lies at a point on it, if that is where one would. */
export function restHeightAt(p: PlacedProp, x: number, z: number): { y: number; off: number } | null {
  let best: { y: number; off: number } | null = null;
  for (const u of p.design?.uses ?? []) {
    if (u.kind !== 'sit' && u.kind !== 'lie') continue;
    const at = offPiece(p, x, z);
    const off = Math.hypot(at.x - u.x, at.z - u.z);
    if (off <= Math.max(u.w, u.d) * 0.65 + 0.25 && (!best || off < best.off)) best = { y: u.y, off };
  }
  return best;
}

/** From the edge of a seat to where one sits on it, so that the knees are over the edge. */
const KNEES = 0.24;
/** Where on a seat or mattress one's hips go: towards the front of a deep sofa, not in the middle of it. */
export function hipsOn(u: FurnitureUse): { x: number; z: number } {
  const forward = u.kind === 'sit' ? Math.max(0, ((u.turns ?? 0) % 2 ? u.w : u.d) / 2 - KNEES) : 0;
  const yaw = ((u.turns ?? 0) * Math.PI) / 2;
  return { x: u.x + Math.sin(yaw) * forward, z: u.z + Math.cos(yaw) * forward };
}

/** What can be done at it. `floorY`: where several storeys are one zone. */
export function designStations(p: PlacedProp, roomId: string, prefix = '', floorY?: number): ActivityStation[] {
  const { design } = p;
  if (!design) return [];
  return design.uses.flatMap((u, i): ActivityStation[] => {
    const yaw = ((u.turns ?? 0) * Math.PI) / 2 + (p.spin ?? 0);
    const at = {
      id: `${prefix}${roomId}:${p.id}:${u.kind}:${i}`,
      roomId,
      label: design.name,
      ...onPiece(p, u.x, u.z),
      ...(floorY !== undefined ? { y: floorY } : {}),
      ...(design.fits ? { fits: design.fits } : {}),
      seats: 1,
    };
    const hips = hipsOn(u);
    const rest = { ...onPiece(p, hips.x, hips.z), seatHeightM: u.y, yaw, seats: placesOn(u) };
    if (u.kind === 'sit')
      return [{ ...at, ...rest, kind: 'couch', furnitureType: 'couch', posture: 'sit', radiusM: u.w > 1.1 || u.d > 1.1 ? 1.55 : 1.15 }];
    if (u.kind === 'lie') return [{ ...at, ...rest, kind: 'sleep', furnitureType: 'bed', posture: 'lie', radiusM: 2.15 }];
    // Before it, looking at it.
    const deep = ((u.turns ?? 0) % 2 ? u.w : u.d) / 2 + 0.45;
    const before = {
      ...at,
      x: at.x + Math.sin(yaw) * deep,
      z: at.z + Math.cos(yaw) * deep,
      yaw: yaw + Math.PI,
      posture: 'stand' as const,
      radiusM: 1.3,
    };
    if (u.kind === 'store') return [{ ...before, kind: 'wardrobe', furnitureType: 'console' }];
    if (u.kind === 'wash') return [{ ...before, kind: 'grooming', furnitureType: 'sink' }];
    if (u.kind === 'work')
      return [{ ...before, kind: 'minigame', furnitureType: 'desk', mechanic: 'memory', minigameSpec: minigameForMechanic('memory') }];
    return [];
  });
}

/** Its flat tops, for putting things on. */
export function designSurfaces(p: PlacedProp, floorY = 0): Surface[] {
  const all = p.design?.uses ?? [];
  // A top to work at is both: it is still one top.
  const same = (a: FurnitureUse, b: FurnitureUse) => a.x === b.x && a.y === b.y && a.z === b.z;
  const tops = all.filter((u) => u.kind === 'surface' || (u.kind === 'work' && !all.some((q) => q.kind === 'surface' && same(q, u))));
  return tops.map((u, i) => {
    const round = p.parts.some((q) => q.s === 'cyl' && Math.abs(q.y + q.h - u.y) < 0.02 && q.w > u.w * 0.9 && Math.abs(q.x - u.x) < 0.02);
    const on = (q: PropPart) => {
      const at = rotated(q.x, q.z, -(p.spin ?? 0));
      return q.y >= u.y - 0.012 && q.y < u.y + 0.4 && Math.abs(at.x - u.x) < (q.w + u.w) / 2 - 0.01 && Math.abs(at.z - u.z) < (q.d + u.d) / 2 - 0.01;
    };
    return {
      id: i ? `${p.id}:${i}` : p.id,
      label: p.design!.name,
      ...onPiece(p, u.x, u.z),
      w: u.w,
      d: u.d,
      ...(p.spin ? { turn: (p.spin * 180) / Math.PI } : {}),
      y: floorY + u.y,
      fixed: p.parts.filter(on).map((q) => ({ x: p.x + q.x, z: p.z + q.z, w: q.w, d: q.d })),
      ...(round ? { round: true } : {}),
    };
  });
}

/** Light after dark, as a lamp gives it. */
export const designGlow = (d: PlacedDesign, h: number): { r: number; up: number } | undefined => {
  const lamp = d.uses.find((u) => u.kind === 'light');
  return lamp && { r: 2.4, up: Math.min(1, lamp.y / Math.max(0.1, h)) };
};
