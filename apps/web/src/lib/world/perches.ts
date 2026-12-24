import type { RoomSpotDef } from '@lifesim/engine';
import type { PropKind } from './prop-parts';
import type { PlacedProp } from './scene-plan';
import type { WorldPosture } from './world-controller';

/** Exactly where someone using a spot stands or sits, and which way they face. */
export interface Perch {
  x: number;
  z: number;
  yaw: number;
  posture: WorldPosture;
}

type Side = 'on' | 'front' | 'behind';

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
const SEATS: readonly PropKind[] = ['chair', 'stool', 'armchair', 'sofa', 'bench'];
const BEDS: readonly PropKind[] = ['bed', 'sofa'];

/** How far from the furniture people stand. */
const GAP = 0.34;

function beside(p: PlacedProp, side: Side): { x: number; z: number; yaw: number } {
  const facing = (p.turns * Math.PI) / 2;
  if (side === 'on') return { x: p.x, z: p.z, yaw: facing };
  const deep = (p.turns % 2 ? p.w : p.d) / 2 + GAP;
  const out = side === 'front' ? 1 : -1;
  // In front you face the furniture; behind a counter you face the customers.
  return { x: p.x + Math.sin(facing) * deep * out, z: p.z + Math.cos(facing) * deep * out, yaw: side === 'front' ? facing + Math.PI : facing };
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
  const nearest = (kinds: readonly PropKind[], side: Side) => {
    const options = props
      .filter((p) => kinds.includes(p.kind) && !p.wall)
      .flatMap((p) => {
        const base = beside(p, side);
        // Room for more than one along a counter, a sofa or a bed.
        const along = p.turns % 2 ? p.d : p.w;
        const n = side === 'on' && p.kind !== 'sofa' && p.kind !== 'bench' && p.kind !== 'bed' ? 1 : Math.max(1, Math.floor(along / 0.75));
        return Array.from({ length: n }, (_, i) => {
          const k = ((i + 0.5) / n - 0.5) * along;
          const across = (p.turns * Math.PI) / 2 + Math.PI / 2;
          return { x: base.x + Math.sin(across) * k, z: base.z + Math.cos(across) * k, yaw: base.yaw };
        });
      })
      .filter(free)
      .sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
    return options[0];
  };
  if (posture === 'sit') {
    const seat = nearest(SEATS, 'on');
    if (seat) return { ...seat, posture };
    return { ...clamp(at.x, at.z), yaw: 0, posture: spot?.tags?.includes('workout') ? 'sit' : 'stand' };
  }
  if (posture === 'lie') {
    const bed = nearest(BEDS, 'on');
    if (bed) return { ...bed, posture };
  }
  for (const [tags, kinds, side] of STANDING) {
    if (!tags.some((t) => spot?.tags?.includes(t))) continue;
    const place = nearest(kinds, side);
    if (!place) continue;
    const safe = side === 'on' ? place : clamp(place.x, place.z);
    return { ...safe, yaw: place.yaw, posture: 'stand' };
  }
  for (let i = 0; i < 6; i++) {
    const p = clamp(at.x + 0.42 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.7, at.z);
    if (free(p)) return { ...p, yaw: 0, posture: posture === 'lie' ? 'lie' : 'stand' };
  }
  return { ...clamp(at.x, at.z), yaw: 0, posture };
}
