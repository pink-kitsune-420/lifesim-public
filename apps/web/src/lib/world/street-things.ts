import {
  animalAt,
  animalsOf,
  boatsAway,
  boatTakenBy,
  cargoContainerId,
  cargoDef,
  cargoOf,
  cargoWeightKg,
  cartOf,
  containerContents,
  districtKitOf,
  groundPiles,
  isStandardTradition,
  resolveDistrictTradition,
  scaleTraditionById,
  worldScaleModeOf,
  kindOf,
  rideCheck,
  rideReason,
  ROVER_DEFS,
  roversOf,
  SKIFF,
  vehicleDefs,
  vehiclePerformanceOf,
  vehiclesOf,
  worldKitOf,
  type Animal,
  type CargoVehicle,
  type OwnedVehicle,
  type Surface,
  type SurfaceRover,
  type GroundPile,
  type SmallHome,
  type SmallLook,
} from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { aircraftDeck } from './aircraft-parts';
import { boatDeck, buildBoat } from './boat-parts';
import { carDeck, mopedParts, type CarBody, type CarBuild } from './car-parts';
import { deckParts, deckTop, type Deck } from './decks';
import type { HouseRoomZone } from './house-furnish';
import { itemLook, stacks, type ItemLook } from './item-parts';
import { brokenParts } from './broken-things';
import { stagecoachDeck } from './land-decks';
import { workDeck } from './work-decks';
import { vehicleModOverlayParts } from './garage-props';
import type { OpenWorld } from './open-world';
import { DEFAULT_PROP_COLORS, buildProp, hashText, turnParts, type PropKind, type PropPart } from './prop-parts';
import { rotated } from './facing';
import { surfaceAt, surfaceAtList } from './surfaces';
import { teamCoat } from './teams';
import { lieOf, type Lie } from './tilted';
import { CART_RIDE, HORSE_RIDE, rideLook, RIDES, waitsHitched, type RideSpec } from './vehicles';
import type { InteriorZone } from './world-controller';

/** Something the player left in the world: a parked vehicle or things on the ground. Every view draws the same list. */
export interface LooseThing {
  /** Changes whenever it has to be redrawn. */
  key: string;
  kind: 'vehicle' | 'item' | 'shards' | 'hatch' | 'bed' | 'adrift' | 'tree' | 'fixture' | 'piece';
  /** Vehicle uid, pile id or bed id. */
  id: string;
  label: string;
  x: number;
  /** Height it stands at: 0 on the floor. */
  y: number;
  z: number;
  /** The furniture it stands on. */
  on?: { x: number; z: number; w: number; d: number };
  /** The ship whose skin it is part of. */
  of?: string;
  yawRad: number;
  /** It has fallen over, or lies on something: how, before `yawRad` turns it. Its size is then that of how it lies. */
  lie?: Lie;
  w: number;
  d: number;
  h: number;
  /** Facing +z, unturned. */
  parts: PropPart[];
  /** Still part of its furniture as far as the game knows: which of the small things on it. */
  small?: SmallHome;
  /** Leaves overhead, and how wide a shade they throw. */
  crown?: { x: number; z: number; wide: number };
  spec?: RideSpec;
}

const PAINTS = ['#4f7ea8', '#c65f5f', '#e0c15c', '#7fa39a'];
const colours = (uid: string) => ({ ...DEFAULT_PROP_COLORS, accent: PAINTS[hashText(uid) % PAINTS.length]! });

/** Prefix for cargo vehicles among the loose things on the street. */
export const CARGO_PREFIX = 'cargo:';
/** Prefix for deployed surface rovers & arcane ley-carriages among loose things. */
export const ROVER_PREFIX = 'rover:';

/** How a deployed pressurized rover or ley-carriage handles and renders. */
export function roverRideSpec(game: Game, rv: SurfaceRover): RideSpec | null {
  const base = RIDES[rv.kind];
  const def = ROVER_DEFS[rv.kind];
  if (!base || !def) return null;
  const dist = game.world.places[rv.at]?.district;
  const kit = (dist ? districtKitOf(game.world, dist) : worldKitOf(game.world))?.id;
  return {
    ...base,
    label: def.label,
    ...(kit ? { kit } : {}),
    sealed: true,
    loadDrag: rv.charge < 10 ? 0.3 : 0,
  };
}

const cargoContentsHash = (items: Record<string, number>): string =>
  Object.entries(items)
    .filter(([, q]) => q > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, q]) => `${id}=${q}`)
    .join(',');

/** How a cargo vehicle handles and what its live loaded bed looks like. */
export function cargoRideSpec(game: Game, v: CargoVehicle): RideSpec | null {
  const base = RIDES[v.kind];
  const def = cargoDef(game, v.kind);
  if (!base || !def) return null;
  const items = containerContents(game, cargoContainerId(v.uid));
  const tags = (id: string) => game.content.items.get(id)?.tags ?? [];
  const loadKg = cargoWeightKg(game, v.uid);
  const ratio = def.maxKg > 0 ? Math.min(1, loadKg / def.maxKg) : 0;
  const kit = worldKitOf(game.world)?.id;
  const deck = workDeck(v.kind, items, tags, v.kind === 'lorry' ? colours(v.uid).accent : undefined);
  return {
    ...base,
    label: def.label,
    ...(kit ? { kit } : {}),
    ...(deck.team ? { team: { ...deck.team, coat: teamCoat(deck.team.body, v.uid) } } : {}),
    deck,
    loadDrag: Math.round(ratio * 28) / 100,
  };
}

const CUSTOM_LOOK: Readonly<Record<string, { prop: PropKind; w: number; d: number }>> = {
  'wooden-cart': { prop: 'cart', w: 1.45, d: 2.4 },
  'ley-glider': { prop: 'bike', w: 0.72, d: 2.1 },
};
/** What each kind of car is built like. Others are hatchbacks. */
const CAR_LOOK: Readonly<Record<string, Pick<CarBuild, 'body' | 'w' | 'd'>>> = {
  car: { body: 'hatch', w: 1.8, d: 4 },
  hatchback: { body: 'hatch', w: 1.8, d: 4 },
  'vintage-sedan': { body: 'sedan', w: 1.8, d: 4.5 },
  'steam-wagon': { body: 'runabout', w: 1.9, d: 4 },
  'steam-runabout': { body: 'runabout', w: 1.75, d: 3.5 },
  'custom-roadster': { body: 'roadster', w: 1.85, d: 4.15 },
  'utility-pickup': { body: 'pickup', w: 2, d: 4.7 },
  'solar-pod': { body: 'pod', w: 1.6, d: 3 },
  'hover-buggy': { body: 'buggy', w: 2.05, d: 3.8 },
};
/** Those that go by the name of a car and are something else. */
const NO_CAR: Readonly<Record<string, (paint: string) => Partial<RideSpec>>> = {
  moped: (paint) => ({ prop: 'bike', look: mopedParts(paint), deck: undefined, w: 0.62, d: 1.7, topSpeed: 11, turn: 2.2, radius: 0.45, seatY: -0.12 }), // prettier-ignore
  'horse-carriage': (paint) => ({ prop: null, deck: coachOf(paint), w: 2.1, d: 3.6, topSpeed: 7, easy: 3.2, accel: 1.9, brake: 5.5, turn: 1.15, radius: 1.3 }), // prettier-ignore
};
const coaches = new Map<string, Deck>();
const coachOf = (paint: string): Deck => {
  let deck = coaches.get(paint);
  if (!deck) coaches.set(paint, (deck = stagecoachDeck(paint)));
  return deck;
};
/** How far gone a car looks, by what the workshop would say of its body. */
export const wearOf = (v: OwnedVehicle): 0 | 1 | 2 => {
  const left = v.mechanics?.chassis ?? 100;
  return left < 35 ? 2 : left < 65 ? 1 : 0;
};

/** Compact multiplayer-safe vehicle appearance summary. */
export interface SharedRideLookSummary {
  kind?: string;
  body?: string;
  paint?: string;
  wear?: 0 | 1 | 2;
  mods?: string[];
  scale?: number;
}

const VALID_CAR_BODIES = new Set<CarBody>(['saloon', 'hatch', 'estate', 'van', 'pickup', 'roadster', 'sedan', 'runabout', 'pod', 'buggy']);

/** Extract a peer-syncable vehicle look from an owned vehicle in `game`. */
export function rideLookSummary(game: Game, v: OwnedVehicle): SharedRideLookSummary {
  const kit = worldKitOf(game.world)?.id;
  const paint = v.paint ?? colours(v.uid).accent;
  const baseBuild = CAR_LOOK[v.kind] ?? CAR_LOOK.car!;
  const future = kit === 'sci-fi' || kit === 'station' || kit === 'otherworld';
  const body = future && !v.mods?.includes('offroad-tires') && baseBuild.body === 'hatch' ? 'buggy' : baseBuild.body;
  const placeDistrict = game.world.places[game.player.location]?.district;
  const trad = placeDistrict ? resolveDistrictTradition(game, placeDistrict) : scaleTraditionById(game.content, worldScaleModeOf(game));
  const carScale = isStandardTradition(trad) ? undefined : Math.max(0.78, Math.min(1.35, trad.occupant.heightM / 1.7));
  return {
    kind: v.kind,
    body,
    paint,
    wear: kit === 'ruined' ? 2 : wearOf(v),
    ...(v.mods?.length ? { mods: [...v.mods].slice(0, 8) } : {}),
    ...(carScale !== undefined ? { scale: Math.round(carScale * 100) / 100 } : {}),
  };
}

/** Deterministic model cache key for a peer ride's appearance. */
export function rideLookKey(mode: string, look?: SharedRideLookSummary): string {
  if (!look) return `ride:${mode}`;
  return `ride:${mode}:${look.kind ?? ''}:${look.body ?? ''}:${look.paint ?? ''}:${look.wear ?? 0}:${(look.mods ?? []).join(',')}:${look.scale ?? 1}`;
}

const peerRideSpecs = new Map<string, RideSpec>();

/** Build (and cache) a `RideSpec` reflecting another player's synced paint, body, wear, mods, and scale. */
export function rideSpecFromLook(mode: string, look?: SharedRideLookSummary): RideSpec | null {
  const base = RIDES[mode];
  if (!base) return null;
  if (!look) return base;
  const key = rideLookKey(mode, look);
  const hit = peerRideSpecs.get(key);
  if (hit) return hit;
  let spec: RideSpec = base;
  const paint = look.paint && /^#[0-9a-fA-F]{6}$/.test(look.paint) ? look.paint : '#4f7ea8';
  const other = mode === 'car' && look.kind ? NO_CAR[look.kind]?.(paint) : undefined;
  if (mode === 'car' && other) {
    spec = { ...base, ...other };
  } else if (mode === 'car') {
    const build = (look.kind && CAR_LOOK[look.kind]) || CAR_LOOK.car!;
    const body: CarBody = look.body && VALID_CAR_BODIES.has(look.body as CarBody) ? (look.body as CarBody) : build.body;
    const carScale = typeof look.scale === 'number' && Math.abs(look.scale - 1) >= 0.01 ? Math.max(0.78, Math.min(1.35, look.scale)) : undefined;
    spec = {
      ...base,
      w: carScale ? build.w * carScale : build.w,
      d: carScale ? build.d * carScale : build.d,
      ...(carScale ? { radius: Math.round(base.radius * carScale * 100) / 100 } : {}),
      deck: carDeck({
        body,
        w: build.w,
        d: build.d,
        paint,
        ...(look.mods?.length ? { mods: look.mods } : {}),
        wear: look.wear ?? 0,
        ...(carScale ? { scale: carScale } : {}),
      }),
    };
  } else if (base.deck) {
    spec = { ...base, deck: deckOf(base, paint) };
  }
  if (peerRideSpecs.size > 120) peerRideSpecs.clear();
  peerRideSpecs.set(key, spec);
  return spec;
}

/** How an owned vehicle handles and what it's called. */
export function rideSpecOf(game: Game, v: OwnedVehicle): RideSpec | null {
  const defs = game.content.customRegistry<{ id: string; mode: string; label: string }>('vehicles');
  const def = defs?.get(v.kind);
  const base = def && RIDES[def.mode];
  if (!base || !def) return null;
  const look = CUSTOM_LOOK[v.kind];
  const perf = vehiclePerformanceOf(v);
  const spec: RideSpec = { ...base, ...look };
  const kit = worldKitOf(game.world)?.id;
  const paint = v.paint ?? colours(v.uid).accent;
  const other = def.mode === 'car' ? NO_CAR[v.kind]?.(paint) : undefined;
  if (def.mode === 'car' && !other) {
    const build = CAR_LOOK[v.kind] ?? CAR_LOOK.car!;
    const future = kit === 'sci-fi' || kit === 'station' || kit === 'otherworld';
    const body = future && !v.mods?.includes('offroad-tires') && build.body === 'hatch' ? 'buggy' : build.body;
    const placeDistrict = game.world.places[game.player.location]?.district;
    const trad = placeDistrict ? resolveDistrictTradition(game, placeDistrict) : scaleTraditionById(game.content, worldScaleModeOf(game));
    const carScale = isStandardTradition(trad) ? undefined : Math.max(0.78, Math.min(1.35, trad.occupant.heightM / 1.7));
    Object.assign(spec, {
      w: carScale ? build.w * carScale : build.w,
      d: carScale ? build.d * carScale : build.d,
      ...(carScale ? { radius: Math.round(spec.radius * carScale * 100) / 100 } : {}),
      deck: carDeck({
        ...build,
        body,
        paint,
        mods: v.mods,
        wear: kit === 'ruined' ? 2 : wearOf(v),
        ...(carScale ? { scale: carScale } : {}),
      }),
    });
  } else if (other) Object.assign(spec, other);
  const deck = spec.deck && def.mode !== 'car' && { deck: deckOf(spec, paint) };
  const pulls = spec.deck?.team;
  return {
    ...spec,
    label: v.customName ?? def.label,
    topSpeed: Math.round(spec.topSpeed * perf.speedMult * 100) / 100,
    accel: Math.round(spec.accel * perf.accelMult * 100) / 100,
    brake: Math.round(spec.brake * perf.brakeMult * 100) / 100,
    ...(kit ? { kit } : {}),
    ...deck,
    // The same horses every time.
    ...(pulls ? { team: { ...pulls, coat: teamCoat(pulls.body, v.uid) } } : {}),
  };
}

const animalsOn = (game: Game) => !!game.content.customRegistry('animal-kinds');

/** How an animal carries someone: on its back, or on the cart it pulls. */
export function mountSpec(game: Game, a: Animal): RideSpec | null {
  return kindOf(game, a)?.ride ? { ...(a.cart ? CART_RIDE : HORSE_RIDE), label: a.cart ? `${a.name} and cart` : a.name, animal: a.id } : null;
}

/** The parts of a thing turned to the nearest quarter, for the drawn views. */
export function turnedParts(t: Pick<LooseThing, 'parts' | 'yawRad'>): PropPart[] {
  return turnParts(t.parts, Math.round(t.yawRad / (Math.PI / 2)));
}

const deckOf = (spec: RideSpec, paint: string) =>
  spec.air?.kind === 'skiff'
    ? spec.deck!
    : spec.air
      ? aircraftDeck(spec.air.kind, paint)
      : boatDeck(spec.mode === 'cog' ? 'cog' : 'cabin', spec.w, spec.d, paint);
/** How tall it is, standing there. */
export const tallOf = (spec: RideSpec) =>
  spec.air || spec.deck?.low ? deckTop(spec.deck!) : spec.deck ? 2.2 : spec.by ? 0.5 : spec.mode === 'car' ? 1.5 : 1.1;
const boatLook = (spec: RideSpec, paint: string) =>
  spec.deck ? deckParts(deckOf(spec, paint)) : buildBoat(spec.mode === 'sail' ? 'sail' : 'rowboat', spec.w, spec.d, paint);

/** What the id of a boat anyone may take out starts with, among the loose things. */
export const PUBLIC_BOAT = 'boat:';

/** Boats at the jetties and aircraft on the airfields around a point, or wherever they were last left. */
export function publicBoats(game: Game, open: OpenWorld, x: number, z: number, metres = 200): LooseThing[] {
  const away = boatsAway(game.world);
  const near = open.near(x, z, metres);
  const moored = near.flatMap((c) => c.moorings.map((m) => ({ m, c })));
  // And whatever was taken a long way from where it belongs, and left here.
  for (const [id, at] of Object.entries(away)) {
    if (moored.some(({ m }) => m.id === id) || Math.hypot(at.x - x, at.z - z) > metres) continue;
    const [cx, cy] = id.split(':').map(Number) as [number, number];
    const c = open.chunk(cx, cy);
    const m = c.moorings.find((q) => q.id === id);
    if (m) moored.push({ m, c });
  }
  const aloft: Record<string, string> = { plane: 'hired-plane', helicopter: 'hired-helicopter', skiff: SKIFF };
  return moored.flatMap(({ m, c }): LooseThing[] => {
    if (m.what === 'bay' || boatTakenBy(game, m.id)) return [];
    const at = away[m.id] ?? m;
    const hired = c.town && !c.old;
    const big = c.old || worldKitOf(game.world)?.id === 'medieval' ? 'cog' : hired ? 'hired-launch' : 'launch';
    const spec = RIDES[aloft[m.what] ?? (m.what === 'big-boat' ? big : hired ? 'hired-boat' : 'rowboat')]!;
    return [
      {
        key: `${m.id}:${at.x.toFixed(1)}:${at.z.toFixed(1)}`,
        kind: 'vehicle',
        id: `${PUBLIC_BOAT}${m.id}`,
        label: spec.label,
        x: at.x,
        y: open.groundAt(at.x, at.z),
        z: at.z,
        yawRad: at.yaw,
        w: spec.w,
        d: spec.d,
        h: tallOf(spec),
        parts: boatLook(spec, DEFAULT_PROP_COLORS.accent),
        spec,
      },
    ];
  });
}

export function parkedVehicles(game: Game, open: OpenWorld): LooseThing[] {
  const out: LooseThing[] = [];
  const who = game.player.id;
  const cart = animalsOn(game) ? cartOf(game, who) : null;
  // Still between the shafts, wherever it was left.
  const horse = cart && !cart.at ? Object.values(animalsOf(game.world)).find((a) => a.owner === who && waitsHitched(a)) : undefined;
  const place = horse ? animalAt(game.world, horse) : cart?.at;
  if (place) {
    const spot = horse ? horse.spot : cart?.spot;
    const door = spot ? null : open.doorOf(place);
    const at = spot ?? (door && { ...open.nearestFree(door.x + 4, door.z + 1.8, 1), yaw: Math.PI / 2 });
    const spec = horse && mountSpec(game, horse);
    const { w, d } = CART_RIDE;
    if (at)
      out.push({
        key: `cart:${at.x.toFixed(1)}:${at.z.toFixed(1)}`,
        kind: 'vehicle',
        id: 'cart',
        label: spec ? spec.label : 'Cart',
        ...(spec ? { spec } : {}),
        x: at.x,
        y: open.groundAt(at.x, at.z),
        z: at.z,
        yawRad: at.yaw,
        w,
        d,
        h: 1.3,
        parts: rideLook(CART_RIDE),
      });
  }
  const defs = game.content.customRegistry('vehicles') ? vehicleDefs(game) : null;
  // Cargo vehicles (handcart, ox cart, steam wagon, flatbed lorry, hover hauler, mini digger) work in every setting.
  if (game.content.isLoaded('building')) {
    Object.values(cargoOf(game.world)).forEach((cv, i) => {
      if (cv.rider) return;
      const spec = cargoRideSpec(game, cv);
      const def = cargoDef(game, cv.kind);
      if (!spec || !def) return;
      let at = cv.spot;
      if (!at) {
        const door = cv.at ? open.doorOf(cv.at) : null;
        if (!door) return;
        const free = open.nearestFree(door.x + 2.8 + (i % 3) * 2.4, door.z + 1.8, spec.radius + 0.1);
        if (!free) return;
        at = { ...free, yaw: Math.PI / 2 };
      }
      out.push({
        key: `${CARGO_PREFIX}${cv.uid}:${at.x.toFixed(1)}:${at.z.toFixed(1)}:${cargoContentsHash(containerContents(game, cargoContainerId(cv.uid)))}`,
        kind: 'vehicle',
        id: `${CARGO_PREFIX}${cv.uid}`,
        label: def.label,
        x: at.x,
        y: open.groundAt(at.x, at.z),
        z: at.z,
        yawRad: at.yaw,
        w: def.w,
        d: def.d,
        h: spec.deck ? deckTop(spec.deck) : def.h,
        parts: rideLook(spec),
        spec,
      });
    });
  }
  // Deployed pressurized surface rovers & arcane ley-carriages (work in every setting).
  if (game.content.isLoaded('spacecraft')) {
    const playerGround = game.world.districts[game.world.places[game.player.location]?.district ?? '']?.ground ?? null;
    Object.values(roversOf(game.world)).forEach((rv, i) => {
      if (rv.rider) return;
      if (playerGround && rv.groundId !== playerGround) return;
      const spec = roverRideSpec(game, rv);
      const def = ROVER_DEFS[rv.kind];
      if (!spec || !def) return;
      let at = rv.spot;
      if (!at) {
        const door = open.doorOf(rv.at);
        if (!door) return;
        const free = open.nearestFree(door.x + 3.6 + (i % 3) * 2.8, door.z + 2.2, spec.radius + 0.15);
        if (!free) return;
        at = { ...free, yaw: Math.PI / 2 };
      }
      out.push({
        key: `${ROVER_PREFIX}${rv.uid}:${at.x.toFixed(1)}:${at.z.toFixed(1)}:${rv.charge}`,
        kind: 'vehicle',
        id: `${ROVER_PREFIX}${rv.uid}`,
        label: def.label,
        x: at.x,
        y: open.groundAt(at.x, at.z),
        z: at.z,
        yawRad: at.yaw,
        w: def.w,
        d: def.d,
        h: spec.deck ? deckTop(spec.deck) : def.h,
        parts: rideLook(spec),
        spec,
      });
    });
  }
  if (!defs) return out;
  vehiclesOf(game, game.player.id).forEach((v, i) => {
    const spec = rideSpecOf(game, v);
    // A stolen one is gone; its owner finds out on getting there.
    if (!spec || v.at === null || v.riding || v.stolen || !defs.get(v.kind)?.parks) return;
    let at = v.spot;
    if (!at) {
      const door = open.doorOf(v.at);
      if (!door) return;
      const bay = spec.air && open.bayNear(door.x, door.z, i);
      const free =
        bay ||
        (spec.by
          ? // A new boat waits at the water nearest its place.
            open.waterNear(door.x + (i % 3) * 3, door.z, 'boat', 60, spec.radius + 0.1)
          : open.nearestFree(door.x + 3 + (i % 3) * 2.2, door.z + 1.2, spec.radius + 0.1));
      if (!free) return;
      at = { ...free, yaw: Math.PI / 2 };
    }
    const paint = v.paint ?? colours(v.uid).accent;
    const h = tallOf(spec);
    const baseParts =
      spec.by || spec.air
        ? boatLook(spec, paint)
        : spec.deck || spec.look
          ? rideLook(spec)
          : spec.prop
            ? buildProp(spec.prop, spec.w, spec.d, { ...colours(v.uid), accent: paint, ...(spec.kit ? { kit: spec.kit } : {}) }, 7)
            : [];
    // What is fitted to a car is built into it.
    const whole = spec.by || spec.air || spec.deck ? baseParts : [...baseParts, ...vehicleModOverlayParts(v.mods, spec.w, spec.d, h)];
    const wreck = v.broken && spec.prop ? { id: v.uid, what: 'car' as const, name: '', x: at.x, z: at.z, at: 0, worth: v.broken.worth } : null;
    const modKey = (v.mods ?? []).join(',');
    out.push({
      key: `${v.uid}:${at.x.toFixed(1)}:${at.z.toFixed(1)}:${paint}:${modKey}:${wearOf(v)}${wreck ? ':broken' : ''}`,
      kind: 'vehicle',
      id: v.uid,
      label: spec.label,
      x: at.x,
      y: open.groundAt(at.x, at.z),
      z: at.z,
      yawRad: at.yaw,
      w: spec.w,
      d: spec.d,
      h,
      parts: wreck ? brokenParts('car', whole, wreck, at, false, false) : whole,
      spec,
    });
  });
  return out;
}

/** Things put down in this room, on the floor or on the furniture, or anywhere on the street. */
/** The way back in from a roof. */
export function roofHatch(at: { x: number; y: number; z: number }): LooseThing {
  const wood = '#6e4c33';
  const part = (x: number, y: number, w: number, h: number, d: number, c: string): PropPart => ({ s: 'box', x, y, z: 0, w, h, d, c });
  return {
    key: `hatch:${at.x}:${at.z}`,
    kind: 'hatch',
    id: 'roof',
    label: 'Hatch',
    ...at,
    yawRad: 0,
    w: 1,
    d: 0.9,
    h: 0.16,
    parts: [part(0, 0, 1, 0.1, 0.9, '#46301f'), part(0, 0.1, 0.86, 0.05, 0.76, wood), part(0.28, 0.15, 0.06, 0.03, 0.26, '#3d4046')],
  };
}

const sizes = new WeakMap<object, ItemLook>();
/** A thing that was part of some furniture looks as it did there. */
export function smallLook(look: SmallLook): ItemLook {
  let it = sizes.get(look);
  if (!it) {
    const parts = look as unknown as PropPart[];
    const reach = (p: PropPart) => Math.max(Math.abs(p.x) + p.w / 2, Math.abs(p.z) + p.d / 2);
    sizes.set(look, (it = { parts, size: 2 * Math.max(...parts.map(reach)), h: Math.max(...parts.map((p) => p.y + p.h)) }));
  }
  return it;
}

const labelOfPile = (p: GroundPile) => p.items.map((i) => (i.qty > 1 ? `${i.label} ×${i.qty}` : i.label)).join(', ') || 'Something';

export function thingsOnGround(
  game: Game,
  open: OpenWorld,
  zone: InteriorZone,
  modRoom?: HouseRoomZone | null,
  modSurfaces?: readonly Surface[],
): LooseThing[] {
  const place = game.player.location;
  const outdoors = zone.kind === 'exterior';
  const modPlace = modRoom?.placeId ?? place;
  return groundPiles(game).flatMap((p) => {
    const match = outdoors
      ? p.room === null || (!!modRoom && p.place === modPlace && p.room === modRoom.roomId)
      : p.place === place && p.room === zone.room.id;
    if (!match) return [];
    const h = hashText(p.id + p.place);
    let at = { x: p.x ?? 0, z: p.z ?? 0 };
    if (p.x === undefined || p.z === undefined) {
      // Put down in a view without positions: somewhere sensible and always the same.
      const door = outdoors ? open.doorOf(p.place) : null;
      if (outdoors && !door) return [];
      const spread = { x: ((h % 100) / 100 - 0.5) * 2.4, z: (((h >>> 8) % 100) / 100) * 1.4 };
      at = door
        ? open.nearestFree(door.x + spread.x, door.z + 1 + spread.z, 0.3)
        : zone.clampPosition(zone.bounds.minX * 0.4 + spread.x, zone.bounds.maxZ * 0.3 + spread.z, 0.2);
    }
    // If the furniture it stood on has gone, it's on the floor.
    const top = p.up ? (outdoors ? (modSurfaces ? surfaceAtList(modSurfaces, at.x, at.z) : null) : surfaceAt(zone.plan, at.x, at.z)) : null;
    // Against a wall it ends up in front of it.
    if (!top && p.y === undefined) at = outdoors ? open.nearestFree(at.x, at.z, 0.15) : zone.clampPosition(at.x, at.z, 0.2);
    const [first] = p.items;
    // One thing by itself, or a stack of what is stacked.
    const only = p.items.length === 1 && (first!.qty === 1 || stacks(game.content.items.get(first!.id))) ? first!.id : null;
    const look = p.look ? smallLook(p.look) : only ? itemLook(game.content.items.get(only), only, first!.qty) : null;
    const parts = look?.parts ?? buildProp('parcel', 0.42, 0.3, DEFAULT_PROP_COLORS, h);
    const ground = outdoors && p.room === null ? open.groundAt(at.x, at.z) : (modRoom?.floorY ?? 0);
    // A height is counted from the ground. Without one it lies on the floor of the house it is in.
    const floorY =
      ground +
      (outdoors && p.room === null && p.y === undefined ? Math.max(0, (open.houseAt(at.x, at.z, ground + 0.3)?.floorY ?? ground) - ground) : 0);
    // Only who is in the room can tell that the furniture is gone.
    const gone =
      p.up && !top && (!outdoors || (!!modRoom && at.x > modRoom.minX && at.x < modRoom.maxX && at.z > modRoom.minZ && at.z < modRoom.maxZ));
    // It came to rest by itself: exactly there, and like that. What it lay on may have gone since.
    if (p.y !== undefined && !gone) {
      const { lie, w, h: tall, d } = lieOf(parts, p.tilt ? [...p.tilt] : [0, 0, 0, 1]);
      const yawRad = ((p.turns ?? 0) * Math.PI) / 2;
      const over = rotated(lie.x, lie.z, yawRad);
      return [
        {
          key: `${p.id}:${only}${look ? Math.min(9, first!.qty) : ''}:${at.x}:${at.z}:${p.y}:${p.tilt?.join()}:${p.turns ?? 0}`,
          kind: 'item' as const,
          id: p.id,
          label: labelOfPile(p),
          x: at.x - over.x,
          y: floorY + p.y - lie.y,
          z: at.z - over.z,
          ...(top ? { on: { x: top.x, z: top.z, w: top.w, d: top.d } } : {}),
          yawRad,
          lie,
          w,
          h: tall,
          d,
          parts,
        },
      ];
    }
    return [
      {
        key: `${p.id}:${only}${look ? Math.min(9, first!.qty) : ''}:${at.x.toFixed(2)}:${at.z.toFixed(2)}:${top?.y ?? 0}`,
        kind: 'item' as const,
        id: p.id,
        label: labelOfPile(p),
        ...at,
        y: top?.y ?? floorY,
        ...(top ? { on: { x: top.x, z: top.z, w: top.w, d: top.d } } : {}),
        yawRad: ((p.turns ?? 0) * Math.PI) / 2,
        w: look?.size ?? 0.42,
        d: look?.size ?? 0.3,
        h: look?.h ?? 0.4,
        parts,
      },
    ];
  });
}

/** Why the player can't ride this one, or null. */
export function rideBlocked(game: Game, spec: RideSpec): string | null {
  if (spec.animal) {
    const a = animalsOf(game.world)[spec.animal];
    return a ? rideReason(game, a, game.player.id) : 'It has wandered off.';
  }
  const ok = rideCheck(game, game.player.id, spec.mode);
  return ok === true ? null : ok;
}
