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
  /** What it is built of: the same from above and below. */
  look?: { colors: PropColors; stone: boolean };
  /** Where the steps begin at the bottom, and end at the top. */
  zFoot: number;
  zTop: number;
  /** Optional floor-to-floor height for scaled buildings (defaults to `STOREY`). */
  storeyH?: number;
  /** Optional target riser height in metres (determines step count when scaled). */
  riserM?: number;
  /** Render and treat as a walkable inclined ramp for quadruped/mixed-species access. */
  ramp?: boolean;
}

/** Floor-to-floor height of a flight (exact legacy `STOREY` when unset). */
export const flightStorey = (f: Flight): number => f.storeyH ?? STOREY;

/** How long a flight between two rooms is on the floor: the shallower of them decides. */
export const runBetween = (depthA: number, depthB: number): number => Math.min(3.4, Math.min(depthA, depthB) - LANDING);

/** Put a flight along one side of a room. `room` is the room without it. */
export function flightIn(
  room: WorldAABB,
  side: StairSide,
  up: boolean,
  run: number,
  portalId: string,
  to: string,
  opts?: { storeyH?: number; riserM?: number; ramp?: boolean },
): Flight {
  const x = side === 'left' ? room.minX - STRIP / 2 : room.maxX + STRIP / 2;
  const zFoot = up ? room.maxZ - LANDING : room.minZ + LANDING + run;
  return {
    portalId,
    to,
    up,
    side,
    x,
    w: WIDE,
    zFoot,
    zTop: zFoot - run,
    ...(opts?.storeyH !== undefined ? { storeyH: opts.storeyH } : {}),
    ...(opts?.riserM !== undefined ? { riserM: opts.riserM } : {}),
    ...(opts?.ramp ? { ramp: true } : {}),
  };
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
    if (t !== null) return (f.up ? t : t - 1) * flightStorey(f);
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
  y: here.up ? flightStorey(here) : -flightStorey(here),
  z: here.zFoot - there.zFoot,
});

/** What keeps feet from the sides of a flight. */
export function guardsOf(f: Flight, room: WorldAABB): WorldAABB[] {
  const x = f.side === 'left' ? f.x + STRIP / 2 : f.x - STRIP / 2;
  const railH = f.storeyH !== undefined ? RAIL * (f.storeyH / STOREY) : RAIL;
  // On the way up the back of the strip is under the stairs. Upstairs the far end is the drop.
  const [minZ, maxZ] = f.up ? [room.minZ, f.zFoot - 0.2] : [f.zTop + 0.2, room.maxZ];
  const rail = { minX: x - 0.04, maxX: x + 0.04, minZ, maxZ, heightM: railH };
  const strip = { minX: f.x - STRIP / 2, maxX: f.x + STRIP / 2, heightM: railH };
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

const built = new WeakMap<Flight, StairPiece[]>();

/** The steps and railings of a flight, piece by piece so that a figure can stand between them. */
export function stairPieces(f: Flight): StairPiece[] {
  const had = built.get(f);
  if (had) return had;
  const { colors, stone } = f.look ?? { colors: DEFAULT_PROP_COLORS, stone: false };
  const [tread, riser, post] = stone ? ['#aaa398', '#8d867b', '#5b554d'] : [colors.wood, shade(colors.wood, -0.2), colors.woodDark];
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string): PropPart => ({ s: 'box', x, y, z, w, h, d, c });
  const storeyH = flightStorey(f);
  const steps = f.ramp ? 16 : f.riserM ? Math.max(8, Math.round(storeyH / f.riserM)) : STEPS;
  const railH = f.storeyH !== undefined ? RAIL * (storeyH / STOREY) : RAIL;
  const deep = (f.zFoot - f.zTop) / steps;
  const rise = storeyH / steps;
  const base = f.up ? 0 : -storeyH;
  const inner = f.side === 'left' ? 1 : -1;
  const pieces: StairPiece[] = [];
  for (let i = 0; i < steps; i++) {
    const top = base + (i + 1) * rise;
    const z = f.zFoot - (i + 0.5) * deep;
    const under = top - rise - base;
    const parts = f.ramp
      ? [
          ...(under > 0 ? [box(0, base, 0, f.w, under, deep + 0.02, shade(riser, -0.14))] : []),
          box(0, top - rise, 0, f.w, rise + 0.01, deep + 0.04, tread),
          // Raised safety curb along both edges and subtle grip cleat every other plank.
          ...(i % 2 === 0 ? [box(0, top, 0, f.w - 0.14, 0.018, 0.04, post)] : []),
          box(inner * (f.w / 2 - 0.04), top, 0, 0.07, 0.09, deep + 0.04, post),
          box(-inner * (f.w / 2 - 0.04), top, 0, 0.07, 0.09, deep + 0.04, post),
        ]
      : [
          ...(under > 0 ? [box(0, base, 0, f.w, under, deep, shade(riser, -0.12))] : []),
          box(0, top - rise, 0, f.w, rise - 0.05, deep, riser),
          box(0, top - 0.05, 0.02, f.w + 0.04, 0.05, deep + 0.04, tread),
        ];
    // A banister on the open side, as long as it is in the room.
    if (f.up && top < storeyH - 0.3) {
      if (i % 2 === 0) parts.push(box(inner * (f.w / 2 - 0.04), top, 0, 0.045, railH, 0.045, post));
      // In short lengths, so that it runs up as a line and not as blocks.
      for (const k of [0, 1, 2])
        parts.push(
          box(
            inner * (f.w / 2 - 0.04),
            top + railH - 0.04 + (k * rise) / 3,
            (1 / 3 - k / 3) * deep,
            0.06,
            rise / 3 + 0.05,
            deep / 3,
            shade(post, 0.08),
          ),
        );
    }
    pieces.push({ id: `step:${f.portalId}:${i}`, x: f.x, z, w: f.w, d: deep, tread: top, sunk: !f.up, h: Math.max(0, top), parts });
  }
  if (!f.up) {
    // Round the opening above.
    const long = f.zFoot - f.zTop;
    const n = Math.max(3, Math.round(long / 0.42));
    const side: PropPart[] = [
      box(0, railH - 0.06, 0, 0.07, 0.07, long + 0.06, shade(post, 0.08)),
      box(0, 0, 0, 0.07, 0.07, long, post),
      ...Array.from({ length: n + 1 }, (_, k) => box(0, 0, (k / n - 0.5) * long, 0.045, railH - 0.04, 0.045, post)),
    ];
    pieces.push({
      id: `rail:${f.portalId}`,
      x: f.x + inner * (STRIP / 2 - 0.05),
      z: (f.zFoot + f.zTop) / 2,
      w: 0.08,
      d: long,
      h: railH,
      parts: side,
    });
    const end: PropPart[] = [
      box(0, railH - 0.06, 0, STRIP, 0.07, 0.07, shade(post, 0.08)),
      box(0, 0, 0, STRIP, 0.07, 0.07, post),
      ...[-0.34, 0, 0.34].map((x) => box(x, 0, 0, 0.045, railH - 0.04, 0.045, post)),
    ];
    pieces.push({ id: `end:${f.portalId}`, x: f.x, z: f.zFoot + 0.05, w: STRIP, d: 0.08, h: railH, parts: end });
  }
  built.set(f, pieces);
  return pieces;
}

/** A floor or ceiling round the openings in it, as rectangles. */
export function around(room: WorldAABB, holes: readonly WorldAABB[]): WorldAABB[] {
  let rects: WorldAABB[] = [{ minX: room.minX, maxX: room.maxX, minZ: room.minZ, maxZ: room.maxZ }];
  for (const h of holes)
    rects = rects
      .flatMap((r) => {
        const [z0, z1] = [Math.max(r.minZ, h.minZ), Math.min(r.maxZ, h.maxZ)];
        if (z0 >= z1 || h.minX >= r.maxX || h.maxX <= r.minX) return [r];
        return [
          { ...r, maxZ: z0 },
          { ...r, minZ: z1 },
          { ...r, minZ: z0, maxZ: z1, maxX: h.minX },
          { ...r, minZ: z0, maxZ: z1, minX: h.maxX },
        ];
      })
      .filter((r) => r.maxX - r.minX > 1e-3 && r.maxZ - r.minZ > 1e-3);
  return rects;
}

/** The hole in the floor over a flight down, or in the ceiling over one up. */
export const openingOf = (f: Flight): WorldAABB => ({ minX: f.x - STRIP / 2 + 0.02, maxX: f.x + STRIP / 2 - 0.02, minZ: f.zTop, maxZ: f.zFoot });

export const smooth = (k: number): number => {
  const t = Math.max(0, Math.min(1, k));
  return t * t * (3 - 2 * t);
};

/**
 * How the storey at the other end of a flight shows from here. `lit`: 0 well away from the stairs, 1 on them. `over`:
 * how far the picture has moved on to it, 0 in this room and 1 in that one. `t` as in `progress`.
 */
export function otherStorey(flight: Flight, mouth: { x: number; z: number }, at: { x: number; z: number }): { lit: number; over: number; t: number } {
  const t = progress(flight, at.x, at.z);
  if (t !== null) return { lit: 1, over: smooth(flight.up ? t : 1 - t), t };
  const gap = Math.hypot(at.x - mouth.x, at.z - mouth.z);
  return { lit: smooth(1 - (gap - 0.4) / 1.5), over: 0, t: flight.up ? 0 : 1 };
}

/** Both rooms a flight joins, for a camera that follows someone from one to the other. */
export function spanOf(
  here: WorldAABB,
  beyond: { zone: { bounds: WorldAABB }; at: { x: number; y: number; z: number }; over: number },
): WorldAABB & { floorY: number; ceilingY: number; middle: { x: number; z: number } } {
  const { at, over } = beyond;
  const b = beyond.zone.bounds;
  const mix = (a: number, c: number) => a + (c - a) * over;
  return {
    minX: Math.min(here.minX, b.minX + at.x),
    maxX: Math.max(here.maxX, b.maxX + at.x),
    minZ: Math.min(here.minZ, b.minZ + at.z),
    maxZ: Math.max(here.maxZ, b.maxZ + at.z),
    floorY: Math.min(0, at.y),
    ceilingY: Math.max(0, at.y) + (beyond.zone.bounds.heightM ?? 3.1),
    middle: { x: mix((here.minX + here.maxX) / 2, (b.minX + b.maxX) / 2 + at.x), z: mix((here.minZ + here.maxZ) / 2, (b.minZ + b.maxZ) / 2 + at.z) },
  };
}
