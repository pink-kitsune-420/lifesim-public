import { gameOfItem, onTop, type GroundPile, type Surface } from '@lifesim/bundled';
import type { ActivityStation } from './activity-stations';
import { rotated } from './facing';
import { designSurfaces, servesAs } from './furniture-parts';
import type { PropKind } from './prop-parts';
import type { PlacedProp, ScenePlan } from './scene-plan';
import type { InteriorZone } from './world-controller';

/** Furniture with a flat top things can be put on: what it's called, and how high the top is. */
const TOPS: Partial<Record<PropKind, [label: string, y: number]>> = {
  table: ['Table', 0.755],
  'long-table': ['Dining table', 0.75],
  'side-table': ['Side table', 0.56],
  'coffee-table': ['Coffee table', 0.42],
  'card-table': ['Card table', 0.762],
  desk: ['Desk', 0.75],
  nightstand: ['Bedside table', 0.5],
  cabinet: ['Cabinet', 1.3],
  'kitchen-unit': ['Worktop', 0.91],
  island: ['Kitchen island', 0.92],
  vanity: ['Vanity', 0.83],
  washer: ['Washing machine', 0.92],
  'cafe-counter': ['Counter', 1.02],
  'shop-counter': ['Counter', 1.02],
  'bar-counter': ['Bar', 1.02],
};

const known = new WeakMap<ScenePlan, Surface[]>();

/** Every flat top in a room. What is built onto one (a coffee machine, a basin) keeps its own space. */
export function surfacesOf(plan: ScenePlan | null): Surface[] {
  if (!plan) return [];
  let list = known.get(plan);
  if (!list) {
    list = plan.props.flatMap((p) => {
      if (p.design) return designSurfaces(p);
      const top = !p.wall && p.y === 0 && TOPS[p.kind];
      if (!top) return [];
      const label = p.kind === 'desk' && plan.props.some((q) => q.kind === 'stove') ? 'Kitchen table' : top[0];
      const y = top[1];
      const fixed = p.parts.filter((q) => q.y >= y - 0.012).map((q) => ({ x: p.x + q.x, z: p.z + q.z, w: q.w, d: q.d }));
      return [
        {
          id: p.id,
          label,
          x: p.x,
          z: p.z,
          w: p.w,
          d: p.d,
          ...(p.spin ? { turn: (p.spin * 180) / Math.PI } : {}),
          y,
          fixed,
          ...(p.kind === 'table' ? { round: true } : {}),
        },
      ];
    });
    known.set(plan, list);
  }
  return list;
}

/** The top under a point within an arbitrary list of surfaces. */
export const surfaceAtList = (surfaces: readonly Surface[], x: number, z: number): Surface | null => surfaces.find((s) => onTop(s, x, z)) ?? null;

/** The top under a point, if there is (still) furniture there. */
export const surfaceAt = (plan: ScenePlan | null, x: number, z: number): Surface | null => surfaceAtList(surfacesOf(plan), x, z);

/** How far someone at (x, z) is from the edge of it. */
export const reachTo = (s: { x: number; z: number; w: number; d: number; turn?: number }, x: number, z: number) => {
  const at = rotated(x - s.x, z - s.z, (-(s.turn ?? 0) * Math.PI) / 180);
  return Math.hypot(Math.max(0, Math.abs(at.x) - s.w / 2), Math.max(0, Math.abs(at.z) - s.d / 2));
};

const SEATS: readonly PropKind[] = ['chair', 'stool', 'armchair', 'sofa'];

/** Where to play from: a seat drawn up to the table, or else standing at its clearest side. */
function placeAt(zone: InteriorZone, props: readonly PlacedProp[], s: Surface, at: { x: number; z: number }) {
  const far = (p: { x: number; z: number }) => Math.hypot(p.x - at.x, p.z - at.z);
  const seat = props.filter((p) => servesAs(p, SEATS) && reachTo(s, p.x, p.z) <= 0.5).sort((a, b) => far(a) - far(b))[0];
  const facing = (p: { x: number; z: number }) => Math.atan2(at.x - p.x, at.z - p.z);
  if (seat) return { x: seat.x, z: seat.z, yaw: facing(seat), posture: 'sit' as const };
  const sides = [
    { x: at.x, z: s.z + s.d / 2 + 0.38 },
    { x: at.x, z: s.z - s.d / 2 - 0.38 },
    { x: s.x + s.w / 2 + 0.38, z: at.z },
    { x: s.x - s.w / 2 - 0.38, z: at.z },
  ].map((p) => ({ want: p, got: zone.clampPosition(p.x, p.z) }));
  const off = (q: (typeof sides)[number]) => Math.hypot(q.want.x - q.got.x, q.want.z - q.got.z) * 4 + far(q.got);
  const best = sides.sort((a, b) => off(a) - off(b))[0]!.got;
  return { ...best, yaw: facing(best), posture: 'stand' as const };
}

/** A game set on a table makes that table the place to play it. */
export function tableGames(
  zone: InteriorZone,
  piles: readonly GroundPile[],
  overrideSurfaces?: readonly Surface[],
  overrideProps?: readonly PlacedProp[],
  roomIdOverride?: string,
): ActivityStation[] {
  const seen = new Set<string>();
  const roomId = roomIdOverride ?? zone.room.id;
  const props = overrideProps ?? zone.plan?.props ?? [];
  return piles.flatMap((p) => {
    const item = p.items.find((i) => gameOfItem(i.id));
    const kind = item && gameOfItem(item.id);
    const s =
      kind && p.up && (overrideSurfaces ? surfaceAtList(overrideSurfaces, p.x ?? 1e9, p.z ?? 1e9) : surfaceAt(zone.plan, p.x ?? 1e9, p.z ?? 1e9));
    if (!item || !kind || !s) return [];
    // The first of its kind is the room's table, so friends in the same room meet at it.
    const base = `${p.place}:${roomId}:${kind === 'chess' ? 'board' : 'cards'}`;
    const tableId = seen.has(base) ? `${base}:${p.id}` : base;
    seen.add(base);
    return [
      {
        id: `set:${p.id}`,
        roomId,
        label: item.label,
        kind,
        furnitureType: kind === 'chess' ? ('game-table' as const) : ('card-table' as const),
        ...placeAt(zone, props, s, { x: p.x!, z: p.z! }),
        radiusM: 1.4,
        tableId,
        seats: kind === 'chess' ? 2 : 4,
      },
    ];
  });
}
