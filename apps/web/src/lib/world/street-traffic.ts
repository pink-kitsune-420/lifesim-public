import type { Deck } from './decks';
import { cutIn, signalPosts, trafficOf, worldKitOf, type Light, type Traffic } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import type { OpenWorld } from './open-world';
import { DEFAULT_PROP_COLORS, box, buildProp, cyl, type PropPart } from './prop-parts';
import type { WorldAABB } from './world-interfaces';

export { signalPosts, trafficOf };
export type { Traffic };

/** Something moving or changing on the street, ready to draw. Things with the same `model` look the same. */
export interface StreetMover {
  id: string;
  model: string;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  w: number;
  d: number;
  h: number;
  parts: PropPart[];
  /** With people about on it: drawn thing by thing, so that they stand among it. */
  deck?: Deck;
  /** An aircraft's: how fast its blades go, 0 to 1, and how far it leans. */
  spin?: number;
  bank?: number;
  /** Turned about a point `up` metres above its foot, or grown: the 3D views do that to one mesh made of `still`. */
  roll?: { turn: number; up: number; still: PropPart[]; size?: number };
}

export const CAR_COLORS = ['#c65f5f', '#4f7ea8', '#e8e2d6', '#5d8a66', '#39424f', '#8b9097', '#d9b45a', '#7d5a78', '#f2f1ec', '#2f4a63'];
/** How far cars and lights are drawn. */
const SEEN = 135;

const models = new Map<string, PropPart[]>();
const modelOf = (key: string, build: () => PropPart[]) => {
  let parts = models.get(key);
  if (!parts) models.set(key, (parts = build()));
  return parts;
};

const LAMPS: Record<Light, string> = { red: '#ff5a4a', amber: '#ffb938', green: '#4fdd7c' };
function lightParts(light: Light | null): PropPart[] {
  const dark = '#2b3038';
  return [
    cyl(0, 0, 0, 0.13, 2.5, '#4a515b', 0.8),
    box(0, 2.35, 0, 0.34, 0.95, 0.24, dark),
    ...(['green', 'amber', 'red'] as const).map((l, i) =>
      box(0, 2.42 + i * 0.29, 0.13, 0.21, 0.21, 0.03, l === light ? LAMPS[l] : '#4b4f55', l === light),
    ),
  ];
}

/** The cars and traffic lights around a point. */
export function streetMovers(game: Game, open: OpenWorld, x: number, z: number): StreetMover[] {
  const kitDef = worldKitOf(game.world);
  if (kitDef?.traffic === false) return [];
  const traffic = trafficOf(game.world);
  const kit = kitDef?.id;
  const out: StreetMover[] = [];
  for (const c of traffic.cars) {
    if (Math.abs(c.x - x) > SEEN || Math.abs(c.z - z) > SEEN) continue;
    const model = `car:${kit ?? ''}${c.look % CAR_COLORS.length}:${Math.floor(c.look / 10) % 9}`;
    const parts = modelOf(model, () =>
      buildProp(
        'car',
        c.w,
        c.d,
        { ...DEFAULT_PROP_COLORS, accent: CAR_COLORS[c.look % CAR_COLORS.length]!, ...(kit ? { kit } : {}) },
        1 + (Math.floor(c.look / 10) % 9) * 7919,
      ),
    );
    out.push({ id: `car:${c.id}`, model, x: c.x, y: open.groundAt(c.x, c.z), z: c.z, yawRad: c.yaw, w: c.w, d: c.d, h: 1.6, parts });
  }
  for (const s of traffic.signals(x, z, SEEN)) {
    // Nothing to run them on, after the end or in a power cut.
    const unpowered = kit === 'ruined' || !!cutIn(game.world, open.chunkAt(s.x, s.z).district);
    out.push({
      id: `light:${s.key}`,
      model: `light:${unpowered ? 'out' : s.light}`,
      x: s.x,
      y: 0,
      z: s.z,
      yawRad: s.yaw,
      w: 0.34,
      d: 0.3,
      h: 3.3,
      parts: unpowered ? modelOf('light:out', () => lightParts(null)) : modelOf(`light:${s.light}`, () => lightParts(s.light)),
    });
  }
  return out;
}

/** The space cars take up right now, near a point. */
export function carBoxes(traffic: Traffic, x: number, z: number): WorldAABB[] {
  return traffic.cars
    .filter((c) => Math.abs(c.x - x) < 12 && Math.abs(c.z - z) < 12)
    .map((c) => {
      const [s, k] = [Math.abs(Math.sin(c.yaw)), Math.abs(Math.cos(c.yaw))];
      const [w, d] = [(c.d * s + c.w * k) / 2, (c.d * k + c.w * s) / 2];
      return { minX: c.x - w, maxX: c.x + w, minZ: c.z - d, maxZ: c.z + d, heightM: 1.5 };
    });
}
