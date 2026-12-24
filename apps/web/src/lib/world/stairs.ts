import type { StairSide } from '@lifesim/bundled';
import { DEFAULT_PROP_COLORS, shade, type PropColors, type PropPart } from './prop-parts';
import type { WorldAABB } from './world-interfaces';

// Flights of stairs. A room keeps its own shape; the stairs take a strip along one side of it. They always run front to
// back: the foot is toward the front of the lower room, and they come out toward the back of the one above.

/** From one floor to the next. */
export const STOREY = 2.8;
/** How much wider a room is for a flight. */
export const STRIP = 1.2;
const WIDE = 0.98;
/** Clear floor at either end of a flight. */
export const LANDING = 1.05;
const STEPS = 13;
const RAIL = 0.9;

export interface Flight {
  portalId: string;
  to: string;
  /** Whether it goes up from this room, or down. */
  up: boolean;
  side: StairSide;
  x: number;
  w: number;
  /** Where the steps begin at the bottom, and end at the top. */
  zFoot: number;
  zTop: number;
}

/** How long a flight between two rooms is on the floor: the shallower of them decides. */
export const runBetween = (depthA: number, depthB: number): number => Math.min(3.4, Math.min(depthA, depthB) - LANDING);

/** Put a flight along one side of a room. `room` is the room without it. */
export function flightIn(room: WorldAABB, side: StairSide, up: boolean, run: number, portalId: string, to: string): Flight {
  const x = side === 'left' ? room.minX - STRIP / 2 : room.maxX + STRIP / 2;
  const zFoot = up ? room.maxZ - LANDING : room.minZ + LANDING + run;
  return { portalId, to, up, side, x, w: WIDE, zFoot, zTop: zFoot - run };
}

/** How far up a flight a spot is, 0 at the foot and 1 at the top, or null when it is off to the side of it. */
export function progress(f: Flight, x: number, z: number): number | null {
  if (Math.abs(x - f.x) > STRIP / 2 + 0.02) return null;
  const t = (f.zFoot - z) / (f.zFoot - f.zTop);
  return t < 0 || t > 1 ? null : t;
}
/** Where on a flight a share of the way up is. */
export const along = (f: Flight, t: number): { x: number; z: number } => ({ x: f.x, z: f.zFoot + (f.zTop - f.zFoot) * t });

/** How high the floor of a room is at a spot, with its stairs. */
export function floorIn(flights: readonly Flight[], x: number, z: number): number {
  for (const f of flights) {
    const t = progress(f, x, z);
    if (t !== null) return (f.up ? t : t - 1) * STOREY;
  }
  return 0;
}

/** The end of a flight in this room: where you step on and off it. */
export const mouthOf = (f: Flight): { x: number; z: number } => ({ x: f.x, z: f.up ? f.zFoot + 0.42 : f.zTop - 0.42 });
/** The floor in front of that, on the room's own side. */
export const approachOf = (f: Flight): { x: number; z: number } => ({ x: f.x + (f.side === 'left' ? 1 : -1) * (STRIP / 2 + 0.6), z: mouthOf(f).z });

/** Where one storey lies as seen from the other: the flight they share is in one place. */
export const shiftBetween = (here: Flight, there: Flight): { x: number; y: number; z: number } => ({
  x: here.x - there.x,
  y: here.up ? STOREY : -STOREY,
  z: here.zFoot - there.zFoot,
});

/** What keeps feet from the sides of a flight. */
export function guardsOf(f: Flight, room: WorldAABB): WorldAABB[] {
  const x = f.side === 'left' ? f.x + STRIP / 2 : f.x - STRIP / 2;
  // On the way up the back of the strip is under the stairs. Upstairs the far end is the drop.
  const [minZ, maxZ] = f.up ? [room.minZ, f.zFoot - 0.2] : [f.zTop + 0.2, room.maxZ];
  const rail = { minX: x - 0.04, maxX: x + 0.04, minZ, maxZ, heightM: RAIL };
  const strip = { minX: f.x - STRIP / 2, maxX: f.x + STRIP / 2, heightM: RAIL };
  const end = f.up ? { ...strip, minZ: room.minZ, maxZ: f.zTop } : { ...strip, minZ: f.zFoot, maxZ: room.maxZ };
  return end.maxZ - end.minZ > 0.02 ? [rail, end] : [rail];
}

export interface StairPiece {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  /** Top of the tread, for whoever stands on it. Railings have none. */
  tread?: number;
  /** Below the floor of this room: only seen through the opening. */
  sunk?: boolean;
  h: number;
  parts: PropPart[];
}

const built = new WeakMap<Flight, { key: string; pieces: StairPiece[] }>();

/** The steps and railings of a flight, piece by piece so that a figure can stand between them. */
export function stairPieces(f: Flight, colors: PropColors = DEFAULT_PROP_COLORS, stone = false): StairPiece[] {
  const key = `${colors.wood}${colors.woodDark}${stone}`;
  const had = built.get(f);
  if (had?.key === key) return had.pieces;
  const [tread, riser, post] = stone ? ['#aaa398', '#8d867b', '#5b554d'] : [colors.wood, shade(colors.wood, -0.2), colors.woodDark];
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string): PropPart => ({ s: 'box', x, y, z, w, h, d, c });
  const deep = (f.zFoot - f.zTop) / STEPS;
  const rise = STOREY / STEPS;
  const base = f.up ? 0 : -STOREY;
  const inner = f.side === 'left' ? 1 : -1;
  const pieces: StairPiece[] = [];
  for (let i = 0; i < STEPS; i++) {
    const top = base + (i + 1) * rise;
    const z = f.zFoot - (i + 0.5) * deep;
    const under = top - rise - base;
    const parts = [
      ...(under > 0 ? [box(0, base, 0, f.w, under, deep, shade(riser, -0.12))] : []),
      box(0, top - rise, 0, f.w, rise - 0.05, deep, riser),
      box(0, top - 0.05, 0.02, f.w + 0.04, 0.05, deep + 0.04, tread),
    ];
    // A banister on the open side, as long as it is in the room.
    if (f.up && top < STOREY - 0.3) {
      if (i % 2 === 0) parts.push(box(inner * (f.w / 2 - 0.04), top, 0, 0.045, RAIL, 0.045, post));
      parts.push(box(inner * (f.w / 2 - 0.04), top + RAIL - 0.02, 0, 0.07, rise + 0.03, deep, shade(post, 0.08)));
    }
    pieces.push({ id: `step:${f.portalId}:${i}`, x: f.x, z, w: f.w, d: deep, tread: top, sunk: !f.up, h: Math.max(0, top), parts });
  }
  if (!f.up) {
    // Round the opening above.
    const long = f.zFoot - f.zTop;
    const n = Math.max(3, Math.round(long / 0.42));
    const side: PropPart[] = [
      box(0, RAIL - 0.06, 0, 0.07, 0.07, long + 0.06, shade(post, 0.08)),
      box(0, 0, 0, 0.07, 0.07, long, post),
      ...Array.from({ length: n + 1 }, (_, k) => box(0, 0, (k / n - 0.5) * long, 0.045, RAIL - 0.04, 0.045, post)),
    ];
    pieces.push({ id: `rail:${f.portalId}`, x: f.x + inner * (STRIP / 2 - 0.05), z: (f.zFoot + f.zTop) / 2, w: 0.08, d: long, h: RAIL, parts: side });
    const end: PropPart[] = [
      box(0, RAIL - 0.06, 0, STRIP, 0.07, 0.07, shade(post, 0.08)),
      box(0, 0, 0, STRIP, 0.07, 0.07, post),
      ...[-0.34, 0, 0.34].map((x) => box(x, 0, 0, 0.045, RAIL - 0.04, 0.045, post)),
    ];
    pieces.push({ id: `end:${f.portalId}`, x: f.x, z: f.zFoot + 0.05, w: STRIP, d: 0.08, h: RAIL, parts: end });
  }
  built.set(f, { key, pieces });
  return pieces;
}

/** The hole in the floor over a flight down. */
export const openingOf = (f: Flight): WorldAABB => ({ minX: f.x - STRIP / 2 + 0.02, maxX: f.x + STRIP / 2 - 0.02, minZ: f.zTop, maxZ: f.zFoot });
