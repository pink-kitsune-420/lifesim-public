import { SKIFF, type CargoKind, type WorldKitId } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { aircraftDeck } from './aircraft-parts';
import { boatDeck, buildBoat, THWART } from './boat-parts';
import { carDeck } from './car-parts';
import { deckParts, type Deck } from './decks';
import type { Flies } from './flying';
import type { GoingBy } from './in-water';
import { busDeck, camperDeck, hoverShuttleDeck, railCarDeck, stagecoachDeck } from './land-decks';
import { cargoVehicleParts } from './machine-parts';
import type { Team } from './teams';
import { box, buildProp, DEFAULT_PROP_COLORS, type PropKind, type PropPart } from './prop-parts';

/** How a travel mode from the game handles on the street. */
export interface RideSpec {
  /** What the world it is from is built from. */
  kit?: WorldKitId;
  mode: string;
  label: string;
  /** What it looks like; null when there is nothing but the animal. */
  prop: PropKind | null;
  w: number;
  d: number;
  topSpeed: number;
  accel: number;
  brake: number;
  /** Steering strength at speed, radians per second. */
  turn: number;
  radius: number;
  /** Rider's height above the road; null hides the rider (inside a car). */
  seatY: number | null;
  /** The horse being ridden or driven. */
  animal?: string;
  /** How far in front of a cart its horse walks. */
  ahead?: number;
  /** What pulls it, where that isn't settled by its deck. */
  team?: Team;
  /** Top speed without urging it on. */
  easy?: number;
  /** How the rider sits. */
  motion?: 'riding' | 'driving' | 'rowing' | 'sailing' | 'steering';
  /** What it looks like, where that is not what its kind of thing does. */
  look?: PropPart[];
  /** A floor to walk about on while it goes, or seats to climb between. */
  deck?: Deck;
  /** What it travels over; without it, dry land. */
  by?: GoingBy;
  /** It leaves the ground. */
  air?: Flies;
  /** What sticks out on both sides, low enough to walk into: how far across, how deep, and how far forward its middle is. */
  wings?: { w: number; d: number; z: number };
  /** It keeps its own air in. */
  sealed?: true;
  /** Cargo vehicle shape & live loaded bed parts. */
  cargoKind?: CargoKind;
  cargoParts?: PropPart[];
  cargoKey?: string;
  /** Load drag ratio 0..1 reducing acceleration and top speed when heavily laden. */
  loadDrag?: number;
  /** Public transit vehicles board at physical stops rather than spawning as personal rides. */
  transitOnly?: true;
}

/** How high the hips are above the feet of someone standing. */
export const HIP_HEIGHT = 0.9;

const ROWING: RideSpec = {
  mode: 'rowboat',
  label: 'Rowing boat',
  prop: null,
  w: 1.35,
  d: 3.3,
  topSpeed: 2.6,
  easy: 1.7,
  accel: 0.9,
  brake: 1.4,
  turn: 1.1,
  radius: 0.8,
  seatY: THWART + 0.1 - HIP_HEIGHT,
  motion: 'rowing',
  by: 'boat',
};

const LAUNCH: RideSpec = {
  mode: 'launch',
  label: 'Cabin boat',
  prop: null,
  w: 3.2,
  d: 9,
  topSpeed: 9,
  easy: 4,
  accel: 1.5,
  brake: 2.4,
  turn: 0.75,
  radius: 1.55,
  seatY: 0,
  motion: 'steering',
  by: 'boat',
  deck: boatDeck('cabin', 3.2, 9),
};

const HELICOPTER: RideSpec = {
  mode: 'helicopter',
  label: 'Helicopter',
  prop: null,
  w: 2.4,
  d: 5.4,
  topSpeed: 19,
  easy: 11,
  accel: 4.5,
  brake: 7,
  turn: 1.35,
  radius: 1.7,
  seatY: 0,
  air: { kind: 'helicopter', climb: 4.5, lift: 0, ceiling: 45 },
  deck: aircraftDeck('helicopter'),
};
const PLANE: RideSpec = {
  mode: 'plane',
  label: 'Light plane',
  prop: null,
  w: 2.4,
  d: 7.6,
  topSpeed: 26,
  easy: 17,
  accel: 4,
  brake: 7,
  turn: 0.62,
  radius: 1.6,
  seatY: 0,
  air: { kind: 'plane', climb: 4.5, lift: 12, ceiling: 55 },
  wings: { w: 12.2, d: 1.7, z: 0.25 },
  deck: aircraftDeck('plane'),
};

const SKIFF_RIDE: RideSpec = {
  mode: SKIFF,
  label: 'Hired skiff',
  prop: null,
  w: 2.6,
  d: 6,
  topSpeed: 27,
  easy: 15,
  accel: 7,
  brake: 9,
  turn: 1.3,
  radius: 1.9,
  seatY: 0,
  air: { kind: 'skiff', climb: 6.5, lift: 0, ceiling: 55 },
  wings: { w: 5, d: 3.4, z: -1.25 },
  deck: aircraftDeck('skiff'),
  sealed: true,
};

export const RIDES: Readonly<Record<string, RideSpec>> = {
  car: {
    mode: 'car',
    label: 'Car',
    prop: 'car',
    w: 1.8,
    d: 4,
    topSpeed: 15,
    accel: 6,
    brake: 13,
    turn: 1.5,
    radius: 1.05,
    seatY: 0,
    motion: 'driving',
    deck: carDeck({ body: 'hatch', w: 1.8, d: 4, paint: '#d9803f' }),
  },
  bus: {
    mode: 'bus',
    label: 'City bus',
    prop: null,
    w: 2.55,
    d: 9.4,
    topSpeed: 12,
    easy: 7,
    accel: 3.1,
    brake: 7.5,
    turn: 0.9,
    radius: 1.65,
    seatY: 0,
    motion: 'driving',
    transitOnly: true,
    deck: busDeck(),
  },
  stagecoach: {
    mode: 'stagecoach',
    label: 'Stagecoach',
    prop: null,
    w: 2.1,
    d: 5.2,
    topSpeed: 6.5,
    easy: 3.2,
    accel: 1.8,
    brake: 5.2,
    turn: 1.15,
    radius: 1.35,
    seatY: 0,
    motion: 'driving',
    transitOnly: true,
    deck: stagecoachDeck('#5c3a21', true),
  },
  tram: {
    mode: 'tram',
    label: 'Rail carriage',
    prop: null,
    w: 2.4,
    d: 10.2,
    topSpeed: 13,
    easy: 7.5,
    accel: 2.8,
    brake: 6.8,
    turn: 0.75,
    radius: 1.65,
    seatY: 0,
    motion: 'driving',
    transitOnly: true,
    deck: railCarDeck('modern'),
  },
  camper: {
    mode: 'camper',
    label: 'Camper van',
    prop: null,
    w: 2.3,
    d: 6.6,
    topSpeed: 13,
    easy: 8,
    accel: 4.1,
    brake: 9,
    turn: 1.2,
    radius: 1.45,
    seatY: 0,
    motion: 'driving',
    deck: camperDeck(),
  },
  'hover-shuttle': {
    mode: 'hover-shuttle',
    label: 'Hover shuttle',
    prop: null,
    w: 2.5,
    d: 8.3,
    topSpeed: 18,
    easy: 10,
    accel: 5.4,
    brake: 11,
    turn: 1.35,
    radius: 1.6,
    seatY: 0,
    motion: 'driving',
    sealed: true,
    transitOnly: true,
    deck: hoverShuttleDeck(),
  },
  'surface-rover': {
    mode: 'surface-rover',
    label: 'Pressurized Surface Rover',
    prop: 'surface-rover',
    w: 2.1,
    d: 3.6,
    topSpeed: 13.5,
    easy: 7.5,
    accel: 4.8,
    brake: 10,
    turn: 1.65,
    radius: 1.25,
    seatY: null,
    sealed: true,
  },
  'ley-carriage': {
    mode: 'ley-carriage',
    label: 'Arcane Ley-Carriage',
    prop: 'ley-carriage',
    w: 2.0,
    d: 3.5,
    topSpeed: 14,
    easy: 8,
    accel: 5.2,
    brake: 10.5,
    turn: 1.8,
    radius: 1.2,
    seatY: 0.45,
    motion: 'driving',
    sealed: true,
  },
  handcart: {
    mode: 'handcart',
    label: 'Handcart',
    prop: null,
    cargoKind: 'handcart',
    w: 1.0,
    d: 1.7,
    topSpeed: 3.1,
    accel: 2.8,
    brake: 7,
    turn: 2.2,
    radius: 0.65,
    seatY: 0.12,
    motion: 'driving',
  },
  'ox-cart': {
    mode: 'ox-cart',
    label: 'Ox cart',
    prop: null,
    cargoKind: 'ox-cart',
    team: { body: 'cow', pin: { y: 0.72, z: 0.56 }, at: [{ x: 0, z: 1.3 }], by: 'shafts' },
    w: 1.7,
    d: 3.0,
    topSpeed: 4.2,
    easy: 2.1,
    accel: 1.5,
    brake: 5,
    turn: 1.1,
    radius: 1.05,
    seatY: 0.35,
    motion: 'driving',
  },
  'steam-wagon': {
    mode: 'steam-wagon',
    label: 'Steam wagon',
    prop: null,
    cargoKind: 'steam-wagon',
    w: 2.0,
    d: 4.2,
    topSpeed: 8.5,
    accel: 2.4,
    brake: 6,
    turn: 0.95,
    radius: 1.2,
    seatY: 0.52,
    motion: 'driving',
  },
  lorry: {
    mode: 'lorry',
    label: 'Flatbed lorry',
    prop: null,
    cargoKind: 'lorry',
    w: 2.2,
    d: 5.2,
    topSpeed: 12.5,
    accel: 3.8,
    brake: 9.5,
    turn: 1.1,
    radius: 1.35,
    seatY: null,
  },
  hauler: {
    mode: 'hauler',
    label: 'Hover hauler',
    prop: null,
    cargoKind: 'hauler',
    w: 2.3,
    d: 4.8,
    topSpeed: 16,
    accel: 6.2,
    brake: 12,
    turn: 1.45,
    radius: 1.3,
    seatY: null,
  },
  digger: {
    mode: 'digger',
    label: 'Mini digger',
    prop: null,
    cargoKind: 'digger',
    w: 1.6,
    d: 3.2,
    topSpeed: 4.8,
    accel: 2.2,
    brake: 8,
    turn: 1.8,
    radius: 1.0,
    seatY: 0.48,
    motion: 'driving',
  },
  bike: { mode: 'bike', label: 'Bike', prop: 'bike', w: 0.55, d: 1.7, topSpeed: 6, accel: 3.2, brake: 8, turn: 2.4, radius: 0.45, seatY: 0.36 },
  ebike: { mode: 'ebike', label: 'E-Bike', prop: 'bike', w: 0.55, d: 1.7, topSpeed: 8, accel: 4.4, brake: 8, turn: 2.3, radius: 0.45, seatY: 0.36 },
  scooter: {
    mode: 'scooter',
    label: 'E-scooter',
    prop: 'scooter',
    w: 0.5,
    d: 1.2,
    topSpeed: 6.5,
    accel: 4,
    brake: 8,
    turn: 2.8,
    radius: 0.4,
    seatY: 0.19,
  },
  skate: {
    mode: 'skate',
    label: 'Skateboard',
    prop: 'scooter',
    w: 0.3,
    d: 0.8,
    topSpeed: 5,
    accel: 3,
    brake: 5,
    turn: 2.6,
    radius: 0.35,
    seatY: 0.19,
  },
  rowboat: ROWING,
  'hired-boat': { ...ROWING, mode: 'hired-boat', label: 'Hired rowing boat' },
  launch: LAUNCH,
  'hired-launch': { ...LAUNCH, mode: 'hired-launch', label: 'Hired cabin boat' },
  cog: {
    ...LAUNCH,
    mode: 'cog',
    label: 'Old cog',
    w: 3.8,
    d: 11,
    topSpeed: 5.2,
    easy: 3,
    accel: 0.7,
    brake: 1.5,
    turn: 0.55,
    radius: 1.85,
    deck: boatDeck('cog', 3.8, 11),
  },
  helicopter: HELICOPTER,
  'hired-helicopter': { ...HELICOPTER, mode: 'hired-helicopter', label: 'Hired helicopter' },
  plane: PLANE,
  [SKIFF]: SKIFF_RIDE,
  'hired-plane': { ...PLANE, mode: 'hired-plane', label: 'Hired light plane' },
  sail: {
    ...ROWING,
    mode: 'sail',
    label: 'Sailing dinghy',
    w: 1.5,
    d: 3.9,
    topSpeed: 5.4,
    easy: 3.4,
    accel: 0.8,
    turn: 1,
    radius: 0.95,
    motion: 'sailing',
  },
};

export interface RideState {
  x: number;
  z: number;
  yawRad: number;
  /** Metres per second along the nose; negative is reverse. */
  speed: number;
  /** Metres per second sideways, when the wheels have let go. */
  slide?: number;
  /** In the air: how high, and how fast up or down. On the ground there is neither. */
  y?: number;
  vy?: number;
  /** How far its engine has run up, 0 to 1, and how far it leans into a turn. */
  spin?: number;
  bank?: number;
}

/** On horseback, and on the bench of a cart. `seatY` is set so that a rider's hips are at the seat. */
export const HORSE_RIDE: RideSpec = {
  mode: 'horse',
  label: 'Horse',
  prop: null,
  w: 0.7,
  d: 2.2,
  topSpeed: 10,
  easy: 3.6,
  accel: 4.2,
  brake: 9,
  turn: 2.3,
  radius: 0.5,
  seatY: 1.64 - HIP_HEIGHT,
  motion: 'riding',
};
export const CART_RIDE: RideSpec = {
  mode: 'cart',
  label: 'Horse and cart',
  prop: 'cart',
  w: 1.6,
  d: 3,
  topSpeed: 6,
  easy: 2.6,
  accel: 2.2,
  brake: 6,
  turn: 1.4,
  radius: 0.9,
  seatY: 1.36 - HIP_HEIGHT,
  ahead: 2.03,
  team: { body: 'horse', pin: { y: 0.64, z: 0.68 }, at: [{ x: 0, z: 1.35 }], by: 'shafts', hands: { x: 0, y: 1.6, z: 0.4 } },
  motion: 'driving',
};

/** What pulls it, if anything does. */
export const teamOf = (spec: Pick<RideSpec, 'team' | 'deck'>): Team | undefined => spec.team ?? spec.deck?.team;

/** What a ride looks like while someone is on it. */
export function rideLook(spec: RideSpec): PropPart[] {
  if (spec.look) return spec.look;
  if (spec.cargoParts) return spec.cargoParts;
  if (spec.cargoKind) return cargoVehicleParts(spec.cargoKind);
  if (spec.deck) return deckParts(spec.deck);
  if (spec.by === 'boat') return buildBoat(spec.mode === 'sail' ? 'sail' : 'rowboat', spec.w, spec.d, undefined, false);
  if (!spec.prop) return [];
  const parts = buildProp(spec.prop, spec.w, spec.d, { ...DEFAULT_PROP_COLORS, accent: '#d9803f', ...(spec.kit ? { kit: spec.kit } : {}) }, 7);
  if (spec.mode !== 'cart') return parts;
  // Unloaded, with a bench to sit on. The shafts are part of the harness.
  const wood = '#6f4b30';
  return [...parts.filter((p) => p.h !== 0.36 && p.h !== 0.08), box(0, 0.72, -0.08, spec.w * 0.92, 0.5, 0.36, wood)];
}

/** How hard tyres can pull sideways on dry ground, in metres per second per second. */
const HOLDS = 14;
/** Two wheels, and nothing to hold them up but going straight. */
export const tips = (spec: RideSpec): boolean => spec.w < 0.6 && !spec.animal && !spec.by;
/** Sliding sideways faster than this, they are over. */
export const TIPPED = 0.7;

/** Advance a vehicle. `move` tests the next position and returns where it can actually go. */
export function stepRide(
  s: RideState,
  spec: RideSpec,
  throttle: number,
  steer: number,
  dt: number,
  move: (x: number, z: number) => { x: number; z: number },
  hurry = true,
  /** How well the ground holds, 1 when dry. */
  hold = 1,
): RideState {
  const want = Math.max(-1, Math.min(1, throttle));
  const drag = 1 - Math.min(0.3, Math.max(0, spec.loadDrag ?? 0));
  const effTop = spec.topSpeed * drag;
  const effAccel = spec.accel * (1 - Math.min(0.35, (spec.loadDrag ?? 0) * 1.15));
  let speed = s.speed;
  if (Math.abs(want) < 0.05) speed -= Math.sign(speed) * Math.min(Math.abs(speed), effAccel * 0.45 * dt);
  else if (want * speed < 0) speed += want * spec.brake * hold * dt;
  else speed += want * effAccel * Math.min(1, hold * 1.25) * dt;
  const top = Math.abs(want) > 1e-3 && !hurry && spec.easy ? spec.easy * drag : effTop;
  // Easing off from a gallop takes a moment.
  speed = Math.max(-effTop * (spec.animal ? 0.1 : 0.3), Math.min(Math.max(top, Math.abs(s.speed) - effAccel * 1.2 * dt), speed));
  // Wheels only turn you while rolling, and less sharply at speed.
  // A boat answers to its oars or rudder with hardly any way on.
  const nimble = spec.motion === 'riding' || spec.by === 'boat' ? 1.1 : 0;
  const grip = Math.min(1, (Math.abs(speed) + nimble) / 2) / (1 + Math.abs(speed) / (effTop * 1.4));
  const yawRad = s.yawRad - Math.max(-1, Math.min(1, steer)) * spec.turn * grip * (0.45 + 0.55 * hold) * Math.sign(speed || 1) * dt;
  // What is moving wants to go on the way it was going. Tyres pull it round, as far as they hold.
  const turned = yawRad - s.yawRad;
  const drift = (s.slide ?? 0) * Math.cos(turned) - speed * Math.sin(turned);
  const pull = HOLDS * hold * dt;
  const slide = hold >= 1 || Math.abs(drift) <= pull ? 0 : drift - Math.sign(drift) * pull;
  if (slide) speed *= Math.cos(turned);
  const [sin, cos] = [Math.sin(yawRad), Math.cos(yawRad)];
  const dx = (sin * speed + cos * slide) * dt;
  const dz = (cos * speed - sin * slide) * dt;
  const next = move(s.x + dx, s.z + dz);
  const wanted = Math.hypot(dx, dz);
  const got = Math.hypot(next.x - s.x, next.z - s.z);
  // Running into something takes the speed off.
  const stuck = wanted > 1e-5 && got < wanted * 0.5 ? Math.max(0, 1 - 8 * dt) : 1;
  speed *= stuck;
  return { ...next, yawRad, speed, ...(slide ? { slide: slide * stuck } : {}) };
}

export interface TripOption {
  key: string;
  to: string;
  mode: string;
  minutes: number;
  cost: number;
  enabled: boolean;
  reason: string | null;
}

/** Travel choices the game itself offers from here. Licences, fares, tiredness and parking stay its decision. */
export function tripOptions(game: Game): TripOption[] {
  return game.options(game.player.id, { action: 'core-life.travel' }).map((o) => {
    const d = o.data as unknown as { to: string; mode: string; minutes: number; cost: number; closed?: boolean; opening?: string };
    return { key: o.key, to: d.to, mode: d.mode, minutes: d.minutes, cost: d.cost, enabled: o.enabled, reason: o.reason ?? null };
  });
}

/** What the player could ride from the current place, with the game's reason when one is refused. */
export function availableRides(trips: readonly TripOption[]): { spec: RideSpec; reason: string | null }[] {
  const out: { spec: RideSpec; reason: string | null }[] = [];
  for (const spec of Object.values(RIDES)) {
    if (spec.transitOnly) continue;
    const mine = trips.filter((t) => t.mode === spec.mode);
    if (!mine.length) continue;
    out.push({ spec, reason: mine.some((t) => t.enabled) ? null : (mine[0]!.reason ?? 'Not available right now.') });
  }
  return out;
}
