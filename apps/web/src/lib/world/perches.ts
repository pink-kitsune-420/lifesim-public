import { placesOn, type FurnitureUse } from '@lifesim/bundled';
import type { RoomSpotDef } from '@lifesim/engine';
import { facingOf, onPiece } from './facing';
import { hipsOn, kindOfUse, servesAs, usesFor } from './furniture-parts';
import type { PropKind } from './prop-parts';
import type { PlacedProp } from './scene-plan';
import type { ActPlace } from './player-act';
import type { WorldPosture } from './world-controller';

/** Exactly where someone using a spot stands or sits, and which way they face. */
export interface Perch {
  x: number;
  z: number;
  yaw: number;
  posture: WorldPosture;
  /** The furniture they're using: how high its top is, and where to put things on it, square to it from where they stand. */
  on?: {
    kind?: PropKind;
    surface: number;
    reach: { x: number; z: number };
    foot: { x: number; z: number; w: number; d: number };
    turns: number;
    /** The same, to the degree. */ yaw: number;
  };
  /** Number of selectable cushions / sides on a multi-seat sofa, bench, or double bed. */
  seatSlots?: number;
}

export type Side = 'on' | 'front' | 'behind';

/** Which furniture goes with what a spot is for. Earlier entries win. */
const STANDING: readonly [tags: string[], kinds: PropKind[], side: Side][] = [
  [['work'], ['cafe-counter', 'bar-counter', 'shop-counter'], 'behind'],
  [['cook'], ['stove', 'kitchen-unit'], 'front'],
  [['dishes'], ['sink'], 'front'],
  [['fridge', 'pantry'], ['fridge'], 'front'],
  [['groom'], ['vanity', 'sink'], 'front'],
  [['order'], ['cafe-counter', 'bar-counter', 'shop-counter'], 'front'],
  [['books'], ['bookcase'], 'front'],
  [['laundry'], ['washer'], 'front'],
  [['shop', 'clothes', 'groceries'], ['clothes-rack', 'goods-shelf', 'crates', 'wardrobe', 'washer'], 'front'],
  [['workout', 'fitness'], ['treadmill', 'weights', 'mat'], 'on'],
];
const SEATS: readonly PropKind[] = ['chair', 'stool', 'armchair', 'sofa', 'bench', 'backless-bench'];
const BEDS: readonly PropKind[] = ['bed', 'sofa'];

/** Heights of worktops that have something standing over them. */
const WORKTOP: Partial<Record<PropKind, number>> = { stove: 0.94, sink: 0.91, 'kitchen-unit': 0.91, 'cafe-counter': 1, 'bar-counter': 1.05 };

/** Seat cushion, mattress, shower tray, and tub water heights (metres above floor) so sitting/lying never uses backrest height `prop.h`. */
export const SEAT_SURFACE: Partial<Record<PropKind, number>> = {
  chair: 0.48,
  stool: 0.69,
  bench: 0.46,
  'backless-bench': 0.44,
  armchair: 0.47,
  sofa: 0.47,
  bed: 0.5,
  'exam-bed': 0.72,
  toilet: 0.41,
  shower: 0.1,
  bath: 0.14,
  treadmill: 0.175,
  mat: 0.034,
};

/** How far from the furniture people stand. */
const GAP = 0.34;

function beside(p: PlacedProp, side: Side): { x: number; z: number; yaw: number } {
  const facing = facingOf(p);
  // The screen of a treadmill is at its far end.
  if (side === 'on') {
    const forwardOffset = p.kind === 'sofa' || p.kind === 'armchair' ? 0.14 : p.kind === 'toilet' ? 0.06 : p.kind === 'chair' ? 0.05 : 0;
    return {
      x: p.x + Math.sin(facing) * forwardOffset,
      z: p.z + Math.cos(facing) * forwardOffset,
      yaw: p.kind === 'treadmill' ? facing + Math.PI : facing,
    };
  }
  const deep = (p.turns % 2 ? p.w : p.d) / 2 + GAP;
  const out = side === 'front' ? 1 : -1;
  // In front you face the furniture; behind a counter you face the customers.
  return { x: p.x + Math.sin(facing) * deep * out, z: p.z + Math.cos(facing) * deep * out, yaw: side === 'front' ? facing + Math.PI : facing };
}

type Point = { x: number; z: number };

export interface ActPerchOptions {
  target?: Point;
  slotIndex?: number;
  nudge?: { x: number; z: number; yawRad: number };
}

/** Quarter turns that come closest to a direction, counted on a piece that may itself stand askew. */
const squareTo = (p: PlacedProp, yaw: number): number => ((Math.round((yaw - (p.spin ?? 0)) / (Math.PI / 2)) % 4) + 4) % 4;

/** The furniture somebody is at, as what they do there needs it. */
function onIt(p: PlacedProp, use: FurnitureUse | undefined, turns: number): NonNullable<Perch['on']> {
  return {
    kind: use ? kindOfUse(use) : p.kind,
    surface: use ? p.y + use.y : (WORKTOP[p.kind] ?? SEAT_SURFACE[p.kind] ?? p.y + p.h),
    reach: { x: 0, z: 0 },
    foot: use?.kind === 'lie' ? { ...onPiece(p, use.x, use.z), w: use.w, d: use.d } : { x: p.x, z: p.z, w: p.w, d: p.d },
    turns,
    yaw: (turns * Math.PI) / 2 + (p.spin ?? 0),
  };
}

/** The free place at any of this furniture that is closest to `target` (or `at`). */
function nearest(kinds: readonly PropKind[], side: Side, at: Point, props: readonly PlacedProp[], taken: readonly Point[], slotIndex?: number) {
  const candidates = props
    .filter((p) => servesAs(p, kinds) && !p.wall)
    .map((prop) => {
      const uses = usesFor(prop, kinds);
      // On somebody's own design: where its seats and mattresses really are.
      if (uses.length) {
        const slots = uses.flatMap((u) => {
          const yaw = ((u.turns ?? 0) * Math.PI) / 2 + (prop.spin ?? 0);
          const wide = (u.turns ?? 0) % 2 ? u.d : u.w;
          const deep = ((u.turns ?? 0) % 2 ? u.w : u.d) / 2 + GAP;
          const n = side === 'on' ? placesOn(u) : Math.max(1, Math.floor(wide / 0.72));
          const out = side === 'on' ? 0 : side === 'front' ? deep : -deep;
          const mid = side === 'on' ? hipsOn(u) : u;
          const from = onPiece(prop, mid.x, mid.z);
          return Array.from({ length: n }, (_, i) => {
            const k = ((i + 0.5) / n - 0.5) * wide;
            return {
              x: from.x + Math.sin(yaw) * out + Math.cos(yaw) * k,
              z: from.z + Math.cos(yaw) * out - Math.sin(yaw) * k,
              yaw: side === 'front' ? yaw + Math.PI : yaw,
              prop,
              use: u,
              seatSlots: n,
            };
          });
        });
        return { prop, slots, dist: Math.hypot(prop.x - at.x, prop.z - at.z) };
      }
      const base = beside(prop, side);
      const along = prop.turns % 2 ? prop.d : prop.w;
      const n = side === 'on' && prop.kind !== 'sofa' && prop.kind !== 'bench' && prop.kind !== 'bed' ? 1 : Math.max(1, Math.floor(along / 0.72));
      const slots = Array.from({ length: n }, (_, i) => {
        const k = ((i + 0.5) / n - 0.5) * along;
        const across = facingOf(prop) + Math.PI / 2;
        return {
          x: base.x + Math.sin(across) * k,
          z: base.z + Math.cos(across) * k,
          yaw: base.yaw,
          prop,
          use: undefined as FurnitureUse | undefined,
          seatSlots: n,
        };
      });
      return { prop, slots, dist: Math.hypot(prop.x - at.x, prop.z - at.z) };
    })
    .sort((a, b) => a.dist - b.dist);

  for (const entry of candidates) {
    if (slotIndex !== undefined && entry.slots.length > 0) {
      const chosen = entry.slots[((slotIndex % entry.slots.length) + entry.slots.length) % entry.slots.length]!;
      return chosen;
    }
    const free = entry.slots
      .filter((p) => !taken.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 0.45))
      .sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0];
    if (free) return free;
  }
  return undefined;
}

/** Where the player does something hands-on: at its furniture, or in the clearest bit of floor. */
export function actPerch(
  place: ActPlace,
  at: Point,
  props: readonly PlacedProp[],
  taken: readonly Point[],
  clamp: (x: number, z: number) => Point,
  outdoors = false,
  opts?: ActPerchOptions,
): Perch {
  const { posture, side } = place;
  const pickAt = opts?.target ?? at;
  const nudge = opts?.nudge;
  // When an explicit furniture target was clicked, search ALL matching kinds together so a chair never jumps to a sofa!
  const groups: (readonly PropKind[])[] = opts?.target ? [place.kinds] : place.kinds.map((k) => [k]);
  for (const kinds of groups) {
    const spot = nearest(kinds, side, pickAt, props, taken, opts?.slotIndex);
    if (!spot) continue;
    const { prop } = spot;
    let yaw = spot.yaw;
    // Smart inward facing: chairs and stools beside a dining table or desk face the table/desk cleanly.
    if (side === 'on' && (prop.kind === 'chair' || prop.kind === 'stool')) {
      const nearTable = props
        .filter((p) => (p.kind === 'table' || p.kind === 'long-table' || p.kind === 'desk' || p.kind === 'island') && !p.wall)
        .map((p) => ({ p, d: Math.hypot(p.x - spot.x, p.z - spot.z) }))
        .filter((e) => e.d > 0.15 && e.d <= 1.25)
        .sort((a, b) => a.d - b.d)[0];
      if (nearTable) yaw = Math.atan2(nearTable.p.x - spot.x, nearTable.p.z - spot.z);
    }
    const nYaw = nudge?.yawRad ?? 0;
    const nx = nudge ? Math.cos(yaw) * nudge.x + Math.sin(yaw) * nudge.z : 0;
    const nz = nudge ? -Math.sin(yaw) * nudge.x + Math.cos(yaw) * nudge.z : 0;
    const pos = side === 'on' ? { x: spot.x + nx, z: spot.z + nz } : clamp(spot.x + nx, spot.z + nz);
    const on = onIt(prop, spot.use, squareTo(prop, yaw));
    if (side === 'on') {
      return {
        x: pos.x,
        z: pos.z,
        yaw: (place.sideways && prop.kind === 'mat' ? Math.PI / 2 : yaw) + nYaw,
        posture,
        on,
        seatSlots: spot.seatSlots,
      };
    }
    // Stand gently side-on toward the viewer while still clearly facing the appliance/station.
    const lean = [0.18, -0.18].sort((a, b) => Math.cos(yaw + b) + Math.sin(yaw + b) * 0.1 - Math.cos(yaw + a) - Math.sin(yaw + a) * 0.1)[0]!;
    on.reach = {
      x: Math.sign(lean) * Math.min(0.3, Math.max(0.08, (prop.turns % 2 ? prop.d : prop.w) / 2 - 0.19)),
      z: GAP + Math.min(0.26, prop.d / 2),
    };
    return { x: pos.x, z: pos.z, yaw: yaw + lean + nYaw, posture, on };
  }
  const yaw = place.sideways ? Math.PI / 2 : 0;
  if (outdoors) return { x: at.x, z: at.z, yaw, posture: 'stand' };
  // The point with the most room around it, not too far away.
  let best = { ...clamp(at.x, at.z), room: -Infinity };
  for (let dx = -3; dx <= 3; dx += 0.5)
    for (let dz = -3; dz <= 3; dz += 0.5) {
      const p = clamp(at.x + dx, at.z + dz);
      const gap = Math.min(
        1.3,
        ...props
          .filter((q) => !q.wall && q.h > 0.1 && q.y < 1.8)
          .map((q) => Math.hypot(Math.max(0, Math.abs(p.x - q.x) - q.w / 2), Math.max(0, Math.abs(p.z - q.z) - q.d / 2))),
        ...taken.map((q) => Math.hypot(p.x - q.x, p.z - q.z) - 0.2),
        // Walls count too: they push the point back in.
        ...([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([wx, wz]) => { const c = clamp(p.x + wx * 1.1, p.z + wz * 1.1); return Math.hypot(c.x - p.x, c.z - p.z) + 0.2; }), // prettier-ignore
      );
      const room = gap - Math.hypot(dx, dz) * 0.12;
      if (room > best.room) best = { ...p, room };
    }
  return { x: best.x, z: best.z, yaw, posture: 'stand' };
}

/**
 * Put someone at the furniture their spot stands for: on the sofa rather than beside it, behind the counter rather
 * than in it. Falls back to the spot itself. `taken` are places already occupied.
 */
export function perchFor(
  spot: RoomSpotDef | undefined,
  at: { x: number; z: number },
  props: readonly PlacedProp[],
  taken: readonly { x: number; z: number }[],
  clamp: (x: number, z: number) => { x: number; z: number },
): Perch {
  const posture: WorldPosture = spot?.posture === 'sit' ? 'sit' : spot?.posture === 'lie' ? 'lie' : 'stand';
  const free = (p: { x: number; z: number }) => !taken.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 0.45);
  if (posture === 'sit') {
    const seat = nearest(SEATS, 'on', at, props, taken);
    if (seat) {
      return {
        x: seat.x,
        z: seat.z,
        yaw: seat.yaw,
        posture,
        on: onIt(seat.prop, seat.use, squareTo(seat.prop, seat.yaw)),
      };
    }
    return { ...clamp(at.x, at.z), yaw: 0, posture: spot?.tags?.includes('workout') ? 'sit' : 'stand' };
  }
  if (posture === 'lie') {
    const bed = nearest(BEDS, 'on', at, props, taken);
    if (bed) {
      return {
        x: bed.x,
        z: bed.z,
        yaw: bed.yaw,
        posture,
        on: onIt(bed.prop, bed.use, squareTo(bed.prop, bed.yaw)),
      };
    }
  }
  for (const [tags, kinds, side] of STANDING) {
    if (!tags.some((t) => spot?.tags?.includes(t))) continue;
    const place = nearest(kinds, side, at, props, taken);
    if (!place) continue;
    const safe = side === 'on' ? place : clamp(place.x, place.z);
    return { x: safe.x, z: safe.z, yaw: place.yaw, posture: 'stand' };
  }
  for (let i = 0; i < 6; i++) {
    const p = clamp(at.x + 0.42 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.7, at.z);
    if (free(p)) return { ...p, yaw: 0, posture: posture === 'lie' ? 'lie' : 'stand' };
  }
  return { ...clamp(at.x, at.z), yaw: 0, posture };
}
