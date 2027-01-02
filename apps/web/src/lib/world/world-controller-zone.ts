// Extracted from world-controller.ts (safe-refactor slice; original file re-exports all public symbols).
import type { BuiltSpot, Ray } from './room-arrange';
import { belongingsOf, draftIn, layoutStamp, liftedNow, poseOf, type Belongings, type Pose as PieceAt, type StandingPiece } from './arranged-room';
import { besideBoxes, liesAt, lyingBox, madeParts, roundLying } from './fallen-pieces';
import type { Quat } from '../physics/solid';
import { madeSize, spinParts } from './facing';
import {
  designOf,
  designStamp,
  furnitureBookOf,
  furnitureDefOf,
  fromPiece,
  furnitureLabel,
  type FurnitureBook,
  applyCollisionWear,
  forceOf,
  HUMAN_PUSH_N,
  LABOUR,
  backedAt,
  blockedLateralsIn,
  blockedSewer,
  cutIn,
  hotWaterAt,
  indoorClimate,
  parseLateralTag,
  sewerDistrict,
  sewerStreetOf,
  shopFullnessOf,
  animalsOf,
  gravityAt,
  lendsAHand,
  physicsRulesOf,
} from '@lifesim/bundled';
import { atmosphereAudio } from './atmosphere-audio';
import { LineClimb, type PoleSpec, type WireSpanSpec } from './line-climb';
import { chimneyMovers, hazardMovers, industryMovers, launchMovers, stationMovers, workshopMovers } from './station-movers';
import { sanitationMovers, waterMovers } from './water-scene';
import { reducedMotionNow } from '../display';
import type { Duel } from './duel';
import { Angler, HAND, type CastSpot, type Tackle } from './angling';
import { BOUGH_S, boughsFalling, cutTreeParts, cutTreesAround, FALL_S, justFell } from './cut-trees';
import { bedsAround } from './growing';
import { scuffleStance, squaredUp } from './scuffle';
import {
  canFitInDeck,
  deckBody,
  deckTop,
  keepOnDeck,
  nearestSeat,
  onDeckToWorld,
  seatToward,
  takesGuests,
  walkDeck,
  worldToDeck,
  type Aboard,
  type Deck,
} from './decks';
import { findClimbSurface, planVault, stepVault, type VaultState } from './climb-vault';
import { transitMoversFromVehicles, transitVehiclesForStops, type TransitStop, type TransitVehicle } from './transit-lines';
import { Balance, FIRM, footingAt, SeenPuddles, underfoot, type Footing } from './grip';
import { SeenDrawings } from './seen-drawings';
import { TownWalls } from './town-walls';
import type { ShownDrawing } from './drawn-walls';
import { SeenStains } from './leave-marks';
import { shardsOnGround } from './shard-parts';
import type { ShownStain } from './stain-shapes';
import { FightFx, type Blob } from './fight-fx';
import type { Stance } from './fight-body';
import { AFLOAT, isSwimming, WADE, type GoingBy } from './in-water';
import {
  cutTrees,
  isWholeTree,
  boatOf,
  droneKind,
  groundAt,
  droneOf,
  keepDrone,
  farOut,
  OPEN_SPACE,
  portsOf,
  type PortDef,
  type Space,
  spaceOf as skyOf,
  whyNoSpace,
  worldMapChunkDb,
  courtOf,
  currentRoomOf,
  currentSpotOf,
  enterRoom,
  enterSpot,
  floorplanOfPlace,
  houseOfPlace,
  lieOfHouse,
  parkCargoVehicle,
  parkRover,
  parkVehicle,
  ridingCargo,
  ridingRover,
  pinTownPlan,
  roomFurniture,
  groundPiles,
  loosen,
  leaveBoat,
  leaveMount,
  riddenBy,
  type Surface,
  roomsOfPlace,
  factionsOf,
  setWorldPosition,
  roomKitOf,
  settleStreet,
  spotsOfRoom,
  swimEffort,
  swimOf,
  diveOf,
  type Dive,
  vehiclesOf,
  jetOf,
  overNothing,
  SPACEWALK,
  suitOf,
  TANK,
  TETHER_M,
  heldOf,
  whyNoWayOut,
  wetnessOf,
  worldPositionOf,
  type FloorplanRoom,
  type StreetLeg,
  type Swim,
  type WorldKitId,
  type RoadUser,
  type WorldPosition,
  type Slip,
  type WildPlant,
  architectureForTradition,
  canClimbNarrowAccess,
  doorClearanceFor,
  furnitureFitsOccupant,
  isStandardTradition,
  occupantProfileForCharacter,
  resolveBuildingTradition,
  scaleTraditionsOf,
  type ArchitectureMetrics,
  type FurnitureFitTag,
  type OccupantProfile,
} from '@lifesim/bundled';
import type { Game, Place, RoomDef, RoomSpotDef } from '@lifesim/engine';
import { garmentSpace, roomDimensions, type GarmentSpace } from '../garment-space';
import { planCarryPath, roomObstacles } from '../garment-route';
import { buildRoomActivityStations, type ActivityStation } from './activity-stations';
import { within, type Cell } from './cells';
import { benchIn, benchOf, cellFor, cellsOf, heldLook, heldThings, stocksSpot, tableOf } from './held-here';
import { lookOf, smallOn } from './small-parts';
import { lieOf, yawed } from './tilted';
import { houseEntrySpot, type HouseRoomZone } from './house-furnish';
import { bookOf } from './house-scene';
import { CHUNK_METRES, OpenWorld, type OutdoorDoor } from './open-world';
import { designStations, restHeightAt, servesAs, type Unplaced } from './furniture-parts';
import { actPerch, SEAT_SURFACE, type ActPerchOptions, type Perch } from './perches';
import { roomForAct, type ActPlace } from './player-act';
import { Residents } from './residents';
import { floorKind, resolveRoomTemplateKind, roomTheme } from './room-themes';
import { turnParts } from './prop-parts';
import { BLOCKAGE, buildScenePlan, planWithout, propColorsFor, standingIn, type PlacedProp, type ScenePlan } from './scene-plan';
import { surfacesOf, tableGames } from './surfaces';
import {
  cargoRideSpec,
  mountSpec,
  roverRideSpec,
  parkedVehicles,
  PUBLIC_BOAT,
  publicBoats,
  rideSpecOf,
  tallOf,
  roofHatch,
  thingsOnGround,
  wearOf,
  type LooseThing,
} from './street-things';
import { Height, type AirInput } from './leaving-ground';
import { carBoxes, streetMovers, trafficDeckOf, trafficOf, type StreetMover, DRIVERS_SEEN, pulledInTraffic } from './street-traffic';
import { CARAVAN_TEAM } from './caravan-props';
import { teamCoat, teamReach, Teams, type Pulled } from './teams';
import { coatNear } from './animal-body';
import { AnimalsAround, type AnimalSeen } from './animals-around';
import { SeaLife } from './sea-life';
import { Wildlife, type Creature } from './wildlife';
import type { Rod } from './fight-shoot';
import { TreeClimb } from './in-a-tree';
import { FrameClimb, type LadderSpec } from './house-climb';
import { DroneFlight, droneMover, type SeenDrone } from './drones';
import { COMES_OUT, HOOK_M, spaceAround, spaceMiddle, type SpaceAround } from './space-around';
import { clearView, handsFrom, hullAt, lineOf, lockOf, Loose, outThere, REACH_M, SUIT_R, wayRound, type OutThere } from './open-space';
import { aloftRide, stepDrift, stepFlight, type Sky, type Stick } from './flying';
import { boxesFor, canShift } from './shove';
import { lyingAt } from './room-piles';
import { flight, Hands, pointedAt, topUnder, type HandsEnv, type Holder } from './hands-on';
import type { HandsAt } from './hand-body';
import type { JointWorldMap } from '../rig3d/rig3d-types';
import { hashText } from './prop-parts';
import { ThingPhysics, type Around } from './thing-physics';
import { Tumbles, type Knocked } from './tumbles';
import type { Flung, OffBalance } from './ragdoll';
import { RoomPushing, type HoldNow, type Pushed, type PushInput, type Someone } from './room-pushing';
import { shovable, Shoving, shoves } from './shoving';
import { rideLook, RIDES, stepRide, teamOf, TIPPED, tips, type RideSpec, type RideState } from './vehicles';
import { along, approachOf, flightIn, floorIn, guardsOf, mouthOf, progress, runBetween, shiftBetween, STRIP, type Flight } from './stairs';
import type { WorldAABB, WorldPortal, ZoneProvider } from './world-interfaces';
import type { WorldController } from './world-controller';

/** Metres a second on foot: a brisk walk out of doors, an easy one in a room. */
export const STREET_WALK = 2.05;
/** Standing at a table this long, people put their hands on it. */
export const LEANS_AFTER_S = 2.5;
export const ROOM_WALK = 1.6;

export type WorldPosture = 'stand' | 'sit' | 'lie' | 'kneel';
export type WorldLocomotion = 'idle' | 'walk' | 'run';

export interface WorldActorState {
  id: string;
  name: string;
  kind: 'player' | 'npc' | 'companion' | 'peer';
  roomId: string;
  spotId?: string;
  x: number;
  y: number;
  z: number;
  /** Swimming under water: how far they point down, in radians. */
  pitchRad?: number;
  /** How high the surface is of the water they are standing or swimming in. */
  water?: number;
  yawRad: number;
  posture: WorldPosture;
  locomotion: WorldLocomotion;
  wearMode: string;
  pronouns?: string;
  vx?: number;
  vz?: number;
  speedMps?: number;
  forwardSpeedMps?: number;
  strafeSpeedMps?: number;
  angularVelRadPerSec?: number;
  distanceDeltaM?: number;
  /** What their body is doing while they stand, sit or lie there. */
  motion?: string;
  /** Sword and shield in hand: how they stand right now. */
  stance?: Stance;
  /** Where their hands are, when those are on something. */
  hands?: HandsAt;
  /** Compact summary of the item a remote peer is visibly holding. */
  heldItem?: { id: string; label: string; twoHanded: boolean; kind?: string; color?: string };
  /** Falling, or getting up again: where every joint of them is, in their own terms. */
  limp?: JointWorldMap;
  /** About to lose their balance, and which way. */
  sway?: OffBalance;
  /** The height of what is under them, when they are above it. */
  floorY?: number;
  /** What they ride, and where they are if it has a deck. */
  rides?: { spec: RideSpec; at?: { x: number; z: number; yaw: number } };
  /** The same in words: "cooking". */
  doing?: string;
  /** Physical standing height in metres (defaults to 1.70 m standard). */
  physicalHeightM?: number;
  /** Stride speed multiplier relative to a 1.70 m standard human. */
  strideScale?: number;
  /** True while stooping through a low doorway. */
  ducking?: boolean;
  /** Physical seat height when resting on scaled furniture or vehicle deck. */
  seatHeightM?: number;
}

export interface WorldMoveInput extends AirInput {
  moveX?: number;
  moveZ?: number;
  sprint?: boolean;
  /** Optional camera look yaw (world rad) used when `strafeMode` is enabled (first-person POV). */
  facingYawRad?: number;
  /** Keep body aligned to `facingYawRad` and strafe/backpedal instead of turning into travel vector. */
  strafeMode?: boolean;
  /** Driving with a chase camera: -1..1 along the nose and to the right. Without these, a vehicle steers toward moveX/moveZ. */
  throttle?: number;
  steer?: number;
  /** The key or stick for forward, from -1 to 1, whichever way that is just now: up and down a trunk. */
  ahead?: number;
}

/** Where the player is on the street. Kept per game, so every view mode carries on from the same spot. */
/** How near something on the bottom has to be to look through it. */
export const SEARCH_M = 8;

/** What somebody rides, and where on it they are. */
export interface Riding {
  spec: RideSpec;
  state: RideState;
  /** Up from the wheel, and about on its deck. */
  aboard?: Aboard | null;
  /** With nobody at the wheel, how hard it goes on by itself: 0 is lying still. */
  cruise?: number;
  /** Somebody else's, who sails it: their id among the players here. */
  guestOf?: string;
  /** Set when riding a public transit vehicle or rail car (driver retains helm). */
  transitId?: string;
}
/** Room for the head of a horse in harness. */
export const NOSE = 0.4;
/** What another player rides nearby. */
export interface OthersRide {
  id: string;
  /** Whose it is. */
  name: string;
  spec: RideSpec;
  state: RideState;
  /** Whether anyone is there to be a guest of. */
  open: boolean;
  /** Cache key for customized paint/body/wear/mods so movers refresh per look. */
  lookKey?: string;
}
/** How high it is: in the air where it flies, and otherwise on the ground there. */
export const rideHeight = (state: RideState, ground: (x: number, z: number) => number): number => state.y ?? ground(state.x, state.z);
/** What it goes by right now: a plane in the air is stopped by other things than one on its wheels. */
export const byOf = (ride: Riding): GoingBy | undefined => (aloftRide(ride.state) ? 'craft' : ride.spec.by);
export interface OutsideState {
  open: OpenWorld;
  /** Vehicles run into, pushed or towed. */
  shoving: Shoving;
  /** Furniture pushed about indoors. */
  pushing: RoomPushing;
  /** Loose things that fall, roll and are kicked about. */
  tumbling: ThingPhysics;
  /** People who stumble, fall and get up. */
  tumbles: Tumbles;
  /** What they have in their hands. */
  hands: Hands;
  active: boolean;
  /** The game location this position belongs to. */
  placeId: string;
  x: number;
  z: number;
  yawRad: number;
  /** Above the ground: on a roof, or in the air when `flying`. */
  up: number;
  flying: boolean;
  /** Under the water, how far below floating; and how much of a breath is left, 0 to 1. */
  deep: number;
  breath: number;
  /** In open space: on the end of the line. */
  line: boolean;
  ride: Riding | null;
  /** What the player has sent out and is steering from where they stand. */
  drone?: DroneFlight | null;
  /** The tree they are up in. */
  tree?: string;
  /** Where a vehicle was just left, until that is saved. */
  left: { x: number; z: number; yaw: number } | null;
  /** Animals within reach, which the game can't see for itself. */
  beside: string[];
  /** The last spot indoors, so changing the view doesn't move you. */
  inside: { zoneId: string; spotId?: string; x: number; z: number; yawRad: number } | null;
  /** Movement since it was last saved. */
  legs: Record<string, StreetLeg>;
  owed: number;
  /** Active controller bound to this game (for 1-click room navigation from menus). */
  controller?: WorldController;
}
const outsideOf = new WeakMap<Game, OutsideState>();

/** Street position for the map and other read-only observers. */
export function streetPosition(game: Game): { x: number; z: number; yawRad: number; riding: string | null } | null {
  // Nobody has walked about in this world yet: no reason to build its streets for an answer.
  if (!outsideOf.has(game) && !worldPositionOf(game.world)) return null;
  const o = openOutside(game);
  return o.active && o.placeId === game.player.location ? { x: o.x, z: o.z, yawRad: o.yawRad, riding: o.ride?.spec.label ?? null } : null;
}

import { evaluateActionLocationGate, type LocationGateResult } from './action-location-gate';
import type { WorldViewMode } from './world-view-mode';

/** True when the player is on the open street (not inside a walkable building on foot). */
export function isOnStreet(game: Game): boolean {
  const o = outsideOf.get(game);
  if (!o) {
    const saved = worldPositionOf(game.world);
    return !!saved && saved.room === null;
  }
  if (!o.active || o.placeId !== game.player.location) return false;
  return !!o.ride || !o.open.houseAt(o.x, o.z, o.open.groundAt(o.x, o.z) + o.up);
}

/** Check physical-location gating for `actionId` against the game's live open-world position (Text/VN always allowed). */
export function locationGateForGame(game: Game, actionId: string, worldViewMode: WorldViewMode): LocationGateResult {
  const o = outsideOf.get(game);
  const outdoors = isOnStreet(game);
  const inHouse = o?.active ? o.open.houseAt(o.x, o.z, o.open.groundAt(o.x, o.z) + o.up) : null;
  const nearWorkshop = outdoors && o?.active ? o.open.workshopsNear(o.x, o.z, 8).length > 0 : false;
  const nearHearth =
    outdoors && o?.active
      ? o.open
          .near(o.x, o.z, 5)
          .flatMap((c) => c.objects)
          .some((obj) => /fire|hearth|camp|stove/i.test(obj.kind) && Math.hypot(obj.x - o.x, obj.z - o.z) < 4.5)
      : false;
  const activePlaceId = inHouse?.placeId ?? game.player.location;
  const activePlace = activePlaceId ? game.world.places[activePlaceId] : undefined;
  const curRoom = activePlaceId ? currentRoomOf(game, activePlaceId) : undefined;
  const bAt = o?.active && inHouse ? o.open.buildingAt(o.x, o.z, o.open.groundAt(o.x, o.z) + o.up) : null;
  const insideRooms = bAt?.rooms?.length
    ? bAt.rooms.map((r) => ({ roomId: r.roomId, roomName: r.roomName, kind: r.kind }))
    : activePlace
      ? roomsOfPlace(activePlace).map((r) => ({ roomId: r.id, roomName: r.name, kind: r.kind }))
      : undefined;
  return evaluateActionLocationGate(game, actionId, {
    worldViewMode,
    outdoors,
    insideBuildingPlaceId: inHouse?.placeId ?? null,
    insideBuildingLabel: inHouse?.placeId ? (game.world.places[inHouse.placeId]?.name ?? null) : null,
    insideRoomKind: inHouse?.kind ?? curRoom?.kind ?? null,
    insideRoomName: inHouse?.roomName ?? curRoom?.name ?? null,
    ...(insideRooms ? { insideRooms } : {}),
    onDeck: !!o?.active && !!o.ride?.aboard,
    nearHearth,
    nearWorkshop,
  });
}

/** Walk the player into another room of the current building (keeping open-world avatar & room state synced). */
export function goToBuildingRoomForGame(game: Game, roomId: string): boolean {
  const o = outsideOf.get(game);
  const placeId = game.player.location;
  if (o?.controller && o.active) {
    const ok = o.controller.walkIntoBuildingRoom(placeId, roomId);
    if (ok) {
      recordWorldPosition(game);
      return true;
    }
  }
  const place = game.world.places[placeId];
  if (!place) return false;
  return enterRoom(game, placeId, roomId);
}

/** Both hands on the bar of a cart, or flat against the back of a car. */
/** Hands that have just pushed something away: further out, and then down again. */
export const outward = (at: HandsAt, left: number): HandsAt => {
  const go = (p?: { x: number; y: number; z: number }) => p && { x: p.x, y: p.y * (0.55 + 0.45 * left), z: p.z + 0.16 * Math.sin(left * Math.PI) };
  return { left: go(at.left), right: go(at.right) } as HandsAt;
};
export const HANDS_ON_CART: HandsAt = { left: { x: 0.22, y: 0.96, z: 0.4 }, right: { x: -0.22, y: 0.96, z: 0.4 } };

/** Pick up the saved spot, the first time anything asks where this life is standing. */
export function openOutside(game: Game): OutsideState {
  const known = outsideOf.get(game);
  if (known) return known;
  const open = new OpenWorld(game.world, game.content.customRegistry<WildPlant>('wild-plants')?.all(), bookOf(game), scaleTraditionsOf(game.content));
  const tumbling = new ThingPhysics(game, () => out.controller?.syncFromGame(false));
  const out: OutsideState = {
    open,
    shoving: new Shoving(game, open),
    pushing: new RoomPushing(game, () => out.controller?.syncFromGame(false), tumbling),
    tumbling,
    tumbles: new Tumbles(game, tumbling),
    hands: new Hands(game, tumbling),
    active: false,
    placeId: '',
    x: 0,
    z: 0,
    yawRad: 0,
    up: 0,
    flying: false,
    deep: 0,
    breath: 1,
    line: true,
    ride: null,
    left: null,
    beside: [],
    inside: null,
    legs: {},
    owed: 0,
  };
  outsideOf.set(game, out);
  const saved = worldPositionOf(game.world);
  if (!saved) {
    const startBldg = out.open.buildingOf(game.player.location);
    if (startBldg && !startBldg.solid && startBldg.lod?.interiorBuilder) {
      const rooms = startBldg.lod.interiorBuilder().rooms;
      const curRoomId = currentRoomOf(game, game.player.location)?.id;
      const rm = rooms.find((r) => r.roomId === curRoomId) ?? rooms.find((r) => r.level === 0) ?? rooms[0];
      if (rm) {
        const rx = (rm.minX + rm.maxX) / 2;
        const rz = (rm.minZ + rm.maxZ) / 2;
        const spot = out.open.nearestFree(rx, rz, 0.34);
        Object.assign(out, {
          active: true,
          placeId: game.player.location,
          x: spot.x,
          z: spot.z,
          yawRad: 0,
          up: rm.floorY,
          flying: false,
        });
      }
    }
    return out;
  }
  out.placeId = saved.place;
  if (saved.room !== null) {
    out.inside = { zoneId: `${saved.place}:${saved.room}`, x: saved.x, z: saved.z, yawRad: saved.yaw };
    return out;
  }
  if (saved.loose) {
    Object.assign(out, { active: true, x: saved.x, z: saved.z, yawRad: saved.yaw, up: saved.up ?? 0, line: saved.line !== false });
    return out;
  }
  if (saved.tree && saved.up) {
    Object.assign(out, { active: true, x: saved.x, z: saved.z, yawRad: saved.yaw, up: saved.up, tree: saved.tree });
    return out;
  }
  const mine = vehiclesOf(game, game.player.id).find((v) => v.riding);
  const cargoRidden = ridingCargo(game, game.player.id);
  const roverRidden = ridingRover(game.world, game.player.id);
  const horse = saved.ride ? riddenBy(game, game.player.id) : null;
  const spec = horse
    ? mountSpec(game, horse)
    : roverRidden
      ? roverRideSpec(game, roverRidden)
      : cargoRidden
        ? cargoRideSpec(game, cargoRidden)
        : saved.ride
          ? ((mine && rideSpecOf(game, mine)) ?? RIDES[saved.ride] ?? null)
          : null;
  // If something stands there now, step aside.
  const up = spec ? 0 : (saved.up ?? 0);
  const free = up !== 0 && !out.open.blocked(saved.x, saved.z, 0.3, out.open.groundAt(saved.x, saved.z) + up, saved.flying ? 'air' : 'foot');
  if (saved.deep && !spec) {
    const y = out.open.groundAt(saved.x, saved.z) - AFLOAT - saved.deep;
    if (!out.open.blocked(saved.x, saved.z, 0.3, y, 'dive') && y > out.open.bedAt(saved.x, saved.z, y) - 0.3) {
      Object.assign(out, {
        active: true,
        x: saved.x,
        z: saved.z,
        yawRad: saved.yaw,
        deep: saved.deep,
        breath: saved.breath ?? 1,
        up: -AFLOAT - saved.deep,
      });
      return out;
    }
  }
  const by = spec ? spec.by : out.open.depthAt(saved.x, saved.z) > 0 ? 'swim' : 'foot';
  const flown = spec?.air && saved.up ? saved.up : 0;
  let keptUp = free ? up : 0;
  let keptFly = free && !!saved.flying;
  let at = free || flown ? { x: saved.x, z: saved.z } : out.open.nearestFree(saved.x, saved.z, spec ? spec.radius : 0.34, by);
  if (!free && up !== 0 && !spec) {
    const baseY = out.open.groundAt(saved.x, saved.z) + up;
    const atUp = out.open.nearestFree(saved.x, saved.z, 0.34, by, baseY);
    if (!out.open.blocked(atUp.x, atUp.z, 0.3, baseY, by) && (saved.flying || out.open.floorAt(atUp.x, atUp.z, baseY) >= baseY - 0.5)) {
      at = atUp;
      keptUp = baseY - out.open.groundAt(atUp.x, atUp.z);
      keptFly = !!saved.flying;
    }
  }
  Object.assign(out, { active: true, ...at, yawRad: saved.yaw, up: keptUp, flying: keptFly });
  if (spec) {
    out.ride = { spec, state: { ...at, yawRad: saved.yaw, speed: 0 } };
    if (flown) {
      // Still up there, and going as it was: over whatever may have been built since.
      const y = Math.max(out.open.groundAt(at.x, at.z) + flown, out.open.topOver(at.x, at.z, spec.radius) + 1);
      Object.assign(out.ride.state, { y, vy: 0, spin: 1, speed: spec.air!.kind === 'plane' ? spec.easy! : 0 });
      if (saved.aboard && spec.air!.kind === 'plane') out.ride.cruise = 1;
    }
    if (spec.deck && saved.aboard) {
      const { x, z, yaw } = saved.aboard;
      out.ride.aboard = { ...keepOnDeck(spec.deck, { x, z }), yaw, vx: 0, vz: 0, ...(spec.deck.low ? { sits: true } : {}) };
    }
  }
  return out;
}

export const round = (n: number) => Math.round(n * 100) / 100;

/** Whatever is being pushed about or falling comes to rest now: before they do something else, or leave. */
export function settlePushing(game: Game): void {
  const out = outsideOf.get(game);
  // The furniture first: what has fallen off it lies somewhere else by now.
  out?.pushing.settle();
  // What is in hand but not theirs is put down where it is.
  out?.hands.letFall();
  out?.tumbling.settle();
}

/**
 * Write where the player is into the game, so saves, other views and the game's own rules see it. Also parks a
 * vehicle that was got off, and charges a finished journey. Does nothing when nothing changed.
 */
/** How much of the way to as high as it goes a skiff has to be to leave the air behind. */
export const THIN = 0.62;

export function recordWorldPosition(game: Game): void {
  const kept = outsideOf.get(game);
  kept?.shoving.record();
  const sent = droneOf(game.world);
  if (kept?.drone && sent) keepDrone(game, game.player.id, kept.drone.saved(sent, kept.open));
  // A guest on somebody else's deck is saved as being there, and not as having a boat.
  const guest = kept?.ride?.guestOf && kept.ride.spec.deck ? onDeckToWorld(kept.ride.state, kept.ride.aboard ?? kept.ride.spec.deck.helm) : null;
  const out = kept && guest ? { ...kept, ...guest, ride: null } : kept;
  // Never seen in a view, or the game moved the player and no view has caught up: nothing known to write.
  if (!out || out.placeId !== game.player.location) return;
  pinTownPlan(game);
  const was = worldPositionOf(game.world);
  let next: WorldPosition;
  const loose = out.active && !kept?.ride && out.open.isVoid(out.x, out.z);
  if (out.active) {
    const legs = { ...was?.legs };
    for (const [mode, leg] of Object.entries(out.legs)) {
      const sum = { min: (legs[mode]?.min ?? 0) + leg.min, m: (legs[mode]?.m ?? 0) + leg.m };
      legs[mode] = { min: round(sum.min), m: round(sum.m) };
    }
    const owed = round((was?.owed ?? 0) + out.owed);
    const sunken = out.deep > 0.05 ? out.open.sunkenNear(out.x, out.z, SEARCH_M) : null;
    const boat = out.ride
      ? undefined
      : // Only a few steps round: further off it would build streets nobody is looking at, at every save.
        publicBoats(game, out.open, out.x, out.z, 6)
          .find((b) => Math.hypot(b.x - out.x, b.z - out.z) < 6)
          ?.id.slice(PUBLIC_BOAT.length);
    next = {
      place: out.placeId,
      room: null,
      x: round(out.x),
      z: round(out.z),
      yaw: round(out.yawRad),
      ...(out.ride ? { ride: out.ride.spec.mode } : {}),
      ...(out.ride?.aboard ? { aboard: { x: round(out.ride.aboard.x), z: round(out.ride.aboard.z), yaw: round(out.ride.aboard.yaw) } } : {}),
      ...(kept?.ride?.spec.sealed ? { sealed: true as const } : {}),
      ...(loose
        ? { up: round(out.up), loose: true as const, line: out.line }
        : out.ride?.state.y !== undefined
          ? { up: round(Math.max(0.1, out.ride.state.y - out.open.groundAt(out.x, out.z))) }
          : !out.ride && (out.up > 0.3 || out.up < -0.3)
            ? { up: round(out.up), ...(out.flying ? { flying: true } : {}), ...(out.tree ? { tree: out.tree } : {}) }
            : {}),
      ...(out.beside.length ? { beside: out.beside } : {}),
      ...(!out.ride && !loose && out.up < 1 && out.open.waterNear(out.x, out.z, 'swim', 3) ? { shore: true as const } : {}),
      ...(boat ? { boat } : {}),
      ...(out.deep > 0.05 ? { deep: round(out.deep) } : {}),
      ...(out.breath < 1 ? { breath: round(out.breath) } : {}),
      ...(sunken ? { sunken: { id: sunken.id, what: sunken.what } } : {}),
      ...(Object.keys(legs).length ? { legs } : {}),
      ...(owed ? { owed } : {}),
    };
  } else {
    if (!out.inside) return;
    const room = out.inside.zoneId.slice(out.placeId.length + 1);
    const legs = { ...was?.legs };
    for (const [mode, leg] of Object.entries(out.legs))
      legs[mode] = { min: round((legs[mode]?.min ?? 0) + leg.min), m: round((legs[mode]?.m ?? 0) + leg.m) };
    const owed = round((was?.owed ?? 0) + out.owed);
    next = {
      place: out.placeId,
      room,
      x: round(out.inside.x),
      z: round(out.inside.z),
      yaw: round(out.inside.yawRad),
      ...(Object.keys(legs).length ? { legs } : {}),
      ...(owed ? { owed } : {}),
    };
  }
  kept!.legs = {};
  kept!.owed = 0;
  const same =
    was &&
    was.room === next.room &&
    was.ride === next.ride &&
    !!was.flying === !!next.flying &&
    was.shore === next.shore &&
    was.boat === next.boat &&
    was.tree === next.tree &&
    !!was.aboard === !!next.aboard &&
    Math.hypot((was.aboard?.x ?? 0) - (next.aboard?.x ?? 0), (was.aboard?.z ?? 0) - (next.aboard?.z ?? 0)) < 0.5 &&
    was.loose === next.loose &&
    was.line === next.line &&
    (was.beside ?? []).join() === (next.beside ?? []).join() &&
    Math.hypot(was.x - next.x, was.z - next.z, (was.up ?? 0) - (next.up ?? 0)) < 0.5;
  if (!same || JSON.stringify(was.legs) !== JSON.stringify(next.legs)) setWorldPosition(game, next);
  if (next.ride) return;
  if (riddenBy(game, game.player.id)) {
    const spot = out.left ?? { x: round(out.x), z: round(out.z), yaw: round(out.yawRad) };
    leaveMount(game, game.player.id, spot, out.open.doorsNear(spot.x, spot.z, 60).find((d) => game.world.places[d.placeId])?.placeId);
  }
  if (boatOf(game, game.player.id)) leaveBoat(game, game.player.id, out.left ?? { x: round(out.x), z: round(out.z), yaw: round(out.yawRad) });
  if (vehiclesOf(game, game.player.id).some((v) => v.riding)) {
    const spot = out.left ?? { x: round(out.x), z: round(out.z), yaw: round(out.yawRad) };
    // It counts as parked at whatever it stands in front of.
    parkVehicle(game, game.player.id, spot, out.open.doorsNear(spot.x, spot.z, 60).find((d) => game.world.places[d.placeId])?.placeId);
  }
  if (ridingCargo(game, game.player.id)) {
    const spot = out.left ?? { x: round(out.x), z: round(out.z), yaw: round(out.yawRad) };
    parkCargoVehicle(game, game.player.id, spot, out.open.doorsNear(spot.x, spot.z, 60).find((d) => game.world.places[d.placeId])?.placeId);
  }
  if (ridingRover(game.world, game.player.id)) {
    const spot = out.left ?? { x: round(out.x), z: round(out.z), yaw: round(out.yawRad) };
    parkRover(game, game.player.id, spot, out.open.doorsNear(spot.x, spot.z, 60).find((d) => game.world.places[d.placeId])?.placeId);
  }
  out.left = null;
  // Back indoors, or off the ride: that journey is over.
  if (next.room !== null || Object.keys(next.legs ?? {}).some((m) => m !== 'walk')) settleStreet(game);
}

export function stepShortestAngleYaw(currentYaw: number, targetYaw: number, maxDeltaRad: number): { yawRad: number; deltaRad: number } {
  const twoPi = Math.PI * 2;
  let diff = (targetYaw - currentYaw) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  else if (diff < -Math.PI) diff += twoPi;
  const step = Math.max(-maxDeltaRad, Math.min(maxDeltaRad, diff));
  return { yawRad: currentYaw + step, deltaRad: step };
}

/** A room at the other end of a flight of stairs. */
export interface Beyond {
  zone: InteriorZone;
  /** The flight as it is in the room you're in, and as it is in this one. */
  flight: Flight;
  back: Flight;
  /** Where its middle lies from the middle of yours. */
  at: { x: number; y: number; z: number };
}

export interface InteriorZone extends ZoneProvider {
  readonly room: RoomDef;
  readonly space: GarmentSpace;
  readonly spots: readonly { spot: RoomSpotDef; x: number; z: number }[];
  readonly stations: readonly ActivityStation[];
  /** The stairs in it, along its sides. */
  readonly flights: readonly Flight[];
  /** What the room contains; null on the street, where the open world supplies the scenery. */
  readonly plan: ScenePlan | null;
}

export function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
}

export function postureFromSpot(spot: RoomSpotDef | undefined): WorldPosture {
  if (!spot) return 'stand';
  if (spot.posture === 'sit') return 'sit';
  if (spot.posture === 'lie') return 'lie';
  return 'stand';
}

/** The size of a room, and the furniture its layout allows for. */
function spaceOf(room: RoomDef, fpRoom?: FloorplanRoom): GarmentSpace {
  const aspect = fpRoom ? clamp(fpRoom.aspect ?? fpRoom.w / Math.max(40, fpRoom.h), 0.85, 1.65) : 1.25;
  // A room somebody has built is as big as they built it.
  const dims = room.at ? { ...roomDimensions(aspect), width: room.at.w - 0.2, depth: room.at.d - 0.2 } : roomDimensions(aspect);
  // A row of cells takes some wall, and a corridor in front of it.
  if (room.kind === 'dungeon' && !room.at) Object.assign(dims, { width: Math.max(dims.width, 9.4), depth: Math.max(dims.depth, 6.8) });
  const bare = room.kind === 'cave' || room.kind === 'sewer';
  if (bare) Object.assign(dims, { width: dims.width * 1.3, depth: dims.depth * 1.2 });
  const made = garmentSpace(room.name, room.kind, aspect, [], undefined, { width: Math.max(4.4, dims.width), depth: Math.max(3.8, dims.depth) }) ?? {
    name: room.name,
    kind: room.kind,
    width: Math.max(4.4, dims.width),
    depth: Math.max(3.8, dims.depth),
    anchors: [],
    furniture: [],
  };
  return bare ? { ...made, furniture: [] } : made;
}

/** Floor the layout sets aside for furniture. */
const reserved = (space: GarmentSpace): WorldAABB[] =>
  roomObstacles(space).map((o) => ({ minX: o.x - o.w / 2, maxX: o.x + o.w / 2, minZ: o.z - o.d / 2, maxZ: o.z + o.d / 2, heightM: o.height }));

/** Changes when a piece does, not only when there is another one. */
export const stampOf = (f: { id: string; def?: unknown }): string => {
  const design = designOf(f.def);
  return design ? `${f.id}~${designStamp(design)}` : f.id;
};

/** Groups hang their colours in the first room of the place where they meet, unless they would rather nobody knew. */
export const bannersIn = (game: Game, place: Place, room: RoomDef): { main: string; trim: string }[] =>
  roomsOfPlace(place)[0]?.id === room.id
    ? factionsOf(game).flatMap((f) => (f.seat === place.id && f.colors && !f.secret && f.kind !== 'crew' ? [f.colors] : []))
    : [];

/** The room somebody is in, in whichever way it is furnished. Places in it are measured from its middle. */
export interface RoomNow {
  place: string;
  room: string;
  name: string;
  kind: string;
  /** What is underfoot, as `floor-grips` has it, and a rug that is part of the room. */
  floor: string;
  rug: { x: number; z: number; w: number; d: number } | null;
  mid: { x: number; y: number; z: number };
  w: number;
  d: number;
  standing: readonly StandingPiece[];
  unplaced: readonly Unplaced[];
  lifted: readonly PlacedProp[];
  doors: readonly { x: number; z: number }[];
  /** How far inside that size the walls begin. */
  inset: number;
  /** What the building takes up of it. */
  built: readonly BuiltSpot[];
}

/** Project a RoomDef + FloorplanRoom into a bounded walkable meter-space InteriorZone. */
export function buildInteriorZone(
  place: Place,
  room: RoomDef,
  fpRoom?: FloorplanRoom,
  owned: readonly { id: string; slot: string; name: string }[] = [],
  /** What the world is built from, when that isn't a modern town. */
  kit?: WorldKitId | null,
  /** The colours of the groups who meet here. */
  banners: readonly { main: string; trim: string }[] = [],
  /** Live shop stockroom fullness ratio (0..1). */
  stockRatio?: number,
  /** Optional non-standard physical architecture profile for scaled buildings. */
  architecture?: ArchitectureMetrics,
  /** Optional multi-species fit tags stocked by the building's founding tradition. */
  traditionFits?: { acceptedFits?: readonly FurnitureFitTag[]; inclusive?: boolean },
  /** What furniture people design themselves can be made of. */
  designBook?: FurnitureBook,
  /** What the people here have, and how they have arranged it. */
  belongs?: Belongings,
): InteriorZone {
  const spots = spotsOfRoom(room);
  const laid = spaceOf(room, fpRoom);
  let space = laid;

  /** The room itself, and with its stairs. */
  const inner: WorldAABB = {
    minX: -space.width / 2,
    maxX: space.width / 2,
    minZ: -space.depth / 2,
    maxZ: space.depth / 2,
    heightM: architecture ? Math.max(2.1, architecture.storeyHeightM) : 2.9,
  };
  const bounds = { ...inner };

  const colliders: WorldAABB[] = reserved(space);

  const fp = floorplanOfPlace(place);
  const portals: WorldPortal[] = [];
  const flights: Flight[] = [];
  if (fp) {
    for (const r of fp.rooms) {
      for (const door of r.doors) {
        if (door.a !== room.id && door.b !== room.id) continue;
        const targetRoomId = door.a === room.id ? door.b : door.a;
        const targetRoom = roomsOfPlace(place).find((rm) => rm.id === targetRoomId);
        if (door.stairs) {
          const up = door.a === room.id;
          const side = up ? door.stairs.lower : door.stairs.upper;
          const other = fp.rooms.find((fr) => fr.room.id === targetRoomId);
          const run = runBetween(space.depth, other ? spaceOf(other.room, other).depth : space.depth);
          const id = `stairs:${room.id}->${targetRoomId}`;
          const flight = flightIn(
            inner,
            side,
            up,
            run,
            id,
            targetRoomId,
            architecture ? { storeyH: architecture.storeyHeightM, riserM: architecture.stairRiserM, ramp: architecture.needsRamp } : undefined,
          );
          const base = up ? room : (targetRoom ?? room);
          const kind = resolveRoomTemplateKind(place, base);
          flight.look = { colors: propColorsFor(kind, kit), stone: roomTheme(kind, kit).finish === 'stone' };
          flights.push(flight);
          if (side === 'left') bounds.minX = inner.minX - STRIP;
          else bounds.maxX = inner.maxX + STRIP;
          portals.push({
            id,
            label: `${up ? 'Up' : 'Down'} to ${targetRoom?.name ?? targetRoomId}`,
            kind: 'stairs',
            ...mouthOf(flight),
            radiusM: 0.6,
            targetRoomId,
            away: along(flight, up ? 1 : 0),
            up,
          });
          continue;
        }
        const sourceFp = fp.rooms.find((fr) => fr.room.id === room.id);
        const rx = sourceFp ? clamp((door.x - sourceFp.x) / Math.max(1, sourceFp.w), 0.06, 0.94) : 0.92;
        const rz = sourceFp ? clamp((door.y - sourceFp.y) / Math.max(1, sourceFp.h), 0.06, 0.94) : 0.5;
        portals.push({
          id: `door:${room.id}->${targetRoomId}`,
          label: `To ${targetRoom?.name ?? targetRoomId}`,
          kind: 'door',
          x: (rx - 0.5) * (space.width - 0.55),
          z: (rz - 0.5) * (space.depth - 0.55),
          radiusM: 0.68,
          targetRoomId,
        });
      }
    }
    if (fp.entrance.roomId === room.id) {
      const sourceFp = fp.rooms.find((fr) => fr.room.id === room.id);
      const rx = sourceFp ? clamp((fp.entrance.x - sourceFp.x) / Math.max(1, sourceFp.w), 0.1, 0.9) : 0.25;
      const rz = sourceFp ? clamp((fp.entrance.y - sourceFp.y) / Math.max(1, sourceFp.h), 0.1, 0.96) : 0.92;
      portals.push({
        id: `exit:${place.id}`,
        label: place.kind === 'sewer' ? `Climb up to ${sewerStreetOf(room) ?? 'the street'}` : 'Step Outside',
        kind: 'exit',
        x: (rx - 0.5) * (space.width - 0.6),
        z: (rz - 0.5) * (space.depth - 0.5),
        radiusM: 0.72,
      });
    }
  }
  if (place.kind === 'sewer' && room.tags?.includes('manhole') && !portals.some((p) => p.kind === 'exit')) {
    portals.push({
      id: `exit:${place.id}:${room.id}`,
      label: `Climb up to ${sewerStreetOf(room) ?? 'the street'}`,
      kind: 'exit',
      x: inner.maxX - 1.1,
      z: inner.minZ + 0.35,
      radiusM: 0.72,
    });
  }

  // Nothing stands at the foot of the stairs, or at the top.
  if (flights.length) {
    const kept = laid.furniture.filter((f) =>
      flights.every((q) => {
        const at = approachOf(q);
        return Math.abs(f.x - at.x) > f.w / 2 + 0.75 || Math.abs(f.z - at.z) > f.d / 2 + 0.6;
      }),
    );
    space = { ...laid, furniture: kept };
    colliders.splice(0, colliders.length, ...reserved(space));
  }

  const projectedSpots = spots.map((spot) => ({
    spot,
    x: clamp((spot.rx - 0.5) * (space.width - 0.9), inner.minX + 0.48, inner.maxX - 0.48),
    z: clamp((spot.ry - 0.5) * (space.depth - 0.9), bounds.minZ + 0.48, bounds.maxZ - 0.48),
  }));

  const clampPosition = (x: number, z: number, radiusM = 0.34): { x: number; z: number } => {
    let cx = clamp(x, bounds.minX + radiusM, bounds.maxX - radiusM);
    let cz = clamp(z, bounds.minZ + radiusM, bounds.maxZ - radiusM);
    // Twice, because leaving one piece of furniture can push into its neighbour.
    for (const box of [...colliders, ...colliders]) {
      const left = box.minX - radiusM;
      const right = box.maxX + radiusM;
      const near = box.minZ - radiusM;
      const far = box.maxZ + radiusM;
      if (cx > left && cx < right && cz > near && cz < far) {
        const dLeft = Math.abs(cx - left);
        const dRight = Math.abs(right - cx);
        const dNear = Math.abs(cz - near);
        const dFar = Math.abs(far - cz);
        const minD = Math.min(dLeft, dRight, dNear, dFar);
        if (minD === dLeft) cx = left;
        else if (minD === dRight) cx = right;
        else if (minD === dNear) cz = near;
        else cz = far;
      }
    }
    return {
      x: clamp(cx, bounds.minX + radiusM, bounds.maxX - radiusM),
      z: clamp(cz, bounds.minZ + radiusM, bounds.maxZ - radiusM),
    };
  };

  const base: InteriorZone = {
    kind: 'interior',
    zoneId: `${place.id}:${room.id}`,
    label: `${place.name} · ${room.name}`,
    room,
    space,
    bounds,
    colliders,
    portals,
    spots: projectedSpots,
    stations: [],
    flights,
    plan: null,
    clampPosition,
  };
  const stations = buildRoomActivityStations(place, room, base, kit);
  const whole = buildScenePlan({
    kit,
    place,
    room,
    bounds: inner,
    portals,
    flights,
    stations,
    fixtures: space.furniture,
    owned,
    layout: belongs?.layout(room.id) ?? null,
    ...(belongs ? { thing: (id: string) => belongs.thing(id) } : {}),
    spots: projectedSpots.map(({ spot, x, z }) => ({ id: spot.id, x, z })),
    ...(designBook ? { book: designBook } : {}),
    banners,
    stockRatio,
    ...(architecture ? { architecture } : {}),
    ...(traditionFits?.acceptedFits?.length ? { acceptedFits: traditionFits.acceptedFits } : {}),
    ...(traditionFits?.inclusive ? { inclusive: true } : {}),
  });
  const plan = planWithout(whole, belongs?.gone?.(room.id));
  // From here on only what is really there is in the way.
  colliders.splice(0, colliders.length, ...plan.colliders);
  // At what people designed themselves, by what its parts are for.
  const own = plan.props.flatMap((p) => designStations(p, room.id));
  const { moved } = plan;
  if (!moved) return { ...base, stations: own.length ? [...stations, ...own] : stations, plan };
  // Where things are done goes along with what they are done at.
  const moveWith = <T extends object>(list: readonly T[], id: (it: T) => string): T[] =>
    list.flatMap((it) => {
      const at = moved.get(id(it));
      return at === null ? [] : [at ? { ...it, ...at } : it];
    });
  return { ...base, spots: moveWith(projectedSpots, (s) => `spot:${s.spot.id}`), stations: [...moveWith(stations, (s) => s.id), ...own], plan };
}

/** The route planner has its rooms centred; stairs on one side put this one off centre. */
export const middleOf = (zone: InteriorZone): number => (zone.flights.length ? (zone.bounds.minX + zone.bounds.maxX) / 2 : 0);

/** Room geometry that click-to-walk plans around: the layout's own furniture plus everything the plan added. */
export function walkSpace(zone: InteriorZone): GarmentSpace {
  const extra = zone.plan?.colliders ?? [];
  const mid = middleOf(zone);
  return {
    ...zone.space,
    width: zone.bounds.maxX - zone.bounds.minX,
    furniture: extra.map((c) => ({
      type: 'cabinet' as const,
      x: (c.minX + c.maxX) / 2 - mid,
      z: (c.minZ + c.maxZ) / 2,
      w: c.maxX - c.minX,
      d: c.maxZ - c.minZ,
    })),
  };
}

/** How far apart people stand to talk. */
export const TALK_GAP = 1.15;

/** What someone does with their hands while standing at an animal or a bed. */
export const TENDING = new Set(['petting', 'petting-low', 'gardening', 'watering', 'chopping', 'sawing', 'chainsawing', 'hammering']);

/** The longest piece of time, in seconds, walked in one go. */
export const PIECE_S = 0.05;
