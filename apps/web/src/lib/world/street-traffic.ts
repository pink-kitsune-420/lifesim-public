import { bodyFor, carDeck, carKey, carParts, fromAfar, type CarBuild } from './car-parts';
import { cartDeck, cartKey, cartTop } from './cart-parts';
import { deckParts, deckTop, onDeckToWorld, type Deck } from './decks';
import { stagecoachDeck } from './land-decks';
import { teamReach, type Pulled } from './teams';
import { leyDeck, workDeck } from './work-decks';
import {
  isStandardTradition,
  resolveDistrictTradition,
  roadCartOf,
  scaleTraditionById,
  worldScaleModeOf,
  cutIn,
  horseDrawn,
  signalPosts,
  trafficModeOf,
  trafficOf,
  worldKitOf,
  type Light,
  type Traffic,
  type TrafficCar,
  type TrafficMode,
} from '@lifesim/bundled';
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
  /** Smoke: the chimney it comes from. Without the house there is none. */
  from?: { x: number; z: number };
  /** With people about on it: drawn thing by thing, so that they stand among it. */
  deck?: Deck;
  /** An aircraft's: how fast its blades go, 0 to 1, and how far it leans. */
  spin?: number;
  bank?: number;
  /** Turned about a point `up` metres above its foot, or grown: the 3D views do that to one mesh made of `still`. */
  roll?: { turn: number; up: number; still: PropPart[]; size?: number; /** Smoke: how much of it is left, 1 to 0. */ fade?: number };
}

export const CAR_COLORS = ['#c65f5f', '#4f7ea8', '#e8e2d6', '#5d8a66', '#39424f', '#8b9097', '#d9b45a', '#7d5a78', '#f2f1ec', '#2f4a63'];
const VINTAGE_COLORS = ['#5b7065', '#8c4a3c', '#d4c5a1', '#3b4d63', '#7a6855', '#4a5568'];
const POD_COLORS = ['#10b981', '#059669', '#0ea5e9', '#84cc16'];
const CYCLIST_SHIRTS = ['#059669', '#0284c7', '#d97706', '#dc2626', '#7c3aed', '#0d9488'];
/** How far cars and lights are drawn. */
const SEEN = 135;

/** How far off people are still seen behind the wheel. */
export const DRIVERS_SEEN = 75;
/** Of those in a solar town, the ones on a bicycle. */
const cycles = (mode: TrafficMode, look: number) => mode === 'solarpunk' && look % 10 < 6;
/** How a car in traffic is built; null where what goes by is something else. */
function buildOf(game: Game, c: TrafficCar, districtId?: string): CarBuild | null {
  const mode = trafficModeOf(game.world);
  const pick = Math.floor(c.look / 10) % 24;
  const size = { w: c.w, d: c.d };
  const trad = districtId ? resolveDistrictTradition(game, districtId) : scaleTraditionById(game.content, worldScaleModeOf(game));
  const scale = isStandardTradition(trad) ? undefined : Math.max(0.78, Math.min(1.35, trad.occupant.heightM / 1.7));
  const scaled = scale !== undefined ? { scale } : {};
  if (mode === 'solarpunk')
    return cycles(mode, c.look) ? null : { body: 'pod', w: 1.6, d: 3.1, paint: POD_COLORS[c.look % POD_COLORS.length]!, ...scaled };
  if (mode === 'scifi') return { body: 'buggy', ...size, paint: CAR_COLORS[c.look % CAR_COLORS.length]!, ...scaled };
  if (mode === 'vintage')
    return { body: pick % 4 === 3 ? 'pickup' : 'sedan', ...size, paint: VINTAGE_COLORS[c.look % VINTAGE_COLORS.length]!, ...scaled };
  if (mode !== 'modern') return null;
  return { body: bodyFor(((pick * 7) % 24) / 24), ...size, paint: CAR_COLORS[c.look % CAR_COLORS.length]!, ...scaled };
}
const coaches = new Map<string, Deck>();
interface Decked {
  key: string;
  deck: Deck;
  h: number;
  at: { x: number; z: number; yawRad: number };
}
/** A cart or carriage in traffic. The road counts it with what pulls it, so it is itself further back. */
function coachOf(game: Game, c: TrafficCar): Decked | null {
  const mode = trafficModeOf(game.world);
  if (!horseDrawn(mode, c.look)) return null;
  const hitched = (key: string, deck: Deck, h: number): Decked => {
    const back = (teamReach(deck.team!) + deck.sides[0]![0]) / 2;
    return { key, deck, h, at: { ...onDeckToWorld({ ...c, yawRad: c.yaw }, { x: 0, z: -back }), yawRad: c.yaw } };
  };
  if (mode === 'medieval-cart') {
    const build = roadCartOf(c.look);
    return hitched(`cart:${cartKey(build)}`, cartDeck(build), cartTop(build));
  }
  const brass = mode === 'steampunk';
  const paint = (brass ? ['#7c3f2c', '#4d5b3a', '#6b2f3a', '#3a4a5c'] : ['#5c4028', '#3f3f46', '#7c2d12', '#1e3a5f'])[c.look % 4]!;
  const key = `coach:${mode}:${paint}`;
  let deck = coaches.get(key);
  if (!deck) coaches.set(key, (deck = stagecoachDeck(paint, false, brass ? '#d97706' : '#96793f')));
  return hitched(key, deck, deckTop(deck));
}
/** What a steam wagon may have on it. */
const FREIGHT: readonly Record<string, number>[] = [{ goods: 8 }, { log: 8 }, {}, { bricks: 4, goods: 4 }, { hay: 8 }];
/** Anything in traffic but cars and bicycles, open enough to see who drives it. */
function deckedOf(game: Game, c: TrafficCar): Decked | null {
  const mode = trafficModeOf(game.world);
  const at = { x: c.x, z: c.z, yawRad: c.yaw };
  if (mode === 'arcane') {
    const deck = leyDeck();
    return { key: 'ley', deck, h: deckTop(deck), at };
  }
  if ((mode === 'steam-carriage' || mode === 'steampunk') && !horseDrawn(mode, c.look)) {
    const pick = Math.floor(c.look / 14);
    const paint = (mode === 'steampunk' ? ['#7c3f2c', '#4d5b3a', '#6b2f3a'] : ['#3e5347', '#4a3b33', '#33475c'])[pick % 3]!;
    const load = pick % FREIGHT.length;
    const deck = workDeck('steam-wagon', FREIGHT[load], undefined, paint);
    return { key: `steam:${paint}:${load}`, deck, h: deckTop(deck), at };
  }
  return coachOf(game, c);
}
/** The seats of something in traffic and where it stands, for whoever drives it. */
export function trafficDeckOf(game: Game, c: TrafficCar, districtId?: string): { deck: Deck; at: { x: number; z: number; yawRad: number } } | null {
  const build = buildOf(game, c, districtId);
  return build ? { deck: carDeck(build), at: { x: c.x, z: c.z, yawRad: c.yaw } } : deckedOf(game, c);
}
/** What in the traffic has horses before it. */
export function pulledInTraffic(game: Game, x: number, z: number): Pulled[] {
  const mode = trafficModeOf(game.world);
  if (mode !== 'steam-carriage' && mode !== 'steampunk' && mode !== 'medieval-cart') return [];
  return trafficOf(game.world).cars.flatMap((c): Pulled[] => {
    if (Math.abs(c.x - x) > SEEN || Math.abs(c.z - z) > SEEN) return [];
    const coach = coachOf(game, c);
    return coach ? [{ id: `car:${c.id}`, ...coach.at, speed: c.speed, team: coach.deck.team!, road: true }] : [];
  });
}

const models = new Map<string, PropPart[]>();
const modelOf = (key: string, build: () => PropPart[]) => {
  let parts = models.get(key);
  if (!parts) models.set(key, (parts = build()));
  return parts;
};

const LAMPS: Record<Light, string> = { red: '#ff5a4a', amber: '#ffb938', green: '#4fdd7c' };
function lightParts(light: Light | null, mode: TrafficMode): PropPart[] {
  if (mode === 'steam-carriage' || mode === 'steampunk') {
    const post = mode === 'steampunk' ? '#854d0e' : '#27272a';
    const glow = light === null ? '#52525b' : light === 'green' ? '#fde68a' : '#f97316';
    return [cyl(0, 0, 0, 0.14, 2.7, post, 0.75), cyl(0, 2.65, 0, 0.28, 0.42, glow, 0.9, light !== null), cyl(0, 3.05, 0, 0.34, 0.14, post, 0.3)];
  }
  if (mode === 'solarpunk') {
    const glow = light === null ? '#475569' : light === 'green' ? '#34d399' : light === 'amber' ? '#fbbf24' : '#fb7185';
    return [
      box(0, 0, 0, 0.18, 2.1, 0.18, '#92623a'),
      box(0, 2.12, 0, 0.42, 0.08, 0.34, '#1e3a5f'),
      box(0, 1.82, 0.1, 0.22, 0.28, 0.04, glow, light !== null),
    ];
  }
  if (mode === 'arcane') {
    const glow = light === null ? '#475569' : light === 'green' ? '#38bdf8' : '#a78bfa';
    return [
      cyl(0, 0, 0, 0.18, 2.4, '#d9d4c7', 0.75),
      cyl(0, 2.38, 0, 0.24, 0.12, '#ca8a04', 1),
      cyl(0, 2.5, 0, 0.2, 0.56, glow, 0.2, light !== null),
    ];
  }
  const dark = '#2b3038';
  return [
    cyl(0, 0, 0, 0.13, 2.5, '#4a515b', 0.8),
    box(0, 2.35, 0, 0.34, 0.95, 0.24, dark),
    ...(['green', 'amber', 'red'] as const).map((l, i) =>
      box(0, 2.42 + i * 0.29, 0.13, 0.21, 0.21, 0.03, l === light ? LAMPS[l] : '#4b4f55', l === light),
    ),
  ];
}

/** True upright vertical wheel facing along X axis (flattened spheroid outer rim + wooden spokes + brass hub). */
function uprightWheel(x: number, z: number, diam: number, rimColor: string, spokeColor: string, hubColor: string, width = 0.14): PropPart[] {
  const r = diam / 2;
  return [
    { s: 'ball', x, y: 0, z, w: width, h: diam, d: diam, c: rimColor },
    { s: 'ball', x, y: r * 0.14, z, w: width + 0.02, h: diam * 0.72, d: diam * 0.72, c: spokeColor },
    { s: 'ball', x, y: r * 0.36, z, w: width + 0.04, h: diam * 0.28, d: diam * 0.28, c: hubColor },
  ];
}

function cyclistParts(shirt: string): PropPart[] {
  return [
    // Frame & upright wheels
    ...uprightWheel(0, 0.56, 0.64, '#1e293b', '#64748b', '#94a3b8', 0.08),
    ...uprightWheel(0, -0.56, 0.64, '#1e293b', '#64748b', '#94a3b8', 0.08),
    box(0, 0.48, 0, 0.08, 0.08, 0.95, '#059669'),
    box(0, 0.86, 0.42, 0.52, 0.06, 0.08, '#cbd5e1'),
    // Rider figure
    box(0, 0.56, -0.1, 0.24, 0.34, 0.22, '#334155'),
    box(0, 0.9, -0.02, 0.32, 0.48, 0.2, shirt),
    { s: 'ball', x: 0, y: 1.42, z: 0.05, w: 0.26, h: 0.26, d: 0.26, c: '#e5b89a' },
    { s: 'ball', x: 0, y: 1.56, z: 0.04, w: 0.29, h: 0.16, d: 0.29, c: '#10b981' },
  ];
}

/** The cars and traffic lights around a point, matched to the active world's `trafficMode`. */
export function streetMovers(game: Game, open: OpenWorld, x: number, z: number): StreetMover[] {
  const mode = trafficModeOf(game.world);
  if (mode === 'none') return [];
  const kit = worldKitOf(game.world)?.id;
  const traffic = trafficOf(game.world);
  const out: StreetMover[] = [];
  for (const c of traffic.cars) {
    if (Math.abs(c.x - x) > SEEN || Math.abs(c.z - z) > SEEN) continue;
    let model: string;
    let parts: PropPart[];
    let h = 1.7;
    let at = { x: c.x, z: c.z };
    const distId = open.chunkAt(c.x, c.z).district;
    const build = buildOf(game, c, distId);
    const decked = build ? null : deckedOf(game, c);
    if (build) {
      // Somebody at the wheel needs an inside to sit in; without anybody there is less of it, and from far off none.
      const close = Math.hypot(c.x - x, c.z - z) <= DRIVERS_SEEN;
      const look = !close ? 'far' : c.driverId && game.world.characters[c.driverId] ? 'driven' : 'car';
      model = `${look}:${carKey(build)}`;
      parts = modelOf(model, () => (look === 'driven' ? deckParts(carDeck(build)) : look === 'car' ? carParts(build) : fromAfar(carParts(build))));
      h = deckTop(carDeck(build));
    } else if (decked) {
      ({ at } = decked);
      model = decked.key;
      parts = modelOf(model, () => deckParts(decked.deck));
      h = decked.h;
    } else {
      const shirt = CYCLIST_SHIRTS[c.look % CYCLIST_SHIRTS.length]!;
      model = `cyclist:${shirt}`;
      parts = modelOf(model, () => cyclistParts(shirt));
    }
    const carScale = build?.scale ?? 1;
    out.push({
      id: `car:${c.id}`,
      model,
      x: at.x,
      y: open.groundAt(at.x, at.z),
      z: at.z,
      yawRad: c.yaw,
      w: c.w * carScale,
      d: (decked?.deck.team ? decked.deck.sides.at(-1)![0] - decked.deck.sides[0]![0] : c.d) * carScale,
      h,
      parts,
    });
  }
  for (const s of traffic.signals(x, z, SEEN)) {
    const unpowered = kit === 'ruined' || !!cutIn(game.world, open.chunkAt(s.x, s.z).district);
    out.push({
      id: `light:${s.key}`,
      model: `light:${mode}:${unpowered ? 'out' : s.light}`,
      x: s.x,
      y: 0,
      z: s.z,
      yawRad: s.yaw,
      w: 0.34,
      d: 0.3,
      h: 3.3,
      parts: unpowered
        ? modelOf(`light:${mode}:out`, () => lightParts(null, mode))
        : modelOf(`light:${mode}:${s.light}`, () => lightParts(s.light, mode)),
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
